/**
 * The page timeline as a sequence, modelled on Premiere Pro (2.3):
 * - a track per element (its in/out bar, or its video / sound clips) and audio tracks
 *   with sound clips (music, effects, voices), mute / solo / lock / volume;
 * - the blocks of the page's scripts at the time they run: time cues ("when the animation
 *   reaches … s"), and the blocks after "when the page starts" while their length is known.
 *   Drag them to change the time (the wait before them) or their length;
 * - tools: selection (V), razor (C), ripple (B), rolling (N), slip (Y), slide (U); cut at the
 *   playhead (⌘K), ripple delete (⇧Delete), ripple trim to the playhead (Q / W), J / K / L,
 *   snapping (S), linked selection, fades, clip volume, speed, crossfades, disabled clips;
 * - clicking an element opens its keyframes in the Keyframes panel.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnimationClip, AudioClipItem, Layer, MediaClip, SceneData, ScriptStack } from '@vne/core';
import { newId, createAnimation, DIALOGUE_LAYER, mixerOf } from '@vne/core';
import { clipEnd, clipSpeed, scriptSchedule, moveScheduledBlock, literalNumber, TIME_CUE_BLOCK } from '@vne/runtime';
import type { ScheduledBlock, ScheduledScript } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { usePrefs } from '../state/prefs';
import { sceneOf, updateScene, layerTree, clipOf, addLayer } from './sceneOps';
import { IconButton, Select, Button, cx, shortcut } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu, MenuItem } from '../ui/Menu';
import { Waveform } from './Waveform';
import { fmtTime } from './Timeline';
import { useDock } from '../ui/dock/Dock';
import {
  seqItems, clipItem, withLinked, splitClip, splitAll, deleteClips, trimEdge, rollEdit, slipClip, slideClip, setSpeed, crossfade,
  editPoints, itemAt, rippleTrimToPlayhead, trackGaps, closeGap,
} from './sequenceOps';
import type { SeqItem, SourceLength, ClipRef } from './sequenceOps';

const LEFT = 200;
const ROW = 40;
type Tool = 'select' | 'razor' | 'ripple' | 'roll' | 'slip' | 'slide';
const TOOLS: [Tool, string, string][] = [['select', 'pointer', 'V'], ['razor', 'scissors', 'C'], ['ripple', 'ripple', 'B'], ['roll', 'roll', 'N'], ['slip', 'slip', 'Y'], ['slide', 'slide', 'U']];
const TOOL_KEYS: Record<string, Tool> = { v: 'select', c: 'razor', b: 'ripple', n: 'roll', y: 'slip', u: 'slide' };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const BLOCK_COLORS: Record<string, string> = { events: '#e9a23b', control: '#e0b34a', looks: '#8b6cf0', sound: '#c25fd1', motion: '#4c97ff', game: '#3fb6a8', data: '#ff8c1a', dialogue: '#5cb1d6' };

export function Sequence({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const prefs = usePrefs();
  const dock = useDock();
  const scene = sceneOf(session, nodeId)!;
  const ui = session.sceneUI(nodeId);
  const clip = clipOf(scene, ui.clipId) || null;
  const [pps, setPps] = useState(() => Number(localStorage.getItem('vne.seq.pps')) || 80);
  const [snapOn, setSnapOn] = useState(() => localStorage.getItem('vne.seq.snap') !== '0');
  const [linkedSel, setLinkedSel] = useState(() => localStorage.getItem('vne.seq.linked') !== '0');
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [dropRow, setDropRow] = useState<string | null>(null);
  const [razorX, setRazorX] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const fps = Math.max(1, prefs.fps || 30);
  const tool: Tool = ui.tool || 'select';
  useEffect(() => { localStorage.setItem('vne.seq.pps', String(pps)); }, [pps]);
  useEffect(() => { localStorage.setItem('vne.seq.snap', snapOn ? '1' : '0'); }, [snapOn]);
  useEffect(() => { localStorage.setItem('vne.seq.linked', linkedSel ? '1' : '0'); }, [linkedSel]);
  useEffect(() => { if (!clip && scene.animations[0]) session.setSceneUI(nodeId, { clipId: scene.animations[0].id }); }, [clip, scene.animations.length]);

  // Ctrl/⌘/Alt + wheel zooms time around the pointer.
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  useEffect(() => {
    const el = laneRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      const r = el.getBoundingClientRect();
      if (e.clientX - r.left < LEFT) return;
      e.preventDefault();
      const old = ppsRef.current;
      const next = Math.max(8, Math.min(600, old * Math.exp(-e.deltaY * 0.004)));
      const tAt = (e.clientX - r.left + el.scrollLeft - LEFT) / old;
      setPps(next);
      requestAnimationFrame(() => { el.scrollLeft = Math.max(0, tAt * next + LEFT - (e.clientX - r.left)); });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [!!clip]);

  const elements = useMemo(() => layerTree(scene).filter((r) => r.layer.type !== DIALOGUE_LAYER), [scene.layers]);

  const addClip = () => {
    const c = createAnimation(t('anim.defaultName', { n: scene.animations.length + 1 }), 3);
    if (!scene.animations.length) c.autoplay = true;
    updateScene(session, nodeId, t('anim.add'), (s) => { s.animations.push(c); });
    session.setSceneUI(nodeId, { clipId: c.id, time: 0 });
  };
  if (!clip) {
    return (
      <div className="timeline empty-tl compact">
        <Button icon="plus" onClick={addClip} title={t('timeline.emptyText')}>{t('anim.add')}</Button>
      </div>
    );
  }

  /* ---------------- data ---------------- */
  const assetLen = (assetId: any) => { const d = Number(session.project.assets.find((a) => a.id === assetId)?.meta.duration); return d > 0 ? d : undefined; };
  const layerOf = (id: string) => scene.layers.find((l) => l.id === id);
  const srcLen: SourceLength = (kind, c) => (kind === 'media' ? assetLen(layerOf((c as MediaClip).layerId)?.props.assetId) : assetLen((c as AudioClipItem).assetId));
  const items = seqItems(clip, srcLen);
  const schedule: ScheduledScript[] = scriptSchedule(session.engine, scene, clip);
  const audioTracks = clip.audioTracks || [];
  const spanEnd = clipEnd(clip);
  const end = Math.max(clip.duration, spanEnd, ...items.map((x) => x.end), ...schedule.map((s) => s.end));
  const width = Math.max(600, (end + 2) * pps);
  const sel = new Set(ui.selectedClips || []);
  const selLayers = new Set(ui.selectedLayers);
  const quant = (x: number) => Math.round(x * fps) / fps;
  const setTime = (x: number) => session.setSceneUI(nodeId, { time: Math.max(0, r3(x)) });
  const upd = (label: string, fn: (c: AnimationClip, s: SceneData) => void, mk?: string) => updateScene(session, nodeId, label, (s) => { const c = s.animations.find((a) => a.id === clip.id); if (c) fn(c, s); }, mk);
  const focusRoot = () => rootRef.current?.focus({ preventScroll: true });
  const setSel = (refs: Iterable<string>, layers?: string[]) => session.setSceneUI(nodeId, { selectedClips: [...refs], ...(layers ? { selectedLayers: layers } : {}) });
  const lockedTrack = (track: string) => track.startsWith('A:') ? !!audioTracks.find((x) => x.id === track.slice(2))?.lock : !!layerOf(track.slice(2))?.locked;

  /* ---------------- time & snapping ---------------- */
  const xToTime = (clientX: number) => {
    const r = laneRef.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + laneRef.current!.scrollLeft - LEFT) / pps);
  };
  const snapTargets = (skip: Set<string> = new Set(), withPlayhead = true): number[] => {
    const out = [0, clip.duration];
    if (withPlayhead) out.push(ui.time);
    for (const m of clip.markers || []) out.push(m.t);
    if (clip.workArea) out.push(clip.workArea.start, clip.workArea.end);
    for (const x of items) if (!skip.has(x.ref)) out.push(x.start, x.end);
    for (const [id, sp] of Object.entries(clip.spans || {})) if (!skip.has(`s:${id}`)) { out.push(sp.in); if (sp.out != null) out.push(sp.out); }
    for (const s of schedule) { out.push(s.start); for (const b of s.blocks) if (!skip.has(`b:${b.blockId}`)) out.push(b.start, b.start + b.duration); }
    return out;
  };
  const snap = (x: number, fine: boolean, targets: number[]) => {
    if (fine) return Math.max(0, r3(x));
    if (snapOn) {
      let best = 8 / pps, hit: number | null = null;
      for (const v of targets) { const d = Math.abs(v - x); if (d < best) { best = d; hit = v; } }
      if (hit !== null) return Math.max(0, hit);
    }
    return Math.max(0, quant(x));
  };

  /** A drag that re-applies an edit to the animation as it was when the drag started. */
  const dragEdit = (e: React.PointerEvent, label: string, apply: (c: AnimationClip, s: SceneData, dt: number, ev: PointerEvent, raw: number) => void, opts: { onClick?: () => void; cursor?: string } = {}) => {
    e.preventDefault();
    e.stopPropagation();
    focusRoot();
    const orig = JSON.parse(JSON.stringify(clip)) as AnimationClip;
    const origScripts = JSON.parse(JSON.stringify(scene.scripts)) as ScriptStack[];
    const origSpans = JSON.parse(JSON.stringify(clip.spans || {}));
    const t0 = xToTime(e.clientX);
    const mk = `seq-${Date.now()}`;
    let moved = false;
    if (opts.cursor) document.body.style.cursor = opts.cursor;
    const move = (ev: PointerEvent) => {
      const raw = xToTime(ev.clientX) - t0;
      if (!moved && Math.abs(raw * pps) < 3) return;
      moved = true;
      upd(label, (c, s) => {
        c.media = JSON.parse(JSON.stringify(orig.media));
        c.audio = orig.audio ? JSON.parse(JSON.stringify(orig.audio)) : undefined;
        c.audioTracks = orig.audioTracks ? JSON.parse(JSON.stringify(orig.audioTracks)) : undefined;
        c.tracks = JSON.parse(JSON.stringify(orig.tracks));
        c.spans = Object.keys(origSpans).length ? JSON.parse(JSON.stringify(origSpans)) : undefined;
        c.duration = orig.duration;
        s.scripts = JSON.parse(JSON.stringify(origScripts));
        apply(c, s, raw, ev, raw);
      }, mk);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      if (!moved) opts.onClick?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  /** Grow the animation to hold everything (the timeline ends with its last clip). */
  const fitDuration = (c: AnimationClip) => { const e2 = clipEnd(c); if (e2 > c.duration) c.duration = Math.ceil(e2 * 10) / 10; };

  /* ---------------- selection ---------------- */
  const clickClip = (e: React.PointerEvent | React.MouseEvent, ref: string, layerId?: string) => {
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    let next = new Set(add ? sel : []);
    const group = linkedSel && !e.altKey ? withLinked(clip, [ref]) : [ref];
    if (add && sel.has(ref)) group.forEach((g) => next.delete(g)); else group.forEach((g) => next.add(g));
    setSel(next, layerId ? [layerId] : undefined);
  };

  /* ---------------- clip drags ---------------- */
  const clipDown = (e: React.PointerEvent, it: SeqItem, layerId?: string) => {
    if (e.button !== 0) return;
    if (lockedTrack(it.track)) { clickClip(e, it.ref, layerId); return; }
    const time = snap(xToTime(e.clientX), e.shiftKey && tool !== 'razor', snapTargets());
    if (tool === 'razor') {
      e.preventDefault(); e.stopPropagation();
      upd(t('seq.cut'), (c) => { if (e.shiftKey) splitAll(c, time, srcLen, () => newId('clp')); else { const links = new Map<string, string>(); for (const r of (linkedSel ? withLinked(c, [it.ref]) : [it.ref])) splitClip(c, r, time, srcLen, () => newId('clp'), links); } });
      return;
    }
    if (!sel.has(it.ref)) clickClip(e, it.ref, layerId);
    const moving = sel.has(it.ref) ? [...sel] : (linkedSel ? withLinked(clip, [it.ref]) : [it.ref]);
    if (tool === 'slip') {
      dragEdit(e, t('seq.slip'), (c, _s, dt) => { for (const r of moving.filter((x) => !x.startsWith('s:'))) slipClip(c, r, -dt, srcLen); }, { cursor: 'ew-resize' });
      return;
    }
    if (tool === 'slide') {
      dragEdit(e, t('seq.slide'), (c, _s, dt) => { slideClip(c, it.ref, dt, srcLen); }, { cursor: 'ew-resize' });
      return;
    }
    // Move (Alt: move copies). Audio clips can change track by dragging up or down.
    const dup = e.altKey;
    const skip = new Set(moving);
    const targets = snapTargets(skip);
    const lead = it.start;
    const audioOnly = moving.every((r) => r.startsWith('a:'));
    dragEdit(e, dup ? t('seq.duplicate') : t('seq.move'), (c, s, raw, ev) => {
      let dt = snap(lead + raw, ev.shiftKey, targets) - lead;
      const mins = moving.map((r) => (r.startsWith('s:') ? (c.spans?.[r.slice(2)]?.in ?? 0) : clipItem(c, r)?.start ?? 0));
      dt = Math.max(dt, -Math.min(...mins));
      const rowEl = audioOnly ? (document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => (x as HTMLElement).dataset?.seqRow?.startsWith('A:')) as HTMLElement | undefined) : undefined;
      const toTrack = rowEl?.dataset.seqRow?.slice(2);
      for (const r of moving) {
        if (r.startsWith('s:')) { moveSpan(c, r.slice(2), dt); continue; }
        let x: any = clipItem(c, r);
        if (!x) continue;
        if (dup) {
          const copy = JSON.parse(JSON.stringify(x)); copy.id = newId('clp'); delete copy.linkId;
          if (r.startsWith('m:')) c.media.push(copy); else c.audio!.push(copy);
          x = copy;
        }
        x.start = r3(Math.max(0, x.start + dt));
        if (toTrack && r.startsWith('a:') && moving.length === 1 && !(c.audioTracks || []).find((q) => q.id === toTrack)?.lock) x.trackId = toTrack;
      }
      fitDuration(c);
      void s;
    }, { onClick: () => { clickClip(e, it.ref, layerId); if (layerId && it.kind === 'media') dock.reveal('keyframes'); } });
  };

  /** Move an element's bar with its keys and its media clips (After Effects-style). */
  const moveSpan = (c: AnimationClip, layerId: string, dt: number) => {
    const sp = c.spans?.[layerId] || { in: 0, out: null };
    const out0 = sp.out ?? end;
    const spans = { ...(c.spans || {}) };
    spans[layerId] = { ...sp, in: r3(sp.in + dt), out: sp.out == null && Math.abs(dt) < 1e-6 ? null : r3(out0 + dt) };
    c.spans = spans;
    for (const tr of c.tracks) if (tr.layerId === layerId) for (const k of tr.keyframes) k.t = Math.max(0, r3(k.t + dt));
    for (const m of c.media) if (m.layerId === layerId) m.start = Math.max(0, r3(m.start + dt));
    fitDuration(c);
  };

  const edgeDown = (e: React.PointerEvent, it: SeqItem, edge: 'in' | 'out') => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    const targets = snapTargets(new Set([it.ref]));
    const at0 = edge === 'in' ? it.start : it.end;
    // Rolling: the neighbour that touches this edge.
    const nb = items.find((x) => x.track === it.track && x.ref !== it.ref && (edge === 'out' ? Math.abs(x.start - it.end) < 0.02 : Math.abs(x.end - it.start) < 0.02));
    const label = tool === 'ripple' ? t('seq.rippleTrim') : tool === 'roll' && nb ? t('seq.roll') : t('seq.trim');
    dragEdit(e, label, (c, _s, raw, ev) => {
      const nt = snap(at0 + raw, ev.shiftKey, targets);
      if (tool === 'roll' && nb) { if (edge === 'out') rollEdit(c, it.ref, nb.ref, nt, srcLen); else rollEdit(c, nb.ref, it.ref, nt, srcLen); }
      else {
        const refs = linkedSel ? withLinked(c, [it.ref]) : [it.ref];
        for (const r of refs) trimEdge(c, r, edge, nt, srcLen, tool === 'ripple');
      }
      fitDuration(c);
    }, { cursor: 'ew-resize' });
  };

  /** Fade handles and the volume line of a clip. */
  const fadeDown = (e: React.PointerEvent, it: SeqItem, which: 'fadeIn' | 'fadeOut') => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    const c0 = clipItem(clip, it.ref)!;
    const f0 = Number(c0[which] || 0);
    dragEdit(e, t('seq.fade'), (c, _s, raw) => {
      const x = clipItem(c, it.ref);
      if (!x) return;
      const len = it.end - it.start;
      const v = Math.max(0, Math.min(len, r3(f0 + (which === 'fadeIn' ? raw : -raw))));
      if (v < 0.01) delete x[which]; else x[which] = v;
    }, { cursor: 'ew-resize' });
  };
  const gainDown = (e: React.PointerEvent, it: SeqItem, h: number) => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    e.preventDefault(); e.stopPropagation();
    const c0 = clipItem(clip, it.ref)!;
    const g0 = Number(c0.gain ?? 1);
    const y0 = e.clientY;
    const mk = `gain-${Date.now()}`;
    document.body.style.cursor = 'ns-resize';
    const move = (ev: PointerEvent) => {
      const g = Math.max(0, Math.min(2, r3(g0 - ((ev.clientY - y0) / h) * 2)));
      upd(t('seq.volume'), (c) => { const x = clipItem(c, it.ref); if (x) { if (Math.abs(g - 1) < 0.02) delete x.gain; else x.gain = g; } }, mk);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.cursor = ''; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------------- element bars (in / out points) ---------------- */
  const spanOf = (id: string) => clip.spans?.[id] || null;
  const barDown = (e: React.PointerEvent, layer: Layer) => {
    if (e.button !== 0) return;
    const ref = `s:${layer.id}`;
    if (layer.locked) { setSel([ref], [layer.id]); dock.reveal('keyframes'); return; }
    if (tool === 'razor') {
      e.preventDefault(); e.stopPropagation();
      splitElement(layer, snap(xToTime(e.clientX), false, snapTargets()));
      return;
    }
    if (!sel.has(ref)) setSel([ref], [layer.id]);
    const moving = sel.has(ref) ? [...sel] : [ref];
    const sp = spanOf(layer.id) || { in: 0, out: null };
    const targets = snapTargets(new Set(moving));
    dragEdit(e, t('timeline.moveLayer'), (c, _s, raw, ev) => {
      let dt = snap(sp.in + raw, ev.shiftKey, targets) - sp.in;
      dt = Math.max(dt, -sp.in);
      for (const r of moving) {
        if (r.startsWith('s:')) moveSpan(c, r.slice(2), dt);
        else { const x = clipItem(c, r); if (x) x.start = r3(Math.max(0, x.start + dt)); }
      }
    }, { onClick: () => { setSel([ref], [layer.id]); dock.reveal('keyframes'); } });
  };
  const barEdge = (e: React.PointerEvent, layer: Layer, edge: 'in' | 'out') => {
    if (e.button !== 0 || layer.locked) return;
    const sp = spanOf(layer.id) || { in: 0, out: null };
    const out0 = sp.out ?? end;
    const targets = snapTargets(new Set([`s:${layer.id}`]));
    dragEdit(e, t('timeline.trimLayer'), (c, _s, raw, ev) => {
      const spans = { ...(c.spans || {}) };
      const cur = { ...(spans[layer.id] || { in: 0, out: null }) };
      if (edge === 'in') cur.in = r3(Math.min(snap(sp.in + raw, ev.shiftKey, targets), out0 - 1 / fps));
      else cur.out = r3(Math.max(snap(out0 + raw, ev.shiftKey, targets), sp.in + 1 / fps));
      spans[layer.id] = cur;
      c.spans = spans;
      fitDuration(c);
    }, { cursor: 'ew-resize' });
  };
  const barFade = (e: React.PointerEvent, layer: Layer, which: 'fadeIn' | 'fadeOut') => {
    if (e.button !== 0 || layer.locked) return;
    const sp = spanOf(layer.id) || { in: 0, out: null };
    const f0 = Number((sp as any)[which] || 0);
    const len = (sp.out ?? end) - sp.in;
    dragEdit(e, t('seq.fade'), (c, _s, raw) => {
      const spans = { ...(c.spans || {}) };
      const cur: any = { ...(spans[layer.id] || { in: 0, out: null }) };
      const v = Math.max(0, Math.min(len, r3(f0 + (which === 'fadeIn' ? raw : -raw))));
      if (v < 0.01) delete cur[which]; else cur[which] = v;
      spans[layer.id] = cur;
      c.spans = spans;
    }, { cursor: 'ew-resize' });
  };
  /** Razor on an element: the element is duplicated; the copy takes over from the cut. */
  const splitElement = (layer: Layer, at: number) => {
    const sp = spanOf(layer.id) || { in: 0, out: null };
    const out = sp.out ?? end;
    if (at <= sp.in + 1e-3 || at >= out - 1e-3 || scene.layers.some((l) => l.parentId === layer.id)) { store.toast(t('seq.cantCutElement')); return; }
    const copyId = newId('lyr');
    updateScene(session, nodeId, t('seq.cut'), (s) => {
      const i = s.layers.findIndex((l) => l.id === layer.id);
      const l = s.layers[i];
      const copy = { ...JSON.parse(JSON.stringify(l)), id: copyId, name: `${l.name} 2` };
      s.layers.splice(i + 1, 0, copy);
      for (const c of s.animations) {
        if (c.id !== clip.id) continue;
        for (const tr of [...c.tracks]) if (tr.layerId === layer.id) c.tracks.push({ ...JSON.parse(JSON.stringify(tr)), id: newId('trk'), layerId: copyId });
        for (const m of [...c.media]) if (m.layerId === layer.id) c.media.push({ ...JSON.parse(JSON.stringify(m)), id: newId('clp'), layerId: copyId });
        const spans = { ...(c.spans || {}) };
        spans[layer.id] = { ...sp, out: r3(at) }; delete (spans[layer.id] as any).fadeOut;
        spans[copyId] = { ...sp, in: r3(at), out: sp.out }; delete (spans[copyId] as any).fadeIn;
        c.spans = spans;
      }
    });
  };

  /* ---------------- blocks on the timeline ---------------- */
  const openScript = (stackId: string) => { session.setSceneUI(nodeId, { scriptId: stackId }); dock.reveal('behaviors'); };
  const cueDown = (e: React.PointerEvent, s: ScheduledScript) => {
    if (e.button !== 0) return;
    if (s.hatType !== TIME_CUE_BLOCK) { e.stopPropagation(); return; }
    const targets = snapTargets();
    dragEdit(e, t('seq.moveCue'), (_c, sc, raw, ev) => {
      const st = sc.scripts.find((x) => x.id === s.stackId);
      if (st) st.hat.args.seconds = r3(snap(s.start + raw, ev.shiftKey, targets));
    }, { onClick: () => session.setSceneUI(nodeId, { scriptId: s.stackId }) });
  };
  const blockDown = (e: React.PointerEvent, b: ScheduledBlock, mode: 'move' | 'len') => {
    if (e.button !== 0) return;
    const targets = snapTargets(new Set([`b:${b.blockId}`]));
    if (mode === 'len') {
      if (!b.secondsArg || b.dynamic) return;
      dragEdit(e, t('seq.blockLength'), (_c, sc, raw, ev) => {
        const st = sc.scripts.find((x) => x.id === b.stackId);
        const blk = st?.body.find((x) => x.id === b.blockId);
        if (blk) blk.args[b.secondsArg!] = Math.max(0, r3(snap(b.start + b.duration + raw, ev.shiftKey, targets) - b.start));
      }, { cursor: 'ew-resize' });
      return;
    }
    dragEdit(e, t('seq.moveBlock'), (_c, sc, raw, ev) => {
      const st = sc.scripts.find((x) => x.id === b.stackId);
      if (!st) return;
      const nt = snap(b.start + raw, ev.shiftKey, targets);
      moveScheduledBlock(session.engine, st, b.blockId, nt - b.start, () => newId('blk'));
    }, { onClick: () => session.setSceneUI(nodeId, { scriptId: b.stackId }) });
  };
  const addCue = (at: number, layerId?: string) => {
    const id = newId('stk');
    updateScene(session, nodeId, t('seq.addCue'), (s) => {
      s.scripts.push({ id, x: 40 + s.scripts.length * 24, y: 40 + s.scripts.length * 24, enabled: true, hat: { id: newId('blk'), type: TIME_CUE_BLOCK, args: { anim: clip.id, seconds: r3(at) } }, body: [] });
    });
    session.setSceneUI(nodeId, { scriptId: id, ...(layerId ? { selectedLayers: [layerId] } : {}) });
    dock.reveal('behaviors');
  };
  /** A block's text with its arguments filled in ("Fade in Mika in 0.5 s"). */
  const blockText = (stackId: string, blockId: string, type: string) => {
    const def = session.engine.blocks.get(type);
    if (!def) return type;
    const st = scene.scripts.find((x) => x.id === stackId);
    const b = st ? (st.hat.id === blockId ? st.hat : st.body.find((x) => x.id === blockId)) : undefined;
    const arg = (id: string) => {
      const a = def.args.find((x) => x.id === id);
      const v: any = b?.args[id];
      if (!a) return '';
      if (a.type === 'layer') return layerOf(String(v))?.name || '…';
      if (a.type === 'animation') return scene.animations.find((x) => x.id === v)?.name || '…';
      if (a.type === 'boolean') return (v && typeof v === 'object' ? v.v : v) ? '✓' : '';
      const n = literalNumber(v);
      if (n !== null) return String(n);
      if (typeof v === 'string') return v.length > 12 ? `${v.slice(0, 12)}…` : v;
      if (v && typeof v === 'object' && v.k === 'lit') return String(v.v);
      return '…';
    };
    return t(def.label).replace(/\{(\w+)\}/g, (_m, id) => arg(id)).replace(/\s+/g, ' ').trim();
  };
  const blockColor = (type: string) => BLOCK_COLORS[String(session.engine.blocks.get(type)?.category)] || '#7d8bff';

  /* ---------------- audio tracks ---------------- */
  const buses = mixerOf(session.project).buses;
  const busName = (id: string) => { const k = `seq.bus.${id}`; const v = t(k); return v !== k ? v : buses.find((b) => b.id === id)?.name || id; };
  const addAudioTrack = (bus = 'sfx', name?: string): string => {
    const id = newId('atr');
    upd(t('seq.addAudioTrack'), (c) => { (c.audioTracks ||= []).push({ id, name: name || `A${(c.audioTracks?.length || 0) + 1}`, bus }); });
    return id;
  };
  const setTrack = (id: string, patch: Record<string, any>, label: string, mk?: string) => upd(label, (c) => {
    const tr = c.audioTracks?.find((x) => x.id === id);
    if (!tr) return;
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === false) delete (tr as any)[k]; else (tr as any)[k] = v; }
  }, mk);
  const addSound = (assetId: string, at: number, trackId?: string) => {
    const a = session.project.assets.find((x) => x.id === assetId);
    if (!a || a.kind !== 'audio') return;
    const len = Number(a.meta.duration) > 0 ? Number(a.meta.duration) : 3;
    let tid = trackId;
    upd(t('seq.addSound'), (c) => {
      if (!tid) {
        tid = newId('atr');
        const music = a.tags?.includes('BGM');
        (c.audioTracks ||= []).push({ id: tid, name: `A${(c.audioTracks?.length || 0) + 1}`, bus: music ? 'bgm' : 'sfx' });
      }
      (c.audio ||= []).push({ id: newId('clp'), trackId: tid!, assetId, start: r3(at), trimIn: 0, duration: r3(len) });
      fitDuration(c);
    });
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/x-vne-asset')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const row = (document.elementsFromPoint(e.clientX, e.clientY).find((x) => (x as HTMLElement).dataset?.seqRow) as HTMLElement | undefined)?.dataset.seqRow || 'new';
    if (row !== dropRow) setDropRow(row);
  };
  const onDrop = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData('application/x-vne-asset');
    setDropRow(null);
    if (!id) return;
    e.preventDefault();
    const a = session.project.assets.find((x) => x.id === id);
    if (!a) return;
    const at = snap(xToTime(e.clientX), e.shiftKey, snapTargets());
    const row = (document.elementsFromPoint(e.clientX, e.clientY).find((x) => (x as HTMLElement).dataset?.seqRow) as HTMLElement | undefined)?.dataset.seqRow || '';
    const name = a.name.replace(/\.[^.]+$/, '');
    const { width: W, height: H } = session.project.settings.resolution;
    if (a.kind === 'audio') { addSound(a.id, at, row.startsWith('A:') && !lockedTrack(row) ? row.slice(2) : undefined); return; }
    if (a.kind === 'video') {
      const lid = addLayer(session, nodeId, 'core.video', { assetId: a.id, x: W / 2, y: H / 2, autoplay: false }, name);
      if (lid) upd(t('timeline.addMedia'), (c) => { c.media.push({ id: newId('clp'), layerId: lid, start: r3(at), trimIn: 0, duration: Number(a.meta.duration) > 0 ? r3(Number(a.meta.duration)) : null }); fitDuration(c); });
      return;
    }
    if (a.kind === 'image') {
      const lid = addLayer(session, nodeId, 'core.image', { assetId: a.id, x: W / 2, y: H / 2 }, name);
      if (lid) upd(t('timeline.trimLayer'), (c) => { c.spans = { ...(c.spans || {}), [lid]: { in: r3(at), out: r3(at + 3) } }; fitDuration(c); });
    }
  };

  /* ---------------- clip menus ---------------- */
  const speedPrompt = async (refs: ClipRef[]) => {
    const first = clipItem(clip, refs[0]);
    const v = await store.prompt(t('seq.speed'), t('seq.speedPercent'), String(Math.round(clipSpeed(first || {}) * 100)));
    const n = Number(v);
    if (v === null || !Number.isFinite(n) || n <= 0) return;
    upd(t('seq.speed'), (c) => { for (const r of refs) setSpeed(c, r, n / 100, srcLen); fitDuration(c); });
  };
  const clipMenu = (e: React.MouseEvent, it: SeqItem) => {
    e.preventDefault(); e.stopPropagation();
    if (!sel.has(it.ref)) clickClip(e, it.ref);
    const refs = sel.has(it.ref) ? [...sel].filter((r) => !r.startsWith('s:')) : (linkedSel ? withLinked(clip, [it.ref]) : [it.ref]);
    const c0 = clipItem(clip, it.ref)!;
    const prev = items.find((x) => x.track === it.track && x.ref !== it.ref && Math.abs(x.end - it.start) < 0.02);
    const next = items.find((x) => x.track === it.track && x.ref !== it.ref && Math.abs(x.start - it.end) < 0.02);
    const at = snap(xToTime(e.clientX), false, snapTargets());
    const linked = !!c0.linkId;
    const items2: MenuItem[] = [
      { label: t('seq.cutHere'), icon: 'scissors', hint: shortcut('Mod+K'), onClick: () => upd(t('seq.cut'), (c) => { const links = new Map<string, string>(); for (const r of (linkedSel ? withLinked(c, [it.ref]) : [it.ref])) splitClip(c, r, at, srcLen, () => newId('clp'), links); }) },
      { label: c0.enabled === false ? t('seq.enable') : t('seq.disable'), icon: c0.enabled === false ? 'eye' : 'eyeOff', hint: 'Shift+E', onClick: () => toggleEnabled(refs) },
      { label: `${t('seq.speed')}… (${Math.round(clipSpeed(c0) * 100)}%)`, icon: 'gauge', onClick: () => speedPrompt(refs) },
      { separator: true },
      { label: t('seq.fadeInOut'), icon: 'fade', onClick: () => upd(t('seq.fade'), (c) => { for (const r of refs) { const x = clipItem(c, r); if (x) { x.fadeIn = 0.5; x.fadeOut = 0.5; } } }) },
      ...(prev ? [{ label: t('seq.crossfadeIn'), icon: 'fade', onClick: () => upd(t('seq.crossfade'), (c) => crossfade(c, prev.ref, it.ref, 0.5, srcLen)) }] : []),
      ...(next ? [{ label: t('seq.crossfadeOut'), icon: 'fade', onClick: () => upd(t('seq.crossfade'), (c) => crossfade(c, it.ref, next.ref, 0.5, srcLen)) }] : []),
      ...(c0.gain != null || c0.fadeIn || c0.fadeOut ? [{ label: t('seq.resetVolume'), icon: 'volume', onClick: () => upd(t('seq.volume'), (c) => { for (const r of refs) { const x = clipItem(c, r); if (x) { delete x.gain; delete x.fadeIn; delete x.fadeOut; } } }) }] : []),
      { separator: true },
      ...(refs.length > 1 && !linked ? [{ label: t('seq.link'), icon: 'link', onClick: () => upd(t('seq.link'), (c) => { const id = newId('lnk'); for (const r of refs) { const x = clipItem(c, r); if (x) x.linkId = id; } }) }] : []),
      ...(linked ? [{ label: t('seq.unlink'), icon: 'unlink', onClick: () => upd(t('seq.unlink'), (c) => { for (const r of withLinked(c, refs)) { const x = clipItem(c, r); if (x) delete x.linkId; } }) }] : []),
      { label: t('common.delete'), icon: 'trash', hint: 'Delete', onClick: () => removeSel(false, refs) },
      { label: t('seq.rippleDelete'), icon: 'trash', hint: 'Shift+Delete', danger: true, onClick: () => removeSel(true, refs) },
    ];
    openMenu(e, items2);
  };
  const toggleEnabled = (refs: string[]) => upd(t('seq.enable'), (c) => {
    const xs = refs.map((r) => clipItem(c, r)).filter(Boolean) as any[];
    const off = xs.some((x) => x.enabled !== false);
    for (const x of xs) { if (off) x.enabled = false; else delete x.enabled; }
  });
  const removeSel = (ripple: boolean, refs = [...sel]) => {
    const clipRefs = refs.filter((r) => !r.startsWith('s:'));
    if (!clipRefs.length) return;
    upd(ripple ? t('seq.rippleDelete') : t('common.delete'), (c) => deleteClips(c, clipRefs.filter((r) => !lockedTrack(items.find((x) => x.ref === r)?.track || '')), srcLen, ripple));
    setSel([]);
  };
  const laneMenu = (e: React.MouseEvent, row: string, layer?: Layer) => {
    e.preventDefault();
    const at = snap(xToTime(e.clientX), false, snapTargets());
    const gap = trackGaps(items, row).find((g) => at >= g.start && at <= g.end && items.some((x) => x.track === row && x.start >= g.end - 1e-3));
    const menu: MenuItem[] = [
      { label: t('seq.addCueHere', { time: fmtTime(at) }), icon: 'cue', onClick: () => addCue(at, layer?.id) },
      { label: t('timeline.addMarker'), icon: 'marker', onClick: () => addMarkerAt(at) },
      ...(gap && !lockedTrack(row) ? [{ label: t('seq.closeGap'), icon: 'ripple', onClick: () => upd(t('seq.closeGap'), (c) => closeGap(c, row, gap)) }] : []),
      ...(layer && (layer.type === 'core.audio' || layer.type === 'core.video') ? [{ label: t('timeline.addMedia'), icon: layer.type === 'core.audio' ? 'music' : 'film', onClick: () => upd(t('timeline.addMedia'), (c) => { c.media.push({ id: newId('clp'), layerId: layer.id, start: at, trimIn: 0, duration: assetLen(layer.props.assetId) ? r3(assetLen(layer.props.assetId)!) : null }); fitDuration(c); }) }] : []),
      ...(layer ? [{ separator: true } as MenuItem, { label: t('seq.inToPlayhead'), icon: 'toIn', onClick: () => setSpanAt(layer.id, 'in', ui.time) }, { label: t('seq.outToPlayhead'), icon: 'toOut', onClick: () => setSpanAt(layer.id, 'out', ui.time) }, { label: t('timeline.resetSpan'), icon: 'refresh', disabled: !spanOf(layer.id), onClick: () => upd(t('timeline.resetSpan'), (c) => { if (c.spans) { const s2 = { ...c.spans }; delete s2[layer.id]; c.spans = Object.keys(s2).length ? s2 : undefined; } }) }, { label: t('seq.crossDissolve'), icon: 'fade', onClick: () => upd(t('seq.fade'), (c) => { const s2 = { ...(c.spans || {}) }; s2[layer.id] = { ...(s2[layer.id] || { in: 0, out: null }), fadeIn: 0.5, fadeOut: 0.5 }; c.spans = s2; }) }, { label: t('dock.showKeyframes'), icon: 'keyframe', onClick: () => { session.setSceneUI(nodeId, { selectedLayers: [layer.id] }); dock.reveal('keyframes'); } }] : []),
    ];
    openMenu(e, menu);
  };
  const setSpanAt = (layerId: string, edge: 'in' | 'out', at: number) => upd(t('timeline.trimLayer'), (c) => {
    const spans = { ...(c.spans || {}) };
    const cur = { ...(spans[layerId] || { in: 0, out: null }) };
    if (edge === 'in') cur.in = r3(Math.min(at, (cur.out ?? end) - 1 / fps)); else cur.out = r3(Math.max(at, cur.in + 1 / fps));
    spans[layerId] = cur;
    c.spans = spans;
    fitDuration(c);
  });

  /* ---------------- markers & work area ---------------- */
  const addMarkerAt = (at: number) => {
    if ((clip.markers || []).some((m) => Math.abs(m.t - at) < 1e-3)) return;
    upd(t('timeline.addMarker'), (c) => { c.markers = [...(c.markers || []), { id: newId('mrk'), t: r3(at), label: '' }].sort((a, b) => a.t - b.t); });
  };
  const setWorkArea = (wa: { start: number; end: number } | null) => upd(t('timeline.workArea'), (c) => { c.workArea = wa ? { start: Math.max(0, Math.min(wa.start, wa.end - 1 / fps)), end: Math.max(wa.end, wa.start + 1 / fps) } : null; });

  /* ---------------- scrubbing, marquee ---------------- */
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    focusRoot();
    session.setSceneUI(nodeId, { playing: false, playRate: 1 });
    const targets = snapTargets(new Set(), false);
    setTime(snap(xToTime(e.clientX), e.shiftKey, targets));
    const move = (ev: PointerEvent) => setTime(snap(xToTime(ev.clientX), ev.shiftKey, targets));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const laneDown = (e: React.PointerEvent) => {
    const tg = e.target as HTMLElement;
    if (!tg.classList.contains('seq-lane') && !tg.classList.contains('seq-lanes-bg')) return;
    focusRoot();
    const el = laneRef.current!;
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, l0 = el.scrollLeft, t0 = el.scrollTop;
      document.body.classList.add('panning');
      const move = (ev: PointerEvent) => { el.scrollLeft = l0 - (ev.clientX - sx); el.scrollTop = t0 - (ev.clientY - sy); };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('panning'); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }
    if (e.button !== 0) return;
    if (tool === 'razor') return;
    e.preventDefault();
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    const base = add ? new Set(sel) : new Set<string>();
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      moved = true;
      const r = { x0: Math.min(x0, ev.clientX), y0: Math.min(y0, ev.clientY), x1: Math.max(x0, ev.clientX), y1: Math.max(y0, ev.clientY) };
      setMarquee(r);
      const s2 = new Set(base);
      el.querySelectorAll<HTMLElement>('[data-ref]').forEach((k) => {
        const b = k.getBoundingClientRect();
        if (b.right >= r.x0 && b.left <= r.x1 && b.bottom >= r.y0 && b.top <= r.y1) s2.add(k.dataset.ref!);
      });
      setSel(s2);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setMarquee(null);
      if (!moved) { if (!add) setSel([]); session.setSceneUI(nodeId, { playing: false }); setTime(snap(xToTime(ev.clientX), ev.shiftKey, snapTargets(new Set(), false))); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------------- keyboard (Premiere-style) ---------------- */
  const shuttle = (dir: 1 | -1) => {
    const r = ui.playing ? (ui.playRate || 1) : 0;
    const next = r * dir > 0 ? Math.min(8, Math.abs(r) * 2) * dir : dir;
    session.setSceneUI(nodeId, { playing: true, playRate: next });
  };
  const targetTracks = () => { const tr = new Set(items.filter((x) => sel.has(x.ref)).map((x) => x.track)); return tr.size ? tr : null; };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const frame = 1 / fps;
    const handled = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.code === 'Space') { handled(); session.setSceneUI(nodeId, { playing: !ui.playing, playRate: 1 }); }
    else if (mod && k === 'k') { handled(); const tr = e.shiftKey ? null : targetTracks(); upd(t('seq.cut'), (c) => { splitAll(c, ui.time, srcLen, () => newId('clp'), tr || undefined); }); }
    else if (!mod && !e.altKey && TOOL_KEYS[k] && !e.shiftKey) { handled(); session.setSceneUI(nodeId, { tool: TOOL_KEYS[k] }); }
    else if (!mod && k === 's') { handled(); setSnapOn(!snapOn); }
    else if (!mod && k === 'l') { handled(); shuttle(1); }
    else if (!mod && k === 'j') { handled(); shuttle(-1); }
    else if (!mod && k === 'k') { handled(); session.setSceneUI(nodeId, { playing: false, playRate: 1 }); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { handled(); removeSel(e.shiftKey); }
    else if (!mod && (k === 'q' || k === 'w')) {
      handled();
      const tr = targetTracks();
      upd(t('seq.rippleTrim'), (c) => {
        const its = seqItems(c, srcLen);
        const tracks = tr ? [...tr] : [...new Set(its.map((x) => x.track))];
        for (const track of tracks) { if (lockedTrack(track)) continue; const it = itemAt(its, track, ui.time); if (it) rippleTrimToPlayhead(c, it, ui.time, k === 'q' ? 'before' : 'after', srcLen); }
      });
      if (k === 'q') { const it = items.find((x) => ui.time > x.start && ui.time < x.end && (!tr || tr.has(x.track))); if (it) setTime(it.start); }
    }
    else if (e.shiftKey && k === 'e' && sel.size) { handled(); toggleEnabled([...sel].filter((r) => !r.startsWith('s:'))); }
    else if (mod && k === 'a') { handled(); setSel(items.map((x) => x.ref)); }
    else if (mod && k === 'c' && sel.size) { handled(); copyClips(); }
    else if (mod && k === 'v') { handled(); pasteClips(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      handled();
      const pts = editPoints(items);
      const nx = e.key === 'ArrowDown' ? pts.find((x) => x > ui.time + 1e-3) : [...pts].reverse().find((x) => x < ui.time - 1e-3);
      if (nx !== undefined) setTime(nx);
    }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.altKey && sel.size) {
      handled();
      const d = (e.key === 'ArrowRight' ? 1 : -1) * frame * (e.shiftKey ? 5 : 1);
      upd(t('seq.nudge'), (c) => { for (const r of sel) { if (r.startsWith('s:')) moveSpan(c, r.slice(2), d); else { const x = clipItem(c, r); if (x) x.start = r3(Math.max(0, x.start + d)); } } }, 'nudge');
    }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { handled(); setTime(quant(ui.time) + (e.key === 'ArrowRight' ? 1 : -1) * frame * (e.shiftKey ? 5 : 1)); }
    else if (e.key === 'Home') { handled(); setTime(0); }
    else if (e.key === 'End') { handled(); setTime(end); }
    else if (!mod && k === 'i' && !e.altKey) { handled(); setWorkArea({ start: ui.time, end: Math.max(clip.workArea?.end ?? end, ui.time + frame) }); }
    else if (!mod && k === 'o' && !e.altKey) { handled(); setWorkArea({ start: Math.min(clip.workArea?.start ?? 0, ui.time - frame), end: ui.time }); }
    else if (e.altKey && k === 'x') { handled(); setWorkArea(null); }
    else if (!mod && k === 'm') { handled(); addMarkerAt(ui.time); }
    else if (e.key === '\\') { handled(); zoomFit(); }
    else if (e.key === '=' || e.key === '+') { handled(); setPps(Math.min(600, pps * 1.25)); }
    else if (e.key === '-') { handled(); setPps(Math.max(8, pps / 1.25)); }
  };
  const zoomFit = () => { const w = (laneRef.current?.clientWidth || 800) - LEFT - 24; setPps(Math.max(8, Math.min(600, w / Math.max(1, end)))); if (laneRef.current) laneRef.current.scrollLeft = 0; };
  const copyClips = () => {
    const data = items.filter((x) => sel.has(x.ref)).map((x) => ({ ref: x.ref, track: x.track, item: JSON.parse(JSON.stringify(clipItem(clip, x.ref))) }));
    if (!data.length) return;
    const t0 = Math.min(...data.map((d) => d.item.start));
    store.clipboard = { kind: 'seqClips', data: data.map((d) => ({ ...d, item: { ...d.item, start: d.item.start - t0 } })) };
    store.toast(t('seq.copied', { n: data.length }));
  };
  const pasteClips = () => {
    if (store.clipboard?.kind !== 'seqClips') return;
    const made: string[] = [];
    const links = new Map<string, string>();
    upd(t('seq.paste'), (c) => {
      for (const d of store.clipboard!.data as any[]) {
        const x = { ...d.item, id: newId('clp'), start: r3(ui.time + d.item.start) };
        if (x.linkId) { if (!links.has(x.linkId)) links.set(x.linkId, newId('lnk')); x.linkId = links.get(x.linkId); }
        if (d.ref.startsWith('m:')) { if (!scene.layers.some((l) => l.id === x.layerId)) continue; c.media.push(x); made.push(`m:${x.id}`); }
        else { if (!(c.audioTracks || []).some((q) => q.id === x.trackId)) { (c.audioTracks ||= []).push({ id: x.trackId, name: `A${(c.audioTracks?.length || 0) + 1}`, bus: 'sfx' }); } (c.audio ||= []).push(x); made.push(`a:${x.id}`); }
      }
      fitDuration(c);
    });
    setSel(made);
  };

  /* ---------------- rendering ---------------- */
  const ticks: number[] = [];
  const stepT = pps > 360 ? 1 / fps * Math.max(1, Math.round(fps / 10)) : pps > 200 ? 0.1 : pps > 80 ? 0.5 : pps > 30 ? 1 : pps > 12 ? 5 : 10;
  for (let x = 0; x <= end + 2; x += stepT) ticks.push(r3(x));
  const major = (x: number) => (stepT >= 5 ? Math.abs(x / stepT - Math.round(x / stepT)) < 1e-6 : Math.abs(x - Math.round(x)) < 1e-6);

  const clipBox = (it: SeqItem, opts: { name: string; url: string | null; audio: boolean; layerId?: string }) => {
    const c = clipItem(clip, it.ref)!;
    const w = Math.max(6, (it.end - it.start) * pps);
    const h = ROW - 8;
    const gain = Number(c.gain ?? 1);
    const fi = Number(c.fadeIn || 0) * pps, fo = Number(c.fadeOut || 0) * pps;
    const sp = clipSpeed(c);
    return (
      <div key={it.ref} data-ref={it.ref} className={cx('seq-clip', it.kind, opts.audio && 'sound', sel.has(it.ref) && 'sel', !it.enabled && 'off', c.linkId && 'linked', `tool-${tool}`)}
        style={{ left: it.start * pps, width: w }} onPointerDown={(e) => clipDown(e, it, opts.layerId)} onContextMenu={(e) => clipMenu(e, it)}
        onPointerMove={tool === 'razor' ? (e) => setRazorX(snap(xToTime(e.clientX), false, snapTargets())) : undefined} onPointerLeave={() => setRazorX(null)}
        onDoubleClick={(e) => { e.stopPropagation(); if (opts.layerId) { session.setSceneUI(nodeId, { selectedLayers: [opts.layerId] }); dock.reveal('keyframes'); } }}
        title={`${opts.name} · ${fmtTime(it.start)}–${fmtTime(it.end)}${sp !== 1 ? ` · ${Math.round(sp * 100)}%` : ''}${gain !== 1 ? ` · ${t('seq.volume')} ${Math.round(gain * 100)}%` : ''}`}>
        {opts.audio && prefs.timelineWaveforms !== false && opts.url && <Waveform url={opts.url} trimIn={it.trimIn} duration={(it.end - it.start) * sp} width={w} height={h - 4} />}
        <svg className="seq-fades" width={w} height={h}>
          {fi > 0 && <polygon points={`0,${h} ${Math.min(w, fi)},0 0,0`} />}
          {fo > 0 && <polygon points={`${w},${h} ${Math.max(0, w - fo)},0 ${w},0`} />}
          {opts.audio && <line x1={0} x2={w} y1={(1 - gain / 2) * h} y2={(1 - gain / 2) * h} className="seq-gain" />}
        </svg>
        {opts.audio && <span className="seq-gain-hit" style={{ top: (1 - gain / 2) * h - 4 }} onPointerDown={(e) => gainDown(e, it, h)} title={t('seq.volumeHint')} />}
        <span className="seq-clip-label">{c.linkId && <Icon name="link" size={10} />}{opts.name}{sp !== 1 && <b className="seq-speed">{Math.round(sp * 100)}%</b>}</span>
        <span className="seq-edge in" onPointerDown={(e) => edgeDown(e, it, 'in')} />
        <span className="seq-edge out" onPointerDown={(e) => edgeDown(e, it, 'out')} />
        <span className="seq-fade-h in" style={{ left: Math.min(w - 8, fi) }} onPointerDown={(e) => fadeDown(e, it, 'fadeIn')} title={t('seq.fadeIn')} />
        <span className="seq-fade-h out" style={{ right: Math.min(w - 8, fo) }} onPointerDown={(e) => fadeDown(e, it, 'fadeOut')} title={t('seq.fadeOut')} />
      </div>
    );
  };

  const blocksIn = (rowLayer: string | null) => {
    const out: JSX.Element[] = [];
    const rowIds = new Set(elements.map((x) => x.layer.id));
    for (const s of schedule) {
      const sRow = s.layerId && rowIds.has(s.layerId) ? s.layerId : null;
      if (sRow === rowLayer) {
        out.push(
          <div key={`cue${s.stackId}`} className={cx('seq-cue', s.hatType === TIME_CUE_BLOCK ? 'cue' : 'start', ui.scriptId === s.stackId && 'sel')} style={{ left: s.start * pps }}
            onPointerDown={(e) => cueDown(e, s)} onDoubleClick={(e) => { e.stopPropagation(); openScript(s.stackId); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e, [{ label: t('seq.openScript'), icon: 'script', onClick: () => openScript(s.stackId) }]); }}
            title={`${blockText(s.stackId, scene.scripts.find((x) => x.id === s.stackId)?.hat.id || '', s.hatType)} · ${fmtTime(s.start)}${s.openEnded ? ` · ${t('seq.openEnded')}` : ''}`}>
            <Icon name={s.hatType === TIME_CUE_BLOCK ? 'cue' : 'play'} size={10} />
          </div>,
        );
        if (s.openEnded) out.push(<div key={`oe${s.stackId}`} className="seq-open-end" style={{ left: s.end * pps }} title={t('seq.openEnded')} />);
      }
      for (const b of s.blocks) {
        const bRow = b.layerId && rowIds.has(b.layerId) ? b.layerId : sRow;
        if (bRow !== rowLayer) continue;
        const w = b.duration * pps;
        out.push(
          <div key={`b${b.blockId}`} data-ref={`b:${b.blockId}`} className={cx('seq-blk', w < 6 && 'instant', b.waits && 'waits', b.dynamic && 'dynamic', b.type === 'core.wait' && 'wait', ui.scriptId === b.stackId && 'sel')}
            style={{ left: b.start * pps, width: Math.max(6, w), ['--blk' as any]: blockColor(b.type) }}
            onPointerDown={(e) => blockDown(e, b, 'move')} onDoubleClick={(e) => { e.stopPropagation(); openScript(b.stackId); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e, [{ label: t('seq.openScript'), icon: 'script', onClick: () => openScript(b.stackId) }]); }}
            title={`${blockText(b.stackId, b.blockId, b.type)} · ${fmtTime(b.start)}${b.duration ? ` + ${r3(b.duration)}s` : ''}${b.waits ? '' : ` · ${t('seq.noWait')}`}${b.dynamic ? ` · ${t('seq.dynamic')}` : ''}`}>
            {w > 40 && <span>{blockText(b.stackId, b.blockId, b.type)}</span>}
            {b.secondsArg && !b.dynamic && w >= 6 && <span className="seq-blk-len" onPointerDown={(e) => blockDown(e, b, 'len')} />}
          </div>,
        );
      }
    }
    return out;
  };

  const rows: JSX.Element[] = [];
  // The blocks lane: scripts that don't work on one element.
  rows.push(
    <div key="blocks" className="seq-row blocks-row" data-seq-row="B:">
      <div className="seq-head">
        <Icon name="script" size={13} /><span className="seq-name">{t('seq.blocks')}</span>
        <IconButton icon="cue" size={13} title={t('seq.addCueHint')} onClick={() => addCue(ui.time)} />
      </div>
      <div className="seq-lane" style={{ width }} onPointerDown={laneDown} onContextMenu={(e) => laneMenu(e, 'B:')}>{blocksIn(null)}</div>
    </div>,
  );
  for (const { layer, depth } of elements) {
    const def = session.engine.layerTypes.get(layer.type);
    const media = items.filter((x) => x.track === `L:${layer.id}`);
    const isMedia = layer.type === 'core.audio' || layer.type === 'core.video';
    const sp = spanOf(layer.id);
    const barIn = sp?.in ?? 0, barOut = sp?.out ?? end;
    const keyTimes = [...new Set(clip.tracks.filter((tr) => tr.layerId === layer.id).flatMap((tr) => tr.keyframes.map((k) => k.t)))];
    const url = (() => { const a = session.project.assets.find((x) => x.id === layer.props.assetId); return a ? session.assetUrl(a) : null; })();
    const showBar = !isMedia || !media.length || !!sp;
    const row = `L:${layer.id}`;
    rows.push(
      <div key={layer.id} className={cx('seq-row', selLayers.has(layer.id) && 'active', layer.locked && 'locked', dropRow === row && 'drop')} data-seq-row={row}>
        <div className="seq-head" style={{ paddingLeft: 6 + depth * 12 }} onClick={() => { session.setSceneUI(nodeId, { selectedLayers: [layer.id], selectedClips: [`s:${layer.id}`] }); dock.reveal('keyframes'); }} title={t('seq.elementHint')}>
          <button type="button" className={cx('seq-tbtn', !layer.visible && 'off')} title={t('layer.toggleVisible')} onClick={(e) => { e.stopPropagation(); updateScene(session, nodeId, t('layer.toggleVisible'), (s) => { const l = s.layers.find((x) => x.id === layer.id); if (l) l.visible = !l.visible; }); }}><Icon name={layer.visible ? 'eye' : 'eyeOff'} size={12} /></button>
          <button type="button" className={cx('seq-tbtn', layer.locked && 'on')} title={t('layer.toggleLock')} onClick={(e) => { e.stopPropagation(); updateScene(session, nodeId, t('layer.toggleLock'), (s) => { const l = s.layers.find((x) => x.id === layer.id); if (l) l.locked = !l.locked; }); }}><Icon name={layer.locked ? 'lock' : 'unlock'} size={12} /></button>
          <Icon name={def?.icon || 'layers'} size={12} className="seq-ticon" />
          <span className="seq-name">{layer.name}</span>
          {keyTimes.length > 0 && <Icon name="keyframe" size={10} className="seq-haskeys" />}
        </div>
        <div className="seq-lane" style={{ width }} onPointerDown={laneDown} onContextMenu={(e) => laneMenu(e, row, layer)}>
          {showBar && (
            <div data-ref={`s:${layer.id}`} className={cx('seq-bar', sel.has(`s:${layer.id}`) && 'sel', sp && 'trimmed', isMedia && media.length > 0 && 'thin', `tool-${tool}`)}
              style={{ left: barIn * pps, width: Math.max(6, (barOut - barIn) * pps) }} onPointerDown={(e) => barDown(e, layer)} onContextMenu={(e) => { e.stopPropagation(); laneMenu(e, row, layer); }}
              onPointerMove={tool === 'razor' ? (e) => setRazorX(snap(xToTime(e.clientX), false, snapTargets())) : undefined} onPointerLeave={() => setRazorX(null)}
              title={`${layer.name} · ${t('timeline.in')} ${fmtTime(barIn)} · ${t('timeline.out')} ${fmtTime(barOut)}`}>
              <svg className="seq-fades" width={Math.max(6, (barOut - barIn) * pps)} height={isMedia && media.length ? 8 : ROW - 18}>
                {(sp?.fadeIn || 0) > 0 && <polygon points={`0,${ROW} ${sp!.fadeIn! * pps},0 0,0`} />}
                {(sp?.fadeOut || 0) > 0 && <polygon points={`${(barOut - barIn) * pps},${ROW} ${(barOut - barIn - sp!.fadeOut!) * pps},0 ${(barOut - barIn) * pps},0`} />}
              </svg>
              {!(isMedia && media.length) && <span className="seq-clip-label">{layer.name}</span>}
              {keyTimes.map((x) => <span key={x} className="seq-key" style={{ left: (x - barIn) * pps }} />)}
              <span className="seq-edge in" onPointerDown={(e) => barEdge(e, layer, 'in')} />
              <span className="seq-edge out" onPointerDown={(e) => barEdge(e, layer, 'out')} />
              {!(isMedia && media.length) && <>
                <span className="seq-fade-h in" style={{ left: Math.min((barOut - barIn) * pps - 8, (sp?.fadeIn || 0) * pps) }} onPointerDown={(e) => barFade(e, layer, 'fadeIn')} title={t('seq.fadeIn')} />
                <span className="seq-fade-h out" style={{ right: Math.min((barOut - barIn) * pps - 8, (sp?.fadeOut || 0) * pps) }} onPointerDown={(e) => barFade(e, layer, 'fadeOut')} title={t('seq.fadeOut')} />
              </>}
            </div>
          )}
          {media.map((it) => clipBox(it, { name: session.project.assets.find((a) => a.id === layer.props.assetId)?.name || layer.name, url, audio: layer.type === 'core.audio', layerId: layer.id }))}
          {blocksIn(layer.id)}
        </div>
      </div>,
    );
  }
  for (const tr of audioTracks) {
    const row = `A:${tr.id}`;
    const its = items.filter((x) => x.track === row);
    rows.push(
      <div key={tr.id} className={cx('seq-row audio-row', tr.lock && 'locked', tr.mute && 'muted', dropRow === row && 'drop')} data-seq-row={row}>
        <div className="seq-head" onContextMenu={(e) => { e.preventDefault(); openMenu(e, [
          { label: t('common.rename'), icon: 'text', onClick: async () => { const v = await store.prompt(t('common.rename'), t('common.name'), tr.name); if (v) setTrack(tr.id, { name: v }, t('common.rename')); } },
          { header: true, label: t('seq.bus') },
          ...buses.map((b) => ({ label: busName(b.id), checked: tr.bus === b.id, onClick: () => setTrack(tr.id, { bus: b.id }, t('seq.bus')) })),
          { separator: true },
          { label: t('seq.deleteTrack'), icon: 'trash', danger: true, onClick: () => upd(t('seq.deleteTrack'), (c) => { c.audioTracks = (c.audioTracks || []).filter((x) => x.id !== tr.id); c.audio = (c.audio || []).filter((x) => x.trackId !== tr.id); }) },
        ]); }}>
          <Icon name="music" size={12} className="seq-ticon" />
          <span className="seq-name" onDoubleClick={async () => { const v = await store.prompt(t('common.rename'), t('common.name'), tr.name); if (v) setTrack(tr.id, { name: v }, t('common.rename')); }} title={`${tr.name} · ${busName(tr.bus)}`}>{tr.name}</span>
          <button type="button" className="seq-bus" title={t('seq.bus')} onClick={(e) => openMenu(e, buses.map((b) => ({ label: busName(b.id), checked: tr.bus === b.id, onClick: () => setTrack(tr.id, { bus: b.id }, t('seq.bus')) })))}>{busName(tr.bus)}</button>
          <button type="button" className={cx('seq-tbtn txt', tr.mute && 'on warn')} title={t('seq.mute')} onClick={() => setTrack(tr.id, { mute: !tr.mute }, t('seq.mute'))}>M</button>
          <button type="button" className={cx('seq-tbtn txt', tr.solo && 'on')} title={t('seq.solo')} onClick={() => setTrack(tr.id, { solo: !tr.solo }, t('seq.solo'))}>S</button>
          <button type="button" className={cx('seq-tbtn', tr.lock && 'on')} title={t('seq.lockTrack')} onClick={() => setTrack(tr.id, { lock: !tr.lock }, t('seq.lockTrack'))}><Icon name={tr.lock ? 'lock' : 'unlock'} size={11} /></button>
          <input type="range" className="seq-vol" min={0} max={2} step={0.05} value={tr.volume ?? 1} title={`${t('seq.trackVolume')} ${Math.round((tr.volume ?? 1) * 100)}%`} aria-label={t('seq.trackVolume')}
            onChange={(e) => setTrack(tr.id, { volume: Math.abs(Number(e.target.value) - 1) < 0.01 ? undefined : Number(e.target.value) }, t('seq.trackVolume'), `vol-${tr.id}`)} />
        </div>
        <div className="seq-lane" style={{ width }} onPointerDown={laneDown} onContextMenu={(e) => laneMenu(e, row)}>
          {its.map((it) => { const a = clipItem(clip, it.ref) as AudioClipItem; const asset = session.project.assets.find((x) => x.id === a.assetId); return clipBox(it, { name: a.name || asset?.name || '?', url: asset ? session.assetUrl(asset) : null, audio: true }); })}
          {!its.length && <span className="seq-lane-hint">{t('seq.dropSound')}</span>}
        </div>
      </div>,
    );
  }
  rows.push(
    <div key="add" className={cx('seq-row add-row', dropRow === 'new' && 'drop')} data-seq-row="new">
      <div className="seq-head"><Button small kind="ghost" icon="plus" onClick={() => addAudioTrack()}>{t('seq.addAudioTrack')}</Button></div>
      <div className="seq-lane" style={{ width }}><span className="seq-lane-hint">{t('seq.dropHint')}</span></div>
    </div>,
  );

  return (
    <div className={cx('timeline seq', `tool-${tool}`)} tabIndex={0} ref={rootRef} onKeyDown={onKeyDown}>
      <div className="tl-head">
        <Select value={clip.id} options={scene.animations.map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => session.setSceneUI(nodeId, { clipId: v, time: 0, playing: false, selectedKeys: [], selectedClips: [] })} title={t('anim.clip')} />
        <IconButton icon="plus" size={14} title={t('anim.add')} onClick={addClip} />
        <IconButton icon="more" size={14} title={t('common.more')} onClick={(e) => openMenu(e, [
          { label: t('anim.autoplay'), checked: clip.autoplay, hint: t('anim.autoplayHint'), onClick: () => upd(t('anim.edit'), (c) => { c.autoplay = !c.autoplay; }) },
          { label: t('anim.loop'), checked: clip.loop, onClick: () => upd(t('anim.edit'), (c) => { c.loop = !c.loop; }) },
          { label: `${t('anim.duration')}… (${r3(clip.duration)}s)`, icon: 'clock', onClick: async () => { const v = await store.prompt(t('anim.duration'), 's', String(clip.duration)); const n = Number(v); if (v !== null && n > 0) upd(t('anim.edit'), (c) => { c.duration = n; }); } },
          { separator: true },
          { label: t('common.rename'), icon: 'text', onClick: async () => { const v = await store.prompt(t('common.rename'), t('common.name'), clip.name); if (v) upd(t('common.rename'), (c) => { c.name = v; }); } },
          { label: t('common.duplicate'), icon: 'duplicate', onClick: () => { const copy = JSON.parse(JSON.stringify(clip)); copy.id = newId('anm'); copy.name = `${clip.name} ${t('common.copySuffix')}`; copy.autoplay = false; updateScene(session, nodeId, t('anim.add'), (s) => { s.animations.push(copy); }); session.setSceneUI(nodeId, { clipId: copy.id }); } },
          { separator: true },
          { label: t('common.delete'), icon: 'trash', danger: true, onClick: async () => { if (!(await store.confirm(t('anim.deleteTitle'), t('anim.deleteMessage', { name: clip.name }), t('common.delete'), true))) return; updateScene(session, nodeId, t('anim.delete'), (s) => { s.animations = s.animations.filter((a) => a.id !== clip.id); }); session.setSceneUI(nodeId, { clipId: null }); } },
        ])} />
        {clip.autoplay && <span className="seq-chip" title={t('anim.autoplayHint')}>{t('seq.autoplayChip')}</span>}
        <span className="sep" />
        <IconButton icon="skipBack" size={15} title={`${t('timeline.toStart')} (Home)`} onClick={() => { session.setSceneUI(nodeId, { playing: false, playRate: 1 }); setTime(clip.workArea?.start ?? 0); }} />
        <IconButton icon="stepBack" size={15} title={`${t('timeline.prevFrame')} (←)`} onClick={() => setTime(quant(ui.time) - 1 / fps)} />
        <IconButton icon={ui.playing ? 'pause' : 'play'} size={15} title={`${ui.playing ? t('timeline.pause') : t('timeline.play')} (Space · J K L)`} active={ui.playing} onClick={() => session.setSceneUI(nodeId, { playing: !ui.playing, playRate: 1 })} />
        <IconButton icon="stepForward" size={15} title={`${t('timeline.nextFrame')} (→)`} onClick={() => setTime(quant(ui.time) + 1 / fps)} />
        <IconButton icon="skipForward" size={15} title={`${t('seq.toEnd')} (End)`} onClick={() => setTime(end)} />
        <span className="tl-time" title={t('prefs.timeDisplay')}>{fmtTime(ui.time)}{ui.playing && (ui.playRate || 1) !== 1 && <b className="seq-rate">{ui.playRate}×</b>}</span>
        <span className="sep" />
        <div className="seg seq-tools" role="toolbar" aria-label={t('seq.tools')}>
          {TOOLS.map(([id, icon, key]) => (
            <button key={id} type="button" className={cx('seg-btn', tool === id && 'active')} title={`${t(`seq.tool.${id}`)} (${key}) — ${t(`seq.tool.${id}Hint`)}`} onClick={() => session.setSceneUI(nodeId, { tool: id })}><Icon name={icon} size={13} /></button>
          ))}
        </div>
        <IconButton icon="magnet" size={14} active={snapOn} title={`${t('seq.snap')} (S)`} onClick={() => setSnapOn(!snapOn)} />
        <IconButton icon="link" size={14} active={linkedSel} title={t('seq.linkedSelection')} onClick={() => setLinkedSel(!linkedSel)} />
        <span className="grow" />
        <IconButton icon="marker" size={14} title={`${t('timeline.addMarker')} (M)`} onClick={() => addMarkerAt(ui.time)} />
        <IconButton icon="workArea" size={14} active={!!clip.workArea} title={`${t('seq.inOut')} (I / O · Alt+X)`} onClick={() => setWorkArea(clip.workArea ? null : { start: 0, end: Math.max(0.1, end) })} />
        <IconButton icon="keyboard" size={14} title={t('timeline.shortcutsHint')} onClick={(e) => openMenu(e, SEQ_SHORTCUTS.map(([k, l]) => ({ label: t(l), hint: k, onClick: () => {} })))} />
        <IconButton icon="fitWidth" size={14} title={`${t('seq.zoomFit')} (\\)`} onClick={zoomFit} />
        <input type="range" min={8} max={600} value={pps} onChange={(e) => setPps(Number(e.target.value))} aria-label={t('timeline.zoom')} title={`${t('timeline.zoom')} (Ctrl/⌘ + wheel)`} className="tl-zoom" />
      </div>
      <div className="tl-body seq-body" ref={laneRef} onDragOver={onDragOver} onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropRow(null); }} onDrop={onDrop}>
        <div className="tl-inner" style={{ width: LEFT + width }}>
          <div className="tl-ruler-row seq-ruler-row">
            <div className="tl-left tl-corner seq-corner">{t('seq.tracks')}</div>
            <div className="tl-ruler" style={{ width }} onPointerDown={scrub}>
              {ticks.map((x) => <div key={x} className={cx('tick', major(x) && 'major')} style={{ left: x * pps }}>{major(x) ? (prefs.timeDisplay === 'frames' ? fmtTime(x) : `${x}s`) : ''}</div>)}
              <div className="tl-end" style={{ left: clip.duration * pps }} title={t('anim.duration')} />
              {clip.workArea && <div className="tl-workarea" style={{ left: clip.workArea.start * pps, width: Math.max(4, (clip.workArea.end - clip.workArea.start) * pps) }} title={t('seq.inOut')} />}
              {(clip.markers || []).map((m) => (
                <div key={m.id} className="tl-marker" style={{ left: m.t * pps }} onPointerDown={(e) => { e.stopPropagation(); setTime(m.t); }}
                  onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e, [{ label: t('common.delete'), icon: 'trash', danger: true, onClick: () => upd(t('timeline.deleteMarker'), (c) => { c.markers = (c.markers || []).filter((x) => x.id !== m.id); }) }]); }}
                  title={`${m.label || t('timeline.marker')} · ${fmtTime(m.t)}`}>{m.label && <span className="tl-marker-label">{m.label}</span>}</div>
              ))}
            </div>
          </div>
          {rows}
          <div className="seq-lanes-bg" style={{ left: LEFT, width }} onPointerDown={laneDown} />
          {(clip.markers || []).map((m) => <div key={m.id} className="tl-marker-line" style={{ left: LEFT + m.t * pps }} />)}
          {razorX !== null && tool === 'razor' && <div className="seq-razor-line" style={{ left: LEFT + razorX * pps }} />}
          <div className="tl-playhead" style={{ left: LEFT + ui.time * pps }} />
        </div>
        {marquee && <div className="tl-marquee" style={{ left: marquee.x0, top: marquee.y0, width: marquee.x1 - marquee.x0, height: marquee.y1 - marquee.y0 }} />}
      </div>
    </div>
  );
}

const SEQ_SHORTCUTS: [string, string][] = [
  ['V / C / B / N / Y / U', 'seq.sc.tools'], ['Space', 'timeline.sc.play'], ['J / K / L', 'seq.sc.shuttle'], ['← / →', 'timeline.sc.frame'],
  ['↑ / ↓', 'seq.sc.edits'], ['⌘K / Ctrl+K', 'seq.sc.cut'], ['⇧⌘K', 'seq.sc.cutAll'], ['Q / W', 'seq.sc.rippleTrim'],
  ['Delete / ⇧Delete', 'seq.sc.delete'], ['Alt+drag', 'seq.sc.duplicate'], ['Alt+← / →', 'seq.sc.nudge'], ['Shift+E', 'seq.sc.enable'],
  ['I / O / Alt+X', 'seq.sc.inout'], ['M', 'timeline.sc.marker'], ['S', 'seq.sc.snap'], ['\\', 'seq.sc.fit'], ['Shift+drag', 'timeline.sc.fine'],
];

