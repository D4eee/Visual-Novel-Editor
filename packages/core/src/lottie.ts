/**
 * Lottie import (2.1): After Effects animations exported with Bodymovin (JSON) become a
 * composition of ordinary elements with keyframes, so they can be edited like anything else.
 *
 * Each Lottie layer becomes a group (position, scale, rotation, opacity) holding a group for
 * its anchor point, and the layer's content inside: shape groups become free shapes (SVG path
 * data; animated paths morph), solids become rectangles, pictures become images and text
 * becomes text. Parenting becomes "parent & link", so the layer order stays as in After
 * Effects. Keyframe easing curves are kept (bezier keys); hold keys stay holds.
 *
 * Not converted (listed in the warnings): masks and track mattes, trim paths, repeaters,
 * merge paths, time remapping, 3D layers, effects, expressions and layer styles.
 */
import type { AnimationClip, Composition, Keyframe, Layer, Track } from './types';

export interface LottieDeps {
  /** A new element of a type with its defaults, plus the given props. */
  createLayer(type: string, name: string, props: Record<string, any>): Layer;
  newId(prefix: string): string;
}

export interface LottiePicture { refId: string; name: string; dataUri?: string; file?: string; width: number; height: number }

export interface LottieResult {
  composition: Composition;
  /** Pictures used by image layers: embedded (data URI) or next to the file. Fill in assetIdFor before use. */
  pictures: LottiePicture[];
  /** The image layers that show each picture (their assetId is set by `linkPictures`). */
  pictureLayers: { refId: string; layerId: string }[];
  warnings: string[];
  duration: number;
}

type Num = number[];
interface Key { t: number; v: Num; bez?: [number, number, number, number]; hold?: boolean }
type Prop = { keys: Key[] } | { value: Num };

const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];

const arr = (v: any): Num => (Array.isArray(v) ? v.map((x) => Number(x) || 0) : [Number(v) || 0]);
const first = (v: any, d: number) => (Array.isArray(v) ? (Number(v[0]) ?? d) : Number(v ?? d));

/** Read an animatable Lottie property ({ a, k }). */
function readProp(p: any): Prop | null {
  if (p === undefined || p === null) return null;
  const k = p.k !== undefined ? p.k : p;
  const animated = p.a === 1 || (Array.isArray(k) && k.length && typeof k[0] === 'object' && k[0] !== null && 't' in k[0]);
  if (!animated) return { value: arr(k) };
  const keys: Key[] = [];
  for (let i = 0; i < k.length; i++) {
    const kf = k[i];
    let v = kf.s !== undefined ? arr(kf.s) : i > 0 && k[i - 1].e !== undefined ? arr(k[i - 1].e) : keys.length ? keys[keys.length - 1].v : [0];
    const o = kf.o, ii = kf.i;
    const bez: [number, number, number, number] | undefined = o && ii ? [first(o.x, 0.33), first(o.y, 0), first(ii.x, 0.67), first(ii.y, 1)] : undefined;
    keys.push({ t: Number(kf.t) || 0, v, bez, hold: kf.h === 1 });
  }
  return { keys };
}

/** Shapes ("sh") are objects; read them as keyframes of SVG path data. */
function readShape(p: any): { keys: { t: number; d: string; bez?: [number, number, number, number]; hold?: boolean }[] } | { d: string } | null {
  if (!p) return null;
  const k = p.k !== undefined ? p.k : p;
  if (p.a === 1 && Array.isArray(k)) {
    const keys: { t: number; d: string; bez?: [number, number, number, number]; hold?: boolean }[] = [];
    for (let i = 0; i < k.length; i++) {
      const kf = k[i];
      const s = kf.s !== undefined ? (Array.isArray(kf.s) ? kf.s[0] : kf.s) : i > 0 && k[i - 1].e ? (Array.isArray(k[i - 1].e) ? k[i - 1].e[0] : k[i - 1].e) : null;
      if (!s && !keys.length) continue;
      const o = kf.o, ii = kf.i;
      keys.push({ t: Number(kf.t) || 0, d: s ? bezierToPath(s) : keys[keys.length - 1].d, bez: o && ii ? [first(o.x, 0.33), first(o.y, 0), first(ii.x, 0.67), first(ii.y, 1)] : undefined, hold: kf.h === 1 });
    }
    return { keys };
  }
  return { d: bezierToPath(k) };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Lottie bezier shape { v, i, o, c } → SVG path data. */
export function bezierToPath(s: any): string {
  const v: number[][] = s?.v || [], ins: number[][] = s?.i || [], outs: number[][] = s?.o || [];
  if (!v.length) return '';
  const parts = [`M ${r2(v[0][0])} ${r2(v[0][1])}`];
  const seg = (a: number, b: number) => {
    const c1 = [v[a][0] + (outs[a]?.[0] || 0), v[a][1] + (outs[a]?.[1] || 0)];
    const c2 = [v[b][0] + (ins[b]?.[0] || 0), v[b][1] + (ins[b]?.[1] || 0)];
    parts.push(`C ${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(v[b][0])} ${r2(v[b][1])}`);
  };
  for (let i = 1; i < v.length; i++) seg(i - 1, i);
  if (s.c) { seg(v.length - 1, 0); parts.push('Z'); }
  return parts.join(' ');
}

function rectPath(cx: number, cy: number, w: number, h: number, r: number): string {
  const x = cx - w / 2, y = cy - h / 2;
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M ${r2(x)} ${r2(y)} L ${r2(x + w)} ${r2(y)} L ${r2(x + w)} ${r2(y + h)} L ${r2(x)} ${r2(y + h)} Z`;
  const k = r * 0.5523;
  return [`M ${r2(x + r)} ${r2(y)}`, `L ${r2(x + w - r)} ${r2(y)}`, `C ${r2(x + w - r + k)} ${r2(y)} ${r2(x + w)} ${r2(y + r - k)} ${r2(x + w)} ${r2(y + r)}`,
    `L ${r2(x + w)} ${r2(y + h - r)}`, `C ${r2(x + w)} ${r2(y + h - r + k)} ${r2(x + w - r + k)} ${r2(y + h)} ${r2(x + w - r)} ${r2(y + h)}`,
    `L ${r2(x + r)} ${r2(y + h)}`, `C ${r2(x + r - k)} ${r2(y + h)} ${r2(x)} ${r2(y + h - r + k)} ${r2(x)} ${r2(y + h - r)}`,
    `L ${r2(x)} ${r2(y + r)}`, `C ${r2(x)} ${r2(y + r - k)} ${r2(x + r - k)} ${r2(y)} ${r2(x + r)} ${r2(y)}`, 'Z'].join(' ');
}

function ellipsePath(cx: number, cy: number, w: number, h: number): string {
  const rx = w / 2, ry = h / 2, kx = rx * 0.5523, ky = ry * 0.5523;
  return [`M ${r2(cx)} ${r2(cy - ry)}`, `C ${r2(cx + kx)} ${r2(cy - ry)} ${r2(cx + rx)} ${r2(cy - ky)} ${r2(cx + rx)} ${r2(cy)}`,
    `C ${r2(cx + rx)} ${r2(cy + ky)} ${r2(cx + kx)} ${r2(cy + ry)} ${r2(cx)} ${r2(cy + ry)}`, `C ${r2(cx - kx)} ${r2(cy + ry)} ${r2(cx - rx)} ${r2(cy + ky)} ${r2(cx - rx)} ${r2(cy)}`,
    `C ${r2(cx - rx)} ${r2(cy - ky)} ${r2(cx - kx)} ${r2(cy - ry)} ${r2(cx)} ${r2(cy - ry)}`, 'Z'].join(' ');
}

function starPath(s: any): string {
  const n = Math.max(3, Math.round(first(s.pt?.k, 5))), cx = arr(s.p?.k)[0] || 0, cy = arr(s.p?.k)[1] || 0;
  const or = first(s.or?.k, 50), ir = s.sy === 2 ? or : first(s.ir?.k, 25), rot = (first(s.r?.k, 0) * Math.PI) / 180;
  const pts: string[] = [];
  const count = s.sy === 2 ? n : n * 2;
  for (let i = 0; i < count; i++) {
    const rr = s.sy === 2 || i % 2 === 0 ? or : ir;
    const a = rot - Math.PI / 2 + (i * Math.PI * 2) / count;
    pts.push(`${i ? 'L' : 'M'} ${r2(cx + Math.cos(a) * rr)} ${r2(cy + Math.sin(a) * rr)}`);
  }
  return `${pts.join(' ')} Z`;
}

function pathBounds(ds: string[]): { x: number; y: number; w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const d of ds) {
    const nums = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) { minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]); minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]); }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

function translatePath(d: string, dx: number, dy: number): string {
  if (!dx && !dy) return d;
  let i = 0;
  return d.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (m) => String(r2(Number(m) + (i++ % 2 === 0 ? dx : dy))));
}

const rgba = (c: Num, opacity = 1) => {
  const s = c.length && c.slice(0, 3).some((x) => x > 1) ? 1 : 255; // old files use 0..255
  return `rgba(${Math.round((c[0] || 0) * s)},${Math.round((c[1] || 0) * s)},${Math.round((c[2] || 0) * s)},${r2(Math.max(0, Math.min(1, (c[3] ?? 1) * opacity)) * 1000) / 1000})`;
};

/** Convert a Lottie JSON (object or text). Throws when the file is not a Lottie animation. */
export function lottieToComposition(input: string | object, deps: LottieDeps, name = 'Lottie'): LottieResult {
  const json: any = typeof input === 'string' ? JSON.parse(input) : input;
  if (!json || !Array.isArray(json.layers) || !json.fr) throw new Error('Not a Lottie animation (no "layers" or frame rate)');
  const fr = Number(json.fr) || 30, ip0 = Number(json.ip) || 0, op0 = Number(json.op) || ip0 + fr;
  const duration = Math.max(1 / fr, (op0 - ip0) / fr);
  const warnings = new Set<string>();
  const layers: Layer[] = [];
  const tracks: Track[] = [];
  const spans: Record<string, { in: number; out: number | null }> = {};
  const pictures: LottiePicture[] = [];
  const pictureLayers: { refId: string; layerId: string }[] = [];
  const assets = new Map<string, any>((json.assets || []).map((a: any) => [String(a.id), a]));

  const sec = (frame: number, off: number) => Math.max(0, (frame + off - ip0) / fr);
  const key = (t: number, v: any, k: Key | { bez?: any; hold?: boolean }): Keyframe => ({ id: deps.newId('key'), t: r2(t * 1000) / 1000, v, ease: k.hold ? 'step' : k.bez ? 'bezier' : 'linear', ...(k.bez && !k.hold ? { bez: k.bez } : {}) });
  /** Set a property: static value, or a track (component `c` of a multi-value property, scaled). */
  const apply = (layer: Layer, prop: string, p: Prop | null, c: number, scale: number, add: number, off: number, fallback: number) => {
    if (!p) { layer.props[prop] = fallback; return; }
    if ('value' in p) { layer.props[prop] = r2((p.value[c] ?? p.value[0] ?? fallback) * scale + add); return; }
    layer.props[prop] = r2((p.keys[0]?.v[c] ?? p.keys[0]?.v[0] ?? fallback) * scale + add);
    if (p.keys.length < 2) return;
    tracks.push({ id: deps.newId('trk'), layerId: layer.id, prop, keyframes: p.keys.map((k) => key(sec(k.t, off), r2((k.v[c] ?? k.v[0] ?? fallback) * scale + add), k)) });
  };
  const applyColor = (layer: Layer, prop: string, c: Prop | null, o: Prop | null, off: number) => {
    const op = o ? ('value' in o ? o.value[0] : o.keys[0]?.v[0] ?? 100) / 100 : 1;
    if (!c) return;
    if ('value' in c) { layer.props[prop] = rgba(c.value, op); return; }
    layer.props[prop] = rgba(c.keys[0]?.v || [0, 0, 0], op);
    if (c.keys.length > 1) tracks.push({ id: deps.newId('trk'), layerId: layer.id, prop, keyframes: c.keys.map((k) => key(sec(k.t, off), rgba(k.v, op), k)) });
    if (o && 'keys' in o && o.keys.length > 1) warnings.add('animated fill or stroke opacity (the first value is used)');
  };

  const group = (nm: string, parentId: string | null): Layer => {
    const g = deps.createLayer('core.group', nm, { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 });
    g.parentId = parentId;
    layers.push(g);
    return g;
  };

  /** A transform (layer "ks" or shape group "tr"): returns the inner group content goes into. */
  const transform = (ks: any, nm: string, parentId: string | null, off: number, outer?: Layer): { outer: Layer; inner: Layer } => {
    const o = outer || group(nm, parentId);
    const pos = ks?.p;
    if (pos?.s) { apply(o, 'x', readProp(pos.x), 0, 1, 0, off, 0); apply(o, 'y', readProp(pos.y), 0, 1, 0, off, 0); }
    else { const p = readProp(pos); apply(o, 'x', p, 0, 1, 0, off, 0); apply(o, 'y', p, 1, 1, 0, off, 0); }
    const s = readProp(ks?.s);
    apply(o, 'scaleX', s, 0, 0.01, 0, off, 1); apply(o, 'scaleY', s, 1, 0.01, 0, off, 1);
    apply(o, 'rotation', readProp(ks?.r ?? ks?.rz), 0, 1, 0, off, 0);
    apply(o, 'opacity', readProp(ks?.o), 0, 0.01, 0, off, 1);
    if (ks?.sk && first(ks.sk.k, 0)) warnings.add('skew');
    if (ks?.rx || ks?.ry || ks?.or) warnings.add('3D rotation');
    const a = readProp(ks?.a);
    const anchorStatic = !a || ('value' in a && !(a.value[0] || 0) && !(a.value[1] || 0));
    if (anchorStatic) return { outer: o, inner: o };
    const inner = group(`${nm} · anchor`, o.id);
    apply(inner, 'x', a, 0, -1, 0, off, 0);
    apply(inner, 'y', a, 1, -1, 0, off, 0);
    return { outer: o, inner };
  };

  /** Shape layer contents: one free shape per group of paths, nested groups as groups. */
  const shapes = (items: any[], parentId: string, off: number, inherited: { fill?: any; stroke?: any }, depth = 0, name = 'Shape') => {
    if (!Array.isArray(items) || depth > 24) return;
    const fill = items.find((x) => x.ty === 'fl' || x.ty === 'gf') || inherited.fill;
    const stroke = items.find((x) => x.ty === 'st' || x.ty === 'gs') || inherited.stroke;
    for (const it of items) if (['tm', 'rp', 'mm', 'rd', 'tw', 'op', 'pb', 'zz'].includes(it.ty) && !it.hd) warnings.add({ tm: 'trim paths', rp: 'repeaters', mm: 'merge paths', rd: 'rounded corners', tw: 'twist', op: 'offset paths', pb: 'pucker & bloat', zz: 'zig zag' }[it.ty as string] || it.ty);
    // Paths of this group (drawn together with the group's fill and stroke).
    const paths: { static?: string; keys?: { t: number; d: string; bez?: any; hold?: boolean }[] }[] = [];
    for (const it of items) {
      if (it.hd) continue;
      if (it.ty === 'sh') { const s = readShape(it.ks); if (s) paths.push('d' in s ? { static: s.d } : { keys: s.keys }); }
      else if (it.ty === 'rc') {
        const sz = readProp(it.s), p = readProp(it.p), rr = readProp(it.r);
        const at = (x: Prop | null, c: number, d: number) => (x ? ('value' in x ? x.value[c] ?? d : x.keys[0]?.v[c] ?? d) : d);
        if ((sz && 'keys' in sz) || (p && 'keys' in p)) warnings.add('animated rectangle size (the first frame is used)');
        paths.push({ static: rectPath(at(p, 0, 0), at(p, 1, 0), at(sz, 0, 100), at(sz, 1, 100), at(rr, 0, 0)) });
      } else if (it.ty === 'el') {
        const sz = readProp(it.s), p = readProp(it.p);
        const at = (x: Prop | null, c: number, d: number) => (x ? ('value' in x ? x.value[c] ?? d : x.keys[0]?.v[c] ?? d) : d);
        if ((sz && 'keys' in sz) || (p && 'keys' in p)) warnings.add('animated ellipse size (the first frame is used)');
        paths.push({ static: ellipsePath(at(p, 0, 0), at(p, 1, 0), at(sz, 0, 100), at(sz, 1, 100)) });
      } else if (it.ty === 'sr') paths.push({ static: starPath(it) });
    }
    // Groups are drawn in list order, the first on top: add them bottom first.
    const children = items.filter((x) => x.ty === 'gr' && !x.hd).reverse();
    for (const g of children) {
      const tr = (g.it || []).find((x: any) => x.ty === 'tr');
      const { inner } = transform(tr || {}, g.nm || 'Group', parentId, off);
      shapes((g.it || []).filter((x: any) => x.ty !== 'tr'), inner.id, off, { fill, stroke }, depth + 1, g.nm || name);
    }
    if (!paths.length) return;
    const all = paths.flatMap((p) => (p.static ? [p.static] : (p.keys || []).map((k) => k.d)));
    const b = pathBounds(all);
    const shape = deps.createLayer('core.shape', items.find((x) => x.ty === 'sh' && x.nm)?.nm || name, {
      shape: 'path', x: r2(b.x), y: r2(b.y), anchorX: 0, anchorY: 0, width: r2(b.w), height: r2(b.h), rotation: 0, scaleX: 1, scaleY: 1, opacity: 1,
      fill: 'rgba(0,0,0,0)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, gradient: 'none', radius: 0,
    });
    shape.parentId = parentId;
    layers.push(shape);
    const animated = paths.find((p) => p.keys && p.keys.length > 1);
    const staticD = paths.map((p) => translatePath(p.static ?? p.keys?.[0]?.d ?? '', -b.x, -b.y)).join(' ');
    shape.props.path = staticD;
    if (animated) {
      if (paths.length > 1) warnings.add('several animated paths in one group (only one is animated)');
      const others = paths.filter((p) => p !== animated).map((p) => translatePath(p.static ?? p.keys?.[0]?.d ?? '', -b.x, -b.y)).join(' ');
      tracks.push({ id: deps.newId('trk'), layerId: shape.id, prop: 'path', keyframes: animated.keys!.map((k) => key(sec(k.t, off), `${translatePath(k.d, -b.x, -b.y)}${others ? ` ${others}` : ''}`, k)) });
    }
    if (fill?.ty === 'fl') { applyColor(shape, 'fill', readProp(fill.c), readProp(fill.o), off); if (fill.r === 2) shape.props.fillRule = 'evenodd'; }
    else if (fill?.ty === 'gf') {
      const stops = arr(fill.g?.k?.k ?? fill.g?.k);
      const n = Number(fill.g?.p) || 2;
      const c0 = [stops[1], stops[2], stops[3]], c1 = [stops[(n - 1) * 4 + 1], stops[(n - 1) * 4 + 2], stops[(n - 1) * 4 + 3]];
      shape.props.fill = rgba(c0); shape.props.fill2 = rgba(c1);
      shape.props.gradient = fill.t === 2 ? 'radial' : 'linear';
      const s0 = arr(fill.s?.k), e0 = arr(fill.e?.k);
      shape.props.gradientAngle = r2((Math.atan2((e0[1] || 0) - (s0[1] || 0), (e0[0] || 0) - (s0[0] || 0)) * 180) / Math.PI);
      if (n > 2) warnings.add('gradients with more than two colors (the first and last are used)');
    }
    if (stroke?.ty === 'st' || stroke?.ty === 'gs') {
      if (stroke.ty === 'st') applyColor(shape, 'stroke', readProp(stroke.c), readProp(stroke.o), off);
      else { shape.props.stroke = rgba(arr(stroke.g?.k?.k ?? stroke.g?.k).slice(1, 4)); warnings.add('gradient strokes (one color is used)'); }
      apply(shape, 'strokeWidth', readProp(stroke.w), 0, 1, 0, off, 2);
    }
  };

  /** Convert a list of Lottie layers (main or a precomposition) into `parentId`. */
  const convertLayers = (list: any[], parentId: string | null, off: number, depth = 0) => {
    if (!Array.isArray(list) || depth > 8) return;
    const byInd = new Map<number, { layer: Layer; anchor: Num }>();
    const made: { src: any; outer: Layer }[] = [];
    // Lottie lists layers top first; elements are listed bottom first.
    for (const L of [...list].reverse()) {
      const nm = String(L.nm || `Layer ${L.ind ?? ''}`).trim();
      const off2 = off + (Number(L.st) || 0);
      if (L.ddd === 1) warnings.add('3D layers');
      if (L.hasMask || L.masksProperties?.length) warnings.add('masks');
      if (L.tt || L.td) warnings.add('track mattes');
      if (L.ef?.length) warnings.add('effects');
      if (L.sy?.length) warnings.add('layer styles');
      if (L.tm) warnings.add('time remapping');
      const { outer, inner } = transform(L.ks || {}, nm, parentId, off);
      if (L.hd || L.td) outer.visible = false;
      if (L.bm && BLENDS[L.bm]) outer.blend = BLENDS[L.bm];
      const a = readProp(L.ks?.a);
      byInd.set(Number(L.ind), { layer: outer, anchor: a ? ('value' in a ? a.value : a.keys[0]?.v || [0, 0]) : [0, 0] });
      if (a && 'keys' in a) warnings.add('animated anchor points of parents');
      made.push({ src: L, outer });
      const inPt = sec(Number(L.ip ?? ip0), off), outPt = sec(Number(L.op ?? op0), off);
      if (inPt > 0.0005 || outPt < duration - 0.0005) spans[outer.id] = { in: inPt, out: outPt >= duration - 0.0005 ? null : outPt };
      switch (L.ty) {
        case 4: shapes(L.shapes || [], inner.id, off, {}, 0, nm); break;
        case 1: {
          const r = deps.createLayer('core.shape', nm, { shape: 'rect', x: 0, y: 0, anchorX: 0, anchorY: 0, width: Number(L.sw) || 100, height: Number(L.sh) || 100, radius: 0, fill: L.sc || '#000000', strokeWidth: 0, gradient: 'none' });
          r.parentId = inner.id; layers.push(r); break;
        }
        case 2: {
          const asset = assets.get(String(L.refId));
          const img = deps.createLayer('core.image', nm, { x: 0, y: 0, anchorX: 0, anchorY: 0, width: Number(asset?.w) || 0, height: Number(asset?.h) || 0 });
          img.parentId = inner.id; layers.push(img);
          if (asset && !pictures.some((p) => p.refId === String(asset.id))) {
            const p = String(asset.p || '');
            pictures.push({ refId: String(asset.id), name: p.startsWith('data:') ? `${asset.id}.png` : p, width: Number(asset.w) || 0, height: Number(asset.h) || 0, ...(p.startsWith('data:') ? { dataUri: p } : { file: `${asset.u || ''}${p}` }) });
          }
          pictureLayers.push({ refId: String(L.refId), layerId: img.id });
          break;
        }
        case 5: {
          const doc = L.t?.d?.k?.[0]?.s || {};
          if ((L.t?.d?.k || []).length > 1) warnings.add('animated text (the first text is used)');
          const just = Number(doc.j) || 0;
          const txt = deps.createLayer('core.text', nm, { x: 0, y: 0, anchorX: just === 1 ? 1 : just === 2 ? 0.5 : 0, anchorY: 0.78, text: String(doc.t || '').replace(/\r/g, '\n'), fontSize: Number(doc.s) || 40, color: rgba(arr(doc.fc || [1, 1, 1])), align: just === 1 ? 'right' : just === 2 ? 'center' : 'left' });
          txt.parentId = inner.id; layers.push(txt); break;
        }
        case 0: {
          const pre = assets.get(String(L.refId));
          if (pre?.layers) convertLayers(pre.layers, inner.id, off2, depth + 1);
          break;
        }
        case 3: break;
        default: warnings.add(`layer type ${L.ty}`);
      }
    }
    // Parenting: "parent & link" keeps the layer order; positions are measured from the parent's anchor point.
    for (const { src, outer } of made) {
      if (src.parent === undefined) continue;
      const par = byInd.get(Number(src.parent));
      if (!par) continue;
      outer.link = par.layer.id;
      const ax = par.anchor[0] || 0, ay = par.anchor[1] || 0;
      if (ax || ay) {
        outer.props.x = r2(Number(outer.props.x) - ax);
        outer.props.y = r2(Number(outer.props.y) - ay);
        for (const t of tracks) if (t.layerId === outer.id && (t.prop === 'x' || t.prop === 'y')) for (const k of t.keyframes) k.v = r2(Number(k.v) - (t.prop === 'x' ? ax : ay));
      }
    }
  };

  convertLayers(json.layers, null, 0);
  if (json.markers?.length) warnings.add('markers (kept as nothing)');
  const animation: AnimationClip = { id: deps.newId('anim'), name: String(json.nm || name), duration: r2(duration * 1000) / 1000, loop: true, autoplay: true, tracks, media: [], spans };
  const composition: Composition = { id: deps.newId('cmp'), name: String(json.nm || name), width: Number(json.w) || 512, height: Number(json.h) || 512, layers, animation };
  return { composition, pictures, pictureLayers, warnings: [...warnings], duration };
}
