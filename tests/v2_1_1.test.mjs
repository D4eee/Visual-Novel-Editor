import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();

function project(name, n = 1) {
  const p = V.createProject(name);
  for (let i = 0; i < n; i++) { const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 300 * i, 0, `Page ${i + 1}`); p.nodes[s.id] = s; }
  return p;
}

test('format 13: Gradient map becomes Color ramp with the same stops, amount and connections', () => {
  const p = project('Old');
  const scene = Object.values(p.nodes).find((n) => n.type === 'core.scene');
  const img = V.createLayer(engine, p, 'core.image', 'Pic');
  img.effect = { kind: 'inline', graph: { id: 'g1', name: 'E', params: [], nodes: [
    { id: 'in', type: 'fx.input', x: 0, y: 0, values: {} },
    { id: 'c', type: 'val.color', x: 0, y: 0, values: { color: '#ff0000' } },
    { id: 'gm', type: 'fx.gradientMap', x: 0, y: 0, values: { dark: '#000011', amount: 0.4 } },
    { id: 'out', type: 'fx.output', x: 0, y: 0, values: {} },
  ], edges: [
    { id: 'e1', from: { node: 'in', port: 'image' }, to: { node: 'gm', port: 'image' } },
    { id: 'e2', from: { node: 'c', port: 'color' }, to: { node: 'gm', port: 'light' } },
    { id: 'e3', from: { node: 'gm', port: 'image' }, to: { node: 'out', port: 'image' } },
  ] } };
  scene.data.layers.push(img);
  const old = JSON.parse(JSON.stringify(p));
  old.formatVersion = 12;
  const { project: loaded, migratedFrom } = V.loadProject(old);
  assert.equal(migratedFrom, 12);
  assert.equal(loaded.formatVersion, V.PROJECT_FORMAT_VERSION);
  const g = Object.values(loaded.nodes).flatMap((n) => n.data?.layers || []).find((x) => x.id === img.id).effect.graph;
  const gm = g.nodes.find((n) => n.id === 'gm');
  assert.equal(gm.type, 'fx.colorRamp');
  assert.equal(gm.values.c0, '#000011', 'set value kept');
  assert.equal(gm.values.c1, '#c04a7a', 'old default written in');
  assert.equal(gm.values.c2, gm.values.c3, 'the last stop repeats');
  assert.deepEqual([gm.values.p0, gm.values.p1, gm.values.p2, gm.values.p3], [0, 0.5, 1, 1]);
  assert.equal(gm.values.amount, 0.4);
  assert.ok(!('dark' in gm.values) && !('light' in gm.values));
  // The connection into "light" now feeds both last stops.
  assert.deepEqual(g.edges.filter((e) => e.from.node === 'c').map((e) => e.to.port).sort(), ['c2', 'c3']);
  // The node it became knows the new inputs; the old nodes are hidden from menus but still registered.
  const ramp = engine.effectNodes.get('fx.colorRamp');
  assert.ok(ramp.inputs.some((x) => x.id === 'amount'));
  for (const id of ['fx.gradientMap', 'fx.noise', 'fx.gradient']) assert.equal(engine.effectNodes.get(id).hidden, true, id);
  assert.ok(engine.effectNodes.get('fx.fractalNoise').inputs.some((x) => x.id === 'colorB'));
  assert.ok(engine.effectNodes.get('fx.coords').inputs.some((x) => x.id === 'colorA'));
});

test('transition graphs do not offer nodes that need an element', () => {
  assert.deepEqual(engine.effectNodes.get('val.drive').kinds, ['effect']);
  assert.deepEqual(engine.effectNodes.get('val.driveColor').kinds, ['effect']);
  assert.ok(!engine.effectNodes.get('val.layerProp').kinds.includes('transition'));
  // Geometry nodes are unaffected.
  assert.ok(engine.geoNodes.get('val.drive'));
});

test('layoutGraph: columns follow the connections and nodes never overlap', () => {
  const g = { nodes: [
    { id: 'a', type: 'x', x: 0, y: 0, values: {} },
    { id: 'b', type: 'x', x: 0, y: 10, values: {} },
    { id: 'c', type: 'x', x: 0, y: 20, values: {} },
    { id: 'd', type: 'x', x: 0, y: 30, values: {} },
    { id: 'f', type: V.FRAME_NODE, x: 5, y: 5, values: {} },
  ], edges: [
    { id: '1', from: { node: 'a', port: 'o' }, to: { node: 'c', port: 'i' } },
    { id: '2', from: { node: 'b', port: 'o' }, to: { node: 'c', port: 'i' } },
    { id: '3', from: { node: 'c', port: 'o' }, to: { node: 'd', port: 'i' } },
    { id: '4', from: { node: 'd', port: 'o' }, to: { node: 'c', port: 'j' } }, // a loop must not hang
  ] };
  const size = { a: { w: 200, h: 300 }, b: { w: 200, h: 120 }, c: { w: 210, h: 400 }, d: { w: 210, h: 80 } };
  V.layoutGraph(g, (n) => size[n.id]);
  const at = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
  assert.ok(at.a.x === at.b.x && at.a.x < at.c.x, 'sources in the first column');
  assert.ok(at.b.y >= at.a.y + 300, 'stacked by real height');
  assert.ok(at.c.x !== at.d.x);
  assert.deepEqual([at.f.x, at.f.y], [5, 5], 'frames stay');
});

test('a global script that acts on another page is listed (info), not an error', () => {
  const p = project('G', 2);
  const s2 = Object.values(p.nodes).filter((n) => n.type === 'core.scene')[1];
  const lamp = V.createLayer(engine, p, 'core.shape', 'Lamp');
  s2.data.layers.push(lamp);
  V.ensureGlobalNode(p);
  const g = p.nodes[V.GLOBAL_NODE_ID];
  g.data.scripts.push({ id: 'gs', x: 0, y: 0, enabled: true, hat: { id: 'h', type: 'core.whenClicked', args: {} }, body: [{ id: 'x', type: 'core.hide', args: { layer: lamp.id } }, { id: 'y', type: 'core.show', args: { layer: lamp.id } }] });
  const issues = V.validateProject(engine, p);
  assert.ok(!issues.some((i) => i.code === 'script.layer'));
  const info = issues.filter((i) => i.code === 'script.otherPage');
  assert.equal(info.length, 1, 'once per element');
  assert.equal(info[0].severity, 'info');
  assert.deepEqual(info[0].params, { layer: 'Lamp', page: s2.name });
});

test('transition nodes: own graph, inserted on a connection, followed by routes, checked', () => {
  const p = project('T', 2);
  const [a, b] = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
  const t1 = V.createNode(engine, p, 'core.transition', p.chapters[0].id, 0, 0, 'T1');
  p.nodes[t1.id] = t1;
  const g1 = t1.data.transition;
  assert.equal(g1.type, 'graph');
  const graph = p.transitionGraphs.find((g) => g.id === g1.graphId);
  assert.ok(graph && !graph.presetId, 'a graph of its own, not the shared ready-made copy');
  // Two nodes never share a graph.
  const t2 = V.createNode(engine, p, 'core.transition', p.chapters[0].id, 0, 0, 'T2');
  assert.notEqual(t2.data.transition.graphId, g1.graphId);
  // Insert on a connection: A → node → B; the connection's transition moves into the node.
  const start = V.createNode(engine, p, 'core.start', p.chapters[0].id, -300, 0, 'Start');
  p.nodes[start.id] = start;
  V.connect(engine, p, { node: start.id, port: 'out' }, { node: a.id, port: 'in' });
  const edgeId = V.connect(engine, p, { node: a.id, port: 'next' }, { node: b.id, port: 'in' });
  p.edges.find((e) => e.id === edgeId).transition = { type: 'wipe', duration: 1, params: {} };
  const before = p.transitionGraphs.length;
  const n = V.insertTransitionNode(engine, p, edgeId, 'Wipe');
  assert.deepEqual(n.data.transition, { type: 'wipe', duration: 1, params: {} });
  assert.equal(p.transitionGraphs.length, before, 'the unused new graph is dropped');
  assert.ok(!p.edges.some((e) => e.id === edgeId));
  assert.ok(p.edges.some((e) => e.from.node === a.id && e.to.node === n.id));
  assert.ok(p.edges.some((e) => e.from.node === n.id && e.to.node === b.id));
  // Routes go through it.
  const r = V.exploreRoutes(engine, p);
  assert.ok(r.reached.includes(n.id) && r.reached.includes(b.id), 'the route passes the transition node to the next page');
  // A transition node whose graph was deleted is a warning.
  p.nodes[t1.id].data.transition = { type: 'graph', graphId: 'gone', duration: 1 };
  assert.ok(V.validateProject(engine, p).some((i) => i.code === 'transition.graph' && i.target?.nodeId === t1.id));
});
