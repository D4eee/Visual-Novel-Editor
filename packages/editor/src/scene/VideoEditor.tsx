/**
 * The video editor of a "play" block (2.3.1). Double-click a block that plays a video:
 * this window edits the block's own cut, like Premiere Pro — video clips on one track
 * (from any video file), sound clips on audio tracks (mixer bus, mute, solo, lock,
 * volume), with the razor, ripple, rolling, slip and slide tools, fades, clip volume,
 * speed, crossfades, links, J / K / L and a preview monitor. Other elements are animated
 * with their own blocks and keyframes, so they don't appear here.
 */
import { useEffect, useRef, useState } from 'react';
import type { AnimationClip, AudioClipItem, Block, MediaEdit, ScriptStack } from '@vne/core';
import { newId, mixerOf } from '@vne/core';
import { clipSpeed, editLength, editStateAt, emptyEdit, VIDEO_TRACK } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { usePrefs } from '../state/prefs';
import { updateScene } from './sceneOps';
import { IconButton, Button, cx, shortcut } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { openMenu, MenuItem } from '../ui/Menu';
import { Waveform } from './Waveform';
import { fmtTime } from './Timeline';
import {
  seqItems, clipItem, withLinked, splitClip, splitAll, deleteClips, trimEdge, rollEdit, slipClip, slideClip, setSpeed, crossfade,
  editPoints, itemAt, rippleTrimToPlayhead, trackGaps, closeGap,
} from './sequenceOps';
import type { SeqItem, SourceLength, ClipRef } from './sequenceOps';

const LEFT = 190;
const ROW = 46;
type Tool = 'select' | 'razor' | 'ripple' | 'roll' | 'slip' | 'slide';
const TOOLS: [Tool, string, string][] = [['select', 'pointer', 'V'], ['razor', 'scissors', 'C'], ['ripple', 'ripple', 'B'], ['roll', 'roll', 'N'], ['slip', 'slip', 'Y'], ['slide', 'slide', 'U']];
const TOOL_KEYS: Record<string, Tool> = { v: 'select', c: 'razor', b: 'ripple', n: 'roll', y: 'slip', u: 'slide' };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const V_ROW = `L:${VIDEO_TRACK}`;

/** A block anywhere in a page's scripts (stacks, C-block bodies, else branches). */
export function findBlock(stacks: ScriptStack[], id: string): Block | null {
  const walk = (list: Block[] | undefined): Block | null => {
    for (const b of list || []) { if (b.id === id) return b; const x = walk(b.body) || walk(b.else); if (x) return x; }
    return null;
  };
  for (const s of stacks) { if (s.hat?.id === id) return s.hat; const x = walk(s.body); if (x) return x; }
  return null;
}

/** The edit as an animation-shaped object, so the shared editing operations work on it. */
function toClip(e: MediaEdit): AnimationClip {
  return {
    id: 'edit', name: '', duration: 0, loop: false, autoplay: false, tracks: [], markers: e.markers || [],
    media: (e.video || []).map((v) => ({ ...(v as any), layerId: VIDEO_TRACK })),
    audio: e.audio || [], audioTracks: e.audioTracks || [],
  } as any;
}
function fromClip(c: AnimationClip, prev: MediaEdit): MediaEdit {
  return {
    ...prev,
    video: c.media.map((m: any) => { const { layerId, ...v } = m; void layerId; return { ...v, trackId: VIDEO_TRACK }; }),
    audio: c.audio || [], audioTracks: c.audioTracks || [], markers: c.markers?.length ? c.markers : undefined,
  };
}

export function VideoEditor({ session, hostId, node, blockId, onClose }: { session: ProjectSession; hostId: string; node: string; blockId: string; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const prefs = usePrefs();
  const n = session.project.nodes[node];
  const scripts: ScriptStack[] = (n?.data as any)?.scripts || [];
  const block = findBlock(scripts, blockId);
  const layerId = typeof block?.args.layer === 'string' ? (block!.args.layer as string) : '';
  const layer = Object.values(session.project.nodes).map((x: any) => x.data?.layers?.find((l: any) => l.id === layerId)).find(Boolean)
    || (session.project.nodes[hostId]?.data as any)?.layers?.find((l: any) => l.id === layerId);
  const edit: MediaEdit = block?.args.edit && typeof block.args.edit === 'object' ? (block.args.edit as any) : emptyEdit();
  const clip = toClip(edit);
  const [time, setTimeRaw] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [tool, setTool] = useState<Tool>('select');
  const [sel, setSelState] = useState<Set<string>>(new Set());
  const [pps, setPps] = useState(() => Number(localStorage.getItem('vne.vedit.pps')) || 60);
  const [snapOn, setSnapOn] = useState(() => localStorage.getItem('vne.seq.snap') !== '0');
  const [linkedSel, setLinkedSel] = useState(() => localStorage.getItem('vne.seq.linked') !== '0');
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [dropRow, setDropRow] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const monitorRef = useRef<HTMLVideoElement>(null);
  const sounds = useRef(new Map<string, HTMLAudioElement>());
  const timeRef = useRef(0);
  timeRef.current = time;
  const fps = Math.max(1, prefs.fps || 30);
  useEffect(() => { localStorage.setItem('vne.vedit.pps', String(pps)); }, [pps]);
  useEffect(() => { localStorage.setItem('vne.seq.snap', snapOn ? '1' : '0'); }, [snapOn]);
  useEffect(() => { localStorage.setItem('vne.seq.linked', linkedSel ? '1' : '0'); }, [linkedSel]);
  useEffect(() => { requestAnimationFrame(() => rootRef.current?.focus({ preventScroll: true })); }, []);

  /* ---------------- data ---------------- */
  const assetLen = (id: any) => { const d = Number(session.project.assets.find((a) => a.id === id)?.meta.duration); return d > 0 ? d : undefined; };
  const srcLen: SourceLength = (_kind, c: any) => assetLen(c.assetId);
  const items = seqItems(clip, srcLen);
  const end = Math.max(editLength(edit, assetLen), 1);
  const width = Math.max(600, (end + 3) * pps);
  const audioTracks = clip.audioTracks || [];
  const quant = (x: number) => Math.round(x * fps) / fps;
  const setTime = (x: number) => setTimeRaw(Math.max(0, r3(x)));
  const setSel = (refs: Iterable<string>) => setSelState(new Set(refs));
  const assetUrl = (id: string) => { const a = session.project.assets.find((x) => x.id === id); return a ? session.assetUrl(a) : null; };
  const assetName = (id: string) => session.project.assets.find((x) => x.id === id)?.name || '?';
  const lockedTrack = (track: string) => (track === V_ROW ? !!edit.videoTrack?.lock : !!audioTracks.find((x) => x.id === track.slice(2))?.lock);

  /** Change the block's edit (undoable; drags merge with `mk`). */
  const upd = (label: string, fn: (c: AnimationClip, e: MediaEdit) => void, mk?: string) => updateScene(session, node, label, (s) => {
    const b = findBlock(s.scripts, blockId);
    if (!b) return;
    const prev: MediaEdit = b.args.edit && typeof b.args.edit === 'object' ? JSON.parse(JSON.stringify(b.args.edit)) : emptyEdit();
    const c = toClip(prev);
    fn(c, prev);
    b.args.edit = fromClip(c, prev) as any;
  }, mk);

  /* ---------------- playback ---------------- */
  useEffect(() => {
    if (!playing) { stopSounds(); monitorRef.current?.pause(); return; }
    let raf = 0;
    let last = performance.now();
    if (rate > 0 && timeRef.current >= end - 1e-3) setTime(0);
    const step = (now: number) => {
      let tm = timeRef.current + ((now - last) / 1000) * rate;
      last = now;
      if (tm >= end) { tm = end; setPlaying(false); setRate(1); }
      if (tm <= 0 && rate < 0) { tm = 0; setPlaying(false); setRate(1); }
      timeRef.current = tm;
      setTimeRaw(tm);
      syncSounds(tm, true);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); stopSounds(); };
  }, [playing, rate]);
  useEffect(() => () => stopSounds(), []);
  const stopSounds = () => { for (const a of sounds.current.values()) a.pause(); sounds.current.clear(); };
  const syncSounds = (tm: number, run: boolean) => {
    const audible = run && rate > 0 && rate <= 4;
    const st = editStateAt(edit, tm, assetLen);
    const want = new Map(audible ? st.sounds.map((x) => [x.clip.id, x]) : []);
    for (const [id, a] of sounds.current) if (!want.has(id)) { a.pause(); sounds.current.delete(id); }
    for (const [id, x] of want) {
      let a = sounds.current.get(id);
      if (!a) {
        const u = assetUrl(x.clip.assetId);
        if (!u) continue;
        a = new Audio(u);
        try { a.currentTime = x.local; } catch { /* ignore */ }
        a.play().catch(() => {});
        sounds.current.set(id, a);
      }
      try { a.playbackRate = x.speed * rate; } catch { /* ignore */ }
      a.volume = Math.max(0, Math.min(1, x.gain));
    }
  };
  // The monitor shows the video clip at the playhead (and plays its sound while playing).
  const st = editStateAt(edit, time, assetLen);
  useEffect(() => {
    const v = monitorRef.current;
    if (!v) return;
    const cur = st.video;
    if (!cur) { v.pause(); return; }
    const u = assetUrl(cur.clip.assetId);
    if (u && v.dataset.src !== u) { v.dataset.src = u; v.src = u; }
    const run = playing && rate > 0 && rate <= 4;
    v.muted = !run;
    v.volume = Math.max(0, Math.min(1, cur.gain));
    try { v.playbackRate = cur.speed * (run ? rate : 1); } catch { /* ignore */ }
    if (run) {
      if (v.paused) v.play().catch(() => {});
      if (!v.seeking && Math.abs(v.currentTime - cur.local) > 0.3) try { v.currentTime = cur.local; } catch { /* ignore */ }
    } else {
      if (!v.paused) v.pause();
      if (!v.seeking && Math.abs(v.currentTime - cur.local) > 0.03) try { v.currentTime = Math.max(0.001, cur.local); } catch { /* ignore */ }
    }
  });

  if (!block || !n) {
    return <Modal title={t('vedit.title')} onClose={onClose}><p className="muted">{t('vedit.missing')}</p></Modal>;
  }

  /* ---------------- snapping ---------------- */
  const xToTime = (clientX: number) => {
    const r = laneRef.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + laneRef.current!.scrollLeft - LEFT) / pps);
  };
  const snapTargets = (skip: Set<string> = new Set(), withPlayhead = true) => {
    const out = [0];
    if (withPlayhead) out.push(time);
    for (const m of clip.markers || []) out.push(m.t);
    for (const x of items) if (!skip.has(x.ref)) out.push(x.start, x.end);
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

  /** A drag that re-applies an edit to the cut as it was when the drag started. */
  const dragEdit = (e: React.PointerEvent, label: string, apply: (c: AnimationClip, dt: number, ev: PointerEvent) => void, opts: { onClick?: () => void; cursor?: string } = {}) => {
    e.preventDefault();
    e.stopPropagation();
    rootRef.current?.focus({ preventScroll: true });
    const orig = JSON.parse(JSON.stringify(clip)) as AnimationClip;
    const t0 = xToTime(e.clientX);
    const mk = `vedit-${Date.now()}`;
    let moved = false;
    if (opts.cursor) document.body.style.cursor = opts.cursor;
    const move = (ev: PointerEvent) => {
      const raw = xToTime(ev.clientX) - t0;
      if (!moved && Math.abs(raw * pps) < 3) return;
      moved = true;
      upd(label, (c) => {
        c.media = JSON.parse(JSON.stringify(orig.media));
        c.audio = JSON.parse(JSON.stringify(orig.audio || []));
        c.audioTracks = JSON.parse(JSON.stringify(orig.audioTracks || []));
        apply(c, raw, ev);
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

  /* ---------------- clips ---------------- */
  const clickClip = (e: React.PointerEvent | React.MouseEvent, ref: string) => {
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    const next = new Set(add ? sel : []);
    const group = linkedSel && !e.altKey ? withLinked(clip, [ref]) : [ref];
    if (add && sel.has(ref)) group.forEach((g) => next.delete(g)); else group.forEach((g) => next.add(g));
    setSel(next);
  };
  const clipDown = (e: React.PointerEvent, it: SeqItem) => {
    if (e.button !== 0) return;
    if (lockedTrack(it.track)) { clickClip(e, it.ref); return; }
    if (tool === 'razor') {
      e.preventDefault(); e.stopPropagation();
      const at = snap(xToTime(e.clientX), false, snapTargets());
      upd(t('seq.cut'), (c) => { if (e.shiftKey) splitAll(c, at, srcLen, () => newId('clp')); else { const links = new Map<string, string>(); for (const r of (linkedSel ? withLinked(c, [it.ref]) : [it.ref])) splitClip(c, r, at, srcLen, () => newId('clp'), links); } });
      return;
    }
    if (!sel.has(it.ref)) clickClip(e, it.ref);
    const moving = sel.has(it.ref) ? [...sel] : (linkedSel ? withLinked(clip, [it.ref]) : [it.ref]);
    if (tool === 'slip') { dragEdit(e, t('seq.slip'), (c, dt) => { for (const r of moving) slipClip(c, r, -dt, srcLen); }, { cursor: 'ew-resize' }); return; }
    if (tool === 'slide') { dragEdit(e, t('seq.slide'), (c, dt) => slideClip(c, it.ref, dt, srcLen), { cursor: 'ew-resize' }); return; }
    const dup = e.altKey;
    const targets = snapTargets(new Set(moving));
    const lead = it.start;
    const audioOnly = moving.every((r) => r.startsWith('a:'));
    dragEdit(e, dup ? t('seq.duplicate') : t('seq.move'), (c, raw, ev) => {
      let dt = snap(lead + raw, ev.shiftKey, targets) - lead;
      dt = Math.max(dt, -Math.min(...moving.map((r) => clipItem(c, r)?.start ?? 0)));
      const rowEl = audioOnly ? (document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => (x as HTMLElement).dataset?.seqRow?.startsWith('A:')) as HTMLElement | undefined) : undefined;
      const toTrack = rowEl?.dataset.seqRow?.slice(2);
      for (const r of moving) {
        let x: any = clipItem(c, r);
        if (!x) continue;
        if (dup) { const copy = JSON.parse(JSON.stringify(x)); copy.id = newId('clp'); delete copy.linkId; if (r.startsWith('m:')) c.media.push(copy); else c.audio!.push(copy); x = copy; }
        x.start = r3(Math.max(0, x.start + dt));
        if (toTrack && moving.length === 1 && !(c.audioTracks || []).find((q) => q.id === toTrack)?.lock) x.trackId = toTrack;
      }
    }, { onClick: () => clickClip(e, it.ref) });
  };
  const edgeDown = (e: React.PointerEvent, it: SeqItem, edge: 'in' | 'out') => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    const targets = snapTargets(new Set([it.ref]));
    const at0 = edge === 'in' ? it.start : it.end;
    const nb = items.find((x) => x.track === it.track && x.ref !== it.ref && (edge === 'out' ? Math.abs(x.start - it.end) < 0.02 : Math.abs(x.end - it.start) < 0.02));
    const label = tool === 'ripple' ? t('seq.rippleTrim') : tool === 'roll' && nb ? t('seq.roll') : t('seq.trim');
    dragEdit(e, label, (c, raw, ev) => {
      const nt = snap(at0 + raw, ev.shiftKey, targets);
      if (tool === 'roll' && nb) { if (edge === 'out') rollEdit(c, it.ref, nb.ref, nt, srcLen); else rollEdit(c, nb.ref, it.ref, nt, srcLen); }
      else for (const r of (linkedSel ? withLinked(c, [it.ref]) : [it.ref])) trimEdge(c, r, edge, nt, srcLen, tool === 'ripple');
    }, { cursor: 'ew-resize' });
  };
  const fadeDown = (e: React.PointerEvent, it: SeqItem, which: 'fadeIn' | 'fadeOut') => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    const f0 = Number(clipItem(clip, it.ref)?.[which] || 0);
    dragEdit(e, t('seq.fade'), (c, raw) => {
      const x = clipItem(c, it.ref);
      if (!x) return;
      const v = Math.max(0, Math.min(it.end - it.start, r3(f0 + (which === 'fadeIn' ? raw : -raw))));
      if (v < 0.01) delete x[which]; else x[which] = v;
    }, { cursor: 'ew-resize' });
  };
  const gainDown = (e: React.PointerEvent, it: SeqItem, h: number) => {
    if (e.button !== 0 || lockedTrack(it.track)) return;
    e.preventDefault(); e.stopPropagation();
    const g0 = Number(clipItem(clip, it.ref)?.gain ?? 1);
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

  /* ---------------- adding ---------------- */
  const addVideo = (assetId: string, at?: number) => {
    const len = assetLen(assetId) || 5;
    upd(t('vedit.addVideo'), (c) => {
      const start = at ?? Math.max(0, ...c.media.map((m: any) => m.start + (m.duration ?? len)));
      c.media.push({ id: newId('clp'), layerId: VIDEO_TRACK, assetId, start: r3(start), trimIn: 0, duration: r3(len) } as any);
    });
  };
  const addSound = (assetId: string, at: number, trackId?: string) => {
    const a = session.project.assets.find((x) => x.id === assetId);
    if (!a) return;
    const len = assetLen(assetId) || 3;
    upd(t('seq.addSound'), (c) => {
      let tid = trackId;
      if (!tid) { tid = newId('atr'); (c.audioTracks ||= []).push({ id: tid, name: `A${(c.audioTracks?.length || 0) + 1}`, bus: a.tags?.includes('BGM') ? 'bgm' : 'sfx' }); }
      (c.audio ||= []).push({ id: newId('clp'), trackId: tid!, assetId, start: r3(at), trimIn: 0, duration: r3(len) });
    });
  };
  const pickAsset = (e: React.MouseEvent, kind: 'video' | 'audio', onPick: (id: string) => void) => {
    const list = session.project.assets.filter((a) => a.kind === kind);
    openMenu(e, list.length ? list.map((a) => ({ label: a.name, icon: kind === 'video' ? 'film' : 'music', onClick: () => onPick(a.id) })) : [{ label: t('vedit.noAssets'), disabled: true, onClick: () => {} }]);
  };
  const buses = mixerOf(session.project).buses;
  const busName = (id: string) => { const k = `seq.bus.${id}`; const v = t(k); return v !== k ? v : buses.find((b) => b.id === id)?.name || id; };
  const addAudioTrack = () => upd(t('seq.addAudioTrack'), (c) => { (c.audioTracks ||= []).push({ id: newId('atr'), name: `A${(c.audioTracks?.length || 0) + 1}`, bus: 'sfx' }); });
  const setTrack = (id: string, patch: Record<string, any>, label: string, mk?: string) => upd(label, (c) => {
    const tr = c.audioTracks?.find((x) => x.id === id);
    if (!tr) return;
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === false) delete (tr as any)[k]; else (tr as any)[k] = v; }
  }, mk);
  const setVideoTrack = (patch: Record<string, any>, label: string, mk?: string) => updateScene(session, node, label, (s) => {
    const b = findBlock(s.scripts, blockId);
    if (!b) return;
    const e2: any = b.args.edit && typeof b.args.edit === 'object' ? b.args.edit : emptyEdit();
    const vt = { ...(e2.videoTrack || {}) };
    for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === false) delete vt[k]; else vt[k] = v; }
    e2.videoTrack = Object.keys(vt).length ? vt : undefined;
    b.args.edit = e2;
  }, mk);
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
    const a = session.project.assets.find((x) => x.id === id);
    if (!a) return;
    e.preventDefault();
    const at = snap(xToTime(e.clientX), e.shiftKey, snapTargets());
    const row = (document.elementsFromPoint(e.clientX, e.clientY).find((x) => (x as HTMLElement).dataset?.seqRow) as HTMLElement | undefined)?.dataset.seqRow || '';
    if (a.kind === 'video') addVideo(a.id, at);
    else if (a.kind === 'audio') addSound(a.id, at, row.startsWith('A:') && !lockedTrack(row) ? row.slice(2) : undefined);
  };

  /* ---------------- menus ---------------- */
  const toggleEnabled = (refs: string[]) => upd(t('seq.enable'), (c) => {
    const xs = refs.map((r) => clipItem(c, r)).filter(Boolean) as any[];
    const off = xs.some((x) => x.enabled !== false);
    for (const x of xs) { if (off) x.enabled = false; else delete x.enabled; }
  });
  const removeSel = (ripple: boolean, refs = [...sel]) => {
    if (!refs.length) return;
    upd(ripple ? t('seq.rippleDelete') : t('common.delete'), (c) => deleteClips(c, refs.filter((r) => !lockedTrack(items.find((x) => x.ref === r)?.track || '')), srcLen, ripple));
    setSel([]);
  };
  const speedPrompt = async (refs: ClipRef[]) => {
    const v = await store.prompt(t('seq.speed'), t('seq.speedPercent'), String(Math.round(clipSpeed(clipItem(clip, refs[0]) || {}) * 100)));
    const x = Number(v);
    if (v === null || !Number.isFinite(x) || x <= 0) return;
    upd(t('seq.speed'), (c) => { for (const r of refs) setSpeed(c, r, x / 100, srcLen); });
  };
  const clipMenu = (e: React.MouseEvent, it: SeqItem) => {
    e.preventDefault(); e.stopPropagation();
    if (!sel.has(it.ref)) clickClip(e, it.ref);
    const refs = sel.has(it.ref) ? [...sel] : (linkedSel ? withLinked(clip, [it.ref]) : [it.ref]);
    const c0 = clipItem(clip, it.ref)!;
    const prev = items.find((x) => x.track === it.track && x.ref !== it.ref && Math.abs(x.end - it.start) < 0.02);
    const next = items.find((x) => x.track === it.track && x.ref !== it.ref && Math.abs(x.start - it.end) < 0.02);
    const at = snap(xToTime(e.clientX), false, snapTargets());
    const menu: MenuItem[] = [
      { label: t('seq.cutHere'), icon: 'scissors', hint: shortcut('Mod+K'), onClick: () => upd(t('seq.cut'), (c) => { const links = new Map<string, string>(); for (const r of (linkedSel ? withLinked(c, [it.ref]) : [it.ref])) splitClip(c, r, at, srcLen, () => newId('clp'), links); }) },
      { label: c0.enabled === false ? t('seq.enable') : t('seq.disable'), icon: c0.enabled === false ? 'eye' : 'eyeOff', hint: 'Shift+E', onClick: () => toggleEnabled(refs) },
      { label: `${t('seq.speed')}… (${Math.round(clipSpeed(c0) * 100)}%)`, icon: 'gauge', onClick: () => speedPrompt(refs) },
      { separator: true },
      { label: t('seq.fadeInOut'), icon: 'fade', onClick: () => upd(t('seq.fade'), (c) => { for (const r of refs) { const x = clipItem(c, r); if (x) { x.fadeIn = 0.5; x.fadeOut = 0.5; } } }) },
      ...(prev ? [{ label: t('seq.crossfadeIn'), icon: 'fade', onClick: () => upd(t('seq.crossfade'), (c) => crossfade(c, prev.ref, it.ref, 0.5, srcLen)) }] : []),
      ...(next ? [{ label: t('seq.crossfadeOut'), icon: 'fade', onClick: () => upd(t('seq.crossfade'), (c) => crossfade(c, it.ref, next.ref, 0.5, srcLen)) }] : []),
      ...(c0.gain != null || c0.fadeIn || c0.fadeOut ? [{ label: t('seq.resetVolume'), icon: 'volume', onClick: () => upd(t('seq.volume'), (c) => { for (const r of refs) { const x = clipItem(c, r); if (x) { delete x.gain; delete x.fadeIn; delete x.fadeOut; } } }) }] : []),
      { separator: true },
      ...(refs.length > 1 && !c0.linkId ? [{ label: t('seq.link'), icon: 'link', onClick: () => upd(t('seq.link'), (c) => { const id = newId('lnk'); for (const r of refs) { const x = clipItem(c, r); if (x) x.linkId = id; } }) }] : []),
      ...(c0.linkId ? [{ label: t('seq.unlink'), icon: 'unlink', onClick: () => upd(t('seq.unlink'), (c) => { for (const r of withLinked(c, refs)) { const x = clipItem(c, r); if (x) delete x.linkId; } }) }] : []),
      { label: t('common.delete'), icon: 'trash', hint: 'Delete', onClick: () => removeSel(false, refs) },
      { label: t('seq.rippleDelete'), icon: 'trash', hint: 'Shift+Delete', danger: true, onClick: () => removeSel(true, refs) },
    ];
    openMenu(e, menu);
  };
  const laneMenu = (e: React.MouseEvent, row: string) => {
    e.preventDefault();
    const at = snap(xToTime(e.clientX), false, snapTargets());
    const gap = trackGaps(items, row).find((g) => at >= g.start && at <= g.end && items.some((x) => x.track === row && x.start >= g.end - 1e-3));
    openMenu(e, [
      ...(row === V_ROW ? [{ label: t('vedit.addVideoHere'), icon: 'film', onClick: () => pickAsset(e, 'video', (id) => addVideo(id, at)) }] : []),
      ...(row.startsWith('A:') ? [{ label: t('vedit.addSoundHere'), icon: 'music', onClick: () => pickAsset(e, 'audio', (id) => addSound(id, at, row.slice(2))) }] : []),
      { label: t('timeline.addMarker'), icon: 'marker', onClick: () => addMarkerAt(at) },
      ...(gap && !lockedTrack(row) ? [{ label: t('seq.closeGap'), icon: 'ripple', onClick: () => upd(t('seq.closeGap'), (c) => closeGap(c, row, gap)) }] : []),
    ]);
  };
  const addMarkerAt = (at: number) => {
    if ((clip.markers || []).some((m) => Math.abs(m.t - at) < 1e-3)) return;
    upd(t('timeline.addMarker'), (c) => { c.markers = [...(c.markers || []), { id: newId('mrk'), t: r3(at), label: '' }].sort((a, b) => a.t - b.t); });
  };

  /* ---------------- scrubbing, marquee ---------------- */
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    rootRef.current?.focus({ preventScroll: true });
    setPlaying(false);
    const targets = snapTargets(new Set(), false);
    setTime(snap(xToTime(e.clientX), e.shiftKey, targets));
    const move = (ev: PointerEvent) => setTime(snap(xToTime(ev.clientX), ev.shiftKey, targets));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const laneDown = (e: React.PointerEvent) => {
    const tg = e.target as HTMLElement;
    if (!tg.classList.contains('seq-lane')) return;
    rootRef.current?.focus({ preventScroll: true });
    if (e.button !== 0 || tool === 'razor') return;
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
      laneRef.current!.querySelectorAll<HTMLElement>('[data-ref]').forEach((k) => {
        const b = k.getBoundingClientRect();
        if (b.right >= r.x0 && b.left <= r.x1 && b.bottom >= r.y0 && b.top <= r.y1) s2.add(k.dataset.ref!);
      });
      setSel(s2);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setMarquee(null);
      if (!moved) { if (!add) setSel([]); setPlaying(false); setTime(snap(xToTime(ev.clientX), ev.shiftKey, snapTargets(new Set(), false))); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------------- keyboard ---------------- */
  const shuttle = (dir: 1 | -1) => {
    const r = playing ? rate : 0;
    setRate(r * dir > 0 ? Math.min(8, Math.abs(r) * 2) * dir : dir);
    setPlaying(true);
  };
  const targetTracks = () => { const tr = new Set(items.filter((x) => sel.has(x.ref)).map((x) => x.track)); return tr.size ? tr : null; };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const frame = 1 / fps;
    const handled = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') return;
    if (e.code === 'Space') { handled(); setRate(1); setPlaying(!playing); }
    else if (mod && k === 'k') { handled(); const tr = e.shiftKey ? null : targetTracks(); upd(t('seq.cut'), (c) => { splitAll(c, time, srcLen, () => newId('clp'), tr || undefined); }); }
    else if (mod && (k === 'z' || k === 'y')) return;
    else if (!mod && !e.altKey && !e.shiftKey && TOOL_KEYS[k]) { handled(); setTool(TOOL_KEYS[k]); }
    else if (!mod && k === 's') { handled(); setSnapOn(!snapOn); }
    else if (!mod && k === 'l') { handled(); shuttle(1); }
    else if (!mod && k === 'j') { handled(); shuttle(-1); }
    else if (!mod && k === 'k') { handled(); setPlaying(false); setRate(1); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { handled(); removeSel(e.shiftKey); }
    else if (!mod && (k === 'q' || k === 'w')) {
      handled();
      const tr = targetTracks();
      upd(t('seq.rippleTrim'), (c) => {
        const its = seqItems(c, srcLen);
        for (const track of (tr ? [...tr] : [...new Set(its.map((x) => x.track))])) { if (lockedTrack(track)) continue; const it = itemAt(its, track, time); if (it) rippleTrimToPlayhead(c, it, time, k === 'q' ? 'before' : 'after', srcLen); }
      });
      if (k === 'q') { const it = items.find((x) => time > x.start && time < x.end && (!tr || tr.has(x.track))); if (it) setTime(it.start); }
    }
    else if (e.shiftKey && k === 'e' && sel.size) { handled(); toggleEnabled([...sel]); }
    else if (mod && k === 'a') { handled(); setSel(items.map((x) => x.ref)); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      handled();
      const pts = editPoints(items);
      const nx = e.key === 'ArrowDown' ? pts.find((x) => x > time + 1e-3) : [...pts].reverse().find((x) => x < time - 1e-3);
      if (nx !== undefined) setTime(nx);
    }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.altKey && sel.size) {
      handled();
      const d = (e.key === 'ArrowRight' ? 1 : -1) * frame * (e.shiftKey ? 5 : 1);
      upd(t('seq.nudge'), (c) => { for (const r of sel) { const x = clipItem(c, r); if (x) x.start = r3(Math.max(0, x.start + d)); } }, 'nudge');
    }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { handled(); setTime(quant(time) + (e.key === 'ArrowRight' ? 1 : -1) * frame * (e.shiftKey ? 5 : 1)); }
    else if (e.key === 'Home') { handled(); setTime(0); }
    else if (e.key === 'End') { handled(); setTime(end); }
    else if (!mod && k === 'm') { handled(); addMarkerAt(time); }
    else if (e.key === '\\') { handled(); zoomFit(); }
    else if (e.key === '=' || e.key === '+') { handled(); setPps(Math.min(600, pps * 1.25)); }
    else if (e.key === '-') { handled(); setPps(Math.max(8, pps / 1.25)); }
  };
  const zoomFit = () => { const w = (laneRef.current?.clientWidth || 800) - LEFT - 24; setPps(Math.max(8, Math.min(600, w / Math.max(1, end)))); if (laneRef.current) laneRef.current.scrollLeft = 0; };

  /* ---------------- rendering ---------------- */
  const stepT = pps > 200 ? 0.1 : pps > 80 ? 0.5 : pps > 30 ? 1 : pps > 12 ? 5 : 10;
  const ticks: number[] = [];
  for (let x = 0; x <= end + 3; x += stepT) ticks.push(r3(x));
  const major = (x: number) => (stepT >= 5 ? Math.abs(x / stepT - Math.round(x / stepT)) < 1e-6 : Math.abs(x - Math.round(x)) < 1e-6);

  const clipBox = (it: SeqItem, opts: { sound: boolean }) => {
    const c = clipItem(clip, it.ref)! as AudioClipItem;
    const w = Math.max(6, (it.end - it.start) * pps);
    const h = ROW - 10;
    const gain = Number(c.gain ?? 1);
    const fi = Number(c.fadeIn || 0) * pps, fo = Number(c.fadeOut || 0) * pps;
    const sp = clipSpeed(c);
    const url = assetUrl(c.assetId);
    const name = c.name || assetName(c.assetId);
    return (
      <div key={it.ref} data-ref={it.ref} className={cx('seq-clip', opts.sound ? 'sound' : 'media', sel.has(it.ref) && 'sel', !it.enabled && 'off', c.linkId && 'linked')}
        style={{ left: it.start * pps, width: w }} onPointerDown={(e) => clipDown(e, it)} onContextMenu={(e) => clipMenu(e, it)}
        title={`${name} · ${fmtTime(it.start)}–${fmtTime(it.end)}${sp !== 1 ? ` · ${Math.round(sp * 100)}%` : ''}${gain !== 1 ? ` · ${t('seq.volume')} ${Math.round(gain * 100)}%` : ''}`}>
        {prefs.timelineWaveforms !== false && url && <Waveform url={url} trimIn={it.trimIn} duration={(it.end - it.start) * sp} width={w} height={h - 4} />}
        <svg className="seq-fades" width={w} height={h}>
          {fi > 0 && <polygon points={`0,${h} ${Math.min(w, fi)},0 0,0`} />}
          {fo > 0 && <polygon points={`${w},${h} ${Math.max(0, w - fo)},0 ${w},0`} />}
          <line x1={0} x2={w} y1={(1 - gain / 2) * h} y2={(1 - gain / 2) * h} className="seq-gain" />
        </svg>
        <span className="seq-gain-hit" style={{ top: (1 - gain / 2) * h - 4 }} onPointerDown={(e) => gainDown(e, it, h)} title={t('seq.volumeHint')} />
        <span className="seq-clip-label">{c.linkId && <Icon name="link" size={10} />}{!opts.sound && <Icon name="film" size={10} />}{name}{sp !== 1 && <b className="seq-speed">{Math.round(sp * 100)}%</b>}</span>
        <span className="seq-edge in" onPointerDown={(e) => edgeDown(e, it, 'in')} />
        <span className="seq-edge out" onPointerDown={(e) => edgeDown(e, it, 'out')} />
        <span className="seq-fade-h in" style={{ left: Math.min(w - 8, fi) }} onPointerDown={(e) => fadeDown(e, it, 'fadeIn')} title={t('seq.fadeIn')} />
        <span className="seq-fade-h out" style={{ right: Math.min(w - 8, fo) }} onPointerDown={(e) => fadeDown(e, it, 'fadeOut')} title={t('seq.fadeOut')} />
      </div>
    );
  };

  const vItems = items.filter((x) => x.track === V_ROW);
  const rows: JSX.Element[] = [
    <div key="v" className={cx('seq-row video-row', edit.videoTrack?.lock && 'locked', dropRow === V_ROW && 'drop')} data-seq-row={V_ROW}>
      <div className="seq-head">
        <Icon name="film" size={12} className="seq-ticon" />
        <span className="seq-name">V1 · {t('vedit.video')}</span>
        <IconButton icon="plus" size={12} title={t('vedit.addVideo')} onClick={(e) => pickAsset(e, 'video', (id) => addVideo(id))} />
        <button type="button" className={cx('seq-tbtn txt', edit.videoTrack?.mute && 'on warn')} title={t('vedit.muteVideo')} onClick={() => setVideoTrack({ mute: !edit.videoTrack?.mute }, t('seq.mute'))}>M</button>
        <button type="button" className={cx('seq-tbtn', edit.videoTrack?.lock && 'on')} title={t('seq.lockTrack')} onClick={() => setVideoTrack({ lock: !edit.videoTrack?.lock }, t('seq.lockTrack'))}><Icon name={edit.videoTrack?.lock ? 'lock' : 'unlock'} size={11} /></button>
      </div>
      <div className="seq-lane" style={{ width }} onPointerDown={laneDown} onContextMenu={(e) => laneMenu(e, V_ROW)}>
        {vItems.map((it) => clipBox(it, { sound: false }))}
        {!vItems.length && <span className="seq-lane-hint">{t('vedit.dropVideo')}</span>}
      </div>
    </div>,
  ];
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
          {its.map((it) => clipBox(it, { sound: true }))}
          {!its.length && <span className="seq-lane-hint">{t('seq.dropSound')}</span>}
        </div>
      </div>,
    );
  }
  rows.push(
    <div key="add" className={cx('seq-row add-row', dropRow === 'new' && 'drop')} data-seq-row="new">
      <div className="seq-head"><Button small kind="ghost" icon="plus" onClick={addAudioTrack}>{t('seq.addAudioTrack')}</Button></div>
      <div className="seq-lane" style={{ width }}><span className="seq-lane-hint">{t('vedit.dropHint')}</span></div>
    </div>,
  );

  const selItem = items.find((x) => sel.has(x.ref));
  const sc = selItem ? (clipItem(clip, selItem.ref) as AudioClipItem) : null;
  return (
    <Modal title={`${t('vedit.title')} · ${layer?.name || '?'}`} icon={<Icon name="scissors" size={16} />} width={1180} onClose={onClose}>
      <div className={cx("vedit timeline seq", `tool-${tool}`)} tabIndex={0} ref={rootRef} onKeyDown={onKeyDown}>
        <div className="vedit-top">
          <div className="vedit-monitor">
            <video ref={monitorRef} playsInline preload="auto" className={cx(!st.video && 'blank')} />
            {!st.video && <span className="vedit-monitor-gap">{vItems.length ? t('vedit.gap') : t('vedit.empty')}</span>}
            <span className="vedit-monitor-time">{fmtTime(time)} / {fmtTime(end)}</span>
          </div>
          <div className="vedit-info">
            <p className="muted small">{t('vedit.intro')}</p>
            {sc && selItem ? (
              <div className="vedit-clip">
                <b>{sc.name || assetName(sc.assetId)}</b>
                <span>{t('vedit.start')} {fmtTime(selItem.start)} · {t('vedit.length')} {fmtTime(selItem.end - selItem.start)} · {t('vedit.trim')} {r3(selItem.trimIn)}s</span>
                <span>{t('seq.speed')} {Math.round(selItem.speed * 100)}% · {t('seq.volume')} {Math.round(Number(sc.gain ?? 1) * 100)}%{sc.fadeIn ? ` · ${t('seq.fadeIn')} ${sc.fadeIn}s` : ''}{sc.fadeOut ? ` · ${t('seq.fadeOut')} ${sc.fadeOut}s` : ''}{sc.enabled === false ? ` · ${t('seq.disable')}` : ''}</span>
              </div>
            ) : <p className="muted small">{t('vedit.selectHint')}</p>}
          </div>
        </div>
        <div className="tl-head">
          <IconButton icon="skipBack" size={15} title={`${t('timeline.toStart')} (Home)`} onClick={() => { setPlaying(false); setTime(0); }} />
          <IconButton icon="stepBack" size={15} title={`${t('timeline.prevFrame')} (←)`} onClick={() => setTime(quant(time) - 1 / fps)} />
          <IconButton icon={playing ? 'pause' : 'play'} size={15} active={playing} title={`${playing ? t('timeline.pause') : t('timeline.play')} (Space · J K L)`} onClick={() => { setRate(1); setPlaying(!playing); }} />
          <IconButton icon="stepForward" size={15} title={`${t('timeline.nextFrame')} (→)`} onClick={() => setTime(quant(time) + 1 / fps)} />
          <IconButton icon="skipForward" size={15} title={`${t('seq.toEnd')} (End)`} onClick={() => setTime(end)} />
          <span className="tl-time">{fmtTime(time)}{playing && rate !== 1 && <b className="seq-rate">{rate}×</b>}</span>
          <span className="sep" />
          <div className="seg seq-tools" role="toolbar" aria-label={t('seq.tools')}>
            {TOOLS.map(([id, icon, key]) => (
              <button key={id} type="button" className={cx('seg-btn', tool === id && 'active')} title={`${t(`seq.tool.${id}`)} (${key}) — ${t(`seq.tool.${id}Hint`)}`} onClick={() => setTool(id)}><Icon name={icon} size={13} /></button>
            ))}
          </div>
          <IconButton icon="magnet" size={14} active={snapOn} title={`${t('seq.snap')} (S)`} onClick={() => setSnapOn(!snapOn)} />
          <IconButton icon="link" size={14} active={linkedSel} title={t('seq.linkedSelection')} onClick={() => setLinkedSel(!linkedSel)} />
          <span className="grow" />
          <IconButton icon="marker" size={14} title={`${t('timeline.addMarker')} (M)`} onClick={() => addMarkerAt(time)} />
          <IconButton icon="keyboard" size={14} title={t('timeline.shortcutsHint')} onClick={(e) => openMenu(e, SEQ_SHORTCUTS.map(([k, l]) => ({ label: t(l), hint: k, onClick: () => {} })))} />
          <IconButton icon="fitWidth" size={14} title={`${t('seq.zoomFit')} (\\)`} onClick={zoomFit} />
          <input type="range" min={8} max={600} value={pps} onChange={(e) => setPps(Number(e.target.value))} aria-label={t('timeline.zoom')} className="tl-zoom" />
        </div>
        <div className="tl-body seq-body" ref={laneRef} onDragOver={onDragOver} onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropRow(null); }} onDrop={onDrop}>
          <div className="tl-inner" style={{ width: LEFT + width }}>
            <div className="tl-ruler-row seq-ruler-row">
              <div className="tl-left tl-corner seq-corner">{t('seq.tracks')}</div>
              <div className="tl-ruler" style={{ width }} onPointerDown={scrub}>
                {ticks.map((x) => <div key={x} className={cx('tick', major(x) && 'major')} style={{ left: x * pps }}>{major(x) ? `${x}s` : ''}</div>)}
                <div className="tl-end" style={{ left: end * pps }} title={t('vedit.end')} />
                {(clip.markers || []).map((m) => (
                  <div key={m.id} className="tl-marker" style={{ left: m.t * pps }} onPointerDown={(e) => { e.stopPropagation(); setTime(m.t); }}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openMenu(e, [{ label: t('common.delete'), icon: 'trash', danger: true, onClick: () => upd(t('timeline.deleteMarker'), (c) => { c.markers = (c.markers || []).filter((x) => x.id !== m.id); }) }]); }} />
                ))}
              </div>
            </div>
            {rows}
            {(clip.markers || []).map((m) => <div key={m.id} className="tl-marker-line" style={{ left: LEFT + m.t * pps }} />)}
            <div className="tl-playhead" style={{ left: LEFT + time * pps }} />
          </div>
          {marquee && <div className="tl-marquee" style={{ left: marquee.x0, top: marquee.y0, width: marquee.x1 - marquee.x0, height: marquee.y1 - marquee.y0 }} />}
        </div>
      </div>
    </Modal>
  );
}

const SEQ_SHORTCUTS: [string, string][] = [
  ['V / C / B / N / Y / U', 'seq.sc.tools'], ['Space', 'timeline.sc.play'], ['J / K / L', 'seq.sc.shuttle'], ['← / →', 'timeline.sc.frame'],
  ['↑ / ↓', 'seq.sc.edits'], ['⌘K / Ctrl+K', 'seq.sc.cut'], ['⇧⌘K', 'seq.sc.cutAll'], ['Q / W', 'seq.sc.rippleTrim'],
  ['Delete / ⇧Delete', 'seq.sc.delete'], ['Alt+drag', 'seq.sc.duplicate'], ['Alt+← / →', 'seq.sc.nudge'], ['Shift+E', 'seq.sc.enable'],
  ['M', 'timeline.sc.marker'], ['S', 'seq.sc.snap'], ['\\', 'seq.sc.fit'], ['Shift+drag', 'timeline.sc.fine'],
];
