/**
 * Shared value nodes (2.1): one set of time / number / math / wave / noise / variable / element
 * property / drive nodes used by effect graphs, transition and screen-effect graphs and geometry
 * nodes. They replaced "fx.time", "geo.time" and friends (old graphs are converted when a project
 * is opened; the old nodes stay registered, hidden, for presets saved before 2.1).
 *
 * In geometry graphs number inputs are evaluated once per copy (`ctx.instance`), so Random and
 * Noise differ from copy to copy; elsewhere there is one copy.
 */
import type { Engine, EffectNodeDef, GeoNodeDef } from '@vne/core';
import { num, lerpColor } from '../math';

type Port = { id: string; label: string; type: any; default?: any; min?: number; max?: number; step?: number; options?: { value: string | number; label: string }[]; inlineOnly?: boolean };
interface ValueDef { id: string; label: string; category: 'value' | 'math' | 'drive'; animated?: boolean; inputs: Port[]; outputs: Port[]; evaluate(ctx: any, i: Record<string, any>): Record<string, any>; sink?: boolean; kinds?: ('effect' | 'post' | 'transition')[] }

const N = (id: string, def = 0, step = 0.1, min?: number, max?: number): Port => ({ id, label: `val.port.${id}`, type: 'number', default: def, step, min, max });
const S = (id: string, options: string[], def: string): Port => ({ id, label: `val.port.${id}`, type: 'select', inlineOnly: true, default: def, options: options.map((o) => ({ value: o, label: `val.opt.${o}` })) });
const C = (id: string, def: string): Port => ({ id, label: `val.port.${id}`, type: 'color', default: def });
const VALUE: Port = { id: 'value', label: 'val.port.value', type: 'number' };
const fract = (v: number) => v - Math.floor(v);
const hash = (n: number) => fract(Math.sin(n * 12.9898 + 78.233) * 43758.5453);
function noise1(x: number): number {
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
  return (hash(i) + (hash(i + 1) - hash(i)) * s) * 2 - 1;
}
const index = (c: any) => (c.instance ? num(c.instance.index) : 0);
const clockOr = (c: any, i: Record<string, any>, port: string) => (c.connected?.(port) ? num(i[port]) : c.time);
export function ease(t: number, kind: string): number {
  t = Math.max(0, Math.min(1, t));
  switch (kind) {
    case 'easeIn': return t * t;
    case 'easeOut': return 1 - (1 - t) * (1 - t);
    case 'easeInOut': return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'smooth': return t * t * (3 - 2 * t);
    case 'peak': return 1 - Math.abs(t * 2 - 1);
    case 'smoothPeak': { const p = 1 - Math.abs(t * 2 - 1); return p * p * (3 - 2 * p); }
    case 'reverse': return 1 - t;
    default: return t;
  }
}

export const MATH_OPS = ['add', 'subtract', 'multiply', 'divide', 'power', 'min', 'max', 'modulo', 'sin', 'cos', 'abs', 'floor', 'ceil', 'round', 'fract', 'sqrt', 'snap', 'step', 'oneMinus'];

export const VALUE_NODES: ValueDef[] = [
  { id: 'val.time', label: 'val.time', category: 'value', animated: true, inputs: [N('speed', 1)],
    outputs: [{ id: 'seconds', label: 'val.port.seconds', type: 'number' }, { id: 'loop', label: 'val.port.loop', type: 'number' }],
    evaluate: (c, i) => ({ seconds: c.time * num(i.speed, 1), loop: fract(c.time * num(i.speed, 1)) }) },
  { id: 'val.number', label: 'val.number', category: 'value', inputs: [N('value', 1)], outputs: [VALUE], evaluate: (_c, i) => ({ value: num(i.value) }) },
  { id: 'val.random', label: 'val.random', category: 'value', inputs: [N('min', 0), N('max', 1), N('seed', 1, 1)], outputs: [VALUE],
    evaluate: (c, i) => ({ value: num(i.min) + (num(i.max, 1) - num(i.min)) * hash(index(c) * 7.13 + num(i.seed, 1) * 31.7) }) },
  { id: 'val.variable', label: 'val.variable', category: 'value', inputs: [{ id: 'variable', label: 'val.port.variable', type: 'variable', inlineOnly: true, default: '' }], outputs: [VALUE],
    evaluate: (c, i) => { const v = i.variable && c.vars ? c.vars.get(i.variable) : 0; return { value: typeof v === 'boolean' ? (v ? 1 : 0) : num(v) }; } },
  { id: 'val.layerProp', label: 'val.layerProp', category: 'value', kinds: ['effect', 'post'], // transition graphs have no elements
    inputs: [{ id: 'layer', label: 'val.port.layer', type: 'layer', inlineOnly: true, default: '' }, { id: 'prop', label: 'val.port.prop', type: 'prop', inlineOnly: true, default: 'x' }], outputs: [VALUE],
    evaluate: (c, i) => { const p = (i.layer ? c.layerProps?.(i.layer) : c.selfProps) || c.selfProps || {}; return { value: num(p[i.prop]) }; } },
  { id: 'val.color', label: 'val.color', category: 'value', inputs: [C('color', '#ffffff')], outputs: [{ id: 'color', label: 'val.port.color', type: 'color' }],
    evaluate: (_c, i) => ({ color: i.color }) },
  { id: 'val.math', label: 'val.math', category: 'math', inputs: [S('op', MATH_OPS, 'multiply'), N('a', 1), N('b', 1), S('unit', ['deg', 'rad'], 'deg')], outputs: [VALUE],
    evaluate: (_c, i) => {
      const a = num(i.a), b = num(i.b);
      const ang = i.unit === 'rad' ? a : (a * Math.PI) / 180;
      const r: Record<string, number> = {
        add: a + b, subtract: a - b, multiply: a * b, divide: b ? a / b : 0, power: Math.pow(a, b), min: Math.min(a, b), max: Math.max(a, b),
        modulo: b ? ((a % b) + b) % b : 0, sin: Math.sin(ang) * b, cos: Math.cos(ang) * b, abs: Math.abs(a), floor: Math.floor(a), ceil: Math.ceil(a), round: Math.round(a),
        fract: fract(a), sqrt: Math.sqrt(Math.max(0, a)), snap: b ? Math.round(a / b) * b : a, step: a >= b ? 1 : 0, oneMinus: 1 - a,
      };
      const v = r[i.op] ?? a * b;
      return { value: Number.isFinite(v) ? v : 0 };
    } },
  { id: 'val.mapRange', label: 'val.mapRange', category: 'math', inputs: [N('value', 0.5, 0.05), N('inMin', 0), N('inMax', 1), N('outMin', 0), N('outMax', 1), { id: 'clamp', label: 'val.port.clamp', type: 'boolean', default: true }], outputs: [VALUE],
    evaluate: (_c, i) => {
      const span = num(i.inMax, 1) - num(i.inMin);
      let t = span ? (num(i.value) - num(i.inMin)) / span : 0;
      if (i.clamp !== false) t = Math.max(0, Math.min(1, t));
      return { value: num(i.outMin) + (num(i.outMax, 1) - num(i.outMin)) * t };
    } },
  { id: 'val.smoothstep', label: 'val.smoothstep', category: 'math', inputs: [N('value', 0.5, 0.05), N('edge0', 0, 0.05), N('edge1', 1, 0.05)], outputs: [VALUE],
    evaluate: (_c, i) => { const e0 = num(i.edge0), e1 = num(i.edge1, 1); const t = Math.max(0, Math.min(1, e1 === e0 ? (num(i.value) >= e0 ? 1 : 0) : (num(i.value) - e0) / (e1 - e0))); return { value: t * t * (3 - 2 * t) }; } },
  { id: 'val.clamp', label: 'val.clamp', category: 'math', inputs: [N('value', 0.5, 0.05), N('min', 0), N('max', 1)], outputs: [VALUE],
    evaluate: (_c, i) => ({ value: Math.max(num(i.min), Math.min(num(i.max, 1), num(i.value))) }) },
  { id: 'val.mix', label: 'val.mix', category: 'math', inputs: [N('a', 0), N('b', 1), N('t', 0.5, 0.01, 0, 1), S('ease', ['linear', 'easeIn', 'easeOut', 'easeInOut', 'smooth'], 'linear')], outputs: [VALUE],
    evaluate: (_c, i) => ({ value: num(i.a) + (num(i.b, 1) - num(i.a)) * ease(num(i.t, 0.5), i.ease) }) },
  { id: 'val.curve', label: 'val.curve', category: 'math', inputs: [N('t', 0.5, 0.01, 0, 1), S('shape', ['linear', 'easeIn', 'easeOut', 'easeInOut', 'smooth', 'peak', 'smoothPeak', 'reverse'], 'easeInOut')], outputs: [VALUE],
    evaluate: (_c, i) => ({ value: ease(num(i.t, 0.5), i.shape) }) },
  { id: 'val.wave', label: 'val.wave', category: 'math', animated: true,
    inputs: [S('shape', ['sine', 'triangle', 'square', 'saw', 'bounce'], 'sine'), N('frequency', 0.5, 0.05, 0), N('amplitude', 1, 0.1), N('phase', 0, 0.05), N('offset', 0, 0.1), N('time', -1, 0.1)], outputs: [VALUE],
    evaluate: (c, i) => {
      const p = clockOr(c, i, 'time') * num(i.frequency, 0.5) + num(i.phase);
      const f = fract(p);
      const w = i.shape === 'triangle' ? 1 - 4 * Math.abs(f - 0.5) : i.shape === 'square' ? (f < 0.5 ? 1 : -1) : i.shape === 'saw' ? f * 2 - 1 : i.shape === 'bounce' ? Math.abs(Math.sin(p * Math.PI)) : Math.sin(p * Math.PI * 2);
      return { value: num(i.offset) + w * num(i.amplitude, 1) };
    } },
  { id: 'val.noise', label: 'val.noise', category: 'math', animated: true, inputs: [N('speed', 0.5, 0.05), N('amplitude', 1, 0.1), N('seed', 1, 1), N('spread', 1, 0.1)], outputs: [VALUE],
    evaluate: (c, i) => ({ value: noise1(c.time * num(i.speed, 0.5) + num(i.seed, 1) * 13.7 + index(c) * num(i.spread, 1) * 3.1) * num(i.amplitude, 1) }) },
  { id: 'val.spring', label: 'val.spring', category: 'math', animated: true, inputs: [N('time', 0, 0.05), N('frequency', 3, 0.1, 0.1), N('damping', 4, 0.1, 0), N('from', 0), N('to', 1)], outputs: [VALUE],
    evaluate: (c, i) => {
      const t = Math.max(0, clockOr(c, i, 'time'));
      const k = 1 - Math.exp(-num(i.damping, 4) * t) * Math.cos(num(i.frequency, 3) * Math.PI * 2 * t);
      return { value: num(i.from) + (num(i.to, 1) - num(i.from)) * k };
    } },
  { id: 'val.mixColor', label: 'val.mixColor', category: 'math', inputs: [C('a', '#ffffff'), C('b', '#ff4060'), N('t', 0.5, 0.01, 0, 1)], outputs: [{ id: 'color', label: 'val.port.color', type: 'color' }],
    evaluate: (_c, i) => ({ color: lerpColor(i.a, i.b, Math.max(0, Math.min(1, num(i.t, 0.5)))) }) },
  { id: 'val.drive', label: 'val.drive', category: 'drive', sink: true, kinds: ['effect'], // drives work from element effects
    inputs: [N('value', 0), { id: 'layer', label: 'val.port.targetLayer', type: 'layer', inlineOnly: true, default: '' }, { id: 'prop', label: 'val.port.prop', type: 'prop', inlineOnly: true, default: 'rotation' }, S('mode', ['set', 'add', 'mul'], 'set')], outputs: [],
    evaluate: (c, i) => { if (i.prop) pushDrive(c, i.layer, i.prop, num(i.value), i.mode || 'set'); return {}; } },
  { id: 'val.driveColor', label: 'val.driveColor', category: 'drive', sink: true, kinds: ['effect'],
    inputs: [C('color', '#ffffff'), { id: 'layer', label: 'val.port.targetLayer', type: 'layer', inlineOnly: true, default: '' }, { id: 'prop', label: 'val.port.prop', type: 'prop', inlineOnly: true, default: 'color' }], outputs: [],
    evaluate: (c, i) => { if (i.prop) pushDrive(c, i.layer, i.prop, i.color, 'set'); return {}; } },
];

/** Effect graphs collect drives through ctx.drive; geometry graphs through ctx.result.drives. */
function pushDrive(c: any, layer: string, prop: string, value: any, mode: 'set' | 'add' | 'mul'): void {
  const id = layer || c.selfId;
  if (typeof c.drive === 'function') c.drive(id, prop, value, mode);
  else c.result?.drives?.push({ layerId: id, prop, value, mode });
}

export function registerValueNodes(engine: Engine, owner = 'core'): void {
  for (const d of VALUE_NODES) {
    const fx: EffectNodeDef = { id: d.id, label: d.label, category: d.category, animated: d.animated, kinds: d.kinds, inputs: d.inputs as any, outputs: d.outputs as any, evaluate: (c, i) => d.evaluate(c, i), owner } as EffectNodeDef;
    engine.effectNodes.register(fx, owner);
    const geo: GeoNodeDef = { id: d.id, label: d.label, category: d.category, sink: d.sink, inputs: d.inputs as any, outputs: d.outputs as any, evaluate: (c: any, i: any) => d.evaluate(c, i), owner } as GeoNodeDef;
    engine.geoNodes.register(geo, owner);
  }
}
