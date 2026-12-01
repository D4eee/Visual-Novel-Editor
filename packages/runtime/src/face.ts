/**
 * Lip sync and blinking (1.5). While a line's voice plays, the speaker's mouth follows the
 * loudness of the recording (read once from the file; playback itself is untouched). When the
 * file cannot be read, or the line has no voice and the character asks for it, the mouth simply
 * opens and closes while the text types. Blinking closes the eyes for a moment every few seconds.
 */
import type { Character } from '@vne/core';

const RATE = 50; // loudness samples per second
const cache = new Map<string, Promise<Float32Array | null>>();
let decoder: BaseAudioContext | null = null;

/** Loudness of an audio file, 0–1, RATE samples a second (null when it cannot be read). */
export function loudness(url: string): Promise<Float32Array | null> {
  let p = cache.get(url);
  if (p) return p;
  p = (async () => {
    try {
      const AC: any = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
      if (!AC || typeof fetch !== 'function') return null;
      decoder = decoder || new AC();
      const buf = await (await fetch(url)).arrayBuffer();
      const audio: AudioBuffer = await new Promise((res, rej) => decoder!.decodeAudioData(buf, res, rej));
      const ch = audio.getChannelData(0);
      const step = Math.max(1, Math.floor(audio.sampleRate / RATE));
      const out = new Float32Array(Math.ceil(ch.length / step));
      let peak = 0;
      for (let i = 0; i < out.length; i++) {
        let s = 0;
        const end = Math.min(ch.length, (i + 1) * step);
        for (let k = i * step; k < end; k++) s += ch[k] * ch[k];
        out[i] = Math.sqrt(s / Math.max(1, end - i * step));
        if (out[i] > peak) peak = out[i];
      }
      if (peak > 0) for (let i = 0; i < out.length; i++) out[i] /= peak;
      return out;
    } catch { return null; }
  })();
  cache.set(url, p);
  return p;
}

export interface Speaking {
  characterId: string;
  voice: HTMLAudioElement | null;
  level: Float32Array | null;
}

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

export class Faces {
  speaking: Speaking | null = null;

  constructor(private clock: () => number, private typing: () => boolean) {}

  speak(characterId: string | null, voice: HTMLAudioElement | null, url: string | null): void {
    if (!characterId) { this.speaking = null; return; }
    const s: Speaking = { characterId, voice, level: null };
    this.speaking = s;
    if (voice && url) loudness(url).then((l) => { if (this.speaking === s) s.level = l; });
  }

  /** Is this character's mouth open right now? */
  mouthOpen(ch: Character): boolean {
    const s = this.speaking;
    const ls = ch.lipSync;
    if (!s || !ls?.enabled || s.characterId !== ch.id) return false;
    const v = s.voice;
    if (v && !v.paused && !v.ended) {
      if (s.level) return (s.level[Math.floor(v.currentTime * RATE)] ?? 0) > 0.22;
      return this.flap(ch.id);
    }
    if (!v && ls.whileTyping && this.typing()) return this.flap(ch.id);
    return false;
  }

  /** Are this character's eyes closed right now? */
  eyesClosed(ch: Character): boolean {
    const b = ch.blink;
    if (!b?.enabled) return false;
    const every = Math.max(1, b.every || 4);
    const t = this.clock() + (hash(ch.id) % 1000) / 1000 * every;
    // Each period has its own length (±30 %), so blinks do not look mechanical.
    const n = Math.floor(t / every);
    const jitter = ((hash(`${ch.id}:${n}`) % 600) / 1000 - 0.3) * every;
    const phase = t - n * every - (every * 0.5 + jitter * 0.5);
    return phase >= 0 && phase < 0.13;
  }

  private flap(id: string): boolean {
    const t = this.clock() * 9 + (hash(id) % 7);
    return Math.sin(t) + 0.35 * Math.sin(t * 2.3) > 0.1;
  }
}

/** The portrait to show, with lip sync and blinking applied. */
export function facePortrait(ch: Character, portraitId: string | null | undefined, open: boolean, closed: boolean): string | null | undefined {
  let id = portraitId ?? ch.portraits[0]?.id;
  if (!id) return portraitId;
  if (closed && ch.blink?.portraits?.[id]) id = ch.blink.portraits[id];
  else if (open && ch.lipSync?.portraits?.[id]) id = ch.lipSync.portraits[id];
  return id;
}
