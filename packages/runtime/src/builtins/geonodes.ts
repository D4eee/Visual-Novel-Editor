/**
 * Built-in geometry nodes and the bone element type.
 * See ../geometry.ts for how graphs are evaluated and drawn.
 */
import type { Engine, GeoNodeDef, GeoPortDef, PropDef } from '@vne/core';
import { num } from '../math';
import { BONE_LAYER, type GeoInstance, type Deformer } from '../geometry';

type Vec = { x: number; y: number };
const vec = (v: any): Vec => (v && typeof v === 'object' ? { x: num(v.x), y: num(v.y) } : { x: num(v), y: num(v) });
const fract = (v: number) => v - Math.floor(v);
const hash = (n: number) => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);
function noise1(x: number): number {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
  return (hash(i) + (hash(i + 1) - hash(i)) * s) * 2 - 1;
}

const N = (id: string, label: string, def = 0, min?: number, max?: number, step?: number): GeoPortDef => ({ id, label: `geo.port.${label}`, type: 'number', default: def, min, max, step });
const V = (id: string, label: string, def: Vec = { x: 0, y: 0 }): GeoPortDef => ({ id, label: `geo.port.${label}`, type: 'vector', default: def });
const B = (id: string, label: string, def = false): GeoPortDef => ({ id, label: `geo.port.${label}`, type: 'boolean', default: def });
const S = (id: string, label: string, options: string[], def: string): GeoPortDef => ({ id, label: `geo.port.${label}`, type: 'select', inlineOnly: true, default: def, options: options.map((o) => ({ value: o, label: `geo.opt.${o}` })) });
const GEO_IN: GeoPortDef = { id: 'geometry', label: 'geo.port.geometry', type: 'geometry' };
const GEO_OUT: GeoPortDef = { id: 'geometry', label: 'geo.port.geometry', type: 'geometry' };
const DEF_IN: GeoPortDef = { id: 'deform', label: 'geo.port.deform', type: 'deform' };
const DEF_OUT: GeoPortDef = { id: 'deform', label: 'geo.port.deform', type: 'deform' };
const VAL: GeoPortDef = { id: 'value', label: 'geo.port.value', type: 'number' };
const VEC: GeoPortDef = { id: 'vector', label: 'geo.port.vector', type: 'vector' };

const inst = (x: number, y: number, index: number, count: number, rotation = 0): GeoInstance => ({ x, y, rotation, scaleX: 1, scaleY: 1, opacity: 1, index, count });
const reindex = (list: GeoInstance[]): GeoInstance[] => list.map((g, i) => ({ ...g, index: i, count: list.length }));
const MAX_INSTANCES = 2000;

export const BONE_PROPS: PropDef[] = [
  { key: 'x', type: 'number', label: 'prop.x', default: 0, step: 1, unit: 'px', animatable: true, group: 'transform' },
  { key: 'y', type: 'number', label: 'prop.y', default: 0, step: 1, unit: 'px', animatable: true, group: 'transform' },
  { key: 'rotation', type: 'number', label: 'prop.rotation', default: 0, step: 1, unit: '°', animatable: true, group: 'transform' },
  { key: 'scaleX', type: 'number', label: 'prop.boneStretch', default: 1, step: 0.01, animatable: true, group: 'transform', description: 'prop.boneStretch.desc' },
  { key: 'scaleY', type: 'number', label: 'prop.scaleY', default: 1, step: 0.01, animatable: true, group: 'transform' },
  { key: 'length', type: 'number', label: 'prop.boneLength', default: 120, min: 1, step: 1, unit: 'px', description: 'prop.boneLength.desc' },
  { key: 'boneColor', type: 'color', label: 'prop.boneColor', default: '#5ad1ff' },
];

export function registerGeometry(engine: Engine, owner = 'core'): void {
  engine.layerTypes.register({
    id: BONE_LAYER, label: 'layer.bone', icon: 'bone', category: 'structure', visual: false, owner,
    props: BONE_PROPS,
    defaults: () => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, length: 120, boneColor: '#5ad1ff' }),
    // Zero size: a bone's origin is its joint, whatever its anchor props say.
    size: () => ({ width: 0, height: 0 }),
  });

  const R = (d: Omit<GeoNodeDef, 'owner'>) => engine.geoNodes.register({ ...d, owner } as GeoNodeDef);

  /* Inputs ----------------------------------------------------------------- */
  R({ hidden: true, id: 'geo.time', label: 'geo.time', category: 'input', inputs: [N('speed', 'speed', 1, undefined, undefined, 0.1)],
    outputs: [{ id: 'seconds', label: 'geo.port.seconds', type: 'number' }, { id: 'loop', label: 'geo.port.loop01', type: 'number' }],
    evaluate: (c, i) => ({ seconds: c.time * num(i.speed, 1), loop: fract(c.time * num(i.speed, 1)) }) });
  R({ id: 'geo.index', label: 'geo.index', category: 'input', inputs: [],
    outputs: [{ id: 'index', label: 'geo.port.index', type: 'number' }, { id: 'count', label: 'geo.port.count', type: 'number' }, { id: 'factor', label: 'geo.port.factor', type: 'number' }],
    evaluate: (c) => ({ index: c.instance.index, count: c.instance.count, factor: c.instance.count > 1 ? c.instance.index / (c.instance.count - 1) : 0 }) });
  R({ hidden: true, id: 'geo.random', label: 'geo.random', category: 'input', inputs: [N('min', 'min', 0), N('max', 'max', 1), N('seed', 'seed', 1, undefined, undefined, 1)],
    outputs: [VAL],
    evaluate: (c, i) => ({ value: num(i.min) + (num(i.max, 1) - num(i.min)) * hash(c.instance.index * 7.13 + num(i.seed, 1) * 31.7) }) });
  R({ id: 'geo.self', label: 'geo.self', category: 'input', inputs: [],
    outputs: [{ id: 'position', label: 'geo.port.position', type: 'vector' }, { id: 'rotation', label: 'geo.port.rotation', type: 'number' }, { id: 'scale', label: 'geo.port.scale', type: 'number' }, { id: 'width', label: 'geo.port.width', type: 'number' }, { id: 'height', label: 'geo.port.height', type: 'number' }],
    evaluate: (c) => ({ position: { x: num(c.selfProps.x), y: num(c.selfProps.y) }, rotation: num(c.selfProps.rotation), scale: c.selfProps.scaleX === undefined ? 1 : num(c.selfProps.scaleX), width: c.width, height: c.height }) });
  R({ hidden: true, id: 'geo.layerProp', label: 'geo.layerProp', category: 'input',
    inputs: [{ id: 'layer', label: 'geo.port.layer', type: 'layer', inlineOnly: true, default: '' }, { id: 'prop', label: 'geo.port.prop', type: 'prop', inlineOnly: true, default: 'x' }],
    outputs: [VAL],
    evaluate: (c, i) => { const p = (i.layer ? c.layerProps(i.layer) : c.selfProps) || {}; return { value: num(p[i.prop]) }; } });
  R({ hidden: true, id: 'geo.variable', label: 'geo.variable', category: 'input', inputs: [{ id: 'variable', label: 'geo.port.variable', type: 'variable', inlineOnly: true, default: '' }],
    outputs: [VAL],
    evaluate: (c, i) => { const v = i.variable && c.vars ? c.vars.get(i.variable) : 0; return { value: typeof v === 'boolean' ? (v ? 1 : 0) : num(v) }; } });
  R({ hidden: true, id: 'geo.value', label: 'geo.value', category: 'value', inputs: [N('value', 'value', 1, undefined, undefined, 0.1)], outputs: [VAL], evaluate: (_c, i) => ({ value: num(i.value) }) });
  R({ id: 'geo.vector', label: 'geo.vector', category: 'vector', inputs: [N('x', 'x', 0), N('y', 'y', 0)], outputs: [VEC], evaluate: (_c, i) => ({ vector: { x: num(i.x), y: num(i.y) } }) });
  R({ id: 'geo.separate', label: 'geo.separate', category: 'vector', inputs: [V('vector', 'vector')],
    outputs: [{ id: 'x', label: 'geo.port.x', type: 'number' }, { id: 'y', label: 'geo.port.y', type: 'number' }, { id: 'length', label: 'geo.port.length', type: 'number' }, { id: 'angle', label: 'geo.port.angle', type: 'number' }],
    evaluate: (_c, i) => { const v = vec(i.vector); return { x: v.x, y: v.y, length: Math.hypot(v.x, v.y), angle: (Math.atan2(v.y, v.x) * 180) / Math.PI }; } });
  R({ id: 'geo.vecMath', label: 'geo.vecMath', category: 'vector',
    inputs: [S('op', 'operation', ['add', 'subtract', 'scale', 'rotate', 'normalize', 'lerp'], 'add'), V('a', 'a'), V('b', 'b'), N('t', 'amount', 1, undefined, undefined, 0.05)],
    outputs: [VEC, { id: 'length', label: 'geo.port.length', type: 'number' }],
    evaluate: (_c, i) => {
      const a = vec(i.a), b = vec(i.b), t = num(i.t, 1);
      let r: Vec;
      switch (i.op) {
        case 'subtract': r = { x: a.x - b.x, y: a.y - b.y }; break;
        case 'scale': r = { x: a.x * t, y: a.y * t }; break;
        case 'rotate': { const ang = (t * Math.PI) / 180, cs = Math.cos(ang), sn = Math.sin(ang); r = { x: a.x * cs - a.y * sn, y: a.x * sn + a.y * cs }; break; }
        case 'normalize': { const l = Math.hypot(a.x, a.y) || 1; r = { x: a.x / l, y: a.y / l }; break; }
        case 'lerp': r = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; break;
        default: r = { x: a.x + b.x, y: a.y + b.y };
      }
      return { vector: r, length: Math.hypot(r.x, r.y) };
    } });

  /* Math ------------------------------------------------------------------- */
  const OPS = ['add', 'subtract', 'multiply', 'divide', 'power', 'min', 'max', 'modulo', 'sin', 'cos', 'abs', 'floor', 'round', 'sqrt', 'snap', 'step'];
  R({ hidden: true, id: 'geo.math', label: 'geo.math', category: 'math', inputs: [S('op', 'operation', OPS, 'multiply'), N('a', 'a', 1, undefined, undefined, 0.1), N('b', 'b', 1, undefined, undefined, 0.1)], outputs: [VAL],
    evaluate: (_c, i) => {
      const a = num(i.a), b = num(i.b);
      const r: Record<string, number> = {
        add: a + b, subtract: a - b, multiply: a * b, divide: b ? a / b : 0, power: Math.pow(a, b), min: Math.min(a, b), max: Math.max(a, b),
        modulo: b ? ((a % b) + b) % b : 0, sin: Math.sin((a * Math.PI) / 180) * b, cos: Math.cos((a * Math.PI) / 180) * b, abs: Math.abs(a), floor: Math.floor(a), round: Math.round(a), sqrt: Math.sqrt(Math.max(0, a)),
        snap: b ? Math.round(a / b) * b : a, step: a >= b ? 1 : 0,
      };
      const v = r[i.op] ?? a * b;
      return { value: Number.isFinite(v) ? v : 0 };
    } });
  R({ hidden: true, id: 'geo.mapRange', label: 'geo.mapRange', category: 'math', inputs: [N('value', 'value', 0.5, undefined, undefined, 0.05), N('inMin', 'inMin', 0), N('inMax', 'inMax', 1), N('outMin', 'outMin', 0), N('outMax', 'outMax', 100), B('clamp', 'clamp', true)], outputs: [VAL],
    evaluate: (_c, i) => {
      const span = num(i.inMax, 1) - num(i.inMin);
      let t = span ? (num(i.value) - num(i.inMin)) / span : 0;
      if (i.clamp) t = Math.max(0, Math.min(1, t));
      return { value: num(i.outMin) + (num(i.outMax, 1) - num(i.outMin)) * t };
    } });
  R({ hidden: true, id: 'geo.mix', label: 'geo.mix', category: 'math', inputs: [N('a', 'a', 0), N('b', 'b', 1), N('t', 'amount', 0.5, 0, 1, 0.01), S('ease', 'easing', ['linear', 'easeIn', 'easeOut', 'easeInOut', 'smooth'], 'linear')], outputs: [VAL],
    evaluate: (_c, i) => {
      let t = Math.max(0, Math.min(1, num(i.t, 0.5)));
      if (i.ease === 'easeIn') t = t * t; else if (i.ease === 'easeOut') t = 1 - (1 - t) * (1 - t); else if (i.ease === 'easeInOut') t = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; else if (i.ease === 'smooth') t = t * t * (3 - 2 * t);
      return { value: num(i.a) + (num(i.b, 1) - num(i.a)) * t };
    } });
  R({ hidden: true, id: 'geo.wave', label: 'geo.waveValue', category: 'math',
    inputs: [S('shape', 'shape', ['sine', 'triangle', 'square', 'saw', 'bounce'], 'sine'), N('frequency', 'frequency', 0.5, 0, undefined, 0.05), N('amplitude', 'amplitude', 20, undefined, undefined, 1), N('phase', 'phase', 0, undefined, undefined, 0.05), N('offset', 'offset', 0, undefined, undefined, 1), N('time', 'time', -1, undefined, undefined, 0.1)],
    outputs: [VAL],
    evaluate: (c, i) => {
      const tt = c.connected('time') ? num(i.time) : c.time;
      const p = tt * num(i.frequency, 0.5) + num(i.phase);
      const f = fract(p);
      const w = i.shape === 'triangle' ? 1 - 4 * Math.abs(f - 0.5) : i.shape === 'square' ? (f < 0.5 ? 1 : -1) : i.shape === 'saw' ? f * 2 - 1 : i.shape === 'bounce' ? Math.abs(Math.sin(p * Math.PI)) : Math.sin(p * Math.PI * 2);
      return { value: num(i.offset) + w * num(i.amplitude, 20) };
    } });
  R({ hidden: true, id: 'geo.noise', label: 'geo.noise', category: 'math', inputs: [N('speed', 'speed', 0.5, undefined, undefined, 0.05), N('amplitude', 'amplitude', 10, undefined, undefined, 1), N('seed', 'seed', 1, undefined, undefined, 1), N('spread', 'spread', 1, undefined, undefined, 0.1)], outputs: [VAL],
    evaluate: (c, i) => ({ value: noise1(c.time * num(i.speed, 0.5) + num(i.seed, 1) * 13.7 + c.instance.index * num(i.spread, 1) * 3.1) * num(i.amplitude, 10) }) });
  R({ hidden: true, id: 'geo.spring', label: 'geo.spring', category: 'math', inputs: [N('time', 'time', 0, undefined, undefined, 0.05), N('frequency', 'frequency', 3, 0.1, undefined, 0.1), N('damping', 'damping', 4, 0, undefined, 0.1), N('from', 'from', 0), N('to', 'to', 1)], outputs: [VAL],
    evaluate: (c, i) => {
      const t = Math.max(0, c.connected('time') ? num(i.time) : c.time);
      const k = 1 - Math.exp(-num(i.damping, 4) * t) * Math.cos(num(i.frequency, 3) * Math.PI * 2 * t);
      return { value: num(i.from) + (num(i.to, 1) - num(i.from)) * k };
    } });

  /* Instances (copies of the element) --------------------------------------- */
  R({ id: 'geo.grid', label: 'geo.grid', category: 'instance',
    inputs: [N('columns', 'columns', 4, 1, 100, 1), N('rows', 'rows', 3, 1, 100, 1), N('spacingX', 'spacingX', 160, undefined, undefined, 1), N('spacingY', 'spacingY', 160, undefined, undefined, 1), B('center', 'center', true)],
    outputs: [GEO_OUT],
    evaluate: (_c, i) => {
      const cols = Math.max(1, Math.min(100, Math.round(num(i.columns, 4)))), rows = Math.max(1, Math.min(100, Math.round(num(i.rows, 3))));
      const sx = num(i.spacingX, 160), sy = num(i.spacingY, 160);
      const ox = i.center ? ((cols - 1) * sx) / 2 : 0, oy = i.center ? ((rows - 1) * sy) / 2 : 0;
      const out: GeoInstance[] = [];
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) if (out.length < MAX_INSTANCES) out.push(inst(q * sx - ox, r * sy - oy, 0, 0));
      return { geometry: reindex(out) };
    } });
  R({ id: 'geo.circle', label: 'geo.circle', category: 'instance',
    inputs: [N('count', 'count', 8, 1, MAX_INSTANCES, 1), N('radius', 'radius', 240, undefined, undefined, 1), N('start', 'startAngle', 0, undefined, undefined, 1), N('sweep', 'sweep', 360, undefined, undefined, 1), B('align', 'alignRotation', true)],
    outputs: [GEO_OUT],
    evaluate: (_c, i) => {
      const n = Math.max(1, Math.min(MAX_INSTANCES, Math.round(num(i.count, 8))));
      const sweep = num(i.sweep, 360), full = Math.abs(sweep) >= 360;
      const out: GeoInstance[] = [];
      for (let k = 0; k < n; k++) {
        const a = num(i.start) + (full ? (sweep * k) / n : n > 1 ? (sweep * k) / (n - 1) : 0);
        const r = (a * Math.PI) / 180;
        out.push(inst(Math.cos(r) * num(i.radius, 240), Math.sin(r) * num(i.radius, 240), k, n, i.align ? a + 90 : 0));
      }
      return { geometry: out };
    } });
  R({ id: 'geo.line', label: 'geo.line', category: 'instance',
    inputs: [N('count', 'count', 5, 1, MAX_INSTANCES, 1), V('from', 'from', { x: -300, y: 0 }), V('to', 'to', { x: 300, y: 0 })],
    outputs: [GEO_OUT],
    evaluate: (_c, i) => {
      const n = Math.max(1, Math.min(MAX_INSTANCES, Math.round(num(i.count, 5))));
      const a = vec(i.from), b = vec(i.to);
      const out: GeoInstance[] = [];
      for (let k = 0; k < n; k++) { const t = n > 1 ? k / (n - 1) : 0; out.push(inst(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, k, n)); }
      return { geometry: out };
    } });
  R({ id: 'geo.path', label: 'geo.path', category: 'instance',
    inputs: [N('count', 'count', 12, 1, MAX_INSTANCES, 1), S('curve', 'curve', ['wave', 'spiral', 'arc', 'heart', 'infinity'], 'wave'), N('width', 'width', 600, undefined, undefined, 1), N('height', 'height', 120, undefined, undefined, 1), N('turns', 'turns', 2, undefined, undefined, 0.1), B('align', 'alignRotation', false)],
    outputs: [GEO_OUT],
    evaluate: (_c, i) => {
      const n = Math.max(1, Math.min(MAX_INSTANCES, Math.round(num(i.count, 12))));
      const W = num(i.width, 600), H = num(i.height, 120), turns = num(i.turns, 2);
      const at = (t: number): Vec => {
        switch (i.curve) {
          case 'spiral': { const a = t * turns * Math.PI * 2, r = t * W * 0.5; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }
          case 'arc': { const a = Math.PI + t * Math.PI; return { x: Math.cos(a) * W * 0.5, y: Math.sin(a) * H }; }
          case 'heart': { const a = t * Math.PI * 2; return { x: (16 * Math.pow(Math.sin(a), 3) * W) / 34, y: (-(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * H) / 17 }; }
          case 'infinity': { const a = t * Math.PI * 2, d = 1 + Math.sin(a) * Math.sin(a); return { x: (Math.cos(a) * W * 0.5) / d, y: (Math.sin(a) * Math.cos(a) * H) / d }; }
          default: return { x: (t - 0.5) * W, y: Math.sin(t * turns * Math.PI * 2) * H * 0.5 };
        }
      };
      const closed = i.curve === 'heart' || i.curve === 'infinity';
      const out: GeoInstance[] = [];
      for (let k = 0; k < n; k++) {
        const t = closed ? k / n : n > 1 ? k / (n - 1) : 0;
        const p = at(t), q = at(Math.min(1, t + 0.002)), pr = at(Math.max(0, t - 0.002));
        const ang = (Math.atan2(q.y - pr.y, q.x - pr.x) * 180) / Math.PI;
        out.push(inst(p.x, p.y, k, n, i.align ? ang : 0));
      }
      return { geometry: out };
    } });
  R({ id: 'geo.transform', label: 'geo.transform', category: 'transform',
    inputs: [GEO_IN, V('offset', 'offset'), N('rotation', 'rotation', 0, undefined, undefined, 1), N('scale', 'scale', 1, undefined, undefined, 0.05), N('opacity', 'opacity', 1, 0, 1, 0.05)],
    outputs: [GEO_OUT],
    evaluate: (c, i) => {
      const src: GeoInstance[] = Array.isArray(i.geometry) ? i.geometry : [{ ...c.instance, index: 0, count: 1 }];
      return {
        geometry: src.map((g) => {
          const o = vec(c.field('offset', g) ?? { x: 0, y: 0 });
          const s = num(c.field('scale', g), 1);
          return { ...g, x: g.x + o.x, y: g.y + o.y, rotation: g.rotation + num(c.field('rotation', g)), scaleX: g.scaleX * s, scaleY: g.scaleY * s, opacity: g.opacity * Math.max(0, Math.min(1, num(c.field('opacity', g), 1))) };
        }),
      };
    } });
  R({ id: 'geo.join', label: 'geo.join', category: 'transform', inputs: [{ ...GEO_IN, id: 'a', label: 'geo.port.geometryA' }, { ...GEO_IN, id: 'b', label: 'geo.port.geometryB' }], outputs: [GEO_OUT],
    evaluate: (_c, i) => ({ geometry: reindex([...(Array.isArray(i.a) ? i.a : []), ...(Array.isArray(i.b) ? i.b : [])].slice(0, MAX_INSTANCES)) }) });
  R({ id: 'geo.cull', label: 'geo.cull', category: 'transform', inputs: [GEO_IN, N('keep', 'keepEvery', 2, 1, undefined, 1), N('offset', 'offset', 0, 0, undefined, 1), N('limit', 'limit', 0, 0, undefined, 1)], outputs: [GEO_OUT],
    evaluate: (_c, i) => {
      const src: GeoInstance[] = Array.isArray(i.geometry) ? i.geometry : [];
      const every = Math.max(1, Math.round(num(i.keep, 2))), off = Math.round(num(i.offset));
      let out = src.filter((_g, k) => (k - off) % every === 0 && k >= off);
      if (num(i.limit) > 0) out = out.slice(0, Math.round(num(i.limit)));
      return { geometry: reindex(out) };
    } });

  /* Deformers (bend the element's mesh) -------------------------------------- */
  const deformer = (id: string, kind: string, inputs: GeoPortDef[], extra?: (c: any, i: Record<string, any>) => Record<string, any>) =>
    R({ id, label: id, category: 'deform', inputs: [DEF_IN, ...inputs], outputs: [DEF_OUT],
      evaluate: (c, i) => {
        const d: Deformer = { kind };
        for (const p of inputs) d[p.id] = p.type === 'select' ? i[p.id] : num(i[p.id], p.default);
        Object.assign(d, extra?.(c, i));
        return { deform: [...(Array.isArray(i.deform) ? i.deform : []), d] };
      } });
  deformer('geo.dWave', 'wave', [S('axis', 'axis', ['x', 'y'], 'x'), N('amplitude', 'amplitude', 12, undefined, undefined, 1), N('wavelength', 'wavelength', 240, 1, undefined, 1), N('speed', 'speed', 0.5, undefined, undefined, 0.05), N('phase', 'phase', 0, undefined, undefined, 0.1)]);
  deformer('geo.dTwist', 'twist', [N('angle', 'angle', 45, undefined, undefined, 1), N('radius', 'radius01', 0.8, 0.05, 4, 0.05), N('cx', 'centerX', 0.5, undefined, undefined, 0.05), N('cy', 'centerY', 0.5, undefined, undefined, 0.05)]);
  deformer('geo.dBend', 'bend', [N('angle', 'angle', 25, undefined, undefined, 1), N('cx', 'centerX', 0.5, undefined, undefined, 0.05)]);
  deformer('geo.dBulge', 'bulge', [N('amount', 'amount', 0.4, -1, 3, 0.05), N('radius', 'radius01', 0.4, 0.05, 4, 0.05), N('cx', 'centerX', 0.5, undefined, undefined, 0.05), N('cy', 'centerY', 0.5, undefined, undefined, 0.05)]);
  deformer('geo.dNoise', 'noise', [N('amount', 'amount', 8, undefined, undefined, 1), N('scale', 'noiseScale', 120, 1, undefined, 1), N('speed', 'speed', 0.5, undefined, undefined, 0.05), N('seed', 'seed', 1, undefined, undefined, 1)]);
  deformer('geo.dSquash', 'squash', [N('amount', 'amount', 0.15, -0.9, 3, 0.01)]);
  deformer('geo.dTaper', 'taper', [S('axis', 'axis', ['y', 'x'], 'y'), N('amount', 'amount', 0.4, -2, 1, 0.05)]);

  /* Output and drivers ------------------------------------------------------- */
  R({ id: 'geo.output', label: 'geo.output', category: 'output', sink: true, inputs: [GEO_IN, DEF_IN], outputs: [],
    evaluate: (c, i) => {
      if (Array.isArray(i.geometry)) c.result.instances = i.geometry.slice(0, MAX_INSTANCES);
      if (Array.isArray(i.deform)) c.result.deformers.push(...i.deform);
      return {};
    } });
  R({ id: 'geo.move', label: 'geo.move', category: 'drive', sink: true,
    inputs: [V('offset', 'offset'), N('rotation', 'rotation', 0, undefined, undefined, 1), N('scale', 'scale', 1, undefined, undefined, 0.05), N('opacity', 'opacity', 1, 0, 1, 0.05)],
    outputs: [],
    evaluate: (c, i) => {
      const o = vec(i.offset);
      const d = c.result.drives, id = c.selfId;
      if (o.x) d.push({ layerId: id, prop: 'x', value: o.x, mode: 'add' });
      if (o.y) d.push({ layerId: id, prop: 'y', value: o.y, mode: 'add' });
      if (num(i.rotation)) d.push({ layerId: id, prop: 'rotation', value: num(i.rotation), mode: 'add' });
      if (num(i.scale, 1) !== 1) { d.push({ layerId: id, prop: 'scaleX', value: num(i.scale, 1), mode: 'mul' }); d.push({ layerId: id, prop: 'scaleY', value: num(i.scale, 1), mode: 'mul' }); }
      if (num(i.opacity, 1) !== 1) d.push({ layerId: id, prop: 'opacity', value: Math.max(0, Math.min(1, num(i.opacity, 1))), mode: 'mul' });
      return {};
    } });
  R({ id: 'geo.bone', label: 'geo.bone', category: 'bone', sink: true,
    inputs: [{ id: 'bone', label: 'geo.port.bone', type: 'bone', inlineOnly: true, default: '' }, N('rotation', 'rotation', 0, undefined, undefined, 1), V('offset', 'offset'), N('stretch', 'stretch', 1, undefined, undefined, 0.05)],
    outputs: [],
    evaluate: (c, i) => {
      if (!i.bone) return {};
      const d = c.result.drives, o = vec(i.offset);
      if (num(i.rotation)) d.push({ layerId: i.bone, prop: 'rotation', value: num(i.rotation), mode: 'add' });
      if (o.x) d.push({ layerId: i.bone, prop: 'x', value: o.x, mode: 'add' });
      if (o.y) d.push({ layerId: i.bone, prop: 'y', value: o.y, mode: 'add' });
      if (num(i.stretch, 1) !== 1) d.push({ layerId: i.bone, prop: 'scaleX', value: num(i.stretch, 1), mode: 'mul' });
      return {};
    } });
  R({ id: 'geo.boneAngle', label: 'geo.boneAngle', category: 'bone', inputs: [{ id: 'bone', label: 'geo.port.bone', type: 'bone', inlineOnly: true, default: '' }],
    outputs: [{ id: 'rotation', label: 'geo.port.rotation', type: 'number' }, { id: 'position', label: 'geo.port.position', type: 'vector' }],
    evaluate: (c, i) => { const p = (i.bone && c.layerProps(i.bone)) || {}; return { rotation: num(p.rotation), position: { x: num(p.x), y: num(p.y) } }; } });
  R({ hidden: true, id: 'geo.drive', label: 'geo.drive', category: 'drive', sink: true,
    inputs: [N('value', 'value', 0, undefined, undefined, 0.1), { id: 'layer', label: 'geo.port.targetLayer', type: 'layer', inlineOnly: true, default: '' }, { id: 'prop', label: 'geo.port.prop', type: 'prop', inlineOnly: true, default: 'rotation' }, S('mode', 'mode', ['set', 'add', 'mul'], 'set')],
    outputs: [],
    evaluate: (c, i) => { if (i.prop) c.result.drives.push({ layerId: i.layer || c.selfId, prop: i.prop, value: num(i.value), mode: i.mode || 'set' }); return {}; } });
}

/** Starter graphs for the geometry nodes editor. */
export const GEO_PRESETS: { id: string; label: string; make(): { nodes: any[]; edges: any[] } }[] = (() => {
  let k = 0;
  const id = (p: string) => `${p}${++k}`;
  const node = (type: string, x: number, y: number, values: Record<string, any> = {}) => ({ id: id('gn'), type, x, y, values });
  const edge = (a: any, ap: string, b: any, bp: string) => ({ id: id('ge'), from: { node: a.id, port: ap }, to: { node: b.id, port: bp } });
  return [
    { id: 'empty', label: 'geoPreset.empty', make: () => { const o = node('geo.output', 520, 120); return { nodes: [o], edges: [] }; } },
    { id: 'float', label: 'geoPreset.float', make: () => {
      const w = node('geo.wave', 40, 20, { frequency: 0.4, amplitude: 14 }), v = node('geo.vector', 320, 20), r = node('geo.wave', 40, 340, { frequency: 0.2, amplitude: 3, phase: 0.25 }), m = node('geo.move', 580, 120);
      return { nodes: [w, v, r, m], edges: [edge(w, 'value', v, 'y'), edge(v, 'vector', m, 'offset'), edge(r, 'value', m, 'rotation')] };
    } },
    { id: 'ring', label: 'geoPreset.ring', make: () => {
      const c = node('geo.circle', 40, 20, { count: 10, radius: 260 }), ix = node('geo.index', 40, 330), mth = node('geo.math', 300, 330, { op: 'multiply', b: 0.1 }), t = node('geo.time', 40, 520), add = node('geo.math', 560, 400, { op: 'add' }), w = node('geo.wave', 820, 400, { frequency: 1, amplitude: 0.15, offset: 1, time: 0 }), tr = node('geo.transform', 820, 20), o = node('geo.output', 1100, 60);
      return { nodes: [c, ix, mth, t, add, w, tr, o], edges: [edge(c, 'geometry', tr, 'geometry'), edge(ix, 'index', mth, 'a'), edge(mth, 'value', add, 'a'), edge(t, 'seconds', add, 'b'), edge(add, 'value', w, 'time'), edge(w, 'value', tr, 'scale'), edge(tr, 'geometry', o, 'geometry')] };
    } },
    { id: 'gridWave', label: 'geoPreset.gridWave', make: () => {
      const g = node('geo.grid', 40, 20, { columns: 6, rows: 4, spacingX: 150, spacingY: 150 }), ix = node('geo.index', 40, 330), mth = node('geo.math', 300, 330, { op: 'multiply', b: 0.08 }), w = node('geo.wave', 560, 330, { frequency: 0.6, amplitude: 24 }), v = node('geo.vector', 820, 400), tr = node('geo.transform', 820, 20), o = node('geo.output', 1100, 60);
      return { nodes: [g, ix, mth, w, v, tr, o], edges: [edge(g, 'geometry', tr, 'geometry'), edge(ix, 'index', mth, 'a'), edge(mth, 'value', w, 'phase'), edge(w, 'value', v, 'y'), edge(v, 'vector', tr, 'offset'), edge(tr, 'geometry', o, 'geometry')] };
    } },
    { id: 'jelly', label: 'geoPreset.jelly', make: () => {
      const w = node('geo.wave', 40, 20, { frequency: 1.2, amplitude: 0.08 }), s = node('geo.dSquash', 320, 20), wv = node('geo.dWave', 580, 20, { amplitude: 6, wavelength: 300, speed: 0.8 }), o = node('geo.output', 860, 60);
      return { nodes: [w, s, wv, o], edges: [edge(w, 'value', s, 'amount'), edge(s, 'deform', wv, 'deform'), edge(wv, 'deform', o, 'deform')] };
    } },
    { id: 'flag', label: 'geoPreset.flag', make: () => {
      const wv = node('geo.dWave', 40, 20, { amplitude: 14, wavelength: 260, speed: 0.7 }), n = node('geo.dNoise', 320, 20, { amount: 4 }), o = node('geo.output', 600, 60);
      return { nodes: [wv, n, o], edges: [edge(wv, 'deform', n, 'deform'), edge(n, 'deform', o, 'deform')] };
    } },
    { id: 'swirl', label: 'geoPreset.swirl', make: () => {
      const w = node('geo.wave', 40, 20, { frequency: 0.25, amplitude: 60 }), tw = node('geo.dTwist', 320, 20), o = node('geo.output', 600, 60);
      return { nodes: [w, tw, o], edges: [edge(w, 'value', tw, 'angle'), edge(tw, 'deform', o, 'deform')] };
    } },
  ];
})();
