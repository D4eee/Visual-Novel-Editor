/**
 * Helpers shared by the node graphs of elements (effects, geometry nodes), transitions and
 * screen effects (2.1):
 *
 *  - node groups ("graph.group"): several nodes packed into one, with the connections that
 *    crossed the selection as the group's ports;
 *  - reroute points ("graph.reroute"): a dot that only tidies a connection;
 *  - frames ("graph.frame"): a titled box behind nodes (editor only);
 *  - the shared value nodes ("val.*") that replaced the separate time / math / wave … nodes
 *    of effect graphs ("fx.*") and geometry graphs ("geo.*").
 *
 * Evaluators call `flattenGraph` first: groups are expanded, reroutes removed and frames
 * dropped, so node types only ever see plain nodes.
 */
import type { EffectEdge, EffectNode, PortRef } from './types';

export const GROUP_NODE = 'graph.group';
export const REROUTE_NODE = 'graph.reroute';
export const FRAME_NODE = 'graph.frame';

/** A port of a group node: an input feeds one or more inner ports, an output comes from one inner port. */
export interface GroupPort {
  id: string;
  label: string;
  type: string;
  /** Inputs: the inner ports this input feeds. */
  targets?: PortRef[];
  /** Outputs: the inner port it comes from. */
  source?: PortRef;
}

export interface GroupData {
  name: string;
  nodes: EffectNode[];
  edges: EffectEdge[];
  inputs: GroupPort[];
  outputs: GroupPort[];
  /** Saved in "My nodes" under this name (editor). */
  savedAs?: string;
}

export interface FrameData { title: string; width: number; height: number; color?: string }

interface PlainGraph { nodes: EffectNode[]; edges: EffectEdge[] }

const flatCache = new WeakMap<object, PlainGraph>();

/** True when the graph has groups, reroutes or frames. */
export function hasGraphHelpers(g: PlainGraph): boolean {
  return g.nodes.some((n) => n.type === GROUP_NODE || n.type === REROUTE_NODE || n.type === FRAME_NODE);
}

/**
 * The graph with groups expanded (inner node ids become "<group>/<node>"), reroutes bypassed and
 * frames removed. Returns the graph itself when there is nothing to do. Results are cached per
 * graph object (graphs are replaced, not mutated, when edited).
 */
export function flattenGraph<G extends PlainGraph>(g: G): G {
  if (!g || !hasGraphHelpers(g)) return g;
  const hit = flatCache.get(g);
  if (hit) return { ...g, ...hit };
  let nodes = g.nodes.slice();
  let edges = g.edges.slice();
  // Expand groups until none are left (groups may contain groups).
  for (let guard = 0; guard < 32 && nodes.some((n) => n.type === GROUP_NODE); guard++) {
    const next: EffectNode[] = [];
    let nextEdges = edges.slice();
    for (const n of nodes) {
      if (n.type !== GROUP_NODE) { next.push(n); continue; }
      const d = n.values as unknown as GroupData;
      const pre = `${n.id}/`;
      for (const inner of d?.nodes || []) next.push({ ...inner, id: pre + inner.id });
      for (const e of d?.edges || []) nextEdges.push({ id: pre + e.id, from: { node: pre + e.from.node, port: e.from.port }, to: { node: pre + e.to.node, port: e.to.port } });
      const rewired: EffectEdge[] = [];
      for (const e of nextEdges) {
        if (e.to.node === n.id) {
          const port = (d?.inputs || []).find((p) => p.id === e.to.port);
          for (const [k, tg] of (port?.targets || []).entries()) rewired.push({ id: `${e.id}~${k}`, from: e.from, to: { node: pre + tg.node, port: tg.port } });
          continue;
        }
        if (e.from.node === n.id) {
          const port = (d?.outputs || []).find((p) => p.id === e.from.port);
          if (port?.source) rewired.push({ id: e.id, from: { node: pre + port.source.node, port: port.source.port }, to: e.to });
          continue;
        }
        rewired.push(e);
      }
      nextEdges = rewired;
    }
    nodes = next;
    edges = nextEdges;
  }
  // Bypass reroutes: an edge leaving a reroute starts where the reroute's input comes from.
  const reroutes = new Set(nodes.filter((n) => n.type === REROUTE_NODE).map((n) => n.id));
  if (reroutes.size) {
    const into = new Map<string, PortRef>();
    for (const e of edges) if (reroutes.has(e.to.node)) into.set(e.to.node, e.from);
    const resolve = (ref: PortRef): PortRef | null => {
      let cur: PortRef | undefined = ref;
      for (let k = 0; cur && reroutes.has(cur.node) && k < 64; k++) cur = into.get(cur.node);
      return cur && !reroutes.has(cur.node) ? cur : null;
    };
    edges = edges.filter((e) => !reroutes.has(e.to.node)).flatMap((e) => {
      if (!reroutes.has(e.from.node)) return [e];
      const src = resolve(e.from);
      return src ? [{ ...e, from: src }] : [];
    });
  }
  nodes = nodes.filter((n) => n.type !== REROUTE_NODE && n.type !== FRAME_NODE);
  const flat = { nodes, edges };
  flatCache.set(g, flat);
  return { ...g, ...flat };
}

/**
 * Pack nodes into a group. `portInfo` gives the type and label of a port of a node
 * ("in" = an input of the node, "out" = an output). Mutates the graph; returns the group id.
 */
export function groupNodes(g: PlainGraph, ids: string[], name: string, groupId: string,
  portInfo: (node: EffectNode, port: string, side: 'in' | 'out') => { type: string; label: string }): string | null {
  const inside = new Set(g.nodes.filter((n) => ids.includes(n.id) && n.type !== FRAME_NODE).map((n) => n.id));
  if (!inside.size) return null;
  const members = g.nodes.filter((n) => inside.has(n.id));
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const minX = Math.min(...members.map((n) => n.x)), minY = Math.min(...members.map((n) => n.y));
  const inputs: GroupPort[] = [], outputs: GroupPort[] = [];
  const innerEdges: EffectEdge[] = [], outerEdges: EffectEdge[] = [];
  for (const e of g.edges) {
    const a = inside.has(e.from.node), b = inside.has(e.to.node);
    if (a && b) innerEdges.push(e);
    else if (!a && b) {
      const key = `${e.from.node}:${e.from.port}`;
      let port = inputs.find((p) => (p as any).__key === key);
      if (!port) {
        const info = portInfo(byId.get(e.to.node)!, e.to.port, 'in');
        port = { id: `i${inputs.length + 1}`, label: info.label, type: info.type, targets: [] };
        Object.defineProperty(port, '__key', { value: key, enumerable: false });
        inputs.push(port);
        outerEdges.push({ id: e.id, from: e.from, to: { node: groupId, port: port.id } });
      }
      port.targets!.push({ ...e.to });
    } else if (a && !b) {
      let port = outputs.find((p) => p.source!.node === e.from.node && p.source!.port === e.from.port);
      if (!port) {
        const info = portInfo(byId.get(e.from.node)!, e.from.port, 'out');
        port = { id: `o${outputs.length + 1}`, label: info.label, type: info.type, source: { ...e.from } };
        outputs.push(port);
      }
      outerEdges.push({ id: e.id, from: { node: groupId, port: port.id }, to: e.to });
    } else outerEdges.push(e);
  }
  const data: GroupData = {
    name,
    nodes: members.map((n) => ({ ...n, x: n.x - minX, y: n.y - minY })),
    edges: innerEdges,
    inputs: inputs.map((p) => ({ id: p.id, label: p.label, type: p.type, targets: p.targets })),
    outputs,
  };
  g.nodes = g.nodes.filter((n) => !inside.has(n.id));
  g.nodes.push({ id: groupId, type: GROUP_NODE, x: Math.round(minX), y: Math.round(minY), values: data as any });
  g.edges = outerEdges;
  return groupId;
}

/** Put a group's nodes back into the graph (mutates). Inner ids are kept unless they clash. */
export function ungroupNode(g: PlainGraph, groupId: string, freshId: (prefix: string) => string): string[] {
  const grp = g.nodes.find((n) => n.id === groupId && n.type === GROUP_NODE);
  if (!grp) return [];
  const d = grp.values as unknown as GroupData;
  const taken = new Set(g.nodes.map((n) => n.id));
  const rename = new Map<string, string>();
  for (const n of d.nodes) rename.set(n.id, taken.has(n.id) ? freshId('fxn') : n.id);
  const R = (ref: PortRef) => ({ node: rename.get(ref.node) || ref.node, port: ref.port });
  const added = d.nodes.map((n) => ({ ...n, id: rename.get(n.id)!, x: n.x + grp.x, y: n.y + grp.y }));
  const edges: EffectEdge[] = [];
  for (const e of g.edges) {
    if (e.to.node === groupId) {
      const port = d.inputs.find((p) => p.id === e.to.port);
      for (const tg of port?.targets || []) edges.push({ id: freshId('fxe'), from: e.from, to: R(tg) });
    } else if (e.from.node === groupId) {
      const port = d.outputs.find((p) => p.id === e.from.port);
      if (port?.source) edges.push({ id: freshId('fxe'), from: R(port.source), to: e.to });
    } else edges.push(e);
  }
  for (const e of d.edges) edges.push({ id: freshId('fxe'), from: R(e.from), to: R(e.to) });
  g.nodes = [...g.nodes.filter((n) => n.id !== groupId), ...added];
  g.edges = edges;
  return added.map((n) => n.id);
}

/* ------------------------------------------------------------------ */
/* Shared value nodes (2.1)                                              */
/* ------------------------------------------------------------------ */

/**
 * Old value nodes → shared "val.*" nodes. `defaults` are the old node's defaults, written into
 * the node so a graph behaves as before even where the shared node's defaults differ.
 */
export const VALUE_NODE_MIGRATION: Record<string, { to: string; defaults: Record<string, any>; rename?: Record<string, string>; outRename?: Record<string, string>; copy?: Record<string, string> }> = {
  'fx.time': { to: 'val.time', defaults: { speed: 1 }, outRename: { value: 'seconds' } },
  'fx.number': { to: 'val.number', defaults: { value: 1 } },
  'fx.math': { to: 'val.math', defaults: { a: 0, b: 1, op: 'multiply', unit: 'rad' } },
  'fx.oscillator': { to: 'val.wave', defaults: { frequency: 0.5, amplitude: 1, offset: 0, phase: 0, wave: 'sine', time: -1 }, rename: { wave: 'shape' } },
  'fx.mapRange': { to: 'val.mapRange', defaults: { value: 0, inMin: 0, inMax: 1, outMin: 0, outMax: 1, clamp: true } },
  'fx.smoothNoise': { to: 'val.noise', defaults: { speed: 1, seed: 1, amplitude: 1, spread: 0 } },
  'fx.variable': { to: 'val.variable', defaults: { variable: '' } },
  'fx.layerProp': { to: 'val.layerProp', defaults: { layer: '', prop: 'x' } },
  'fx.color': { to: 'val.color', defaults: { color: '#ffffff' } },
  'fx.mixColor': { to: 'val.mixColor', defaults: { a: '#ffffff', b: '#ff4060', t: 0.5 } },
  'fx.drive': { to: 'val.drive', defaults: { value: 0, layer: '', prop: 'rotation', mode: 'set' } },
  'fx.driveColor': { to: 'val.driveColor', defaults: { color: '#ffffff', layer: '', prop: 'color' } },
  'geo.time': { to: 'val.time', defaults: { speed: 1 } },
  'geo.value': { to: 'val.number', defaults: { value: 1 } },
  'geo.math': { to: 'val.math', defaults: { op: 'multiply', a: 1, b: 1, unit: 'deg' } },
  'geo.mapRange': { to: 'val.mapRange', defaults: { value: 0.5, inMin: 0, inMax: 1, outMin: 0, outMax: 100, clamp: true } },
  'geo.mix': { to: 'val.mix', defaults: { a: 0, b: 1, t: 0.5, ease: 'linear' } },
  'geo.wave': { to: 'val.wave', defaults: { shape: 'sine', frequency: 0.5, amplitude: 20, phase: 0, offset: 0, time: -1 } },
  'geo.noise': { to: 'val.noise', defaults: { speed: 0.5, amplitude: 10, seed: 1, spread: 1 } },
  'geo.spring': { to: 'val.spring', defaults: { time: 0, frequency: 3, damping: 4, from: 0, to: 1 } },
  'geo.random': { to: 'val.random', defaults: { min: 0, max: 1, seed: 1 } },
  'geo.variable': { to: 'val.variable', defaults: { variable: '' } },
  'geo.layerProp': { to: 'val.layerProp', defaults: { layer: '', prop: 'x' } },
  'geo.drive': { to: 'val.drive', defaults: { value: 0, layer: '', prop: 'rotation', mode: 'set' } },
  // 2.1.1: Gradient map is a Color ramp with three stops (same result; the third stop is repeated at the end).
  'fx.gradientMap': { to: 'fx.colorRamp', defaults: { dark: '#1b1440', mid: '#c04a7a', light: '#ffe2a0', amount: 1, p0: 0, p1: 0.5, p2: 1, p3: 1, interp: 'linear', useAlpha: true },
    copy: { light: 'c3' }, rename: { dark: 'c0', mid: 'c1', light: 'c2' } },
};

/** Replace old value nodes with the shared ones (mutates; groups included). Returns how many changed. */
export function migrateValueNodes(g: PlainGraph | null | undefined): number {
  if (!g || !Array.isArray(g.nodes)) return 0;
  let changed = 0;
  for (const n of g.nodes) {
    if (n.type === GROUP_NODE && n.values) { changed += migrateValueNodes(n.values as any); continue; }
    const m = VALUE_NODE_MIGRATION[n.type];
    if (!m) continue;
    const values: Record<string, any> = { ...m.defaults, ...(n.values || {}) };
    for (const [a, b] of Object.entries(m.copy || {})) if (a in values) values[b] = values[a];
    for (const [a, b] of Object.entries(m.rename || {})) if (a in values) { values[b] = values[a]; delete values[a]; }
    n.values = values;
    if (m.outRename) for (const e of g.edges) if (e.from.node === n.id && m.outRename[e.from.port]) e.from = { ...e.from, port: m.outRename[e.from.port] };
    // Connections into renamed or copied inputs follow them.
    for (const [a, b] of Object.entries(m.copy || {})) for (const e of [...g.edges]) if (e.to.node === n.id && e.to.port === a) g.edges.push({ ...e, id: `${e.id}_${b}`, to: { node: n.id, port: b } });
    for (const e of g.edges) if (e.to.node === n.id && m.rename?.[e.to.port]) e.to = { ...e.to, port: m.rename[e.to.port] };
    n.type = m.to;
    changed++;
  }
  return changed;
}

/** Every node graph in a project (element effects and geometry, shared effects, transitions, screen effects). */
export function forEachNodeGraph(p: any, fn: (g: PlainGraph) => void): void {
  const layerLists: any[][] = [];
  for (const n of Object.values<any>(p.nodes || {})) {
    if (Array.isArray(n?.data?.layers)) layerLists.push(n.data.layers);
    const post = n?.data?.post;
    if (post?.kind === 'inline' && post.graph) fn(post.graph);
  }
  for (const c of p.compositions || []) if (Array.isArray(c.layers)) layerLists.push(c.layers);
  for (const list of layerLists) for (const l of list) {
    if (l?.effect?.kind === 'inline' && l.effect.graph) fn(l.effect.graph);
    if (l?.geometry) fn(l.geometry);
  }
  for (const g of p.effectGraphs || []) fn(g);
  for (const g of p.transitionGraphs || []) fn(g);
}

/**
 * Lay a graph out in columns, left to right along its connections (2.1.1): a node's column is the
 * longest path that reaches it; nodes in a column keep their order and are stacked by their real
 * size, so tall nodes (with previews) never overlap. Frames stay where they are.
 */
export function layoutGraph(g: PlainGraph, sizeOf: (n: EffectNode) => { w: number; h: number }, opts: { gapX?: number; gapY?: number } = {}): void {
  const gapX = opts.gapX ?? 70, gapY = opts.gapY ?? 28;
  const nodes = g.nodes.filter((n) => n.type !== FRAME_NODE);
  if (!nodes.length) return;
  const ids = new Set(nodes.map((n) => n.id));
  const into = new Map<string, string[]>();
  for (const e of g.edges) if (ids.has(e.from.node) && ids.has(e.to.node) && e.from.node !== e.to.node) {
    const l = into.get(e.to.node) || []; l.push(e.from.node); into.set(e.to.node, l);
  }
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0; // a loop: stop here
    seen.add(id);
    const d = Math.max(-1, ...(into.get(id) || []).map((s) => visit(s, seen))) + 1;
    seen.delete(id);
    depth.set(id, d);
    return d;
  };
  for (const n of nodes) visit(n.id, new Set());
  const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
  const cols: EffectNode[][] = [];
  for (const n of nodes) (cols[depth.get(n.id)!] ||= []).push(n);
  const sizes = new Map(nodes.map((n) => [n.id, sizeOf(n)]));
  const heights = cols.map((c) => (c || []).reduce((s, n) => s + sizes.get(n.id)!.h, 0) + gapY * Math.max(0, (c || []).length - 1));
  const tallest = Math.max(...heights);
  let x = minX;
  cols.forEach((c, i) => {
    if (!c?.length) return;
    c.sort((a, b) => a.y - b.y || a.x - b.x);
    let y = minY + (tallest - heights[i]) / 2;
    for (const n of c) { n.x = Math.round(x); n.y = Math.round(y); y += sizes.get(n.id)!.h + gapY; }
    x += Math.max(...c.map((n) => sizes.get(n.id)!.w)) + gapX;
  });
}
