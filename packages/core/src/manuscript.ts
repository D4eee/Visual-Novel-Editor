/**
 * The manuscript (1.5): the whole story written as a script, kept in the project and linked to
 * the story graph. Each paragraph is a block with a stable id, so a block can point at the scene,
 * dialogue line or choice made from it. Blocks use the plain-text script format of
 * scriptImport.ts (`## Scene`, `Name: line`, `* Choice -> Target`); nothing in the game changes
 * unless the writer asks for it (generate, push or pull).
 */
import type { Id, Project, SceneData, DialogueLine, Layer } from './types';
import { sceneLines, choiceLayers, dialogueLayer } from './elements';
import { choicePort } from './graph';

export interface MsLink {
  /** The chapter (chapter headings) or story node (scenes, lines, choices). */
  chapterId?: Id;
  nodeId?: Id;
  /** A dialogue line id or choice element id inside the node. */
  item?: Id;
  /** The game text the writer chose to keep although it differs ("ignore"). */
  accepted?: string;
}

export interface MsBlock {
  id: Id;
  text: string;
  link?: MsLink | null;
}

export interface Manuscript {
  blocks: MsBlock[];
}

export type MsKind = 'blank' | 'chapter' | 'scene' | 'line' | 'narration' | 'choice' | 'jump' | 'direction' | 'note' | 'aside';

const SPEAKER = /^([^:：\[\]{}<>*#/"“”。，！？!?,.]{1,24}?)\s*(?:[(（]([^)）]{1,24})[)）])?\s*[:：]\s*(.*)$/s;

export interface MsParsed {
  kind: MsKind;
  /** Heading title, choice text, line text, jump target… */
  text: string;
  speaker?: string | null;
  portrait?: string | null;
  target?: string | null;
}

/** What a block is, read the same way as the script importer reads a line. */
export function parseBlock(raw: string): MsParsed {
  const s = raw.trim();
  if (!s) return { kind: 'blank', text: '' };
  let m: RegExpMatchArray | null;
  if (s.startsWith('//')) return { kind: 'note', text: s.slice(2).trim() };
  if ((m = s.match(/^##\s*(.+)$/s))) return { kind: 'scene', text: m[1].trim() };
  if ((m = s.match(/^#\s*(.+)$/s))) return { kind: 'chapter', text: m[1].trim() };
  if (/^[[【].*[\]】]$/s.test(s)) return { kind: 'direction', text: s };
  // A paragraph in parentheses is a stage direction for the writer: it is not made into game text.
  if (/^[(（][^]*[)）]$/.test(s)) return { kind: 'aside', text: s.slice(1, -1).trim() };
  if ((m = s.match(/^[*＊]\s*(.+?)\s*(?:(?:->|→)\s*(.*))?$/s))) return { kind: 'choice', text: m[1].trim(), target: m[2]?.trim() || null };
  if ((m = s.match(/^(?:->|→)\s*(.*)$/s))) return { kind: 'jump', text: m[1].trim(), target: m[1].trim() };
  if (s.startsWith('>')) return { kind: 'narration', text: s.slice(1).trim() };
  if ((m = s.match(SPEAKER)) && m[3]) {
    const name = m[1].trim();
    if (/^(narrator|narration|旁白)$/i.test(name)) return { kind: 'narration', text: m[3].trim() };
    return { kind: 'line', text: m[3].trim(), speaker: name, portrait: m[2]?.trim() || null };
  }
  return { kind: 'narration', text: s };
}

/** Kinds that become something in the game (and can be linked). */
export const LINKABLE: MsKind[] = ['chapter', 'scene', 'line', 'narration', 'choice'];

export function manuscriptOf(p: Project): Manuscript {
  const m = (p as any).manuscript;
  return m && Array.isArray(m.blocks) ? m : { blocks: [] };
}

/* ------------------------------------------------------------------ */
/* Text ↔ blocks                                                       */
/* ------------------------------------------------------------------ */

/** Split pasted or imported text into paragraphs (one block per non-empty line, blank lines kept once). */
export function textToBlocks(text: string, newId: () => Id): MsBlock[] {
  const out: MsBlock[] = [];
  let blank = false;
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const s = raw.replace(/\s+$/, '');
    if (!s.trim()) { if (!blank && out.length) out.push({ id: newId(), text: '' }); blank = true; continue; }
    blank = false;
    out.push({ id: newId(), text: s });
  }
  while (out.length && !out[out.length - 1].text) out.pop();
  return out;
}

export function blocksToText(blocks: MsBlock[]): string {
  return blocks.map((b) => b.text).join('\n');
}

/** Markdown export: headings stay, speakers in bold. */
export function blocksToMarkdown(blocks: MsBlock[]): string {
  return blocks.map((b) => {
    const p = parseBlock(b.text);
    if (p.kind === 'line') return `**${p.speaker}${p.portrait ? ` (${p.portrait})` : ''}:** ${p.text}\n`;
    if (p.kind === 'choice') return `- ${p.text}${p.target ? ` → ${p.target}` : ''}`;
    if (p.kind === 'aside') return `*(${p.text})*\n`;
    if (p.kind === 'chapter' || p.kind === 'scene') return `${b.text.trim()}\n`;
    return b.text ? `${b.text}\n` : '';
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** Fountain (the screenwriting plain-text format): scenes as section headings, speakers in capitals. */
export function blocksToFountain(blocks: MsBlock[], title: string): string {
  const out: string[] = [`Title: ${title}`, ''];
  for (const b of blocks) {
    const p = parseBlock(b.text);
    switch (p.kind) {
      case 'chapter': out.push(`# ${p.text}`, ''); break;
      case 'scene': out.push(`.${p.text.toUpperCase()}`, ''); break;
      case 'line': out.push(`@${p.speaker!.toUpperCase()}`, ...(p.portrait ? [`(${p.portrait})`] : []), p.text, ''); break;
      case 'narration': out.push(p.text, ''); break;
      case 'aside': out.push(`[[${p.text}]]`, ''); break;
      case 'choice': out.push(`> ${p.text}${p.target ? ` → ${p.target}` : ''} <`, ''); break;
      case 'jump': out.push(`> ${p.target} <`, ''); break;
      case 'note': out.push(`/* ${p.text} */`, ''); break;
      case 'direction': out.push(`[[${p.text}]]`, ''); break;
    }
  }
  return out.join('\n');
}

/** Read Fountain back into script-format text (the main elements only). */
export function fountainToText(src: string): string {
  const out: string[] = [];
  const rows = src.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  let speaker: string | null = null;
  let paren: string | null = null;
  let inTitle = /^[A-Za-z ]+:/.test(rows[0] || '');
  for (const raw of rows) {
    const s = raw.trim();
    if (inTitle) { if (!s) inTitle = false; continue; }
    if (!s) { speaker = null; paren = null; continue; }
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^#+\s*(.+)$/))) { out.push(`# ${m[1]}`); continue; }
    if ((m = s.match(/^\.(?!\.)(.+)$/)) || (m = s.match(/^((?:INT|EXT|EST|INT\.\/EXT|I\/E)[. ].+)$/i))) { out.push(`## ${titleCase(m[1])}`); continue; }
    if (speaker === null && ((m = s.match(/^@(.+)$/)) || (/^[^a-z]*[A-Z][^a-z]*$/.test(s) && !/[.!?]$/.test(s) && s.length < 40 && (m = [s, s] as any)))) {
      speaker = titleCase(m![1].replace(/\s*\(.*\)\s*$/, '').trim());
      continue;
    }
    if (speaker && (m = s.match(/^\((.+)\)$/))) { paren = m[1]; continue; }
    if (speaker) { out.push(`${speaker}${paren ? ` (${paren})` : ''}: ${s}`); paren = null; continue; }
    if ((m = s.match(/^\[\[(.+)\]\]$/))) { out.push(`（${m[1]}）`); continue; }
    if ((m = s.match(/^\/\*(.+)\*\/$/))) { out.push(`// ${m[1].trim()}`); continue; }
    if ((m = s.match(/^>\s*(.+?)\s*<$/))) { out.push(`-> ${m[1]}`); continue; }
    out.push(s);
  }
  return out.join('\n');
}

const titleCase = (s: string) => (/[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())).trim();

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

export interface MsSection {
  /** Index of the scene heading (or -1 for text before the first heading). */
  head: number;
  /** Indexes of the blocks after the heading, up to the next scene or chapter heading. */
  body: number[];
  chapter: number;
}

/** Scene sections of the manuscript, in order. */
export function sections(blocks: MsBlock[]): MsSection[] {
  const out: MsSection[] = [];
  let chapter = -1;
  let cur: MsSection | null = null;
  blocks.forEach((b, i) => {
    const k = parseBlock(b.text).kind;
    if (k === 'chapter') { chapter = i; cur = null; return; }
    if (k === 'scene') { cur = { head: i, body: [], chapter }; out.push(cur); return; }
    if (k === 'blank') return;
    if (!cur) { cur = { head: -1, body: [], chapter }; out.push(cur); }
    cur.body.push(i);
  });
  return out;
}

/** The section a block belongs to (by block index). */
export function sectionOf(blocks: MsBlock[], index: number): MsSection | null {
  return sections(blocks).find((s) => s.head === index || s.body.includes(index)) || null;
}

/** The chapter heading block above a block (for assignments), or null. */
export function chapterBlockOf(blocks: MsBlock[], index: number): MsBlock | null {
  for (let i = Math.min(index, blocks.length - 1); i >= 0; i--) if (parseBlock(blocks[i].text).kind === 'chapter') return blocks[i];
  return null;
}

/* ------------------------------------------------------------------ */
/* Game text of linked items                                           */
/* ------------------------------------------------------------------ */

/** A dialogue line written the way the manuscript writes it. */
export function lineText(p: Project, l: DialogueLine): string {
  const ch = l.speakerId ? p.characters.find((c) => c.id === l.speakerId) : null;
  const text = l.text;
  if (ch) {
    const pt = l.portraitId ? ch.portraits.find((x) => x.id === l.portraitId) : null;
    return `${ch.name}${pt ? ` (${pt.name})` : ''}: ${text}`;
  }
  if (l.speakerName) return `${l.speakerName}: ${text}`;
  return /^\s*([>#*\/[【(（]|->|→)/.test(text) || /^[^:：]{1,24}[:：]/.test(text) ? `> ${text}` : text;
}

export interface LinkTarget {
  kind: 'chapter' | 'scene' | 'line' | 'choice';
  /** The game's text in manuscript form (headings: the name). */
  text: string;
  nodeId?: Id;
  chapterId?: Id;
  /** 1-based position of the line among the scene's lines. */
  index?: number;
  line?: DialogueLine;
  choice?: Layer;
}

/** What a block points at now, or null when the link is broken (the scene or line was deleted). */
export function resolveLink(p: Project, link: MsLink | null | undefined): LinkTarget | null {
  if (!link) return null;
  if (link.chapterId) {
    const c = p.chapters.find((x) => x.id === link.chapterId);
    return c ? { kind: 'chapter', text: c.name, chapterId: c.id } : null;
  }
  const node = link.nodeId ? p.nodes[link.nodeId] : null;
  if (!node) return null;
  if (!link.item) return { kind: 'scene', text: node.name, nodeId: node.id, chapterId: node.chapterId };
  const d = node.data as SceneData;
  if (!d || !Array.isArray(d.layers)) return null;
  const lines = sceneLines(d);
  const li = lines.findIndex((l) => l.id === link.item);
  if (li >= 0) return { kind: 'line', text: lineText(p, lines[li]), nodeId: node.id, chapterId: node.chapterId, index: li + 1, line: lines[li] };
  const ch = choiceLayers(d).find((l) => l.id === link.item);
  if (ch) return { kind: 'choice', text: String(ch.props.text ?? ''), nodeId: node.id, chapterId: node.chapterId, choice: ch };
  return null;
}

/** Compare texts loosely: spaces, full-width colons and trailing punctuation spacing do not matter. */
export function normText(s: string): string {
  return s.replace(/\\n/g, ' ').replace(/：/g, ':').replace(/\s*:\s*/, ': ').replace(/\s+/g, ' ').trim();
}

/** The part of a block that is compared with the game (choices: the text without the target). */
export function comparable(blockText: string): string {
  const p = parseBlock(blockText);
  if (p.kind === 'choice') return normText(p.text);
  if (p.kind === 'scene' || p.kind === 'chapter') return normText(p.text);
  if (p.kind === 'narration') return normText(p.text);
  if (p.kind === 'line') return normText(`${p.speaker}${p.portrait ? ` (${p.portrait})` : ''}: ${p.text}`);
  return normText(blockText);
}

function comparableGame(t: LinkTarget): string {
  if (t.kind === 'line') return normText(t.text.startsWith('> ') ? t.text.slice(2) : t.text);
  return normText(t.text);
}

export type LinkState = 'none' | 'ok' | 'changed' | 'broken';

/** Whether a block's link still matches the game. */
export function linkState(p: Project, b: MsBlock): { state: LinkState; target: LinkTarget | null } {
  if (!b.link) return { state: 'none', target: null };
  const target = resolveLink(p, b.link);
  if (!target) return { state: 'broken', target: null };
  const game = comparableGame(target);
  const mine = comparable(b.text);
  if (game === mine || (b.link.accepted !== undefined && normText(b.link.accepted) === game)) return { state: 'ok', target };
  return { state: 'changed', target };
}

/** Blocks linked to a story node (its heading first). */
export function blocksForNode(p: Project, nodeId: Id): MsBlock[] {
  return manuscriptOf(p).blocks.filter((b) => b.link?.nodeId === nodeId);
}

/** The block linked to a dialogue line or choice. */
export function blockForItem(p: Project, nodeId: Id, itemId: Id): MsBlock | null {
  return manuscriptOf(p).blocks.find((b) => b.link?.nodeId === nodeId && b.link.item === itemId) || null;
}

/** The scene's passage in the manuscript: heading and following blocks (for hover cards). */
export function passageForNode(p: Project, nodeId: Id): MsBlock[] {
  const blocks = manuscriptOf(p).blocks;
  const i = blocks.findIndex((b) => b.link?.nodeId === nodeId && !b.link.item);
  if (i < 0) {
    const linked = blocks.filter((b) => b.link?.nodeId === nodeId);
    return linked;
  }
  const sec = sectionOf(blocks, i);
  return sec ? [blocks[i], ...sec.body.map((k) => blocks[k])] : [blocks[i]];
}

/* ------------------------------------------------------------------ */
/* Statistics                                                          */
/* ------------------------------------------------------------------ */

/** Words: CJK characters count one each, other text counts by words. */
export function countWords(s: string): number {
  const cjk = (s.match(/[぀-ヿ㐀-鿿豈-﫿가-힯]/g) || []).length;
  const rest = s.replace(/[぀-ヿ㐀-鿿豈-﫿가-힯]/g, ' ').match(/[A-Za-z0-9À-ɏ'’-]+/g) || [];
  return cjk + rest.length;
}

export interface MsStats {
  words: number;
  /** Reading time in minutes (about 230 English words or 400 CJK characters a minute). */
  minutes: number;
  scenes: number;
  lines: number;
  choices: number;
  /** Blocks that can become game content, and how many of them are linked. */
  linkable: number;
  linked: number;
  changed: number;
}

export function manuscriptStats(p: Project, blocks = manuscriptOf(p).blocks): MsStats {
  let words = 0, cjk = 0, scenes = 0, lines = 0, choices = 0, linkable = 0, linked = 0, changed = 0;
  for (const b of blocks) {
    const k = parseBlock(b.text);
    if (k.kind === 'note' || k.kind === 'blank') continue;
    const w = countWords(k.text);
    words += w;
    cjk += (k.text.match(/[㐀-鿿]/g) || []).length;
    if (k.kind === 'scene') scenes++;
    if (k.kind === 'line' || k.kind === 'narration') lines++;
    if (k.kind === 'choice') choices++;
    if (LINKABLE.includes(k.kind) && k.kind !== 'chapter') {
      linkable++;
      const st = linkState(p, b).state;
      if (st === 'ok' || st === 'changed') linked++;
      if (st === 'changed') changed++;
    }
  }
  const latin = words - cjk;
  return { words, minutes: Math.max(0, Math.round(latin / 230 + cjk / 400)), scenes, lines, choices, linkable, linked, changed };
}

/* ------------------------------------------------------------------ */
/* Turning a stretch of the manuscript into script text                */
/* ------------------------------------------------------------------ */

/**
 * Script text for some blocks (one script line per block) and which block each script line
 * came from, so the importer's results can be linked back.
 */
export function blocksToScript(blocks: MsBlock[]): { text: string; blockAt: Map<number, Id> } {
  const rows: string[] = [];
  const blockAt = new Map<number, Id>();
  for (const b of blocks) {
    const p = parseBlock(b.text);
    if (p.kind === 'aside' || p.kind === 'blank') { rows.push(''); continue; }
    rows.push(b.text.replace(/\r?\n/g, '\\n'));
    blockAt.set(rows.length, b.id);
  }
  return { text: rows.join('\n'), blockAt };
}

/* ------------------------------------------------------------------ */
/* Matching existing game text                                         */
/* ------------------------------------------------------------------ */

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = s.toLowerCase().replace(/\s+/g, '');
  for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); }
  return m;
}

/** Similarity of two texts from 0 to 1 (Dice coefficient over character pairs). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const x = bigrams(a), y = bigrams(b);
  let n = 0, total = 0;
  for (const v of x.values()) total += v;
  for (const v of y.values()) total += v;
  for (const [g, c] of x) n += Math.min(c, y.get(g) || 0);
  return total ? (2 * n) / total : 0;
}

export interface MatchProposal { blockId: Id; link: MsLink; score: number; label: string }

/**
 * Propose links for blocks that have none: scene headings to scenes of the same name, lines and
 * choices to the most similar unlinked line or choice (similarity of at least `min`). Lines are
 * looked for in the scene the block's heading is linked to (or would be), then anywhere.
 */
export function proposeMatches(p: Project, min = 0.6): MatchProposal[] {
  const blocks = manuscriptOf(p).blocks;
  const out: MatchProposal[] = [];
  const takenNodes = new Set(blocks.filter((b) => b.link?.nodeId && !b.link.item).map((b) => b.link!.nodeId!));
  const takenItems = new Set(blocks.filter((b) => b.link?.item).map((b) => b.link!.item!));
  const takenChapters = new Set(blocks.filter((b) => b.link?.chapterId).map((b) => b.link!.chapterId!));
  const scenes = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
  const sceneOf = new Map<number, Id>(); // section head index → node id
  const norm = (s: string) => s.trim().toLowerCase();
  // Headings.
  blocks.forEach((b, i) => {
    const k = parseBlock(b.text);
    if (k.kind === 'chapter' && !b.link) {
      const c = p.chapters.find((x) => norm(x.name) === norm(k.text) && !takenChapters.has(x.id));
      if (c) { takenChapters.add(c.id); out.push({ blockId: b.id, link: { chapterId: c.id }, score: 1, label: c.name }); }
    }
    if (k.kind !== 'scene') return;
    if (b.link?.nodeId) { sceneOf.set(i, b.link.nodeId); return; }
    const n = scenes.find((x) => norm(x.name) === norm(k.text) && !takenNodes.has(x.id));
    if (n) { takenNodes.add(n.id); sceneOf.set(i, n.id); out.push({ blockId: b.id, link: { nodeId: n.id }, score: 1, label: n.name }); }
  });
  // Lines and choices.
  const all: { nodeId: Id; id: Id; text: string; kind: 'line' | 'choice' }[] = [];
  for (const n of scenes) {
    const d = n.data as SceneData;
    for (const l of sceneLines(d)) all.push({ nodeId: n.id, id: l.id, text: normText(lineText(p, l).replace(/^> /, '')), kind: 'line' });
    for (const c of choiceLayers(d)) all.push({ nodeId: n.id, id: c.id, text: normText(String(c.props.text ?? '')), kind: 'choice' });
  }
  for (const sec of sections(blocks)) {
    const home = sec.head >= 0 ? sceneOf.get(sec.head) : undefined;
    for (const i of sec.body) {
      const b = blocks[i];
      if (b.link) continue;
      const k = parseBlock(b.text);
      const kind = k.kind === 'choice' ? 'choice' : k.kind === 'line' || k.kind === 'narration' ? 'line' : null;
      if (!kind) continue;
      const mine = comparable(b.text);
      let best: (typeof all)[number] | null = null, score = 0;
      for (const c of all) {
        if (c.kind !== kind || takenItems.has(c.id)) continue;
        let s = similarity(mine, c.text);
        if (home && c.nodeId === home) s += 0.05; // prefer the scene of this section
        if (s > score) { score = s; best = c; }
      }
      if (best && score >= min) {
        takenItems.add(best.id);
        out.push({ blockId: b.id, link: { nodeId: best.nodeId, item: best.id }, score: Math.min(1, score), label: p.nodes[best.nodeId]?.name || '' });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Writing the game's text back into blocks                            */
/* ------------------------------------------------------------------ */

/** The block text for a linked item, keeping a choice's "-> target" (re-read from the graph). */
export function gameBlockText(p: Project, t: LinkTarget): string {
  if (t.kind === 'scene') return `## ${t.text}`;
  if (t.kind === 'chapter') return `# ${t.text}`;
  if (t.kind === 'choice' && t.choice && t.nodeId) {
    const e = p.edges.find((x) => x.from.node === t.nodeId && x.from.port === choicePort(t.choice!.id));
    const to = e ? p.nodes[e.to.node] : null;
    return `* ${t.text}${to ? ` -> ${to.type === 'core.ending' ? 'END' : to.name}` : ''}`;
  }
  return t.text.replace(/\n/g, '\\n');
}

/** Dialogue layer helper re-exported for editors. */
export { dialogueLayer };
