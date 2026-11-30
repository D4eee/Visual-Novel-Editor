/**
 * The editor's side of a room. Keeps two versions of the project:
 *  - `confirmed`: the room's state, up to the last change it numbered (`seq`);
 *  - the session's state: `confirmed` plus this editor's changes the room has not numbered yet.
 * Changes from others are applied to `confirmed`, then this editor's pending changes are
 * replayed on top, so everyone ends up with the same project in the room's order.
 * Changes made while offline wait and are sent on reconnection.
 */
import type { Op, Project, Actor, Denial, RoleId, Perm } from '@vne/core';
import { SyncedHistory, applyOps, newId, touchedPaths, checkOps, PERMS } from '@vne/core';
import type { AccessRequest, CollabTransport, Invite, Member, PollResult, Presence, RoomHistory } from './transport';
import { CollabError } from './transport';

export type CollabStatus = 'online' | 'reconnecting' | 'closed' | 'removed';
export interface Activity { member: string; name: string; color: string; label: string; time: number }

interface Pending { cid: string; ops: Op[]; label: string; sent: boolean }

export class CollabClient {
  status: CollabStatus = 'online';
  members: Member[];
  seq: number;
  savedSeq: number;
  private pv: number;
  private confirmed: Project;
  private pending: Pending[] = [];
  private stopped = false;
  private abort: AbortController | null = null;
  private flushing = false;
  private presenceState: Presence = {};
  private presenceTimer: any = null;
  private lastPresenceSent = '';
  private recentMine = new Map<string, number>();
  private lastNotice = 0;
  activity: Activity[] = [];
  /** Access requests (all of them for the host; your own otherwise). */
  requests: AccessRequest[] = [];
  /** A change the room refused (roles and assignments): it has been taken back. */
  onDenied: (d: Denial | null, label: string) => void = () => {};
  /** A request was answered or a new one arrived (host). */
  onRequest: (r: AccessRequest, isNew: boolean) => void = () => {};
  /** Changed by others while you were editing the same thing (shown as a notice). */
  onConflict: (who: Member, label: string) => void = () => {};
  onStatus: (s: CollabStatus) => void = () => {};
  onChange: () => void = () => {};

  constructor(
    readonly transport: CollabTransport,
    readonly token: string,
    readonly me: Member,
    readonly role: 'host' | 'guest',
    readonly roomName: string,
    init: { project: Project; seq: number; members: Member[]; presenceVersion: number; savedSeq: number },
    readonly history: SyncedHistory<Project>,
  ) {
    this.confirmed = init.project;
    this.seq = init.seq;
    this.members = init.members;
    this.pv = init.presenceVersion;
    this.savedSeq = init.savedSeq;
    history.onLocal = (ops, label) => this.local(ops, label);
    // Refuse changes this member may not make before they are made (the room checks again).
    history.check = (ops, before) => checkOps(before as Project, ops, this.actor());
    history.onDenied = (d, label) => this.onDenied(d as Denial, label);
    this.updateUnsaved();
  }

  start(): void { void this.pollLoop(); }

  /* ------------------------------------------------------------ sending */

  private local(ops: Op[], label: string): void {
    if (this.status === 'closed' || this.status === 'removed') return;
    this.pending.push({ cid: newId('chg'), ops, label, sent: false });
    const now = Date.now();
    for (const p of touchedPaths(ops)) this.recentMine.set(p, now);
    if (this.recentMine.size > 500) for (const [k, t] of this.recentMine) if (now - t > 8000) this.recentMine.delete(k);
    this.updateUnsaved();
    void this.flush();
  }

  private async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      let delay = 500;
      while (!this.stopped && this.status !== 'closed' && this.status !== 'removed') {
        const next = this.pending.find((p) => !p.sent);
        if (!next) break;
        try {
          next.sent = true;
          const r = await this.transport.push(this.token, { cid: next.cid, ops: next.ops, label: next.label });
          if (r.duplicate) { /* the room had it already: it arrives (or arrived) through polling */ }
          delay = 500;
        } catch (err) {
          next.sent = false;
          if (err instanceof CollabError && err.status === 403 && err.code === 'denied') {
            // Refused by the room: take this change back.
            this.pending.splice(this.pending.indexOf(next), 1);
            let local = this.confirmed;
            for (const p of this.pending) local = applyOps(local, p.ops);
            this.history.applyRemote(local);
            this.updateUnsaved();
            this.onDenied(err.detail || null, next.label);
            this.onChange();
            continue;
          }
          if (this.fatal(err)) break;
          this.setStatus('reconnecting');
          await sleep(delay);
          delay = Math.min(delay * 2, 8000);
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  /* ------------------------------------------------------------ receiving */

  private async pollLoop(): Promise<void> {
    let delay = 1000;
    while (!this.stopped) {
      try {
        this.abort = new AbortController();
        const r = await this.transport.poll(this.token, this.seq, this.pv, 25_000, this.abort.signal);
        delay = 1000;
        if (this.status === 'reconnecting') { this.setStatus('online'); void this.flush(); }
        this.receive(r);
        if (r.closed) { this.setStatus('closed'); break; }
      } catch (err: any) {
        if (this.stopped || err?.name === 'AbortError') break;
        if (this.fatal(err)) break;
        this.setStatus('reconnecting');
        await sleep(delay);
        delay = Math.min(delay * 2, 10_000);
      }
    }
  }

  /** Errors that end the membership: the room closed, or the host removed this member. */
  private fatal(err: unknown): boolean {
    if (err instanceof CollabError && (err.status === 410 || err.code === 'closed')) { this.setStatus('closed'); return true; }
    if (err instanceof CollabError && (err.status === 401 || err.code === 'auth')) { this.setStatus('removed'); return true; }
    if (!(err instanceof CollabError) && /closed/i.test(String((err as any)?.message || ''))) { this.setStatus('closed'); return true; }
    return false;
  }

  receive(r: PollResult): void {
    let foreign = false;
    if (r.project) {
      // Too far behind for the change log: start again from the room's whole project.
      this.confirmed = r.project as Project;
      this.seq = r.seq;
      for (const p of this.pending) p.sent = false;
      foreign = true;
      void this.flush();
    }
    for (const ev of r.changes || []) {
      if (ev.seq <= this.seq) continue;
      this.confirmed = applyOps(this.confirmed, ev.ops);
      this.seq = ev.seq;
      if (ev.member === this.me.id) {
        const i = this.pending.findIndex((p) => p.cid === ev.cid);
        if (i > 0) foreign = true; // acknowledged out of order: rebuild
        if (i >= 0) this.pending.splice(i, 1);
        else foreign = true;
        continue;
      }
      foreign = true;
      const who = this.members.find((m) => m.id === ev.member);
      // Typing and dragging send many small changes: one row per run.
      const last = this.activity[0];
      if (last && last.member === ev.member && last.label === ev.label && ev.time - last.time < 15_000) last.time = ev.time;
      else {
        this.activity.unshift({ member: ev.member, name: who?.name || '?', color: who?.color || '#888', label: ev.label, time: ev.time });
        if (this.activity.length > 60) this.activity.pop();
      }
      if (who) this.checkConflict(who, ev.label, ev.ops);
    }
    if (foreign) {
      let local = this.confirmed;
      for (const p of this.pending) local = applyOps(local, p.ops);
      this.history.applyRemote(local);
    }
    if (r.members) { this.members = r.members; this.pv = r.presenceVersion; }
    if (r.requests) {
      const before = new Map(this.requests.map((x) => [x.id, x.status]));
      for (const q of r.requests) {
        const was = before.get(q.id);
        if (was === undefined && this.role === 'host' && q.status === 'pending') this.onRequest(q, true);
        else if (was && was !== q.status) this.onRequest(q, false);
      }
      this.requests = r.requests;
    }
    else if (r.presenceVersion) this.pv = Math.max(this.pv, r.presenceVersion);
    this.savedSeq = r.savedSeq ?? this.savedSeq;
    this.updateUnsaved();
    this.onChange();
  }

  private checkConflict(who: Member, label: string, ops: Op[]): void {
    const now = Date.now();
    if (now - this.lastNotice < 3000) return;
    for (const p of touchedPaths(ops)) {
      for (const [mine, t] of this.recentMine) {
        if (now - t > 5000) continue;
        if (mine === p || mine.startsWith(`${p}/`) || p.startsWith(`${mine}/`)) {
          this.lastNotice = now;
          this.onConflict(who, label);
          return;
        }
      }
    }
  }

  private updateUnsaved(): void {
    const unsaved = this.seq > this.savedSeq || this.pending.length > 0;
    if (this.history.unsaved !== unsaved) { this.history.unsaved = unsaved; this.history.markSaved(); }
  }

  private setStatus(s: CollabStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.onStatus(s);
    this.onChange();
  }

  /** Changes this editor made that the room has not confirmed yet. */
  get unsent(): number { return this.pending.length; }

  /* ------------------------------------------------------------ presence */

  setPresence(patch: Partial<Presence>): void {
    this.presenceState = { ...this.presenceState, ...patch };
    if (this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      const text = JSON.stringify(this.presenceState);
      if (text === this.lastPresenceSent || this.status !== 'online') return;
      this.lastPresenceSent = text;
      this.transport.presence(this.token, this.presenceState).catch(() => { this.lastPresenceSent = ''; });
    }, 120);
  }

  get presence(): Presence { return this.presenceState; }

  /* ------------------------------------------------------------ roles (1.4) */

  /** This member as the room sees them now (the role can change while in the room). */
  get self(): Member { return this.members.find((m) => m.id === this.me.id) || this.me; }

  /** Rooms from before 1.4 have no roles: everyone may edit everything. */
  get hasRoles(): boolean { return this.role === 'host' || this.self.role !== undefined; }

  actor(): Actor {
    const m = this.self;
    if (this.role === 'host' || m.role === 'host') return { host: true, perms: [...PERMS], personId: 'host', name: m.name };
    if (m.role === undefined) return { host: false, perms: [...PERMS], personId: null, name: m.name };
    return { host: false, perms: m.perms || [], personId: m.personId || null, name: m.name };
  }

  can(perm: Perm): boolean { return this.actor().perms.includes(perm); }

  request(kind: 'node' | 'chapter' | 'role', target: string | null, message = '', role: RoleId | null = null): Promise<AccessRequest> {
    return this.transport.call<AccessRequest>(this.token, 'request', { kind, target, message, role });
  }
  answer(id: string, approve: boolean): Promise<AccessRequest> { return this.transport.call(this.token, 'answer', { id, approve }); }
  setRole(memberId: string, role: RoleId, perms?: Perm[]): Promise<Member> { return this.transport.call(this.token, 'setRole', { memberId, role, perms }); }
  bindPerson(memberId: string, personId: string | null): Promise<Member> { return this.transport.call(this.token, 'bindPerson', { memberId, personId }); }
  invites(): Promise<Invite[]> { return this.transport.call(this.token, 'invites', {}); }
  roomHistory(opts: { member?: string | null; limit?: number } = {}): Promise<RoomHistory> { return this.transport.call(this.token, 'history', opts); }

  /** Other people in the room right now. */
  others(): Member[] { return this.members.filter((m) => m.id !== this.me.id && m.online); }

  /** Who else is changing this (a layer being dragged, a line being typed)? */
  lockedBy(kind: NonNullable<Presence['editing']>['kind'], id: string): Member | null {
    return this.others().find((m) => m.presence?.editing?.kind === kind && m.presence.editing.id === id) || null;
  }

  /* ------------------------------------------------------------ saving / leaving */

  async save(): Promise<void> {
    // Wait (briefly) for this editor's changes to reach the room first.
    for (let i = 0; i < 40 && this.pending.length && this.status === 'online'; i++) await sleep(50);
    const r = await this.transport.save(this.token);
    this.savedSeq = Math.max(this.savedSeq, r.seq);
    this.updateUnsaved();
    this.onChange();
  }

  async leave(): Promise<void> {
    this.stopped = true;
    this.abort?.abort();
    clearTimeout(this.presenceTimer);
    await this.transport.leave(this.token).catch(() => {});
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
