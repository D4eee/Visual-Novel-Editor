/** Client for the host API. Uses Electron IPC when available, otherwise HTTP (browser mode). */

declare global {
  interface Window {
    vneHost?: {
      invoke(name: string, args: unknown): Promise<any>;
      newWindow(): Promise<boolean>;
      onCommand(fn: (cmd: string) => void): () => void;
      setLocale?(locale: string): Promise<boolean>;
      setZoom?(factor: number): Promise<number>;
      setVibrancy?(mode: 'dark' | 'light' | null): Promise<boolean>;
      setAppIcon?(data: string | null): Promise<boolean>;
      pathForFile(file: File): string;
    };
  }
}

export interface HostInfo {
  mode: 'electron' | 'browser';
  platform: string;
  arch: string;
  home: string;
  userDataDir: string;
  libraryDir: string;
  urlBase: string;
  nativeDialogs: boolean;
  electronVersion: string;
  examplesDir: string;
  /** Packaged app: examples open as a personal copy. */
  examplesReadOnly?: boolean;
  effectPresetsDir?: string;
}

export class HostError extends Error {}

/**
 * Projects opened from someone else's room: their project-scoped calls (those with a
 * `path` argument) go to that room instead of this computer.
 */
const remoteProjects = new Map<string, (name: string, args: any) => Promise<any>>();
export function routeRemoteProject(path: string, handler: ((name: string, args: any) => Promise<any>) | null): void {
  if (handler) remoteProjects.set(path, handler); else remoteProjects.delete(path);
}

/** This page was opened from a room (a browser joining a shared project): there is no local host. */
export const guestPage: { guest: boolean; room?: string } | null = (globalThis as any).__VNE_COLLAB__ || null;
let guestToken = '';

/** Files a browser guest picked (they are sent to the room as data). */
const guestFiles = new Map<string, File>();
export function guestFile(path: string): File | null { return guestFiles.get(path) || null; }
/** The browser's own file picker; returns names that `guestFile` turns back into files. */
export function pickLocalFiles(extensions?: string[], multiple = true): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    if (extensions?.length) input.accept = extensions.map((e) => `.${e}`).join(',');
    input.onchange = () => {
      const out: string[] = [];
      for (const f of Array.from(input.files || [])) { const key = `guestfile:${Math.random().toString(36).slice(2)}/${f.name}`; guestFiles.set(key, f); out.push(key); }
      resolve(out);
    };
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}
export function setGuestToken(token: string): void { guestToken = token; }

export async function call<T = any>(name: string, args: unknown = {}): Promise<T> {
  const p = (args as any)?.path;
  if (typeof p === 'string' && remoteProjects.has(p)) return remoteProjects.get(p)!(name, args);
  if (guestPage) {
    const res = await fetch(new URL(`collab/api/${encodeURIComponent(name)}`, location.href), { method: 'POST', headers: { 'Content-Type': 'application/json', ...(guestToken ? { 'X-VNE-Token': guestToken } : {}) }, body: JSON.stringify(args ?? {}) });
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (data.error) throw new HostError(data.error);
    return data.result as T;
  }
  if (window.vneHost) {
    try {
      return await window.vneHost.invoke(name, args);
    } catch (err: any) {
      // Electron prefixes messages with "Error invoking remote method ...: Error: "
      throw new HostError(String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
  }
  const res = await fetch(`/api/${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args ?? {}) });
  const data = await res.json();
  if (data.error) throw new HostError(data.error);
  return data.result as T;
}

let info: HostInfo | null = null;

export async function hostInfo(): Promise<HostInfo> {
  if (!info) info = await call<HostInfo>('info');
  return info;
}

export function isElectron(): boolean {
  return !!window.vneHost;
}

/** Path of a file dropped from the OS, when the platform exposes it. */
export function droppedPath(file: File): string | null {
  if (window.vneHost) return window.vneHost.pathForFile(file) || null;
  return null;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function joinPath(...parts: string[]): string {
  const sep = parts[0]?.includes('\\') && !parts[0].includes('/') ? '\\' : '/';
  return parts.filter(Boolean).join(sep).replace(/[\\/]+/g, sep);
}

export function baseName(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() || p;
}
