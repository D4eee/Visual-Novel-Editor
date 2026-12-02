/**
 * Voice manager (1.5): every dialogue line with the file name it is recorded as, its recording and
 * a note for the actor. Assign file names, import a folder of recordings (matched by file name),
 * and export scripts for voice actors.
 */
import { useMemo, useRef, useState } from 'react';
import type { SceneData } from '@vne/core';
import { voiceLines, assignVoiceKeys, matchVoiceAssets, actorScript, sceneLines } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store, useSession, useT } from '../state/store';
import { Modal } from '../ui/Modal';
import { Button, IconButton, Select, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenuBelow } from '../ui/Menu';
import { importFiles } from '../sidebar/AssetLibrary';

const PAGE = 300;

export function VoiceManager({ session, onClose }: { session: ProjectSession; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const [speaker, setSpeaker] = useState<string>('*');
  const [status, setStatus] = useState<'all' | 'missing' | 'done'>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const all = useMemo(() => voiceLines(p), [p.nodes, p.characters, p.chapters]);
  const list = all.filter((l) => (speaker === '*' || (speaker === '' ? !l.speakerId : l.speakerId === speaker))
    && (status === 'all' || (status === 'missing' ? !l.voiceAssetId : !!l.voiceAssetId))
    && (!q || `${l.key} ${l.speaker} ${l.text} ${l.nodeName}`.toLowerCase().includes(q.toLowerCase())));
  const voiced = all.filter((l) => l.voiceAssetId).length;
  const unnamed = all.filter((l) => !l.keyStored).length;

  const upd = (nodeId: string, lineId: string, label: string, fn: (l: any) => void, mergeKey?: string) =>
    session.update(label, (d) => { const l = sceneLines(d.nodes[nodeId].data as SceneData).find((x) => x.id === lineId); if (l) fn(l); }, mergeKey ? { mergeKey } : undefined);

  const assign = () => {
    let n = 0;
    session.update(t('voice.assignNames'), (d) => { n = assignVoiceKeys(d); });
    store.toast(t('voice.assigned', { n }), 'success');
  };
  const match = (assets = session.project.assets) => {
    const found = matchVoiceAssets(session.project, assets);
    if (!found.length) { store.toast(t('voice.matchedNone')); return 0; }
    session.update(t('voice.match'), (d) => {
      for (const m of found) { const l = sceneLines(d.nodes[m.nodeId].data as SceneData).find((x) => x.id === m.lineId); if (l) l.voiceAssetId = m.assetId; }
    });
    store.toast(t('voice.matched', { n: found.length }), 'success');
    return found.length;
  };
  const importRecordings = async (files: File[]) => {
    if (unnamed) session.update(t('voice.assignNames'), (d) => { assignVoiceKeys(d); });
    const assets = await importFiles(session, files);
    if (assets.length) match(assets.filter((a) => a.kind === 'audio'));
  };
  const play = (assetId: string, key: string) => {
    audioRef.current?.pause();
    if (playing === key) { setPlaying(null); return; }
    const a = p.assets.find((x) => x.id === assetId);
    const url = a ? session.assetUrl(a) : null;
    if (!url) return;
    const el = new Audio(url);
    audioRef.current = el;
    el.onended = () => setPlaying(null);
    el.play().catch(() => {});
    setPlaying(key);
  };
  const exportScript = (format: 'csv' | 'txt') => {
    const speakerId = speaker === '*' ? undefined : speaker;
    const text = actorScript(p, { speakerId, format, missingOnly: status === 'missing', labels: { file: t('voice.col.file'), character: t('voice.col.speaker'), line: t('voice.col.line'), note: t('voice.col.note'), scene: t('voice.col.scene') } });
    const who = speaker === '*' ? t('voice.everyone') : speaker === '' ? t('dialogue.narrator') : p.characters.find((c) => c.id === speaker)?.name || '';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' }));
    a.download = `${p.settings.title || p.name} - ${who}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const speakers = [{ value: '*', label: t('voice.everyone') }, ...p.characters.map((c) => ({ value: c.id, label: c.name })), { value: '', label: t('dialogue.narrator') }];

  return (
    <Modal title={t('voice.title')} icon={<Icon name="mic" size={16} />} width={980} onClose={onClose} className="voice-dialog"
      footer={<><span className="muted small grow">{t('voice.footer')}</span><Button kind="primary" onClick={onClose}>{t('common.close')}</Button></>}>
      <div className="vm-bar">
        <Select value={speaker} options={speakers} onChange={(v) => { setSpeaker(String(v)); setLimit(PAGE); }} title={t('voice.col.speaker')} />
        <Select value={status} options={[{ value: 'all', label: t('voice.all') }, { value: 'missing', label: t('voice.missing') }, { value: 'done', label: t('voice.recorded') }]} onChange={(v) => setStatus(v as any)} title={t('voice.status')} />
        <input className="input vm-search" placeholder={t('voice.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted small">{t('voice.progress', { done: voiced, total: all.length })}</span>
        <div className="grow" />
        <Button small icon="tag" onClick={assign} disabled={!unnamed} title={t('voice.assignNamesHint')}>{t('voice.assignNames')}{unnamed ? ` (${unnamed})` : ''}</Button>
        <Button small icon="upload" onClick={() => fileRef.current?.click()} title={t('voice.importHint')}>{t('voice.import')}</Button>
        <Button small icon="link" onClick={() => match()} title={t('voice.matchHint')}>{t('voice.match')}</Button>
        <Button small icon="download" onClick={(e) => openMenuBelow(e.currentTarget as HTMLElement, [
          { header: true, label: t('voice.exportFor', { who: speakers.find((s) => s.value === speaker)?.label || '' }) },
          { label: t('voice.exportCsv'), icon: 'fileText', onClick: () => exportScript('csv') },
          { label: t('voice.exportTxt'), icon: 'fileText', onClick: () => exportScript('txt') },
        ])}>{t('voice.export')}</Button>
        <input ref={fileRef} type="file" multiple hidden accept="audio/*,.mp3,.ogg,.wav,.m4a,.flac,.opus" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) importRecordings(f); }} />
      </div>
      <div className="vm-table" role="table">
        <div className="vm-row vm-head" role="row">
          <span>{t('voice.col.file')}</span><span>{t('voice.col.speaker')}</span><span>{t('voice.col.line')}</span><span>{t('voice.col.voice')}</span><span>{t('voice.col.note')}</span>
        </div>
        {list.length === 0 && <div className="vm-empty muted">{all.length ? t('voice.noneMatch') : t('voice.noLines')}</div>}
        {list.slice(0, limit).map((l) => {
          const ch = p.characters.find((c) => c.id === l.speakerId);
          const rowKey = `${l.nodeId}:${l.lineId}`;
          return (
            <div key={rowKey} className={cx('vm-row', !l.voiceAssetId && 'missing')} role="row">
              <input className={cx('input vm-key', !l.keyStored && 'suggested')} value={l.key} title={l.keyStored ? undefined : t('voice.suggested')}
                onChange={(e) => upd(l.nodeId, l.lineId, t('voice.rename'), (x) => { x.voiceKey = e.target.value.trim() || undefined; }, `vk-${l.lineId}`)} />
              <span className="vm-speaker"><span className="char-dot" style={{ background: ch?.color || 'var(--muted)' }} />{l.speaker || t('dialogue.narrator')}</span>
              <button type="button" className="vm-text" title={`${l.chapterName} · ${l.nodeName} · ${l.index}`} onClick={() => { onClose(); session.openNode(l.nodeId); session.setSceneUI(l.nodeId, { selectedLine: l.lineId }); }}>{l.text || '—'}</button>
              <span className="vm-voice">
                {l.voiceAssetId && <IconButton icon={playing === rowKey ? 'stop' : 'play'} size={13} title={t('voice.listen')} onClick={() => play(l.voiceAssetId!, rowKey)} />}
                <VoicePick session={session} value={l.voiceAssetId} onChange={(v) => upd(l.nodeId, l.lineId, t('dialogue.voice'), (x) => { x.voiceAssetId = v; })} />
              </span>
              <input className="input vm-note" value={l.note} placeholder={t('voice.notePlaceholder')} onChange={(e) => upd(l.nodeId, l.lineId, t('voice.note'), (x) => { x.voiceNote = e.target.value || undefined; }, `vn-${l.lineId}`)} />
            </div>
          );
        })}
        {list.length > limit && <div className="vm-more"><Button small onClick={() => setLimit(limit + PAGE)}>{t('voice.showMore', { n: list.length - limit })}</Button></div>}
      </div>
      <div className="vm-tip muted small"><Icon name="smile" size={12} /> {t('voice.lipSyncTip')}</div>
    </Modal>
  );
}

/**
 * The recording of a line, kept small (1.6): a "+" when there is none, the file name when there
 * is. Clicking opens the list of audio files (searchable); audio can also be dropped on it.
 */
function VoicePick({ session, value, onChange }: { session: ProjectSession; value: string | null | undefined; onChange: (id: string | null) => void }) {
  const t = useT();
  const p = session.project;
  const ref = useRef<HTMLButtonElement>(null);
  const asset = value ? p.assets.find((a) => a.id === value) : null;
  const list = p.assets.filter((a) => a.kind === 'audio');
  const open = () => openMenuBelow(ref.current!, [
    ...(value ? [{ label: t('common.none'), icon: 'close', onClick: () => onChange(null) }, { separator: true }] : []),
    ...list.map((a) => ({ label: a.name, icon: 'music', checked: a.id === value, onClick: () => onChange(a.id) })),
    ...(list.length ? [] : [{ label: t('assets.noneOfKind'), disabled: true }]),
  ] as any, { search: list.length > 8 });
  return (
    <button ref={ref} type="button" className={cx('vm-pick', !asset && 'empty', value && !asset && 'missing')} onClick={open} title={asset ? asset.path : t('voice.pick')} aria-label={asset ? asset.name : t('voice.pick')}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-vne-asset')) { e.preventDefault(); e.dataTransfer.dropEffect = 'link'; } }}
      onDrop={(e) => { const id = e.dataTransfer.getData('application/x-vne-asset'); if (p.assets.find((x) => x.id === id && x.kind === 'audio')) { e.preventDefault(); onChange(id); } }}>
      {asset ? <span className="vm-pick-name">{asset.name}</span> : value ? <><Icon name="warning" size={12} /><span className="vm-pick-name">{t('assets.missingRef')}</span></> : <Icon name="plus" size={13} />}
    </button>
  );
}
