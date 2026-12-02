/** Export dialog: how big the game is, what is unused, and compression settings (1.6). */
import { useState } from 'react';
import type { ProjectSession } from '../state/session';
import { useT, store } from '../state/store';
import { Button, Field, NumberInput, Select, Toggle, Section, IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { compressOf, sizeReport, prepareCompressed, compressible, KEEP_TAG, type SizeReport, type CompressSettings } from './compress';
import { formatBytes, opusSupported } from '../systems/audioCodec';

export function SizeSection({ session }: { session: ProjectSession }) {
  const t = useT();
  const cs = compressOf(session.project);
  const [report, setReport] = useState<SizeReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<{ before: number; after: number; count: number } | null>(null);
  const set = (patch: Partial<CompressSettings>) => {
    session.update(t('export.compressEdit'), (d) => { const pub = ((d.settings as any).publish ||= {}); pub.compress = { ...compressOf(d), ...patch }; });
    setEstimate(null);
  };
  const analyze = async () => {
    setBusy(t('export.analyzing'));
    try { setReport(await sizeReport(session)); } catch (e: any) { store.toast(String(e?.message || e), 'error'); }
    setBusy(null);
  };
  const estimateNow = async () => {
    const r0 = report || (await sizeReport(session));
    setReport(r0);
    const sizes = Object.fromEntries(r0.rows.map((r) => [r.asset.id, r.size]));
    const r = await prepareCompressed(session, cs, (done, total) => setBusy(t('export.compressProgress', { done, total })), sizes);
    setEstimate(r);
    setBusy(null);
  };
  const removeUnused = async () => {
    if (!report) return;
    const ids = report.rows.filter((r) => !r.used).map((r) => r.asset.id);
    if (!ids.length) return;
    if (!(await store.confirm(t('export.removeUnusedTitle'), t('export.removeUnusedText', { n: ids.length, size: formatBytes(report.unused) }), t('export.removeUnused'), true))) return;
    session.update(t('export.removeUnused'), (d) => { d.assets = d.assets.filter((a) => !ids.includes(a.id)); });
    setReport(null);
  };
  const keep = (id: string, on: boolean) => session.update(t('export.keepOriginal'), (d) => {
    const a = d.assets.find((x) => x.id === id);
    if (a) a.tags = on ? [...new Set([...(a.tags || []), KEEP_TAG])] : (a.tags || []).filter((x) => x !== KEEP_TAG);
  });

  return (
    <Section id="export.size" title={t('export.size')} tip={t('export.sizeTip')} defaultOpen={false}>
      <div className="toggle-stack">
        <Toggle value={cs.images} onChange={(v) => set({ images: v })} label={t('export.webp')} title={t('export.webpHint')} />
        {cs.images && (
          <div className="field-pair">
            <Field label={t('export.quality')}><NumberInput value={Math.round(cs.quality * 100)} min={30} max={100} unit="%" onChange={(v) => set({ quality: Math.max(0.3, Math.min(1, v / 100)) })} /></Field>
            <Field label={t('export.maxSize')} hint={t('export.maxSizeHint')}>
              <Select value={String(cs.maxSize)} onChange={(v) => set({ maxSize: Number(v) })} options={[{ value: '0', label: t('export.keepSize') }, ...[1280, 1920, 2560, 4096].map((n) => ({ value: String(n), label: `${n} px` }))]} />
            </Field>
          </div>
        )}
        <Toggle value={cs.audio} onChange={(v) => set({ audio: v })} label={t('export.opus')} title={t('export.opusHint')} />
        {cs.audio && (
          <Field label={t('export.bitrate')} hint={opusSupported() ? t('export.bitrateHint') : t('export.noOpus')}>
            <Select value={String(cs.bitrate)} onChange={(v) => set({ bitrate: Number(v) })} options={[48000, 64000, 96000, 128000, 160000].map((n) => ({ value: String(n), label: `${n / 1000} kbps` }))} />
          </Field>
        )}
      </div>
      <div className="row-inline">
        <Button small icon="gauge" onClick={analyze} disabled={!!busy}>{t('export.analyze')}</Button>
        {(cs.images || cs.audio) && <Button small icon="shrink" onClick={estimateNow} disabled={!!busy}>{t('export.estimate')}</Button>}
        {busy && <span className="muted small">{busy}</span>}
      </div>
      {estimate && <div className="size-estimate ok small"><Icon name="check" size={12} /> {t('export.estimateResult', { n: estimate.count, before: formatBytes(estimate.before), after: formatBytes(estimate.after) })}</div>}
      {report && (
        <div className="size-report">
          <div className="size-total">
            <b>{formatBytes(report.shipped)}</b> <span className="muted small">{t('export.shipped')}</span>
            {Object.entries(report.byKind).map(([k, v]) => <span key={k} className="size-chip">{t(`assets.kind.${k}`)} {formatBytes(v)}</span>)}
          </div>
          <div className="row-label">{t('export.largest')}</div>
          {report.rows.filter((r) => r.used).slice(0, 8).map((r) => {
            const c = compressible(r.asset, { ...cs, images: true, audio: true });
            const kept = (r.asset.tags || []).includes(KEEP_TAG);
            return (
              <div key={r.asset.id} className="size-row">
                <Icon name={r.asset.kind === 'audio' ? 'music' : r.asset.kind === 'video' ? 'film' : r.asset.kind === 'image' ? 'image' : 'file'} size={12} />
                <span className="grow ellipsis" title={r.asset.path}>{r.asset.name}</span>
                <span className="muted small">{formatBytes(r.size)}</span>
                {(c || kept) && <IconButton icon={kept ? 'lock' : 'unlock'} size={12} active={kept} title={t(kept ? 'export.keptOriginal' : 'export.keepOriginalHint')} onClick={() => keep(r.asset.id, !kept)} />}
              </div>
            );
          })}
          {report.unused > 0 && (
            <div className="size-unused">
              <span className="muted small">{t('export.unused', { n: report.rows.filter((r) => !r.used).length, size: formatBytes(report.unused) })}</span>
              <Button small kind="ghost" icon="trash" onClick={removeUnused}>{t('export.removeUnused')}</Button>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
