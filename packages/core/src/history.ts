import { produce, Recipe } from './produce';

export interface HistoryEntry<T> {
  state: T;
  label: string;
  time: number;
  mergeKey?: string;
}

export interface UpdateOptions {
  /** Consecutive updates with the same key within `mergeWindow` collapse into one undo step (drags, typing). */
  mergeKey?: string;
  mergeWindow?: number;
  /** Do not create an undo step (e.g. view-state changes). */
  transient?: boolean;
}

/**
 * Snapshot-based undo/redo over immutable state. Because updates are made with
 * copy-on-write `produce`, every snapshot shares unchanged branches with its
 * neighbours, so keeping hundreds of steps costs little memory.
 */
export class History<T> {
  protected past: HistoryEntry<T>[] = [];
  protected future: HistoryEntry<T>[] = [];
  protected present: T;
  protected listeners = new Set<() => void>();
  protected savedState: T;
  limit = 300;

  constructor(initial: T) {
    this.present = initial;
    this.savedState = initial;
  }

  get state(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoLabel(): string | null {
    return this.past.length ? this.past[this.past.length - 1].label : null;
  }

  get redoLabel(): string | null {
    return this.future.length ? this.future[this.future.length - 1].label : null;
  }

  get dirty(): boolean {
    return this.present !== this.savedState;
  }

  markSaved(state: T = this.present): void {
    this.savedState = state;
    this.notify();
  }

  update(label: string, recipe: Recipe<T>, opts: UpdateOptions = {}): T {
    const next = produce(this.present, recipe);
    if (next === this.present) return next;
    this.commit(label, next, opts);
    return next;
  }

  /** Replace the state with an already-computed value. */
  commit(label: string, next: T, opts: UpdateOptions = {}): void {
    if (next === this.present) return;
    if (!opts.transient) {
      const last = this.past[this.past.length - 1];
      const now = Date.now();
      const window = opts.mergeWindow ?? 1200;
      if (opts.mergeKey && last && last.mergeKey === opts.mergeKey && now - last.time < window) {
        last.time = now; // keep the original "before" state, extend the window
      } else {
        this.past.push({ state: this.present, label, time: now, mergeKey: opts.mergeKey });
        if (this.past.length > this.limit) this.past.shift();
      }
      this.future = [];
    }
    this.present = next;
    this.notify();
  }

  undo(): string | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ state: this.present, label: entry.label, time: Date.now() });
    this.present = entry.state;
    this.notify();
    return entry.label;
  }

  redo(): string | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ state: this.present, label: entry.label, time: Date.now() });
    this.present = entry.state;
    this.notify();
    return entry.label;
  }

  /** The steps, oldest first: what can be undone, and what can be redone (next first). */
  steps(): { past: { label: string; time: number }[]; future: { label: string; time: number }[] } {
    return {
      past: this.past.map((e) => ({ label: e.label, time: e.time })),
      future: [...this.future].reverse().map((e) => ({ label: e.label, time: e.time })),
    };
  }

  /** Undo (n < 0) or redo (n > 0) several steps at once. */
  go(n: number): void {
    for (let i = 0; i < Math.abs(n); i++) if (!(n < 0 ? this.undo() : this.redo())) break;
  }

  /** Reset without history, e.g. after loading a file. */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.present = state;
    this.savedState = state;
    this.notify();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  protected notify(): void {
    for (const fn of [...this.listeners]) fn();
  }
}
