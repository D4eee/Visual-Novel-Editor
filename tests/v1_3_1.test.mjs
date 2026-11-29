import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();
const node = (id, type, values = {}, x = 0, y = 0) => ({ id, type, x, y, values });
const edge = (a, ap, b, bp) => ({ id: `${a}-${ap}-${b}-${bp}`, from: { node: a, port: ap }, to: { node: b, port: bp } });
const ctx = (self, extra = {}) => ({ engine, time: 0, vars: null, self, selfProps: self.props, width: 200, height: 100, layerProps: () => undefined, errors: [], ...extra });

test('geometry nodes: circle copies with per-copy fields (index drives scale)', () => {
  const self = { id: 'e', type: 'core.shape', props: { x: 0, y: 0 } };
  const g = {
    nodes: [node('c', 'geo.circle', { count: 4, radius: 100, align: false }), node('i', 'geo.index'), node('m', 'geo.math', { op: 'add', b: 1 }), node('t', 'geo.transform'), node('o', 'geo.output')],
    edges: [edge('c', 'geometry', 't', 'geometry'), edge('i', 'index', 'm', 'a'), edge('m', 'value', 't', 'scale'), edge('t', 'geometry', 'o', 'geometry')],
  };
  const c = ctx(self);
  const r = V.evaluateGeometry(g, c);
  assert.deepEqual(c.errors, []);
  assert.equal(r.instances.length, 4);
  assert.deepEqual(r.instances.map((x) => x.scaleX), [1, 2, 3, 4]);
  assert.ok(Math.abs(r.instances[0].x - 100) < 1e-6 && Math.abs(r.instances[1].y - 100) < 1e-6);
  const p = V.instanceProps({ x: 10, y: 20, rotation: 5, scaleX: 2, scaleY: 1, opacity: 0.5 }, r.instances[1]);
  assert.equal(p.scaleX, 4);
  assert.equal(p.opacity, 0.5);
});

test('geometry nodes: drivers (move, bone, drive) and deformers', () => {
  const self = { id: 'e', type: 'core.shape', props: { x: 0, y: 0 } };
  const g = {
    nodes: [node('w', 'geo.wave', { frequency: 0.25, amplitude: 10 }), node('mv', 'geo.move'), node('b', 'geo.bone', { bone: 'b1', rotation: 30 }), node('dw', 'geo.dWave', { amplitude: 5 }), node('o', 'geo.output')],
    edges: [edge('w', 'value', 'mv', 'rotation'), edge('dw', 'deform', 'o', 'deform')],
  };
  const r = V.evaluateGeometry(g, ctx(self, { time: 1 }));
  assert.equal(r.instances, null);
  assert.ok(r.drives.some((d) => d.layerId === 'e' && d.prop === 'rotation' && d.mode === 'add' && Math.abs(d.value - 10) < 1e-6));
  assert.ok(r.drives.some((d) => d.layerId === 'b1' && d.prop === 'rotation' && d.value === 30));
  assert.equal(r.deformers.length, 1);
  const p = V.deformPoint(50, 50, 200, 100, r.deformers, 0);
  assert.equal(p.x, 50);
  assert.notEqual(p.y, 50);
  assert.deepEqual(V.deformPoint(10, 10, 200, 100, [], 0), { x: 10, y: 10 });
});

test('bones: matrices follow the parent chain, skinning bends only after binding', () => {
  const el = { id: 'e', type: 'core.shape', parentId: null, props: {}, deform: null };
  const b1 = { id: 'b1', type: 'core.bone', parentId: 'e', props: { x: 100, y: 100, rotation: -90, length: 50 } };
  const b2 = { id: 'b2', type: 'core.bone', parentId: 'b1', props: { x: 50, y: 0, rotation: 0, length: 40 } };
  const layers = [el, b1, b2];
  assert.deepEqual(V.bonesOf(layers, 'e').map((b) => b.id), ['b1', 'b2']);
  const m = V.boneMatrices(layers, 'e', (l) => l.props);
  const tip = V.applyMatrix(m.get('b2'), 0, 0);
  assert.ok(Math.abs(tip.x - 100) < 1e-6 && Math.abs(tip.y - 50) < 1e-6, 'child bone starts at the parent tip');
  assert.equal(V.skinning(layers, el, (l) => l.props), null, 'not bound');
  el.deform = { bind: Object.fromEntries([...m].map(([k, v]) => [k, v])) };
  assert.equal(V.skinning(layers, el, (l) => l.props), null, 'bound at rest: nothing bends');
  const posed = (l) => (l.id === 'b2' ? { ...l.props, rotation: 90 } : l.props);
  const f = V.skinning(layers, el, posed);
  assert.ok(f);
  const near = f(100, 20); // next to b2 (the upper bone): turns with it
  assert.ok(near.x > 110, `point near the turned bone moves (${near.x})`);
  const far = f(100, 100); // at b1's joint: stays (mostly)
  assert.ok(Math.abs(far.x - 100) < 6 && Math.abs(far.y - 100) < 6);
});

test('geometry nodes in the edit view: drives merge (add / mul) and copies are listed', () => {
  const project = V.createProject('G');
  assert.ok(project);
  const layer = V.createLayer(engine, project, 'core.shape', 'S', { x: 100, y: 50, rotation: 10 });
  layer.geometry = { nodes: [node('mv', 'geo.move', { rotation: 5, scale: 2 }), node('d', 'geo.drive', { value: 0.25, prop: 'opacity' })], edges: [] };
  const scene = { layers: [layer], lines: [], animations: [], scripts: [] };
  const view = V.createEditView({ engine, project, scene, assets: { image: () => null, get: () => null }, pool: new V.CanvasPool(), shaders: new V.ShaderRunner(), time: 0, clipIds: [], vars: new V.VarStore(() => project, null) });
  const p = view.props(layer);
  assert.equal(p.rotation, 15);
  assert.equal(p.scaleX, 2);
  assert.equal(p.opacity, 0.25);
  assert.ok(view.geo.get(layer.id));
});

test('geometry presets build valid graphs', () => {
  for (const p of V.GEO_PRESETS) {
    const g = p.make();
    for (const n of g.nodes) assert.ok(engine.geoNodes.get(n.type), `${p.id}: ${n.type}`);
    const c = ctx({ id: 'e', type: 'core.shape', props: {} }, { time: 0.7 });
    V.evaluateGeometry(g, c);
    assert.deepEqual(c.errors, [], p.id);
  }
});

test('text box steps: click finishes typing, then advances; events, end action', () => {
  const def = engine.layerTypes.get('core.textbox');
  const layer = { id: 'tb', type: 'core.textbox', props: {} };
  const st = { steps: [{ id: 's1', text: 'Hello there' }, { id: 's2', text: 'Second', event: 'go' }], step: 0, stepEffect: 'typewriter', typeSpeed: 10, advance: 'click', endAction: 'hide' };
  const ev = [];
  const ctx = { layer, emit: (e) => ev.push(e), runtime: null };
  def.step(st, 0, ctx);
  assert.deepEqual(ev.shift(), { type: 'textbox.step', layerId: 'tb', step: 1 });
  def.step(st, 0.2, ctx);
  assert.equal(def.interactiveWhen(st), true);
  def.pointer(layer, st, 0, 0, { width: 1, height: 1 }, { emit: ctx.emit, runtime: null, state: st });
  assert.equal(st.step, 0, 'first click only finishes the typing');
  def.pointer(layer, st, 0, 0, { width: 1, height: 1 }, { emit: ctx.emit, runtime: null, state: st });
  assert.equal(st.step, 1);
  def.step(st, 0, ctx);
  assert.deepEqual(ev.splice(0), [{ type: 'textbox.step', layerId: 'tb', step: 2 }, { type: 'message', name: 'go' }]);
  def.step(st, 5, ctx);
  def.pointer(layer, st, 0, 0, { width: 1, height: 1 }, { emit: ctx.emit, runtime: null, state: st });
  assert.deepEqual(ev.splice(0), [{ type: 'textbox.done', layerId: 'tb' }]);
  assert.equal(st._hide, true);
  assert.equal(def.interactiveWhen(st), false);
  assert.equal(def.interactiveWhen({ steps: [] }), false, 'boxes without steps never take clicks');
});

test('community mods register and evaluate; community presets are valid', async () => {
  const { execFileSync } = await import('node:child_process');
  const e = V.createEngine();
  const reg = (registry, mod) => ({ register: (d) => registry.register({ ...d, id: `${mod}/${d.id}` }, mod) });
  const mp = await import('../community/mods/geometry/motion-paths/runtime.js');
  mp.activate({ geometry: reg(e.geoNodes, 'community.motion-paths') });
  const fl = await import('../community/mods/effects/film-look/runtime.js');
  fl.activate({ effects: reg(e.effectNodes, 'community.film-look') });
  assert.equal(e.effectNodes.list().filter((d) => d.owner === 'community.film-look').length, 4);
  const self = { id: 'e', type: 'core.shape', props: {} };
  const g = {
    nodes: [node('c', 'geo.circle', { count: 3 }), node('o', 'community.motion-paths/orbit', { radiusX: 100, radiusY: 100, speed: 0 }), node('t', 'geo.transform'), node('out', 'geo.output')],
    edges: [edge('c', 'geometry', 't', 'geometry'), edge('o', 'offset', 't', 'offset'), edge('t', 'geometry', 'out', 'geometry')],
  };
  const c = { engine: e, time: 0, vars: null, self, selfProps: {}, width: 10, height: 10, layerProps: () => undefined, errors: [] };
  const r = V.evaluateGeometry(g, c);
  assert.deepEqual(c.errors, []);
  // Each copy's orbit phase differs (spread), so the three offsets differ.
  assert.equal(Math.round(r.instances[0].x), 340, 'circle radius 240 + orbit radius 100');
  assert.equal(Math.round(r.instances[1].y), Math.round(Math.sin((2 * Math.PI) / 3) * 340));
  const out = execFileSync(process.execPath, ['scripts/build-community.mjs', '--check'], { encoding: 'utf8' });
  assert.match(out, /2 mods, 13 effect presets OK/);
});
