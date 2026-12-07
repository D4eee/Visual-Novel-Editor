import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, 'fixtures/compat');

/* ------------------------------------------------------------------ */
/* Backward compatibility                                               */
/* ------------------------------------------------------------------ */

test('migrations form one unbroken chain from format 1 to the current format', () => {
  const froms = V.migrations.map((m) => m.from);
  const want = Array.from({ length: V.PROJECT_FORMAT_VERSION - 1 }, (_, i) => i + 1);
  assert.deepEqual(froms, want, 'one step per format, in order');
  for (const m of V.migrations) assert.equal(typeof m.run, 'function');
});

/** The example game as each earlier version saved it (one fixture per project format). */
const corpus = readdirSync(fixtures).filter((f) => f.endsWith('.json.gz')).sort().map((f) => ({ file: f, raw: JSON.parse(gunzipSync(readFileSync(path.join(fixtures, f))).toString()) }));

test('compat corpus covers every earlier project format', () => {
  const versions = new Set(corpus.map((c) => c.raw.formatVersion));
  for (let v = 1; v <= V.PROJECT_FORMAT_VERSION; v++) assert.ok(versions.has(v), `a project saved in format ${v}`);
});

for (const { file, raw } of corpus) {
  test(`opens and plays: ${file} (${raw.__source?.subject || ''})`, () => {
    const from = raw.formatVersion;
    const { project: p, migratedFrom } = V.loadProject(JSON.parse(JSON.stringify(raw)));
    assert.equal(migratedFrom, from === V.PROJECT_FORMAT_VERSION ? null : from);
    assert.equal(p.formatVersion, V.PROJECT_FORMAT_VERSION);
    // Every scene is in the current shape: elements, no loose dialogue / choices, no junk layers.
    const scenes = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
    assert.ok(scenes.length > 3);
    for (const n of scenes) {
      assert.ok(Array.isArray(n.data.layers) && Array.isArray(n.data.animations) && Array.isArray(n.data.scripts), n.name);
      assert.equal(n.data.dialogue, undefined, `${n.name}: dialogue became an element`);
      assert.equal(n.data.choices, undefined, `${n.name}: choices became elements`);
      for (const l of n.data.layers) {
        assert.equal(typeof l.type, 'string', `${n.name}: every layer has a type`);
        assert.ok(!('from' in l && 'describe' in l), `${n.name}: no migration step pasted in as a layer`);
      }
    }
    assert.ok(scenes.some((n) => V.sceneLines(n.data).length), 'dialogue is still there');
    // Old effect graphs are converted (formats 12 and 13).
    V.forEachNodeGraph(p, (g) => { for (const node of g.nodes) assert.notEqual(node.type, 'fx.gradientMap', `${file}: gradient maps become color ramps`); });
    // The global page and the newer top-level data exist.
    assert.ok(p.nodes[V.GLOBAL_NODE_ID], 'global page');
    assert.ok(p.team && p.manuscript && Array.isArray(p.items));
    // No structural errors (missing example modules and asset files aside).
    const errors = V.validateProject(engine, p).filter((i) => i.severity === 'error' && !/module|asset|missing|notInstalled/i.test(i.code));
    assert.deepEqual(errors.map((e) => e.code), []);
    // The story still plays: the route tester reaches scenes and an ending, with no dead ends.
    const r = V.exploreRoutes(engine, p);
    assert.ok(r.reached?.length || r.scenesReached || r.states, 'routes explored');
    const deadEnds = (r.findings || []).filter((f) => f.kind === 'deadEnd' || f.kind === 'stuck');
    assert.deepEqual(deadEnds, []);
    // Saving and loading again keeps everything (round trip in the current format).
    const again = V.loadProject(V.serializeProject(p)).project;
    assert.equal(Object.keys(again.nodes).length, Object.keys(p.nodes).length);
    assert.equal(again.edges.length, p.edges.length);
  });
}

test('format 1 scene without layers: no bogus layer, and the later steps still run', () => {
  const p = V.createProject('Old');
  const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 0, 0, 'A');
  p.nodes[s.id] = s;
  const raw = JSON.parse(V.serializeProject(p));
  raw.formatVersion = 1;
  const a = raw.nodes[s.id];
  delete a.data.layers;
  a.data.dialogue = [{ id: 'l1', speakerId: null, text: 'Hi' }];
  delete raw.items;
  // A format-12-era effect graph that format 13 converts.
  raw.effectGraphs = [{ id: 'g1', name: 'E', params: [], nodes: [{ id: 'gm', type: 'fx.gradientMap', x: 0, y: 0, values: {} }], edges: [] }];
  const { project, notes } = V.loadProject(raw);
  const layers = project.nodes[s.id].data.layers;
  assert.deepEqual(layers.map((l) => l.type), [V.DIALOGUE_LAYER]);
  assert.ok(notes.length >= V.PROJECT_FORMAT_VERSION - 2, 'every step from format 1 ran');
  assert.equal(project.effectGraphs[0].nodes[0].type, 'fx.colorRamp');
  assert.deepEqual(project.items, []);
});

test('a file without a format version is read as the first format', () => {
  const p = V.createProject('Ancient');
  const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 0, 0, 'A');
  p.nodes[s.id] = s;
  const raw = JSON.parse(V.serializeProject(p));
  delete raw.formatVersion;
  raw.nodes[s.id].data.dialogue = [{ id: 'l1', speakerId: null, text: 'Old words' }];
  const { project } = V.loadProject(raw);
  assert.deepEqual(V.sceneLines(project.nodes[s.id].data).map((l) => l.text), ['Old words']);
});

test('projects from newer versions are refused with a clear message, unknown fields are kept', () => {
  const p = V.createProject('Future');
  const raw = JSON.parse(V.serializeProject(p));
  raw.somethingNew = { keep: true };
  assert.equal(V.loadProject(raw).project.somethingNew.keep, true);
  raw.formatVersion = V.PROJECT_FORMAT_VERSION + 1;
  assert.throws(() => V.loadProject(raw), /newer/);
});

/* ------------------------------------------------------------------ */
/* Dialogue element transforms                                          */
/* ------------------------------------------------------------------ */

test('dialogue element: transform properties, animatable, older dialogue layers read defaults', () => {
  const keys = engine.layerProps(V.DIALOGUE_LAYER).filter((d) => !d.hidden).map((d) => d.key);
  for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'opacity']) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes('z'), 'no 3D for the box drawn over the page');
  for (const d of V.DIALOGUE_TRANSFORM_PROPS) assert.equal(d.animatable, true, d.key);
  assert.equal(V.DIALOGUE_TRANSFORM_PROPS.find((d) => d.key === 'x').label, 'prop.offsetX');
  // A dialogue layer saved before 2.3.2 only has its lines: everything else reads the defaults.
  const p = V.createProject('T');
  const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 0, 0, 'A');
  p.nodes[s.id] = s;
  const l = { id: 'dl', type: V.DIALOGUE_LAYER, name: 'Dialogue', parentId: null, visible: true, locked: false, props: { lines: [{ id: 'l1', speakerId: null, text: 'Hi' }] } };
  s.data.layers.push(l);
  assert.equal(V.dialogueTransformIsIdentity(l.props), true);
  assert.equal(V.dialogueTransformIsIdentity({ ...l.props, y: -40 }), false);
  assert.equal(V.dialogueTransformIsIdentity({ ...l.props, opacity: 0.5 }), false);
});

test('dialogue element: keyframes animate its offsets in a running scene', () => {
  const p = V.createProject('T');
  const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 0, 0, 'A');
  p.nodes[s.id] = s;
  const dl = V.createLayer(engine, p, V.DIALOGUE_LAYER, 'Dialogue');
  dl.props.lines = [{ id: 'l1', speakerId: null, text: 'Hi' }];
  s.data.layers.push(dl);
  const clip = V.createAnimation('A', 2);
  clip.autoplay = true;
  clip.tracks.push({ id: 't1', layerId: dl.id, prop: 'y', keyframes: [{ id: 'k1', t: 0, v: 0, ease: 'linear' }, { id: 'k2', t: 2, v: -100, ease: 'linear' }] });
  s.data.animations.push(clip);
  const view = V.createEditView({ engine, project: p, scene: s.data, assets: { image: () => null, get: () => null }, pool: new V.CanvasPool(), shaders: new V.ShaderRunner(), time: 1, clipIds: [clip.id], vars: new V.VarStore(() => p, null) });
  const props = view.props(dl);
  const y = props.y;
  assert.equal(props.scaleX, 1, 'unanimated: default');
  assert.ok(Math.abs(y - -50) < 1e-6, 'half way: -50');
});

/* ------------------------------------------------------------------ */
/* AI: limits, room and adaptability                                    */
/* ------------------------------------------------------------------ */

test('AI: longer replies by default, a higher ceiling, the old default is raised', async () => {
  assert.equal(V.DEFAULT_AI_CONFIG.maxTokens, 16000);
  assert.equal(V.MAX_REPLY_TOKENS, 128000);
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vne-ai-'));
  const f = path.join(dir, 'ai.json');
  fs.writeFileSync(f, JSON.stringify({ provider: 'anthropic', maxTokens: 4096 }));
  assert.equal((await new V.AiService(f).getPublic()).maxTokens, 16000, 'the pre-2.3.2 default counts as unchanged');
  fs.writeFileSync(f, JSON.stringify({ provider: 'anthropic', maxTokens: 9000 }));
  assert.equal((await new V.AiService(f).getPublic()).maxTokens, 9000, 'a chosen value is kept');
  fs.writeFileSync(f, JSON.stringify({ provider: 'anthropic', maxTokens: 999999 }));
  assert.equal((await new V.AiService(f).getPublic()).maxTokens, 128000);
});

test('AI: output ceilings and context errors are read from service errors', () => {
  assert.equal(V.outputCeiling('max_tokens: 64000 > 32000, which is the maximum allowed number of output tokens for claude-x-20250101', 64000), 32000);
  assert.equal(V.outputCeiling('Invalid max_tokens value, the valid range of max_tokens is [1, 8192]', 16000), 8192);
  assert.equal(V.outputCeiling("max_tokens is too large: 16000. This model supports at most 4096 completion tokens", 16000), 4096);
  assert.equal(V.outputCeiling("This model's maximum context length is 128000 tokens. However, you requested 130000 tokens", 16000), null);
  assert.equal(V.outputCeiling('Invalid API key', 16000), null);
  assert.equal(V.isContextError("This model's maximum context length is 8192 tokens"), true);
  assert.equal(V.isContextError('prompt is too long: 210000 tokens > 200000 maximum'), true);
  assert.equal(V.isContextError('rate limited'), false);
});

test('AI: an OpenAI-compatible reply cut at the length limit is reported as such', async () => {
  const realFetch = globalThis.fetch;
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vne-ai-'));
  const svc = new V.AiService(path.join(dir, 'ai.json'));
  await svc.update({ provider: 'openai', openai: { baseUrl: 'http://127.0.0.1:9/v1', model: 'm' } });
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if (sent.length === 1) return new Response(JSON.stringify({ error: { message: 'max_tokens must be less than or equal to 8192' } }), { status: 400 });
    if (sent.length === 2) return new Response(JSON.stringify({ error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } }), { status: 400 });
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'import_script', arguments: '{"text": "## Sce' } }] } }] }), { status: 200 });
  };
  try {
    const r = await svc.chat({ messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(r.stopReason, 'max_tokens', 'a cut-off tool call is not reported as a call to run');
    assert.equal(sent[0].max_tokens, 16000);
    assert.equal(sent[1].max_tokens, 8192, 'retried with the ceiling from the error');
    assert.equal(sent[2].max_completion_tokens, 8192, 'switched to max_completion_tokens');
    assert.equal(sent[2].max_tokens, undefined);
    // Later requests to the same model start from what was learnt.
    await svc.chat({ messages: [{ role: 'user', content: 'again' }] });
    assert.equal(sent[3].max_completion_tokens, 8192);
  } finally { globalThis.fetch = realFetch; }
});

test('AI: long conversations are shortened to fit, newest messages untouched', () => {
  const big = 'x'.repeat(50_000);
  const msgs = [{ role: 'user', content: 'Build a game' }];
  for (let i = 0; i < 12; i++) {
    msgs.push({ role: 'assistant', content: [{ type: 'tool_use', id: `t${i}`, name: 'import_script', input: { text: big } }] });
    msgs.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: big }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: big } }] });
  }
  const last = msgs[msgs.length - 1];
  const out = V.aictx.compactMessages(msgs, 200_000);
  assert.ok(V.aictx.sizeOf(out) <= 200_000, 'within the budget');
  assert.equal(out[out.length - 1], last, 'the newest message is the same object');
  assert.equal(out.length, msgs.length, 'shortening was enough: no exchange dropped');
  assert.ok(out[2].content[0].content.endsWith(V.aictx.TRIM_NOTE));
  assert.equal(out[2].content[1].type, 'text', 'old pictures removed');
  // Every tool call still has its result right after it.
  for (let i = 0; i < out.length; i++) if (Array.isArray(out[i].content) && out[i].content.some((b) => b.type === 'tool_use')) assert.ok(out[i + 1].content.some((b) => b.type === 'tool_result'));
  // A tiny budget drops whole old exchanges, cutting at a user turn.
  const many = [];
  for (let i = 0; i < 30; i++) { many.push({ role: 'user', content: `ask ${i} ${'y'.repeat(3000)}` }); many.push({ role: 'assistant', content: [{ type: 'text', text: 'z'.repeat(3000) }] }); }
  const cut = V.aictx.compactMessages(many, 20_000);
  assert.ok(V.aictx.sizeOf(cut) <= 20_000);
  assert.equal(cut[0].role, 'user');
  assert.match(cut[0].content, /removed to save room/);
  assert.equal(cut[cut.length - 1], many[many.length - 1]);
  // Under the budget nothing changes.
  assert.equal(V.aictx.compactMessages(many.slice(0, 2), 1e9).length, 2);
});

test('AI: run_batch references and stage-relative units', () => {
  const results = [{ node_id: 'n1' }, { element_id: 'e7', bones: ['b1', 'b2'] }, 'ok'];
  const input = { node_id: { $ref: '0.node_id' }, element_id: '$1.element_id', bone: '$1.bones[1]', text: 'It costs $5', keys: [{ value: { $ref: '1.element_id' } }] };
  assert.deepEqual(V.aictx.resolveRefs(input, results), { node_id: 'n1', element_id: 'e7', bone: 'b2', text: 'It costs $5', keys: [{ value: 'e7' }] });
  assert.throws(() => V.aictx.resolveRefs({ a: { $ref: '5.id' } }, results), /has not run/);
  assert.throws(() => V.aictx.resolveRefs({ a: { $ref: '0.nope' } }, results), /empty/);
  assert.throws(() => V.aictx.resolveRefs({ a: '$0.node_id' }, [undefined]), /failed/);
  assert.equal(V.aictx.stageUnit('x', '50%', 1920, 1080), 960);
  assert.equal(V.aictx.stageUnit('y', '25%', 1920, 1080), 270);
  assert.equal(V.aictx.stageUnit('height', '10vw', 1920, 1080), 192);
  assert.equal(V.aictx.stageUnit('opacity', '50%', 1920, 1080), '50%', 'not a stage length: left alone');
  assert.equal(V.aictx.stageUnit('x', 120, 1920, 1080), 120);
  assert.equal(V.aictx.stageUnit('x', 'left', 1920, 1080), 'left');
});
