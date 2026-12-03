/**
 * Geometry nodes and bone deformation.
 *
 * Geometry nodes (Layer.geometry) are evaluated every frame. Their results:
 *  - instances: copies of the element, each with its own offset, turn, scale and opacity;
 *  - deformers: mesh bends (wave, twist, bend, bulge, noise, squash, taper);
 *  - drives: property values for the element, other elements or its bones.
 * Number / vector / color inputs are evaluated per instance ("fields"), so Index and Random
 * nodes make every copy different.
 *
 * Bones (child elements of type core.bone) bend the element once bound: the element is drawn
 * to a buffer and redrawn through a mesh whose points follow the bones they are near
 * (linear blend skinning), then through the deformers.
 */
import { flattenGraph } from '@vne/core';
import type { Engine, GeoGraph, Layer, VarScope } from '@vne/core';
import { layerMatrix, multiply, invert, apply, num, type Mat } from './math';

/* ------------------------------------------------------------------ results */

export interface GeoInstance {
  x: number; y: number; rotation: number; scaleX: number; scaleY: number; opacity: number;
  index: number; count: number;
}
export interface Deformer { kind: string; [k: string]: any }
export interface GeoResult {
  instances: GeoInstance[] | null;
  deformers: Deformer[];
  drives: { layerId: string; prop: string; value: any; mode?: 'set' | 'add' | 'mul' }[];
}

export interface GeoContext {
  engine: Engine;
  time: number;
  vars?: VarScope | null;
  self: Layer;
  selfProps: Record<string, any>;
  width: number;
  height: number;
  layerProps(id: string): Record<string, any> | undefined;
  pointer?: { x: number; y: number } | null;
  errors: string[];
}

export const BASE_INSTANCE: GeoInstance = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, index: 0, count: 1 };

/* ------------------------------------------------------------------ evaluation */

export function evaluateGeometry(source: GeoGraph, ctx: GeoContext): GeoResult {
  const graph = flattenGraph(source);
  const result: GeoResult = { instances: null, deformers: [], drives: [] };
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const inEdge = new Map<string, { node: string; port: string }>();
  for (const e of graph.edges) inEdge.set(`${e.to.node}:${e.to.port}`, e.from);
  const memo = new Map<string, Record<string, any>>();
  const stack = new Set<string>();

  const evalNode = (id: string, inst: GeoInstance): Record<string, any> => {
    const key = `${id}#${inst.index}/${inst.count}`;
    const hit = memo.get(key);
    if (hit) return hit;
    if (stack.has(id)) { ctx.errors.push('Geometry nodes: a loop'); return {}; }
    const node = nodes.get(id);
    const def = node && ctx.engine.geoNodes.get(node.type);
    if (!node || !def) return {};
    stack.add(id);
    try {
      const inputValue = (port: string, at: GeoInstance): any => {
        const from = inEdge.get(`${id}:${port}`);
        const pd = def.inputs.find((p) => p.id === port);
        if (from) return evalNode(from.node, at)[from.port];
        const v = node.values?.[port];
        return v === undefined ? pd?.default : v;
      };
      const inputs: Record<string, any> = {};
      for (const p of def.inputs) inputs[p.id] = inputValue(p.id, inst);
      const nctx = { ...ctx, instance: inst, field: (port: string, at: GeoInstance) => inputValue(port, at), connected: (port: string) => inEdge.has(`${id}:${port}`), result, selfId: ctx.self.id };
      const out = def.evaluate(nctx, inputs, node) || {};
      memo.set(key, out);
      return out;
    } catch (err: any) {
      ctx.errors.push(`${node.type}: ${err?.message || err}`);
      return {};
    } finally {
      stack.delete(id);
    }
  };

  for (const n of graph.nodes) {
    const def = ctx.engine.geoNodes.get(n.type);
    if (def?.sink) evalNode(n.id, BASE_INSTANCE);
  }
  return result;
}

/* ------------------------------------------------------------------ deformers */

const fract = (v: number) => v - Math.floor(v);
const hash = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
function noise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const h = (a: number, b: number) => hash(a * 57 + b * 131);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  const u = s(xf), v = s(yf);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** Move one point (element space) by the deformers. */
export function deformPoint(x: number, y: number, w: number, h: number, list: Deformer[], time: number): { x: number; y: number } {
  for (const d of list) {
    const cx = w * num(d.cx, 0.5), cy = h * num(d.cy, 0.5);
    switch (d.kind) {
      case 'wave': {
        const len = Math.max(1, num(d.wavelength, 200)), amp = num(d.amplitude, 12), ph = time * num(d.speed, 1) * Math.PI * 2 + num(d.phase, 0);
        if (d.axis === 'y') x += Math.sin((y / len) * Math.PI * 2 - ph) * amp;
        else y += Math.sin((x / len) * Math.PI * 2 - ph) * amp;
        break;
      }
      case 'twist': {
        const r = Math.max(1, num(d.radius, 0.6) * Math.max(w, h) * 0.5);
        const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy);
        const k = Math.max(0, 1 - dist / r);
        const a = (num(d.angle, 45) * Math.PI) / 180 * k * k;
        const c = Math.cos(a), s = Math.sin(a);
        x = cx + dx * c - dy * s; y = cy + dx * s + dy * c;
        break;
      }
      case 'bend': {
        // Bend about the bottom edge: the top turns by `angle` (positive: to the left).
        const ang = (num(d.angle, 30) * Math.PI) / 180;
        if (Math.abs(ang) < 1e-4) break;
        const t = 1 - y / Math.max(1, h), R = h / ang, a = t * ang;
        const rx = R + (x - cx);
        x = cx - R + Math.cos(a) * rx; y = h - Math.sin(a) * rx;
        break;
      }
      case 'bulge': {
        const r = Math.max(1, num(d.radius, 0.4) * Math.max(w, h));
        const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy);
        if (dist < r) { const k = 1 + num(d.amount, 0.4) * Math.pow(1 - dist / r, 2); x = cx + dx * k; y = cy + dy * k; }
        break;
      }
      case 'noise': {
        const sc = Math.max(1, num(d.scale, 120)), amt = num(d.amount, 10), t = time * num(d.speed, 0.5), sd = num(d.seed, 1) * 17.3;
        x += noise2(x / sc + sd, y / sc + t) * amt; y += noise2(x / sc - sd + 40, y / sc - t) * amt;
        break;
      }
      case 'squash': {
        // Squash and stretch about the bottom center, keeping the area.
        const k = 1 + num(d.amount, 0.2);
        const bx = w * 0.5, by = h;
        x = bx + (x - bx) / Math.sqrt(Math.max(0.05, k)); y = by + (y - by) * k;
        break;
      }
      case 'taper': {
        const t = d.axis === 'x' ? x / Math.max(1, w) : 1 - y / Math.max(1, h);
        const k = 1 - num(d.amount, 0.5) * t;
        if (d.axis === 'x') y = cy + (y - cy) * k; else x = cx + (x - cx) * k;
        break;
      }
      case 'offset': x += num(d.x, 0); y += num(d.y, 0); break;
    }
  }
  return { x, y };
}

/* ------------------------------------------------------------------ bones */

export const BONE_LAYER = 'core.bone';

/** The bones of an element (its core.bone children and their children), parents first. */
export function bonesOf(layers: Layer[], elementId: string): Layer[] {
  const out: Layer[] = [];
  const walk = (pid: string) => {
    for (const l of layers) if (l.parentId === pid && l.type === BONE_LAYER) { out.push(l); if (out.length < 256) walk(l.id); }
  };
  walk(elementId);
  return out;
}

/** Bone matrices in the element's own space (its 0..width, 0..height box). */
export function boneMatrices(layers: Layer[], elementId: string, propsOf: (l: Layer) => Record<string, any>): Map<string, Mat> {
  const out = new Map<string, Mat>();
  for (const b of bonesOf(layers, elementId)) {
    const p = propsOf(b);
    const own = layerMatrix({ ...p, anchorX: 0, anchorY: 0 }, num(p.length, 100), 0);
    const parent = b.parentId && b.parentId !== elementId ? out.get(b.parentId) : null;
    out.set(b.id, parent ? multiply(parent, own) : own);
  }
  return out;
}

interface SkinBone { id: string; skin: Mat; a: { x: number; y: number }; b: { x: number; y: number } }

/** A function moving element-space points with the bones (null when nothing bends). */
export function skinning(layers: Layer[], element: Layer, propsOf: (l: Layer) => Record<string, any>): ((x: number, y: number) => { x: number; y: number }) | null {
  const bind = element.deform?.bind;
  if (!bind) return null;
  const cur = boneMatrices(layers, element.id, propsOf);
  const bones: SkinBone[] = [];
  let moved = false;
  for (const [id, m] of cur) {
    const bm = bind[id] as Mat | undefined;
    if (!bm || bm.length !== 6) continue;
    const inv = invert(bm);
    if (!inv) continue;
    const skin = multiply(m, inv);
    if (Math.abs(skin[0] - 1) > 1e-6 || Math.abs(skin[1]) > 1e-6 || Math.abs(skin[2]) > 1e-6 || Math.abs(skin[3] - 1) > 1e-6 || Math.abs(skin[4]) > 1e-3 || Math.abs(skin[5]) > 1e-3) moved = true;
    const len = num(layers.find((l) => l.id === id)?.props.length, 100);
    bones.push({ id, skin, a: apply(bm, 0, 0), b: apply(bm, len, 0) });
  }
  if (!bones.length || !moved) return null;
  const falloff = Math.max(0.5, num(element.deform?.falloff, 3));
  return (x, y) => {
    let sw = 0, ox = 0, oy = 0;
    for (const bn of bones) {
      const d = segDist(x, y, bn.a, bn.b);
      const w = 1 / Math.pow(d + 8, falloff);
      const q = apply(bn.skin, x, y);
      ox += q.x * w; oy += q.y * w; sw += w;
    }
    return sw > 0 ? { x: ox / sw, y: oy / sw } : { x, y };
  };
}

function segDist(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0;
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
}

/* ------------------------------------------------------------------ mesh drawing */

/**
 * Draw `img` (the element drawn with `pad` pixels around it, at `scale`) through a grid mesh
 * whose points are moved by `map` (element space).
 */
export function drawWarped(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, w: number, h: number, pad: number, map: (x: number, y: number) => { x: number; y: number }, grid = 16, showMesh = false): void {
  const n = Math.max(2, Math.min(48, Math.round(grid)));
  const W = w + pad * 2, H = h + pad * 2;
  const sx = img.width / W, sy = img.height / H;
  const src: { x: number; y: number }[] = [];
  const dst: { x: number; y: number }[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = -pad + (W * i) / n, y = -pad + (H * j) / n;
    src.push({ x: (x + pad) * sx, y: (y + pad) * sy });
    dst.push(map(x, y));
  }
  const at = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    tri(ctx, img, src[a], src[b], src[c], dst[a], dst[b], dst[c]);
    tri(ctx, img, src[b], src[d], src[c], dst[b], dst[d], dst[c]);
  }
  if (showMesh) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120,220,255,0.55)';
    ctx.lineWidth = 1 / Math.max(0.2, Math.hypot(ctx.getTransform().a, ctx.getTransform().b));
    ctx.beginPath();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const p = dst[at(i, j)];
      if (i < n) { const q = dst[at(i + 1, j)]; ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
      if (j < n) { const q = dst[at(i, j + 1)]; ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** One textured triangle: map source triangle s0..s2 onto destination d0..d2. */
function tri(ctx: CanvasRenderingContext2D, img: CanvasImageSource, s0: P, s1: P, s2: P, d0: P, d1: P, d2: P): void {
  // Grow the clip a little so neighbouring triangles overlap (no hairline seams).
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const g = (p: P) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / l) * 0.7, y: p.y + (dy / l) * 0.7 }; };
  const e0 = g(d0), e1 = g(d1), e2 = g(d2);
  const den = s0.x * (s2.y - s1.y) - s1.x * s2.y + s2.x * s1.y + (s1.x - s2.x) * s0.y;
  if (Math.abs(den) < 1e-9) return;
  const a = -(s0.y * (d2.x - d1.x) - s1.y * d2.x + s2.y * d1.x + (s1.y - s2.y) * d0.x) / den;
  const b = -(s0.y * (d2.y - d1.y) - s1.y * d2.y + s2.y * d1.y + (s1.y - s2.y) * d0.y) / den;
  const c = (s0.x * (d2.x - d1.x) - s1.x * d2.x + s2.x * d1.x + (s1.x - s2.x) * d0.x) / den;
  const d = (s0.x * (d2.y - d1.y) - s1.x * d2.y + s2.x * d1.y + (s1.x - s2.x) * d0.y) / den;
  const e = (s0.x * (s2.y * d1.x - s1.y * d2.x) + s0.y * (s1.x * d2.x - s2.x * d1.x) + (s2.x * s1.y - s1.x * s2.y) * d0.x) / den;
  const f = (s0.x * (s2.y * d1.y - s1.y * d2.y) + s0.y * (s1.x * d2.y - s2.x * d1.y) + (s2.x * s1.y - s1.x * s2.y) * d0.y) / den;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(e0.x, e0.y); ctx.lineTo(e1.x, e1.y); ctx.lineTo(e2.x, e2.y); ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
type P = { x: number; y: number };

/** Instance placement: the element's props for one copy. */
export function instanceProps(p: Record<string, any>, inst: GeoInstance): Record<string, any> {
  return {
    ...p,
    x: num(p.x) + inst.x,
    y: num(p.y) + inst.y,
    rotation: num(p.rotation) + inst.rotation,
    scaleX: (p.scaleX === undefined ? 1 : num(p.scaleX)) * inst.scaleX,
    scaleY: (p.scaleY === undefined ? 1 : num(p.scaleY)) * inst.scaleY,
    opacity: (p.opacity === undefined ? 1 : num(p.opacity)) * inst.opacity,
    __instance: inst.index,
  };
}
