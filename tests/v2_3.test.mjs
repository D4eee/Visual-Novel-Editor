import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../dist/test/vne.mjs';

const engine = V.createEngine();
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

function page() {
  const p = V.createProject('T');
  const s = V.createNode(engine, p, 'core.scene', p.chapters[0].id, 0, 0, 'Page');
  p.nodes[s.id] = s;
  return { p, scene: s.data };
}

test('clip state: speed, trim, fades, gain, off clips', () => {
  const c = { start: 2, trimIn: 1, duration: null, speed: 2, gain: 0.5, fadeIn: 1, fadeOut: 1 };
  assert.ok(near(V.clipLength(c, 11), 5), '(11 - 1) / 2 seconds on the timeline');
  const a = V.clipStateAt(c, 2.5, 11);
  assert.equal(a.active, true);
  assert.ok(near(a.local, 2), 'trim + 0.5 s × speed 2');
  assert.ok(near(a.gain, 0.25), 'half way through the fade-in × gain 0.5');
  assert.ok(near(V.clipStateAt(c, 6.5, 11).gain, 0.25), 'half way through the fade-out');
  assert.equal(V.clipStateAt(c, 7.01, 11).active, false);
  assert.equal(V.clipStateAt({ ...c, enabled: false }, 3, 11).active, false);
  assert.ok(near(V.spanFadeAt({ in: 1, out: 3, fadeIn: 0.5 }, 1.25, 10), 0.5));
  assert.equal(V.spanFadeAt({ in: 1, out: null }, 2, 10), 1);
});

test('player: media clips with speed and gain, sound clips on tracks, mute/solo, ticks', () => {
  const clip = V.createAnimation('A', 4);
  clip.media.push({ id: 'm1', layerId: 'v', start: 0, trimIn: 0, duration: 1 }, { id: 'm2', layerId: 'v', start: 1, trimIn: 3, duration: 1, speed: 1.5, gain: 0.5 });
  clip.audioTracks = [{ id: 'A1', name: 'Music', bus: 'bgm', volume: 0.8 }, { id: 'A2', name: 'Effects', bus: 'sfx', mute: true }];
  clip.audio = [{ id: 's1', trackId: 'A1', assetId: 'snd', start: 0.5, trimIn: 0, duration: 1, fadeIn: 0.5 }, { id: 's2', trackId: 'A2', assetId: 'snd', start: 0, trimIn: 0, duration: 2 }];
  const log = [];
  const ticks = [];
  const player = new V.AnimationPlayer(engine, () => [clip], () => undefined, () => {}, () => {}, {
    play: (id, off, rate) => log.push(`play ${id} ${off.toFixed(2)} ${rate}`),
    stop: (id) => log.push(`stop ${id}`),
    gain: (id, g) => log.push(`gain ${id} ${g.toFixed(2)}`),
    sound: { start: (id, a, off, rate, bus) => log.push(`start ${id} ${bus}`), gain: (id, g) => log.push(`sgain ${id} ${g.toFixed(2)}`), stop: (id) => log.push(`sstop ${id}`) },
  }, undefined, (id, from, to) => ticks.push([from, to]));
  player.play(clip.id);
  assert.deepEqual(ticks[0], [-1, 0], 'a tick at the start so cues at 0 s fire');
  assert.ok(log.includes('play v 0.00 1'));
  player.update(0.75);
  assert.ok(log.includes('start s1 bgm'), 'the sound starts on its track’s bus');
  assert.ok(!log.some((x) => x.startsWith('start s2')), 'muted tracks don’t play');
  assert.ok(log.includes('sgain s1 0.40'), 'half way into the fade-in × track volume 0.8');
  log.length = 0;
  player.update(0.5); // 1.25 s
  const iStop = log.indexOf('stop v'), iPlay = log.indexOf('play v 3.38 1.5');
  assert.ok(iStop >= 0 && iPlay > iStop, 'the first clip stops before the next one of the same element starts');
  assert.ok(log.includes('gain v 0.50'));
  assert.deepEqual(ticks.at(-1), [0.75, 1.25]);
  clip.audioTracks[1].mute = false; clip.audioTracks[1].solo = true;
  assert.deepEqual([...V.audibleTracks(clip)], ['A2'], 'a soloed track silences the others');
  assert.ok(near(V.clipEnd(clip), 4));
  clip.audio[0].duration = 5;
  assert.ok(near(V.clipEnd(clip), 5.5), 'the animation lasts until its last clip');
});

test('time cues and the script schedule', () => {
  const { p, scene } = page();
  const clip = V.createAnimation('Intro', 4);
  clip.autoplay = true;
  scene.animations.push(clip);
  const hero = V.createLayer(engine, p, 'core.shape', 'Hero');
  scene.layers.push(hero);
  const blk = (type, args) => ({ id: V.newId('blk'), type, args });
  const cue = { id: 'st1', x: 0, y: 0, enabled: true, hat: blk('core.atTime', { anim: clip.id, seconds: 1.5 }), body: [blk('core.fadeIn', { layer: hero.id, seconds: 0.5 }), blk('core.wait', { seconds: 1 }), blk('core.glideTo', { layer: hero.id, x: { k: 'lit', v: 100 }, y: { k: 'lit', v: 0 }, seconds: 2 })] };
  const start = { id: 'st2', x: 0, y: 0, enabled: true, hat: blk('core.whenSceneStarts', {}), body: [blk('core.tweenProp', { layer: hero.id, prop: 'x', value: { k: 'lit', v: 1 }, seconds: 2, wait: false }), blk('core.setProp', { layer: hero.id, prop: 'opacity', value: { k: 'lit', v: 1 } }), blk('core.forever', {})] };
  scene.scripts.push(cue, start);
  const hat = engine.blocks.get('core.atTime');
  assert.equal(hat.matches({ type: 'anim.time', animId: clip.id, from: 1.4, to: 1.5 }, cue.hat.args), true);
  assert.equal(hat.matches({ type: 'anim.time', animId: clip.id, from: 1.5, to: 1.6 }, cue.hat.args), false, 'fires once');
  assert.equal(hat.matches({ type: 'anim.time', animId: 'other', from: 1, to: 2 }, cue.hat.args), false);

  const sched = V.scriptSchedule(engine, scene, clip);
  const a = sched.find((x) => x.stackId === 'st1');
  assert.deepEqual(a.blocks.map((b) => [b.type, b.start, b.duration]), [['core.fadeIn', 1.5, 0.5], ['core.wait', 2, 1], ['core.glideTo', 3, 2]]);
  assert.equal(a.layerId, hero.id);
  assert.ok(near(a.end, 5));
  const b = sched.find((x) => x.stackId === 'st2');
  assert.equal(b.start, 0);
  assert.equal(b.blocks[0].waits, false, 'a tween without "wait" runs alongside');
  assert.equal(b.blocks[1].start, 0);
  assert.equal(b.openEnded, true, 'a forever loop ends what the timeline can follow');

  // Dragging: moving the glide later lengthens the wait before it; moving the fade moves the cue.
  const st = structuredClone(cue);
  assert.ok(V.moveScheduledBlock(engine, st, st.body[2].id, 0.5, () => 'w'));
  assert.equal(st.body[1].args.seconds, 1.5);
  assert.ok(V.moveScheduledBlock(engine, st, st.body[0].id, -1, () => 'w'));
  assert.equal(st.hat.args.seconds, 0.5);
  const st2 = structuredClone(start);
  assert.ok(V.moveScheduledBlock(engine, st2, st2.body[1].id, 0.75, () => 'w9'));
  assert.equal(st2.body[1].type, 'core.wait', 'a wait is added when there is none');
  assert.equal(st2.body[1].args.seconds, 0.75);
});

test('sequence edits: cut, ripple delete, ripple / roll trims, slip, slide, speed, crossfade', () => {
  const S = V.seq;
  const len = () => 10;
  const c = V.createAnimation('Edit', 10);
  c.audioTracks = [{ id: 'T', name: 'A1', bus: 'sfx' }];
  c.audio = [
    { id: 'a', trackId: 'T', assetId: 'x', start: 0, trimIn: 0, duration: 2 },
    { id: 'b', trackId: 'T', assetId: 'x', start: 2, trimIn: 1, duration: 2, fadeOut: 0.5 },
    { id: 'c', trackId: 'T', assetId: 'x', start: 5, trimIn: 0, duration: 1 },
  ];
  const get = (id) => c.audio.find((x) => x.id === id);
  // Cut b at 3: b ends at 3, the copy starts at 3 trimmed 1 + 1 s on, and takes the fade-out.
  const nr = S.splitClip(c, 'a:b', 3, len, () => 'b2');
  assert.equal(nr, 'a:b2');
  assert.deepEqual([get('b').duration, get('b2').start, get('b2').trimIn, get('b2').duration, get('b2').fadeOut, get('b').fadeOut], [1, 3, 2, 1, 0.5, undefined]);
  // Ripple delete b: everything after it moves 1 s left.
  S.deleteClips(c, ['a:b'], len, true);
  assert.deepEqual([get('b2').start, get('c').start], [2, 4]);
  // Ripple trim the out point of a to 1.5: later clips follow.
  S.trimEdge(c, 'a:a', 'out', 1.5, len, true);
  assert.deepEqual([get('a').duration, get('b2').start, get('c').start], [1.5, 1.5, 3.5]);
  // Rolling edit between a and b2 to 1.8: a longer, b2 starts later in its file.
  S.rollEdit(c, 'a:a', 'a:b2', 1.8, len);
  assert.ok(near(get('a').duration, 1.8) && near(get('b2').start, 1.8) && near(get('b2').trimIn, 2.3) && near(get('b2').duration, 0.7));
  // Slip a: same place and length, another part of the file.
  S.slipClip(c, 'a:a', 0.5, len);
  assert.ok(near(get('a').trimIn, 0.5) && near(get('a').start, 0));
  // Slide b2 0.2 s later: a gets longer, c is not its neighbour.
  S.slideClip(c, 'a:b2', 0.2, len);
  assert.ok(near(get('b2').start, 2) && near(get('a').duration, 2));
  // Speed 2×: half as long.
  S.setSpeed(c, 'a:c', 2, len);
  assert.ok(near(get('c').duration, 0.5) && get('c').speed === 2);
  // Gaps and closing them.
  const gaps = S.trackGaps(S.seqItems(c, len), 'A:T');
  assert.ok(gaps.length === 1 && near(gaps[0].start, 2.7) && near(gaps[0].end, 3.5));
  S.closeGap(c, 'A:T', gaps[0]);
  assert.ok(near(get('c').start, 2.7));
  // Crossfade a → b2 over 0.4 s: b2 starts earlier using its trimmed part, both fade.
  S.crossfade(c, 'a:a', 'a:b2', 0.4, len);
  assert.ok(near(get('b2').start, 1.6) && get('a').fadeOut === 0.4 && get('b2').fadeIn === 0.4);
  // Cut everything at 1.7 (a and b2 overlap there).
  assert.equal(S.splitAll(c, 1.7, len, (() => { let k = 0; return () => `n${k++}`; })()).length, 2);
  // Q: ripple trim the part of a clip before the playhead.
  const items = S.seqItems(c, len);
  const at = S.itemAt(items, 'A:T', 0.5);
  S.rippleTrimToPlayhead(c, at, 0.5, 'before', len);
  assert.ok(near(get('a').start, 0) && near(get('a').trimIn, 1));
});

test('2.3.1 video edits: what plays when, length, the play block passes its edit', () => {
  const len = (id) => ({ v1: 10, v2: 4, s: 6 })[id];
  const e = {
    video: [{ id: 'a', trackId: 'V1', assetId: 'v1', start: 0, trimIn: 2, duration: 3 }, { id: 'b', trackId: 'V1', assetId: 'v2', start: 4, trimIn: 0, duration: 2, speed: 2, fadeIn: 1 }],
    videoTrack: { volume: 0.5 },
    audioTracks: [{ id: 'A1', name: 'Music', bus: 'bgm' }, { id: 'A2', name: 'FX', bus: 'sfx', mute: true }],
    audio: [{ id: 's1', trackId: 'A1', assetId: 's', start: 1, trimIn: 0, duration: 6 }, { id: 's2', trackId: 'A2', assetId: 's', start: 0, trimIn: 0, duration: 2 }],
  };
  assert.equal(V.hasEdit(e), true);
  assert.equal(V.hasEdit(V.emptyEdit()), false);
  assert.ok(near(V.editLength(e, len), 7), 'ends with its last clip (the sound at 1 + 6)');
  let st = V.editStateAt(e, 1.5, len);
  assert.equal(st.video.clip.id, 'a');
  assert.ok(near(st.video.local, 3.5) && near(st.video.gain, 0.5));
  assert.deepEqual(st.sounds.map((x) => [x.clip.id, x.bus]), [['s1', 'bgm']], 'muted tracks stay silent');
  st = V.editStateAt(e, 3.5, len);
  assert.equal(st.video, null, 'a gap between clips');
  st = V.editStateAt(e, 4.5, len);
  assert.ok(st.video.clip.id === 'b' && near(st.video.local, 1) && near(st.video.gain, 0.25) && st.video.speed === 2);
  const def = engine.blocks.get('core.playMedia');
  assert.ok(def.args.some((a) => a.id === 'edit' && a.type === 'mediaEdit'));
  const calls = [];
  def.run({ scene: { media: (...x) => calls.push(x) } }, { layer: 'vid', edit: e });
  assert.equal(calls[0][2], e);
});
