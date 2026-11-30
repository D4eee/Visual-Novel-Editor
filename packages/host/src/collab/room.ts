/**
 * A collaboration room: the shared copy of one project, held by the person who shares it.
 *
 * Everyone (the host's own editor too) sends changes as operations; the room applies them
 * in arrival order, numbers them (`seq`) and hands them out to every member. Members catch
 * up with `poll(since)`, which waits until something new happens (long polling works over
 * any HTTP connection, proxy or tunnel). Presence (where people are, what they select or
 * edit) is not stored; it is handed out with polls.
 */
import * as crypto from 'node:crypto';
import { applyOps, checkOps, permsOf, teamOf, PERMS, ROLES, type Op, type Perm, type RoleId, type Actor, type Denial, type Project } from '@vne/core';

export const PROTOCOL_VERSION = 2;
const LOG_LIMIT = 5000;
const ONLINE_MS = 40_000;
const COLORS = ['#ff8a5b', '#4fc3f7', '#ffd54f', '#81c784', '#ba68c8', '#f06292', '#4db6ac', '#9575cd', '#e57373', '#aed581'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type MemberKind = 'host' | 'desktop' | 'browser';
export interface Presence {
  /** The story node (scene) the member has open, or null on the story graph. */
  nodeId?: string | null;
  /** Selected elements (scene) or nodes (graph). */
  selection?: string[];
  /** Pointer position in stage coordinates of `nodeId`. */
  cursor?: { x: number; y: number } | null;
  /** What the member is changing right now: others see it as locked. */
  editing?: { kind: 'layer' | 'line' | 'text' | 'node'; id: string } | null;
}
export interface Member {
  id: string; name: string; color: string; kind: MemberKind; joined: number; lastSeen: number; online: boolean; presence: Presence | null;
  /** The role this member joined with (or the host gave them); "host" for the person sharing. */
  role: RoleId | 'host';
  /** Permissions for role "custom". */
  custom?: Perm[];
  /** The team person (project.team.people) this member is, when they joined with a personal code. */
  personId?: string | null;
  /** Effective permissions (from the team person's role when there is one). */
  perms: Perm[];
}
/** Someone asks the host for more: to work on a scene or chapter, or for another role. */
export interface AccessRequest {
  id: string; member: string; name: string; time: number;
  kind: 'node' | 'chapter' | 'role';
  target?: string | null;
  role?: RoleId | null;
  message?: string;
  status: 'pending' | 'approved' | 'denied';
}
export interface Invite { code: string; role: RoleId; personId?: string | null; name?: string }
export interface ChangeEvent { seq: number; member: string; cid: string; label: string; ops: Op[]; time: number }
export interface PollResult {
  seq: number;
  changes?: ChangeEvent[];
  /** The log no longer reaches back to `since`: the whole project instead. */
  project?: unknown;
  members?: PublicMember[];
  /** Access requests: all of them for the host, a member's own for others. */
  requests?: AccessRequest[];
  presenceVersion: number;
  savedSeq: number;
  closed?: boolean;
}
export type PublicMember = Omit<Member, 'lastSeen'>;

export class RoomError extends Error {
  constructor(message: string, readonly status = 400, readonly code = 'error', readonly detail?: unknown) { super(message); }
}

const randomCode = (n: number) => Array.from(crypto.randomBytes(n), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

export class Room {
  readonly id = crypto.randomUUID();
  code = randomCode(6);
  state: any;
  seq = 0;
  savedSeq = 0;
  autosavedSeq = 0;
  presenceVersion = 1;
  allowJoin = true;
  closed = false;
  private log: ChangeEvent[] = [];
  private members = new Map<string, Member>();
  private tokens = new Map<string, string>();
  private seen = new Map<string, Set<string>>();
  private waiters = new Set<{ since: number; pv: number; m?: Member; done: (r: PollResult) => void; timer: NodeJS.Timeout }>();
  private sweeper: NodeJS.Timeout;
  private failures = new Map<string, { n: number; until: number }>();
  /** Invitation codes by role (the "editor" one is `code`). */
  private roleCodes: Record<'writer' | 'viewer', string> = { writer: randomCode(6), viewer: randomCode(6) };
  /** Personal codes of team people (project.team.people), by person id. */
  private personCodes = new Map<string, string>();
  /** Names of everyone who was ever in the room (for the change log). */
  private known = new Map<string, { name: string; color: string }>();
  private requests: AccessRequest[] = [];

  constructor(readonly projectDir: string, project: unknown, readonly name: string, private hooks: { save: (json: string) => Promise<void>; autosave: (json: string) => Promise<void> }) {
    this.state = project;
    this.syncPersonCodes();
    this.sweeper = setInterval(() => this.sweep(), 5000);
    this.sweeper.unref?.();
  }

  /* ------------------------------------------------------------ members */

  join(req: { code?: string; name?: string; kind?: MemberKind; host?: boolean; protocol?: number }, from = 'local'): { token: string; member: PublicMember; seq: number; project: unknown; members: PublicMember[]; presenceVersion: number; savedSeq: number; room: { id: string; name: string } } {
    if (this.closed) throw new RoomError('This room has closed.', 410, 'closed');
    let invite: Invite | null = null;
    if (!req.host) {
      const f = this.failures.get(from);
      if (f && f.until > Date.now() && f.n >= 10) throw new RoomError('Too many wrong codes. Wait a few minutes.', 429, 'rate');
      invite = this.invite(String(req.code || '').trim().toUpperCase());
      if (!invite) {
        const cur = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + 10 * 60_000 };
        cur.n++;
        this.failures.set(from, cur);
        throw new RoomError('Wrong room code.', 403, 'code');
      }
      if (!this.allowJoin) throw new RoomError('The host is not letting new people in right now.', 403, 'locked');
      // Roles and assignments need an editor that knows them (1.4 or later).
      if ((Number(req.protocol) || 1) < PROTOCOL_VERSION) throw new RoomError('This room needs Visual Novel Editor 1.4 or later. Update the editor, then join again.', 426, 'update');
    }
    const id = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const people = teamOf(this.state as Project).people;
    const person = invite?.personId ? people.find((x) => x.id === invite!.personId) : null;
    let name = person ? person.name : String(req.name || '').trim().slice(0, 40) || 'Guest';
    // A team member's name is theirs: others joining with a shared code pick another one.
    if (!person && !req.host && people.some((x) => x.name.trim().toLowerCase() === name.toLowerCase())) {
      throw new RoomError(`"${name}" is a team member's name. Use your personal code, or another name.`, 409, 'name');
    }
    if (!person && !req.host && name.length > 40) name = name.slice(0, 40);
    const member: Member = {
      id, name, color: person?.color || COLORS[this.known.size % COLORS.length], kind: req.host ? 'host' : req.kind === 'browser' ? 'browser' : 'desktop', joined: Date.now(), lastSeen: Date.now(), online: true, presence: null,
      role: req.host ? 'host' : invite?.role || 'viewer', personId: person?.id || null, perms: [],
    };
    this.refreshPerms(member);
    this.members.set(id, member);
    this.known.set(id, { name: member.name, color: member.color });
    const token = crypto.randomBytes(24).toString('base64url');
    this.tokens.set(token, id);
    this.bumpPresence();
    return { token, member: pub(member), seq: this.seq, project: this.state, members: this.publicMembers(), presenceVersion: this.presenceVersion, savedSeq: this.savedSeq, room: { id: this.id, name: this.name } };
  }

  member(token: string | undefined | null): Member {
    const id = token ? this.tokens.get(token) : undefined;
    const m = id ? this.members.get(id) : undefined;
    if (!m) throw new RoomError(this.closed ? 'This room has closed.' : 'Not in this room (join again).', this.closed ? 410 : 401, this.closed ? 'closed' : 'auth');
    if (!m.online) { m.online = true; this.bumpPresence(); }
    m.lastSeen = Date.now();
    return m;
  }

  /** Is this token a member's (for file downloads)? */
  hasToken(token: string): boolean { return this.tokens.has(token) && !this.closed; }

  leave(token: string): void {
    const id = this.tokens.get(token);
    if (!id) return;
    this.tokens.delete(token);
    this.members.delete(id);
    this.bumpPresence();
  }

  /** Remove someone (the host's choice): their link stops working. */
  remove(memberId: string): boolean {
    const m = this.members.get(memberId);
    if (!m || m.kind === 'host') return false;
    for (const [t, id] of this.tokens) if (id === memberId) this.tokens.delete(t);
    this.members.delete(memberId);
    this.bumpPresence();
    return true;
  }

  publicMembers(): PublicMember[] { return [...this.members.values()].map(pub); }

  newCode(): string {
    this.code = randomCode(6);
    this.roleCodes = { writer: randomCode(6), viewer: randomCode(6) };
    this.personCodes.clear();
    this.syncPersonCodes();
    return this.code;
  }

  /* ------------------------------------------------------------ roles and invitations */

  private invite(code: string): Invite | null {
    if (!code) return null;
    if (code === this.code) return { code, role: 'editor' };
    if (code === this.roleCodes.writer) return { code, role: 'writer' };
    if (code === this.roleCodes.viewer) return { code, role: 'viewer' };
    for (const [personId, c] of this.personCodes) {
      if (c !== code) continue;
      const p = teamOf(this.state as Project).people.find((x) => x.id === personId);
      if (p) return { code, role: p.role, personId, name: p.name };
    }
    return null;
  }

  /** Every invitation: one code per role, and a personal one per team person. */
  invites(): Invite[] {
    const out: Invite[] = [{ code: this.code, role: 'editor' }, { code: this.roleCodes.writer, role: 'writer' }, { code: this.roleCodes.viewer, role: 'viewer' }];
    for (const p of teamOf(this.state as Project).people) {
      const c = this.personCodes.get(p.id);
      if (c) out.push({ code: c, role: p.role, personId: p.id, name: p.name });
    }
    return out;
  }

  /** Team people get personal codes; members who are team people follow their person's role. */
  private syncPersonCodes(): void {
    const people = teamOf(this.state as Project).people;
    for (const p of people) if (!this.personCodes.has(p.id)) this.personCodes.set(p.id, randomCode(7));
    for (const id of [...this.personCodes.keys()]) if (!people.some((p) => p.id === id)) this.personCodes.delete(id);
    let changed = false;
    for (const m of this.members.values()) {
      const before = JSON.stringify([m.role, m.perms, m.name, m.personId]);
      if (m.personId && !people.some((p) => p.id === m.personId)) m.personId = null;
      this.refreshPerms(m);
      if (JSON.stringify([m.role, m.perms, m.name, m.personId]) !== before) changed = true;
    }
    if (changed) this.bumpPresence();
  }

  private refreshPerms(m: Member): void {
    if (m.role === 'host') { m.perms = [...PERMS]; return; }
    const person = m.personId ? teamOf(this.state as Project).people.find((x) => x.id === m.personId) : null;
    if (person) {
      m.role = ROLES.includes(person.role) ? person.role : 'viewer';
      m.custom = person.perms;
      m.name = person.name;
    }
    m.perms = permsOf(m.role, m.custom);
  }

  actor(m: Member): Actor {
    return { host: m.role === 'host', perms: m.perms, personId: m.role === 'host' ? 'host' : m.personId || null, name: m.name };
  }

  /** The host gives someone another role (for this session; team people follow the team list). */
  setRole(hostToken: string, memberId: string, role: RoleId, custom?: Perm[]): PublicMember {
    this.hostOnly(hostToken);
    const m = this.members.get(memberId);
    if (!m || m.role === 'host') throw new RoomError('No such member.', 404, 'member');
    if (!ROLES.includes(role)) throw new RoomError('Unknown role.');
    m.role = role;
    m.custom = role === 'custom' ? (custom || []).filter((p) => PERMS.includes(p)) : undefined;
    m.perms = permsOf(m.role, m.custom);
    this.bumpPresence();
    return pub(m);
  }

  /** The host links a member to a team person (after adding them to the team). */
  bindPerson(hostToken: string, memberId: string, personId: string | null): PublicMember {
    this.hostOnly(hostToken);
    const m = this.members.get(memberId);
    if (!m || m.role === 'host') throw new RoomError('No such member.', 404, 'member');
    if (personId && !teamOf(this.state as Project).people.some((p) => p.id === personId)) throw new RoomError('No such team person.', 404, 'person');
    m.personId = personId;
    this.refreshPerms(m);
    this.known.set(m.id, { name: m.name, color: m.color });
    this.bumpPresence();
    return pub(m);
  }

  private hostOnly(token: string): Member {
    const m = this.member(token);
    if (m.role !== 'host') throw new RoomError('Only the person sharing the project can do this.', 403, 'host-only');
    return m;
  }

  /* ------------------------------------------------------------ access requests */

  request(token: string, body: { kind?: string; target?: string | null; role?: string | null; message?: string }): AccessRequest {
    const m = this.member(token);
    const kind = body.kind === 'role' || body.kind === 'chapter' ? body.kind : 'node';
    const open = this.requests.find((r) => r.member === m.id && r.status === 'pending' && r.kind === kind && (r.target || null) === (body.target || null));
    if (open) return open;
    const req: AccessRequest = {
      id: `req_${crypto.randomBytes(5).toString('hex')}`, member: m.id, name: m.name, time: Date.now(), kind,
      target: body.target ? String(body.target).slice(0, 80) : null,
      role: kind === 'role' && ROLES.includes(body.role as RoleId) ? body.role as RoleId : null,
      message: String(body.message || '').slice(0, 300), status: 'pending',
    };
    this.requests.push(req);
    if (this.requests.length > 200) this.requests.shift();
    this.bumpPresence();
    return req;
  }

  /** The host answers a request (approving it changes nothing by itself: the host's editor assigns or changes the role). */
  answer(hostToken: string, id: string, approve: boolean): AccessRequest {
    this.hostOnly(hostToken);
    const r = this.requests.find((x) => x.id === id);
    if (!r) throw new RoomError('No such request.', 404, 'request');
    r.status = approve ? 'approved' : 'denied';
    this.bumpPresence();
    return r;
  }

  requestsFor(m: Member): AccessRequest[] {
    return m.role === 'host' ? this.requests.filter((r) => r.status === 'pending' || Date.now() - r.time < 3600_000) : this.requests.filter((r) => r.member === m.id);
  }

  /* ------------------------------------------------------------ change log */

  /** Recent changes, newest first (optionally one member's): who, what, when and which scenes. */
  history(token: string, opts: { member?: string | null; limit?: number; before?: number } = {}): { seq: number; member: string; name: string; color: string; label: string; time: number; nodes: string[] }[] {
    this.member(token);
    const limit = Math.max(1, Math.min(500, Number(opts.limit) || 200));
    const out: { seq: number; member: string; name: string; color: string; label: string; time: number; nodes: string[] }[] = [];
    for (let i = this.log.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.log[i];
      if (opts.before && e.seq >= opts.before) continue;
      if (opts.member && e.member !== opts.member) continue;
      const k = this.known.get(e.member);
      const nodes = new Set<string>();
      for (const o of e.ops) if (o.p[0] === 'nodes' && typeof o.p[1] === 'string') nodes.add(o.p[1]);
      out.push({ seq: e.seq, member: e.member, name: k?.name || '?', color: k?.color || '#888', label: e.label, time: e.time, nodes: [...nodes].slice(0, 8) });
    }
    return out;
  }

  /** Everyone who has been in the room (for filters). */
  everyone(): { id: string; name: string; color: string; online: boolean }[] {
    return [...this.known.entries()].map(([id, k]) => ({ id, ...k, online: !!this.members.get(id)?.online }));
  }

  /** Room methods besides joining, by name (the same over HTTP and from the host's own editor). */
  async call(action: string, token: string, body: any): Promise<unknown> {
    switch (action) {
      case 'push': return this.push(token, body);
      case 'poll': return this.poll(token, Number(body.since) || 0, Number(body.pv) || 0, Math.min(Number(body.wait ?? 25_000), 30_000));
      case 'presence': this.presence(token, body.presence || {}); return true;
      case 'leave': this.leave(token); return true;
      case 'save': this.member(token); return this.save();
      case 'request': return this.request(token, body || {});
      case 'answer': return this.answer(token, String(body.id), !!body.approve);
      case 'setRole': return this.setRole(token, String(body.memberId), body.role, body.perms);
      case 'bindPerson': return this.bindPerson(token, String(body.memberId), body.personId ? String(body.personId) : null);
      case 'invites': this.hostOnly(token); return this.invites();
      case 'history': return { events: this.history(token, body || {}), people: this.everyone() };
    }
    throw new RoomError(`Unknown method ${action}`, 404);
  }

  /* ------------------------------------------------------------ changes */

  push(token: string, change: { cid: string; ops: Op[]; label?: string }): { seq: number; duplicate?: boolean } {
    const m = this.member(token);
    const cid = String(change.cid || '');
    if (!cid || !Array.isArray(change.ops)) throw new RoomError('Bad change.');
    let seen = this.seen.get(m.id);
    if (!seen) { seen = new Set(); this.seen.set(m.id, seen); }
    if (seen.has(cid)) return { seq: this.seq, duplicate: true };
    const denial: Denial | null = checkOps(this.state as Project, change.ops, this.actor(m));
    if (denial) throw new RoomError(denialText(denial), 403, 'denied', denial);
    seen.add(cid);
    if (seen.size > 4000) seen.delete(seen.values().next().value as string);
    try {
      this.state = applyOps(this.state, change.ops);
    } catch (err: any) {
      throw new RoomError(`The change could not be applied: ${err?.message || err}`);
    }
    if (change.ops.some((o) => o.p[0] === 'team' && (o.p[1] === 'people' || o.p.length === 1))) this.syncPersonCodes();
    const ev: ChangeEvent = { seq: ++this.seq, member: m.id, cid, label: String(change.label || '').slice(0, 120), ops: change.ops, time: Date.now() };
    this.log.push(ev);
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
    this.wake();
    return { seq: ev.seq };
  }

  /** Everything after `since` (and presence when it changed after `pv`); waits up to `waitMs` for news. */
  poll(token: string, since: number, pv: number, waitMs = 25_000): Promise<PollResult> {
    const m = this.member(token);
    const now = this.collect(since, pv, false, m);
    if (now || waitMs <= 0) return Promise.resolve(now || this.collect(since, pv, true, m)!);
    return new Promise((resolve) => {
      const w = {
        since, pv, m,
        done: (r: PollResult) => { clearTimeout(w.timer); this.waiters.delete(w); resolve(r); },
        timer: setTimeout(() => w.done(this.collect(since, pv, true, m)!), Math.min(waitMs, 30_000)),
      };
      this.waiters.add(w);
    });
  }

  private collect(since: number, pv: number, always = false, m?: Member): PollResult | null {
    const base = { seq: this.seq, presenceVersion: this.presenceVersion, savedSeq: this.savedSeq, ...(this.closed ? { closed: true } : {}) };
    const first = this.log.length ? this.log[0].seq : this.seq + 1;
    let out: PollResult | null = null;
    if (since < this.seq) {
      out = since + 1 < first ? { ...base, project: this.state } : { ...base, changes: this.log.filter((e) => e.seq > since) };
    }
    if (pv < this.presenceVersion) out = { ...(out || base), members: this.publicMembers(), ...(m ? { requests: this.requestsFor(m) } : {}) };
    if (this.closed) out = out || base;
    return out || (always ? base : null);
  }

  presence(token: string, p: Presence): void {
    const m = this.member(token);
    m.presence = sanitizePresence(p);
    this.bumpPresence();
  }

  private bumpPresence(): void { this.presenceVersion++; this.wake(); }

  private wake(): void {
    for (const w of [...this.waiters]) {
      const r = this.collect(w.since, w.pv, false, w.m);
      if (r) w.done(r);
    }
  }

  private sweep(): void {
    const now = Date.now();
    let changed = false;
    for (const m of this.members.values()) if (m.kind !== 'host' && m.online && now - m.lastSeen > ONLINE_MS) { m.online = false; m.presence = null; changed = true; }
    if (changed) this.bumpPresence();
    if (this.seq > this.autosavedSeq) {
      const at = this.seq;
      this.hooks.autosave(this.json()).then(() => { this.autosavedSeq = at; }, () => {});
    }
  }

  /* ------------------------------------------------------------ saving */

  json(): string { return JSON.stringify({ ...this.state, modified: new Date().toISOString() }, null, 2); }

  async save(): Promise<{ time: string; seq: number }> {
    const at = this.seq;
    await this.hooks.save(this.json());
    this.savedSeq = Math.max(this.savedSeq, at);
    this.autosavedSeq = Math.max(this.autosavedSeq, at);
    this.bumpPresence(); // members see the saved state
    return { time: new Date().toISOString(), seq: at };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.sweeper);
    for (const w of [...this.waiters]) w.done(this.collect(w.since, w.pv, true, w.m)!);
  }
}

/** A plain-language reason a change was refused (the editor shows its own translated text). */
export function denialText(d: Denial): string {
  switch (d.reason) {
    case 'perm': return `Your role cannot change this (${d.perm}).`;
    case 'assigned': return 'This is assigned to someone else.';
    case 'manage': return 'Only the person sharing the project can change the team.';
    default: return 'You can only change your own comments.';
  }
}

const pub = (m: Member): PublicMember => { const { lastSeen, ...rest } = m; void lastSeen; return rest; };

function sanitizePresence(p: any): Presence {
  const str = (v: any) => (typeof v === 'string' ? v.slice(0, 80) : null);
  const out: Presence = {};
  if (p && typeof p === 'object') {
    out.nodeId = str(p.nodeId);
    if (Array.isArray(p.selection)) out.selection = p.selection.slice(0, 50).map(str).filter(Boolean) as string[];
    if (p.cursor && Number.isFinite(p.cursor.x) && Number.isFinite(p.cursor.y)) out.cursor = { x: Number(p.cursor.x), y: Number(p.cursor.y) };
    else out.cursor = null;
    if (p.editing && ['layer', 'line', 'text', 'node'].includes(p.editing.kind) && str(p.editing.id)) out.editing = { kind: p.editing.kind, id: str(p.editing.id)! };
    else out.editing = null;
  }
  return out;
}
