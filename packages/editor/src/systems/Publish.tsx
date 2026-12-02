/**
 * Publishing (1.6): push builds to itch.io with butler, and make a Steam upload folder
 * (SteamPipe scripts, a folder per platform and the achievements list).
 */
import { useState } from 'react';
import type { PublishSettings } from '@vne/core';
import { achievementsOf, achievementsCsv, steamApiName } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { getPrefs } from '../state/prefs';
import { Modal } from '../ui/Modal';
import { Icon } from '../ui/Icon';
import { Button, Field, TextInput, Tabs, cx } from '../ui/controls';
import { call, joinPath, isElectron } from '../host';
import { runExport } from '../export/runExport';

type Tab = 'itch' | 'steam';
const ITCH = 'itch.io';
const PLATFORMS = [
  { id: 'web', target: 'web', icon: 'web', label: 'export.web', channel: 'html5' },
  { id: 'mac', target: 'mac-arm64', icon: 'apple', label: 'publish.mac', channel: 'mac' },
  { id: 'win', target: 'win-x64', icon: 'windows', label: 'export.win', channel: 'windows' },
] as const;

const pubOf = (session: ProjectSession): PublishSettings => (session.project.settings as any).publish || {};

export function PublishDialog({ session, tab: initial, onClose }: { session: ProjectSession; tab?: Tab; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const [tab, setTab] = useState<Tab>(initial || 'itch');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const pub = pubOf(session);
  const outDir = localStorage.getItem(`vne.export.dir.${session.project.id}`) || joinPath(session.path, 'exports');
  const upd = (fn: (p: PublishSettings) => void) => session.update(t('publish.edit'), (d) => { const p = ((d.settings as any).publish ||= {}); fn(p); });
  const [picked, setPicked] = useState<Set<string>>(() => new Set(['web', 'win', 'mac']));
  const add = (line: string) => setLog((l) => [...l, line]);

  const exportFor = async (platforms: string[]) => {
    const targets = PLATFORMS.filter((p) => platforms.includes(p.id)).map((p) => p.target as string);
    add(t('export.starting'));
    const r = await runExport(session, targets, outDir, add);
    return r.outputs;
  };

  const pushItch = async () => {
    const target = (pub.itch?.target || '').trim();
    if (!/^[\w-]+\/[\w-]+$/.test(target)) { store.toast(t('publish.itchTargetBad'), 'error'); return; }
    setBusy(true); setLog([]); setDone(null);
    try {
      const want = [...picked];
      const outputs = await exportFor(want);
      const pushes = outputs.map((o) => {
        const pf = PLATFORMS.find((p) => p.target === o.target)!;
        const ch = (pub.itch?.channels as any)?.[pf.id] || pf.channel;
        // mac: the folder holding the .app; Windows: the folder holding the .exe; web: the folder.
        const dir = o.target === 'web' ? o.path : o.path.replace(/[\\/][^\\/]+$/, '');
        return { dir, target: `${target}:${ch}` };
      });
      add(t('publish.pushing'));
      const r = await call('publish.butlerPush', { tool: getPrefs().butlerPath || 'butler', pushes, version: session.project.settings.version || undefined });
      for (const l of String(r.log).split('\n').slice(-30)) add(l);
      setDone(`https://${target.split('/')[0]}.itch.io/${target.split('/')[1]}`);
      store.toast(t('publish.itchDone'), 'success');
    } catch (e: any) { add(String(e?.message || e)); store.toast(t('publish.failed'), 'error'); }
    setBusy(false);
  };

  const steamBuild = async () => {
    setBusy(true); setLog([]); setDone(null);
    try {
      const want = [...picked].filter((x) => x !== 'web');
      if (!want.length) throw new Error(t('publish.steamNeedsDesktop'));
      const outputs = await exportFor(want);
      const { serializeProject } = await import('@vne/core');
      const r = await call('publish.steamPackage', { outDir, json: serializeProject(session.project), outputs });
      add(t('publish.steamDone', { path: r.path }));
      setDone(r.path);
      store.toast(t('publish.steamReady'), 'success', isElectron() ? { label: t('common.reveal'), run: () => call('shell.reveal', { path: r.path }) } : undefined);
    } catch (e: any) { add(String(e?.message || e)); store.toast(t('publish.failed'), 'error'); }
    setBusy(false);
  };

  const saveCsv = () => {
    const blob = new Blob([achievementsCsv(session.project)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'achievements.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const ach = achievementsOf(session.project);
  const platforms = tab === 'steam' ? PLATFORMS.filter((p) => p.id !== 'web') : PLATFORMS;
  return (
    <Modal title={t('publish.title')} icon={<Icon name="rocket" size={16} />} width={640} onClose={busy ? () => {} : onClose}
      footer={<>
        {done && (tab === 'itch'
          ? <a className="link small" href={done} target="_blank" rel="noreferrer">{done}</a>
          : isElectron() ? <Button small icon="folderOpen" onClick={() => call('shell.reveal', { path: done })}>{t('common.reveal')}</Button> : <code className="small">{done}</code>)}
        <span className="grow" />
        <Button onClick={onClose} disabled={busy}>{t('common.close')}</Button>
        {tab === 'itch'
          ? <Button kind="primary" icon="upload" onClick={pushItch} disabled={busy || !picked.size}>{busy ? t('publish.working') : t('publish.itchRun')}</Button>
          : <Button kind="primary" icon="package" onClick={steamBuild} disabled={busy}>{busy ? t('publish.working') : t('publish.steamRun')}</Button>}
      </>}>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'itch', label: ITCH, icon: 'upload' }, { id: 'steam', label: 'Steam', icon: 'game' }]} />
      <div className="game-form publish-body">
        <div className="publish-targets">
          {platforms.map((p) => (
            <label key={p.id} className={cx('target', picked.has(p.id) && 'on')}>
              <input type="checkbox" checked={picked.has(p.id)} onChange={() => { const n = new Set(picked); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setPicked(n); }} />
              <Icon name={p.icon} size={15} /><span>{t(p.label)}</span>
              {tab === 'itch' && picked.has(p.id) && <TextInput value={(pub.itch?.channels as any)?.[p.id] || ''} placeholder={p.channel} onChange={(v) => upd((x) => { x.itch = { target: x.itch?.target || '', channels: { ...(x.itch?.channels || {}), [p.id]: v.trim() || undefined } }; })} ariaLabel={t('publish.channel')} />}
              {tab === 'steam' && <TextInput value={(pub.steam?.depots as any)?.[p.id] || ''} placeholder={t('publish.depotId')} onChange={(v) => upd((x) => { x.steam = { appId: x.steam?.appId || '', depots: { ...(x.steam?.depots || {}), [p.id]: v.replace(/\D/g, '') || undefined } }; })} ariaLabel={t('publish.depotId')} />}
            </label>
          ))}
        </div>
        {tab === 'itch' ? <>
          <Field label={t('publish.itchTarget')} hint={t('publish.itchTargetHint')}>
            <TextInput value={pub.itch?.target || ''} placeholder="username/game" onChange={(v) => upd((x) => { x.itch = { channels: x.itch?.channels || {}, target: v.trim() }; })} />
          </Field>
          <p className="muted small">{t('publish.itchNote', { version: session.project.settings.version || '—' })}</p>
        </> : <>
          <Field label={t('publish.appId')}><TextInput value={pub.steam?.appId || ''} placeholder="480" onChange={(v) => upd((x) => { x.steam = { depots: x.steam?.depots || {}, appId: v.replace(/\D/g, '') }; })} /></Field>
          <Field label={t('publish.buildDesc')}><TextInput value={pub.steam?.description || ''} placeholder={`${session.project.settings.title} ${session.project.settings.version}`} onChange={(v) => upd((x) => { x.steam = { appId: x.steam?.appId || '', depots: x.steam?.depots || {}, description: v || undefined }; })} /></Field>
          <div className="row-label">{t('ach.title')} <span className="muted">{ach.length}</span></div>
          {ach.length ? (
            <div className="publish-ach">
              {ach.slice(0, 6).map((a) => <div key={a.id} className="small"><code>{steamApiName(a)}</code> {a.name}</div>)}
              {ach.length > 6 && <div className="muted small">… {ach.length - 6}</div>}
              <Button small kind="ghost" icon="download" onClick={saveCsv}>{t('publish.saveCsv')}</Button>
            </div>
          ) : <div className="muted small">{t('publish.noAch')}</div>}
          <p className="muted small">{t('publish.steamNote')}</p>
        </>}
        <div className="muted small">{t('publish.outDir', { dir: outDir })}</div>
        {log.length > 0 && <div className="export-log" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>{log.map((l, i) => <div key={i}>{l}</div>)}</div>}
      </div>
    </Modal>
  );
}
