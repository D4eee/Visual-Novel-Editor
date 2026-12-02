/**
 * Publishing helpers (1.6): a Steam upload folder (SteamPipe scripts, content per platform,
 * the achievements list) and a cache for compressed export copies.
 */
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import type { Project } from '@vne/core';
import { steamBuildScripts, achievementsCsv, achievementsOf } from '@vne/core';

async function copyTree(src: string, dest: string): Promise<void> {
  const st = await fsp.lstat(src);
  if (st.isSymbolicLink()) { await fsp.symlink(await fsp.readlink(src), dest).catch(() => {}); return; }
  if (st.isDirectory()) {
    await fsp.mkdir(dest, { recursive: true });
    for (const n of await fsp.readdir(src)) await copyTree(path.join(src, n), path.join(dest, n));
    return;
  }
  await fsp.copyFile(src, dest);
}

/**
 * Build `<outDir>/<name>-steam/`: content/<mac|win>/ from the exported apps, scripts/*.vdf,
 * achievements.csv and a README with the upload command.
 */
export async function steamPackage(outDir: string, project: Project, outputs: { target: string; path: string }[]): Promise<{ path: string; platforms: string[] }> {
  const name = (project.settings.title || project.name).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'game';
  const root = path.join(path.resolve(outDir), `${name}-steam`);
  await fsp.rm(root, { recursive: true, force: true });
  await fsp.mkdir(path.join(root, 'output'), { recursive: true });
  const platforms: ('mac' | 'win')[] = [];
  for (const o of outputs) {
    const pf = o.target.startsWith('mac') ? 'mac' : o.target.startsWith('win') ? 'win' : null;
    if (!pf || platforms.includes(pf)) continue;
    const content = path.join(root, 'content', pf);
    await fsp.mkdir(content, { recursive: true });
    // mac: the .app bundle; Windows: the folder holding the .exe.
    const src = pf === 'mac' ? o.path : path.dirname(o.path);
    await copyTree(src, pf === 'mac' ? path.join(content, path.basename(o.path)) : content);
    await fsp.rm(path.join(content, '.vne-export'), { force: true });
    platforms.push(pf);
  }
  for (const [rel, text] of Object.entries(steamBuildScripts(project, platforms))) {
    await fsp.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await fsp.writeFile(path.join(root, rel), text);
  }
  if (achievementsOf(project).length) await fsp.writeFile(path.join(root, 'achievements.csv'), achievementsCsv(project));
  const appId = (project.settings as any).publish?.steam?.appId || '<app id>';
  await fsp.writeFile(path.join(root, 'README.txt'), [
    `Steam upload folder for "${project.settings.title || project.name}"`,
    '',
    'content/    the game for each platform (one depot each)',
    'scripts/    SteamPipe build scripts',
    'achievements.csv  achievement API names, names and descriptions for the Steamworks site',
    '',
    'Upload with SteamCMD (from the Steamworks SDK, tools/ContentBuilder):',
    `  steamcmd +login <account> +run_app_build "${path.join(root, 'scripts', `app_build_${appId}.vdf`)}" +quit`,
    '',
    'Achievements reach Steam when the game can talk to the Steam client:',
    'put the steamworks.js package (npm) in the app folder next to main.js',
    '(Contents/Resources/app/node_modules/steamworks.js on macOS, resources/app/node_modules/steamworks.js on Windows).',
    'The game then calls it with the API names listed in achievements.csv.',
    '',
  ].join('\n'));
  return { path: root, platforms };
}

/* ------------------------------------------------------------------ compressed copies */

const KEY = /^[\w-]{4,96}$/;
const EXT = /^(webp|ogg|opus|avif|jpg|png|m4a|mp3)$/;

export class ExportCache {
  constructor(readonly dir: string) {}
  file(key: string, ext: string): string {
    if (!KEY.test(key) || !EXT.test(ext)) throw new Error('Invalid cache key');
    return path.join(this.dir, `${key}.${ext}`);
  }
  async has(key: string, ext: string): Promise<{ path: string; size: number } | null> {
    const f = this.file(key, ext);
    try { const st = await fsp.stat(f); return st.size > 0 ? { path: f, size: st.size } : null; } catch { return null; }
  }
  async write(key: string, ext: string, base64: string): Promise<{ path: string; size: number }> {
    const f = this.file(key, ext);
    await fsp.mkdir(this.dir, { recursive: true });
    const buf = Buffer.from(base64, 'base64');
    await fsp.writeFile(f, buf);
    return { path: f, size: buf.length };
  }
  async clear(): Promise<void> { await fsp.rm(this.dir, { recursive: true, force: true }); }
}

/** Sizes of asset files on disk (missing files: -1). */
export async function assetSizes(projectDir: string, assets: { id: string; path: string }[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const root = path.resolve(projectDir);
  for (const a of assets) {
    const f = path.resolve(root, a.path);
    if (!f.startsWith(root + path.sep)) { out[a.id] = -1; continue; }
    try { out[a.id] = (await fsp.stat(f)).size; } catch { out[a.id] = -1; }
  }
  return out;
}
