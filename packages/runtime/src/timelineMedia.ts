/**
 * Timeline clips (2.3): where a media clip or a sound clip is at a given time —
 * whether it plays, which point of the file, how loud (clip volume × fades) — and
 * the opacity fade of an element's in/out points. Shared by the game, the editor's
 * playback and the timeline itself so they always agree.
 */
import type { AnimationClip, AudioClipItem, AudioTrack, ClipSpan, MediaClip } from '@vne/core';

/** Anything placed on the timeline with a start, a trim and a length. */
export interface TimedClip {
  start: number;
  trimIn: number;
  duration: number | null;
  speed?: number;
  gain?: number;
  fadeIn?: number;
  fadeOut?: number;
  enabled?: boolean;
}

export function clipSpeed(c: { speed?: number }): number {
  const s = Number(c.speed ?? 1);
  return Number.isFinite(s) && s > 0.01 ? s : 1;
}

/** Length on the timeline (seconds). `sourceLength` = length of the file, when known. */
export function clipLength(c: TimedClip, sourceLength?: number): number {
  if (c.duration != null) return Math.max(0.01, c.duration);
  const src = sourceLength && sourceLength > 0 ? sourceLength : 5;
  return Math.max(0.01, (src - c.trimIn) / clipSpeed(c));
}

export function clipEndTime(c: TimedClip, sourceLength?: number): number {
  return c.start + clipLength(c, sourceLength);
}

/** Fade multiplier (0–1) at time t of a clip from `start` lasting `len` with fade-in/-out seconds. */
export function fadeAt(t: number, start: number, len: number, fadeIn = 0, fadeOut = 0): number {
  let g = 1;
  const into = t - start;
  const left = start + len - t;
  if (fadeIn > 0 && into < fadeIn) g *= Math.max(0, into / fadeIn);
  if (fadeOut > 0 && left < fadeOut) g *= Math.max(0, left / fadeOut);
  return Math.max(0, Math.min(1, g));
}

export interface ClipState {
  /** Inside the clip and switched on. */
  active: boolean;
  /** Position in the file (seconds). */
  local: number;
  /** Clip volume × fades (0–2). */
  gain: number;
  speed: number;
}

/** State of a clip at timeline time t. */
export function clipStateAt(c: TimedClip, t: number, sourceLength?: number): ClipState {
  const len = clipLength(c, sourceLength);
  const speed = clipSpeed(c);
  const active = c.enabled !== false && t >= c.start - 1e-6 && t < c.start + len - 1e-6;
  const local = c.trimIn + Math.max(0, t - c.start) * speed;
  const gain = (c.gain ?? 1) * fadeAt(t, c.start, len, c.fadeIn, c.fadeOut);
  return { active, local, gain, speed };
}

/** Opacity multiplier of an element's in/out points with fades (1 when no fades). */
export function spanFadeAt(sp: ClipSpan, t: number, clipEnd: number): number {
  if (!sp.fadeIn && !sp.fadeOut) return 1;
  const out = sp.out ?? clipEnd;
  return fadeAt(t, sp.in || 0, Math.max(0.001, out - (sp.in || 0)), sp.fadeIn, sp.fadeOut);
}

/** Tracks that sound: not muted and, when any track is soloed, soloed. */
export function audibleTracks(clip: AnimationClip): Set<string> {
  const tracks = clip.audioTracks || [];
  const solo = tracks.some((x) => x.solo);
  return new Set(tracks.filter((x) => !x.mute && (!solo || x.solo)).map((x) => x.id));
}

/** The media clip of an element that is active at time t (the last one wins when clips overlap). */
export function mediaClipAt(clip: AnimationClip, layerId: string, t: number, sourceLength?: number): MediaClip | null {
  let hit: MediaClip | null = null;
  for (const m of clip.media) if (m.layerId === layerId && clipStateAt(m, t, sourceLength).active) hit = m;
  return hit;
}

export function audioTrackOf(clip: AnimationClip, a: AudioClipItem): AudioTrack | undefined {
  return (clip.audioTracks || []).find((x) => x.id === a.trackId);
}
