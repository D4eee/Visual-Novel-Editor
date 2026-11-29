/**
 * The collaboration server: shares one room over HTTP so others can join, from the editor
 * ("Join a room") or from a web browser (the editor itself is served at `/`).
 *
 * Everything is plain HTTP + JSON (see docs/collab/PROTOCOL.md), so it works on a local
 * network and through any tunnel, reverse proxy or virtual-LAN tool. The server can listen
 * on any address and port, and a public address (for example a tunnel's URL) can be set so
 * that invitations point at it.
 */
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { mimeOf, within } from '../fsutil';
import { importAssets, missingAssets, type IncomingFile } from '../assets';
import { Room, RoomError, PROTOCOL_VERSION } from './room';

export interface CollabServerOptions {
  /** Interface to listen on (default all: 0.0.0.0). */
  bind?: string;
  /** Port (default 5280; the next free one is used when it is taken, unless `strictPort`). */
  port?: number;
  strictPort?: boolean;
  /** The address others should use, when it is not a local one (a tunnel or proxy URL). */
  publicUrl?: string | null;
}

export interface CollabServerDeps {
  editorDir: string;
  version: string;
  /** The modules a project uses (with their folders). */
  listModules: (projectDir: string) => Promise<{ dir: string; baseUrl: string; [k: string]: unknown }[]>;
}

const MAX_BODY = 600 * 1024 * 1024;

export class CollabServer {
  private server: http.Server | null = null;
  /** Folders members may read: 0 is the project, the others are module folders. */
  private roots: string[] = [];
  port = 0;
  bind = '0.0.0.0';
  publicUrl: string | null = null;

  constructor(readonly room: Room, private deps: CollabServerDeps) {
    this.roots = [room.projectDir];
  }

  async start(opts: CollabServerOptions = {}): Promise<void> {
    this.bind = opts.bind || process.env.VNE_COLLAB_BIND || '0.0.0.0';
    this.publicUrl = cleanUrl(opts.publicUrl ?? process.env.VNE_COLLAB_PUBLIC_URL ?? null);
    let port = Number(opts.port || process.env.VNE_COLLAB_PORT || 5280);
    for (let i = 0; i < (opts.strictPort ? 1 : 20); i++, port++) {
      try { await this.listen(port); this.port = port; return; } catch (err: any) {
        if (err?.code !== 'EADDRINUSE' && err?.code !== 'EACCES') throw err;
        if (opts.strictPort || i === 19) throw new Error(`Port ${port} is in use.`);
      }
    }
  }

  private listen(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => { this.handle(req, res).catch((err) => send(res, 500, { error: String(err?.message || err) })); });
      srv.keepAliveTimeout = 35_000;
      srv.requestTimeout = 0;
      srv.once('error', reject);
      srv.listen(port, this.bind, () => { srv.off('error', reject); this.server = srv; resolve(); });
    });
  }

  async stop(): Promise<void> {
    this.room.close();
    const srv = this.server;
    this.server = null;
    if (!srv) return;
    // Let waiting polls hear that the room closed, then stop.
    await new Promise((r) => setTimeout(r, 300));
    await new Promise<void>((resolve) => { srv.close(() => resolve()); (srv as any).closeAllConnections?.(); });
  }

  /** Addresses others can use: the public one first, then this computer's network addresses. */
  addresses(): { label: string; url: string; kind: 'public' | 'lan' | 'local' }[] {
    const out: { label: string; url: string; kind: 'public' | 'lan' | 'local' }[] = [];
    if (this.publicUrl) out.push({ label: 'public', url: this.publicUrl, kind: 'public' });
    const any = this.bind === '0.0.0.0' || this.bind === '::';
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (!any && a.address !== this.bind) continue;
      out.push({ label: name, url: `http://${a.address}:${this.port}/`, kind: 'lan' });
    }
    out.push({ label: 'this computer', url: `http://127.0.0.1:${this.port}/`, kind: 'local' });
    return out;
  }

  /* ------------------------------------------------------------ requests */

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url || '/', 'http://x');
    const p = decodeURIComponent(url.pathname);
    cors(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (p.startsWith('/collab/f/')) { await this.file(req, res, p.slice('/collab/f/'.length)); return; }
    if (p === '/collab/info' && req.method === 'GET') { send(res, 200, this.info()); return; }
    if (p.startsWith('/collab/') && req.method === 'POST') {
      let body: any;
      try { body = await readBody(req); } catch (err: any) { send(res, 413, { error: String(err?.message || err) }); return; }
      const token = String(req.headers['x-vne-token'] || body?.token || '');
      try {
        send(res, 200, { result: await this.api(p.slice('/collab/'.length), body || {}, token, req) });
      } catch (err: any) {
        const status = err instanceof RoomError ? err.status : 400;
        send(res, status, { error: String(err?.message || err), code: err instanceof RoomError ? err.code : 'error' });
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    // The editor for people who join from a browser.
    if (p === '/collab/boot.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(`window.__VNE_COLLAB__ = ${JSON.stringify({ guest: true, protocol: PROTOCOL_VERSION, room: this.room.name })};\n`);
      return;
    }
    let rel = p === '/' || p === '' ? 'index.html' : p.replace(/^\/+/, '');
    if (rel.startsWith('editor/')) rel = rel.slice('editor/'.length);
    if (rel === 'index.html') {
      const html = await fsp.readFile(path.join(this.deps.editorDir, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(html.replace('<script type="module"', '<script src="./collab/boot.js"></script>\n<script type="module"'));
      return;
    }
    let file: string;
    try { file = within(this.deps.editorDir, rel); } catch { res.writeHead(404); res.end(); return; }
    await sendFile(req, res, file);
  }

  info() {
    return { app: 'visual-novel-editor', protocol: PROTOCOL_VERSION, version: this.deps.version, room: { name: this.room.name, open: !this.room.closed && this.room.allowJoin } };
  }

  /** The room methods, and the few editor (host API) methods members may use. */
  private async api(name: string, body: any, token: string, req: http.IncomingMessage): Promise<unknown> {
    const room = this.room;
    switch (name) {
      case 'join': return room.join({ code: body.code, name: body.name, kind: body.kind === 'browser' ? 'browser' : 'desktop' }, req.socket.remoteAddress || 'unknown');
      case 'push': return room.push(token, body);
      case 'poll': return room.poll(token, Number(body.since) || 0, Number(body.pv) || 0, Math.min(Number(body.wait ?? 25_000), 30_000));
      case 'presence': room.presence(token, body.presence || {}); return true;
      case 'leave': room.leave(token); return true;
      case 'save': room.member(token); return room.save();
    }
    if (!name.startsWith('api/')) throw new RoomError(`Unknown method ${name}`, 404);
    const method = name.slice(4);
    if (method === 'info') return guestInfo(this.deps.version);
    // A browser's own preset libraries: empty (they live on each person's computer).
    if (method === 'elementPresets.list' || method === 'effectPresets.list' || method === 'library.list') return [];
    room.member(token);
    const dir = room.projectDir;
    switch (method) {
      case 'assets.import': {
        // Files only come as data: a path would read the host's own disk.
        const all: any[] = Array.isArray(body.files) ? body.files : [];
        const files: IncomingFile[] = all.filter((f) => typeof f?.dataBase64 === 'string' && f.dataBase64).map((f) => ({ name: String(f.name || 'file'), dataBase64: f.dataBase64 }));
        const r = await importAssets(dir, files, room.state.assets || []);
        for (const f of all) if (!(typeof f?.dataBase64 === 'string' && f.dataBase64)) r.errors.push(`${String(f?.name || 'file')}: files must be sent as data`);
        return r;
      }
      case 'assets.missing': return missingAssets(dir, body.assets || []);
      case 'modules.list': {
        const mods = await this.deps.listModules(dir);
        return mods.map((m) => ({ ...m, dir: '', baseUrl: this.fileUrl(token, m.dir) }));
      }
      case 'project.save': return room.save();
      case 'project.autosave': case 'project.clearAutosave': return true;
    }
    throw new RoomError(`"${method}" is only available to the person sharing the project.`, 403, 'host-only');
  }

  /** URL (relative to the server) of a folder members may read. */
  fileUrl(token: string, dir: string): string {
    let i = this.roots.findIndex((r) => path.resolve(r) === path.resolve(dir));
    if (i < 0) { this.roots.push(path.resolve(dir)); i = this.roots.length - 1; }
    return `collab/f/${token}/${i}/`;
  }

  private async file(req: http.IncomingMessage, res: http.ServerResponse, rest: string): Promise<void> {
    const [token, idx, ...parts] = rest.split('/');
    const root = this.roots[Number(idx)];
    if (!this.room.hasToken(token) || !root) { res.writeHead(403); res.end(); return; }
    let file: string;
    try { file = within(root, parts.join('/')); } catch { res.writeHead(404); res.end(); return; }
    // Never hand out the project's private folder (autosaves, backups, editor state).
    if (path.relative(root, file).split(path.sep)[0] === '.vne') { res.writeHead(404); res.end(); return; }
    await sendFile(req, res, file);
  }
}

export function guestInfo(version: string) {
  return { mode: 'browser', platform: 'guest', arch: '', home: '', userDataDir: '', libraryDir: '', urlBase: '', nativeDialogs: false, electronVersion: '', examplesDir: '', guest: true, version };
}

function cors(res: http.ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, x-vne-token, range');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'content-range, content-length');
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  if (res.headersSent) { res.end(); return; }
  const text = JSON.stringify(body ?? null);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

async function readBody(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('Request too large');
    chunks.push(c as Buffer);
  }
  if (!size) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const cleanUrl = (u: string | null | undefined) => {
  const s = String(u || '').trim();
  if (!s) return null;
  const withScheme = /^[a-z][\w+.-]*:\/\//i.test(s) ? s : `http://${s}`;
  return withScheme.endsWith('/') ? withScheme : `${withScheme}/`;
};

async function sendFile(req: http.IncomingMessage, res: http.ServerResponse, file: string): Promise<void> {
  let st: fs.Stats;
  try { st = await fsp.stat(file); } catch { res.writeHead(404); res.end('Not found'); return; }
  if (!st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
  const headers: Record<string, string | number> = { 'Content-Type': mimeOf(file), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? Number(m[1]) : 0;
    const end = m && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}
