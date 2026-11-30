import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const base = () => ({
  name: 'P', nodes: {
    n1: { id: 'n1', name: 'One', data: { layers: [{ id: 'a', props: { x: 1 } }, { id: 'b', props: { x: 2 } }], lines: [], tags: ['x'] } },
  },
  characters: [{ id: 'c1', name: 'Mia', portraits: [] }],
});

test('collab ops: diff by element id, apply, round trip', () => {
  const a = base();
  const b = V.produce(a, (d) => {
    d.name = 'Q';
    d.nodes.n1.data.layers[1].props.x = 5;
    d.nodes.n1.data.layers.push({ id: 'c', props: { x: 3 } });
    d.nodes.n1.data.layers.reverse();
    d.nodes.n1.data.tags.push('y');
    d.nodes.n2 = { id: 'n2', name: 'Two' };
    delete d.characters[0].portraits;
  });
  const ops = V.diff(a, b);
  assert.ok(ops.some((o) => o.k === 'ins' && o.v.id === 'c'));
  assert.ok(ops.some((o) => o.k === 'ord'));
  assert.ok(ops.some((o) => o.k === 'set' && o.p.at(-1)?.id === undefined && o.p.join() === 'nodes,n1,data,tags'), 'plain arrays are values');
  assert.ok(ops.some((o) => o.k === 'set' && V.pathKey(o.p) === 'nodes/n1/data/layers/#b/props/x'));
  const c = V.applyOps(a, JSON.parse(JSON.stringify(ops)));
  assert.ok(V.deepEqual(c, b));
  assert.deepEqual(V.applyOps(b, V.diff(b, a)), a);
  assert.ok(V.isIdArray([]));
  assert.ok(!V.isIdArray([{ id: 'x' }, { id: 'x' }]), 'duplicate ids are not an id array');
});

test('collab ops: concurrent edits of different elements and inserts both survive', () => {
  const a = base();
  const alice = V.produce(a, (d) => { d.nodes.n1.data.layers[0].props.x = 10; d.nodes.n1.data.layers.push({ id: 'al', props: {} }); });
  const bob = V.produce(a, (d) => { d.nodes.n1.data.layers[1].props.x = 20; d.nodes.n1.data.layers.push({ id: 'bo', props: {} }); d.nodes.n1.data.layers.splice(0, 0, { id: 'top', props: {} }); });
  const opsA = V.diff(a, alice), opsB = V.diff(a, bob);
  // Server order: A then B (and the other way round converges on the same elements).
  const ab = V.applyOps(V.applyOps(a, opsA), opsB);
  const ids = ab.nodes.n1.data.layers.map((l) => l.id);
  assert.deepEqual(ids.slice().sort(), ['a', 'al', 'b', 'bo', 'top']);
  assert.equal(ab.nodes.n1.data.layers.find((l) => l.id === 'a').props.x, 10);
  assert.equal(ab.nodes.n1.data.layers.find((l) => l.id === 'b').props.x, 20);
  assert.equal(ids[0], 'top');
  // Editing an element someone deleted is skipped.
  const del = V.produce(a, (d) => { d.nodes.n1.data.layers.splice(0, 1); });
  const r = V.applyOps(V.applyOps(a, V.diff(a, del)), opsA);
  assert.ok(!r.nodes.n1.data.layers.some((l) => l.id === 'a'));
  assert.ok(r.nodes.n1.data.layers.some((l) => l.id === 'al'));
  // Inserting twice is harmless.
  const twice = V.applyOps(V.applyOps(a, opsA), opsA);
  assert.equal(twice.nodes.n1.data.layers.filter((l) => l.id === 'al').length, 1);
});

test('synced history: undo only one\'s own change, keep others\' later edits, redo', () => {
  const h = new V.SyncedHistory(base());
  const sent = [];
  h.onLocal = (ops, label) => sent.push({ ops, label });
  h.update('Rename', (d) => { d.name = 'Mine'; });
  h.update('Move a', (d) => { d.nodes.n1.data.layers[0].props.x = 100; });
  // Someone else changes b and renames the project afterwards.
  h.applyRemote(V.produce(h.state, (d) => { d.nodes.n1.data.layers[1].props.x = 7; d.name = 'Theirs'; }));
  assert.equal(h.undo(), 'Move a');
  assert.equal(h.state.nodes.n1.data.layers[0].props.x, 1);
  assert.equal(h.state.nodes.n1.data.layers[1].props.x, 7, 'their change stays');
  let skipped = 0; h.onSkipped = (n) => { skipped += n; };
  assert.equal(h.undo(), 'Rename');
  assert.equal(h.state.name, 'Theirs', 'not undone: changed by someone else since');
  assert.equal(skipped, 1);
  assert.equal(h.redo(), 'Rename');
  assert.equal(h.redo(), 'Move a');
  assert.equal(h.state.nodes.n1.data.layers[0].props.x, 100);
  assert.equal(sent.length, 4, 'edits, undo and redo are sent (the skipped undo sends nothing)');
  // Drags merge into one step.
  for (let i = 0; i < 10; i++) h.update('Drag', (d) => { d.nodes.n1.data.layers[0].props.x = i; }, { mergeKey: 'drag' });
  assert.equal(h.undoLabel, 'Drag');
  h.undo();
  assert.equal(h.state.nodes.n1.data.layers[0].props.x, 100);
  assert.equal(h.canRedo, true);
});

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('project files: split layout (format 7) round trip, deleted nodes, private editor state', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vne-split-'));
  writeFileSync(path.join(dir, 'project.vne.json'), '{}');
  const p = V.createProject('Split');
  p.nodes.nod_a = { id: 'nod_a', type: 'core.comment', chapterId: p.chapters[0].id, name: 'A', x: 0, y: 0, data: { text: 'a' }, modules: [] };
  p.nodes.nod_b = { id: 'nod_b', type: 'core.comment', chapterId: p.chapters[0].id, name: 'B', x: 0, y: 0, data: { text: 'b' }, modules: [] };
  p.editor = { views: { x: { x: 1, y: 2, zoom: 1 } }, lastChapterId: p.chapters[0].id };
  await V.saveProjectFile(dir, V.serializeProject(p));
  const main = JSON.parse(readFileSync(path.join(dir, 'project.vne.json'), 'utf8'));
  assert.equal(main.nodeFiles, 'nodes');
  assert.equal(main.nodes, undefined);
  assert.equal(main.editor, undefined, 'view state is not shared');
  assert.equal(main.modified, undefined, 'no timestamp churn in the shared file');
  assert.deepEqual(readdirSync(path.join(dir, 'nodes')).sort(), ['global.json', 'nod_a.json', 'nod_b.json']);
  assert.ok(existsSync(path.join(dir, '.vne', 'editor.json')));
  const { json } = await V.readProjectJson(dir);
  const back = V.loadProject(json).project;
  assert.equal(back.nodes.nod_b.data.text, 'b');
  assert.equal(back.editor.views.x.y, 2);
  // Deleting a node removes its file; untouched files are not rewritten.
  const before = readFileSync(path.join(dir, 'nodes', 'nod_a.json'), 'utf8');
  delete back.nodes.nod_b;
  await V.saveProjectFile(dir, JSON.stringify(back));
  assert.deepEqual(readdirSync(path.join(dir, 'nodes')).sort(), ['global.json', 'nod_a.json']);
  assert.equal(readFileSync(path.join(dir, 'nodes', 'nod_a.json'), 'utf8'), before);
  // A damaged node file falls back to the newest backup.
  writeFileSync(path.join(dir, 'nodes', 'nod_a.json'), '{ broken');
  const r = await V.openProjectFolder(dir);
  assert.ok(r.recovery, 'recovered from backup');
});

test('collab room over HTTP: join with code, push, long poll, presence, files, auth', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vne-room-'));
  mkdirSync(path.join(dir, 'assets'), { recursive: true });
  mkdirSync(path.join(dir, '.vne'), { recursive: true });
  writeFileSync(path.join(dir, 'assets', 'a.txt'), 'hello');
  writeFileSync(path.join(dir, '.vne', 'autosave.json'), 'secret');
  const editorDir = mkdtempSync(path.join(os.tmpdir(), 'vne-ed-'));
  writeFileSync(path.join(editorDir, 'index.html'), '<html><script type="module" src="./editor.js"></script></html>');
  const saved = [];
  const room = new V.Room(dir, { name: 'R', nodes: { n1: { id: 'n1', name: 'One' } } }, 'Room', { save: async (j) => { saved.push(j); }, autosave: async () => {} });
  const server = new V.CollabServer(room, { editorDir, version: 'test', listModules: async () => [] });
  await server.start({ port: 5390, bind: '127.0.0.1', publicUrl: 'tunnel.example.com/room' });
  const base = `http://127.0.0.1:${server.port}/`;
  const post = async (name, body, token) => {
    const r = await fetch(base + 'collab/' + name, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-vne-token': token } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    assert.equal(server.addresses()[0].url, 'http://tunnel.example.com/room/', 'the public address comes first');
    const info = await (await fetch(base + 'collab/info')).json();
    assert.ok(info.protocol >= 1);
    assert.equal(info.room.name, 'Room');
    const page = await (await fetch(base)).text();
    assert.ok(page.includes('collab/boot.js'), 'the editor page knows it is a room');
    assert.equal((await post('join', { code: 'WRONG1', name: 'X' })).status, 403);
    const host = room.join({ host: true, name: 'Ana' });
    const j = await post('join', { code: room.code.toLowerCase(), name: 'Ben', kind: 'browser', protocol: 2 });
    assert.equal(j.status, 200);
    const ben = j.body.result;
    assert.equal(ben.member.kind, 'browser');
    assert.equal(ben.project.nodes.n1.name, 'One');
    // A poll waits until something happens.
    const waiting = post('poll', { since: ben.seq, pv: ben.presenceVersion, wait: 5000 }, ben.token);
    room.push(host.token, { cid: 'c1', label: 'Rename', ops: [{ k: 'set', p: ['nodes', 'n1', 'name'], v: 'Uno' }] });
    const got = (await waiting).body.result;
    assert.equal(got.changes.length, 1);
    assert.equal(got.changes[0].label, 'Rename');
    // Pushing the same change twice applies it once.
    const p1 = await post('push', { cid: 'b1', label: 'Add', ops: [{ k: 'set', p: ['nodes', 'n2'], v: { id: 'n2', name: 'Two' } }] }, ben.token);
    const p2 = await post('push', { cid: 'b1', label: 'Add', ops: [{ k: 'set', p: ['nodes', 'n2'], v: { id: 'n2', name: 'Two' } }] }, ben.token);
    assert.equal(p2.body.result.duplicate, true);
    assert.equal(room.seq, p1.body.result.seq);
    assert.equal(room.state.nodes.n2.name, 'Two');
    // Presence reaches the others.
    await post('presence', { presence: { nodeId: 'n1', selection: ['x'], cursor: { x: 1, y: 2 }, editing: { kind: 'line', id: 'l1' } } }, ben.token);
    const pr = await room.poll(host.token, room.seq, 0, 0);
    assert.equal(pr.members.find((m) => m.name === 'Ben').presence.editing.id, 'l1');
    // Files: the project's, not its private folder, and only with a token.
    assert.equal(await (await fetch(`${base}collab/f/${ben.token}/0/assets/a.txt`)).text(), 'hello');
    assert.equal((await fetch(`${base}collab/f/${ben.token}/0/.vne/autosave.json`)).status, 404);
    assert.equal((await fetch(`${base}collab/f/nope/0/assets/a.txt`)).status, 403);
    // Host-only methods are refused; files only come as data.
    assert.equal((await post('api/export.run', {}, ben.token)).status, 403);
    const imp = await post('api/assets.import', { files: [{ name: 'x.txt', sourcePath: '/etc/passwd' }] }, ben.token);
    assert.ok(!imp.body.result.assets.length && imp.body.result.errors.length, 'a path is not read');
    // Saving writes the shared state.
    await post('save', {}, ben.token);
    assert.ok(saved.length && JSON.parse(saved.at(-1)).nodes.n2);
    // Removed members are out.
    room.remove(ben.member.id);
    assert.equal((await post('poll', { since: 0, pv: 0, wait: 0 }, ben.token)).status, 401);
    // Too many wrong codes are slowed down.
    for (let i = 0; i < 10; i++) await post('join', { code: 'BAD', name: 'X' });
    assert.equal((await post('join', { code: room.code, name: 'X', protocol: 2 })).status, 429);
  } finally {
    await server.stop();
  }
  assert.equal(room.closed, true);
});
