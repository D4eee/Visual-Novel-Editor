/**
 * Codex entries and achievements (1.6): sidebar sections in the Data panel and their editors.
 */
import { useEffect, useState } from 'react';
import type { CodexEntry, Achievement, Project } from '@vne/core';
import { newId, codexOf, achievementsOf, steamApiName, categories, findReferences } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { Modal } from '../ui/Modal';
import { Icon } from '../ui/Icon';
import { Button, Field, IconButton, Select, TextInput, Toggle, Section } from '../ui/controls';
import { AssetPicker } from '../inspect/AssetPicker';

/** Blocks and endings that refer to a codex entry or achievement (its own list entry excluded). */
export function systemUsage(p: Project, kind: 'codex' | 'achievement', id: string): number {
  const own = kind === 'codex' ? 'codex' : 'achievements';
  return (findReferences(p, new Set([id])).get(id) || []).filter((r) => !r.path.startsWith(own)).length;
}

export function CodexSection({ session }: { session: ProjectSession }) {
  const t = useT();
  const p = session.project;
  const codex = codexOf(p);
  const [open, setOpen] = useState<string | null>(null);
  const add = () => {
    const id = newId('cdx');
    session.update(t('codex.add'), (d) => {
      const c = codexOf(d);
      d.codex = { ...c, entries: [...c.entries, { id, name: t('codex.newName', { n: c.entries.length + 1 }), aliases: [], category: '', text: '', unlock: 'mention' }] };
    });
    setOpen(id);
  };
  return (
    <Section id="data.codex" title={<>{t('codex.title')} <span className="muted">{codex.entries.length}</span></>} tip={t('codex.hint')} defaultOpen={codex.entries.length > 0}
      actions={<IconButton icon="plus" size={14} title={t('codex.add')} onClick={add} />}>
      {!codex.entries.length && <div className="muted small pad">{t('codex.empty')}</div>}
      {codex.entries.map((e) => (
        <button key={e.id} type="button" className="link-row" onClick={() => setOpen(e.id)} title={e.text.slice(0, 160)}>
          <Icon name="codex" size={13} /><span>{e.name}</span><span className="muted small">{e.category}</span>
        </button>
      ))}
      {open && <CodexModal session={session} entryId={open} onClose={() => setOpen(null)} />}
    </Section>
  );
}

export function CodexModal({ session, entryId, onClose }: { session: ProjectSession; entryId: string; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const codex = codexOf(p);
  const e = codex.entries.find((x) => x.id === entryId);
  useEffect(() => { if (!e) onClose(); }, [e]);
  if (!e) return null;
  const url = (id: string) => { const a = p.assets.find((x) => x.id === id); return a ? session.assetUrl(a) : null; };
  const upd = (fn: (x: CodexEntry) => void, merge?: string) => session.update(t('codex.edit'), (d) => {
    const c = codexOf(d);
    d.codex = { ...c, entries: c.entries.map((x) => { if (x.id !== entryId) return x; const y = { ...x, aliases: [...x.aliases] }; fn(y); return y; }) };
  }, merge ? { mergeKey: merge } : undefined);
  const cats = categories(p);
  const used = systemUsage(p, 'codex', e.id);
  return (
    <Modal title={<>{t('codex.entry')}: {e.name}</>} icon={<Icon name="codex" size={16} />} width={560} onClose={onClose}
      footer={<>
        <span className="muted small">{t('items.usedIn', { n: used })}</span>
        <span className="grow" />
        <Button kind="danger" icon="trash" onClick={async () => {
          if (used && !(await store.confirm(t('codex.deleteTitle'), t('codex.deleteUsed', { name: e.name, n: used }), t('common.delete'), true))) return;
          session.update(t('codex.delete'), (d) => { const c = codexOf(d); d.codex = { ...c, entries: c.entries.filter((x) => x.id !== entryId) }; });
          onClose();
        }}>{t('common.delete')}</Button>
        <Button kind="primary" onClick={onClose}>{t('common.done')}</Button>
      </>}>
      <div className="game-form">
        <Field label={t('common.name')} hint={t('codex.nameHint')}><TextInput value={e.name} autoFocus onChange={(v) => upd((x) => { x.name = v.trim() || x.name; })} /></Field>
        <Field label={t('codex.aliases')} hint={t('codex.aliasesHint')}><TextInput value={e.aliases.join(', ')} onChange={(v) => upd((x) => { x.aliases = v.split(/[,，、]/).map((s) => s.trim()).filter(Boolean); })} /></Field>
        <Field label={t('codex.category')}>
          <TextInput value={e.category} onChange={(v) => upd((x) => { x.category = v.trim(); })} placeholder={cats.join(' / ') || t('codex.categoryPh')} />
        </Field>
        <Field label={t('codex.image')}><AssetPicker project={p} kind="image" value={e.assetId || null} onChange={(id) => upd((x) => { x.assetId = id; })} assetUrl={url} t={t} /></Field>
        <Field label={t('codex.text')} wide><TextInput value={e.text} multiline rows={7} onChange={(v) => upd((x) => { x.text = v; }, `cdx-${entryId}`)} /></Field>
        <Field label={t('codex.unlock')}>
          <Select value={e.unlock} onChange={(v) => upd((x) => { x.unlock = v as CodexEntry['unlock']; })} options={[
            { value: 'mention', label: t('codex.unlock.mention') }, { value: 'manual', label: t('codex.unlock.manual') }, { value: 'always', label: t('codex.unlock.always') },
          ]} />
        </Field>
        <Toggle value={codex.underline} onChange={(v) => session.update(t('codex.edit'), (d) => { d.codex = { ...codexOf(d), underline: v }; })} label={t('codex.underline')} title={t('codex.underlineHint')} />
      </div>
    </Modal>
  );
}

export function AchievementsSection({ session }: { session: ProjectSession }) {
  const t = useT();
  const list = achievementsOf(session.project);
  const [open, setOpen] = useState<string | null>(null);
  const add = () => {
    const id = newId('ach');
    session.update(t('ach.add'), (d) => { d.achievements = [...achievementsOf(d), { id, name: t('ach.newName', { n: achievementsOf(d).length + 1 }), description: '', hidden: false }]; });
    setOpen(id);
  };
  const url = (id: string | null | undefined) => { const a = id ? session.project.assets.find((x) => x.id === id) : null; return a ? session.assetUrl(a) : null; };
  return (
    <Section id="data.ach" title={<>{t('ach.title')} <span className="muted">{list.length}</span></>} tip={t('ach.hint')} defaultOpen={list.length > 0}
      actions={<IconButton icon="plus" size={14} title={t('ach.add')} onClick={add} />}>
      {!list.length && <div className="muted small pad">{t('ach.empty')}</div>}
      {list.map((a) => (
        <button key={a.id} type="button" className="item-row" onClick={() => setOpen(a.id)} title={a.description}>
          {url(a.assetId) ? <img src={url(a.assetId)!} alt="" className="item-thumb" /> : <span className="item-thumb icon"><Icon name="trophy" size={13} /></span>}
          <span className="item-name">{a.name}</span>
          {a.hidden && <span className="muted small">{t('ach.hiddenShort')}</span>}
        </button>
      ))}
      {open && <AchievementModal session={session} achId={open} onClose={() => setOpen(null)} />}
    </Section>
  );
}

export function AchievementModal({ session, achId, onClose }: { session: ProjectSession; achId: string; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const a = achievementsOf(p).find((x) => x.id === achId);
  useEffect(() => { if (!a) onClose(); }, [a]);
  if (!a) return null;
  const url = (id: string) => { const x = p.assets.find((y) => y.id === id); return x ? session.assetUrl(x) : null; };
  const upd = (fn: (x: Achievement) => void, merge?: string) => session.update(t('ach.edit'), (d) => {
    d.achievements = achievementsOf(d).map((x) => { if (x.id !== achId) return x; const y = { ...x }; fn(y); return y; });
  }, merge ? { mergeKey: merge } : undefined);
  const used = systemUsage(p, 'achievement', a.id);
  return (
    <Modal title={<>{t('ach.one')}: {a.name}</>} icon={<Icon name="trophy" size={16} />} width={500} onClose={onClose}
      footer={<>
        <span className="muted small">{t('items.usedIn', { n: used })}</span>
        <span className="grow" />
        <Button kind="danger" icon="trash" onClick={async () => {
          if (used && !(await store.confirm(t('ach.deleteTitle'), t('ach.deleteUsed', { name: a.name, n: used }), t('common.delete'), true))) return;
          session.update(t('ach.delete'), (d) => { d.achievements = achievementsOf(d).filter((x) => x.id !== achId); });
          onClose();
        }}>{t('common.delete')}</Button>
        <Button kind="primary" onClick={onClose}>{t('common.done')}</Button>
      </>}>
      <div className="game-form">
        <Field label={t('common.name')}><TextInput value={a.name} autoFocus onChange={(v) => upd((x) => { x.name = v.trim() || x.name; })} /></Field>
        <Field label={t('common.description')}><TextInput value={a.description} multiline rows={2} onChange={(v) => upd((x) => { x.description = v; }, `ach-${achId}`)} /></Field>
        <Field label={t('ach.icon')}><AssetPicker project={p} kind="image" value={a.assetId || null} onChange={(id) => upd((x) => { x.assetId = id; })} assetUrl={url} t={t} /></Field>
        <Toggle value={a.hidden} onChange={(v) => upd((x) => { x.hidden = v; })} label={t('ach.hidden')} title={t('ach.hiddenHint')} />
        <Field label={t('ach.steamName')} hint={t('ach.steamHint')}><TextInput value={a.steamName || ''} placeholder={steamApiName({ ...a, steamName: undefined })} onChange={(v) => upd((x) => { x.steamName = v.trim() || undefined; })} /></Field>
        <div className="muted small">{t('ach.howTo')}</div>
      </div>
    </Modal>
  );
}
