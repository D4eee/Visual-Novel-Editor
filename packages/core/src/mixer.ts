/**
 * Mixer (1.6): audio buses (music, sound effects, voice, ambience and your own), each with a
 * volume, mute and a chain of effects, a master bus, and music ducking while voices play. The
 * runtime builds a Web Audio graph from this; modules can add effects of their own.
 */
import type { Id, Project } from './types';

export interface AudioFx {
  id: Id;
  type: string;
  enabled: boolean;
  params: Record<string, number | string>;
}

export interface MixBus {
  /** bgm, sfx, voice, ambient, or an id of your own. */
  id: string;
  name: string;
  /** Linear gain, 0–2 (1 = unchanged). */
  volume: number;
  muted: boolean;
  effects: AudioFx[];
  /** Players get a volume slider for it in Settings. */
  player: boolean;
}

export interface MixerSettings {
  buses: MixBus[];
  master: { volume: number; effects: AudioFx[] };
  duck: { enabled: boolean; /** dB, negative */ amount: number; release: number };
}

export interface FxParamDef { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string; options?: string[] }
export interface FxDef { type: string; label: string; params: FxParamDef[] }

/** Built-in effects (labels are i18n keys). */
export const BUILTIN_FX: FxDef[] = [
  { type: 'eq', label: 'fx.eq', params: [
    { key: 'low', label: 'fx.low', min: -24, max: 24, step: 0.5, default: 0, unit: 'dB' },
    { key: 'mid', label: 'fx.mid', min: -24, max: 24, step: 0.5, default: 0, unit: 'dB' },
    { key: 'midFreq', label: 'fx.midFreq', min: 200, max: 6000, step: 10, default: 1000, unit: 'Hz' },
    { key: 'high', label: 'fx.high', min: -24, max: 24, step: 0.5, default: 0, unit: 'dB' },
  ] },
  { type: 'compressor', label: 'fx.compressor', params: [
    { key: 'threshold', label: 'fx.threshold', min: -60, max: 0, step: 1, default: -18, unit: 'dB' },
    { key: 'ratio', label: 'fx.ratio', min: 1, max: 20, step: 0.5, default: 4 },
    { key: 'attack', label: 'fx.attack', min: 0, max: 0.5, step: 0.001, default: 0.01, unit: 's' },
    { key: 'release', label: 'fx.release', min: 0.01, max: 1, step: 0.01, default: 0.2, unit: 's' },
    { key: 'makeup', label: 'fx.makeup', min: 0, max: 24, step: 0.5, default: 3, unit: 'dB' },
  ] },
  { type: 'reverb', label: 'fx.reverb', params: [
    { key: 'size', label: 'fx.size', min: 0.2, max: 6, step: 0.1, default: 1.8, unit: 's' },
    { key: 'decay', label: 'fx.decay', min: 0.5, max: 8, step: 0.1, default: 2.5 },
    { key: 'mix', label: 'fx.mix', min: 0, max: 1, step: 0.01, default: 0.25 },
  ] },
  { type: 'delay', label: 'fx.delay', params: [
    { key: 'time', label: 'fx.time', min: 0.02, max: 2, step: 0.01, default: 0.32, unit: 's' },
    { key: 'feedback', label: 'fx.feedback', min: 0, max: 0.9, step: 0.01, default: 0.35 },
    { key: 'mix', label: 'fx.mix', min: 0, max: 1, step: 0.01, default: 0.25 },
  ] },
  { type: 'filter', label: 'fx.filter', params: [
    { key: 'kind', label: 'fx.kind', min: 0, max: 1, step: 1, default: 0, options: ['lowpass', 'highpass'] },
    { key: 'frequency', label: 'fx.frequency', min: 20, max: 20000, step: 10, default: 8000, unit: 'Hz' },
    { key: 'q', label: 'fx.q', min: 0.1, max: 20, step: 0.1, default: 0.7 },
  ] },
  { type: 'limiter', label: 'fx.limiter', params: [
    { key: 'ceiling', label: 'fx.ceiling', min: -24, max: 0, step: 0.5, default: -1, unit: 'dB' },
  ] },
];

export const DEFAULT_BUSES: MixBus[] = [
  { id: 'bgm', name: 'Music', volume: 1, muted: false, effects: [], player: true },
  { id: 'sfx', name: 'Sound effects', volume: 1, muted: false, effects: [], player: true },
  { id: 'voice', name: 'Voice', volume: 1, muted: false, effects: [], player: true },
  { id: 'ambient', name: 'Ambience', volume: 1, muted: false, effects: [], player: false },
];

export function defaultMixer(): MixerSettings {
  return { buses: DEFAULT_BUSES.map((b) => ({ ...b, effects: [] })), master: { volume: 1, effects: [] }, duck: { enabled: false, amount: -8, release: 0.6 } };
}

export function mixerOf(p: Project): MixerSettings {
  const m = (p as any).mixer as MixerSettings | undefined;
  if (!m || !Array.isArray(m.buses)) return defaultMixer();
  const buses = [...m.buses];
  for (const d of DEFAULT_BUSES) if (!buses.some((b) => b.id === d.id)) buses.push({ ...d, effects: [] });
  const master = { ...{ volume: 1, effects: [] as AudioFx[] }, ...(m.master || {}) };
  const duck = { ...{ enabled: false, amount: -8, release: 0.6 }, ...(m.duck || {}) };
  return { buses, master, duck };
}

/** Whether the mixer changes anything (otherwise the runtime keeps plain volume control). */
export function mixerActive(p: Project): boolean {
  const m = (p as any).mixer as MixerSettings | undefined;
  if (!m) return false;
  const fx = (list: AudioFx[]) => list.some((f) => f.enabled);
  return m.duck?.enabled || fx(m.master?.effects || []) || (m.master?.volume ?? 1) !== 1
    || m.buses.some((b) => b.muted || b.volume !== 1 || fx(b.effects) || !DEFAULT_BUSES.some((d) => d.id === b.id));
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (g: number) => (g <= 0 ? -Infinity : 20 * Math.log10(g));
