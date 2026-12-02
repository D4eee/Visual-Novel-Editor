/**
 * Mixer graph (1.6): media elements → bus (gain, effects) → master (gain, effects) → speakers,
 * built with Web Audio from `Project.mixer`. Music is lowered while a voice plays (ducking).
 * Modules add effects with `api.audio.registerEffect`.
 */
import type { AudioFx, MixerSettings } from '@vne/core';
import { dbToGain } from '@vne/core';

export interface FxNode {
  input: AudioNode;
  output: AudioNode;
  set(params: Record<string, number | string>): void;
  dispose?(): void;
}

export interface EffectFactory {
  type: string;
  label: string;
  params: { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string; options?: string[] }[];
  create(ctx: AudioContext, params: Record<string, number | string>): FxNode;
}

const num = (v: any, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || d);

function impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    // Deterministic noise so the same settings always sound the same.
    let seed = 1234 + c * 77;
    for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; d[i] = ((seed / 2147483647) * 2 - 1) * Math.pow(1 - i / len, decay); }
  }
  return buf;
}

function wetDry(ctx: AudioContext, wetPath: (input: AudioNode) => AudioNode, mix: number): FxNode & { wet: GainNode; dry: GainNode } {
  const input = ctx.createGain(), output = ctx.createGain(), wet = ctx.createGain(), dry = ctx.createGain();
  input.connect(dry); dry.connect(output);
  wetPath(input).connect(wet); wet.connect(output);
  wet.gain.value = mix; dry.gain.value = 1 - mix * 0.5;
  return { input, output, wet, dry, set() {} };
}

/** Built-in effects (match core's BUILTIN_FX). */
export const BUILTIN_EFFECTS: Record<string, (ctx: AudioContext, p: Record<string, number | string>) => FxNode> = {
  eq(ctx, p) {
    const low = ctx.createBiquadFilter(), mid = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = 'lowshelf'; low.frequency.value = 250;
    mid.type = 'peaking'; mid.Q.value = 0.9;
    high.type = 'highshelf'; high.frequency.value = 4000;
    low.connect(mid); mid.connect(high);
    const set = (q: Record<string, number | string>) => { low.gain.value = num(q.low, 0); mid.gain.value = num(q.mid, 0); mid.frequency.value = num(q.midFreq, 1000); high.gain.value = num(q.high, 0); };
    set(p);
    return { input: low, output: high, set };
  },
  compressor(ctx, p) {
    const c = ctx.createDynamicsCompressor(), g = ctx.createGain();
    c.connect(g);
    const set = (q: Record<string, number | string>) => { c.threshold.value = num(q.threshold, -18); c.ratio.value = num(q.ratio, 4); c.attack.value = num(q.attack, 0.01); c.release.value = num(q.release, 0.2); c.knee.value = 6; g.gain.value = dbToGain(num(q.makeup, 3)); };
    set(p);
    return { input: c, output: g, set };
  },
  reverb(ctx, p) {
    const conv = ctx.createConvolver();
    const fx = wetDry(ctx, (i) => { i.connect(conv); return conv; }, num(p.mix, 0.25));
    let key = '';
    const set = (q: Record<string, number | string>) => {
      const k = `${num(q.size, 1.8)}|${num(q.decay, 2.5)}`;
      if (k !== key) { key = k; conv.buffer = impulse(ctx, num(q.size, 1.8), num(q.decay, 2.5)); }
      fx.wet.gain.value = num(q.mix, 0.25); fx.dry.gain.value = 1 - num(q.mix, 0.25) * 0.5;
    };
    set(p);
    return { input: fx.input, output: fx.output, set };
  },
  delay(ctx, p) {
    const d = ctx.createDelay(2.5), fb = ctx.createGain();
    d.connect(fb); fb.connect(d);
    const fx = wetDry(ctx, (i) => { i.connect(d); return d; }, num(p.mix, 0.25));
    const set = (q: Record<string, number | string>) => { d.delayTime.value = num(q.time, 0.32); fb.gain.value = Math.min(0.92, num(q.feedback, 0.35)); fx.wet.gain.value = num(q.mix, 0.25); fx.dry.gain.value = 1 - num(q.mix, 0.25) * 0.5; };
    set(p);
    return { input: fx.input, output: fx.output, set };
  },
  filter(ctx, p) {
    const f = ctx.createBiquadFilter();
    const set = (q: Record<string, number | string>) => { f.type = String(q.kind) === '1' || q.kind === 'highpass' ? 'highpass' : 'lowpass'; f.frequency.value = num(q.frequency, 8000); f.Q.value = num(q.q, 0.7); };
    set(p);
    return { input: f, output: f, set };
  },
  limiter(ctx, p) {
    const pre = ctx.createGain(), c = ctx.createDynamicsCompressor();
    pre.connect(c);
    const set = (q: Record<string, number | string>) => { c.threshold.value = num(q.ceiling, -1); c.ratio.value = 20; c.knee.value = 0; c.attack.value = 0.002; c.release.value = 0.1; };
    set(p);
    return { input: pre, output: c, set };
  },
};

/** Effects added by modules (`api.audio.register`), looked up by type. */
export type EffectLookup = (type: string) => { create?: EffectFactory['create'] } | undefined;

export function createEffect(ctx: AudioContext, fx: AudioFx, lookup?: EffectLookup): FxNode | null {
  const b = BUILTIN_EFFECTS[fx.type];
  if (b) return b(ctx, fx.params || {});
  const m = lookup?.(fx.type);
  try { return m?.create ? m.create(ctx, fx.params || {}) : null; } catch { return null; }
}

interface Strip { input: GainNode; duck: GainNode; out: GainNode; chain: FxNode[] }

/** The Web Audio graph for a mixer setting. */
export class MixGraph {
  readonly ctx: AudioContext;
  private strips = new Map<string, Strip>();
  private master: Strip;
  private voices = 0;
  private sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

  constructor(private settings: MixerSettings, ctx?: AudioContext, private lookup?: EffectLookup) {
    const AC: any = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    this.ctx = ctx || new AC();
    this.master = this.strip(settings.master.effects, settings.master.volume, false);
    this.master.out.connect(this.ctx.destination);
    for (const b of settings.buses) {
      const s = this.strip(b.effects, b.muted ? 0 : b.volume, true);
      s.out.connect(this.master.input);
      this.strips.set(b.id, s);
    }
    // Browsers start audio only after a click or key press.
    this.resume = () => { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); };
    globalThis.addEventListener?.('pointerdown', this.resume, { capture: true });
    globalThis.addEventListener?.('keydown', this.resume, { capture: true });
  }

  private resume: () => void;

  private strip(effects: AudioFx[], volume: number, withDuck: boolean): Strip {
    const input = this.ctx.createGain(), duck = this.ctx.createGain(), out = this.ctx.createGain();
    const chain = effects.filter((f) => f.enabled).map((f) => createEffect(this.ctx, f, this.lookup)).filter(Boolean) as FxNode[];
    let at: AudioNode = input;
    for (const fx of chain) { at.connect(fx.input); at = fx.output; }
    at.connect(withDuck ? duck : out);
    if (withDuck) duck.connect(out);
    out.gain.value = volume;
    return { input, duck, out, chain };
  }

  /** Route a media element into a bus. False when it cannot be routed (it then plays directly). */
  connect(el: HTMLMediaElement, bus: string): boolean {
    try {
      let src = this.sources.get(el);
      if (!src) { src = this.ctx.createMediaElementSource(el); this.sources.set(el, src); }
      src.disconnect();
      src.connect((this.strips.get(bus) || this.strips.get('sfx') || this.master).input);
      return true;
    } catch { return false; }
  }

  /** A voice started or stopped: lower or restore music. */
  voice(playing: boolean): void {
    const d = this.settings.duck;
    if (!d.enabled) return;
    this.voices = Math.max(0, this.voices + (playing ? 1 : -1));
    const music = this.strips.get('bgm');
    if (!music) return;
    const t = this.ctx.currentTime;
    const g = music.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this.voices ? dbToGain(d.amount) : 1, t + (this.voices ? 0.12 : Math.max(0.05, d.release)));
  }

  dispose(): void {
    globalThis.removeEventListener?.('pointerdown', this.resume, { capture: true });
    globalThis.removeEventListener?.('keydown', this.resume, { capture: true });
    for (const s of [...this.strips.values(), this.master]) for (const fx of s.chain) fx.dispose?.();
    this.ctx.close().catch(() => {});
  }
}
