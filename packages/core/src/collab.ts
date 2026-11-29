/**
 * Changes as operations, for real-time collaboration.
 *
 * A change is a list of operations on paths into the project. Path segments are object keys
 * (strings) or `{ id }` for an element of an *id array* (an array whose elements are objects
 * with unique string `id`s: layers, lines, tracks, keyframes, blocks, characters…). Elements
 * are addressed by id, not position, so concurrent edits of different elements, inserts and
 * removals all survive. Other arrays are values: they are replaced as a whole.
 *
 * Operations:
 *  - `set`  write a value at a path (object key, or a whole id-array element)
 *  - `del`  delete an object key
 *  - `ins`  insert an element into an id array, after the element `after` (null: at the start)
 *  - `rm`   remove an element from an id array
 *  - `ord`  reorder the listed elements of an id array (others keep their places)
 *
 * Operations whose path no longer exists (the element was deleted by someone else) are skipped.
 */
import { produce } from './produce';

export type Seg = string | { id: string };
export type Op =
  | { k: 'set'; p: Seg[]; v: unknown }
  | { k: 'del'; p: Seg[] }
  | { k: 'ins'; p: Seg[]; v: unknown; after: string | null }
  | { k: 'rm'; p: Seg[]; id: string }
  | { k: 'ord'; p: Seg[]; ids: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** An array of objects with unique string ids (an empty array qualifies). */
export function isIdArray(a: unknown): a is { id: string }[] {
  if (!Array.isArray(a)) return false;
  const seen = new Set<string>();
  for (const e of a) {
    if (!isObj(e) || typeof e.id !== 'string' || seen.has(e.id)) return false;
    seen.add(e.id);
  }
  return true;
}

/** The operations that turn `a` into `b` (structurally shared values are skipped quickly). */
export function diff(a: unknown, b: unknown, path: Seg[] = [], out: Op[] = []): Op[] {
  if (a === b) return out;
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(b)) {
      const bv = b[k];
      if (!(k in a) || a[k] === undefined) { if (bv !== undefined) out.push({ k: 'set', p: [...path, k], v: bv }); continue; }
      if (bv === undefined) { out.push({ k: 'del', p: [...path, k] }); continue; }
      diff(a[k], bv, [...path, k], out);
    }
    for (const k of Object.keys(a)) if (!(k in b) && a[k] !== undefined) out.push({ k: 'del', p: [...path, k] });
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b) && path.length && isIdArray(a) && isIdArray(b) && (a.length || b.length)) {
    const oldIds = new Map(a.map((e) => [e.id, e]));
    const newIds = new Map(b.map((e) => [e.id, e]));
    for (const e of a) if (!newIds.has(e.id)) out.push({ k: 'rm', p: path, id: e.id });
    const keptOld = a.filter((e) => newIds.has(e.id)).map((e) => e.id);
    const keptNew = b.filter((e) => oldIds.has(e.id)).map((e) => e.id);
    if (keptOld.some((id, i) => id !== keptNew[i])) out.push({ k: 'ord', p: path, ids: keptNew });
    let prev: string | null = null;
    for (const e of b) {
      const o = oldIds.get(e.id);
      if (!o) out.push({ k: 'ins', p: path, v: e, after: prev });
      else diff(o, e, [...path, { id: e.id }], out);
      prev = e.id;
    }
    return out;
  }
  if (!path.length) throw new Error('diff: the root cannot be replaced');
  out.push({ k: 'set', p: path, v: b });
  return out;
}

/** Follow a path in a (draft) value; undefined when a step is missing. */
export function getAt(root: unknown, path: Seg[]): any {
  let cur: any = root;
  for (const s of path) {
    if (cur == null) return undefined;
    if (typeof s === 'string') cur = isObj(cur) ? cur[s] : undefined;
    else cur = Array.isArray(cur) ? cur.find((e: any) => e && e.id === s.id) : undefined;
  }
  return cur;
}

const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/** Apply operations to a draft (inside `produce`). Returns how many were applied. */
export function applyToDraft(draft: any, ops: Op[]): number {
  let n = 0;
  for (const op of ops) {
    if (op.k === 'ins' || op.k === 'rm' || op.k === 'ord') {
      let arr = getAt(draft, op.p);
      if (arr === undefined && op.k === 'ins') {
        // The array may not exist yet (a key added by the same change): create it.
        const parent = getAt(draft, op.p.slice(0, -1));
        const last = op.p[op.p.length - 1];
        if (isObj(parent) && typeof last === 'string') { parent[last] = []; arr = parent[last]; }
      }
      if (!Array.isArray(arr)) continue;
      if (op.k === 'ins') {
        const v: any = clone(op.v);
        if (!isObj(v) || typeof v.id !== 'string') continue;
        if (arr.some((e: any) => e && e.id === v.id)) continue; // delivered twice
        const at = op.after === null ? 0 : arr.findIndex((e: any) => e && e.id === op.after) + 1;
        arr.splice(at <= 0 && op.after !== null ? arr.length : at, 0, v);
      } else if (op.k === 'rm') {
        const i = arr.findIndex((e: any) => e && e.id === op.id);
        if (i < 0) continue;
        arr.splice(i, 1);
      } else {
        const want = new Set(op.ids);
        const slots: number[] = [];
        arr.forEach((e: any, i: number) => { if (e && want.has(e.id)) slots.push(i); });
        const byId = new Map(slots.map((i) => [arr[i].id, arr[i]]));
        const ordered = op.ids.filter((id) => byId.has(id)).map((id) => byId.get(id));
        slots.forEach((slot, i) => { arr[slot] = ordered[i]; });
      }
      n++;
      continue;
    }
    if (!op.p.length) continue;
    const parent = getAt(draft, op.p.slice(0, -1));
    const last = op.p[op.p.length - 1];
    if (typeof last === 'string') {
      if (!isObj(parent)) continue;
      if (op.k === 'del') { if (!(last in parent)) continue; delete parent[last]; }
      else parent[last] = clone(op.v);
    } else {
      if (!Array.isArray(parent)) continue;
      const i = parent.findIndex((e: any) => e && e.id === last.id);
      if (i < 0) continue;
      if (op.k === 'del') parent.splice(i, 1);
      else parent[i] = clone(op.v);
    }
    n++;
  }
  return n;
}

export function applyOps<T>(state: T, ops: Op[]): T {
  if (!ops.length) return state;
  return produce(state, (d: any) => { applyToDraft(d, ops); });
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => deepEqual(x, bb[i]));
  }
  const ka = Object.keys(a as object).filter((k) => (a as any)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as any)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as any)[k], (b as any)[k]));
}

const pathKey = (p: Seg[]) => p.map((s) => (typeof s === 'string' ? s : `#${s.id}`)).join('/');
export { pathKey };

/**
 * Undo of one's own change in a shared document: apply the inverse operations, except where
 * someone else has changed the value since (the current value is no longer the one this
 * change wrote). Returns the operations that actually apply, as a new change.
 */
export function undoOps<T>(current: T, forward: Op[], inverse: Op[]): { ops: Op[]; skipped: number } {
  const wrote = new Map<string, unknown>();
  for (const op of forward) if (op.k === 'set') wrote.set(pathKey(op.p), op.v);
  let skipped = 0;
  const keep = inverse.filter((op) => {
    if (op.k !== 'set' && op.k !== 'del') return true;
    const key = pathKey(op.p);
    if (!wrote.has(key)) return true; // the inverse of an insert / delete of a key that was created
    const ok = deepEqual(getAt(current, op.p), wrote.get(key));
    if (!ok) skipped++;
    return ok;
  });
  const next = applyOps(current, keep);
  return { ops: next === current ? [] : diff(current, next), skipped };
}

/** Paths a change touches (for "someone just changed this" notices and locks). */
export function touchedPaths(ops: Op[]): string[] {
  return ops.map((op) => pathKey(op.k === 'ins' ? [...op.p, { id: String((op.v as any)?.id) }] : op.k === 'rm' ? [...op.p, { id: op.id }] : op.p));
}
