/**
 * 2.3.2: pure helpers for the AI assistant (no editor state), so they can be tested on their own:
 * keeping the conversation within the model's room, run_batch references, stage-relative units.
 */

type Image = { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };
type Block = { type: 'text'; text: string } | Image | { type: 'tool_use'; id: string; name: string; input: any } | { type: 'tool_result'; tool_use_id: string; content: string | ({ type: 'text'; text: string } | Image)[]; is_error?: boolean };
export interface Message { role: 'user' | 'assistant'; content: string | Block[] }

class RefError extends Error {}
const fail = (msg: string): never => { throw new RefError(msg); };

/** Conversation size (characters of JSON) kept before older tool results are shortened. */
export const CONTEXT_BUDGET = 320_000;
export const MIN_BUDGET = 24_000;

export const TRIM_NOTE = '…(older result shortened to save room; call the tool again if you need it)';
export const sizeOf = (m: Message[]) => JSON.stringify(m).length;
const isUserTurn = (m: Message) => m.role === 'user' && (typeof m.content === 'string' || !m.content.some((b) => b.type === 'tool_result'));

/**
 * 2.3.2: keep the conversation within a size budget so long sessions and small-context models keep
 * working: first older tool results, pictures and long tool inputs are shortened, then the oldest
 * whole exchanges are dropped (always at a user turn, so tool calls keep their results).
 */
export function compactMessages(messages: Message[], budget: number, keepLast = 4): Message[] {
  if (sizeOf(messages) <= budget) return messages;
  const end = Math.max(0, messages.length - keepLast);
  // Only older messages are copied and shortened; the latest ones stay as they are (same objects).
  const out: Message[] = messages.map((m, i) => (i < end ? { ...m, content: Array.isArray(m.content) ? [...m.content] : m.content } : m));
  const shortStr = (v: any, n: number): any => {
    if (typeof v === 'string') return v.length > n ? `${v.slice(0, n)}${TRIM_NOTE}` : v;
    if (Array.isArray(v)) return v.length > 40 ? [...v.slice(0, 40).map((x) => shortStr(x, n)), TRIM_NOTE] : v.map((x) => shortStr(x, n));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shortStr(x, n)]));
    return v;
  };
  for (const limit of [1200, 300]) {
    for (let i = 0; i < end; i++) {
      const m = out[i];
      if (!Array.isArray(m.content)) continue;
      m.content = m.content.map((b): Block => {
        if (b.type === 'image') return { type: 'text', text: '(picture removed to save room)' };
        if (b.type === 'tool_result') {
          const text = typeof b.content === 'string' ? b.content : b.content.map((x) => (x.type === 'text' ? x.text : '(picture removed to save room)')).join('\n');
          return { ...b, content: text.length > limit ? `${text.slice(0, limit)}${TRIM_NOTE}` : text };
        }
        if (b.type === 'tool_use') return { ...b, input: shortStr(b.input, limit) };
        return b;
      });
      if (sizeOf(out) <= budget) return out;
    }
  }
  // Still too big: drop the oldest exchanges, cutting at a user turn.
  let msgs = out;
  while (sizeOf(msgs) > budget) {
    const cut = msgs.findIndex((m, i) => i > 0 && i <= msgs.length - keepLast && isUserTurn(m));
    if (cut <= 0) break;
    msgs = msgs.slice(cut);
  }
  if (msgs !== out && typeof msgs[0]?.content === 'string') msgs = [{ role: 'user', content: `(Earlier parts of this conversation were removed to save room.)\n\n${msgs[0].content}` }, ...msgs.slice(1)];
  // The latest exchanges alone are too big: shorten all but the very last message as well.
  if (keepLast > 1 && sizeOf(msgs) > budget) return compactMessages(msgs, budget, 1);
  return msgs;
}


/** run_batch: replace {"$ref": "N.path"} objects and "$N.path" strings with fields of earlier results. */
export function resolveRefs(v: any, results: any[]): any {
  const pick = (ref: string): any => {
    const m = /^\$?(\d+)((?:\.[\w-]+|\[\d+\])*)$/.exec(ref.trim());
    if (!m) fail(`Bad reference "${ref}" (use "N.field", e.g. "0.element_id")`);
    const n = Number(m![1]);
    if (n >= results.length) fail(`Reference "${ref}" points to call ${n}, which has not run yet`);
    let x = results[n];
    if (x === undefined) fail(`Reference "${ref}": call ${n} failed`);
    for (const part of m![2].match(/\.[\w-]+|\[\d+\]/g) || []) x = x?.[part.startsWith('[') ? Number(part.slice(1, -1)) : part.slice(1)];
    if (x === undefined) fail(`Reference "${ref}" is empty (no such field in call ${n}'s result)`);
    return x;
  };
  if (typeof v === 'string') return /^\$\d+(?:\.[\w-]+|\[\d+\])+$/.test(v) ? pick(v) : v;
  if (Array.isArray(v)) return v.map((x) => resolveRefs(x, results));
  if (v && typeof v === 'object') {
    if (typeof v.$ref === 'string' && Object.keys(v).length === 1) return pick(v.$ref);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveRefs(x, results)]));
  }
  return v;
}

/**
 * Stage-relative units. "50%" for x / width (and other horizontal sizes) is half the stage width,
 * for y / height half its height; "10vw" / "10vh" are always of the width / height. Numbers and
 * other strings pass through unchanged.
 */
const H_KEYS = new Set(['x', 'width', 'radiusX', 'offsetX', 'textWidth', 'maxWidth']);
const V_KEYS = new Set(['y', 'height', 'radiusY', 'offsetY']);
export function stageUnit(key: string, v: any, W: number, H: number): any {
  if (typeof v !== 'string') return v;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(%|vw|vh)\s*$/i.exec(v);
  if (!m) return v;
  const unit = m[2].toLowerCase();
  const base = unit === 'vw' ? W : unit === 'vh' ? H : H_KEYS.has(key) ? W : V_KEYS.has(key) ? H : null;
  if (base == null) return v;
  return Math.round((Number(m[1]) / 100) * base * 100) / 100;
}
