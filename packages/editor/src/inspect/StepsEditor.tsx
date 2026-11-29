/**
 * Steps of a text box: each step is one click's worth of text, with its own speaker, color,
 * entry effect and speed, an image beside the text, a message it sends and a sound.
 */
import { useState } from 'react';
import type { Project } from '@vne/core';
import { newId } from '@vne/core';
import { NumberInput, TextInput, ColorInput, Select, IconButton, Button, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { AssetPicker } from './AssetPicker';

export interface StepValue {
  id: string; text: string; speaker?: string; color?: string; effect?: string; speed?: number;
  image?: { assetId: string | null; side?: 'left' | 'right' }; event?: string; sound?: string | null;
}

const EFFECTS = ['', 'none', 'typewriter', 'fade', 'slide', 'pop', 'wave', 'shake'];

export function StepsEditor({ project, value, onChange, t, assetUrl, current, onShow }: {
  project: Project; value: StepValue[] | undefined; onChange: (v: StepValue[]) => void; t: (k: string, p?: any) => string;
  assetUrl: (id: string) => string | null; current: number; onShow: (index: number) => void;
}) {
  const steps = Array.isArray(value) ? value : [];
  const [open, setOpen] = useState<string | null>(steps[Math.min(current, steps.length - 1)]?.id || null);
  const set = (i: number, patch: Partial<StepValue>) => onChange(steps.map((s, j) => (j === i ? clean({ ...s, ...patch }) : s)));
  const add = () => {
    const s: StepValue = { id: newId('stp'), text: t('steps.newText', { n: steps.length + 1 }) };
    onChange([...steps, s]);
    setOpen(s.id);
    onShow(steps.length);
  };
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= steps.length) return; const a = [...steps]; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  const messages = [...new Set([...steps.map((s) => s.event).filter(Boolean) as string[]])];
  return (
    <div className="steps-editor">
      {!steps.length && <p className="muted small">{t('steps.empty')}</p>}
      {steps.map((s, i) => {
        const isOpen = open === s.id;
        return (
          <div key={s.id} className={cx('step-card', isOpen && 'open', current === i && 'current')}>
            <div className="step-head" onClick={() => { setOpen(isOpen ? null : s.id); onShow(i); }}>
              <span className="step-num">{i + 1}</span>
              <span className="step-preview">{s.speaker ? <b>{s.speaker}: </b> : null}{(s.text || '').replace(/\[[^\]]*\]/g, '') || <span className="muted">{t('steps.noText')}</span>}</span>
              {s.image?.assetId && <Icon name="image" size={12} />}
              {s.event && <Icon name="bolt" size={12} />}
              {s.sound && <Icon name="music" size={12} />}
              <IconButton icon="arrowUp" size={12} title={t('steps.up')} disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }} />
              <IconButton icon="arrowDown" size={12} title={t('steps.down')} disabled={i === steps.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }} />
              <IconButton icon="trash" size={12} title={t('common.delete')} onClick={(e) => { e.stopPropagation(); onChange(steps.filter((_, j) => j !== i)); }} />
            </div>
            {isOpen && (
              <div className="step-body">
                <textarea className="input step-text" rows={3} value={s.text} placeholder={t('steps.textPlaceholder')} onChange={(e) => set(i, { text: e.target.value })} />
                <div className="step-grid">
                  <label>{t('prop.speaker')}</label>
                  <TextInput value={s.speaker ?? ''} placeholder={t('steps.sameSpeaker')} onChange={(v) => set(i, { speaker: v === '' ? undefined : v })} />
                  <label>{t('prop.color')}</label>
                  <div className="row-inline">
                    <ColorInput value={s.color || ''} onChange={(v) => set(i, { color: v || undefined })} />
                    {s.color && <IconButton icon="close" size={12} title={t('steps.defaultColor')} onClick={() => set(i, { color: undefined })} />}
                  </div>
                  <label>{t('prop.stepEffect')}</label>
                  <Select value={s.effect || ''} options={EFFECTS.map((e) => ({ value: e, label: e ? t(`textFx.${e}`) : t('steps.boxEffect') }))} onChange={(v) => set(i, { effect: v || undefined })} />
                  <label>{t('prop.typeSpeed')}</label>
                  <NumberInput value={s.speed ?? 0} min={0} step={5} unit="/s" onChange={(v) => set(i, { speed: v > 0 ? v : undefined })} />
                  <label>{t('steps.image')}</label>
                  <div className="step-image">
                    <Select value={s.image === undefined ? 'keep' : s.image.assetId ? 'set' : 'none'} options={[{ value: 'keep', label: t('steps.imageKeep') }, { value: 'none', label: t('steps.imageNone') }, { value: 'set', label: t('steps.imageSet') }]}
                      onChange={(v) => set(i, { image: v === 'keep' ? undefined : v === 'none' ? { assetId: null } : { assetId: s.image?.assetId || project.assets.find((a) => a.kind === 'image')?.id || null, side: s.image?.side || 'left' } })} />
                    {s.image?.assetId !== undefined && s.image !== undefined && s.image.assetId !== null && (
                      <>
                        <AssetPicker project={project} kind="image" value={s.image.assetId} assetUrl={assetUrl} t={t} onChange={(v) => set(i, { image: { ...s.image!, assetId: v } })} />
                        <Select value={s.image.side || 'left'} options={[{ value: 'left', label: t('side.left') }, { value: 'right', label: t('side.right') }]} onChange={(v) => set(i, { image: { ...s.image!, side: v as 'left' | 'right' } })} />
                      </>
                    )}
                  </div>
                  <label>{t('steps.event')}</label>
                  <div>
                    <input className="input" value={s.event ?? ''} placeholder={t('steps.eventPlaceholder')} onChange={(e) => set(i, { event: e.target.value.trim() || undefined })} list={`steps-msg-${s.id}`} />
                    <datalist id={`steps-msg-${s.id}`}>{messages.map((m) => <option key={m} value={m} />)}</datalist>
                  </div>
                  <label>{t('steps.sound')}</label>
                  <AssetPicker project={project} kind="audio" value={s.sound ?? null} assetUrl={assetUrl} t={t} onChange={(v) => set(i, { sound: v || undefined })} />
                </div>
                <p className="muted small">{t('steps.eventHint')}</p>
              </div>
            )}
          </div>
        );
      })}
      <Button small icon="plus" kind="ghost" onClick={add}>{t('steps.add')}</Button>
    </div>
  );
}

function clean(s: StepValue): StepValue {
  const out: any = { ...s };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
