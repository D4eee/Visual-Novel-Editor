import { compileExpr, evalExpr, hashSeed } from './trackExpr';
import type { AnimationClip, Engine, Keyframe, PropDef, Track } from '@vne/core';
import { lerp, lerpColor } from './math';
import { audibleTracks, clipLength, clipStateAt, spanFadeAt } from './timelineMedia';

export type PropKind = 'number' | 'color' | 'discrete' | 'path';

export function propKind(def: PropDef | undefined, sample: any): PropKind {
  if (def) {
    if (def.morph) return 'path';
    if (def.type === 'number') return 'number';
    if (def.type === 'color') return 'color';
    return 'discrete';
  }
  if (typeof sample === 'number') return 'number';
  if (typeof sample === 'string' && /^(#|rgb)/.test(sample)) return 'color';
  return 'discrete';
}

/** Value of a track at time t (seconds), or undefined when the track has no keyframes. */
export function sampleTrack(engine: Engine, track: Track, t: number, kind: PropKind): any {
  const ks = track.keyframes;
  if (!ks.length) return undefined;
  if (t <= ks[0].t) return ks[0].v;
  const last = ks[ks.length - 1];
  if (t >= last.t) return last.v;
  // binary search for the segment
  let lo = 0, hi = ks.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ks[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = ks[lo], b = ks[hi];
  return interpolate(engine, a, b, (t - a.t) / Math.max(1e-9, b.t - a.t), kind);
}

export function interpolate(engine: Engine, a: Keyframe, b: Keyframe, u: number, kind: PropKind): any {
  const interp = engine.interpolators.get(a.ease) || engine.interpolators.get('linear');
  if (!interp || interp.discrete || kind === 'discrete') return u >= 1 ? b.v : a.v;
  let e = u;
  try {
    e = interp.ease(u, a);
  } catch (err) {
    console.error('[vne] interpolator failed', a.ease, err);
  }
  if (kind === 'color') return lerpColor(a.v, b.v, e);
  if (kind === 'path') return lerpPath(String(a.v ?? ''), String(b.v ?? ''), e);
  return lerp(Number(a.v) || 0, Number(b.v) || 0, e);
}

/** Sample every track of a clip. Returns layerId → { prop: value }. */
/** Finds an element by id or name (for expressions): its id and its current properties. */
export type LayerLookup = (nameOrId: string) => { id: string; props: Record<string, any> } | undefined;

export function sampleClip(engine: Engine, clip: AnimationClip, t: number, propDef: (layerId: string, prop: string) => PropDef | undefined, out: Map<string, Record<string, any>> = new Map(), lookup?: LayerLookup): Map<string, Record<string, any>> {
  let withExpr: Track[] | null = null;
  for (const track of clip.tracks) {
    if (track.expr) (withExpr ||= []).push(track);
    const def = propDef(track.layerId, track.prop);
    const v = sampleTrack(engine, track, t, propKind(def, track.keyframes[0]?.v));
    if (v === undefined) continue;
    let rec = out.get(track.layerId);
    if (!rec) out.set(track.layerId, (rec = {}));
    rec[track.prop] = v;
    // "Clock" values (a character's motion) also say how long ago their current key began.
    if (def?.clock && track.keyframes.length) {
      let k0 = track.keyframes[0].t;
      for (const k of track.keyframes) if (k.t <= t + 1e-6) k0 = k.t;
      rec[`${track.prop}Since`] = Math.max(0, t - k0);
    }
  }
  // Expressions run after the keys, so they can use the keyed value (and other elements' tracks).
  if (withExpr) for (const track of withExpr) {
    const v = trackExprValue(engine, clip, track, t, propDef, lookup, 0);
    if (v === undefined) continue;
    let rec = out.get(track.layerId);
    if (!rec) out.set(track.layerId, (rec = {}));
    rec[track.prop] = v;
  }
  // In/out points: outside its span an element is not drawn (the special "__span" value).
  if (clip.spans) for (const [layerId, sp] of Object.entries(clip.spans)) {
    if (!sp) continue;
    let rec = out.get(layerId);
    if (!rec) out.set(layerId, (rec = {}));
    rec.__span = t >= (sp.in || 0) - 1e-6 && (sp.out == null || t < sp.out - 1e-6);
    // 2.3: cross-dissolve the element in and out at its in/out points.
    if (sp.fadeIn || sp.fadeOut) rec.__fade = spanFadeAt(sp, t, clipEnd(clip));
  }
  return out;
}

/** The value of an expression track at time t (undefined when the expression does not compile). */
export function trackExprValue(engine: Engine, clip: AnimationClip, track: Track, t: number, propDef: (layerId: string, prop: string) => PropDef | undefined, lookup: LayerLookup | undefined, depth: number): any {
  const c = compileExpr(track.expr || '');
  if (!c.ast) return undefined;
  const kind = propKind(propDef(track.layerId, track.prop), track.keyframes[0]?.v);
  const keyed = (time: number) => (track.keyframes.length ? sampleTrack(engine, track, Math.max(0, time), kind) : lookup?.(track.layerId)?.props[track.prop]);
  const value = keyed(t);
  let r: any;
  try {
    r = evalExpr(c.ast, {
      time: t, value, prop: track.prop, seed: hashSeed(track.layerId + track.prop), valueAt: keyed,
      keyEnd: track.keyframes.length ? track.keyframes[track.keyframes.length - 1].t : 0,
      follow: (target, prop, at) => {
        const l = lookup?.(target);
        if (!l) return value;
        const other = clip.tracks.find((x) => x.layerId === l.id && x.prop === prop);
        if (other?.expr && depth < 4 && other !== track) { const v = trackExprValue(engine, clip, other, Math.max(0, at), propDef, lookup, depth + 1); if (v !== undefined) return v; }
        if (other && other.keyframes.length) return sampleTrack(engine, other, Math.max(0, at), propKind(propDef(l.id, prop), other.keyframes[0]?.v));
        return l.props[prop];
      },
    });
  } catch { return value; }
  if (kind === 'number') { const x = Number(r); return Number.isFinite(x) ? x : value; }
  return r === undefined ? value : r;
}

/** Sort keyframes and keep at most one keyframe per time (later wins). Mutates the draft track. */
export function normalizeTrack(track: Track): void {
  track.keyframes.sort((a, b) => a.t - b.t);
  for (let i = track.keyframes.length - 1; i > 0; i--) {
    if (Math.abs(track.keyframes[i].t - track.keyframes[i - 1].t) < 1e-4) track.keyframes.splice(i - 1, 1);
  }
}

export function clipEnd(clip: AnimationClip): number {
  let end = clip.duration;
  for (const t of clip.tracks) for (const k of t.keyframes) end = Math.max(end, k.t);
  for (const sp of Object.values(clip.spans || {})) if (sp?.out != null) end = Math.max(end, sp.out);
  // 2.3: clips with a set length count too (the timeline ends with its last clip).
  for (const m of clip.media || []) if (m.duration != null && m.enabled !== false) end = Math.max(end, m.start + clipLength(m));
  for (const a of clip.audio || []) if (a.duration != null && a.enabled !== false) end = Math.max(end, a.start + clipLength(a));
  return end;
}

/* ------------------------------------------------------------------ */
/* Playback                                                             */
/* ------------------------------------------------------------------ */

export interface PlayingClip {
  clip: AnimationClip;
  time: number;
  speed: number;
  loop: boolean;
  done: boolean;
  resolve: (() => void)[];
  mediaStarted: Set<string>;
  /** Clips that have finished (not started again until the animation loops). */
  mediaEnded?: Set<string>;
  paused?: boolean;
}

/** How the player starts and stops media and sounds (supplied by the scene). */
export interface ClipMediaHost {
  play(layerId: string, offset: number, rate?: number): void;
  stop(layerId: string): void;
  /** 2.3: clip volume × fades of an element's media clip. */
  gain?(layerId: string, gain: number): void;
  /** 2.3: sound clips on the timeline's audio tracks. */
  sound?: {
    start(id: string, assetId: string, offset: number, rate: number, bus: string): void;
    gain(id: string, gain: number): void;
    stop(id: string): void;
  };
  /** Length of an asset (seconds), when known. */
  length?(assetId: string): number | undefined;
  /** The asset of an element (for its media clips' length). */
  layerAsset?(layerId: string): string | undefined;
}

/**
 * Plays animation clips against a live property state. Used by the runtime;
 * the editor samples clips directly at the playhead instead.
 */
export class AnimationPlayer {
  playing = new Map<string, PlayingClip>();

  constructor(
    private engine: Engine,
    private clips: () => AnimationClip[],
    private propDef: (layerId: string, prop: string) => PropDef | undefined,
    private write: (layerId: string, prop: string, value: any) => void,
    private onFinished: (clipId: string) => void,
    private media: ClipMediaHost,
    private lookup?: LayerLookup,
    /** 2.3: the time of a playing animation moved from `from` (exclusive) to `to` (inclusive). */
    private onTick?: (clipId: string, from: number, to: number) => void,
  ) {}

  play(clipId: string, opts: { restart?: boolean; loop?: boolean; speed?: number } = {}): Promise<void> {
    const clip = this.clips().find((c) => c.id === clipId);
    if (!clip) return Promise.resolve();
    let p = this.playing.get(clipId);
    if (!p || opts.restart !== false || p.done) {
      this.stopMedia(this.playing.get(clipId));
      p = { clip, time: 0, speed: opts.speed ?? 1, loop: opts.loop ?? clip.loop, done: false, resolve: [], mediaStarted: new Set(), mediaEnded: new Set() };
      this.playing.set(clipId, p);
      this.onTick?.(clipId, -1, 0);
      this.apply(p);
    }
    const playing = p;
    return new Promise((res) => playing.resolve.push(res));
  }

  stop(clipId: string): void {
    const p = this.playing.get(clipId);
    if (!p) return;
    this.stopMedia(p);
    this.playing.delete(clipId);
    p.resolve.forEach((r) => r());
  }

  /** Stop the media and sounds a clip started. */
  private stopMedia(p: PlayingClip | undefined): void {
    if (!p) return;
    for (const m of p.clip.media) if (p.mediaStarted.has(m.id) && !p.mediaEnded?.has(m.id)) this.media.stop(m.layerId);
    for (const a of p.clip.audio || []) if (p.mediaStarted.has(a.id) && !p.mediaEnded?.has(a.id)) this.media.sound?.stop(a.id);
    p.mediaStarted.clear();
    p.mediaEnded?.clear();
  }

  stopAll(): void {
    for (const id of [...this.playing.keys()]) this.stop(id);
  }

  /** Take a playing clip out without stopping it or its media (it continues on the next page). */
  detach(clipId: string): PlayingClip | undefined {
    const p = this.playing.get(clipId);
    if (!p) return undefined;
    this.playing.delete(clipId);
    p.resolve.forEach((r) => r());
    p.resolve = [];
    return p;
  }

  /** Continue a clip taken from another page. */
  adopt(p: PlayingClip): void {
    this.playing.set(p.clip.id, p);
  }

  /** Pause / resume a playing clip where it is. */
  setPaused(clipId: string, paused: boolean): void {
    const p = this.playing.get(clipId);
    if (p) p.paused = paused;
  }

  isPlaying(clipId: string): boolean {
    const p = this.playing.get(clipId);
    return !!p && !p.done;
  }

  update(dt: number): void {
    for (const [id, p] of [...this.playing]) {
      if (p.done || p.paused) continue;
      const before = p.time;
      p.time += dt * p.speed;
      const end = clipEnd(p.clip);
      if (p.time >= end) {
        if (p.loop && end > 0) {
          this.onTick?.(id, before, end);
          p.time = p.time % end;
          this.stopMedia(p);
          this.onTick?.(id, -1, p.time);
        } else {
          p.time = end;
          this.onTick?.(id, before, end);
          this.apply(p);
          p.done = true;
          this.playing.delete(id);
          p.resolve.forEach((r) => r());
          this.onFinished(id);
          continue;
        }
      } else this.onTick?.(id, before, p.time);
      this.apply(p);
    }
  }

  private apply(p: PlayingClip): void {
    const values = sampleClip(this.engine, p.clip, p.time, this.propDef, new Map(), this.lookup);
    for (const [layerId, rec] of values) for (const [k, v] of Object.entries(rec)) this.write(layerId, k, v);
    const ended = (p.mediaEnded ||= new Set());
    const len = (assetId: string | undefined) => (assetId && this.media.length?.(assetId)) || Infinity;
    // Stops first, so a clip that starts where another one of the same element ends keeps playing.
    const starts: (() => void)[] = [];
    for (const m of p.clip.media) {
      const st = clipStateAt(m, p.time, m.duration == null ? len(this.media.layerAsset?.(m.layerId)) : undefined);
      if (p.mediaStarted.has(m.id) && !ended.has(m.id) && !st.active && p.time >= m.start) { ended.add(m.id); this.media.stop(m.layerId); }
      if (!st.active) continue;
      if (!p.mediaStarted.has(m.id)) { p.mediaStarted.add(m.id); starts.push(() => this.media.play(m.layerId, st.local, st.speed)); }
      if (this.media.gain && (m.gain != null || m.fadeIn || m.fadeOut)) { const g = st.gain; starts.push(() => this.media.gain!(m.layerId, g)); }
    }
    const sound = this.media.sound;
    if (sound && p.clip.audio?.length) {
      const audible = audibleTracks(p.clip);
      for (const a of p.clip.audio) {
        const st = clipStateAt(a, p.time, a.duration == null ? len(a.assetId) : undefined);
        const on = st.active && audible.has(a.trackId);
        if (p.mediaStarted.has(a.id) && !ended.has(a.id) && !on && p.time >= a.start) { ended.add(a.id); sound.stop(a.id); }
        if (!on) continue;
        const track = p.clip.audioTracks?.find((x) => x.id === a.trackId);
        if (!p.mediaStarted.has(a.id)) { p.mediaStarted.add(a.id); starts.push(() => sound.start(a.id, a.assetId, st.local, st.speed, track?.bus || 'sfx')); }
        const g = st.gain * (track?.volume ?? 1);
        starts.push(() => sound.gain(a.id, g));
      }
    }
    for (const f of starts) f();
  }
}

const PATH_TOKEN = /[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;

/** Morph between two SVG paths with the same commands (numbers are mixed); otherwise switch halfway. */
export function lerpPath(a: string, b: string, t: number): string {
  if (t <= 0 || a === b) return a;
  if (t >= 1) return b;
  const ta = a.match(PATH_TOKEN) || [], tb = b.match(PATH_TOKEN) || [];
  if (ta.length !== tb.length) return t < 0.5 ? a : b;
  const out: string[] = [];
  for (let i = 0; i < ta.length; i++) {
    const x = ta[i], y = tb[i];
    const isCmd = /[a-zA-Z]/.test(x);
    if (isCmd !== /[a-zA-Z]/.test(y) || (isCmd && x !== y)) return t < 0.5 ? a : b;
    out.push(isCmd ? x : String(Math.round((Number(x) + (Number(y) - Number(x)) * t) * 100) / 100));
  }
  return out.join(' ');
}
