/**
 * Built-in transition graphs (2.1). Each preset is an ordinary node graph — the last page,
 * the next page and the progress feed effect nodes — so it can be opened and changed.
 * A preset is copied into Project.transitionGraphs the first time it is used.
 */
import type { EffectEdge, EffectGraph, EffectNode, Project } from './types';
import { newId } from './util';

type Spec = { key: string; type: string; x: number; y: number; values?: Record<string, any> };
type Link = [string, string, string, string];

function build(name: string, presetId: string, nodes: Spec[], links: Link[]): EffectGraph {
  const ids = new Map<string, string>();
  // Spread out: nodes show live previews, so they are taller than in a plain graph.
  const out: EffectNode[] = nodes.map((s) => { const id = newId('trn'); ids.set(s.key, id); return { id, type: s.type, x: Math.round(s.x * 1.25), y: Math.round(s.y * 1.7), values: { ...(s.values || {}) } }; });
  const edges: EffectEdge[] = links.map(([a, ap, b, bp]) => ({ id: newId('tre'), from: { node: ids.get(a)!, port: ap }, to: { node: ids.get(b)!, port: bp } }));
  return { id: newId('trg'), name, kind: 'transition', presetId, nodes: out, edges, params: [] };
}

const F = (y = 40): Spec => ({ key: 'from', type: 'tr.from', x: 40, y });
const T = (y = 200): Spec => ({ key: 'to', type: 'tr.to', x: 40, y });
const P = (y = 360): Spec => ({ key: 'p', type: 'tr.progress', x: 40, y });
const O = (x = 900, y = 120): Spec => ({ key: 'out', type: 'fx.output', x, y });

/** Wipe through a grayscale map: dark parts change first. */
function mapWipe(name: string, id: string, map: Spec, wipe: Record<string, any> = {}, extra: Spec[] = [], extraLinks: Link[] = []): EffectGraph {
  return build(name, id, [F(), T(), P(), { ...map, key: 'map' }, { key: 'w', type: 'tr.wipe', x: 560, y: 80, values: { soft: 0.06, ...wipe } }, O(), ...extra],
    [['from', 'image', 'w', 'from'], ['to', 'image', 'w', 'to'], ['map', 'image', 'w', 'map'], ['p', 'value', 'w', 'progress'], ['w', 'image', 'out', 'image'], ...extraLinks]);
}

/** Both pages go through the same effect, strongest in the middle, while they cross-fade. */
function throughEffect(name: string, id: string, fx: string, port: string, peak: number, values: Record<string, any> = {}): EffectGraph {
  return build(name, id, [F(), T(), P(),
    { key: 'curve', type: 'val.curve', x: 260, y: 360, values: { shape: 'smoothPeak' } },
    { key: 'amt', type: 'val.mapRange', x: 480, y: 380, values: { inMin: 0, inMax: 1, outMin: 0, outMax: peak, clamp: true } },
    { key: 'e1', type: fx, x: 320, y: 20, values }, { key: 'e2', type: fx, x: 320, y: 180, values },
    { key: 'w', type: 'tr.wipe', x: 640, y: 60, values: {} }, O(900, 80)],
    [['p', 'value', 'curve', 't'], ['curve', 'value', 'amt', 'value'], ['amt', 'value', 'e1', port], ['amt', 'value', 'e2', port],
      ['from', 'image', 'e1', 'image'], ['to', 'image', 'e2', 'image'], ['e1', 'image', 'w', 'from'], ['e2', 'image', 'w', 'to'], ['p', 'eased', 'w', 'progress'], ['w', 'image', 'out', 'image']]);
}

/** One page moves (push: both; cover: only the next page). */
function slide(name: string, id: string, push: boolean, dx: number, dy: number): EffectGraph {
  const nodes: Spec[] = [F(), T(), P(),
    { key: 'mx', type: 'val.mapRange', x: 260, y: 340, values: { inMin: 0, inMax: 1, outMin: dx, outMax: 0, clamp: true } },
    { key: 'my', type: 'val.mapRange', x: 260, y: 520, values: { inMin: 0, inMax: 1, outMin: dy, outMax: 0, clamp: true } },
    { key: 'tt', type: 'fx.transform', x: 520, y: 200, values: {} },
    { key: 'b', type: 'fx.blend', x: 760, y: 80, values: { mode: 'source-over', amount: 1, clip: false } }, O(1000, 80)];
  const links: Link[] = [['p', 'eased', 'mx', 'value'], ['p', 'eased', 'my', 'value'], ['mx', 'value', 'tt', 'x'], ['my', 'value', 'tt', 'y'], ['to', 'image', 'tt', 'image'], ['tt', 'image', 'b', 'b'], ['b', 'image', 'out', 'image']];
  if (push) {
    nodes.push({ key: 'fx', type: 'val.mapRange', x: 260, y: 700, values: { inMin: 0, inMax: 1, outMin: 0, outMax: -dx, clamp: true } },
      { key: 'fy', type: 'val.mapRange', x: 260, y: 880, values: { inMin: 0, inMax: 1, outMin: 0, outMax: -dy, clamp: true } },
      { key: 'ft', type: 'fx.transform', x: 520, y: 20, values: {} });
    links.push(['p', 'eased', 'fx', 'value'], ['p', 'eased', 'fy', 'value'], ['fx', 'value', 'ft', 'x'], ['fy', 'value', 'ft', 'y'], ['from', 'image', 'ft', 'image'], ['ft', 'image', 'b', 'a']);
  } else links.push(['from', 'image', 'b', 'a']);
  return build(name, id, nodes, links);
}

export const TRANSITION_PRESETS: { id: string; label: string; make(): EffectGraph }[] = [
  { id: 'crossfade', label: 'trp.crossfade', make: () => build('Cross-fade', 'crossfade', [F(), T(), P(), { key: 'w', type: 'tr.wipe', x: 400, y: 80 }, O(700, 80)],
    [['from', 'image', 'w', 'from'], ['to', 'image', 'w', 'to'], ['p', 'eased', 'w', 'progress'], ['w', 'image', 'out', 'image']]) },
  { id: 'noise', label: 'trp.noise', make: () => mapWipe('Noise dissolve', 'noise', { key: 'map', type: 'fx.fractalNoise', x: 280, y: 360, values: { scale: 90, octaves: 4, speed: 0 } }, { soft: 0.08 }) },
  { id: 'burn', label: 'trp.burn', make: () => mapWipe('Burn', 'burn', { key: 'map', type: 'fx.fractalNoise', x: 280, y: 360, values: { kind: 'basic', scale: 150, octaves: 6, speed: 0, contrast: 1.6 } }, { soft: 0.01, edge: '#ff8a2a', edgeWidth: 0.05 }) },
  { id: 'linear', label: 'trp.linear', make: () => mapWipe('Linear wipe', 'linear', { key: 'map', type: 'fx.coords', x: 280, y: 360, values: { mode: 'linearX' } }, { soft: 0.04 }) },
  { id: 'clock', label: 'trp.clock', make: () => mapWipe('Clock wipe', 'clock', { key: 'map', type: 'fx.coords', x: 280, y: 360, values: { mode: 'angle' } }, { soft: 0.005 }) },
  { id: 'iris', label: 'trp.iris', make: () => mapWipe('Iris', 'iris', { key: 'map', type: 'fx.coords', x: 280, y: 360, values: { mode: 'radial' } }, { soft: 0.01 }) },
  { id: 'diamond', label: 'trp.diamond', make: () => mapWipe('Diamond', 'diamond', { key: 'map', type: 'fx.coords', x: 280, y: 360, values: { mode: 'diamond' } }, { soft: 0.01 }) },
  { id: 'blinds', label: 'trp.blinds', make: () => mapWipe('Blinds', 'blinds', { key: 'map', type: 'fx.coords', x: 280, y: 360, values: { mode: 'linearY', tileY: 10 } }, { soft: 0.02 }) },
  { id: 'cells', label: 'trp.cells', make: () => mapWipe('Cells', 'cells', { key: 'map', type: 'fx.voronoi', x: 280, y: 360, values: { mode: 'cells', scale: 110 } }, { soft: 0.01 }) },
  { id: 'blocks', label: 'trp.blocks', make: () => mapWipe('Blocks', 'blocks', { key: 'map', type: 'fx.voronoi', x: 280, y: 360, values: { mode: 'cells', scale: 64, jitter: 0 } }, { soft: 0.002 }) },
  { id: 'ink', label: 'trp.ink', make: () => mapWipe('Ink', 'ink', { key: 'map', type: 'fx.imageMath', x: 400, y: 360, values: { op: 'add' } }, { soft: 0.03 },
    [{ key: 'r', type: 'fx.coords', x: 140, y: 520, values: { mode: 'radial' } }, { key: 'n', type: 'fx.fractalNoise', x: 140, y: 700, values: { kind: 'turbulent', scale: 70, octaves: 5, speed: 0, contrast: 0.6, brightness: -0.2 } }],
    [['r', 'image', 'map', 'a'], ['n', 'image', 'map', 'b']]) },
  { id: 'pixelate', label: 'trp.pixelate', make: () => throughEffect('Pixelate', 'pixelate', 'fx.pixelate', 'size', 64) },
  { id: 'zoomBlur', label: 'trp.zoomBlur', make: () => throughEffect('Zoom blur', 'zoomBlur', 'fx.radialBlur', 'amount', 70, { mode: 'zoom' }) },
  { id: 'swirl', label: 'trp.swirl', make: () => throughEffect('Swirl', 'swirl', 'fx.twirl', 'angle', 540, { radius: 0.9 }) },
  { id: 'glitch', label: 'trp.glitch', make: () => throughEffect('Glitch', 'glitch', 'fx.glitch', 'amount', 1, { block: 18, split: 8 }) },
  { id: 'haze', label: 'trp.haze', make: () => throughEffect('Heat haze', 'haze', 'fx.turbulentDisplace', 'amount', 80, { size: 70, speed: 0.6 }) },
  { id: 'pushLeft', label: 'trp.pushLeft', make: () => slide('Push left', 'pushLeft', true, 1, 0) },
  { id: 'pushUp', label: 'trp.pushUp', make: () => slide('Push up', 'pushUp', true, 0, 1) },
  { id: 'coverLeft', label: 'trp.coverLeft', make: () => slide('Cover from the right', 'coverLeft', false, 1, 0) },
  { id: 'flash', label: 'trp.flash', make: () => build('Flash', 'flash', [F(), T(), P(),
    { key: 'w', type: 'tr.wipe', x: 360, y: 60 }, { key: 'c', type: 'val.curve', x: 260, y: 360, values: { shape: 'smoothPeak' } },
    { key: 'add', type: 'fx.imageMath', x: 620, y: 60, values: { op: 'add', clamp: true } }, O(880, 60)],
    [['from', 'image', 'w', 'from'], ['to', 'image', 'w', 'to'], ['p', 'value', 'w', 'progress'], ['p', 'value', 'c', 't'], ['c', 'value', 'add', 'value'], ['w', 'image', 'add', 'a'], ['add', 'image', 'out', 'image']]) },
  { id: 'code', label: 'trp.code', make: () => build('GL Transitions code', 'code', [F(), T(), P(), { key: 'g', type: 'tr.glsl', x: 360, y: 60 }, O(760, 60)],
    [['from', 'image', 'g', 'from'], ['to', 'image', 'g', 'to'], ['p', 'value', 'g', 'progress'], ['g', 'image', 'out', 'image']]) },
];

/** The project's copy of a preset (added the first time it is used). Mutates the project. */
export function ensureTransitionPreset(project: Project, presetId: string): EffectGraph | null {
  const list = (project.transitionGraphs ||= []);
  const have = list.find((g) => g.presetId === presetId);
  if (have) return have;
  const p = TRANSITION_PRESETS.find((x) => x.id === presetId);
  if (!p) return null;
  const g = p.make();
  list.push(g);
  return g;
}

/**
 * A new transition graph of its own, copied from a ready-made one (2.1.1: each transition node in the
 * story graph gets one, so editing it changes only that node). Mutates the project.
 */
export function addTransitionGraph(project: Project, presetId = 'crossfade', name?: string): EffectGraph | null {
  const p = TRANSITION_PRESETS.find((x) => x.id === presetId);
  if (!p) return null;
  const g = p.make();
  delete (g as any).presetId; // not "the project's copy" of the preset: the picker keeps offering the preset
  if (name) g.name = name;
  (project.transitionGraphs ||= []).push(g);
  return g;
}
