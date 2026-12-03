import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();

/** A project with `n` pages (plain objects, so tests can change them). */
function project(name, n = 1) {
  const p = V.createProject(name);
  for (let i = 0; i < n; i++) { const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 300 * i, 0, `Page ${i + 1}`); p.nodes[s.id] = s; }
  return p;
}

test('format 12: old value nodes become the shared ones (values and port names kept)', () => {
  const p = project('Old');
  const scene = Object.values(p.nodes).find((n) => n.type === 'core.scene');
  const img = V.createLayer(engine, p, 'core.image', 'Pic');
  img.effect = { kind: 'inline', graph: { id: 'g1', name: 'E', params: [], nodes: [
    { id: 'in', type: 'fx.input', x: 0, y: 0, values: {} },
    { id: 't', type: 'fx.time', x: 0, y: 0, values: {} },
    { id: 'o', type: 'fx.oscillator', x: 0, y: 0, values: { wave: 'square' } },
    { id: 'm', type: 'fx.math', x: 0, y: 0, values: { op: 'sin' } },
    { id: 'out', type: 'fx.output', x: 0, y: 0, values: {} },
  ], edges: [{ id: 'e1', from: { node: 't', port: 'value' }, to: { node: 'm', port: 'a' } }, { id: 'e2', from: { node: 'in', port: 'image' }, to: { node: 'out', port: 'image' } }] } };
  img.geometry = { nodes: [{ id: 'w', type: 'geo.wave', x: 0, y: 0, values: { frequency: 2 } }, { id: 'v', type: 'geo.value', x: 0, y: 0, values: {} }], edges: [] };
  scene.data.layers.push(img);
  const old = JSON.parse(JSON.stringify(p));
  old.formatVersion = 11;
  const { project: loaded, migratedFrom } = V.loadProject(old);
  assert.equal(migratedFrom, 11);
  assert.equal(loaded.formatVersion, 12);
  const l = Object.values(loaded.nodes).flatMap((n) => n.data?.layers || []).find((x) => x.id === img.id);
  const g = l.effect.graph;
  assert.deepEqual(g.nodes.map((n) => n.type), ['fx.input', 'val.time', 'val.wave', 'val.math', 'fx.output']);
  assert.equal(g.edges.find((e) => e.id === 'e1').from.port, 'seconds', 'time output renamed');
  assert.equal(g.nodes.find((n) => n.id === 'o').values.shape, 'square', 'wave shape kept');
  assert.equal(g.nodes.find((n) => n.id === 'o').values.amplitude, 1, 'old default amplitude written');
  assert.equal(g.nodes.find((n) => n.id === 'm').values.unit, 'rad', 'effect math used radians');
  assert.deepEqual(l.geometry.nodes.map((n) => n.type), ['val.wave', 'val.number']);
  assert.equal(l.geometry.nodes[0].values.amplitude, 20, 'geometry wave keeps its 20 px default');
  // Shared nodes exist in both registries; the old ones stay (hidden) for old presets.
  for (const d of V.VALUE_NODES) { assert.ok(engine.effectNodes.get(d.id), d.id); assert.ok(engine.geoNodes.get(d.id), d.id); }
  assert.equal(engine.effectNodes.get('fx.time').hidden, true);
  assert.equal(engine.geoNodes.get('geo.wave').hidden, true);
});

test('shared value nodes: same math in effect and geometry graphs', () => {
  const math = engine.effectNodes.get('val.math');
  assert.equal(math.evaluate({}, { op: 'sin', a: 90, b: 2, unit: 'deg' }).value, 2);
  assert.ok(Math.abs(math.evaluate({}, { op: 'sin', a: Math.PI / 2, b: 1, unit: 'rad' }).value - 1) < 1e-9);
  assert.equal(math.evaluate({}, { op: 'modulo', a: -1, b: 3 }).value, 2);
  const curve = engine.geoNodes.get('val.curve');
  assert.equal(curve.evaluate({}, { t: 0.5, shape: 'peak' }).value, 1);
  assert.equal(curve.evaluate({}, { t: 1, shape: 'peak' }).value, 0);
  const wave = engine.effectNodes.get('val.wave');
  assert.equal(wave.evaluate({ time: 0.25, connected: () => false }, { shape: 'sine', frequency: 1, amplitude: 2, phase: 0, offset: 0, time: -1 }).value, 2);
  // Drive with a mode: effect graphs report it through ctx.drive, geometry through result.drives.
  const drives = [];
  engine.effectNodes.get('val.drive').evaluate({ selfId: 'me', drive: (id, prop, v, mode) => drives.push([id, prop, v, mode]) }, { value: 3, layer: '', prop: 'x', mode: 'add' });
  const res = { drives: [] };
  engine.geoNodes.get('val.drive').evaluate({ selfId: 'me', result: res }, { value: 2, layer: 'other', prop: 'y', mode: 'mul' });
  assert.deepEqual(drives, [['me', 'x', 3, 'add']]);
  assert.deepEqual(res.drives, [{ layerId: 'other', prop: 'y', value: 2, mode: 'mul' }]);
});

test('node groups and reroutes flatten into plain graphs; group / ungroup round trip', () => {
  const g = { nodes: [
    { id: 'a', type: 'fx.input', x: 0, y: 0, values: {} },
    { id: 'b', type: 'fx.blur', x: 200, y: 0, values: { radius: 3 } },
    { id: 'c', type: 'fx.glow', x: 400, y: 0, values: {} },
    { id: 'd', type: 'fx.output', x: 600, y: 0, values: {} },
  ], edges: [
    { id: 'e1', from: { node: 'a', port: 'image' }, to: { node: 'b', port: 'image' } },
    { id: 'e2', from: { node: 'b', port: 'image' }, to: { node: 'c', port: 'image' } },
    { id: 'e3', from: { node: 'c', port: 'image' }, to: { node: 'd', port: 'image' } },
  ] };
  const before = JSON.parse(JSON.stringify(g));
  V.groupNodes(g, ['b', 'c'], 'Soft', 'grp', () => ({ type: 'image', label: 'Image' }));
  assert.deepEqual(g.nodes.map((n) => n.type), ['fx.input', 'fx.output', 'graph.group']);
  const grp = g.nodes.find((n) => n.id === 'grp');
  assert.equal(grp.values.inputs.length, 1);
  assert.equal(grp.values.outputs.length, 1);
  assert.equal(grp.values.nodes.length, 2);
  // Flattened: the same chain as before, through prefixed inner nodes.
  const flat = V.flattenGraph(g);
  const chain = (gr) => { const order = []; let cur = 'a'; for (let k = 0; k < 6; k++) { const e = gr.edges.find((x) => x.from.node === cur); if (!e) break; order.push(gr.nodes.find((n) => n.id === e.to.node).type); cur = e.to.node; } return order; };
  assert.deepEqual(chain(flat), ['fx.blur', 'fx.glow', 'fx.output']);
  assert.ok(flat.nodes.some((n) => n.id === 'grp/b'));
  // A reroute between the group and the output is bypassed; frames are dropped.
  const out = g.edges.find((e) => e.to.node === 'd');
  g.nodes.push({ id: 'r', type: 'graph.reroute', x: 0, y: 0, values: {} }, { id: 'f', type: 'graph.frame', x: 0, y: 0, values: { title: 'x', width: 100, height: 100 } });
  g.edges = g.edges.filter((e) => e !== out);
  g.edges.push({ id: 'x1', from: out.from, to: { node: 'r', port: 'in' } }, { id: 'x2', from: { node: 'r', port: 'out' }, to: { node: 'd', port: 'image' } });
  const flat2 = V.flattenGraph({ ...g, nodes: [...g.nodes], edges: [...g.edges] });
  assert.ok(!flat2.nodes.some((n) => n.type.startsWith('graph.')));
  assert.deepEqual(chain(flat2), ['fx.blur', 'fx.glow', 'fx.output']);
  // Evaluating a grouped graph works like the plain one (drives from inside a group too).
  g.nodes = g.nodes.filter((n) => n.id !== 'r' && n.id !== 'f');
  g.edges = g.edges.filter((e) => e.id !== 'x1' && e.id !== 'x2');
  g.edges.push({ ...out });
  let n = 0;
  V.ungroupNode(g, 'grp', (p) => `${p}${++n}`);
  assert.deepEqual(g.nodes.map((x) => x.type).sort(), before.nodes.map((x) => x.type).sort());
  assert.deepEqual(chain(g), ['fx.blur', 'fx.glow', 'fx.output']);
});

test('transition presets: every node exists and every connection fits', () => {
  for (const p of V.TRANSITION_PRESETS) {
    const g = p.make();
    assert.equal(g.kind, 'transition');
    assert.ok(g.nodes.some((n) => n.type === 'fx.output'), `${p.id} has an output`);
    for (const n of g.nodes) assert.ok(engine.effectNodes.get(n.type), `${p.id}: ${n.type}`);
    for (const e of g.edges) {
      const a = g.nodes.find((n) => n.id === e.from.node), b = g.nodes.find((n) => n.id === e.to.node);
      assert.ok(a && b, `${p.id}: edge ends`);
      assert.ok(engine.effectNodes.get(a.type).outputs.some((x) => x.id === e.from.port), `${p.id}: ${a.type}.${e.from.port}`);
      assert.ok(engine.effectNodes.get(b.type).inputs.some((x) => x.id === e.to.port), `${p.id}: ${b.type}.${e.to.port}`);
    }
  }
  const proj = project('T');
  const g1 = V.ensureTransitionPreset(proj, 'iris');
  const g2 = V.ensureTransitionPreset(proj, 'iris');
  assert.equal(g1, g2);
  assert.equal(proj.transitionGraphs.length, 1);
  // Validation: a page using a deleted transition graph is a warning, a graph transition is no "missing type".
  const scene = Object.values(proj.nodes).find((n) => n.type === 'core.scene');
  scene.data.transition = { type: 'graph', graphId: g1.id, duration: 1 };
  assert.ok(!V.validateProject(engine, proj).some((i) => /transition/.test(i.code || '')));
  proj.transitionGraphs = [];
  assert.ok(V.validateProject(engine, proj).some((i) => i.code === 'transition.graph'));
});

test('GL Transitions code: uniforms with their defaults become values', () => {
  const { frag, uniforms } = V.glTransitionSource(`uniform float smoothness; // = 0.3\nuniform vec2 center; // = vec2(0.5, 0.25)\nuniform bool flip; // = true\nvec4 transition(vec2 uv){ return mix(getFromColor(uv), getToColor(uv), progress); }`);
  assert.deepEqual(uniforms, [{ name: 'smoothness', type: 'float', value: [0.3] }, { name: 'center', type: 'vec2', value: [0.5, 0.25] }, { name: 'flip', type: 'float', value: [1] }]);
  assert.match(frag, /getFromColor/);
  assert.match(frag, /gl_FragColor = transition\(uv\)/);
});

test('.cube colour tables: 3D and 1D', () => {
  const lines = ['TITLE "t"', 'LUT_3D_SIZE 2'];
  for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) lines.push(`${r} ${g} ${b}`);
  const l = V.parseCube(lines.join('\n'));
  assert.equal(l.size, 2); assert.equal(l.dim, 3); assert.equal(l.title, 't');
  assert.deepEqual([...l.data.slice(3, 6)], [1, 0, 0], 'red changes fastest');
  const one = V.parseCube('LUT_1D_SIZE 3\n0 0 0\n0.5 0.5 0.5\n1 1 1');
  assert.equal(one.dim, 1);
  assert.throws(() => V.parseCube('hello'), /cube/);
  assert.throws(() => V.parseCube('LUT_3D_SIZE 4\n0 0 0'), /incomplete/);
});

test('path shapes: keys with the same commands morph', () => {
  assert.equal(V.lerpPath('M 0 0 L 10 0', 'M 0 0 L 20 10', 0.5), 'M 0 0 L 15 5');
  assert.equal(V.lerpPath('M 0 0 L 10 0', 'M 0 0 C 1 1 2 2 3 3', 0.4), 'M 0 0 L 10 0');
  const shape = engine.layerTypes.get('core.shape');
  assert.ok(shape.props.find((p) => p.key === 'path').morph);
  assert.ok(shape.props.find((p) => p.key === 'shape').options.some((o) => o.value === 'path'));
});

test('Lottie import: layers, keys with easing, parenting, morphing paths, pictures', () => {
  const kf = (t, s, extra = {}) => ({ t, s, o: { x: [0.33], y: [0] }, i: { x: [0.67], y: [1] }, ...extra });
  const lottie = {
    v: '5.7.0', fr: 30, ip: 0, op: 60, w: 400, h: 300, nm: 'Demo',
    assets: [{ id: 'img_0', w: 10, h: 10, u: '', p: 'data:image/png;base64,iVBORw0KGgo=', e: 1 }],
    layers: [
      { ind: 1, ty: 4, nm: 'Ball', parent: 2, ip: 0, op: 60, st: 0, ks: { p: { a: 1, k: [kf(0, [100, 100]), kf(30, [300, 100]), { t: 60, s: [300, 100] }] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 1, k: [kf(0, [0]), { t: 15, s: [100], h: 1 }] }, a: { a: 0, k: [0, 0] } },
        shapes: [{ ty: 'gr', nm: 'G', it: [
          { ty: 'sh', ks: { a: 1, k: [kf(0, [{ v: [[0, 0], [10, 0], [10, 10]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]], c: true }]), { t: 30, s: [{ v: [[0, 0], [20, 0], [20, 20]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]], c: true }] }] } },
          { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } },
          { ty: 'tm', s: { a: 0, k: 0 } },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
        ] }] },
      { ind: 2, ty: 3, nm: 'Null', ip: 0, op: 60, st: 0, ks: { p: { a: 0, k: [50, 50] }, a: { a: 0, k: [10, 5] }, s: { a: 0, k: [200, 200] }, r: { a: 0, k: 45 }, o: { a: 0, k: 100 } } },
      { ind: 3, ty: 2, nm: 'Pic', refId: 'img_0', ip: 30, op: 60, st: 0, ks: { p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } } },
    ],
  };
  const p = project('L');
  let k = 0;
  const r = V.lottieToComposition(lottie, { createLayer: (type, name, props) => V.createLayer(engine, p, type, name, props), newId: (pre) => `${pre}_${++k}` });
  const c = r.composition;
  assert.equal(c.width, 400); assert.equal(c.height, 300);
  assert.equal(r.duration, 2);
  const byName = (nm) => c.layers.find((l) => l.name === nm);
  const ball = byName('Ball'), nul = byName('Null');
  // Layer order: Lottie lists the top layer first; elements are listed bottom first.
  const tops = c.layers.filter((l) => l.parentId === null).map((l) => l.name);
  assert.deepEqual(tops, ['Pic', 'Null', 'Ball']);
  // Parenting: linked, and the position is measured from the parent's anchor point.
  assert.equal(ball.link, nul.id);
  const xs = c.animation.tracks.find((t) => t.layerId === ball.id && t.prop === 'x');
  assert.deepEqual(xs.keyframes.map((x) => [x.t, x.v]), [[0, 90], [1, 290], [2, 290]]);
  assert.equal(xs.keyframes[0].ease, 'bezier');
  assert.deepEqual(xs.keyframes[0].bez, [0.33, 0, 0.67, 1]);
  const op = c.animation.tracks.find((t) => t.layerId === ball.id && t.prop === 'opacity');
  assert.equal(op.keyframes[1].ease, 'step', 'hold keys');
  assert.equal(nul.props.scaleX, 2); assert.equal(nul.props.rotation, 45);
  // The null's anchor point is an inner group.
  const anchor = c.layers.find((l) => l.parentId === nul.id);
  assert.equal(anchor.props.x, -10); assert.equal(anchor.props.y, -5);
  // Shapes: a free shape with a morphing path and the group's fill.
  const shape = c.layers.find((l) => l.type === 'core.shape');
  assert.equal(shape.props.shape, 'path');
  assert.equal(shape.props.fill, 'rgba(255,0,0,1)');
  const path = c.animation.tracks.find((t) => t.layerId === shape.id && t.prop === 'path');
  assert.equal(path.keyframes.length, 2);
  assert.ok(/^M /.test(path.keyframes[0].v) && /Z$/.test(path.keyframes[1].v));
  // In / out points become spans; the picture is listed for import; unsupported things are named.
  const pic = byName('Pic');
  assert.deepEqual(c.animation.spans[pic.id], { in: 1, out: null });
  assert.equal(r.pictures.length, 1); assert.ok(r.pictures[0].dataUri.startsWith('data:image/png'));
  assert.equal(r.pictureLayers.length, 1);
  assert.ok(r.warnings.includes('trim paths'));
  assert.throws(() => V.lottieToComposition({ hello: 1 }, { createLayer: () => ({}), newId: () => 'x' }), /Lottie/);
});

test('global scripts: the element of the event, tags, other pages', () => {
  const p = project('G', 2);
  const scenes = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
  const s1 = scenes[0];
  const door = V.createLayer(engine, p, 'core.shape', 'Door'); door.tags = ['door'];
  const door2 = V.createLayer(engine, p, 'core.shape', 'Door 2'); door2.tags = ['Door'];
  const lamp = V.createLayer(engine, p, 'core.shape', 'Lamp');
  s1.data.layers.push(door, door2, lamp);
  const fakeScene = { layers: s1.data.layers, layer: (id) => s1.data.layers.find((l) => l.id === id), node: s1, skippedNotes: new Set() };
  const errors = [];
  const host = { engine, project: p, vars: new V.VarStore(() => p, null), scene: fakeScene, runtime: {}, sleep: async () => {}, nextFrame: async () => {}, emit: () => {}, reportError: (s, e, x) => errors.push([e.message, x?.severity]) };
  const ctx = new V.ScriptContext(host, new V.CancelToken(), 'st', { type: 'layer.click', layerId: lamp.id });
  const hide = engine.blocks.get('core.hide');
  assert.equal(V.evaluateArgs(ctx, hide, { id: 'b', type: 'core.hide', args: { layer: '@event' } }).layer, lamp.id);
  assert.deepEqual(V.layersWithTag(ctx, 'DOOR').sort(), [door.id, door2.id].sort(), 'tags ignore case');
  // "Every element tagged door": the block runs once per element.
  const hidden = [];
  fakeScene.setVisible = (id, v) => { if (!v) hidden.push(id); };
  fakeScene.hide = (id) => hidden.push(id);
  const runs = [];
  const orig = hide.run;
  hide.run = async (_c, a) => { runs.push(a.layer); };
  return V.runBlocks(ctx, [{ id: 'b1', type: 'core.hide', args: { layer: '#tag:door' } }, { id: 'b2', type: 'core.hide', args: { layer: 'lyr_elsewhere' } }]).then(() => {
    hide.run = orig;
    assert.deepEqual(runs.sort(), [door.id, door2.id].sort());
    assert.equal(errors.length, 1, 'an element of another page is skipped with a note');
    assert.equal(errors[0][1], 'warning');
    // Validation: the global page may name any page's elements, "@event" and tags anywhere.
    const g = p.nodes[V.GLOBAL_NODE_ID];
    g.data.scripts.push({ id: 'gs', x: 0, y: 0, enabled: true, persist: true, hat: { id: 'h', type: 'core.whenLayerClicked', args: { layer: '#tag:door' } }, body: [{ id: 'x', type: 'core.hide', args: { layer: lamp.id } }, { id: 'y', type: 'core.hide', args: { layer: '@event' } }] });
    assert.ok(!V.validateProject(engine, p).some((i) => i.code === 'script.layer'));
    // Page blocks.
    const when = engine.blocks.get('core.whenPageStarts');
    assert.equal(when.matches({ type: 'scene.enter', nodeId: s1.id }, { page: '' }), true);
    assert.equal(when.matches({ type: 'scene.enter', nodeId: s1.id }, { page: 'other' }), false);
    assert.equal(engine.blocks.get('core.currentPage').report(ctx, {}), s1.name);
    assert.equal(engine.blocks.get('core.hasTag').report(ctx, { layer: door.id, tag: 'Door' }), true);
    assert.equal(V.pageOfLayer(p, lamp.id).page, s1.name);
  });
});

test('screen effects: the page first, then the global page; references to assets are found', () => {
  const p = project('S');
  const s1 = Object.values(p.nodes).find((n) => n.type === 'core.scene');
  const fx = (id) => ({ kind: 'inline', graph: { id, name: id, params: [], nodes: [{ id: 'l', type: 'fx.lut', x: 0, y: 0, values: { asset: 'ast_lut' } }], edges: [] } });
  s1.data.post = fx('a');
  p.nodes[V.GLOBAL_NODE_ID].data.post = fx('b');
  assert.deepEqual(V.screenEffectsOf(p, s1.id).map((x) => x.key), [`post:${s1.id}`, `post:${V.GLOBAL_NODE_ID}`]);
  assert.deepEqual(V.screenEffectsOf(p, V.GLOBAL_NODE_ID).map((x) => x.key), [`post:${V.GLOBAL_NODE_ID}`]);
  p.assets.push({ id: 'ast_lut', name: 'look.cube', kind: 'other', path: 'assets/other/look.cube', tags: [], meta: {} }, { id: 'ast_mask', name: 'm.png', kind: 'image', path: 'assets/images/m.png', tags: [], meta: {} });
  p.transitionGraphs = [{ id: 'tg', name: 'T', kind: 'transition', params: [], nodes: [{ id: 'i', type: 'fx.image', x: 0, y: 0, values: { asset: 'ast_mask' } }], edges: [] }];
  const used = V.usedAssetIds(p);
  assert.ok(used.has('ast_lut') && used.has('ast_mask'));
  p.edges.push({ id: 'ed', from: { node: s1.id, port: 'next' }, to: { node: s1.id, port: 'in' }, transition: { type: 'zoom', duration: 1 } });
  assert.ok(V.usedTypeIds(p).transitions.has('zoom'));
});
