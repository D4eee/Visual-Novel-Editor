import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as V from '../dist/test/vne.mjs';

const label = (k) => V.runtimeStrings.en[k] || k;

test('system screen presets: every screen, inside the stage, title keeps its picture', () => {
  const p = V.createProject('UI');
  p.assets.push({ id: 'bgimg', name: 'bg.png', kind: 'image', path: 'a/bg.png', tags: [], meta: {} });
  p.settings.titleScreen.backgroundAssetId = 'bgimg';
  const { width: W, height: H } = p.settings.resolution;
  for (const pr of V.UI_PRESETS) {
    const ui = V.buildPreset(pr.id, p, label);
    assert.deepEqual(Object.keys(ui.screens).sort(), [...V.UI_SCREEN_KINDS].sort(), pr.id);
    assert.equal(ui.screens.title.background.assetId, 'bgimg');
    for (const s of Object.values(ui.screens)) {
      for (const e of s.elements) {
        assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= W + 1 && e.y + e.h <= H + 1, `${pr.id}/${s.kind}/${e.type} inside the stage`);
        if (e.type === 'button') assert.ok(V.UI_ACTIONS.includes(e.props.action));
      }
      // Each screen with a widget has it.
      const widget = { save: 'saveSlots', load: 'saveSlots', settings: 'settings', log: 'backlog', inventory: 'inventory', codex: 'codex', achievements: 'achievements', extras: 'extras' }[s.kind];
      if (widget) assert.ok(s.elements.some((e) => e.type === widget), `${s.kind} has ${widget}`);
    }
    // Labels come from the runtime strings (no raw keys).
    assert.ok(!JSON.stringify(ui).includes('"rt.'), 'no untranslated labels');
  }
  p.ui = V.buildPreset('classic', p, label);
  assert.equal(V.themeOf(p).accent, V.UI_PRESETS.find((x) => x.id === 'classic').theme.accent);
  assert.ok(V.customScreen(p, 'save'));
  assert.deepEqual(V.uiAssetIds(p), ['bgimg']);
  const copy = V.reidentify(p.ui);
  assert.notEqual(copy.screens.menu.elements[0].id, p.ui.screens.menu.elements[0].id);
  const vars = V.themeVars(V.themeOf(p), 'serif');
  for (const k of ['--ui-font', '--ui-accent', '--ui-btn-bg', '--ui-heading']) assert.ok(vars[k], k);
  // Element types per screen: the special widget first, then the basics.
  assert.deepEqual(V.elementTypesFor('log').slice(0, 2), ['backlog', 'button']);
  assert.deepEqual(V.elementTypesFor('menu'), ['button', 'text', 'panel', 'image']);
});

test('codex: terms in dialogue, longest name first, whole words for Latin names', () => {
  const entries = [
    { id: 'a', name: 'Arc', aliases: [], category: '', text: '', unlock: 'mention' },
    { id: 'b', name: 'Arc Lab', aliases: ['the lab'], category: 'Places', text: '', unlock: 'mention' },
    { id: 'c', name: '星港', aliases: ['港'], category: '', text: '', unlock: 'manual' },
  ];
  const hits = V.findTerms('We met at Arc Lab. The LAB was empty; Archive is not arc.', entries);
  assert.deepEqual(hits.map((h) => h.entryId), ['b', 'b', 'a']);
  assert.equal(hits[0].start, 10);
  assert.equal(V.findTerms('他去了星港。', entries)[0].entryId, 'c');
  assert.equal(V.findTerms('', entries).length, 0);
  const p = V.createProject('Codex');
  assert.deepEqual(V.codexOf(p), { entries: [], underline: true });
  p.codex = { entries, underline: false };
  assert.deepEqual(V.categories(p), ['Places']);
});

test('mixer settings: defaults, custom buses, activity and dB', () => {
  const p = V.createProject('Mix');
  const m = V.mixerOf(p);
  assert.deepEqual(m.buses.map((b) => b.id), ['bgm', 'sfx', 'voice', 'ambient']);
  assert.equal(V.mixerActive(p), false, 'no mixer: plain volumes');
  p.mixer = { buses: [{ id: 'ui', name: 'UI', volume: 1, muted: false, effects: [], player: true }], master: { volume: 1, effects: [] }, duck: { enabled: false, amount: -8, release: 0.6 } };
  assert.deepEqual(V.mixerOf(p).buses.map((b) => b.id), ['ui', 'bgm', 'sfx', 'voice', 'ambient'], 'missing default buses come back');
  assert.equal(V.mixerActive(p), true, 'a bus of your own needs the mixer');
  p.mixer = { buses: V.DEFAULT_BUSES.map((b) => ({ ...b })), master: { volume: 1, effects: [] }, duck: { enabled: true, amount: -8, release: 0.6 } };
  assert.equal(V.mixerActive(p), true);
  assert.ok(Math.abs(V.dbToGain(V.gainToDb(0.5)) - 0.5) < 1e-9);
  assert.ok(V.BUILTIN_FX.every((f) => f.params.every((x) => x.min <= x.default && x.default <= x.max)));
});

test('achievements, Steam scripts and the blocks that unlock things', async () => {
  const p = V.createProject('Ach');
  p.settings.title = 'Ach Game';
  p.settings.version = '1.2.0';
  p.achievements = [
    { id: 'ach_first', name: 'First step', description: 'Begin, "really"', hidden: false },
    { id: 'ach_x', name: 'Secret', description: '', hidden: true, steamName: 'secret-end' },
  ];
  assert.equal(V.steamApiName(p.achievements[0]), 'ACH_FIRST');
  assert.equal(V.steamApiName(p.achievements[1]), 'SECRET_END');
  const csv = V.achievementsCsv(p);
  assert.match(csv, /ACH_FIRST,First step,"Begin, ""really""",0/);
  assert.match(csv, /SECRET_END,Secret,,1/);
  p.settings.publish = { steam: { appId: '480', depots: { mac: '481', win: '482' } } };
  const scripts = V.steamBuildScripts(p, ['mac', 'win']);
  assert.ok(scripts['scripts/app_build_480.vdf'].includes('"481" "depot_build_481.vdf"'));
  assert.ok(scripts['scripts/depot_build_482.vdf'].includes('../content/win/'));
  assert.match(scripts['scripts/app_build_480.vdf'], /"Desc" "Ach Game 1.2.0"/);

  const engine = V.createEngine();
  for (const id of ['core.unlockAchievement', 'core.unlockCodex', 'core.openScreen', 'core.achievementUnlocked']) assert.ok(engine.blocks.get(id), id);
  const got = [];
  const runtime = { achievements: { unlock: (id) => got.push(['ach', id]), has: (id) => id === 'ach_first' }, codex: { unlock: (id) => got.push(['codex', id]) }, openScreen: (k) => got.push(['screen', k]) };
  await engine.blocks.get('core.unlockAchievement').run({ runtime }, { achievement: 'ach_first' });
  await engine.blocks.get('core.unlockCodex').run({ runtime }, { entry: 'cdx_1' });
  await engine.blocks.get('core.openScreen').run({ runtime }, { screen: 'codex' });
  assert.deepEqual(got, [['ach', 'ach_first'], ['codex', 'cdx_1'], ['screen', 'codex']]);
  assert.equal(engine.blocks.get('core.achievementUnlocked').report({ runtime }, { achievement: 'ach_first' }), true);

  // Unlocks tell whether something is new (the toast shows once).
  const u = new V.Unlocks(null);
  assert.equal(u.add('achievements', 'ach_first'), true);
  assert.equal(u.add('achievements', 'ach_first'), false);
  assert.equal(u.has('codex', 'x'), false);
});

test('format 11: older projects load; screens, codex and achievements keep their assets in exports', () => {
  const old = JSON.parse(JSON.stringify(V.createProject('Old')));
  old.formatVersion = 10;
  const loaded = V.loadProject(old);
  assert.equal(loaded.project.formatVersion, V.PROJECT_FORMAT_VERSION);
  assert.equal(V.PROJECT_FORMAT_VERSION, 11);
  const p = V.createProject('Refs');
  for (const id of ['u1', 'c1', 'a1']) p.assets.push({ id, name: `${id}.png`, kind: 'image', path: `a/${id}.png`, tags: [], meta: {} });
  p.ui = V.buildPreset('minimal', p, label, ['menu']);
  p.ui.screens.menu.elements[0].props.assetId = 'u1';
  p.codex = { entries: [{ id: 'e', name: 'E', aliases: [], category: '', text: '', unlock: 'always', assetId: 'c1' }], underline: true };
  p.achievements = [{ id: 'x', name: 'X', description: '', hidden: false, assetId: 'a1' }];
  const used = V.usedAssetIds(p);
  for (const id of ['u1', 'c1', 'a1']) assert.ok(used.has(id), id);
});

test('export: compressed copies ship in place of originals; Steam folder and app id', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vne16-'));
  const game = path.join(dir, 'game');
  mkdirSync(path.join(game, 'assets'), { recursive: true });
  writeFileSync(path.join(game, 'assets/pic.png'), Buffer.alloc(4000, 1));
  writeFileSync(path.join(game, 'assets/song.wav'), Buffer.alloc(9000, 2));
  const p = V.createProject('Small');
  p.settings.title = 'Small';
  p.assets.push({ id: 'pic', name: 'pic.png', kind: 'image', path: 'assets/pic.png', tags: [], meta: {} }, { id: 'song', name: 'song.wav', kind: 'audio', path: 'assets/song.wav', tags: [], meta: {} });
  p.settings.titleScreen.backgroundAssetId = 'pic';
  p.settings.titleScreen.musicAssetId = 'song';
  p.settings.publish = { steam: { appId: '480', depots: { win: '482' } } };

  const cache = new V.ExportCache(path.join(dir, 'cache'));
  assert.equal(await cache.has('pic-abcd-w82m0', 'webp'), null);
  const w = await cache.write('pic-abcd-w82m0', 'webp', Buffer.alloc(500, 3).toString('base64'));
  assert.equal(w.size, 500);
  assert.equal((await cache.has('pic-abcd-w82m0', 'webp')).size, 500);
  await assert.rejects(cache.write('../evil', 'webp', ''), /Invalid/);

  const sizes = await V.assetSizes(game, p.assets);
  assert.deepEqual(sizes, { pic: 4000, song: 9000 });

  const root = path.resolve(new URL('..', import.meta.url).pathname);
  const logs = [];
  const ctx = { playerDir: path.join(root, 'dist/player'), playerShellDir: path.join(root, 'dist/player-shell'), modules: new V.ModuleStore(path.join(dir, 'lib'), []), templates: null, log: (m) => logs.push(m) };
  const out = path.join(dir, 'out');
  await V.exporter.buildGameFolder(ctx, game, p, out, { outputDir: out, targets: ['web'], overrides: { pic: w.path } });
  assert.ok(existsSync(path.join(out, 'assets/pic.webp')));
  assert.equal(existsSync(path.join(out, 'assets/pic.png')), false, 'the original is not shipped');
  assert.ok(existsSync(path.join(out, 'assets/song.wav')));
  const shipped = JSON.parse(readFileSync(path.join(out, 'game.js'), 'utf8').replace(/^window\.__VNE_GAME__ = /, '').replace(/;\s*$/, ''));
  assert.equal(shipped.project.assets.find((a) => a.id === 'pic').path, 'assets/pic.webp');
  assert.equal(JSON.parse(readFileSync(path.join(out, 'config.json'), 'utf8')).steamAppId, '480');
  assert.ok(logs.some((l) => /1 compressed/.test(l)));

  // A Steam upload folder from a (mock) Windows build.
  const winDir = path.join(dir, 'Small-win-x64');
  mkdirSync(winDir);
  writeFileSync(path.join(winDir, 'Small.exe'), 'MZ');
  writeFileSync(path.join(winDir, '.vne-export'), 'win-x64');
  const r = await V.steamPackage(dir, p, [{ target: 'win-x64', path: path.join(winDir, 'Small.exe') }]);
  assert.deepEqual(r.platforms, ['win']);
  assert.ok(existsSync(path.join(r.path, 'content/win/Small.exe')));
  assert.equal(existsSync(path.join(r.path, 'content/win/.vne-export')), false);
  assert.ok(existsSync(path.join(r.path, 'scripts/app_build_480.vdf')));
  assert.ok(existsSync(path.join(r.path, 'scripts/depot_build_482.vdf')));
  assert.match(readFileSync(path.join(r.path, 'README.txt'), 'utf8'), /run_app_build/);
});

test('VST3 folders are the usual ones for this system', async () => {
  const f = V.vst3Folders();
  assert.ok(f.length >= 1 && f.every((x) => /vst3/i.test(x)));
  assert.ok(Array.isArray(await V.scanVst3([path.join(os.tmpdir(), 'no-such-folder')])));
});

test('runtime strings for new screens exist in every language', () => {
  for (const k of ['rt.codex', 'rt.inventory', 'rt.achievements', 'rt.achievementUnlocked', 'rt.hiddenAchievement', 'rt.yes', 'rt.no']) {
    for (const lang of Object.keys(V.runtimeStrings)) assert.ok(V.runtimeStrings[lang][k], `${lang} ${k}`);
  }
});
