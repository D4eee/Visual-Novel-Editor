/**
 * Manuscript operations: editing blocks, turning parts of the manuscript into scenes, linking,
 * and moving text between the manuscript and the game in either direction. Each operation is one
 * undo step; nothing in the game changes unless one of the "generate", "push" or "pull" actions
 * is used.
 */
import type { MsBlock, MsLink, Project, SceneData, Layer, DialogueLine } from '@vne/core';
import {
  manuscriptOf, parseBlock, sections, blocksToScript, parseScript, newId, createChapter, linkState, resolveLink, gameBlockText,
  normText, proposeMatches, sceneLines, choiceLayers, createDialogueLine, createLayer, DIALOGUE_LAYER, CHOICE_LAYER, CHOICE_STYLE,
  syncSceneChoiceEdges, choicePort, connect, nodePorts, SCENE_DEFAULT_PORT, isEndTarget, textToBlocks, lineText,
} from '@vne/core';
import type { ProjectSession } from '../state/session';
import { applyScriptDraft } from '../story/ImportScript';

export const blocksOf = (s: ProjectSession): MsBlock[] => manuscriptOf(s.project).blocks;

type Recipe = (blocks: MsBlock[], d: Project) => void;

export function msUpdate(session: ProjectSession, label: string, fn: Recipe, mergeKey?: string): void {
  session.update(label, (d) => {
    const m = (d as any).manuscript;
    if (!m || !Array.isArray(m.blocks)) (d as any).manuscript = { blocks: [] };
    fn((d as any).manuscript.blocks, d);
  }, mergeKey ? { mergeKey, mergeWindow: 1500 } : undefined);
}

const T = (s: ProjectSession) => s.i18n.t;

/* ------------------------------------------------------------------ editing */

export function setText(session: ProjectSession, id: string, text: string): void {
  msUpdate(session, T(session)('ms.history.type'), (bs) => { const b = bs.find((x) => x.id === id); if (b) b.text = text; }, `ms-${id}`);
}

/** Split a block at the caret: the text after it moves to a new block below. Returns the new id. */
export function splitBlock(session: ProjectSession, id: string, before: string, after: string): string {
  const nid = newId('msb');
  msUpdate(session, T(session)('ms.history.newParagraph'), (bs) => {
    const i = bs.findIndex((x) => x.id === id);
    if (i < 0) { bs.push({ id: nid, text: after }); return; }
    bs[i].text = before;
    bs.splice(i + 1, 0, { id: nid, text: after });
  });
  return nid;
}

/** Join a block to the one above. Returns the id and caret position to continue at. */
export function mergeUp(session: ProjectSession, id: string): { id: string; pos: number } | null {
  const bs = blocksOf(session);
  const i = bs.findIndex((x) => x.id === id);
  if (i <= 0) return null;
  const prev = bs[i - 1];
  const pos = prev.text.length;
  msUpdate(session, T(session)('ms.history.join'), (list) => {
    const k = list.findIndex((x) => x.id === id);
    if (k <= 0) return;
    list[k - 1].text += list[k].text;
    if (!list[k - 1].link && list[k].link && !list[k - 1].text.trim()) list[k - 1].link = list[k].link;
    list.splice(k, 1);
  });
  return { id: prev.id, pos };
}

/** Insert paragraphs after a block (or at the end). Returns their ids. */
export function insertBlocks(session: ProjectSession, afterId: string | null, texts: string[], label?: string): string[] {
  const ids = texts.map(() => newId('msb'));
  msUpdate(session, label || T(session)('ms.history.insert'), (bs) => {
    const i = afterId ? bs.findIndex((x) => x.id === afterId) : bs.length - 1;
    bs.splice(i + 1, 0, ...texts.map((text, k) => ({ id: ids[k], text })));
  });
  return ids;
}

/** Paste several lines into a block: the first joins the text before the caret, the last the text after. */
export function pasteLines(session: ProjectSession, id: string, before: string, lines: string[], after: string): { id: string; pos: number } {
  const ids = lines.slice(1).map(() => newId('msb'));
  msUpdate(session, T(session)('ms.history.paste'), (bs) => {
    const i = bs.findIndex((x) => x.id === id);
    if (i < 0) return;
    bs[i].text = before + lines[0];
    const rest = lines.slice(1).map((text, k) => ({ id: ids[k], text: k === lines.length - 2 ? text + after : text }));
    bs.splice(i + 1, 0, ...rest);
  });
  const last = ids[ids.length - 1] || id;
  return { id: last, pos: lines[lines.length - 1].length + (ids.length ? 0 : before.length) };
}

export function deleteBlock(session: ProjectSession, id: string): void {
  msUpdate(session, T(session)('ms.history.delete'), (bs) => { const i = bs.findIndex((x) => x.id === id); if (i >= 0) bs.splice(i, 1); });
}

export function setLink(session: ProjectSession, id: string, link: MsLink | null): void {
  msUpdate(session, T(session)(link ? 'ms.history.link' : 'ms.history.unlink'), (bs) => { const b = bs.find((x) => x.id === id); if (b) b.link = link; });
}

/** Replace the manuscript (import) or add to it. */
export function loadText(session: ProjectSession, text: string, mode: 'replace' | 'append'): number {
  const blocks = textToBlocks(text, () => newId('msb'));
  msUpdate(session, T(session)('ms.history.import'), (bs) => {
    if (mode === 'replace') bs.splice(0, bs.length);
    else if (bs.length && bs[bs.length - 1].text.trim()) bs.push({ id: newId('msb'), text: '' });
    bs.push(...blocks);
  });
  return blocks.length;
}

/* ------------------------------------------------------------------ generating scenes */

export interface GenerateResult { scenes: number; lines: number; choices: number; skipped: number; warnings: { line: number; code: string; text: string }[]; firstNodeId: string | null }

/**
 * Make scenes from the manuscript: one scene section (its heading's index), a chapter (its
 * heading's index) or everything not made yet. Sections whose heading is already linked are
 * skipped (use "Update the game" for those).
 */
export function generate(session: ProjectSession, which: { section: number } | { chapter: number } | 'all', label?: string): GenerateResult {
  // { section: i }: the scene section containing block i (its heading or any paragraph of it).
  const res: GenerateResult = { scenes: 0, lines: 0, choices: 0, skipped: 0, warnings: [], firstNodeId: null };
  const blocks = blocksOf(session);
  const all = sections(blocks);
  let chosen = which === 'all' ? all : 'section' in which ? all.filter((s) => s.head === which.section || s.body.includes(which.section)) : all.filter((s) => s.chapter === which.chapter);
  chosen = chosen.filter((s) => {
    if (s.head >= 0 && blocks[s.head].link && resolveLink(session.project, blocks[s.head].link)) { res.skipped++; return false; }
    // Text with nothing to show (only notes and asides) does not make a scene.
    return (s.head >= 0) || s.body.some((i) => ['line', 'narration', 'choice'].includes(parseBlock(blocks[i].text).kind));
  });
  if (!chosen.length) return res;
  const groups = new Map<number, typeof chosen>();
  for (const s of chosen) { const g = groups.get(s.chapter) || []; g.push(s); groups.set(s.chapter, g); }
  session.update(label || T(session)('ms.history.generate'), (d) => {
    const m = (d as any).manuscript as { blocks: MsBlock[] };
    const byId = new Map(m.blocks.map((b) => [b.id, b]));
    for (const [ci, secs] of groups) {
      // The chapter: the one the heading is linked to, one of the same name, or a new one.
      let chapterId = session.ui.chapterId;
      if (ci >= 0) {
        const hb = byId.get(blocks[ci].id)!;
        const name = parseBlock(hb.text).text;
        const linked = hb.link?.chapterId && d.chapters.find((c) => c.id === hb.link!.chapterId);
        const same = d.chapters.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
        if (linked) chapterId = linked.id;
        else if (same) { chapterId = same.id; hb.link = { chapterId: same.id }; }
        else {
          const c = createChapter(name);
          // A new chapter's first scene is its entry (set below).
          d.chapters.push(c);
          chapterId = c.id;
          hb.link = { chapterId: c.id };
        }
      }
      const list: MsBlock[] = [];
      for (const s of secs) { if (s.head >= 0) list.push(blocks[s.head]); for (const i of s.body) list.push(blocks[i]); }
      const { text, blockAt } = blocksToScript(list);
      const parsed = parseScript(text);
      const r = applyScriptDraft(session, d, parsed, { chapterId, chapters: false });
      for (const x of r.scenes) { const b = byId.get(blockAt.get(x.line) || ''); if (b && parseBlock(b.text).kind === 'scene') b.link = { nodeId: x.nodeId }; }
      for (const x of r.lines) { const b = byId.get(blockAt.get(x.line) || ''); if (b) b.link = { nodeId: x.nodeId, item: x.lineId }; }
      for (const x of r.choices) { const b = byId.get(blockAt.get(x.line) || ''); if (b) b.link = { nodeId: x.nodeId, item: x.choiceId }; }
      const ch = d.chapters.find((c) => c.id === chapterId);
      if (ch && !ch.entryNodeId && r.scenes[0]) ch.entryNodeId = r.scenes[0].nodeId;
      res.scenes += r.scenes.length; res.lines += r.lines.length; res.choices += r.choices.length;
      res.warnings.push(...r.warnings);
      res.firstNodeId = res.firstNodeId || r.firstNodeId;
      stitch(session, d, m.blocks, r.scenes.map((x) => x.nodeId));
    }
  });
  return res;
}

/**
 * Connect new scenes to the scenes before and after them in the manuscript, when those were
 * made earlier and nothing else continues the story there.
 */
function stitch(session: ProjectSession, d: Project, blocks: MsBlock[], made: string[]): void {
  const engine = session.engine;
  const heads = blocks.map((b, i) => ({ b, i })).filter((x) => parseBlock(x.b.text).kind === 'scene' && x.b.link?.nodeId && d.nodes[x.b.link.nodeId]);
  const open = (id: string) => {
    const n = d.nodes[id];
    if (!n || n.type !== 'core.scene' || choiceLayers(n.data as SceneData).length) return false;
    return !d.edges.some((e) => e.from.node === id && e.from.port === SCENE_DEFAULT_PORT);
  };
  // A section that ends with "->" decides for itself.
  const explicitNext = (headIdx: number) => {
    const sec = sections(blocks).find((s) => s.head === headIdx);
    return !!sec?.body.some((i) => parseBlock(blocks[i].text).kind === 'jump');
  };
  const hasIn = (id: string) => d.edges.some((e) => e.to.node === id);
  for (let k = 0; k < heads.length - 1; k++) {
    const a = heads[k].b.link!.nodeId!, b = heads[k + 1].b.link!.nodeId!;
    if (!made.includes(a) && !made.includes(b)) continue;
    if (d.nodes[a].chapterId !== d.nodes[b].chapterId) continue;
    if (!open(a) || explicitNext(heads[k].i) || (made.includes(a) && made.includes(b))) continue;
    if (made.includes(b) && hasIn(b)) continue;
    const ip = nodePorts(engine, d, d.nodes[b]).inputs[0];
    if (ip) connect(engine, d, { node: a, port: SCENE_DEFAULT_PORT }, { node: b, port: ip.id });
  }
}

/* ------------------------------------------------------------------ manuscript → game */

const unescape = (s: string) => s.replace(/\\n/g, '\n');
const norm = (s: string) => s.trim().toLowerCase();

/** Write a line block's speaker and text into a dialogue line. */
function writeLine(d: Project, line: DialogueLine, blockText: string): void {
  const p = parseBlock(blockText);
  line.text = unescape(p.text);
  if (p.kind === 'line' && p.speaker) {
    const ch = d.characters.find((c) => norm(c.name) === norm(p.speaker!));
    if (ch) {
      line.speakerId = ch.id; delete line.speakerName;
      const pt = p.portrait ? ch.portraits.find((x) => norm(x.name) === norm(p.portrait!)) : null;
      line.portraitId = pt ? pt.id : p.portrait ? line.portraitId : null;
    } else { line.speakerId = null; line.speakerName = p.speaker; line.portraitId = null; }
  } else { line.speakerId = null; delete line.speakerName; line.portraitId = null; }
}

function pushBlockDraft(d: Project, b: MsBlock): boolean {
  const t = resolveLink(d, b.link);
  if (!t || !b.link) return false;
  const p = parseBlock(b.text);
  if (t.kind === 'chapter') { const c = d.chapters.find((x) => x.id === t.chapterId); if (c && p.text) c.name = p.text; }
  else if (t.kind === 'scene') { const n = d.nodes[t.nodeId!]; if (n && p.text) n.name = p.text; }
  else if (t.kind === 'line') { const line = sceneLines(d.nodes[t.nodeId!].data as SceneData).find((x) => x.id === b.link!.item); if (line) writeLine(d, line, b.text); }
  else if (t.kind === 'choice') { const l = (d.nodes[t.nodeId!].data as SceneData).layers.find((x) => x.id === b.link!.item); if (l) l.props.text = unescape(p.text); }
  delete b.link.accepted;
  return true;
}

/** Use the manuscript's text in the game for one block. */
export function pushBlock(session: ProjectSession, id: string): void {
  session.update(T(session)('ms.history.push'), (d) => {
    const b = manuscriptOf(d).blocks.find((x) => x.id === id);
    if (b) pushBlockDraft(d, b);
  });
}

/** Use the game's text in the manuscript for one block. */
export function pullBlock(session: ProjectSession, id: string): void {
  msUpdate(session, T(session)('ms.history.pull'), (bs, d) => {
    const b = bs.find((x) => x.id === id);
    const t = b && resolveLink(d, b.link);
    if (!b || !t) return;
    b.text = gameBlockText(d, t);
    delete b.link!.accepted;
  });
}

/** Keep both texts as they are (the hint stops showing a difference). */
export function acceptDifference(session: ProjectSession, id: string): void {
  msUpdate(session, T(session)('ms.history.ignore'), (bs, d) => {
    const b = bs.find((x) => x.id === id);
    const t = b && resolveLink(d, b.link);
    if (!b || !t) return;
    b.link!.accepted = normText(t.kind === 'line' ? t.text.replace(/^> /, '') : t.text);
  });
}

/** Paragraphs of a scene section that are not in the game yet (lines and choices). */
export function pendingInSection(p: Project, headIndex: number): number {
  const bs = manuscriptOf(p).blocks;
  const sec = sections(bs).find((s) => s.head === headIndex);
  if (!sec) return 0;
  return sec.body.filter((i) => { const k = parseBlock(bs[i].text).kind; return (k === 'line' || k === 'narration' || k === 'choice') && !(bs[i].link && resolveLink(p, bs[i].link)); }).length;
}

/** Changed or new paragraphs of a linked scene section → the scene (lines are added where they stand in the manuscript). */
export function pushSection(session: ProjectSession, headIndex: number): { updated: number; added: number } {
  const out = { updated: 0, added: 0 };
  const engine = session.engine;
  session.update(T(session)('ms.history.pushScene'), (d) => {
    const bs = manuscriptOf(d).blocks;
    const sec = sections(bs).find((s) => s.head === headIndex);
    const head = sec && sec.head >= 0 ? bs[sec.head] : null;
    const node = head?.link?.nodeId ? d.nodes[head.link.nodeId] : null;
    if (!sec || !head || !node || node.type !== 'core.scene') return;
    if (linkState(d, head).state === 'changed') { pushBlockDraft(d, head); out.updated++; }
    const data = node.data as SceneData;
    const { width: W, height: H } = d.settings.resolution;
    let lastLine: string | null = null;
    for (const i of sec.body) {
      const b = bs[i];
      const k = parseBlock(b.text);
      const linked = b.link && resolveLink(d, b.link);
      if (linked) {
        if (linkState(d, b).state === 'changed') { pushBlockDraft(d, b); out.updated++; }
        if (linked.kind === 'line') lastLine = b.link!.item!;
        continue;
      }
      if (k.kind === 'line' || k.kind === 'narration') {
        let dl = data.layers.find((l) => l.type === DIALOGUE_LAYER);
        if (!dl) { dl = createLayer(engine, d, DIALOGUE_LAYER, session.i18n.t('layer.dialogue')); dl.props.lines = []; data.layers.push(dl); }
        const lines = dl.props.lines as DialogueLine[];
        const line = createDialogueLine('', null);
        writeLine(d, line, b.text);
        const at = lastLine ? lines.findIndex((x) => x.id === lastLine) + 1 : 0;
        lines.splice(at, 0, line);
        b.link = { nodeId: node.id, item: line.id };
        lastLine = line.id;
        out.added++;
      } else if (k.kind === 'choice') {
        const before = choiceLayers(data).map((l) => l.id);
        const n = before.length;
        const cl: Layer = createLayer(engine, d, CHOICE_LAYER, k.text.slice(0, 40), { x: W / 2, y: Math.round(H * 0.3 + n * (CHOICE_STYLE.height + 16)), text: unescape(k.text) });
        data.layers.push(cl);
        syncSceneChoiceEdges(d, node.id, before);
        b.link = { nodeId: node.id, item: cl.id };
        if (k.target) {
          const to = isEndTarget(k.target) ? Object.values(d.nodes).find((x) => x.type === 'core.ending' && x.chapterId === node.chapterId)
            : Object.values(d.nodes).find((x) => norm(x.name) === norm(k.target!) && x.chapterId === node.chapterId);
          const ip = to && nodePorts(engine, d, to).inputs[0];
          if (to && ip) connect(engine, d, { node: node.id, port: choicePort(cl.id) }, { node: to.id, port: ip.id });
        }
        out.added++;
      }
    }
  });
  return out;
}

/** The scene's current lines and choices → its manuscript section (lines the manuscript lacks are added). */
export function pullSection(session: ProjectSession, headIndex: number): { updated: number; added: number } {
  const out = { updated: 0, added: 0 };
  msUpdate(session, T(session)('ms.history.pullScene'), (bs, d) => {
    const sec = sections(bs).find((s) => s.head === headIndex);
    const head = sec && sec.head >= 0 ? bs[sec.head] : null;
    const node = head?.link?.nodeId ? d.nodes[head.link.nodeId] : null;
    if (!sec || !head || !node || node.type !== 'core.scene') return;
    if (linkState(d, head).state === 'changed') { head.text = `## ${node.name}`; delete head.link!.accepted; out.updated++; }
    for (const i of sec.body) {
      const b = bs[i];
      if (linkState(d, b).state === 'changed') { b.text = gameBlockText(d, resolveLink(d, b.link)!); delete b.link!.accepted; out.updated++; }
    }
    // Lines and choices with no paragraph yet: insert them after the paragraph of the item before.
    const data = node.data as SceneData;
    const items: { id: string; text: string }[] = [
      ...sceneLines(data).map((l) => ({ id: l.id, text: lineText(d, l).replace(/\n/g, '\\n') })),
      ...choiceLayers(data).map((c) => ({ id: c.id, text: gameBlockText(d, resolveLink(d, { nodeId: node.id, item: c.id })!) })),
    ];
    let anchor = head.id;
    for (const it of items) {
      const have = bs.find((x) => x.link?.nodeId === node.id && x.link.item === it.id);
      if (have) { anchor = have.id; continue; }
      const at = bs.findIndex((x) => x.id === anchor);
      const nb: MsBlock = { id: newId('msb'), text: it.text, link: { nodeId: node.id, item: it.id } };
      bs.splice(at + 1, 0, nb);
      anchor = nb.id;
      out.added++;
    }
  });
  return out;
}

/* ------------------------------------------------------------------ matching */

export function autoLink(session: ProjectSession): number {
  const props = proposeMatches(session.project);
  if (!props.length) return 0;
  msUpdate(session, T(session)('ms.history.autoLink'), (bs) => {
    for (const pr of props) { const b = bs.find((x) => x.id === pr.blockId); if (b && !b.link) b.link = pr.link; }
  });
  return props.length;
}

/** Start a manuscript from the game: every chapter and scene with its lines and choices, linked. */
export function manuscriptFromGame(session: ProjectSession): number {
  const p = session.project;
  const out: MsBlock[] = [];
  const order = (chId: string) => Object.values(p.nodes).filter((n) => n.chapterId === chId && n.type === 'core.scene')
    .sort((a, b) => String((a.data as SceneData).number).localeCompare(String((b.data as SceneData).number), undefined, { numeric: true }) || a.y - b.y || a.x - b.x);
  for (const c of p.chapters) {
    const scenes = order(c.id);
    if (!scenes.length) continue;
    out.push({ id: newId('msb'), text: `# ${c.name}`, link: { chapterId: c.id } });
    for (const n of scenes) {
      out.push({ id: newId('msb'), text: `## ${n.name}`, link: { nodeId: n.id } });
      const d = n.data as SceneData;
      for (const l of sceneLines(d)) out.push({ id: newId('msb'), text: lineText(p, l).replace(/\n/g, '\\n'), link: { nodeId: n.id, item: l.id } });
      for (const ch of choiceLayers(d)) out.push({ id: newId('msb'), text: gameBlockText(p, resolveLink(p, { nodeId: n.id, item: ch.id })!), link: { nodeId: n.id, item: ch.id } });
      out.push({ id: newId('msb'), text: '' });
    }
  }
  while (out.length && !out[out.length - 1].text) out.pop();
  msUpdate(session, T(session)('ms.history.fromGame'), (bs) => { bs.splice(0, bs.length, ...out); });
  return out.length;
}
