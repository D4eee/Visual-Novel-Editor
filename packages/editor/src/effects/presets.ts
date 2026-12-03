import type { EffectGraph, EffectNode, EffectEdge, EffectParam } from '@vne/core';
import { newId, migrateValueNodes } from '@vne/core';

type N = { key: string; type: string; x: number; y: number; values?: Record<string, any> };
type E = [string, string, string, string];

function build(name: string, nodes: N[], edges: E[], params: EffectParam[] = []): EffectGraph {
  const ids = new Map(nodes.map((n) => [n.key, newId('fxn')]));
  const outNodes: EffectNode[] = nodes.map((n) => ({ id: ids.get(n.key)!, type: n.type, x: n.x, y: n.y, values: n.values || {} }));
  const outEdges: EffectEdge[] = edges.map(([a, ap, b, bp]) => ({ id: newId('fxe'), from: { node: ids.get(a)!, port: ap }, to: { node: ids.get(b)!, port: bp } }));
  const g: EffectGraph = { id: newId('fxg'), name, nodes: outNodes, edges: outEdges, params };
  migrateValueNodes(g); // presets are written with the pre-2.1 value nodes; use the shared ones
  return g;
}

/** Starting points for the procedural effect editor. Each preset is an ordinary, editable graph. */
export const EFFECT_PRESETS: { id: string; label: string; make: () => EffectGraph }[] = [
  { id: 'empty', label: 'preset.empty', make: () => build('Effect', [{ key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'out', type: 'fx.output', x: 520, y: 80 }], [['in', 'image', 'out', 'image']]) },
  { id: 'glow', label: 'preset.glow', make: () => {
    const p: EffectParam = { id: 'glow', name: 'Glow', type: 'number', default: 18, min: 0, max: 80 };
    return build('Glow', [
      { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 220, values: { param: 'glow' } },
      { key: 'glow', type: 'fx.glow', x: 300, y: 80, values: { color: '#ffe8a8', radius: 18, strength: 1 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
    ], [['in', 'image', 'glow', 'image'], ['param', 'value', 'glow', 'radius'], ['glow', 'image', 'out', 'image']], [p]);
  } },
  { id: 'blur', label: 'preset.blur', make: () => build('Blur', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 220, values: { param: 'blur' } },
    { key: 'blur', type: 'fx.blur', x: 300, y: 80, values: { radius: 6 } }, { key: 'out', type: 'fx.output', x: 560, y: 80 },
  ], [['in', 'image', 'blur', 'image'], ['param', 'value', 'blur', 'radius'], ['blur', 'image', 'out', 'image']], [{ id: 'blur', name: 'Blur', type: 'number', default: 6, min: 0, max: 60 }]) },
  { id: 'dream', label: 'preset.dream', make: () => build('Dreamy', [
    { key: 'in', type: 'fx.input', x: 40, y: 100 }, { key: 'blur', type: 'fx.blur', x: 280, y: 220, values: { radius: 14 } },
    { key: 'blend', type: 'fx.blend', x: 520, y: 100, values: { mode: 'screen', amount: 0.6 } }, { key: 'color', type: 'fx.colorAdjust', x: 760, y: 100, values: { brightness: 1.05, contrast: 0.95, saturation: 1.15, hue: 0 } },
    { key: 'out', type: 'fx.output', x: 1000, y: 100 },
  ], [['in', 'image', 'blend', 'a'], ['in', 'image', 'blur', 'image'], ['blur', 'image', 'blend', 'b'], ['blend', 'image', 'color', 'image'], ['color', 'image', 'out', 'image']]) },
  { id: 'oldfilm', label: 'preset.oldfilm', make: () => build('Old film', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'sepia', type: 'fx.sepia', x: 260, y: 80, values: { amount: 0.85 } },
    { key: 'noise', type: 'fx.noise', x: 260, y: 260, values: { scale: 3, speed: 8, colorA: 'rgba(0,0,0,0)', colorB: 'rgba(255,255,255,0.35)' } },
    { key: 'blend', type: 'fx.blend', x: 500, y: 80, values: { mode: 'overlay', amount: 0.5 } }, { key: 'vig', type: 'fx.vignette', x: 740, y: 80, values: { amount: 0.7, softness: 0.6 } },
    { key: 'out', type: 'fx.output', x: 980, y: 80 },
  ], [['in', 'image', 'sepia', 'image'], ['sepia', 'image', 'blend', 'a'], ['noise', 'image', 'blend', 'b'], ['blend', 'image', 'vig', 'image'], ['vig', 'image', 'out', 'image']]) },
  { id: 'wave', label: 'preset.wave', make: () => build('Heat wave', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'wave', type: 'fx.wave', x: 300, y: 80, values: { amplitude: 6, frequency: 18, speed: 3, direction: 'horizontal' } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'wave', 'image'], ['wave', 'image', 'out', 'image']]) },
  { id: 'ripple', label: 'preset.ripple', make: () => build('Ripple', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'rip', type: 'fx.ripple', x: 300, y: 80 }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'rip', 'image'], ['rip', 'image', 'out', 'image']]) },
  { id: 'pulse', label: 'preset.pulse', make: () => build('Pulse', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'out', type: 'fx.output', x: 520, y: 80 },
    { key: 'osc', type: 'fx.oscillator', x: 40, y: 260, values: { frequency: 1, amplitude: 0.04, offset: 1 } },
    { key: 'dx', type: 'fx.drive', x: 300, y: 240, values: { prop: 'scaleX' } }, { key: 'dy', type: 'fx.drive', x: 300, y: 360, values: { prop: 'scaleY' } },
  ], [['in', 'image', 'out', 'image'], ['osc', 'value', 'dx', 'value'], ['osc', 'value', 'dy', 'value']]) },
  { id: 'spin', label: 'preset.spin', make: () => build('Spin', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'out', type: 'fx.output', x: 520, y: 80 },
    { key: 'time', type: 'fx.time', x: 40, y: 260, values: { speed: 1 } }, { key: 'mul', type: 'fx.math', x: 260, y: 260, values: { op: 'multiply', b: 45 } },
    { key: 'd', type: 'fx.drive', x: 500, y: 260, values: { prop: 'rotation' } },
  ], [['in', 'image', 'out', 'image'], ['time', 'value', 'mul', 'a'], ['mul', 'value', 'd', 'value']]) },
  { id: 'mood', label: 'preset.mood', make: () => {
    // Desaturates the layer as a variable goes down — a variable-driven effect.
    return build('Mood tint', [
      { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'var', type: 'fx.variable', x: 40, y: 240 },
      { key: 'map', type: 'fx.mapRange', x: 280, y: 240, values: { inMin: 0, inMax: 10, outMin: 0.2, outMax: 1.2 } },
      { key: 'adj', type: 'fx.colorAdjust', x: 520, y: 80 }, { key: 'out', type: 'fx.output', x: 780, y: 80 },
    ], [['in', 'image', 'adj', 'image'], ['var', 'value', 'map', 'value'], ['map', 'value', 'adj', 'saturation'], ['adj', 'image', 'out', 'image']]);
  } },
  // After-Effects-style looks (1.3.1). Each has a keyframable parameter where one makes sense.
  { id: 'glitch', label: 'preset.glitch', make: () => build('Glitch', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 240, values: { param: 'glitch' } },
    { key: 'g', type: 'fx.glitch', x: 300, y: 80, values: { amount: 0.5, block: 14, speed: 1, split: 5 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'g', 'image'], ['param', 'value', 'g', 'amount'], ['g', 'image', 'out', 'image']], [{ id: 'glitch', name: 'Glitch', type: 'number', default: 0.5, min: 0, max: 1 }]) },
  { id: 'comic', label: 'preset.comic', make: () => build('Comic print', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'post', type: 'fx.posterize', x: 280, y: 80, values: { levels: 5 } },
    { key: 'ht', type: 'fx.halftone', x: 520, y: 80, values: { cell: 7, angle: 45, useColor: true } }, { key: 'st', type: 'fx.stroke', x: 780, y: 80, values: { width: 5, color: '#111111' } },
    { key: 'out', type: 'fx.output', x: 1040, y: 80 },
  ], [['in', 'image', 'post', 'image'], ['post', 'image', 'ht', 'image'], ['ht', 'image', 'st', 'image'], ['st', 'image', 'out', 'image']]) },
  { id: 'neon', label: 'preset.neon', make: () => build('Neon edges', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'e', type: 'fx.findEdges', x: 280, y: 80, values: { strength: 3, color: '#5af0ff', keep: 0 } },
    { key: 'g', type: 'fx.glow', x: 540, y: 80, values: { color: '#5af0ff', radius: 14, strength: 1.5 } }, { key: 'out', type: 'fx.output', x: 800, y: 80 },
  ], [['in', 'image', 'e', 'image'], ['e', 'image', 'g', 'image'], ['g', 'image', 'out', 'image']]) },
  { id: 'crt', label: 'preset.crt', make: () => build('Old monitor', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'ch', type: 'fx.chromatic', x: 280, y: 80, values: { amount: 2 } },
    { key: 'crt', type: 'fx.crt', x: 520, y: 80 }, { key: 'out', type: 'fx.output', x: 780, y: 80 },
  ], [['in', 'image', 'ch', 'image'], ['ch', 'image', 'crt', 'image'], ['crt', 'image', 'out', 'image']]) },
  { id: 'heat', label: 'preset.heat', make: () => build('Heat haze', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 240, values: { param: 'haze' } },
    { key: 'd', type: 'fx.turbulentDisplace', x: 300, y: 80, values: { amount: 12, size: 60, speed: 0.6 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'd', 'image'], ['param', 'value', 'd', 'amount'], ['d', 'image', 'out', 'image']], [{ id: 'haze', name: 'Haze', type: 'number', default: 12, min: 0, max: 120 }]) },
  { id: 'dissolve', label: 'preset.dissolve', make: () => build('Burn away', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 240, values: { param: 'burn' } },
    { key: 'd', type: 'fx.dissolve', x: 300, y: 80, values: { progress: 0, edge: 0.08, edgeColor: '#ffa040' } }, { key: 'out', type: 'fx.output', x: 600, y: 80 },
  ], [['in', 'image', 'd', 'image'], ['param', 'value', 'd', 'progress'], ['d', 'image', 'out', 'image']], [{ id: 'burn', name: 'Burn', type: 'number', default: 0, min: 0, max: 1 }]) },
  { id: 'rays', label: 'preset.rays', make: () => build('Light rays', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'r', type: 'fx.lightRays', x: 300, y: 80, values: { intensity: 1.4, length: 0.45, cy: 0.2 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'r', 'image'], ['r', 'image', 'out', 'image']]) },
  { id: 'cinematic', label: 'preset.cinematic', make: () => build('Cinematic grade', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'lv', type: 'fx.levels', x: 280, y: 80, values: { inBlack: 0.04, inWhite: 0.96, gamma: 1.05, outBlack: 0.03, outWhite: 0.98 } },
    { key: 'cb', type: 'fx.colorBalance', x: 540, y: 80, values: { shadows: '#6f86a8', mids: '#808080', highs: '#b0906a', amount: 0.8 } }, { key: 'v', type: 'fx.vignette', x: 800, y: 80 },
    { key: 'out', type: 'fx.output', x: 1060, y: 80 },
  ], [['in', 'image', 'lv', 'image'], ['lv', 'image', 'cb', 'image'], ['cb', 'image', 'v', 'image'], ['v', 'image', 'out', 'image']]) },
  { id: 'speed', label: 'preset.speed', make: () => build('Speed lines', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'param', type: 'fx.param', x: 40, y: 240, values: { param: 'zoom' } },
    { key: 'b', type: 'fx.radialBlur', x: 300, y: 80, values: { mode: 'zoom', amount: 18 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'b', 'image'], ['param', 'value', 'b', 'amount'], ['b', 'image', 'out', 'image']], [{ id: 'zoom', name: 'Zoom blur', type: 'number', default: 18, min: 0, max: 100 }]) },
  { id: 'kaleido', label: 'preset.kaleido', make: () => build('Kaleidoscope', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'time', type: 'fx.time', x: 40, y: 240, values: { speed: 1 } }, { key: 'mul', type: 'fx.math', x: 260, y: 240, values: { op: 'multiply', b: 20 } },
    { key: 'k', type: 'fx.kaleidoscope', x: 520, y: 80, values: { segments: 8 } }, { key: 'out', type: 'fx.output', x: 800, y: 80 },
  ], [['in', 'image', 'k', 'image'], ['time', 'value', 'mul', 'a'], ['mul', 'value', 'k', 'angle'], ['k', 'image', 'out', 'image']]) },
];

/** Screen effects (2.1): the same kind of graph, over the whole frame of a page. */
export const POST_PRESETS: { id: string; label: string; make: () => EffectGraph }[] = [
  { id: 'empty', label: 'post.p.empty', make: () => build('Screen', [{ key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'out', type: 'fx.output', x: 520, y: 80 }], [['in', 'image', 'out', 'image']]) },
  { id: 'film', label: 'post.p.film', make: () => build('Film', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'grain', type: 'fx.grain', x: 280, y: 80, values: { amount: 0.1, size: 1.5 } },
    { key: 'vig', type: 'fx.vignette', x: 520, y: 80, values: { amount: 0.45, softness: 0.6 } }, { key: 'out', type: 'fx.output', x: 780, y: 80 },
  ], [['in', 'image', 'grain', 'image'], ['grain', 'image', 'vig', 'image'], ['vig', 'image', 'out', 'image']]) },
  { id: 'bloom', label: 'post.p.bloom', make: () => build('Bloom', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'b', type: 'fx.bloom', x: 300, y: 80, values: { threshold: 0.72, radius: 24, intensity: 0.9 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'b', 'image'], ['b', 'image', 'out', 'image']]) },
  { id: 'grade', label: 'post.p.grade', make: () => build('Color grade', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'cb', type: 'fx.colorBalance', x: 280, y: 80, values: { shadows: '#6f84a8', mids: '#808080', highs: '#b0957a', amount: 0.8 } },
    { key: 'lv', type: 'fx.levels', x: 540, y: 80, values: { inBlack: 0.04, inWhite: 0.96, gamma: 1.05 } }, { key: 'out', type: 'fx.output', x: 800, y: 80 },
  ], [['in', 'image', 'cb', 'image'], ['cb', 'image', 'lv', 'image'], ['lv', 'image', 'out', 'image']]) },
  { id: 'lut', label: 'post.p.lut', make: () => build('LUT', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'l', type: 'fx.lut', x: 300, y: 80, values: { amount: 1 } }, { key: 'out', type: 'fx.output', x: 580, y: 80 },
  ], [['in', 'image', 'l', 'image'], ['l', 'image', 'out', 'image']]) },
  { id: 'mono', label: 'post.p.mono', make: () => build('Black & white', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'g', type: 'fx.grayscale', x: 280, y: 80, values: { amount: 1 } },
    { key: 'lv', type: 'fx.levels', x: 520, y: 80, values: { inBlack: 0.08, inWhite: 0.9, gamma: 0.95 } }, { key: 'out', type: 'fx.output', x: 780, y: 80 },
  ], [['in', 'image', 'g', 'image'], ['g', 'image', 'lv', 'image'], ['lv', 'image', 'out', 'image']]) },
  { id: 'retro', label: 'post.p.retro', make: () => build('Retro screen', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'd', type: 'fx.dither', x: 280, y: 80, values: { levels: 6, scale: 3 } },
    { key: 'crt', type: 'fx.crt', x: 520, y: 80, values: { lines: 360, curve: 0.2, flicker: 0.15, vignette: 0.5 } }, { key: 'out', type: 'fx.output', x: 780, y: 80 },
  ], [['in', 'image', 'd', 'image'], ['d', 'image', 'crt', 'image'], ['crt', 'image', 'out', 'image']]) },
  { id: 'dream', label: 'post.p.dream', make: () => build('Dream', [
    { key: 'in', type: 'fx.input', x: 40, y: 80 }, { key: 'blur', type: 'fx.blur', x: 280, y: 240, values: { radius: 16 } },
    { key: 'blend', type: 'fx.blend', x: 520, y: 80, values: { mode: 'screen', amount: 0.55 } }, { key: 'vig', type: 'fx.vignette', x: 760, y: 80, values: { amount: 0.3, softness: 0.8 } },
    { key: 'out', type: 'fx.output', x: 1000, y: 80 },
  ], [['in', 'image', 'blend', 'a'], ['in', 'image', 'blur', 'image'], ['blur', 'image', 'blend', 'b'], ['blend', 'image', 'vig', 'image'], ['vig', 'image', 'out', 'image']]) },
];
