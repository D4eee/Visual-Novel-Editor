/**
 * The manuscript panel (1.5): a page to write the whole story on, beside the workspace or filling
 * it. Paragraphs are plain text in the script format; headings, speakers and choices are styled
 * as you type. Linked paragraphs get a thin bar in the margin — resting the pointer on it shows
 * what it is linked to. Everything else stays out of sight.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, ReactNode } from 'react';
import type { MsBlock, LinkState } from '@vne/core';
import { parseBlock, sections, manuscriptStats, linkState, blocksToText, blocksToMarkdown, blocksToFountain, fountainToText, resolveLink } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store, useSession, useT } from '../state/store';
import { setPrefs, usePrefs } from '../state/prefs';
import { IconButton, Button, cx, shortcut, Empty } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu, openMenuBelow, MenuItem } from '../ui/Menu';
import { hoverProps } from '../ui/HoverCard';
import { can, openComments } from '../team/teamOps';
import {
  blocksOf, setText, splitBlock, mergeUp, insertBlocks, pasteLines, deleteBlock, setLink, loadText, generate, autoLink, manuscriptFromGame, msUpdate,
} from './msOps';
import { LinkCard, linkTargetMenu } from './MsHints';
import { blocksToDocx, docxToText } from './docx';

type FocusReq = { id: string; pos: number; end?: number; key: number };

interface RowApi {
  change(id: string, text: string): void;
  split(id: string, before: string, after: string): void;
  mergeUp(id: string): void;
  mergeDown(id: string): void;
  paste(id: string, before: string, lines: string[], after: string): void;
  move(id: string, dir: -1 | 1): void;
  menu(e: React.MouseEvent, id: string): void;
  focused(id: string): void;
  undo(redo: boolean): void;
  generateAt(id: string): void;
}

const TAGS = /(\[\/?(?:b|i|u|color|size|wave|shake|wait|speed)(?:=[^\]]*)?\])/i;

/** The highlighted copy of a paragraph drawn under its (transparent) text field. */
function mirror(text: string, color: string | undefined): ReactNode[] {
  const p = parseBlock(text);
  const out: ReactNode[] = [];
  const tags = (s: string, key: string) => s.split(TAGS).map((part, i) => (TAGS.test(part) ? <span key={`${key}${i}`} className="ms-tag">{part}</span> : part));
  if (p.kind === 'line') {
    const m = text.match(/^(\s*[^:：]+?[:：])/);
    if (m) { out.push(<span key="sp" className="ms-sp" style={{ color }}>{m[1]}</span>, ...tags(text.slice(m[1].length), 'r')); return out; }
  }
  if (p.kind === 'choice') {
    const m = text.match(/^(\s*[*＊]\s*)([^]*?)(\s*(?:->|→)[^]*)?$/);
    if (m) return [<span key="mk" className="ms-mark">{m[1]}</span>, ...tags(m[2], 'c'), m[3] ? <span key="to" className="ms-to">{m[3]}</span> : null];
  }
  if (p.kind === 'jump') return [<span key="j" className="ms-to">{text}</span>];
  if (p.kind === 'chapter' || p.kind === 'scene') {
    const m = text.match(/^(\s*#+\s*)/);
    if (m) return [<span key="h" className="ms-mark">{m[1]}</span>, text.slice(m[1].length)];
  }
  return tags(text, 't');
}

const Row = memo(function Row({ block, state, color, speakerColor, focus, api, hints, readOnly, placeholder, generatable, session }: {
  block: MsBlock; state: LinkState; color: string; speakerColor?: string; focus: FocusReq | null; api: RowApi; hints: boolean; readOnly: boolean;
  placeholder?: string; generatable: boolean; session: ProjectSession;
}) {
  const t = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  const kind = parseBlock(block.text).kind;
  useLayoutEffect(() => {
    if (!focus || !ref.current) return;
    const el = ref.current;
    el.focus({ preventScroll: true });
    const n = Math.min(focus.pos, el.value.length);
    el.setSelectionRange(n, focus.end !== undefined ? Math.min(focus.end, el.value.length) : n);
    el.closest('.ms-block')?.scrollIntoView({ block: 'nearest' });
  }, [focus?.key]);
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const mod = e.metaKey || e.ctrlKey;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const a = el.selectionStart, b = el.selectionEnd;
    if (mod && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) { e.preventDefault(); api.undo(e.key === 'y' || e.shiftKey); return; }
    if (mod && (e.key === 'b' || e.key === 'i')) {
      e.preventDefault();
      const tag = e.key;
      const v = el.value;
      api.change(block.id, `${v.slice(0, a)}[${tag}]${v.slice(a, b)}[/${tag}]${v.slice(b)}`);
      requestAnimationFrame(() => { el.setSelectionRange(a + 3, b + 3); });
      return;
    }
    if (readOnly) return;
    if (e.key === 'Enter' && !e.shiftKey && !mod) { e.preventDefault(); api.split(block.id, el.value.slice(0, a), el.value.slice(b)); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); api.generateAt(block.id); return; }
    if (e.key === 'Backspace' && a === 0 && b === 0) { e.preventDefault(); api.mergeUp(block.id); return; }
    if (e.key === 'Delete' && a === el.value.length && b === a) { e.preventDefault(); api.mergeDown(block.id); return; }
    const single = el.scrollHeight <= parseFloat(getComputedStyle(el).lineHeight || '24') * 1.7;
    if (e.key === 'ArrowUp' && a === b && (a === 0 || (single && !el.value.slice(0, a).includes('\n')))) { e.preventDefault(); api.move(block.id, -1); return; }
    if (e.key === 'ArrowDown' && a === b && (a === el.value.length || (single && !el.value.slice(a).includes('\n')))) { e.preventDefault(); api.move(block.id, 1); return; }
  };
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const txt = e.clipboardData.getData('text/plain');
    if (!txt || !/\r|\n/.test(txt) || readOnly) return;
    e.preventDefault();
    const el = e.currentTarget;
    const lines = txt.replace(/\r\n?/g, '\n').split('\n');
    api.paste(block.id, el.value.slice(0, el.selectionStart), lines, el.value.slice(el.selectionEnd));
  };
  const linked = hints && state !== 'none';
  return (
    <div className={cx('ms-block', `k-${kind}`, focus && 'flash')} data-block={block.id}>
      <button type="button" className="ms-handle" tabIndex={-1} onClick={(e) => api.menu(e, block.id)} aria-label={t('ms.paragraphMenu')}><Icon name="grip" size={13} /></button>
      {linked && <span className={cx('ms-bar', state)} style={{ ['--bar' as any]: color }} {...hoverProps(() => <LinkCard session={session} blockId={block.id} />, { delay: 300, side: 'left' })} />}
      <div className="ms-edit">
        <div className="ms-mirror" aria-hidden="true">{block.text ? mirror(block.text, speakerColor) : <span className="ms-ph">{placeholder || '​'}</span>}{'​'}</div>
        <textarea ref={ref} className="ms-input" value={block.text} spellCheck={false} readOnly={readOnly} rows={1}
          onChange={(e) => api.change(block.id, e.target.value)} onKeyDown={onKey} onPaste={onPaste} onFocus={() => api.focused(block.id)}
          aria-label={t('ms.paragraph')} />
      </div>
      {generatable && !readOnly && <button type="button" className="ms-gen" onClick={() => api.generateAt(block.id)} title={`${t('ms.generateScene')} (${shortcut('Mod+Enter')})`}><Icon name="sparkles" size={12} />{t('ms.generateShort')}</button>}
    </div>
  );
});

export function ManuscriptPanel({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const prefs = usePrefs();
  const p = session.project;
  const blocks = blocksOf(session);
  const mode = session.ui.manuscript || 'split';
  const readOnly = !can(session, 'manuscript');
  const hints = prefs.manuscriptHints;
  const [focus, setFocus] = useState<FocusReq | null>(null);
  // The outline is remembered separately beside the workspace (off by default: room for the page) and full width (on).
  const olKey = `vne.ms.outline.${mode}`;
  const [olPref, setOlPref] = useState<Record<string, boolean>>(() => { try { return { split: localStorage.getItem('vne.ms.outline.split') === '1', full: localStorage.getItem('vne.ms.outline.full') !== '0' }; } catch { return { split: false, full: true }; } });
  const outline = olPref[mode];
  const setOutline = (v: boolean) => { setOlPref({ ...olPref, [mode]: v }); try { localStorage.setItem(olKey, v ? '1' : '0'); } catch { /* ignore */ } };
  const [find, setFind] = useState<{ q: string; r: string } | null>(null);
  const activeRef = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => manuscriptStats(p, blocks), [blocks, p.nodes, p.chapters]);
  const states = useMemo(() => blocks.map((b) => (b.link ? linkState(p, b).state : 'none' as LinkState)), [blocks, p.nodes, p.chapters, p.characters]);
  const secs = useMemo(() => sections(blocks), [blocks]);
  // Margin bar color: the chapter's color in the story graph.
  const colors = useMemo(() => {
    const out: string[] = [];
    let c = 'var(--accent)';
    blocks.forEach((b) => {
      const k = parseBlock(b.text);
      if (k.kind === 'chapter') { const ch = b.link?.chapterId ? p.chapters.find((x) => x.id === b.link!.chapterId) : null; c = ch?.color || 'var(--accent)'; }
      out.push(c);
    });
    return out;
  }, [blocks, p.chapters]);
  const speakerColors = useMemo(() => new Map(p.characters.map((c) => [c.name.trim().toLowerCase(), c.color])), [p.characters]);

  // "Open in manuscript" from a hover card or a comment.
  useEffect(() => {
    const f = session.ui.manuscriptFocus;
    if (!f) return;
    const b = blocks.find((x) => x.id === f.blockId);
    if (b) setFocus({ id: b.id, pos: 0, key: Date.now() });
  }, [session.ui.manuscriptFocus?.key]);

  const api = useRef<RowApi>(null as any);
  api.current = {
    change: (id, text) => setText(session, id, text),
    split: (id, before, after) => {
      const b = blocksOf(session).find((x) => x.id === id);
      const k = b ? parseBlock(b.text).kind : 'blank';
      // Enter after a speaker's line starts the next line with nothing typed; headings never carry their text over.
      const nid = splitBlock(session, id, before, after);
      void k;
      setFocus({ id: nid, pos: 0, key: Date.now() });
    },
    mergeUp: (id) => { const r = mergeUp(session, id); if (r) setFocus({ ...r, key: Date.now() }); },
    mergeDown: (id) => { const bs = blocksOf(session); const i = bs.findIndex((x) => x.id === id); const nx = bs[i + 1]; if (nx) { const r = mergeUp(session, nx.id); if (r) setFocus({ ...r, key: Date.now() }); } },
    paste: (id, before, lines, after) => { const r = pasteLines(session, id, before, lines, after); setFocus({ ...r, key: Date.now() }); },
    move: (id, dir) => {
      const bs = blocksOf(session);
      const i = bs.findIndex((x) => x.id === id);
      const o = bs[i + dir];
      if (o) setFocus({ id: o.id, pos: dir < 0 ? o.text.length : 0, key: Date.now() });
    },
    focused: (id) => { activeRef.current = id; },
    undo: (redo) => { const h = session.history; const l = redo ? h.redo() : h.undo(); if (l) store.toast(t(redo ? 'history.redid' : 'history.undid', { label: l })); },
    generateAt: (id) => runGenerate({ section: blocksOf(session).findIndex((x) => x.id === id) }),
    menu: (e, id) => openMenu(e, blockMenu(id)),
  };
  const rowApi = useMemo<RowApi>(() => ({
    change: (...a) => api.current.change(...a), split: (...a) => api.current.split(...a), mergeUp: (...a) => api.current.mergeUp(...a),
    mergeDown: (...a) => api.current.mergeDown(...a), paste: (...a) => api.current.paste(...a), move: (...a) => api.current.move(...a),
    menu: (...a) => api.current.menu(...a), focused: (...a) => api.current.focused(...a), undo: (...a) => api.current.undo(...a), generateAt: (...a) => api.current.generateAt(...a),
  }), []);

  const runGenerate = (which: Parameters<typeof generate>[1]) => {
    const r = generate(session, which);
    if (!r.scenes && !r.lines) { store.toast(t(r.skipped ? 'ms.generateNothingLinked' : 'ms.generateNothing')); return; }
    store.toast(t('ms.generated', { scenes: r.scenes, lines: r.lines, choices: r.choices }) + (r.warnings.length ? ` ${t('ms.generatedWarnings', { n: r.warnings.length })}` : ''), 'success');
    // Show the new scenes in the story graph.
    if (r.firstNodeId) session.focusNode(r.firstNodeId);
  };

  const blockMenu = (id: string): MenuItem[] => {
    const bs = blocksOf(session);
    const i = bs.findIndex((x) => x.id === id);
    const b = bs[i];
    if (!b) return [];
    const k = parseBlock(b.text).kind;
    const sec = secs.find((s) => s.head === i || s.body.includes(i));
    const items: MenuItem[] = [];
    if (!readOnly) {
      items.push({ label: t('ms.insertAbove'), icon: 'arrowUp', onClick: () => { const prev = bs[i - 1]; const [nid] = insertBlocks(session, prev ? prev.id : null, ['']); if (!prev) msUpdate(session, t('ms.history.insert'), (list) => { const k2 = list.findIndex((x) => x.id === nid); const [m] = list.splice(k2, 1); list.unshift(m); }); setFocus({ id: nid, pos: 0, key: Date.now() }); } });
      items.push({ label: t('ms.insertBelow'), icon: 'arrowDown', onClick: () => { const [nid] = insertBlocks(session, id, ['']); setFocus({ id: nid, pos: 0, key: Date.now() }); } });
      items.push({ separator: true });
      if (k === 'chapter') items.push({ label: t('ms.generateChapter'), icon: 'sparkles', onClick: () => runGenerate({ chapter: i }) });
      else if (sec) items.push({ label: t('ms.generateScene'), icon: 'sparkles', shortcut: shortcut('Mod+Enter'), onClick: () => runGenerate({ section: i }) });
      items.push(...linkTargetMenu(session, b));
      items.push({ separator: true });
    }
    items.push({ label: t('team.addComment'), icon: 'comment', onClick: () => openComments(session, { kind: 'manuscript', id }) });
    if (!readOnly) items.push({ label: t('ms.deleteParagraph'), icon: 'trash', danger: true, onClick: () => deleteBlock(session, id) });
    return items;
  };

  const start = (kind: 'blank' | 'template' | 'game') => {
    if (kind === 'game') { const n = manuscriptFromGame(session); store.toast(t('ms.fromGameDone', { n })); return; }
    const text = kind === 'template' ? t('ms.template') : '';
    if (kind === 'blank') { const [id] = insertBlocks(session, null, ['']); setFocus({ id, pos: 0, key: Date.now() }); return; }
    loadText(session, text, 'append');
  };

  const download = (name: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const base = (p.settings.title || p.name || 'manuscript').replace(/[\\/:*?"<>|]+/g, '_');
  const exportAs = (fmt: 'docx' | 'md' | 'txt' | 'fountain') => {
    if (fmt === 'docx') download(`${base}.docx`, blocksToDocx(blocks, p.settings.title || p.name));
    if (fmt === 'md') download(`${base}.md`, new Blob([blocksToMarkdown(blocks)], { type: 'text/markdown;charset=utf-8' }));
    if (fmt === 'txt') download(`${base}.txt`, new Blob([blocksToText(blocks)], { type: 'text/plain;charset=utf-8' }));
    if (fmt === 'fountain') download(`${base}.fountain`, new Blob([blocksToFountain(blocks, p.settings.title || p.name)], { type: 'text/plain;charset=utf-8' }));
  };
  const importFile = async (f: File) => {
    let text: string | null;
    if (/\.docx$/i.test(f.name)) text = await docxToText(await f.arrayBuffer());
    else if (/\.fountain$/i.test(f.name)) text = fountainToText(await f.text());
    else if (/\.md$/i.test(f.name)) text = (await f.text()).replace(/^\*\*(.+?):\*\*\s*/gm, '$1: ').replace(/^- (.+?) → (.+)$/gm, '* $1 -> $2').replace(/^- /gm, '* ').replace(/^\*\((.+)\)\*$/gm, '（$1）');
    else text = await f.text();
    if (text === null) { store.toast(t('ms.importFailed'), 'error'); return; }
    const replace = !blocks.some((b) => b.text.trim()) || await store.confirm(t('ms.importTitle'), t('ms.importAsk'), t('ms.importReplace'), false, t('ms.importAppend'));
    const n = loadText(session, text, replace ? 'replace' : 'append');
    store.toast(t('ms.imported', { n }), 'success');
  };

  // Find and replace.
  const findNext = (dir: 1 | -1) => {
    if (!find?.q) return;
    const q = find.q.toLowerCase();
    const bs = blocksOf(session);
    const from = Math.max(0, bs.findIndex((x) => x.id === activeRef.current));
    for (let k = 1; k <= bs.length; k++) {
      const b = bs[(from + dir * k + bs.length * 2) % bs.length];
      const at = b.text.toLowerCase().indexOf(q);
      if (at >= 0) { setFocus({ id: b.id, pos: at, end: at + q.length, key: Date.now() }); return; }
    }
    store.toast(t('ms.notFound'));
  };
  const replaceAll = () => {
    if (!find?.q) return;
    const re = new RegExp(find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let n = 0;
    msUpdate(session, t('ms.history.replace'), (bs) => { for (const b of bs) { const v = b.text.replace(re, () => { n++; return find.r; }); if (v !== b.text) b.text = v; } });
    store.toast(t('ms.replaced', { n }));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'f' || !pageRef.current?.closest('.ms-panel')?.contains(document.activeElement)) return;
      e.preventDefault();
      setFind((f) => f || { q: '', r: '' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const headings = blocks.map((b, i) => ({ b, i, k: parseBlock(b.text) })).filter((x) => x.k.kind === 'chapter' || x.k.kind === 'scene');
  const pct = stats.linkable ? Math.round((stats.linked / stats.linkable) * 100) : 0;
  const currentChapterIndex = () => { const bs = blocksOf(session); const i = bs.findIndex((x) => x.id === activeRef.current); for (let k = i; k >= 0; k--) if (parseBlock(bs[k].text).kind === 'chapter') return k; return -1; };

  return (
    <section className={cx('ms-panel', mode === 'full' && 'full')} aria-label={t('ms.title')}>
      <div className="ms-toolbar">
        <Icon name="manuscript" size={15} />
        <b>{t('ms.title')}</b>
        <span className="ms-stats" title={t('ms.statsHint', { lines: stats.lines, choices: stats.choices, scenes: stats.scenes })}>
          {t('ms.stats', { words: stats.words.toLocaleString(), minutes: stats.minutes })}
          {stats.linkable > 0 && <> · <span className={cx(stats.changed > 0 && 'ms-changed-count')}>{t('ms.coverage', { pct })}{stats.changed > 0 ? ` · ${t('ms.changedN', { n: stats.changed })}` : ''}</span></>}
        </span>
        <div className="grow" />
        {!readOnly && <>
          <IconButton icon="bold" size={14} title={`${t('ms.bold')} (${shortcut('Mod+B')})`} onClick={() => { const el = document.activeElement as HTMLTextAreaElement | null; if (el?.classList.contains('ms-input')) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, ctrlKey: true, bubbles: true })); }} />
          <IconButton icon="italic" size={14} title={`${t('ms.italic')} (${shortcut('Mod+I')})`} onClick={() => { const el = document.activeElement as HTMLTextAreaElement | null; if (el?.classList.contains('ms-input')) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', metaKey: true, ctrlKey: true, bubbles: true })); }} />
          <Button small kind="ghost" icon="sparkles" onClick={(e) => openMenuBelow(e.currentTarget as HTMLElement, [
            { label: t('ms.generateScene'), shortcut: shortcut('Mod+Enter'), icon: 'scene', disabled: !activeRef.current, onClick: () => activeRef.current && runGenerate({ section: blocksOf(session).findIndex((x) => x.id === activeRef.current) }) },
            { label: t('ms.generateChapter'), icon: 'book', disabled: currentChapterIndex() < 0, onClick: () => runGenerate({ chapter: currentChapterIndex() }) },
            { label: t('ms.generateAll'), icon: 'sparkles', onClick: () => runGenerate('all') },
            { separator: true },
            { label: t('ms.autoLink'), icon: 'link', hint: t('ms.autoLinkHint'), onClick: () => { const n = autoLink(session); store.toast(n ? t('ms.autoLinked', { n }) : t('ms.autoLinkNone')); } },
          ])}>{t('ms.toGame')}</Button>
        </>}
        <IconButton icon="search" size={14} title={`${t('ms.find')} (${shortcut('Mod+F')})`} active={!!find} onClick={() => setFind(find ? null : { q: '', r: '' })} />
        <IconButton icon="file" size={14} title={t('ms.files')} onClick={(e) => openMenu(e, [
          ...(!readOnly ? [{ label: t('ms.import'), icon: 'upload', hint: '.docx .txt .md .fountain', onClick: () => fileRef.current?.click() } as MenuItem, { separator: true } as MenuItem] : []),
          { header: true, label: t('ms.exportAs') },
          { label: 'Word (.docx)', icon: 'fileText', onClick: () => exportAs('docx') },
          { label: 'Markdown (.md)', icon: 'fileText', onClick: () => exportAs('md') },
          { label: t('ms.plainText'), icon: 'fileText', onClick: () => exportAs('txt') },
          { label: 'Fountain (.fountain)', icon: 'fileText', onClick: () => exportAs('fountain') },
        ])} />
        <IconButton icon="list" size={14} title={t('ms.outline')} active={outline} onClick={() => setOutline(!outline)} />
        <IconButton icon={mode === 'full' ? 'columns' : 'maximize'} size={14} title={mode === 'full' ? t('ms.sideBySide') : t('ms.fill')} onClick={() => session.setUI({ manuscript: mode === 'full' ? 'split' : 'full' })} />
        <IconButton icon="more" size={14} title={t('ms.more')} onClick={(e) => openMenu(e, [
          { label: t('ms.showHints'), checked: hints, hint: t('ms.showHintsHint'), onClick: () => setPrefs({ manuscriptHints: !hints }) },
          ...(!readOnly && blocks.length ? [{ label: t('ms.fromGameReplace'), icon: 'refresh', onClick: async () => { if (await store.confirm(t('ms.fromGame'), t('ms.fromGameAsk'), t('ms.fromGame'), true)) start('game'); } } as MenuItem] : []),
          { separator: true },
          { label: t('ms.turnOff'), icon: 'power', hint: t('ms.turnOffHint'), onClick: () => { setPrefs({ manuscript: false }); session.setUI({ manuscript: null }); store.toast(t('ms.turnedOff'), 'info', { label: t('ms.turnOn'), run: () => setPrefs({ manuscript: true }) }); } },
        ])} />
        <IconButton icon="close" size={14} title={`${t('ms.hide')} (${shortcut('Mod+Shift+M')})`} onClick={() => session.setUI({ manuscript: null })} />
      </div>
      {find && (
        <div className="ms-find">
          <input className="input" autoFocus placeholder={t('ms.find')} value={find.q} onChange={(e) => setFind({ ...find, q: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') setFind(null); }} />
          {!readOnly && <input className="input" placeholder={t('ms.replaceWith')} value={find.r} onChange={(e) => setFind({ ...find, r: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setFind(null); }} />}
          <IconButton icon="chevronUp" size={14} title={t('ms.findPrev')} onClick={() => findNext(-1)} />
          <IconButton icon="chevronDown" size={14} title={t('ms.findNext')} onClick={() => findNext(1)} />
          {!readOnly && <Button small onClick={replaceAll} disabled={!find.q}>{t('ms.replaceAll')}</Button>}
        </div>
      )}
      <input ref={fileRef} type="file" hidden accept=".txt,.md,.fountain,.docx,text/plain" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
      <div className="ms-body">
        {outline && headings.length > 0 && (
          <nav className="ms-outline" aria-label={t('ms.outline')}>
            {headings.map(({ b, i, k }) => (
              <button key={b.id} type="button" className={cx('ms-ol', `k-${k.kind}`)} onClick={() => setFocus({ id: b.id, pos: b.text.length, key: Date.now() })}>
                {hints && k.kind === 'scene' && <span className={cx('ms-ol-dot', states[i])} />}
                <span className="ms-ol-text">{k.text}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="ms-scroll" ref={pageRef}>
          {blocks.length === 0 ? (
            <Empty icon="manuscript" title={t('ms.emptyTitle')} action={!readOnly && <div className="ms-start">
              <Button kind="primary" icon="penLine" onClick={() => start('blank')}>{t('ms.startWriting')}</Button>
              <Button icon="fileText" onClick={() => start('template')}>{t('ms.startTemplate')}</Button>
              {Object.values(p.nodes).some((n) => n.type === 'core.scene') && <Button icon="refresh" onClick={() => start('game')}>{t('ms.fromGame')}</Button>}
              <Button icon="upload" onClick={() => fileRef.current?.click()}>{t('ms.import')}</Button>
            </div>}>{t('ms.emptyText')}</Empty>
          ) : (
            <div className="ms-page">
              {blocks.map((b, i) => {
                const k = parseBlock(b.text);
                const gen = k.kind === 'scene' && !(b.link && resolveLink(p, b.link));
                return (
                  <Row key={b.id} block={b} state={states[i]} color={colors[i]} focus={focus?.id === b.id ? focus : null} api={rowApi} hints={hints} readOnly={readOnly}
                    speakerColor={k.kind === 'line' ? speakerColors.get((k.speaker || '').trim().toLowerCase()) : undefined}
                    placeholder={blocks.length === 1 && i === 0 ? t('ms.placeholder') : undefined} generatable={gen} session={session} />
                );
              })}
              {!readOnly && <button type="button" className="ms-append" onClick={() => { const last = blocks[blocks.length - 1]; if (last && !last.text) { setFocus({ id: last.id, pos: 0, key: Date.now() }); return; } const [id] = insertBlocks(session, null, ['']); setFocus({ id, pos: 0, key: Date.now() }); }} aria-label={t('ms.insertBelow')} />}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** The button that shows and hides the manuscript (workspace tab bar). */
export function ManuscriptToggle({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const prefs = usePrefs();
  if (!prefs.manuscript) return null;
  const open = !!session.ui.manuscript;
  return <IconButton icon="manuscript" size={15} active={open} title={`${t(open ? 'ms.hide' : 'ms.show')} (${shortcut('Mod+Shift+M')})`} onClick={() => session.setUI({ manuscript: open ? null : 'split' })} />;
}

export { setLink };
