/**
 * Export size report and compression (1.6). Pictures become WebP and audio becomes Opus (in
 * Ogg) in the exported game only; the project keeps its originals. Encoded copies are cached in
 * the user data folder, so a second export is quick. Assets tagged "original" are left alone.
 */
import type { Asset, Project } from '@vne/core';
import { usedAssetIds } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { call } from '../host';
import { fetchBytes, decodeAudio, encodeOggOpus, encodeWebp, toBase64, sha1Hex, opusSupported } from '../systems/audioCodec';

export interface CompressSettings { images: boolean; quality: number; maxSize: number; audio: boolean; bitrate: number }
export const DEFAULT_COMPRESS: CompressSettings = { images: false, quality: 0.82, maxSize: 0, audio: false, bitrate: 96000 };
export const KEEP_TAG = 'original';

export function compressOf(p: Project): CompressSettings {
  return { ...DEFAULT_COMPRESS, ...((p.settings as any).publish?.compress || {}) };
}

const ext = (a: Asset) => (a.path.split('.').pop() || '').toLowerCase();
const IMG = new Set(['png', 'jpg', 'jpeg', 'bmp']);
const AUD = new Set(['wav', 'flac', 'aif', 'aiff', 'mp3', 'm4a', 'aac', 'ogg', 'oga', 'webm']);
const LOSSY = new Set(['mp3', 'm4a', 'aac', 'ogg', 'oga', 'webm']);

export function compressible(a: Asset, s: CompressSettings): 'image' | 'audio' | null {
  if ((a.tags || []).includes(KEEP_TAG)) return null;
  if (a.kind === 'image' && s.images && IMG.has(ext(a))) return 'image';
  if (a.kind === 'audio' && s.audio && AUD.has(ext(a))) return 'audio';
  return null;
}

export interface SizeReport {
  rows: { asset: Asset; size: number; used: boolean }[];
  total: number;
  shipped: number;
  unused: number;
  byKind: Record<string, number>;
}

export async function sizeReport(session: ProjectSession): Promise<SizeReport> {
  const p = session.project;
  const sizes: Record<string, number> = await call('assets.sizes', { path: session.path, assets: p.assets.map((a) => ({ id: a.id, path: a.path })) });
  const used = usedAssetIds(p);
  const rows = p.assets.map((a) => ({ asset: a, size: sizes[a.id] ?? -1, used: used.has(a.id) })).sort((x, y) => y.size - x.size);
  const byKind: Record<string, number> = {};
  let total = 0, shipped = 0, unused = 0;
  for (const r of rows) {
    if (r.size < 0) continue;
    total += r.size;
    if (r.used) { shipped += r.size; byKind[r.asset.kind] = (byKind[r.asset.kind] || 0) + r.size; } else unused += r.size;
  }
  return { rows, total, shipped, unused, byKind };
}

export interface CompressResult { overrides: Record<string, string>; before: number; after: number; count: number; skipped: string[] }

/**
 * Encode the used assets that can be made smaller. `progress(done, total, name)` reports each
 * file; nothing is changed in the project.
 */
export async function prepareCompressed(session: ProjectSession, s: CompressSettings, progress?: (done: number, total: number, name: string) => void, sizes?: Record<string, number>): Promise<CompressResult> {
  const p = session.project;
  const used = usedAssetIds(p);
  const list = p.assets.filter((a) => used.has(a.id) && compressible(a, s));
  const out: CompressResult = { overrides: {}, before: 0, after: 0, count: 0, skipped: [] };
  if (s.audio && !opusSupported()) out.skipped.push('opus');
  let done = 0;
  for (const a of list) {
    progress?.(done, list.length, a.name);
    const kind = compressible(a, s)!;
    if (kind === 'audio' && !opusSupported()) { done++; continue; }
    try {
      const bytes = await fetchBytes(session.assetUrl(a));
      const hash = (await sha1Hex(bytes)).slice(0, 16);
      const sig = kind === 'image' ? `w${Math.round(s.quality * 100)}m${s.maxSize}` : `o${Math.round(s.bitrate / 1000)}`;
      const key = `${a.id.replace(/[^\w-]/g, '').slice(0, 40)}-${hash}-${sig}`;
      const fileExt = kind === 'image' ? 'webp' : 'ogg';
      const original = sizes?.[a.id] ?? bytes.byteLength;
      // Lossy audio is only re-encoded when that saves a good part of it.
      const worth = (n: number) => n < original * (kind === 'audio' && LOSSY.has(ext(a)) ? 0.8 : 0.95);
      let got: { path: string; size: number } | null = await call('export.cacheHas', { key, ext: fileExt });
      if (!got) {
        const data = kind === 'image' ? (await encodeWebp(bytes, s.quality, s.maxSize))?.data : await encodeOggOpus(await decodeAudio(bytes), s.bitrate);
        if (data && worth(data.length)) got = await call('export.cacheWrite', { key, ext: fileExt, base64: toBase64(data) });
      }
      if (got && worth(got.size)) {
        out.overrides[a.id] = got.path;
        out.before += original;
        out.after += got.size;
        out.count++;
      }
    } catch { out.skipped.push(a.name); }
    done++;
  }
  progress?.(list.length, list.length, '');
  return out;
}
