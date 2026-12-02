/** The "Game systems" menu (top bar): system screens, codex, achievements, mixer, publishing. */
import type { ProjectSession } from '../state/session';
import { store } from '../state/store';
import type { MenuItem } from '../ui/Menu';
import { openUIDesigner } from './UIDesigner';

export function systemsMenu(session: ProjectSession, t: (k: string, p?: any) => string): MenuItem[] {
  const showData = (section: string) => {
    session.setUI({ sidebar: 'data' });
    try { localStorage.setItem(`vne.section.${section}`, '1'); } catch { /* ignore */ }
    setTimeout(() => document.querySelector(`[data-section="${section}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
  };
  return [
    { label: t('ui.title'), icon: 'uiDesign', hint: t('ui.menuHint'), onClick: () => openUIDesigner(session) },
    { label: t('codex.title'), icon: 'codex', hint: t('codex.menuHint'), onClick: () => showData('data.codex') },
    { label: t('ach.title'), icon: 'trophy', hint: t('ach.menuHint'), onClick: () => showData('data.ach') },
    { label: t('mixer.title'), icon: 'mixer', hint: t('mixer.menuHint'), onClick: () => store.open({ kind: 'mixer' }) },
    { label: t('voice.title'), icon: 'mic', onClick: () => store.open({ kind: 'voice' }) },
    { separator: true },
    { label: t('publish.title'), icon: 'rocket', hint: t('publish.menuHint'), onClick: () => store.open({ kind: 'publish' }) },
  ];
}
