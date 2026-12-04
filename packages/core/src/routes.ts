/**
 * Route tester (1.5): plays every branch of the story without showing it. It follows choices,
 * conditions, random branches and jumps from the Start node while keeping track of variables, and
 * reports scenes that can never be reached, choices that are never offered, branches never taken,
 * places where the story stops without an ending, loops with no way out, and how long the shortest
 * route to each ending is.
 *
 * Variables changed in ways the tester cannot follow exactly (scripts inside scenes, blocks inside
 * "if", modules) are treated as unknown: conditions that read them may go either way. That keeps
 * the report honest: "never" findings are only made when they are certain.
 */
import type { Engine } from './registry';
import type { Block, Expr, Id, Project, SceneData, StoryNode, VarValue, VarOp, RandomData, ConditionData, EventData, JumpData, EndingData } from './types';
import { evaluate, truthy, exprVars, applyVarOp, toNum, toList, builtinFunctions } from './expr';
import { nodePorts, choicePort, SCENE_DEFAULT_PORT, startNode, jumpOutsFor, reachableFrom } from './graph';
import { sceneLines, choiceLayers, choiceOf } from './elements';

export interface RouteStep {
  nodeId: Id;
  /** The choice picked in a scene, or the port taken (condition true/false, random branch). */
  choiceId?: Id;
  port?: string;
}

export type FindingCode =
  | 'neverReached'    // a scene or node that no route reaches
  | 'blocked'         // connected from Start, but conditions or choices always lead elsewhere
  | 'choiceNever'     // a choice whose condition is never true where its scene is reached
  | 'branchNever'     // a condition output that is never taken
  | 'deadEnd'         // the story stops here without an ending (output not connected)
  | 'loop'            // routes that enter here can never end
  | 'noEnding'        // no ending can be reached at all
  | 'capped';         // too many different states: the report covers part of the story

export interface RouteFinding {
  code: FindingCode;
  severity: 'error' | 'warning' | 'info';
  nodeId?: Id;
  choiceId?: Id;
  port?: string;
  /** A route that shows it (from Start). */
  example?: RouteStep[];
}

export interface EndingReport {
  nodeId: Id;
  name: string;
  label: string;
  reached: boolean;
  /** Shortest route (fewest scenes) and its size. */
  route?: RouteStep[];
  scenes?: number;
  lines?: number;
  words?: number;
}

export interface RouteReport {
  complete: boolean;
  states: number;
  /** Nodes some route reaches. */
  reached: Id[];
  scenes: { total: number; reached: number };
  choices: { total: number; offered: number };
  endings: EndingReport[];
  findings: RouteFinding[];
  /** Variables the tester could not follow exactly (treated as "either way"). */
  unknownVars: Id[];
  /** Longest route to any ending without repeating a scene (scenes, lines). */
  longest?: { scenes: number; lines: number; route: RouteStep[] };
}

export interface RouteOptions {
  /** Stop after this many different (node, variables) states. */
  maxStates?: number;
}

type Vars = Record<Id, VarValue>;
type Tri = true | false | 'maybe';

interface State { key: string; nodeId: Id; vars: Vars; parent: number; step: RouteStep | null; terminal?: 'ending' | 'deadEnd' }

const COUNTS = (s: string) => (s.match(/[㐀-鿿]/g) || []).length + (s.replace(/[㐀-鿿]/g, ' ').match(/[A-Za-z0-9'’-]+/g) || []).length;

/** Blocks anywhere in a list (including nested bodies). */
function eachBlock(blocks: Block[] | undefined, fn: (b: Block, top: boolean) => void, top = true): void {
  for (const b of blocks || []) {
    fn(b, top);
    eachBlock(b.body, fn, false);
    eachBlock(b.else, fn, false);
    for (const v of Object.values(b.args || {})) if (v && typeof v === 'object' && (v as any).k === 'block') eachBlock([(v as any).block], fn, false);
  }
}

const SIMPLE = new Set(['core.setVar', 'core.changeVar', 'core.toggleVar']);

/** Variables written by blocks the tester does not follow exactly. */
function unknownVariables(engine: Engine, p: Project): Set<Id> {
  const out = new Set<Id>();
  const varIds = new Set(p.variables.map((v) => v.id));
  const scan = (blocks: Block[] | undefined, simulated: boolean) => eachBlock(blocks, (b, top) => {
    if (simulated && top && SIMPLE.has(b.type)) return;
    const def = engine.blocks.get(b.type);
    if (/item|collect|inventory/i.test(b.type) && p.inventoryVarId) out.add(p.inventoryVarId);
    if (def && def.shape !== 'statement' && def.shape !== 'c' && (def.shape as string) !== 'cap') return;
    for (const a of def?.args || []) {
      if (a.type !== 'variable' && !/^(variable|list)$/.test(a.id)) continue;
      const v = b.args?.[a.id];
      if (typeof v === 'string' && varIds.has(v)) out.add(v);
    }
    if (!def) for (const v of Object.values(b.args || {})) if (typeof v === 'string' && varIds.has(v)) out.add(v);
  });
  for (const n of Object.values(p.nodes)) {
    const d: any = n.data;
    if (n.type === 'core.event') scan((d as EventData).actions, true);
    if (d && Array.isArray(d.scripts)) for (const s of d.scripts) scan([s.hat, ...(s.body || [])], false);
    if (d && Array.isArray(d.layers)) for (const l of d.layers) if (l.props?.collectible || l.props?.item) { if (p.inventoryVarId) out.add(p.inventoryVarId); }
    // Nodes from modules may change anything they like.
    if (!n.type.startsWith('core.') && n.type !== 'vne.global') for (const v of p.variables) out.add(v.id);
    for (const m of n.modules || []) if (m.enabled) for (const v of p.variables) out.add(v.id);
  }
  for (const b of p.behaviors || []) scan(b.body, false);
  // "set" blocks the tester follows, whose value it cannot work out (random, other blocks, unknown variables).
  for (let changed = true; changed;) {
    changed = false;
    for (const n of Object.values(p.nodes)) {
      if (n.type !== 'core.event') continue;
      for (const b of (n.data as EventData).actions || []) {
        if (b.type !== 'core.setVar') continue;
        const id = b.args?.variable as string;
        if (!id || out.has(id)) continue;
        const v: any = b.args.value;
        const isExpr = v && typeof v === 'object' && typeof v.k === 'string';
        const bad = isExpr && (v.k === 'block' || usesFn(v, 'random') || [...exprVars(v)].some((x) => out.has(x)));
        if (bad) { out.add(id); changed = true; }
      }
    }
  }
  return out;
}

function initialVars(p: Project): Vars {
  const v: Vars = {};
  for (const d of p.variables) v[d.id] = Array.isArray(d.initial) ? [...d.initial] : d.initial;
  return v;
}

function varsKey(v: Vars, unknown: Set<Id>): string {
  return Object.keys(v).filter((k) => !unknown.has(k)).sort().map((k) => `${k}=${JSON.stringify(v[k])}`).join('&');
}

/** Three-valued evaluation: "maybe" when the expression depends on something unknown. */
function tri(expr: Expr | null | undefined, vars: Vars, unknown: Set<Id>, p: Project): Tri {
  if (!expr) return true;
  const used = exprVars(expr);
  for (const id of used) if (unknown.has(id)) return 'maybe';
  if (usesFn(expr, 'random')) return 'maybe';
  const inv = p.inventoryVarId;
  const fns = { ...builtinFunctions, has: { ...builtinFunctions.has, fn: (x: VarValue) => {
    const list = inv ? toList(vars[inv]) : [];
    const k = String(x).toLowerCase();
    const item = p.items.find((i) => i.id === x || i.name.toLowerCase() === k);
    return list.some((y) => String(y).toLowerCase() === k || (item && String(y).toLowerCase() === item.name.toLowerCase()));
  } } };
  if (usesFn(expr, 'has') && inv && unknown.has(inv)) return 'maybe';
  try { return truthy(evaluate(expr, { get: (id) => vars[id] }, fns)); } catch { return 'maybe'; }
}

function usesFn(e: Expr, name: string): boolean {
  if (e.k === 'fn') return e.fn === name || e.args.some((a) => usesFn(a, name));
  if (e.k === 'op') return usesFn(e.a, name) || usesFn(e.b, name);
  if (e.k === 'not') return usesFn(e.a, name);
  return false;
}

function applyEffects(p: Project, vars: Vars, ops: VarOp[]): Vars {
  if (!ops.length) return vars;
  const out = { ...vars };
  for (const op of ops) {
    const def = p.variables.find((v) => v.id === op.varId);
    if (!def) continue;
    out[op.varId] = applyVarOp(def, out[op.varId], op);
  }
  return out;
}

function runEvent(p: Project, vars: Vars, actions: Block[], unknown: Set<Id>): Vars {
  let out = vars;
  for (const b of actions || []) {
    if (!SIMPLE.has(b.type)) continue;
    const id = b.args?.variable as string;
    if (!id || unknown.has(id)) continue;
    const def = p.variables.find((v) => v.id === id);
    if (!def) continue;
    out = out === vars ? { ...vars } : out;
    if (b.type === 'core.setVar') {
      const v = b.args.value as any;
      const val = v && typeof v === 'object' && typeof v.k === 'string' ? safeEval(v as Expr, out) : v;
      if (val === undefined) continue;
      out[id] = applyVarOp(def, out[id], { varId: id, op: 'set', value: val });
    } else if (b.type === 'core.changeVar') out[id] = applyVarOp(def, out[id], { varId: id, op: 'add', value: toNum(b.args.delta as VarValue) });
    else if (b.type === 'core.toggleVar') out[id] = applyVarOp(def, out[id], { varId: id, op: 'toggle', value: true });
  }
  return out;
}

function safeEval(e: Expr, vars: Vars): VarValue | undefined {
  try { return evaluate(e, { get: (id) => vars[id] }); } catch { return undefined; }
}

/** Explore the story. Pure: does not change the project. */
export function exploreRoutes(engine: Engine, p: Project, opts: RouteOptions = {}): RouteReport {
  const max = opts.maxStates ?? 20000;
  const unknown = unknownVariables(engine, p);
  const states: State[] = [];
  const index = new Map<string, number>();
  const edges: number[][] = []; // state → next states
  const findings: RouteFinding[] = [];
  const reached = new Set<Id>();
  const offered = new Set<Id>(); // choice ids offered somewhere
  const choiceSeen = new Set<Id>(); // choices of reached scenes
  const portsTaken = new Map<Id, Set<string>>(); // condition node → ports taken
  const edgeOf = (nodeId: Id, port: string) => p.edges.find((e) => e.from.node === nodeId && e.from.port === port);
  let complete = true;

  const add = (nodeId: Id, vars: Vars, parent: number, step: RouteStep | null): number => {
    const key = `${nodeId}|${varsKey(vars, unknown)}`;
    const hit = index.get(key);
    if (hit !== undefined) return hit;
    if (states.length >= max) { complete = false; return -1; }
    const i = states.length;
    states.push({ key, nodeId, vars, parent, step });
    edges.push([]);
    index.set(key, i);
    return i;
  };
  const start = startNode(p);
  if (!start) {
    return { complete: true, states: 0, reached: [], scenes: { total: 0, reached: 0 }, choices: { total: 0, offered: 0 }, endings: [], findings: [{ code: 'noEnding', severity: 'error' }], unknownVars: [...unknown] };
  }
  const queue: number[] = [add(start.id, initialVars(p), -1, null)];
  const follow = (from: number, nodeId: Id, port: string, vars: Vars, step: RouteStep) => {
    const e = edgeOf(nodeId, port);
    if (!e) { states[from].terminal = states[from].terminal || 'deadEnd'; deadEnds.push({ state: from, port, choiceId: step.choiceId }); return; }
    const j = add(e.to.node, vars, from, step);
    if (j < 0) return;
    if (!edges[from].includes(j)) edges[from].push(j);
    if (j === states.length - 1 && !visited.has(j)) queue.push(j);
  };
  const deadEnds: { state: number; port: string; choiceId?: Id }[] = [];
  const visited = new Set<number>();

  while (queue.length) {
    const i = queue.shift()!;
    if (visited.has(i)) continue;
    visited.add(i);
    const st = states[i];
    const node: StoryNode | undefined = p.nodes[st.nodeId];
    if (!node) continue;
    reached.add(node.id);
    const vars = st.vars;
    switch (node.type) {
      case 'core.start': case 'core.wait': case 'core.jumpOut': case 'core.transition':
        follow(i, node.id, 'out', vars, { nodeId: node.id });
        break;
      case 'core.event':
        follow(i, node.id, 'out', runEvent(p, vars, (node.data as EventData).actions, unknown), { nodeId: node.id });
        break;
      case 'core.jumpIn': {
        const outs = jumpOutsFor(p, (node.data as JumpData).number);
        if (!outs.length) { st.terminal = 'deadEnd'; deadEnds.push({ state: i, port: 'jump' }); break; }
        const j = add(outs[0].id, vars, i, { nodeId: node.id });
        if (j >= 0) { edges[i].push(j); if (!visited.has(j)) queue.push(j); }
        break;
      }
      case 'core.ending':
        st.terminal = 'ending';
        break;
      case 'core.condition': {
        const r = tri((node.data as ConditionData).expr, vars, unknown, p);
        const taken = portsTaken.get(node.id) || new Set<string>();
        portsTaken.set(node.id, taken);
        if (r !== false) { taken.add('true'); follow(i, node.id, 'true', vars, { nodeId: node.id, port: 'true' }); }
        if (r !== true) { taken.add('false'); follow(i, node.id, 'false', vars, { nodeId: node.id, port: 'false' }); }
        break;
      }
      case 'core.random':
        for (const b of (node.data as RandomData).branches) if (b.weight > 0) follow(i, node.id, b.id, vars, { nodeId: node.id, port: b.id });
        break;
      case 'core.scene': {
        const d = node.data as SceneData;
        const choices = choiceLayers(d).map(choiceOf);
        for (const c of choices) choiceSeen.add(c.id);
        if (!choices.length) { follow(i, node.id, SCENE_DEFAULT_PORT, vars, { nodeId: node.id }); break; }
        let any = false;
        for (const c of choices) {
          let ok: Tri = tri(c.condition, vars, unknown, p);
          if (c.hidden && ok === true) ok = 'maybe';
          if (c.requiresItem) {
            const inv = p.inventoryVarId;
            if (!inv || unknown.has(inv)) { if (ok === true) ok = 'maybe'; }
            else if (!toList(vars[inv]).some((x) => String(x).toLowerCase() === c.requiresItem!.toLowerCase())) ok = false;
          }
          if (ok === false) continue;
          any = true;
          offered.add(c.id);
          let next = applyEffects(p, vars, c.effects || []);
          if (c.consumeItem && c.requiresItem && p.inventoryVarId && !unknown.has(p.inventoryVarId)) {
            const list = toList(next[p.inventoryVarId]);
            const k = list.findIndex((x) => String(x).toLowerCase() === c.requiresItem!.toLowerCase());
            if (k >= 0) { list.splice(k, 1); next = { ...next, [p.inventoryVarId]: list }; }
          }
          follow(i, node.id, choicePort(c.id), next, { nodeId: node.id, choiceId: c.id });
        }
        // Every choice hidden or unavailable: the scene waits forever.
        if (!any) { st.terminal = 'deadEnd'; deadEnds.push({ state: i, port: 'noChoice' }); }
        break;
      }
      default: {
        // Other node types (modules, data nodes): follow every flow output.
        const def = engine.nodeTypes.get(node.type);
        if (!def || !def.run) break;
        const outs = nodePorts(engine, p, node).outputs.filter((o) => o.type === 'flow');
        if (!outs.length) { st.terminal = 'ending'; break; }
        for (const o of outs) follow(i, node.id, o.id, vars, { nodeId: node.id, port: o.id });
      }
    }
  }
  if (!complete) findings.push({ code: 'capped', severity: 'info' });

  const parentPath = (i: number): number[] => { const out: number[] = []; const g = new Set<number>(); let k = i; while (k >= 0 && !g.has(k)) { g.add(k); out.unshift(k); k = states[k].parent; } return out; };
  const stepsOf = (path: number[]): RouteStep[] => path.map((k, n) => {
    const nx = path[n + 1];
    return nx !== undefined && states[nx].step ? { ...states[nx].step!, nodeId: states[k].nodeId } : { nodeId: states[k].nodeId };
  });
  const routeTo = (i: number): RouteStep[] => stepsOf(parentPath(i));

  // Dead ends (one per node).
  const deadNodes = new Set<string>();
  for (const d of deadEnds) {
    const nodeId = states[d.state].nodeId;
    const k = `${nodeId}|${d.choiceId || d.port}`;
    if (deadNodes.has(k)) continue;
    deadNodes.add(k);
    findings.push({ code: 'deadEnd', severity: 'warning', nodeId, choiceId: d.choiceId, port: d.choiceId ? undefined : d.port, example: routeTo(d.state) });
  }

  // Loops: states that cannot reach any end.
  const canEnd = new Array(states.length).fill(false);
  const rev: number[][] = states.map(() => []);
  edges.forEach((outs, i) => outs.forEach((j) => rev[j].push(i)));
  const stack: number[] = [];
  states.forEach((s, i) => { if (s.terminal || !visited.has(i)) { canEnd[i] = true; stack.push(i); } });
  // Unexplored states (capped) count as "may end" so they do not show up as loops.
  while (stack.length) { const j = stack.pop()!; for (const i of rev[j]) if (!canEnd[i]) { canEnd[i] = true; stack.push(i); } }
  // States on a cycle (strongly connected components of the states that cannot end).
  const inCycle = new Array(states.length).fill(false);
  {
    let idx = 0;
    const num = new Array(states.length).fill(-1), low = new Array(states.length).fill(0), onStack = new Array(states.length).fill(false);
    const st: number[] = [];
    const strong = (v0: number) => {
      // Iterative Tarjan.
      const work: [number, number][] = [[v0, 0]];
      num[v0] = low[v0] = idx++; st.push(v0); onStack[v0] = true;
      while (work.length) {
        const top = work[work.length - 1];
        const [v, k] = top;
        const outs = edges[v].filter((w) => !canEnd[w]);
        if (k < outs.length) {
          top[1]++;
          const w = outs[k];
          if (num[w] < 0) { num[w] = low[w] = idx++; st.push(w); onStack[w] = true; work.push([w, 0]); }
          else if (onStack[w]) low[v] = Math.min(low[v], num[w]);
          continue;
        }
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === num[v]) {
          const comp: number[] = [];
          let w: number;
          do { w = st.pop()!; onStack[w] = false; comp.push(w); } while (w !== v);
          if (comp.length > 1 || edges[v].includes(v)) for (const c of comp) inCycle[c] = true;
        }
      }
    };
    states.forEach((_, i) => { if (!canEnd[i] && visited.has(i) && num[i] < 0) strong(i); });
  }
  const loopNodes = new Set<Id>();
  states.forEach((s, i) => {
    if (!inCycle[i]) return;
    // Report where the loop is entered: the first state on the route that is on the cycle.
    const chain = parentPath(i);
    const k = chain.find((c) => inCycle[c]) ?? i;
    const nodeId = states[k].nodeId;
    if (loopNodes.has(nodeId)) return;
    loopNodes.add(nodeId);
    findings.push({ code: 'loop', severity: 'error', nodeId, example: routeTo(k) });
  });

  // Nodes never reached.
  const statically = reachableFrom(p, start.id);
  for (const n of Object.values(p.nodes)) {
    if (reached.has(n.id) || !engine.nodeTypes.get(n.type)?.run || n.type === 'core.start' || n.type === 'core.jumpOut') continue;
    if (n.type !== 'core.scene' && n.type !== 'core.ending' && !statically.has(n.id)) continue; // a lone logic node: validation already says so
    const blocked = statically.has(n.id);
    if (blocked && !complete) continue; // not explored yet: no conclusion
    findings.push({ code: blocked ? 'blocked' : 'neverReached', severity: blocked ? 'warning' : 'info', nodeId: n.id });
  }
  // Choices never offered in a reached scene; condition branches never taken.
  if (complete) {
    for (const n of Object.values(p.nodes)) {
      if (n.type === 'core.scene' && reached.has(n.id)) {
        for (const c of choiceLayers(n.data as SceneData)) if (!offered.has(c.id)) findings.push({ code: 'choiceNever', severity: 'warning', nodeId: n.id, choiceId: c.id });
      }
      if (n.type === 'core.condition' && reached.has(n.id)) {
        const taken = portsTaken.get(n.id) || new Set();
        for (const port of ['true', 'false']) if (!taken.has(port) && edgeOf(n.id, port)) findings.push({ code: 'branchNever', severity: 'warning', nodeId: n.id, port });
      }
    }
  }

  // Endings: shortest route by scenes (breadth-first over the state graph with weights).
  const sceneCost = (nodeId: Id) => (p.nodes[nodeId]?.type === 'core.scene' ? 1 : 0);
  const dist = new Array(states.length).fill(Infinity);
  const prev = new Array(states.length).fill(-1);
  if (states.length) {
    dist[0] = sceneCost(states[0].nodeId);
    // 0-1 BFS.
    const dq: number[] = [0];
    while (dq.length) {
      const i = dq.shift()!;
      for (const j of edges[i]) {
        const w = sceneCost(states[j].nodeId);
        if (dist[i] + w < dist[j]) { dist[j] = dist[i] + w; prev[j] = i; if (w) dq.push(j); else dq.unshift(j); }
      }
    }
  }
  const pathTo = (i: number): number[] => { const out: number[] = []; let k = i; const g = new Set<number>(); while (k >= 0 && !g.has(k)) { g.add(k); out.unshift(k); k = prev[k]; } return out; };
  const measure = (path: number[]) => {
    let lines = 0, words = 0, scenes = 0;
    for (const k of path) {
      const n = p.nodes[states[k].nodeId];
      if (n?.type !== 'core.scene') continue;
      scenes++;
      for (const l of sceneLines(n.data as SceneData)) { lines++; words += COUNTS(l.text); }
    }
    return { scenes, lines, words };
  };
  const endings: EndingReport[] = [];
  for (const n of Object.values(p.nodes).filter((x) => x.type === 'core.ending')) {
    let best = -1;
    states.forEach((s, i) => { if (s.nodeId === n.id && dist[i] < Infinity && (best < 0 || dist[i] < dist[best])) best = i; });
    const label = (n.data as EndingData).label || n.name;
    if (best < 0) { endings.push({ nodeId: n.id, name: n.name, label, reached: false }); continue; }
    const path = pathTo(best);
    endings.push({ nodeId: n.id, name: n.name, label, reached: true, route: stepsOf(path), ...measure(path) });
  }
  if (!endings.some((e) => e.reached)) findings.push({ code: 'noEnding', severity: 'error' });

  // Longest route to an ending without repeating a scene (depth-first, bounded).
  let longest: RouteReport['longest'];
  if (states.length && states.length <= 4000) {
    let bestLen = -1, bestPath: number[] = [];
    const onPath = new Set<Id>();
    const path: number[] = [];
    let budget = 200000;
    const dfs = (i: number, len: number) => {
      if (--budget < 0) return;
      const s = states[i];
      const isScene = p.nodes[s.nodeId]?.type === 'core.scene';
      if (isScene && onPath.has(s.nodeId)) return;
      if (isScene) onPath.add(s.nodeId);
      path.push(i);
      const l = len + (isScene ? 1 : 0);
      if (s.terminal === 'ending' && l > bestLen) { bestLen = l; bestPath = [...path]; }
      for (const j of edges[i]) dfs(j, l);
      path.pop();
      if (isScene) onPath.delete(s.nodeId);
    };
    dfs(0, 0);
    if (bestLen >= 0) { const m = measure(bestPath); longest = { scenes: m.scenes, lines: m.lines, route: stepsOf(bestPath) }; }
  }

  const sceneNodes = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
  return {
    complete,
    states: states.length,
    reached: [...reached],
    scenes: { total: sceneNodes.length, reached: sceneNodes.filter((n) => reached.has(n.id)).length },
    choices: { total: sceneNodes.reduce((s, n) => s + choiceLayers(n.data as SceneData).length, 0), offered: offered.size },
    endings,
    findings,
    unknownVars: [...unknown],
    longest,
  };
}

