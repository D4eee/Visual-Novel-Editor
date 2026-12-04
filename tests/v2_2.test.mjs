import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

function project(name, n = 1) {
  const p = V.createProject(name);
  for (let i = 0; i < n; i++) { const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 300 * i, 0, `Page ${i + 1}`); p.nodes[s.id] = s; }
  return p;
}

/** A minimal view over a page's layers (no canvas needed for the math). */
function viewOf(p, layers, extra = {}) {
  return {
    engine, project: p, layers, mode: 'play', time: 0, vars: null, assets: { image: () => null, text: () => null },
    props: (l) => l.props, visible: (l) => l.visible !== false, instance: () => undefined, pool: null, shaders: null, errors: new Map(), ...extra,
  };
}

test('camera element: registered, its defaults frame the page exactly', () => {
  const def = engine.layerTypes.get('core.camera');
  assert.ok(def && def.visual === false);
  const p = project('C');
  const cam = V.createLayer(engine, p, 'core.camera', 'Camera');
  const { width, height } = p.settings.resolution;
  assert.equal(cam.props.x, width / 2);
  assert.equal(cam.props.z, -Math.round(width * 50 / 36));
  const state = V.makeCamera(cam.id, cam, V.cameraParams({ ...cam.props, z: -width * 50 / 36 }, width, height), width, height);
  for (const [x, y] of [[0, 0], [width, height], [123, 456]]) {
    const s = V.projectPoint(state, [x, y, 0]);
    assert.ok(near(s.x, x, 1e-6) && near(s.y, y, 1e-6), 'a page point lands where it was authored');
  }
  // Farther things are smaller and move less when the camera pans (parallax).
  const far = V.projectPoint(state, [width / 2 + 100, height / 2, 1000]);
  assert.ok(far.x - width / 2 < 100);
  // A screen ray hits the page where the point projects.
  const pl = { P: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], flat: true };
  const back = V.planePointAt(state, pl, 300, 200);
  assert.ok(near(back.x, 300, 1e-6) && near(back.y, 200, 1e-6));
  // UI types stay on the screen.
  assert.equal(engine.layerTypes.get('core.textbox').screenFixed, true);
  assert.ok(!engine.layerTypes.get('core.image').screenFixed);
  // Every visual element has 3D properties.
  assert.ok(engine.layerProps('core.image').some((x) => x.key === 'rotationY' && x.group === 'three'));
});

test('photography: exposure, ISO grain, white balance, depth of field', () => {
  const base = V.cameraParams({}, 1280, 720);
  assert.equal(V.exposureGain(base), 1, 'auto exposure keeps the picture');
  assert.ok(near(V.exposureGain({ ...base, exposureComp: 1 }), 2));
  const manual = { ...base, exposureMode: 'manual' };
  assert.ok(near(V.exposureGain(manual), 1, 1e-9), 'f/5.6, 1/125 s, ISO 100 is the reference');
  assert.ok(near(V.exposureGain({ ...manual, aperture: 2.8 }), 4, 1e-6), 'two stops wider = 4× the light');
  assert.ok(near(V.exposureGain({ ...manual, iso: 400 }), 4, 1e-6));
  assert.ok(near(V.exposureGain({ ...manual, shutter: 250 }), 0.5, 1e-6));
  assert.equal(V.isoGrain(base), 0);
  assert.ok(V.isoGrain({ ...base, iso: 3200 }) > 0.1);
  const wb = V.whiteBalanceGain(6500, 0);
  assert.ok(wb.every((g) => near(g, 1, 0.02)), 'daylight is neutral');
  const warm = V.whiteBalanceGain(3200, 0);
  assert.ok(warm[2] > warm[0], 'a tungsten setting under daylight looks blue');
  const cam = V.makeCamera('c', { id: 'c' }, base, 1280, 720);
  const d0 = -base.z;
  assert.ok(V.circleOfConfusion(cam, d0) < 1e-6, 'the focus plane is sharp');
  const farBlur = V.circleOfConfusion(cam, d0 + 3000);
  assert.ok(farBlur > 0.5);
  const wide = V.makeCamera('c', { id: 'c' }, { ...base, aperture: 1.4 }, 1280, 720);
  assert.ok(V.circleOfConfusion(wide, d0 + 3000) > farBlur * 3, 'a wider aperture blurs more');
  assert.equal(V.circleOfConfusion(V.makeCamera('c', { id: 'c' }, { ...base, dof: false }, 1280, 720), d0 + 3000), 0);
});

test('cameras on a page: topmost visible wins, switches blend, 3D layers sort and are hit through the camera', () => {
  const p = project('S');
  const scene = Object.values(p.nodes).find((n) => n.type === 'core.scene');
  const back = V.createLayer(engine, p, 'core.shape', 'Back');
  back.threeD = true; back.props.z = 2000; back.props.width = 4000; back.props.height = 4000;
  const card = V.createLayer(engine, p, 'core.shape', 'Card');
  card.props.width = 200; card.props.height = 200; card.props.x = 640; card.props.y = 360;
  const box = V.createLayer(engine, p, 'core.textbox', 'Box');
  const a = V.createLayer(engine, p, 'core.camera', 'A');
  const b = V.createLayer(engine, p, 'core.camera', 'B');
  b.props.focalLength = 100;
  scene.data.layers.push(back, card, box, a, b);
  const view = viewOf(p, scene.data.layers);
  assert.equal(V.resolveCamera(view).id, b.id, 'the topmost camera');
  b.visible = false;
  assert.equal(V.resolveCamera(view).id, a.id);
  b.visible = true;
  // A block switched to A and blends from B over 2 s.
  view.cameraSwitch = { id: a.id, from: V.cameraParams(b.props, 1280, 720), start: 0, duration: 2 };
  view.time = 1;
  const mid = V.resolveCamera(view);
  assert.equal(mid.id, a.id);
  assert.ok(mid.params.focalLength > 50 && mid.params.focalLength < 100, 'halfway between the two lenses');
  view.cameraSwitch = null;
  // Back to front: the far 3D layer first; the text box stays on the screen.
  assert.deepEqual(V.worldOrder(view).map((l) => l.name), ['Back', 'Card']);
  assert.deepEqual(V.screenOrder(view).map((l) => l.name), ['Box']);
  // Hit testing through the camera (B: 100 mm doubles the picture around the center).
  view.camera = V.resolveCamera(view);
  const notBox = (l) => l !== box;
  assert.equal(V.hitTest(view, 640 + 150, 360, notBox), card, 'zoomed in, the card covers more of the screen');
  view.camera = null;
  assert.notEqual(V.hitTest(view, 640 + 150, 360, notBox), card, 'without the camera it does not');
  // Turned 3D layers: the ray meets the turned plane.
  card.threeD = true; card.props.rotationY = 60;
  view.camera = V.resolveCamera(view);
  assert.ok(V.layerContainsThroughCamera(view, view.camera, card, 640, 360));
  // Focus on an element: its world depth.
  assert.equal(V.elementZ(view, back), 2000);
  // A camera frame on the page shrinks with a longer lens.
  const frame = V.cameraFrameOnPage(view.camera);
  assert.ok(frame[1].x - frame[0].x < 1280 * 0.6);
});

test('camera blocks: switch, focus and look at', async () => {
  const p = project('B');
  const scene = Object.values(p.nodes).find((n) => n.type === 'core.scene');
  const far = V.createLayer(engine, p, 'core.shape', 'Far');
  far.threeD = true; far.props.z = 1500; far.props.x = 300; far.props.y = 200;
  const a = V.createLayer(engine, p, 'core.camera', 'A');
  const b = V.createLayer(engine, p, 'core.camera', 'B');
  scene.data.layers.push(far, a, b);
  const view = viewOf(p, scene.data.layers, { time: 3 });
  const tweens = [];
  const fakeScene = { view, tween: async (id, prop, to, sec) => { tweens.push([id, prop, Math.round(to), sec]); } };
  const ctx = { scene: fakeScene, wait: async () => {}, token: null };
  await engine.blocks.get('core.switchCamera').run(ctx, { camera: a.id, seconds: 1.5, wait: false });
  assert.equal(view.cameraSwitch.id, a.id);
  assert.equal(view.cameraSwitch.start, 3);
  assert.ok(view.cameraSwitch.from, 'a smooth switch starts from the old camera');
  assert.equal(V.resolveCamera(view).id, a.id, 'the switched camera wins over the topmost one');
  await engine.blocks.get('core.cameraFocus').run(ctx, { camera: a.id, target: far.id, seconds: 0.5 });
  assert.deepEqual(tweens.pop(), [a.id, 'focusZ', 1500, 0.5]);
  await engine.blocks.get('core.cameraLookAt').run(ctx, { camera: a.id, target: far.id, seconds: 1 });
  assert.deepEqual(tweens.slice(-2).map((t) => t[1] + '=' + t[2]), ['x=300', 'y=200']);
  await engine.blocks.get('core.switchCamera').run(ctx, { camera: b.id, seconds: 0, wait: false });
  assert.equal(view.cameraSwitch.from, null, 'a cut has nothing to blend from');
});
