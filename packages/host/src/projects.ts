import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { atomicWrite, exists, isDir, readJson, copyDir } from './fsutil';
import { splitProject, joinProject, fileText, NODE_DIR } from '@vne/core';

export const PROJECT_FILE = 'project.vne.json';
export const META_DIR = '.vne';
const BACKUPS = 10;
const GITIGNORE = `${META_DIR}/autosave.json\n${META_DIR}/backups/\n${META_DIR}/editor.json\nexports/\n`;

/**
 * Read a project folder into one JSON text: `project.vne.json`, plus `nodes/*.json` and
 * `.vne/editor.json` when it uses the split layout (format 7). Also returns the time of the
 * newest file. Throws when a file cannot be read.
 */
export async function readProjectJson(dir: string): Promise<{ json: string; mtimeMs: number }> {
  const file = path.join(dir, PROJECT_FILE);
  const text = await fsp.readFile(file, 'utf8');
  const main = JSON.parse(text);
  let mtimeMs = (await fsp.stat(file)).mtimeMs;
  if (!main || typeof main !== 'object' || !main.nodeFiles) return { json: text, mtimeMs };
  const ndir = path.join(dir, NODE_DIR);
  const names = (await fsp.readdir(ndir).catch(() => [] as string[])).filter((n) => n.endsWith('.json')).sort();
  const nodes: unknown[] = [];
  for (const n of names) {
    const f = path.join(ndir, n);
    try { nodes.push(JSON.parse(await fsp.readFile(f, 'utf8'))); } catch (err: any) { throw new Error(`${NODE_DIR}/${n}: ${err?.message || err}`); }
    mtimeMs = Math.max(mtimeMs, (await fsp.stat(f)).mtimeMs);
  }
  let editor: unknown;
  try { editor = JSON.parse(await fsp.readFile(path.join(dir, META_DIR, 'editor.json'), 'utf8')); } catch { /* none yet */ }
  const project = joinProject(main, nodes, editor, new Date(mtimeMs).toISOString());
  return { json: JSON.stringify(project), mtimeMs };
}

/**
 * Write a project in the split layout (format 7 and later; older formats stay one file).
 * Only files whose text changed are written; node files of deleted nodes are removed.
 */
export async function writeProjectFiles(dir: string, json: string): Promise<void> {
  const project = JSON.parse(json);
  if (!(Number(project.formatVersion) >= 7)) { await atomicWrite(path.join(dir, PROJECT_FILE), json); return; }
  const split = splitProject(project);
  const ndir = path.join(dir, NODE_DIR);
  await fsp.mkdir(ndir, { recursive: true });
  const writeIfChanged = async (f: string, text: string) => {
    try { if ((await fsp.readFile(f, 'utf8')) === text) return; } catch { /* new file */ }
    await atomicWrite(f, text);
  };
  for (const [name, node] of Object.entries(split.nodes)) await writeIfChanged(path.join(ndir, name), fileText(node));
  for (const name of await fsp.readdir(ndir)) if (name.endsWith('.json') && !(name in split.nodes)) await fsp.rm(path.join(ndir, name), { force: true });
  if (split.editor) {
    await fsp.mkdir(path.join(dir, META_DIR), { recursive: true });
    await writeIfChanged(path.join(dir, META_DIR, 'editor.json'), fileText(split.editor));
  }
  // The main file last: a project is only seen as split once all its node files are there.
  await writeIfChanged(path.join(dir, PROJECT_FILE), fileText(split.main));
  // Older projects get the editor state ignored by Git too.
  const gi = path.join(dir, '.gitignore');
  try { const cur = await fsp.readFile(gi, 'utf8'); if (!cur.includes(`${META_DIR}/editor.json`)) await atomicWrite(gi, `${cur.replace(/\n?$/, '\n')}${META_DIR}/editor.json\n`); } catch { /* no .gitignore */ }
}

export interface OpenResult {
  path: string;
  json: string;
  /** Newer unsaved state found from autosave (crash recovery). */
  recovery: { json: string; time: string } | null;
}

/** Accept a project folder or the project file itself. */
export async function resolveProjectDir(p: string): Promise<string> {
  if (await isDir(p)) {
    if (await exists(path.join(p, PROJECT_FILE))) return p;
    throw new Error(`No ${PROJECT_FILE} in ${p}`);
  }
  if (path.basename(p) === PROJECT_FILE) return path.dirname(p);
  throw new Error(`Not a project: ${p}`);
}

export async function createProjectFolder(dir: string, json: string): Promise<string> {
  if (await exists(path.join(dir, PROJECT_FILE))) throw new Error('A project already exists in this folder.');
  await fsp.mkdir(dir, { recursive: true });
  for (const sub of ['assets/images', 'assets/audio', 'assets/video', 'assets/fonts', 'modules', META_DIR]) await fsp.mkdir(path.join(dir, sub), { recursive: true });
  await writeProjectFiles(dir, json);
  await atomicWrite(path.join(dir, '.gitignore'), GITIGNORE);
  return dir;
}

/** Copy a template/example project (with its assets and modules) to a new folder. */
export async function copyProjectFolder(src: string, dest: string): Promise<void> {
  if (await exists(path.join(dest, PROJECT_FILE))) throw new Error('A project already exists in this folder.');
  await copyDir(src, dest, (rel) => !rel.startsWith(`${META_DIR}/`) && rel !== META_DIR && !rel.startsWith('exports'));
}

export async function openProjectFolder(p: string): Promise<OpenResult> {
  const dir = await resolveProjectDir(p);
  let json: string;
  let mtimeMs: number;
  try {
    ({ json, mtimeMs } = await readProjectJson(dir));
  } catch (err: any) {
    // A project file is damaged: fall back to the newest backup so the creator does not lose work.
    const b = await newestBackup(dir);
    if (!b) throw new Error(`The project file could not be read (${err?.message || err}) and there is no backup.`);
    json = await fsp.readFile(b, 'utf8');
    return { path: dir, json, recovery: { json, time: (await fsp.stat(b)).mtime.toISOString() } };
  }
  let recovery: OpenResult['recovery'] = null;
  const auto = path.join(dir, META_DIR, 'autosave.json');
  if (await exists(auto)) {
    const a = await fsp.stat(auto);
    if (a.mtimeMs > mtimeMs + 1000) {
      try {
        const aj = await fsp.readFile(auto, 'utf8');
        JSON.parse(aj);
        if (aj !== json) recovery = { json: aj, time: a.mtime.toISOString() };
      } catch { /* damaged autosave is ignored */ }
    }
  }
  return { path: dir, json, recovery };
}

export async function saveProjectFile(dir: string, json: string): Promise<{ time: string }> {
  JSON.parse(json); // never write something we cannot read back
  // Each save is kept as one file in the backups (the newest one restores a damaged project).
  const bdir = path.join(dir, META_DIR, 'backups');
  await fsp.mkdir(bdir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await atomicWrite(path.join(bdir, `project-${stamp}.json`), json).catch(() => {});
  const list = (await fsp.readdir(bdir)).filter((f) => f.startsWith('project-')).sort();
  for (const old of list.slice(0, Math.max(0, list.length - BACKUPS))) await fsp.rm(path.join(bdir, old), { force: true });
  await writeProjectFiles(dir, json);
  await fsp.rm(path.join(dir, META_DIR, 'autosave.json'), { force: true });
  return { time: new Date().toISOString() };
}

export async function writeAutosave(dir: string, json: string): Promise<void> {
  JSON.parse(json);
  await atomicWrite(path.join(dir, META_DIR, 'autosave.json'), json);
}

export async function clearAutosave(dir: string): Promise<void> {
  await fsp.rm(path.join(dir, META_DIR, 'autosave.json'), { force: true });
}

async function newestBackup(dir: string): Promise<string | null> {
  const bdir = path.join(dir, META_DIR, 'backups');
  if (!(await exists(bdir))) return null;
  const list = (await fsp.readdir(bdir)).filter((f) => f.startsWith('project-')).sort();
  return list.length ? path.join(bdir, list[list.length - 1]) : null;
}

/* ------------------------------------------------------------------ */
/* Recent projects                                                      */
/* ------------------------------------------------------------------ */

export interface RecentEntry { path: string; name: string; opened: string }

export class RecentList {
  constructor(private file: string) {}
  async list(): Promise<RecentEntry[]> {
    try {
      const all: RecentEntry[] = await readJson(this.file);
      const out: RecentEntry[] = [];
      for (const r of all) if (await exists(path.join(r.path, PROJECT_FILE))) out.push(r);
      return out;
    } catch { return []; }
  }
  async add(p: string, name: string): Promise<void> {
    const list = (await this.list()).filter((r) => r.path !== p);
    list.unshift({ path: p, name, opened: new Date().toISOString() });
    await atomicWrite(this.file, JSON.stringify(list.slice(0, 20), null, 2));
  }
  async remove(p: string): Promise<void> {
    await atomicWrite(this.file, JSON.stringify((await this.list()).filter((r) => r.path !== p), null, 2));
  }
}
