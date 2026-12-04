/**
 * Transition graphs in the story outline (2.1.1): they are not story nodes, so without this they
 * could only be reached from a page's or a connection's inspector.
 */
import { useState } from 'react';
import { TRANSITION_PRESETS } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useT } from '../state/store';
import { Icon } from '../ui/Icon';
import { IconButton, cx } from '../ui/controls';
import { openMenu, MenuItem } from '../ui/Menu';
import { TRANSITION_TAB, openTransitionGraph, newTransitionGraph, addReadyMadeTransition } from './TransitionField';

/** Menu items that make a transition graph (empty or ready-made) and open it. */
export function newTransitionItems(session: ProjectSession): MenuItem[] {
  const t = session.i18n.t;
  const inProject = new Set((session.project.transitionGraphs || []).map((g) => g.presetId).filter(Boolean));
  return [
    { label: t('tr.newEmpty'), icon: 'plus', onClick: () => {
      let id = '';
      session.update(t('tr.new'), (d) => { id = newTransitionGraph(d, t('tr.newName', { n: (d.transitionGraphs || []).length + 1 })); });
      if (id) openTransitionGraph(session, id);
    } },
    { header: true, label: t('tr.readyMade') },
    ...TRANSITION_PRESETS.filter((p) => !inProject.has(p.id)).map((p) => ({ label: t(p.label), icon: 'transition', onClick: () => {
      let id: string | null = null;
      session.update(t('tr.new'), (d) => { id = addReadyMadeTransition(session, d, p.id); });
      if (id) openTransitionGraph(session, id);
    } })),
  ];
}

/** Menu items that open the project's transition graphs, then the ones that make a new graph. */
export function transitionGraphItems(session: ProjectSession): MenuItem[] {
  const graphs = session.project.transitionGraphs || [];
  return [
    ...graphs.map((g) => ({ label: g.name, icon: 'transition', onClick: () => openTransitionGraph(session, g.id) })),
    ...(graphs.length ? [{ separator: true }] : []),
    ...newTransitionItems(session),
  ];
}

export function TransitionOutline({ session }: { session: ProjectSession }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const graphs = session.project.transitionGraphs || [];
  const tab = session.ui.tabs[session.ui.active] as any;
  const activeId = tab?.kind === 'custom' && String(tab.id).startsWith(TRANSITION_TAB) ? String(tab.id).slice(TRANSITION_TAB.length) : null;
  return (
    <div className="tr-outline">
      <div className={cx('chapter-row', 'overview', 'tr-row')} role="button" tabIndex={0} title={t('tr.outlineHint')}
        onClick={() => setOpen(!open)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!open); } }}>
        <Icon name="transition" size={14} /><span className="outline-name">{t('tr.project')}</span>
        {graphs.length ? <span className="count">{graphs.length}</span> : null}
        <IconButton icon="plus" size={13} className="tr-add" title={t('tr.new')} onClick={(e) => { e.stopPropagation(); openMenu(e, newTransitionItems(session), { search: true }); }} />
      </div>
      {open && (
        <div className="tr-list">
          {graphs.map((g) => (
            <button key={g.id} type="button" className={cx('outline-node', g.id === activeId && 'active')} onClick={() => openTransitionGraph(session, g.id)}>
              <Icon name="transition" size={13} /><span className="outline-name">{g.name}</span>
            </button>
          ))}
          {!graphs.length && <div className="muted small tr-empty">{t('tr.outlineEmpty')}</div>}
        </div>
      )}
    </div>
  );
}
