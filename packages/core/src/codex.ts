/**
 * Codex (1.6): an in-game encyclopedia. Entries are unlocked the first time their name (or an
 * alias) appears in a shown line, or by the "Unlock codex entry" block. In dialogue, known terms
 * are underlined and can be clicked to read the entry.
 */
import type { Id, Project } from './types';

export interface CodexEntry {
  id: Id;
  name: string;
  aliases: string[];
  category: string;
  assetId?: Id | null;
  text: string;
  /** mention: the first time it is said; manual: only by the block; always: from the start. */
  unlock: 'mention' | 'manual' | 'always';
}

export interface Codex {
  entries: CodexEntry[];
  /** Underline known terms in dialogue (click to read). */
  underline: boolean;
}

export function codexOf(p: Project): Codex {
  const c = (p as any).codex;
  return c && Array.isArray(c.entries) ? { underline: true, ...c } : { entries: [], underline: true };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isWordChar = (c: string | undefined) => !!c && /[A-Za-z0-9_À-ɏ]/.test(c);

export interface TermMatch { start: number; end: number; entryId: Id }

/**
 * Where entry names and aliases occur in plain text. Longer names win; Latin names only match
 * whole words (case-insensitive), other scripts match anywhere.
 */
export function findTerms(text: string, entries: CodexEntry[]): TermMatch[] {
  const terms: { t: string; id: Id }[] = [];
  for (const e of entries) for (const t of [e.name, ...(e.aliases || [])]) if (t && t.trim()) terms.push({ t: t.trim(), id: e.id });
  if (!terms.length || !text) return [];
  terms.sort((a, b) => b.t.length - a.t.length);
  const re = new RegExp(terms.map((x) => esc(x.t)).join('|'), 'gi');
  const out: TermMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m.index, e = s + m[0].length;
    if (!m[0]) { re.lastIndex++; continue; }
    const latin = /^[A-Za-z]/.test(m[0]);
    if (latin && (isWordChar(text[s - 1]) || isWordChar(text[e]))) continue;
    const hit = terms.find((x) => x.t.toLowerCase() === m![0].toLowerCase());
    if (hit) out.push({ start: s, end: e, entryId: hit.id });
  }
  return out;
}

export function categories(p: Project): string[] {
  return [...new Set(codexOf(p).entries.map((e) => e.category || '').filter(Boolean))];
}
