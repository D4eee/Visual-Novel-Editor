/**
 * Blocks on the timeline (2.3):
 * - the hat "when [animation] reaches [seconds] s" (`core.atTime`), a time cue;
 * - how long the built-in blocks take (`BlockDef.timing`);
 * - `scriptSchedule`: when each block of a page's scripts runs on an animation's
 *   timeline, for the editor to draw and drag.
 */
import type { AnimationClip, Block, BlockDef, Engine, SceneData, ScriptStack } from '@vne/core';
import { clipEnd } from '../animation';

export const TIME_CUE_BLOCK = 'core.atTime';

/** How long built-in blocks take: the seconds argument and whether the script waits. */
const TIMING: Record<string, BlockDef['timing']> = {
  'core.wait': { seconds: 'seconds', waits: true },
  'core.tweenProp': { seconds: 'seconds', waits: 'wait' },
  'core.shakeScreen': { seconds: 'seconds', waits: true },
  'core.flashScreen': { seconds: 'seconds', waits: true },
  'core.glideTo': { seconds: 'seconds', waits: true },
  'core.spinTo': { seconds: 'seconds', waits: true },
  'core.glideBy': { seconds: 'seconds', waits: true },
  'core.scaleTo': { seconds: 'seconds', waits: true },
  'core.fadeIn': { seconds: 'seconds', waits: true },
  'core.fadeOut': { seconds: 'seconds', waits: true },
  'core.switchCamera': { seconds: 'seconds', waits: 'wait' },
  'core.cameraFocus': { seconds: 'seconds', waits: true },
  'core.cameraLookAt': { seconds: 'seconds', waits: true },
};

export function registerTimelineBlocks(engine: Engine): void {
  engine.blocks.register({
    id: TIME_CUE_BLOCK, category: 'events', shape: 'hat', label: 'block.atTime', context: 'scene', event: 'anim.time',
    args: [{ id: 'anim', type: 'animation' }, { id: 'seconds', type: 'number', default: 1 }],
    matches: (e, a) => {
      if (e.animId !== a.anim) return false;
      const s = Math.max(0, Number(a.seconds) || 0);
      return e.from < s - 1e-9 && s <= e.to + 1e-9;
    },
  }, 'core');
  for (const [id, timing] of Object.entries(TIMING)) {
    const def = engine.blocks.get(id);
    if (def && !def.timing) def.timing = timing;
  }
}

/** A number typed into a block's argument (a literal), or null when it is computed. */
export function literalNumber(v: any): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  if (v && typeof v === 'object' && v.k === 'lit') { const n = Number(v.v); return Number.isFinite(n) ? n : null; }
  return null;
}

function literalBool(v: any): boolean {
  if (v && typeof v === 'object' && v.k === 'lit') return !!v.v;
  return !!v;
}

/** One block placed on the timeline. */
export interface ScheduledBlock {
  stackId: string;
  blockId: string;
  type: string;
  /** When it starts (seconds on the animation's timeline). */
  start: number;
  /** How long it takes (0 = instant). */
  duration: number;
  /** The script waits for it to finish. */
  waits: boolean;
  /** The argument holding its length (to change it by dragging). */
  secondsArg?: string;
  /** Its length is computed while playing (shown with its default). */
  dynamic?: boolean;
  /** The element it works on (its first element argument). */
  layerId?: string;
}

/** A script that starts on the timeline: when the page starts (time 0) or at a time cue. */
export interface ScheduledScript {
  stackId: string;
  /** The hat: page start or a time cue. */
  hatType: string;
  start: number;
  /** The script is followed until here: a block whose length can't be known ends it. */
  end: number;
  /** The script goes on after `end` in a way the timeline can't show. */
  openEnded: boolean;
  blocks: ScheduledBlock[];
  /** The element most of its blocks work on (to put the script in that element's row). */
  layerId?: string;
}

const START_HATS = new Set(['core.whenSceneStarts', 'core.whenPageStarts']);

/**
 * When the blocks of a page's scripts run on an animation's timeline. Scripts that start
 * when the page starts are shown on the animations that play by themselves; time cues on
 * the animation they name. A script is followed block by block while the length of each
 * block is known (waits, moves, fades with typed seconds…).
 */
export function scriptSchedule(engine: Engine, scene: SceneData, clip: AnimationClip, stacks: ScriptStack[] = scene.scripts): ScheduledScript[] {
  const out: ScheduledScript[] = [];
  for (const st of stacks) {
    if (!st.hat || st.enabled === false) continue;
    let start: number | null = null;
    if (st.hat.type === TIME_CUE_BLOCK && st.hat.args.anim === clip.id) start = Math.max(0, literalNumber(st.hat.args.seconds) ?? 0);
    else if (START_HATS.has(st.hat.type) && clip.autoplay) {
      // "When the page starts" with a page argument only counts on that page — the caller passes this page's scripts.
      start = 0;
    }
    if (start === null) continue;
    const blocks: ScheduledBlock[] = [];
    let t = start;
    let openEnded = false;
    for (const b of st.body || []) {
      const def = engine.blocks.get(b.type);
      if (!def) continue;
      const layerId = firstLayer(def, b);
      if (def.shape === 'c' || def.shape === 'c-else' || b.type === 'core.waitUntil') { openEnded = true; blocks.push({ stackId: st.id, blockId: b.id, type: b.type, start: t, duration: 0, waits: true, dynamic: true, layerId }); break; }
      if (def.timing) {
        const raw = literalNumber(b.args[def.timing.seconds]);
        const argDef = def.args.find((a) => a.id === def.timing!.seconds);
        const secs = Math.max(0, raw ?? Number(argDef?.default ?? 0) ?? 0);
        const waits = def.timing.waits === true || (typeof def.timing.waits === 'string' && literalBool(b.args[def.timing.waits]));
        blocks.push({ stackId: st.id, blockId: b.id, type: b.type, start: t, duration: secs, waits, secondsArg: def.timing.seconds, dynamic: raw === null ? true : undefined, layerId });
        if (waits) t += secs;
        continue;
      }
      if (b.type === 'core.playAnimation') {
        const anim = scene.animations.find((a) => a.id === b.args.anim);
        const waits = literalBool(b.args.wait);
        const d = anim ? clipEnd(anim) : 0;
        blocks.push({ stackId: st.id, blockId: b.id, type: b.type, start: t, duration: d, waits, layerId });
        if (waits) { if (!anim || anim.loop) { openEnded = true; break; } t += d; }
        continue;
      }
      // A block that waits for something else (a "wait" switch that is on) ends what can be shown.
      const waitArg = def.args.find((a) => a.id === 'wait' && a.type === 'boolean');
      if (waitArg && literalBool(b.args.wait)) { openEnded = true; blocks.push({ stackId: st.id, blockId: b.id, type: b.type, start: t, duration: 0, waits: true, dynamic: true, layerId }); break; }
      blocks.push({ stackId: st.id, blockId: b.id, type: b.type, start: t, duration: 0, waits: false, layerId });
      if (def.endsScript || def.shape === 'cap') break;
    }
    const counts = new Map<string, number>();
    for (const x of blocks) if (x.layerId) counts.set(x.layerId, (counts.get(x.layerId) || 0) + 1);
    const layerId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    out.push({ stackId: st.id, hatType: st.hat.type, start, end: Math.max(t, ...blocks.map((x) => x.start + x.duration)), openEnded, blocks, layerId });
  }
  return out;
}

function firstLayer(def: BlockDef, b: Block): string | undefined {
  for (const a of def.args) {
    if (a.type !== 'layer') continue;
    const v = b.args[a.id];
    if (typeof v === 'string' && v && !v.startsWith('@') && !v.startsWith('#')) return v;
  }
  return undefined;
}

/**
 * Move a scheduled block to start at `to` by changing the wait before it (adds a wait when
 * there is none; a time cue's own time moves when it is the first block). Mutates the draft
 * stack and returns true when something changed.
 */
export function moveScheduledBlock(engine: Engine, stack: ScriptStack, blockId: string, delta: number, newWaitId: () => string): boolean {
  const body = stack.body || [];
  const i = body.findIndex((b) => b.id === blockId);
  if (i < 0 || Math.abs(delta) < 1e-6) return false;
  const prev = body[i - 1];
  if (prev && prev.type === 'core.wait') {
    const cur = literalNumber(prev.args.seconds) ?? 0;
    const next = Math.max(0, Math.round((cur + delta) * 1000) / 1000);
    if (next <= 1e-6) body.splice(i - 1, 1); else prev.args.seconds = next;
    return true;
  }
  if (i === 0 && stack.hat.type === TIME_CUE_BLOCK) {
    stack.hat.args.seconds = Math.max(0, Math.round(((literalNumber(stack.hat.args.seconds) ?? 0) + delta) * 1000) / 1000);
    return true;
  }
  if (delta <= 0) return false;
  const waitDef = engine.blocks.get('core.wait');
  if (!waitDef) return false;
  body.splice(i, 0, { id: newWaitId(), type: 'core.wait', args: { seconds: Math.round(delta * 1000) / 1000 } });
  return true;
}
