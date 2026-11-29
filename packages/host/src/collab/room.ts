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
import { applyOps, type Op } from '@vne/core';

export const PROTOCOL_VERSION = 1;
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
export interface Member { id: string; name: string; color: string; kind: MemberKind; joined: number; lastSeen: number; online: boolean; presence: Presence | null }
export interface ChangeEvent { seq: number; member: string; cid: string; label: string; ops: Op[]; time: number }
export interface PollResult {
  seq: number;
  changes?: ChangeEvent[];
  /** The log no longer reaches back to `since`: the whole project instead. */
  project?: unknown;
  members?: PublicMember[];
  presenceVersion: number;
  savedSeq: number;
  closed?: boolean;
}
export type PublicMember = Omit<Member, 'lastSeen'>;

export class RoomError extends Error {
  constructor(message: string, readonly status = 400, readonly code = 'error') { super(message); }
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
  private waiters = new Set<{ since: number; pv: number; done: (r: PollResult) => void; timer: NodeJS.Timeout }>();
  private sweeper: NodeJS.Timeout;
  private failures = new Map<string, { n: number; until: number }>();

  constructor(readonly projectDir: string, project: unknown, readonly name: string, private hooks: { save: (json: string) => Promise<void>; autosave: (json: string) => Promise<void> }) {
    this.state = project;
    this.sweeper = setInterval(() => this.sweep(), 5000);
    this.sweeper.unref?.();
  }

  /* ------------------------------------------------------------ members */

  join(req: { code?: string; name?: string; kind?: MemberKind; host?: boolean }, from = 'local'): { token: string; member: PublicMember; seq: number; project: unknown; members: PublicMember[]; presenceVersion: number; savedSeq: number; room: { id: string; name: string } } {
    if (this.closed) throw new RoomError('This room has closed.', 410, 'closed');
    if (!req.host) {
      const f = this.failures.get(from);
      if (f && f.until > Date.now() && f.n >= 10) throw new RoomError('Too many wrong codes. Wait a few minutes.', 429, 'rate');
      if (String(req.code || '').trim().toUpperCase() !== this.code) {
        const cur = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + 10 * 60_000 };
        cur.n++;
        this.failures.set(from, cur);
        throw new RoomError('Wrong room code.', 403, 'code');
      }
      if (!this.allowJoin) throw new RoomError('The host is not letting new people in right now.', 403, 'locked');
    }
    const id = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const name = String(req.name || '').trim().slice(0, 40) || 'Guest';
    const member: Member = { id, name, color: COLORS[this.members.size % COLORS.length], kind: req.host ? 'host' : req.kind === 'browser' ? 'browser' : 'desktop', joined: Date.now(), lastSeen: Date.now(), online: true, presence: null };
    this.members.set(id, member);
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

  newCode(): string { this.code = randomCode(6); return this.code; }

  /* ------------------------------------------------------------ changes */

  push(token: string, change: { cid: string; ops: Op[]; label?: string }): { seq: number; duplicate?: boolean } {
    const m = this.member(token);
    const cid = String(change.cid || '');
    if (!cid || !Array.isArray(change.ops)) throw new RoomError('Bad change.');
    let seen = this.seen.get(m.id);
    if (!seen) { seen = new Set(); this.seen.set(m.id, seen); }
    if (seen.has(cid)) return { seq: this.seq, duplicate: true };
    seen.add(cid);
    if (seen.size > 4000) seen.delete(seen.values().next().value as string);
    try {
      this.state = applyOps(this.state, change.ops);
    } catch (err: any) {
      throw new RoomError(`The change could not be applied: ${err?.message || err}`);
    }
    const ev: ChangeEvent = { seq: ++this.seq, member: m.id, cid, label: String(change.label || '').slice(0, 120), ops: change.ops, time: Date.now() };
    this.log.push(ev);
    if (this.log.length > LOG_LIMIT) this.log.splice(0, this.log.length - LOG_LIMIT);
    this.wake();
    return { seq: ev.seq };
  }

  /** Everything after `since` (and presence when it changed after `pv`); waits up to `waitMs` for news. */
  poll(token: string, since: number, pv: number, waitMs = 25_000): Promise<PollResult> {
    this.member(token);
    const now = this.collect(since, pv);
    if (now || waitMs <= 0) return Promise.resolve(now || this.collect(since, pv, true)!);
    return new Promise((resolve) => {
      const w = {
        since, pv,
        done: (r: PollResult) => { clearTimeout(w.timer); this.waiters.delete(w); resolve(r); },
        timer: setTimeout(() => w.done(this.collect(since, pv, true)!), Math.min(waitMs, 30_000)),
      };
      this.waiters.add(w);
    });
  }

  private collect(since: number, pv: number, always = false): PollResult | null {
    const base = { seq: this.seq, presenceVersion: this.presenceVersion, savedSeq: this.savedSeq, ...(this.closed ? { closed: true } : {}) };
    const first = this.log.length ? this.log[0].seq : this.seq + 1;
    let out: PollResult | null = null;
    if (since < this.seq) {
      out = since + 1 < first ? { ...base, project: this.state } : { ...base, changes: this.log.filter((e) => e.seq > since) };
    }
    if (pv < this.presenceVersion) out = { ...(out || base), members: this.publicMembers() };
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
      const r = this.collect(w.since, w.pv);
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
    for (const w of [...this.waiters]) w.done(this.collect(w.since, w.pv, true)!);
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
