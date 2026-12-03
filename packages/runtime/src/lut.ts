/**
 * Color look-up tables in the .cube format (Adobe / Resolve; exported by Premiere's Lumetri and
 * After Effects' "Apply Color LUT") (2.1). A 3D table of N³ colors becomes an N²×N atlas image
 * (slice b at x = b·N) that the LUT effect node samples on the GPU.
 */
import { makeCanvas, ctx2d, type Canvas } from './effects';

export interface CubeLut { size: number; dim: 1 | 3; domainMin: [number, number, number]; domainMax: [number, number, number]; data: Float32Array; title?: string }

/** Parse a .cube file. Throws with a readable message on files it cannot use. */
export function parseCube(text: string): CubeLut {
  let size = 0, dim: 1 | 3 = 3, title: string | undefined;
  let min: [number, number, number] = [0, 0, 0], max: [number, number, number] = [1, 1, 1];
  const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const up = line.toUpperCase();
    if (up.startsWith('TITLE')) { title = line.replace(/^TITLE\s*/i, '').replace(/^"|"$/g, ''); continue; }
    if (up.startsWith('LUT_3D_SIZE')) { size = parseInt(line.split(/\s+/)[1], 10); dim = 3; continue; }
    if (up.startsWith('LUT_1D_SIZE')) { size = parseInt(line.split(/\s+/)[1], 10); dim = 1; continue; }
    if (up.startsWith('DOMAIN_MIN')) { const p = line.split(/\s+/).slice(1).map(Number); min = [p[0] || 0, p[1] || 0, p[2] || 0]; continue; }
    if (up.startsWith('DOMAIN_MAX')) { const p = line.split(/\s+/).slice(1).map(Number); max = [p[0] ?? 1, p[1] ?? 1, p[2] ?? 1]; continue; }
    if (/^LUT_|^[A-Z_]+\s/.test(up) && !/^[-+.\d]/.test(line)) continue;
    const p = line.split(/\s+/).map(Number);
    if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) vals.push(p[0], p[1], p[2]);
  }
  if (!size || size < 2 || size > 256) throw new Error('Not a .cube color table (no LUT_3D_SIZE or LUT_1D_SIZE)');
  const need = (dim === 3 ? size * size * size : size) * 3;
  if (vals.length < need) throw new Error(`The table is incomplete: ${vals.length / 3} of ${need / 3} colors`);
  return { size, dim, domainMin: min, domainMax: max, data: new Float32Array(vals.slice(0, need)), title };
}

/** The table as an image: 3D → N²×N (slices side by side), 1D → N×1. */
export function lutAtlas(l: CubeLut): Canvas {
  const n = l.size;
  const w = l.dim === 3 ? n * n : n, h = l.dim === 3 ? n : 1;
  const c = makeCanvas(w, h);
  const g = ctx2d(c);
  const img = g.createImageData(w, h);
  const to8 = (v: number, k: number) => Math.max(0, Math.min(255, Math.round(((v - l.domainMin[k]) / Math.max(1e-6, l.domainMax[k] - l.domainMin[k])) * 255)));
  if (l.dim === 3) {
    // .cube order: red changes fastest, then green, then blue.
    for (let b = 0; b < n; b++) for (let gg = 0; gg < n; gg++) for (let r = 0; r < n; r++) {
      const src = ((b * n + gg) * n + r) * 3;
      const x = b * n + r, y = gg;
      const dst = (y * w + x) * 4;
      img.data[dst] = to8(l.data[src], 0); img.data[dst + 1] = to8(l.data[src + 1], 1); img.data[dst + 2] = to8(l.data[src + 2], 2); img.data[dst + 3] = 255;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const dst = i * 4;
      img.data[dst] = to8(l.data[i * 3], 0); img.data[dst + 1] = to8(l.data[i * 3 + 1], 1); img.data[dst + 2] = to8(l.data[i * 3 + 2], 2); img.data[dst + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

const atlases = new Map<string, { atlas: Canvas; lut: CubeLut } | { error: string }>();

/** The atlas for a .cube text (cached by its content), or an error message. */
export function lutFromText(key: string, text: string): { atlas: Canvas; lut: CubeLut } | { error: string } {
  const hit = atlases.get(key);
  if (hit) return hit;
  let entry: { atlas: Canvas; lut: CubeLut } | { error: string };
  try { const lut = parseCube(text); entry = { lut, atlas: lutAtlas(lut) }; }
  catch (err: any) { entry = { error: String(err?.message || err) }; }
  if (atlases.size > 32) atlases.clear();
  atlases.set(key, entry);
  return entry;
}
