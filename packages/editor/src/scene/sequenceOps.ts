/**
 * Editing operations of the PR-style timeline (2.3), on an animation clip draft:
 * the clips of a track, cut at a time, ripple delete, ripple / roll / slip / slide edits,
 * crossfades, speed. Media clips belong to an element's track ("L:<element id>"),
 * sound clips to an audio track ("A:<track id>"). Pure functions — the timeline wraps
 * them in undoable updates.
 */
import type { AnimationClip, AudioClipItem, MediaClip } from '@vne/core';
import { clipLength, clipSpeed } from '@vne/runtime';

export type ClipKind = 'media' | 'audio';
/** "m:<media clip id>" or "a:<sound clip id>". */
export type ClipRef = string;

export interface SeqItem {
  ref: ClipRef;
  kind: ClipKind;
  id: string;
  /** "L:<element id>" or "A:<audio track id>". */
  track: string;
  start: number;
  end: number;
  trimIn: number;
  speed: number;
  /** Length of the file (seconds), when known. */
  srcLen?: number;
  linkId?: string;
  enabled: boolean;
}

/** Length of a clip's file: media → the element's asset, sound → its asset. */
export type SourceLength = (kind: ClipKind, clip: MediaClip | AudioClipItem) => number | undefined;

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function seqItems(clip: AnimationClip, srcLen: SourceLength): SeqItem[] {
  const out: SeqItem[] = [];
  for (const m of clip.media) {
    const len = srcLen('media', m);
    out.push({ ref: `m:${m.id}`, kind: 'media', id: m.id, track: `L:${m.layerId}`, start: m.start, end: m.start + clipLength(m, len), trimIn: m.trimIn, speed: clipSpeed(m), srcLen: len, linkId: m.linkId, enabled: m.enabled !== false });
  }
  for (const a of clip.audio || []) {
    const len = srcLen('audio', a);
    out.push({ ref: `a:${a.id}`, kind: 'audio', id: a.id, track: `A:${a.trackId}`, start: a.start, end: a.start + clipLength(a, len), trimIn: a.trimIn, speed: clipSpeed(a), srcLen: len, linkId: a.linkId, enabled: a.enabled !== false });
  }
  return out;
}

/** The clip object behind a reference. */
export function clipItem(clip: AnimationClip, ref: ClipRef): MediaClip | AudioClipItem | undefined {
  const id = ref.slice(2);
  return ref.startsWith('m:') ? clip.media.find((m) => m.id === id) : ref.startsWith('a:') ? (clip.audio || []).find((a) => a.id === id) : undefined;
}

/** References linked to these (same link id), the given ones included. */
export function withLinked(clip: AnimationClip, refs: ClipRef[]): ClipRef[] {
  const links = new Set(refs.map((r) => clipItem(clip, r)?.linkId).filter(Boolean) as string[]);
  if (!links.size) return refs;
  const out = new Set(refs);
  for (const m of clip.media) if (m.linkId && links.has(m.linkId)) out.add(`m:${m.id}`);
  for (const a of clip.audio || []) if (a.linkId && links.has(a.linkId)) out.add(`a:${a.id}`);
  return [...out];
}

/** Fix a clip's length in place (so later edits don't depend on the file length). */
function fixLength(c: MediaClip | AudioClipItem, srcLen?: number): number {
  const len = clipLength(c, srcLen);
  c.duration = r3(len);
  return len;
}

/**
 * Cut a clip at time t: the clip ends at t and a copy starts there (same file, trimmed on).
 * Fade-outs move to the second part. Returns the new clip's reference, or null when t is not inside.
 */
export function splitClip(clip: AnimationClip, ref: ClipRef, t: number, srcLen: SourceLength, newId: () => string, linkMap?: Map<string, string>): ClipRef | null {
  const c = clipItem(clip, ref);
  if (!c) return null;
  const kind: ClipKind = ref.startsWith('m:') ? 'media' : 'audio';
  const len = fixLength(c, srcLen(kind, c as any));
  if (t <= c.start + 1e-3 || t >= c.start + len - 1e-3) return null;
  const first = r3(t - c.start);
  const copy: any = JSON.parse(JSON.stringify(c));
  copy.id = newId();
  copy.start = r3(t);
  copy.trimIn = r3(c.trimIn + first * clipSpeed(c));
  copy.duration = r3(len - first);
  delete copy.fadeIn;
  c.duration = first;
  delete c.fadeOut;
  if (c.linkId && linkMap) {
    if (!linkMap.has(c.linkId)) linkMap.set(c.linkId, `lnk_${newId()}`);
    copy.linkId = linkMap.get(c.linkId);
  }
  if (kind === 'media') clip.media.push(copy); else (clip.audio ||= []).push(copy);
  return `${ref.slice(0, 2)}${copy.id}`;
}

/** Cut every clip under time t (on the given tracks, or all). Linked clips stay linked pairwise. */
export function splitAll(clip: AnimationClip, t: number, srcLen: SourceLength, newId: () => string, tracks?: Set<string>): ClipRef[] {
  const made: ClipRef[] = [];
  const links = new Map<string, string>();
  for (const it of seqItems(clip, srcLen)) {
    if (tracks && !tracks.has(it.track)) continue;
    if (t > it.start + 1e-3 && t < it.end - 1e-3) { const r = splitClip(clip, it.ref, t, srcLen, newId, links); if (r) made.push(r); }
  }
  return made;
}

/** Move every clip of a track that starts at or after `after` by dt (ripple). */
export function shiftTrack(clip: AnimationClip, track: string, after: number, dt: number, except: Set<ClipRef> = new Set()): void {
  if (Math.abs(dt) < 1e-6) return;
  const kind = track.slice(0, 2);
  const id = track.slice(2);
  if (kind === 'L:') { for (const m of clip.media) if (m.layerId === id && m.start >= after - 1e-6 && !except.has(`m:${m.id}`)) m.start = r3(Math.max(0, m.start + dt)); }
  else for (const a of clip.audio || []) if (a.trackId === id && a.start >= after - 1e-6 && !except.has(`a:${a.id}`)) a.start = r3(Math.max(0, a.start + dt));
}

/** Delete clips; with ripple, the later clips of each track move left to close the gap. */
export function deleteClips(clip: AnimationClip, refs: ClipRef[], srcLen: SourceLength, ripple: boolean): void {
  const items = seqItems(clip, srcLen).filter((x) => refs.includes(x.ref)).sort((a, b) => b.start - a.start);
  const gone = new Set(refs);
  clip.media = clip.media.filter((m) => !gone.has(`m:${m.id}`));
  if (clip.audio) clip.audio = clip.audio.filter((a) => !gone.has(`a:${a.id}`));
  if (!ripple) return;
  for (const it of items) shiftTrack(clip, it.track, it.end, -(it.end - it.start));
}

/** Gaps of a track (between 0, its clips, and its last clip). */
export function trackGaps(items: SeqItem[], track: string): { start: number; end: number }[] {
  const xs = items.filter((x) => x.track === track).sort((a, b) => a.start - b.start);
  const out: { start: number; end: number }[] = [];
  let t = 0;
  for (const x of xs) { if (x.start > t + 1e-3) out.push({ start: t, end: x.start }); t = Math.max(t, x.end); }
  return out;
}

/** Remove a gap: everything after it on the track moves left. */
export function closeGap(clip: AnimationClip, track: string, gap: { start: number; end: number }): void {
  shiftTrack(clip, track, gap.end - 1e-6, -(gap.end - gap.start));
}

/**
 * Trim an edge to time t. "in" keeps the clip's later part in place (the file is trimmed);
 * with ripple the clip and everything after it moves so the start stays put, like Premiere's
 * ripple edit. "out" changes the length; with ripple later clips follow the new end.
 */
export function trimEdge(clip: AnimationClip, ref: ClipRef, edge: 'in' | 'out', t: number, srcLen: SourceLength, ripple: boolean): void {
  const c = clipItem(clip, ref);
  if (!c) return;
  const kind: ClipKind = ref.startsWith('m:') ? 'media' : 'audio';
  const src = srcLen(kind, c as any);
  const len = fixLength(c, src);
  const sp = clipSpeed(c);
  const track = kind === 'media' ? `L:${(c as MediaClip).layerId}` : `A:${(c as AudioClipItem).trackId}`;
  const end0 = c.start + len;
  if (edge === 'in') {
    // How far the start can go: not before the file's start, not past the end.
    const minT = c.start - c.trimIn / sp;
    const nt = Math.max(minT, Math.min(end0 - 0.05, t));
    const d = nt - c.start;
    c.trimIn = r3(Math.max(0, c.trimIn + d * sp));
    c.duration = r3(len - d);
    if (ripple) { shiftTrack(clip, track, end0, -d, new Set([ref])); }
    else c.start = r3(nt);
  } else {
    const maxEnd = src && src < Infinity ? c.start + (src - c.trimIn) / sp : Infinity;
    const nt = Math.max(c.start + 0.05, Math.min(maxEnd, t));
    c.duration = r3(nt - c.start);
    if (ripple) shiftTrack(clip, track, end0 - 1e-6, nt - end0, new Set([ref]));
  }
}

/** Roll the edit point between two neighbouring clips to time t. */
export function rollEdit(clip: AnimationClip, left: ClipRef, right: ClipRef, t: number, srcLen: SourceLength): void {
  const a = clipItem(clip, left), b = clipItem(clip, right);
  if (!a || !b) return;
  const la = fixLength(a, srcLen(left.startsWith('m:') ? 'media' : 'audio', a as any));
  const lb = fixLength(b, srcLen(right.startsWith('m:') ? 'media' : 'audio', b as any));
  const srcB = srcLen(right.startsWith('m:') ? 'media' : 'audio', b as any);
  const srcA = srcLen(left.startsWith('m:') ? 'media' : 'audio', a as any);
  const lo = Math.max(a.start + 0.05, b.start - b.trimIn / clipSpeed(b));
  const hi = Math.min(b.start + lb - 0.05, srcA && srcA < Infinity ? a.start + (srcA - a.trimIn) / clipSpeed(a) : Infinity);
  const nt = Math.max(lo, Math.min(hi, t));
  const d = nt - b.start;
  a.duration = r3(nt - a.start);
  b.trimIn = r3(Math.max(0, b.trimIn + d * clipSpeed(b)));
  b.start = r3(nt);
  b.duration = r3(lb - d);
  void la; void srcB;
}

/** Slip: show another part of the file in the same place and length. */
export function slipClip(clip: AnimationClip, ref: ClipRef, dTime: number, srcLen: SourceLength): void {
  const c = clipItem(clip, ref);
  if (!c) return;
  const src = srcLen(ref.startsWith('m:') ? 'media' : 'audio', c as any);
  const len = fixLength(c, src);
  const sp = clipSpeed(c);
  const maxTrim = src && src < Infinity ? Math.max(0, src - len * sp) : Infinity;
  c.trimIn = r3(Math.max(0, Math.min(maxTrim, c.trimIn + dTime * sp)));
}

/** Slide: move a clip between its neighbours, which give and take the time. */
export function slideClip(clip: AnimationClip, ref: ClipRef, dt: number, srcLen: SourceLength): void {
  const items = seqItems(clip, srcLen);
  const me = items.find((x) => x.ref === ref);
  const c = clipItem(clip, ref);
  if (!me || !c) return;
  const prev = items.filter((x) => x.track === me.track && x.ref !== ref && Math.abs(x.end - me.start) < 0.02)[0];
  const next = items.filter((x) => x.track === me.track && x.ref !== ref && Math.abs(x.start - me.end) < 0.02)[0];
  let d = dt;
  if (prev) d = Math.max(d, prev.start + 0.05 - me.start);
  if (next) d = Math.min(d, next.end - 0.05 - me.end);
  if (prev && prev.srcLen && prev.srcLen < Infinity) d = Math.min(d, prev.start + (prev.srcLen - prev.trimIn) / prev.speed - me.start);
  if (next) d = Math.max(d, -(next.trimIn / next.speed));
  d = Math.max(-me.start, d);
  fixLength(c, me.srcLen);
  c.start = r3(me.start + d);
  if (prev) { const p = clipItem(clip, prev.ref)!; p.duration = r3(prev.end - prev.start + d); }
  if (next) { const n = clipItem(clip, next.ref)!; fixLength(n, next.srcLen); n.start = r3(next.start + d); n.trimIn = r3(Math.max(0, next.trimIn + d * next.speed)); n.duration = r3(next.end - next.start - d); }
}

/** Change a clip's speed; its length changes so the same part of the file plays. */
export function setSpeed(clip: AnimationClip, ref: ClipRef, speed: number, srcLen: SourceLength): void {
  const c = clipItem(clip, ref);
  if (!c) return;
  const len = fixLength(c, srcLen(ref.startsWith('m:') ? 'media' : 'audio', c as any));
  const old = clipSpeed(c);
  const s = Math.max(0.1, Math.min(16, speed));
  c.speed = s === 1 ? undefined : r3(s);
  if (c.speed === undefined) delete c.speed;
  c.duration = r3(len * old / s);
}

/**
 * Crossfade two neighbouring clips of a track over d seconds: the second clip starts d
 * earlier (using the file before its trim when there is any) and both fade.
 */
export function crossfade(clip: AnimationClip, left: ClipRef, right: ClipRef, d: number, srcLen: SourceLength): void {
  const a = clipItem(clip, left), b = clipItem(clip, right);
  if (!a || !b) return;
  const la = fixLength(a, srcLen(left.startsWith('m:') ? 'media' : 'audio', a as any));
  fixLength(b, srcLen(right.startsWith('m:') ? 'media' : 'audio', b as any));
  const room = b.trimIn / clipSpeed(b);
  const back = Math.min(d, room);
  if (back > 0) { b.start = r3(b.start - back); b.trimIn = r3(b.trimIn - back * clipSpeed(b)); b.duration = r3((b.duration || 0) + back); }
  const extra = d - back;
  if (extra > 0) {
    const srcA = srcLen(left.startsWith('m:') ? 'media' : 'audio', a as any);
    const maxA = srcA && srcA < Infinity ? (srcA - a.trimIn) / clipSpeed(a) : la + extra;
    a.duration = r3(Math.min(maxA, la + extra));
  }
  a.fadeOut = r3(d);
  b.fadeIn = r3(d);
}

/** Start and end times of every clip (for jumping and snapping). */
export function editPoints(items: SeqItem[]): number[] {
  return [...new Set(items.flatMap((x) => [r3(x.start), r3(x.end)]))].sort((a, b) => a - b);
}

/** The clip of a track under time t. */
export function itemAt(items: SeqItem[], track: string, t: number): SeqItem | undefined {
  return items.filter((x) => x.track === track && t >= x.start - 1e-6 && t < x.end - 1e-6).pop();
}

/** Ripple trim the clip under the playhead: Q removes the part before t, W the part after. */
export function rippleTrimToPlayhead(clip: AnimationClip, item: SeqItem, t: number, which: 'before' | 'after', srcLen: SourceLength): void {
  const c = clipItem(clip, item.ref);
  if (!c) return;
  const len = fixLength(c, item.srcLen);
  if (which === 'before') {
    const d = t - c.start;
    if (d <= 0.01) return;
    c.trimIn = r3(c.trimIn + d * clipSpeed(c));
    c.duration = r3(len - d);
    shiftTrack(clip, item.track, item.end - 1e-6, -d, new Set([item.ref]));
  } else {
    const d = c.start + len - t;
    if (d <= 0.01) return;
    c.duration = r3(t - c.start);
    shiftTrack(clip, item.track, item.end - 1e-6, -d, new Set([item.ref]));
  }
  void srcLen;
}
