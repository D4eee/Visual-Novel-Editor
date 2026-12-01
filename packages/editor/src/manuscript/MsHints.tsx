/**
 * Link hints between the manuscript and the game: the cards shown when the pointer rests on a
 * paragraph's margin bar, on a story node, or on a dialogue line's number. They stay small: what
 * it is, whether the texts still match, and a few actions.
 */
import type { MsBlock } from '@vne/core';
import { manuscriptOf, parseBlock, linkState, passageForNode, blockForItem, sections, resolveLink, teamOf, assigneesOf, commentsFor, sceneLines, choiceLayers } from '@vne/core';
import type { SceneData } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { usePrefs } from '../state/prefs';
import { Button, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { hoverCloseNow, hoverProps } from '../ui/HoverCard';
import { openMenu, MenuItem } from '../ui/Menu';
import { personName } from '../team/teamOps';
import { pushBlock, pullBlock, acceptDifference, setLink, pushSection, pullSection, pendingInSection } from './msOps';

/** Hints are shown when the manuscript is on, hints are on, and the project has a manuscript. */
export function useHints(session: ProjectSession): boolean {
  const prefs = usePrefs();
  return prefs.manuscript && prefs.manuscriptHints && manuscriptOf(session.project).blocks.length > 0;
}

export function openInManuscript(session: ProjectSession, blockId: string): void {
  hoverCloseNow();
  session.setUI({ manuscript: session.ui.manuscript || 'split', manuscriptFocus: { blockId, key: Date.now() } });
}

const act = (fn: () => void) => () => { hoverCloseNow(); fn(); };

/** A paragraph as compared with the game: lines keep their speaker, choices lose their target. */
const mineText = (text: string) => { const k = parseBlock(text); return k.kind === 'line' ? `${k.speaker}${k.portrait ? ` (${k.portrait})` : ''}: ${k.text}` : k.text; };

function Diff({ mine, game }: { mine: string; game: string }) {
  const t = useT();
  return (
    <div className="hc-diff">
      <div><span className="hc-diff-label">{t('ms.inManuscript')}</span>{mine}</div>
      <div><span className="hc-diff-label">{t('ms.inGame')}</span>{game}</div>
    </div>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div className="hc-actions">{children}</div>;
}

/** Card of a manuscript paragraph's link. */
export function LinkCard({ session, blockId }: { session: ProjectSession; blockId: string }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const bs = manuscriptOf(p).blocks;
  const index = bs.findIndex((x) => x.id === blockId);
  const b = bs[index];
  if (!b?.link) return null;
  const { state, target } = linkState(p, b);
  const node = target?.nodeId ? p.nodes[target.nodeId] : null;
  let title = '', sub = '';
  if (target?.kind === 'chapter') { title = target.text; sub = t('ms.kind.chapter'); }
  if (target?.kind === 'scene' && node) {
    title = node.name;
    const task = teamOf(p).tasks.find((x) => x.id === node.id);
    const people = assigneesOf(p, node.id).map((id) => personName(session, id));
    const lines = sceneLines(node.data as SceneData).length;
    const parts = [t('ms.kind.scene'), t('ms.linesN', { n: lines })];
    if (task?.status) parts.push(t(`status.${task.status}`));
    if (people.length) parts.push(people.join(', '));
    const open = commentsFor(p, node.id, { open: true }).length;
    if (open) parts.push(t('ms.commentsN', { n: open }));
    sub = parts.join(' · ');
  }
  if (target?.kind === 'line' && node) { title = node.name; sub = t('ms.lineN', { n: target.index! }); }
  if (target?.kind === 'choice' && node) { title = node.name; sub = t('ms.kind.choice'); }
  const pending = target?.kind === 'scene' ? pendingInSection(p, index) : 0;
  // Lines and choices of the scene that no paragraph is linked to yet.
  const gameExtra = target?.kind === 'scene' && node ? [...sceneLines(node.data as SceneData).map((l) => l.id), ...choiceLayers(node.data as SceneData).map((c) => c.id)].filter((id) => !bs.some((x) => x.link?.nodeId === node.id && x.link.item === id)).length : 0;
  const changedInSection = target?.kind === 'scene' ? (sections(bs).find((s) => s.head === index)?.body || []).filter((i) => linkState(p, bs[i]).state === 'changed').length : 0;
  return (
    <div className="hc">
      <div className="hc-head">
        <span className={cx('hc-dot', state)} />
        <div className="hc-titles"><div className="hc-title">{state === 'broken' ? t('ms.broken') : title}</div>{state !== 'broken' && <div className="hc-sub">{sub}</div>}</div>
      </div>
      {state === 'changed' && target && <Diff mine={mineText(b.text)} game={target.kind === 'line' ? target.text.replace(/^> /, '') : target.text} />}
      {state === 'broken' && <div className="hc-note">{t('ms.brokenText')}</div>}
      {target?.kind === 'scene' && (pending > 0 || changedInSection > 0) && <div className="hc-note">{t('ms.sectionPending', { n: pending, c: changedInSection })}</div>}
      {target?.kind === 'scene' && gameExtra > 0 && <div className="hc-note">{t('ms.gameExtra', { n: gameExtra })}</div>}
      <Actions>
        {state === 'changed' && <>
          <Button small kind="primary" onClick={act(() => pushBlock(session, b.id))} title={t('ms.useManuscriptHint')}>{t('ms.useManuscript')}</Button>
          <Button small onClick={act(() => pullBlock(session, b.id))} title={t('ms.useGameHint')}>{t('ms.useGame')}</Button>
          <Button small kind="ghost" onClick={act(() => acceptDifference(session, b.id))} title={t('ms.keepBothHint')}>{t('ms.keepBoth')}</Button>
        </>}
        {target?.kind === 'scene' && (pending > 0 || changedInSection > 0) && <Button small kind="primary" icon="arrowRight" onClick={act(() => { const r = pushSection(session, index); store.toast(t('ms.pushed', r)); })}>{t('ms.updateGame')}</Button>}
        {target?.kind === 'scene' && (gameExtra > 0 || changedInSection > 0) && <Button small kind="ghost" onClick={act(() => { const r = pullSection(session, index); store.toast(t('ms.pulled', r)); })} title={t('ms.updateManuscriptHint')}>{t('ms.updateManuscript')}</Button>}
        {node && <Button small kind="ghost" icon="workflow" onClick={act(() => session.focusNode(node.id))}>{t('ms.showInGraph')}</Button>}
        {node && node.type === 'core.scene' && <Button small kind="ghost" icon="scene" onClick={act(() => { session.openNode(node.id); if (target?.kind === 'line') session.setSceneUI(node.id, { selectedLine: b.link!.item! }); })}>{t('ms.openScene')}</Button>}
        <Button small kind="ghost" icon="unlink" onClick={act(() => setLink(session, b.id, null))}>{t('ms.unlink')}</Button>
      </Actions>
    </div>
  );
}

const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Card of a story node: the start of its passage in the manuscript. */
export function PassageCard({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const passage = passageForNode(p, nodeId);
  if (!passage.length) return null;
  const body = passage.filter((b) => ['line', 'narration', 'choice'].includes(parseBlock(b.text).kind));
  const shown = body.slice(0, 3);
  const changed = passage.filter((b) => linkState(p, b).state === 'changed').length;
  return (
    <div className="hc hc-passage">
      <div className="hc-quote">
        {shown.map((b) => { const k = parseBlock(b.text); return (
          <div key={b.id} className={cx('hc-q', `k-${k.kind}`)}>{k.kind === 'line' ? <><b>{k.speaker}</b>{'：'}{short(k.text)}</> : k.kind === 'choice' ? `▸ ${short(k.text)}` : short(k.text)}</div>
        ); })}
        {body.length > shown.length && <div className="hc-more">{t('ms.moreN', { n: body.length - shown.length })}</div>}
        {!body.length && <div className="hc-more">{t('ms.headingOnly')}</div>}
      </div>
      <div className="hc-foot">
        {changed > 0 && <span className="hc-warn"><span className="hc-dot changed" />{t('ms.changedN', { n: changed })}</span>}
        <button type="button" className="link" onClick={() => openInManuscript(session, passage[0].id)}>{t('ms.openInManuscript')}</button>
      </div>
    </div>
  );
}

/** Card of a dialogue line or choice: its sentence in the manuscript. */
export function LineCard({ session, nodeId, itemId }: { session: ProjectSession; nodeId: string; itemId: string }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const b = blockForItem(p, nodeId, itemId);
  if (!b) return null;
  const { state, target } = linkState(p, b);
  const k = parseBlock(b.text);
  return (
    <div className="hc">
      {state === 'changed' && target ? <Diff mine={mineText(b.text)} game={target.kind === 'line' ? target.text.replace(/^> /, '') : target.text} />
        : <div className="hc-quote"><div className="hc-q">{k.kind === 'line' ? <><b>{k.speaker}</b>{'：'}{k.text}</> : k.text}</div></div>}
      <Actions>
        {state === 'changed' && <>
          <Button small kind="primary" onClick={act(() => pushBlock(session, b.id))}>{t('ms.useManuscript')}</Button>
          <Button small onClick={act(() => pullBlock(session, b.id))}>{t('ms.useGame')}</Button>
          <Button small kind="ghost" onClick={act(() => acceptDifference(session, b.id))}>{t('ms.keepBoth')}</Button>
        </>}
        <Button small kind="ghost" icon="manuscript" onClick={() => openInManuscript(session, b.id)}>{t('ms.openInManuscript')}</Button>
      </Actions>
    </div>
  );
}

/** A dialogue line's number in the scene editor: marked when linked, with its card on hover. */
export function LineLinkMark({ session, nodeId, itemId, children }: { session: ProjectSession; nodeId: string; itemId: string; children: React.ReactNode }) {
  const hints = useHints(session);
  const b = hints ? blockForItem(session.project, nodeId, itemId) : null;
  if (!b) return <span className="line-num">{children}</span>;
  const st = linkState(session.project, b).state;
  return <span className={cx('line-num', 'ms-linked', st)} {...hoverProps(() => <LineCard session={session} nodeId={nodeId} itemId={itemId} />, { delay: 350 })}>{children}</span>;
}

/** "Link to…" menu items for a paragraph (what it can point at depends on what it is). */
export function linkTargetMenu(session: ProjectSession, b: MsBlock): MenuItem[] {
  const t = session.i18n.t;
  const p = session.project;
  const k = parseBlock(b.text).kind;
  const items: MenuItem[] = [];
  const bs = manuscriptOf(p).blocks;
  const i = bs.findIndex((x) => x.id === b.id);
  const pick = (list: MenuItem[], e?: { x: number; y: number }) => openMenu(e || { x: window.innerWidth / 2 - 140, y: 120 }, list, { search: true, title: t('ms.linkTo') });
  if (k === 'chapter') {
    items.push({ label: t('ms.linkTo'), icon: 'link', onClick: () => pick(p.chapters.map((c) => ({ label: c.name, icon: 'book', onClick: () => setLink(session, b.id, { chapterId: c.id }) }))) });
  } else if (k === 'scene') {
    const scenes = Object.values(p.nodes).filter((n) => n.type === 'core.scene');
    items.push({ label: t('ms.linkTo'), icon: 'link', onClick: () => pick(scenes.map((n) => ({ label: n.name, hint: p.chapters.find((c) => c.id === n.chapterId)?.name, icon: 'scene', onClick: () => setLink(session, b.id, { nodeId: n.id }) }))) });
  } else if (k === 'line' || k === 'narration' || k === 'choice') {
    // Lines of the scene this section's heading is linked to (or of every scene).
    const sec = sections(bs).find((s) => s.body.includes(i));
    const headNode = sec && sec.head >= 0 ? bs[sec.head].link?.nodeId : undefined;
    const nodes = Object.values(p.nodes).filter((n) => n.type === 'core.scene' && (!headNode || n.id === headNode));
    const list: MenuItem[] = [];
    for (const n of nodes) {
      const d = n.data as SceneData;
      if (k === 'choice') for (const c of choiceLayers(d)) list.push({ label: short(String(c.props.text ?? ''), 60), hint: n.name, icon: 'choice', onClick: () => setLink(session, b.id, { nodeId: n.id, item: c.id }) });
      else sceneLines(d).forEach((l, j) => {
        const ch = p.characters.find((c) => c.id === l.speakerId);
        list.push({ label: short(`${ch ? `${ch.name}: ` : ''}${l.text}`, 60), hint: `${n.name} · ${j + 1}`, icon: 'message', onClick: () => setLink(session, b.id, { nodeId: n.id, item: l.id }) });
      });
    }
    items.push({ label: t('ms.linkTo'), icon: 'link', disabled: !list.length, hint: list.length ? undefined : t('ms.linkNothing'), onClick: () => pick(list) });
  }
  if (b.link && resolveLink(p, b.link)) {
    const tg = resolveLink(p, b.link)!;
    if (tg.nodeId) items.push({ label: t('ms.showInGraph'), icon: 'workflow', onClick: () => session.focusNode(tg.nodeId!) });
    items.push({ label: t('ms.unlink'), icon: 'unlink', onClick: () => setLink(session, b.id, null) });
  } else if (b.link) items.push({ label: t('ms.unlink'), icon: 'unlink', onClick: () => setLink(session, b.id, null) });
  return items;
}

export { Icon };
