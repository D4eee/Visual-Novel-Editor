/**
 * External command-line tools the editor can use (1.6), installed by the user:
 * - Plugalyzer (https://github.com/CrushedPixel/Plugalyzer): runs VST3 plugins over audio files
 *   offline, so the editor can bake plugin processing into a new audio asset.
 * - butler (itch.io's uploader): pushes an exported build to an itch.io page.
 * Their paths are set in the editor's preferences; nothing here is bundled.
 */
import { execFile, spawn } from 'node:child_process';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import type { Asset } from '@vne/core';
import { importAssets } from './assets';

function run(cmd: string, args: string[], timeoutMs = 10 * 60_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const e: any = new Error((String(stderr || '').trim() || err.message).slice(0, 2000));
        e.code = (err as any).code;
        reject(e);
      } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

const notFound = (tool: string, e: any) => (e?.code === 'ENOENT' ? new Error(`${tool} was not found. Set its path in Preferences → Tools.`) : e);

/* ------------------------------------------------------------------ VST3 */

/** Standard VST3 folders of this system. */
export function vst3Folders(): string[] {
  const home = os.homedir();
  if (process.platform === 'darwin') return ['/Library/Audio/Plug-Ins/VST3', path.join(home, 'Library/Audio/Plug-Ins/VST3')];
  if (process.platform === 'win32') return [path.join(process.env.CommonProgramFiles || 'C:\\Program Files\\Common Files', 'VST3'), path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData/Local'), 'Programs/Common/VST3')];
  return [path.join(home, '.vst3'), '/usr/lib/vst3', '/usr/local/lib/vst3'];
}

/** .vst3 bundles in the standard folders (and any extra folders). */
export async function scanVst3(extra: string[] = []): Promise<{ name: string; path: string }[]> {
  const out: { name: string; path: string }[] = [];
  const seen = new Set<string>();
  const walk = async (dir: string, depth: number) => {
    let names: string[] = [];
    try { names = await fsp.readdir(dir); } catch { return; }
    for (const n of names) {
      const p = path.join(dir, n);
      if (n.toLowerCase().endsWith('.vst3')) { if (!seen.has(p)) { seen.add(p); out.push({ name: n.replace(/\.vst3$/i, ''), path: p }); } continue; }
      if (depth < 2) { try { if ((await fsp.stat(p)).isDirectory()) await walk(p, depth + 1); } catch { /* skip */ } }
    }
  };
  for (const d of [...vst3Folders(), ...extra]) await walk(d, 0);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export interface VstParam { index: number; name: string; detail: string }

/** A plugin's parameters, as Plugalyzer lists them (the raw text is returned too). */
export async function vstParameters(tool: string, plugin: string): Promise<{ params: VstParam[]; raw: string }> {
  let r;
  try { r = await run(tool, ['listParameters', `--plugin=${plugin}`], 60_000); } catch (e) { throw notFound('Plugalyzer', e); }
  const raw = `${r.stdout}${r.stderr ? `\n${r.stderr}` : ''}`.trim();
  const params: VstParam[] = [];
  let last: VstParam | null = null;
  for (const line of raw.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s*[:.)\]-]\s*(.+?)\s*$/.exec(line);
    if (m) { last = { index: Number(m[1]), name: m[2], detail: '' }; params.push(last); continue; }
    if (last && line.trim()) last.detail = `${last.detail}${last.detail ? ' · ' : ''}${line.trim()}`.slice(0, 200);
  }
  return { params, raw: raw.slice(0, 20_000) };
}

export interface VstStep { plugin: string; params?: Record<string, string>; preset?: string | null }

/**
 * Run a chain of plugins over a WAV (sent as base64 by the editor, which decodes any audio
 * format) and add the result to the project as a new asset.
 */
export async function vstProcess(opts: { tool: string; projectDir: string; wavBase64: string; name: string; chain: VstStep[]; existing: Asset[]; sampleRate?: number }): Promise<{ asset: Asset | null; log: string }> {
  if (!opts.chain.length) throw new Error('No plugins in the chain');
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'vne-vst-'));
  const log: string[] = [];
  try {
    let input = path.join(work, 'in.wav');
    await fsp.writeFile(input, Buffer.from(opts.wavBase64, 'base64'));
    for (let i = 0; i < opts.chain.length; i++) {
      const step = opts.chain[i];
      const output = path.join(work, `step${i + 1}.wav`);
      const args = ['process', `--plugin=${step.plugin}`, `--input=${input}`, `--output=${output}`, '--overwrite'];
      if (opts.sampleRate) args.push(`--sampleRate=${opts.sampleRate}`);
      for (const [k, v] of Object.entries(step.params || {})) if (k.trim() && String(v).trim()) args.push(`--param=${k.trim()}:${String(v).trim()}`);
      if (step.preset) args.push(`--preset=${step.preset}`);
      log.push(`$ plugalyzer ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
      try {
        const r = await run(opts.tool, args);
        if (r.stdout.trim()) log.push(r.stdout.trim().slice(0, 2000));
      } catch (e) { throw notFound('Plugalyzer', e); }
      input = output;
    }
    const safe = opts.name.replace(/[\\/:*?"<>|]+/g, '_').replace(/\.[a-z0-9]+$/i, '') || 'processed';
    const final = path.join(work, `${safe}.wav`);
    await fsp.rename(input, final);
    const r = await importAssets(opts.projectDir, [{ name: `${safe}.wav`, sourcePath: final }], opts.existing);
    if (r.errors.length) throw new Error(r.errors.join('\n'));
    return { asset: r.assets[0] || null, log: log.join('\n') };
  } finally {
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

/* ------------------------------------------------------------------ itch.io butler */

export async function butlerVersion(tool: string): Promise<string> {
  try { return (await run(tool, ['version'], 30_000)).stdout.trim() || 'butler'; } catch (e) { throw notFound('butler', e); }
}

/**
 * `butler push <dir> <user/game:channel> --userversion <v>` for each folder. Progress lines are
 * passed to `onLine` (the server forwards them to the editor).
 */
export async function butlerPush(opts: { tool: string; pushes: { dir: string; target: string }[]; version?: string; onLine?: (s: string) => void }): Promise<{ log: string }> {
  const log: string[] = [];
  for (const p of opts.pushes) {
    const args = ['push', p.dir, p.target, ...(opts.version ? ['--userversion', opts.version] : [])];
    log.push(`$ butler ${args.join(' ')}`);
    opts.onLine?.(log[log.length - 1]);
    await new Promise<void>((resolve, reject) => {
      let child;
      try { child = spawn(opts.tool, args, { windowsHide: true }); } catch (e) { reject(notFound('butler', e)); return; }
      const take = (b: Buffer) => { for (const l of String(b).split(/\r?\n|\r/)) if (l.trim()) { log.push(l.trim()); opts.onLine?.(l.trim()); } };
      child.stdout.on('data', take);
      child.stderr.on('data', take);
      child.on('error', (e) => reject(notFound('butler', e)));
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`butler exited with code ${code}\n${log.slice(-8).join('\n')}`))));
    });
  }
  return { log: log.join('\n') };
}
