import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const layer = (id, type, props) => ({ id, type, name: id, parentId: null, visible: true, locked: false, props });
function scene(p, id, name, lines = [], choices = [], extra = {}) {
  const layers = [];
  if (lines.length) layers.push(layer(`${id}_dlg`, 'core.dialogue', { lines: lines.map((l, i) => ({ id: `${id}_l${i + 1}`, speakerId: l[0], text: l[1] })) }));
  choices.forEach((c, i) => layers.push(layer(`${id}_c${i + 1}`, 'core.choice', { text: c.text, y: i * 80, condition: c.condition ?? null, effects: c.effects || [] })));
  p.nodes[id] = { id, type: 'core.scene', chapterId: p.chapters[0].id, name, x: 0, y: 0, modules: [], data: { number: String(Object.keys(p.nodes).length), background: '#000', layers, animations: [], scripts: [], localVariables: [], transition: null, hideTextbox: false, holdSeconds: 0, ...extra } };
  return p.nodes[id];
}
const node = (p, id, type, data, name = id) => (p.nodes[id] = { id, type, chapterId: p.chapters[0].id, name, x: 0, y: 0, modules: [], data });
const edge = (p, from, port, to, toPort = 'in') => p.edges.push({ id: `e_${from}_${port}_${to}`, from: { node: from, port }, to: { node: to, port: toPort } });

test('manuscript: paragraphs are read like the script format', () => {
  assert.equal(V.parseBlock('# One').kind, 'chapter');
  assert.equal(V.parseBlock('## Morning').kind, 'scene');
  assert.deepEqual(V.parseBlock('Alice (smile): Hi there.'), { kind: 'line', text: 'Hi there.', speaker: 'Alice', portrait: 'smile' });
  assert.equal(V.parseBlock('林夏：你好。').speaker, '林夏');
  assert.equal(V.parseBlock('The rain stopped.').kind, 'narration');
  assert.equal(V.parseBlock('（她转过身。）').kind, 'aside');
  assert.deepEqual(V.parseBlock('* Go left -> Left path'), { kind: 'choice', text: 'Go left', target: 'Left path' });
  assert.equal(V.parseBlock('-> END').kind, 'jump');
  assert.equal(V.parseBlock('// todo').kind, 'note');
  let n = 0;
  const blocks = V.textToBlocks('# C\n\n## A\nAlice: Hi\n\n\n## B\nBob: Yo', () => `b${n++}`);
  assert.deepEqual(blocks.map((b) => b.text), ['# C', '', '## A', 'Alice: Hi', '', '## B', 'Bob: Yo']);
  const secs = V.sections(blocks);
  assert.equal(secs.length, 2);
  assert.deepEqual(secs[0], { head: 2, body: [3], chapter: 0 });
  // Asides are left out of the game; every other block keeps its line number for linking.
  const { text, blockAt } = V.blocksToScript([{ id: 'x', text: '## A' }, { id: 'y', text: '(quietly)' }, { id: 'z', text: 'Alice: Hi' }]);
  assert.equal(text, '## A\n\nAlice: Hi');
  assert.equal(blockAt.get(3), 'z');
  assert.equal(V.countWords('Hello there 你好'), 4);
});

test('manuscript: links, differences, matching and stats', () => {
  const p = V.createProject('Ms');
  p.characters.push({ id: 'chr_a', name: 'Alice', color: '#f00', portraits: [] });
  scene(p, 's1', 'Morning', [['chr_a', 'Five more minutes…'], [null, 'The alarm rang.']], [{ text: 'Get up' }]);
  p.manuscript.blocks = [
    { id: 'h', text: '## Morning', link: { nodeId: 's1' } },
    { id: 'a', text: 'Alice: Five more minutes…', link: { nodeId: 's1', item: 's1_l1' } },
    { id: 'b', text: 'The alarm rang!', link: { nodeId: 's1', item: 's1_l2' } },
    { id: 'c', text: '* Get up -> Breakfast', link: { nodeId: 's1', item: 's1_c1' } },
    { id: 'd', text: 'Alice: New line.' },
  ];
  const st = (id) => V.linkState(p, p.manuscript.blocks.find((b) => b.id === id)).state;
  assert.equal(st('h'), 'ok');
  assert.equal(st('a'), 'ok');
  assert.equal(st('b'), 'changed', 'the game says "rang."');
  assert.equal(st('c'), 'ok', 'a choice compares its text, not its target');
  assert.equal(st('d'), 'none');
  p.manuscript.blocks[2].link.accepted = 'The alarm rang.';
  assert.equal(st('b'), 'ok', 'keeping both texts stops the hint');
  p.manuscript.blocks[1].link.item = 'gone';
  assert.equal(st('a'), 'broken');
  const stats = V.manuscriptStats(p);
  assert.equal(stats.scenes, 1);
  assert.equal(stats.lines, 3);
  assert.equal(stats.choices, 1);
  assert.equal(stats.linkable, 5);
  assert.equal(stats.linked, 3);
  assert.deepEqual(V.passageForNode(p, 's1').map((b) => b.id), ['h', 'a', 'b', 'c', 'd']);

  // Matching: an unlinked manuscript finds its scene and lines.
  p.manuscript.blocks = [{ id: 'h', text: '## Morning' }, { id: 'a', text: 'Alice: Five more minutes...' }, { id: 'c', text: '* Get up' }];
  const props = V.proposeMatches(p);
  assert.deepEqual(props.map((x) => [x.blockId, x.link.item || x.link.nodeId]), [['h', 's1'], ['a', 's1_l1'], ['c', 's1_c1']]);
});

test('manuscript: Fountain and team permissions', () => {
  const text = V.blocksToFountain([{ id: 'a', text: '## Rooftop' }, { id: 'b', text: 'Alice: Look.' }, { id: 'c', text: '(wind)' }], 'T');
  assert.match(text, /\.ROOFTOP/);
  assert.match(text, /@ALICE\nLook\./);
  const back = V.fountainToText(text);
  assert.match(back, /## Rooftop/);
  assert.match(back, /Alice: Look\./);
  assert.match(back, /（wind）/);

  const p = V.createProject('Team');
  const c1 = p.chapters[0].id;
  p.manuscript.blocks = [{ id: 'h', text: '# One', link: { chapterId: c1 } }, { id: 'x', text: 'Alice: Hi' }];
  const op = [{ k: 'set', p: ['manuscript', 'blocks', { id: 'x' }, 'text'], v: 'Alice: Hello' }];
  const writer = { host: false, perms: V.permsOf('writer'), personId: 'p_w', name: 'W' };
  const viewer = { host: false, perms: V.permsOf('viewer'), personId: 'p_v', name: 'V' };
  assert.ok(V.permsOf('writer').includes('manuscript'));
  assert.equal(V.checkOps(p, op, writer), null);
  assert.deepEqual(V.checkOps(p, op, viewer), { reason: 'perm', perm: 'manuscript' });
  // The chapter is assigned to someone else: its manuscript is locked too.
  p.team.tasks.push({ id: c1, kind: 'chapter', assignees: ['p_other'] });
  assert.equal(V.checkOps(p, op, writer)?.reason, 'assigned');
  const ins = [{ k: 'ins', p: ['manuscript', 'blocks'], v: { id: 'n', text: '' }, after: 'x' }];
  assert.equal(V.checkOps(p, ins, writer)?.reason, 'assigned');
});

test('route tester: blocked scenes, never-offered choices, untaken branches, endings', () => {
  const engine = V.createEngine();
  const p = V.createProject('Routes');
  for (const id of Object.keys(p.nodes)) if (p.nodes[id].type !== 'vne.global') delete p.nodes[id];
  p.edges = [];
  p.variables.push({ id: 'v_flag', name: 'flag', type: 'boolean', initial: false, scope: 'game' });
  node(p, 'start', 'core.start', {});
  scene(p, 'A', 'A', [[null, 'Hi']], [{ text: 'Go' }, { text: 'Secret', condition: { k: 'var', id: 'v_flag' } }]);
  scene(p, 'B', 'B', [[null, 'Secret room']]);
  scene(p, 'C', 'C', [[null, 'Corridor']]);
  scene(p, 'D', 'D', [[null, 'Never']]);
  scene(p, 'F', 'F', [[null, 'Lonely']]);
  node(p, 'ev', 'core.event', { actions: [{ id: 'b1', type: 'core.setVar', args: { variable: 'v_flag', value: { k: 'lit', v: true } } }] });
  node(p, 'cond', 'core.condition', { expr: { k: 'var', id: 'v_flag' } });
  node(p, 'E1', 'core.ending', { label: 'Good', behavior: 'title', message: '', unlockVarId: null });
  node(p, 'E2', 'core.ending', { label: 'Secret', behavior: 'title', message: '', unlockVarId: null });
  edge(p, 'start', 'out', 'A');
  edge(p, 'A', 'c:A_c1', 'C');
  edge(p, 'A', 'c:A_c2', 'B');
  edge(p, 'B', 'next', 'E2');
  edge(p, 'C', 'next', 'ev');
  edge(p, 'ev', 'out', 'cond');
  edge(p, 'cond', 'true', 'E1');
  edge(p, 'cond', 'false', 'D');
  const r = V.exploreRoutes(engine, p);
  const has = (code, nodeId, extra = {}) => r.findings.some((f) => f.code === code && f.nodeId === nodeId && Object.entries(extra).every(([k, v]) => f[k] === v));
  assert.ok(r.complete);
  assert.ok(has('choiceNever', 'A', { choiceId: 'A_c2' }), 'the secret choice needs a flag that is set later');
  assert.ok(has('branchNever', 'cond', { port: 'false' }));
  assert.ok(has('blocked', 'B'));
  assert.ok(has('blocked', 'D'), 'D is only behind the false branch');
  assert.ok(has('deadEnd', 'D') === false);
  assert.ok(has('neverReached', 'F'));
  const good = r.endings.find((e) => e.nodeId === 'E1');
  assert.equal(good.reached, true);
  assert.equal(good.scenes, 2);
  assert.deepEqual(good.route.filter((s) => p.nodes[s.nodeId].type === 'core.scene').map((s) => s.nodeId), ['A', 'C']);
  assert.equal(good.route[1].choiceId, 'A_c1');
  assert.equal(r.endings.find((e) => e.nodeId === 'E2').reached, false);
  assert.deepEqual(r.scenes, { total: 5, reached: 2 });

  // A loop with no way out, and a scene whose output is not connected.
  edge(p, 'D', 'next', 'cond'); // still blocked, no change
  scene(p, 'L1', 'L1', [[null, 'Round']]);
  scene(p, 'L2', 'L2', [[null, 'and round']]);
  p.edges = p.edges.filter((e) => !(e.from.node === 'A' && e.from.port === 'c:A_c1'));
  edge(p, 'A', 'c:A_c1', 'L1');
  edge(p, 'L1', 'next', 'L2');
  edge(p, 'L2', 'next', 'L1');
  const r2 = V.exploreRoutes(engine, p);
  assert.ok(r2.findings.some((f) => f.code === 'loop' && f.nodeId === 'L1'));
  assert.ok(r2.findings.some((f) => f.code === 'noEnding'));

  // Scene scripts that change a variable make it unknown: both branches are possible.
  p.nodes.A.data.scripts = [{ id: 'st', x: 0, y: 0, enabled: true, hat: { id: 'h', type: 'core.whenSceneStarts', args: {} }, body: [{ id: 'sv', type: 'core.setVar', args: { variable: 'v_flag', value: { k: 'lit', v: true } } }] }];
  const r3 = V.exploreRoutes(engine, p);
  assert.ok(r3.unknownVars.includes('v_flag'));
  assert.ok(!r3.findings.some((f) => f.code === 'choiceNever'));
});

test('voice manager: file names, matching and actor scripts', () => {
  const p = V.createProject('Voice');
  p.characters.push({ id: 'chr_a', name: 'Alice', color: '#f00', portraits: [] });
  scene(p, 's1', 'Morning', [['chr_a', 'Five [b]more[/b] minutes'], [null, 'The alarm rang.']]);
  p.nodes.s1.data.number = '3';
  let lines = V.voiceLines(p);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].key, 'c1-s3-001');
  assert.equal(lines[0].keyStored, false);
  assert.equal(lines[0].text, 'Five more minutes');
  assert.equal(V.assignVoiceKeys(p), 2);
  lines = V.voiceLines(p);
  assert.ok(lines.every((l) => l.keyStored));
  p.assets.push({ id: 'a1', name: 'c1-s3-001.ogg', kind: 'audio', path: 'assets/c1-s3-001.ogg', tags: [], meta: {} });
  assert.deepEqual(V.matchVoiceAssets(p), [{ nodeId: 's1', lineId: 's1_l1', assetId: 'a1' }]);
  const csv = V.actorScript(p, { speakerId: 'chr_a', format: 'csv', labels: { file: 'File', character: 'Character', line: 'Line', note: 'Note', scene: 'Scene' } });
  assert.match(csv, /File,Character,Line,Note,Scene/);
  assert.match(csv, /c1-s3-001,Alice,Five more minutes,,/);
  assert.doesNotMatch(csv, /alarm/);
});

test('extras, unlocks, lip sync; format 10 and export', async () => {
  const p = V.createProject('Extras');
  p.assets.push({ id: 'img', name: 'kiss.png', kind: 'image', path: 'a/kiss.png', tags: ['cg'], meta: {} }, { id: 'bgm', name: 'theme.ogg', kind: 'audio', path: 'a/t.ogg', tags: ['BGM'], meta: {} });
  scene(p, 's1', 'One', [[null, 'x']], [], { replay: true });
  assert.deepEqual(V.galleryAssets(p).map((a) => a.id), ['img']);
  assert.deepEqual(V.musicAssets(p).map((a) => a.id), ['bgm']);
  assert.deepEqual(V.replayScenes(p).map((n) => n.id), ['s1']);
  assert.equal(V.extrasHaveContent(p), false, 'off by default');
  p.settings.extras.enabled = true;
  assert.equal(V.extrasHaveContent(p), true);

  const u = new V.Unlocks(null);
  assert.equal(u.has('cg', 'img'), false);
  u.add('cg', 'img');
  assert.equal(u.has('cg', 'img'), true);
  assert.equal(new V.Unlocks(null, true).has('music', 'anything'), true);

  // Route map links scenes through logic nodes.
  const q = V.createProject('Map');
  scene(q, 'a', 'A'); scene(q, 'b', 'B');
  node(q, 'w', 'core.wait', { seconds: 1 });
  edge(q, 'a', 'next', 'w'); edge(q, 'w', 'out', 'b');
  assert.ok(V.sceneLinks(q).some((l) => l.from === 'a' && l.to === 'b'));

  // Lip sync: the mouth follows loudness while the voice plays; blinking is short and regular.
  let clock = 0;
  const faces = new V.Faces(() => clock, () => false);
  const ch = { id: 'c', name: 'C', color: '#fff', portraits: [{ id: 'p1', name: 'calm', assetId: null }, { id: 'p2', name: 'open', assetId: null }, { id: 'p3', name: 'eyes', assetId: null }], lipSync: { enabled: true, portraits: { p1: 'p2' } }, blink: { enabled: true, every: 4, portraits: { p1: 'p3' } } };
  const voice = { paused: false, ended: false, currentTime: 0 };
  faces.speaking = { characterId: 'c', voice, level: new Float32Array([0, 0.9, 0.9, 0]) };
  assert.equal(faces.mouthOpen(ch), false);
  voice.currentTime = 0.03;
  assert.equal(faces.mouthOpen(ch), true);
  assert.equal(V.facePortrait(ch, 'p1', true, false), 'p2');
  assert.equal(V.facePortrait(ch, 'p1', true, true), 'p3', 'closed eyes win over an open mouth');
  let closed = 0;
  for (let i = 0; i < 1600; i++) { clock = i / 100; if (faces.eyesClosed(ch)) closed++; }
  assert.ok(closed > 20 && closed < 90, `blinks take a small share of the time (${closed}/1600)`);

  // Format 10: older projects get an empty manuscript; exported games do not carry it.
  const old = JSON.parse(JSON.stringify(V.createProject('Old')));
  old.formatVersion = 9;
  delete old.manuscript;
  const loaded = V.loadProject(old);
  assert.equal(loaded.project.formatVersion, V.PROJECT_FORMAT_VERSION);
  assert.deepEqual(loaded.project.manuscript, { blocks: [] });
  const withText = V.createProject('Ship');
  withText.manuscript.blocks.push({ id: 'b', text: 'secret draft' });
  const out = V.stripForExport(withText);
  assert.equal(out.manuscript, undefined);
});
