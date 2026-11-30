/**
 * Undo history for a shared (collaborative) project. Each step stores the operations this
 * user made and their inverse; undo applies the inverse to the current state — which also
 * holds other people's changes — and leaves alone values someone else has changed since.
 * Every local change (edits, undo, redo) is reported to `onLocal` so it can be sent.
 */
import { History, UpdateOptions } from './history';
import { Op, applyOps, diff, pathKey, undoOps } from './collab';

interface Step { label: string; fwd: Op[]; inv: Op[]; time: number; mergeKey?: string }

export class SyncedHistory<T> extends History<T> {
  private undos: Step[] = [];
  private redos: Step[] = [];
  /** Set by the sync client: unsaved changes in the shared project. */
  unsaved = false;
  /** Called for every change made here (not for changes from others). */
  onLocal: (ops: Op[], label: string) => void = () => {};
  /** Checks a change before it is made (roles and assignments): returns why not, or null. */
  check: (ops: Op[], before: T) => unknown = () => null;
  /** Called when `check` refused a change (nothing was changed). */
  onDenied: (why: unknown, label: string) => void = () => {};
  /** Called when an undo or redo could not restore everything (someone changed it since). */
  onSkipped: (n: number) => void = () => {};

  override get canUndo(): boolean { return this.undos.length > 0; }
  override get canRedo(): boolean { return this.redos.length > 0; }
  override get undoLabel(): string | null { return this.undos.length ? this.undos[this.undos.length - 1].label : null; }
  override get redoLabel(): string | null { return this.redos.length ? this.redos[this.redos.length - 1].label : null; }
  override get dirty(): boolean { return this.unsaved; }

  override markSaved(state: T = this.present): void { this.savedState = state; this.notify(); }

  override commit(label: string, next: T, opts: UpdateOptions = {}): void {
    if (next === this.present) return;
    const fwd = diff(this.present, next);
    if (!fwd.length) { this.present = next; this.notify(); return; }
    const why = this.check(fwd, this.present);
    if (why) { this.onDenied(why, label); this.notify(); return; }
    const inv = diff(next, this.present);
    if (!opts.transient) {
      const last = this.undos[this.undos.length - 1];
      const now = Date.now();
      if (opts.mergeKey && last && last.mergeKey === opts.mergeKey && now - last.time < (opts.mergeWindow ?? 1200)) {
        last.fwd = compact([...last.fwd, ...fwd], 'last');
        last.inv = compact([...inv, ...last.inv], 'last');
        last.time = now;
      } else {
        this.undos.push({ label, fwd, inv, time: now, mergeKey: opts.mergeKey });
        if (this.undos.length > this.limit) this.undos.shift();
      }
      this.redos = [];
    }
    this.present = next;
    this.onLocal(fwd, label);
    this.notify();
  }

  override undo(): string | null { return this.flip(this.undos, this.redos); }
  override redo(): string | null { return this.flip(this.redos, this.undos); }

  private flip(from: Step[], to: Step[]): string | null {
    const step = from.pop();
    if (!step) return null;
    const before = this.present;
    const { ops, skipped } = undoOps(before, step.fwd, step.inv);
    const why = ops.length ? this.check(ops, before) : null;
    if (why) { from.push(step); this.onDenied(why, step.label); this.notify(); return null; }
    if (skipped) this.onSkipped(skipped);
    const after = applyOps(before, ops);
    to.push({ label: step.label, fwd: ops, inv: ops.length ? diff(after, before) : [], time: Date.now() });
    if (after !== before) {
      this.present = after;
      this.onLocal(ops, step.label);
    }
    this.notify();
    return step.label;
  }

  override steps() {
    return {
      past: this.undos.map((e) => ({ label: e.label, time: e.time })),
      future: [...this.redos].reverse().map((e) => ({ label: e.label, time: e.time })),
    };
  }

  /** Replace the state with one that includes other people's changes (no undo step, not sent). */
  applyRemote(next: T): void {
    if (next === this.present) return;
    this.present = next;
    this.notify();
  }

  override reset(state: T): void {
    this.undos = [];
    this.redos = [];
    super.reset(state);
  }
}

/**
 * Collapse runs of `set` operations on the same paths (drags, typing): keep one per path.
 * `last` keeps the last occurrence in list order. Lists with structural operations stay as they are.
 */
function compact(ops: Op[], _keep: 'last'): Op[] {
  if (!ops.every((o) => o.k === 'set')) return ops;
  const byPath = new Map<string, Op>();
  for (const o of ops) { const k = pathKey(o.p); byPath.delete(k); byPath.set(k, o); }
  return [...byPath.values()];
}
