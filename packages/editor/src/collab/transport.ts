/**
 * How the editor reaches a room. Two transports are built in:
 *  - `http`: a room on another computer, at an http(s) address (local network, tunnel, proxy);
 *  - `host`: the room this editor itself shares (through the host API, no network).
 *
 * Other tools (a tunnel or virtual-LAN app, a module) can add their own with
 * `registerCollabTransport`, for addresses they recognise (for example `mylan://studio`).
 * Every transport speaks the same messages; see docs/collab/PROTOCOL.md.
 */
import type { Op, Perm, RoleId, Denial } from '@vne/core';
import { call } from '../host';

export type MemberKind = 'host' | 'desktop' | 'browser';
export interface Presence {
  nodeId?: string | null;
  selection?: string[];
  cursor?: { x: number; y: number } | null;
  editing?: { kind: 'layer' | 'line' | 'text' | 'node'; id: string } | null;
}
export interface Member {
  id: string; name: string; color: string; kind: MemberKind; joined: number; online: boolean; presence: Presence | null;
  /** 1.4 rooms: role, effective permissions and the team person. Older rooms: absent (everyone edits). */
  role?: RoleId | 'host';
  custom?: Perm[];
  perms?: Perm[];
  personId?: string | null;
}
export interface AccessRequest { id: string; member: string; name: string; time: number; kind: 'node' | 'chapter' | 'role'; target?: string | null; role?: RoleId | null; message?: string; status: 'pending' | 'approved' | 'denied' }
export interface Invite { code: string; role: RoleId; personId?: string | null; name?: string }
export interface RoomHistory { events: { seq: number; member: string; name: string; color: string; label: string; time: number; nodes: string[] }[]; people: { id: string; name: string; color: string; online: boolean }[] }
export interface ChangeEvent { seq: number; member: string; cid: string; label: string; ops: Op[]; time: number }
export interface PollResult { seq: number; changes?: ChangeEvent[]; project?: unknown; members?: Member[]; requests?: AccessRequest[]; presenceVersion: number; savedSeq: number; closed?: boolean }
export interface JoinResult { token: string; member: Member; seq: number; project: unknown; members: Member[]; presenceVersion: number; savedSeq: number; room: { id: string; name: string } }

/** The room protocol this editor speaks (2: roles and assignments, 1.4). */
export const PROTOCOL = 2;

export class CollabError extends Error {
  constructor(message: string, readonly status = 0, readonly code = 'network', readonly detail?: Denial) { super(message); }
}

export interface CollabTransport {
  readonly kind: string;
  /** Shown to people (the address joined). */
  readonly address: string;
  join(req: { code: string; name: string; kind: MemberKind }): Promise<JoinResult>;
  push(token: string, change: { cid: string; ops: Op[]; label: string }): Promise<{ seq: number; duplicate?: boolean }>;
  poll(token: string, since: number, pv: number, wait: number, signal?: AbortSignal): Promise<PollResult>;
  presence(token: string, presence: Presence): Promise<void>;
  save(token: string): Promise<{ time: string; seq: number }>;
  leave(token: string): Promise<void>;
  /** Other room methods (1.4): request, answer, setRole, bindPerson, invites, history. */
  call<T = any>(token: string, action: string, body?: unknown): Promise<T>;
  /** Host API methods a member may use in the room (assets.import, modules.list…). */
  api(token: string, method: string, args: unknown): Promise<any>;
  /** URL prefix of the project's files (assets). */
  fileBase(token: string): string;
  /** Make a URL the server returned (relative to it) absolute. */
  resolve(url: string): string;
}

/* ------------------------------------------------------------------ http */

/** Normalise what people type: "192.168.1.5:5280", "http://…/", an invitation link. */
export function normaliseAddress(input: string): { base: string; code: string | null } {
  let s = input.trim();
  let code: string | null = null;
  const m = /[#?&]code=([A-Za-z0-9]{4,12})/.exec(s);
  if (m) { code = m[1].toUpperCase(); s = s.replace(/[#?].*$/, ''); }
  if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = `http://${s}`;
  const u = new URL(s);
  if (!u.port && u.protocol === 'http:' && !/\/./.test(u.pathname) && /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) u.port = '5280';
  let base = `${u.protocol}//${u.host}${u.pathname}`;
  if (!base.endsWith('/')) base += '/';
  return { base, code };
}

export class HttpTransport implements CollabTransport {
  readonly kind = 'http';
  constructor(readonly address: string) {}

  private async post<T>(name: string, body: unknown, token?: string, signal?: AbortSignal): Promise<T> {
    let res: Response;
    try {
      res = await fetch(new URL(`collab/${name}`, this.address), {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', ...(token ? { 'X-VNE-Token': token } : {}) },
        body: JSON.stringify(body ?? {}),
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      throw new CollabError(String(err?.message || err), 0, 'network');
    }
    let data: any = null;
    try { data = await res.json(); } catch { /* not JSON */ }
    if (!res.ok || data?.error) throw new CollabError(data?.error || `HTTP ${res.status}`, res.status, data?.code || 'error', data?.detail);
    return data.result as T;
  }

  async info(): Promise<{ app: string; protocol: number; version: string; room: { name: string; open: boolean } }> {
    let res: Response;
    try { res = await fetch(new URL('collab/info', this.address)); } catch (err: any) { throw new CollabError(String(err?.message || err)); }
    if (!res.ok) throw new CollabError(`HTTP ${res.status}`, res.status);
    return res.json();
  }

  join(req: { code: string; name: string; kind: MemberKind }) { return this.post<JoinResult>('join', { ...req, protocol: PROTOCOL }); }
  push(token: string, change: { cid: string; ops: Op[]; label: string }) { return this.post<{ seq: number; duplicate?: boolean }>('push', change, token); }
  poll(token: string, since: number, pv: number, wait: number, signal?: AbortSignal) { return this.post<PollResult>('poll', { since, pv, wait }, token, signal); }
  async presence(token: string, presence: Presence) { await this.post('presence', { presence }, token); }
  save(token: string) { return this.post<{ time: string; seq: number }>('save', {}, token); }
  async leave(token: string) { await this.post('leave', {}, token).catch(() => {}); }
  call<T = any>(token: string, action: string, body?: unknown) { return this.post<T>(action, body ?? {}, token); }
  api(token: string, method: string, args: unknown) { return this.post<any>(`api/${method}`, args, token); }
  fileBase(token: string) { return new URL(`collab/f/${token}/0/`, this.address).href; }
  resolve(url: string) { return new URL(url, this.address).href; }
}

/* ------------------------------------------------------------------ the room this editor shares */

export class HostTransport implements CollabTransport {
  readonly kind = 'host';
  constructor(readonly address: string, private projectDir: string, private localFileBase: string) {}
  join(): Promise<JoinResult> { throw new CollabError('The host joins when it starts sharing.'); }
  push(token: string, change: { cid: string; ops: Op[]; label: string }) { return call('collab.client', { action: 'push', token, ...change }); }
  poll(token: string, since: number, pv: number, wait: number) { return call<PollResult>('collab.client', { action: 'poll', token, since, pv, wait }); }
  async presence(token: string, presence: Presence) { await call('collab.client', { action: 'presence', token, presence }); }
  save(token: string) { return call('collab.client', { action: 'save', token }); }
  async leave() { /* stopping the room ends it */ }
  call<T = any>(token: string, action: string, body?: unknown): Promise<T> { return call<T>('collab.client', { ...(body as any || {}), action, token }); }
  api(_token: string, method: string, args: any) { return call(method, { ...(args || {}), path: this.projectDir }); }
  fileBase() { return this.localFileBase; }
  resolve(url: string) { return url; }
}

/* ------------------------------------------------------------------ plug-in transports */

export interface TransportFactory {
  /** A short name, for diagnostics. */
  id: string;
  /** Does this factory handle the address? (Checked before the built-in http one.) */
  accepts(address: string): boolean;
  create(address: string): CollabTransport;
}

const factories: TransportFactory[] = [];

/**
 * Add a way to reach rooms (for example through a tunnel or virtual-LAN tool that gives
 * rooms their own addresses). Returns a function that removes it again.
 */
export function registerCollabTransport(f: TransportFactory): () => void {
  factories.unshift(f);
  return () => { const i = factories.indexOf(f); if (i >= 0) factories.splice(i, 1); };
}

export function transportFor(address: string): { transport: CollabTransport; code: string | null } {
  for (const f of factories) if (f.accepts(address)) return { transport: f.create(address), code: null };
  const { base, code } = normaliseAddress(address);
  return { transport: new HttpTransport(base), code };
}

// Other software running in the page (a module, a tunnel tool's script) can find this.
(globalThis as any).vneCollab = { registerCollabTransport, version: 1 };
