import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

function project() {
  const p = V.createProject('Team');
  const ch = p.chapters[0].id;
  const scene = (id, name) => ({ id, type: 'core.scene', chapterId: ch, name, x: 0, y: 0, modules: [], data: { number: 1, layers: [
    { id: `${id}_dlg`, type: 'core.dialogue', name: 'Dialogue', parentId: null, visible: true, locked: false, props: { lines: [{ id: `${id}_l1`, text: 'Hi', speakerId: null }] } },
    { id: `${id}_img`, type: 'core.image', name: 'Pic', parentId: null, visible: true, locked: false, props: { x: 1, y: 1 } },
    { id: `${id}_ch`, type: 'core.choice', name: 'Choice', parentId: null, visible: true, locked: false, props: { text: 'Go' } },
  ], animations: [], scripts: [], localVariables: [] } });
  p.nodes.s1 = scene('s1', 'One');
  p.nodes.s2 = scene('s2', 'Two');
  p.team.people.push({ id: 'p_ana', name: 'Ana', role: 'writer' }, { id: 'p_ben', name: 'Ben', role: 'custom', perms: ['scenes', 'comment'] });
  return p;
}
const writer = (personId = 'p_ana') => ({ host: false, perms: V.permsOf('writer'), personId, name: 'Ana' });
const L = (n, l) => ['nodes', n, 'data', 'layers', { id: l }];

test('roles: what each role may change', () => {
  const p = project();
  const editLine = [{ k: 'set', p: [...L('s1', 's1_dlg'), 'props', 'lines', { id: 's1_l1' }, 'text'], v: 'Hello' }];
  const moveImg = [{ k: 'set', p: [...L('s1', 's1_img'), 'props', 'x'], v: 5 }];
  const choiceText = [{ k: 'set', p: [...L('s1', 's1_ch'), 'props', 'text'], v: 'Leave' }];
  const addNode = [{ k: 'set', p: ['nodes', 's3'], v: { id: 's3', chapterId: p.chapters[0].id } }];
  assert.equal(V.checkOps(p, editLine, writer()), null, 'writers write dialogue');
  assert.equal(V.checkOps(p, choiceText, writer()), null, 'and choice texts');
  assert.deepEqual(V.checkOps(p, moveImg, writer()), { reason: 'perm', perm: 'scenes' });
  assert.deepEqual(V.checkOps(p, addNode, writer()), { reason: 'perm', perm: 'story' });
  const viewer = { host: false, perms: V.permsOf('viewer'), personId: null, name: 'V' };
  assert.equal(V.checkOps(p, editLine, viewer).reason, 'perm');
  const custom = { host: false, perms: V.permsOf('custom', ['scenes']), personId: 'p_ben', name: 'Ben' };
  assert.equal(V.checkOps(p, moveImg, custom), null);
  assert.equal(V.checkOps(p, editLine, custom).perm, 'dialogue');
  assert.equal(V.checkOps(p, [{ k: 'set', p: ['assets'], v: [] }], custom).perm, 'assets');
  assert.equal(V.checkOps(p, [{ k: 'set', p: ['localization'], v: {} }], writer()), null, 'translations are dialogue');
  assert.equal(V.checkOps(p, moveImg, V.HOST_ACTOR), null);
  assert.deepEqual(V.checkOps(p, [{ k: 'ins', p: ['team', 'people'], v: { id: 'x', name: 'X', role: 'editor' }, after: null }], custom), { reason: 'manage' }, 'only the host manages the team');
});

test('assignments: scenes and chapters assigned to others are read-only', () => {
  const p = project();
  const editLine = (n) => [{ k: 'set', p: [...L(n, `${n}_dlg`), 'props', 'lines', { id: `${n}_l1` }, 'text'], v: 'x' }];
  p.team.tasks.push({ id: 's1', kind: 'node', assignees: ['p_ben'], status: 'doing' });
  const d = V.checkOps(p, editLine('s1'), writer());
  assert.equal(d.reason, 'assigned');
  assert.deepEqual(d.assignees, ['p_ben']);
  assert.equal(V.checkOps(p, editLine('s2'), writer()), null, 'unassigned scenes are open');
  // A chapter assignment covers its scenes (unless a scene has its own).
  p.team.tasks.push({ id: p.chapters[0].id, kind: 'chapter', assignees: ['p_ana'] });
  assert.equal(V.checkOps(p, editLine('s2'), writer()), null);
  assert.equal(V.checkOps(p, editLine('s2'), writer('p_other')).reason, 'assigned');
  assert.equal(V.checkOps(p, editLine('s1'), writer()).reason, 'assigned', 'the scene\'s own assignment wins');
  assert.deepEqual(V.assigneesOf(p, 's2'), ['p_ana']);
  // Tasks: status by assignees, assignments by the host.
  const status = [{ k: 'set', p: ['team', 'tasks', { id: 's1' }, 'status'], v: 'review' }];
  const ben = { host: false, perms: V.permsOf('editor'), personId: 'p_ben', name: 'Ben' };
  assert.equal(V.checkOps(p, status, ben), null);
  assert.equal(V.checkOps(p, status, writer()).reason, 'assigned');
  assert.equal(V.checkOps(p, [{ k: 'set', p: ['team', 'tasks', { id: 's1' }, 'assignees'], v: ['p_ben', 'p_ana'] }], ben).reason, 'manage');
  assert.equal(V.checkOps(p, [{ k: 'ins', p: ['team', 'tasks'], v: { id: 'zz', kind: 'node', assignees: [], status: 'todo' }, after: null }], ben), null, 'a status on an open scene');
});

test('comments: anyone with the comment permission writes; only authors edit', () => {
  const p = project();
  const ana = writer();
  const mine = { id: 'c1', target: { kind: 'node', nodeId: 's1', id: 's1' }, author: { name: 'Ana', personId: 'p_ana' }, text: 'Hi', time: 't', replies: [] };
  assert.equal(V.checkOps(p, [{ k: 'ins', p: ['team', 'comments'], v: mine, after: null }], ana), null);
  assert.equal(V.checkOps(p, [{ k: 'ins', p: ['team', 'comments'], v: { ...mine, author: { name: 'Ben', personId: 'p_ben' } }, after: null }], ana).reason, 'author', 'no comments in someone else\'s name');
  p.team.comments.push({ ...mine, id: 'c2', author: { name: 'Ben', personId: 'p_ben' } });
  assert.equal(V.checkOps(p, [{ k: 'set', p: ['team', 'comments', { id: 'c2' }, 'text'], v: 'x' }], ana).reason, 'author');
  assert.equal(V.checkOps(p, [{ k: 'set', p: ['team', 'comments', { id: 'c2' }, 'resolved'], v: true }], ana), null, 'anyone may resolve');
  assert.equal(V.checkOps(p, [{ k: 'ins', p: ['team', 'comments', { id: 'c2' }, 'replies'], v: { id: 'r1', author: { name: 'Ana', personId: 'p_ana' }, text: 'ok', time: 't' }, after: null }], ana), null);
  assert.equal(V.checkOps(p, [{ k: 'rm', p: ['team', 'comments'], id: 'c2' }], ana).reason, 'author');
  const viewer = { host: false, perms: [], personId: null, name: 'V' };
  assert.equal(V.checkOps(p, [{ k: 'ins', p: ['team', 'comments'], v: { ...mine, author: { name: 'V' } }, after: null }], viewer).perm, 'comment');
  assert.equal(V.commentsFor(p, 's1').length, 1);
});

test('room: role codes, personal codes, enforcement, requests, history', async () => {
  const p = project();
  const room = new V.Room('/tmp/x', p, 'Room', { save: async () => {}, autosave: async () => {} });
  try {
    const host = room.join({ host: true, name: 'Host' });
    const codes = room.invites();
    const code = (role, person) => codes.find((c) => c.role === role && (person ? c.personId === person : !c.personId)).code;
    assert.equal(codes.length, 5, 'editor, writer, viewer + one per team person');
    assert.throws(() => room.join({ code: code('writer'), name: 'Zed' }), /1\.4 or later/, 'old editors are told to update');
    const zed = room.join({ code: code('writer'), name: 'Zed', protocol: 2 });
    assert.equal(zed.member.role, 'writer');
    assert.deepEqual(zed.member.perms, ['dialogue', 'manuscript', 'comment', 'tasks']);
    assert.throws(() => room.join({ code: code('editor'), name: 'ana', protocol: 2 }), (e) => e.code === 'name', 'team names are reserved');
    const ana = room.join({ code: code('writer', 'p_ana'), name: 'Whoever', protocol: 2 });
    assert.equal(ana.member.name, 'Ana');
    assert.equal(ana.member.personId, 'p_ana');
    // The room refuses what a role may not do.
    assert.throws(() => room.push(zed.token, { cid: 'z1', ops: [{ k: 'set', p: [...L('s1', 's1_img'), 'props', 'x'], v: 9 }] }), (e) => e.status === 403 && e.code === 'denied' && e.detail.perm === 'scenes');
    room.push(zed.token, { cid: 'z2', label: 'line', ops: [{ k: 'set', p: [...L('s1', 's1_dlg'), 'props', 'lines', { id: 's1_l1' }, 'text'], v: 'Yo' }] });
    // The host assigns s1 to Ana: Zed is out, Ana is in.
    room.push(host.token, { cid: 'h1', label: 'assign', ops: [{ k: 'ins', p: ['team', 'tasks'], v: { id: 's1', kind: 'node', assignees: ['p_ana'], status: 'doing' }, after: null }] });
    assert.throws(() => room.push(zed.token, { cid: 'z3', ops: [{ k: 'set', p: [...L('s1', 's1_dlg'), 'props', 'lines', { id: 's1_l1' }, 'text'], v: 'No' }] }), (e) => e.detail.reason === 'assigned');
    room.push(ana.token, { cid: 'a1', label: 'line', ops: [{ k: 'set', p: [...L('s1', 's1_dlg'), 'props', 'lines', { id: 's1_l1' }, 'text'], v: 'Mine' }] });
    // Changing a team person's role changes the member's.
    room.push(host.token, { cid: 'h2', label: 'role', ops: [{ k: 'set', p: ['team', 'people', { id: 'p_ana' }, 'role'], v: 'viewer' }] });
    assert.deepEqual(room.publicMembers().find((m) => m.name === 'Ana').perms, []);
    // The host can give a session role.
    assert.equal(room.setRole(host.token, zed.member.id, 'custom', ['scenes']).perms.join(), 'scenes');
    assert.throws(() => room.setRole(zed.token, zed.member.id, 'editor'), (e) => e.code === 'host-only');
    // Requests reach the host; answers reach the member.
    const req = room.request(zed.token, { kind: 'node', target: 's1', message: 'please' });
    const hp = await room.poll(host.token, room.seq, 0, 0);
    assert.equal(hp.requests.find((r) => r.id === req.id).status, 'pending');
    room.answer(host.token, req.id, true);
    const zp = await room.poll(zed.token, room.seq, 0, 0);
    assert.equal(zp.requests.length, 1);
    assert.equal(zp.requests[0].status, 'approved');
    const ap = await room.poll(ana.token, room.seq, 0, 0);
    assert.equal(ap.requests.length, 0, 'others do not see it');
    // Who changed what.
    const h = await room.call('history', zed.token, { member: ana.member.id });
    assert.equal(h.events.length, 1);
    assert.equal(h.events[0].name, 'Ana');
    assert.deepEqual(h.events[0].nodes, ['s1']);
    assert.equal(h.people.length, 3);
    // New codes: the old ones stop working.
    const old = code('viewer');
    room.newCode();
    assert.throws(() => room.join({ code: old, name: 'Q', protocol: 2 }), (e) => e.code === 'code');
  } finally { room.close(); }
});

test('format 9: projects get an empty team; exports drop it', () => {
  const old = { ...V.createProject('Old'), formatVersion: 8 };
  delete old.team;
  const { project, migratedFrom } = V.loadProject(JSON.stringify(old));
  assert.equal(migratedFrom, 8);
  assert.deepEqual(project.team, { people: [], tasks: [], comments: [] });
  const p = project;
  p.team.comments.push({ id: 'c', target: { kind: 'project' }, author: { name: 'A' }, text: 'x', time: 't', replies: [] });
  assert.equal(V.stripForExport(p).team, undefined);
});
