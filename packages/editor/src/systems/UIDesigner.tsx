/**
 * System UI designer (1.6): the title, menu, save/load, settings, log, confirm, extras, codex,
 * inventory and achievements screens, laid out like pages. Presets give a whole matching set in
 * one click; users can save their own presets and share them as files.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProjectUI, UIScreen, UIScreenKind, UIElement, UIElementType, UITheme, UIPropDef, Project } from '@vne/core';
import { UI_SCREEN_KINDS, UI_PRESETS, UI_ELEMENT_PROPS, UI_SETTING_ITEMS, DEFAULT_THEME, elementTypesFor, defaultProps, presetScreen, buildPreset, uiOf, themeOf, customScreen, reidentify, newId, deepClone, codexOf, achievementsOf, mixerOf, projectLanguages, languageName } from '@vne/core';
import { renderScreen, runtimeStrings, ensureRuntimeStyles } from '@vne/runtime';
import type { UIRenderCtx, UIRenderState, SettingView } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { Icon } from '../ui/Icon';
import { Button, IconButton, NumberInput, Select, TextInput, ColorInput, Toggle, Field, Section, cx } from '../ui/controls';
import { openMenu, MenuItem } from '../ui/Menu';
import { AssetPicker } from '../inspect/AssetPicker';
import { call } from '../host';
import { useLibrary, reloadLibrary, bringAssets, rewrite, assetIdsIn, deleteLibraryEntry, type LibraryEntry } from '../library/library';

export const UI_TAB = 'ui';

const KIND_ICON: Record<UIScreenKind, string> = {
  title: 'home', menu: 'list', save: 'save', load: 'folderOpen', settings: 'settings', log: 'message', confirm: 'circleCheck',
  extras: 'gallery', codex: 'codex', inventory: 'backpack', achievements: 'trophy',
};

const TYPE_ICON: Record<UIElementType, string> = {
  panel: 'square', text: 'type', image: 'image', button: 'button', saveSlots: 'save', settings: 'sliders', backlog: 'message',
  inventory: 'backpack', extras: 'gallery', codex: 'codex', achievements: 'trophy',
};

export function openUIDesigner(session: ProjectSession, kind?: UIScreenKind): void {
  if (kind) session.setUI((ui) => ({ uiDesign: { ...(ui.uiDesign || { sel: [] }), kind, sel: [] } }));
  session.openCustom(UI_TAB);
}

type Design = { kind: UIScreenKind; sel: string[] };
const designOf = (s: ProjectSession): Design => {
  const d = s.ui.uiDesign;
  return { kind: (UI_SCREEN_KINDS.includes(d?.kind as UIScreenKind) ? d!.kind : 'title') as UIScreenKind, sel: d?.sel || [] };
};
const setDesign = (s: ProjectSession, patch: Partial<Design>) => s.setUI((ui) => ({ uiDesign: { ...designOf(s), ...(ui.uiDesign || {}), ...patch } as any }));

/** Runtime labels in the editor's language (preset labels are written in it). */
export function rtLabel(key: string): string {
  const loc = store.i18n.locale.startsWith('zh') ? 'zh-CN' : 'en';
  return runtimeStrings[loc]?.[key] ?? runtimeStrings.en[key] ?? key;
}

/* ------------------------------------------------------------------ editing helpers */

function updUI(session: ProjectSession, label: string, fn: (ui: ProjectUI) => void, merge?: string): void {
  session.update(label, (d) => {
    const ui = uiOf(d) ? (d as any).ui as ProjectUI : ((d as any).ui = { preset: 'minimal', theme: deepClone(DEFAULT_THEME), screens: {} } as ProjectUI);
    fn(ui);
  }, merge ? { mergeKey: merge } : undefined);
}

function updScreen(session: ProjectSession, kind: UIScreenKind, label: string, fn: (s: UIScreen) => void, merge?: string): void {
  updUI(session, label, (ui) => { const s = ui.screens[kind]; if (s) fn(s); }, merge);
}

function updElements(session: ProjectSession, kind: UIScreenKind, ids: string[], label: string, fn: (e: UIElement) => void, merge?: string): void {
  updScreen(session, kind, label, (s) => { for (const e of s.elements) if (ids.includes(e.id)) fn(e); }, merge);
}

/** Start designing a screen: from the current preset (or minimal). */
function designScreen(session: ProjectSession, kind: UIScreenKind, presetId?: string): void {
  const t = session.i18n.t;
  const { width: W, height: H } = session.project.settings.resolution;
  const pid = presetId || uiOf(session.project)?.preset || 'minimal';
  updUI(session, t('ui.designScreen'), (ui) => {
    const s = presetScreen(pid, kind, W, H, rtLabel);
    if (kind === 'title') { s.background.assetId = session.project.settings.titleScreen.backgroundAssetId || null; s.musicAssetId = session.project.settings.titleScreen.musicAssetId || null; }
    ui.screens[kind] = s;
  });
  setDesign(session, { kind, sel: [] });
}

export function applyPreset(session: ProjectSession, presetId: string, scope: 'all' | UIScreenKind): void {
  const t = session.i18n.t;
  const name = t(`ui.preset.${presetId}`);
  if (scope === 'all') {
    const built = buildPreset(presetId, session.project, rtLabel);
    session.update(t('ui.applyPresetNamed', { name }), (d) => { (d as any).ui = built; });
  } else {
    const p = UI_PRESETS.find((x) => x.id === presetId)!;
    const { width: W, height: H } = session.project.settings.resolution;
    updUI(session, t('ui.applyPresetNamed', { name }), (ui) => {
      const s = presetScreen(presetId, scope, W, H, rtLabel);
      const old = ui.screens[scope];
      if (scope === 'title') { s.background.assetId = old?.background.assetId ?? session.project.settings.titleScreen.backgroundAssetId ?? null; s.musicAssetId = old?.musicAssetId ?? session.project.settings.titleScreen.musicAssetId ?? null; }
      ui.screens[scope] = s;
      if (!Object.keys(ui.screens).some((k) => k !== scope)) { ui.theme = deepClone(p.theme); ui.preset = presetId; }
    });
  }
  setDesign(session, { sel: [] });
}

/* ------------------------------------------------------------------ user presets (library kind 'ui') */

async function saveUIPreset(session: ProjectSession): Promise<void> {
  const t = session.i18n.t;
  const ui = uiOf(session.project);
  if (!ui) return;
  const name = await store.prompt(t('ui.saveMine'), t('common.name'), session.project.settings.title ? t('ui.mineDefault', { title: session.project.settings.title }) : t('ui.mineName'));
  if (!name?.trim()) return;
  let thumbnail: string | undefined;
  try { thumbnail = await screenThumb(session, ui.screens.title || ui.screens.menu || Object.values(ui.screens)[0]!, themeOf(session.project)); } catch { /* none */ }
  const data = { v: 1, ui: deepClone(ui), resolution: session.project.settings.resolution };
  try {
    await call('library.save', { kind: 'ui', entry: { id: newId('uip'), name: name.trim(), thumbnail, data }, path: session.path, assets: assetIdsIn(data, session.project) });
    await reloadLibrary('ui');
    store.toast(t('ui.mineSaved', { name: name.trim() }), 'success');
  } catch (e: any) { store.toast(`${t('lib.saveFailed')}: ${e?.message || e}`, 'error'); }
}

async function applyUIPresetEntry(session: ProjectSession, entry: LibraryEntry, scope: 'all' | UIScreenKind): Promise<void> {
  const t = session.i18n.t;
  const got = await bringAssets(session, 'ui', entry.id);
  if (!got) return;
  const data = rewrite(got.entry.data as { ui: ProjectUI; resolution?: { width: number; height: number } }, got.map);
  let ui = reidentify(data.ui);
  // A preset made at another resolution is scaled to this one.
  const from = data.resolution, to = session.project.settings.resolution;
  if (from && (from.width !== to.width || from.height !== to.height)) {
    const kx = to.width / from.width, ky = to.height / from.height;
    for (const s of Object.values(ui.screens)) for (const e of s?.elements || []) { e.x = Math.round(e.x * kx); e.w = Math.round(e.w * kx); e.y = Math.round(e.y * ky); e.h = Math.round(e.h * ky); }
  }
  if (scope === 'all') session.update(t('ui.applyPresetNamed', { name: entry.name }), (d) => { (d as any).ui = ui; });
  else {
    const s = ui.screens[scope];
    if (!s) { store.toast(t('ui.mineNoScreen', { name: entry.name }), 'info'); return; }
    updUI(session, t('ui.applyPresetNamed', { name: entry.name }), (u) => { u.screens[scope] = s; });
  }
  setDesign(session, { sel: [] });
}

async function exportUIPreset(session: ProjectSession, entry: LibraryEntry): Promise<void> {
  const t = session.i18n.t;
  const dir = await store.pickFolder(t('ui.exportTitle'));
  if (!dir) return;
  try {
    const r: { path: string } = await call('library.export', { kind: 'ui', id: entry.id, dir });
    store.toast(t('ui.exported', { path: r.path }), 'success', store.info?.nativeDialogs ? { label: t('common.reveal'), run: () => call('shell.reveal', { path: r.path }) } : undefined);
  } catch (e: any) { store.toast(`${t('ui.exportFailed')}: ${e?.message || e}`, 'error'); }
}

async function importUIPresets(session: ProjectSession): Promise<void> {
  const t = session.i18n.t;
  const paths = await store.pickFiles(t('ui.importTitle'), [{ name: t('ui.fileType'), extensions: ['vneui', 'json'] }]);
  if (!paths?.length) return;
  const r: { imported: LibraryEntry[]; errors: { path: string; message: string }[] } = await call('library.importFiles', { kind: 'ui', paths });
  await reloadLibrary('ui');
  if (r.imported.length) store.toast(t('ui.imported', { n: r.imported.length }), 'success');
  for (const e of r.errors) store.toast(`${e.path.split(/[\\/]/).pop()}: ${e.message}`, 'error');
}

/* ------------------------------------------------------------------ drawing with sample data */

function sampleCtx(session: ProjectSession, kind: UIScreenKind, theme: UITheme): UIRenderCtx {
  const p = session.project;
  const url = (id: string | null | undefined) => { const a = id ? p.assets.find((x) => x.id === id) : null; return a ? session.assetUrl(a) : null; };
  const story = projectLanguages(p);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines: { name?: string; text: string }[] = [];
  for (const n of Object.values(p.nodes)) {
    for (const l of (((n.data as any)?.layers || []).find((x: any) => x.type === 'core.dialogue')?.props.lines || []) as any[]) {
      if (lines.length >= 8) break;
      const ch = p.characters.find((c) => c.id === l.characterId);
      if (typeof l.text === 'string' && l.text.trim()) lines.push({ name: ch?.name || l.speaker || undefined, text: l.text.replace(/\{[^}]*\}|<[^>]*>/g, '') });
    }
    if (lines.length >= 8) break;
  }
  if (!lines.length) lines.push({ name: 'Mia', text: rtLabel('rt.noLog') });
  return {
    t: (k, q) => { let s = rtLabel(k); if (q) for (const [a, b] of Object.entries(q)) s = s.replace(`{${a}}`, String(b)); return s; },
    theme,
    font: p.settings.textbox.fontFamily || 'system-ui, sans-serif',
    url,
    edit: true,
    tokens: { title: p.settings.title || session.i18n.t('ui.sampleTitle'), message: rtLabel('rt.returnTitle') },
    available: (a) => !(a === 'quit' && false),
    act: () => {},
    slots: (mode) => (mode === 'load' ? ['auto', 'quick', ...Array.from({ length: 30 }, (_, i) => String(i + 1))] : Array.from({ length: 30 }, (_, i) => String(i + 1))),
    slot: (slot) => {
      const filled = slot === 'auto' || slot === '1' || slot === '2';
      const label = slot === 'auto' ? rtLabel('rt.autosave') : slot === 'quick' ? rtLabel('rt.quicksave') : rtLabel('rt.slot').replace('{n}', slot);
      return { slot, label, meta: filled ? `${new Date().toLocaleDateString(session.i18n.locale)} · ${p.chapters[0]?.name || ''}` : '', thumb: filled ? url(p.settings.titleScreen.backgroundAssetId) : null, empty: !filled };
    },
    pickSlot: () => {},
    settings: (items) => {
      const out: SettingView[] = [];
      for (const k of items) {
        if (k === 'textSpeed') out.push({ key: k, label: rtLabel('rt.textSpeed'), kind: 'range', value: 40, min: 0, max: 120, step: 5, format: String });
        else if (k === 'autoDelay') out.push({ key: k, label: rtLabel('rt.autoDelay'), kind: 'range', value: 1.5, min: 0.3, max: 6, step: 0.1, format: (v) => `${v.toFixed(1)}s` });
        else if (['master', 'bgm', 'sfx', 'voice', 'ambient'].includes(k)) out.push({ key: k, label: rtLabel(`rt.${k}`), kind: 'range', value: 0.8, min: 0, max: 1, step: 0.05, format: pct });
        else if (k === 'skipUnread') out.push({ key: k, label: rtLabel('rt.skipUnread'), kind: 'check', value: false });
        else if (k === 'autoWaitVoice') out.push({ key: k, label: rtLabel('rt.autoWaitVoice'), kind: 'check', value: true });
        else if (k === 'language') out.push({ key: k, label: rtLabel('rt.language'), kind: 'select', value: story[0] || 'en', options: story.length ? story.map((c) => [c, languageName(c)]) : [['en', 'English'], ['zh-CN', '简体中文']] });
        else if (k === 'fullscreen') out.push({ key: k, label: rtLabel('rt.fullscreen'), kind: 'check', value: false });
        else { const b = mixerOf(p).buses.find((x) => x.id === k); if (b) out.push({ key: k, label: b.name, kind: 'range', value: 0.8, min: 0, max: 1, step: 0.05, format: pct }); }
      }
      return out;
    },
    setSetting: () => {},
    backlog: () => lines,
    items: () => (p.items.length ? p.items : [{ id: 'x', name: session.i18n.t('items.newName', { n: 1 }), description: '', assetId: null } as any]).slice(0, 24).map((it, i) => ({ id: it.id, name: it.name, description: it.description || '', icon: url(it.assetId), count: i === 0 ? 2 : 1 })),
    achievements: () => achievementsOf(p).map((a, i) => ({ a, unlocked: i % 2 === 0, icon: url(a.assetId) })),
    codex: () => codexOf(p).entries.map((e) => ({ e, unlocked: true, image: url(e.assetId) })),
    extras: (container) => {
      const bar = document.createElement('div');
      bar.className = 'vne-tabs';
      for (const k of ['rt.gallery', 'rt.musicRoom', 'rt.replay', 'rt.endings']) { const b = document.createElement('button'); b.className = 'vne-btn'; b.textContent = rtLabel(k); bar.append(b); }
      const body = document.createElement('div');
      body.className = 'ui-sample-extras';
      container.append(bar, body);
    },
  };
}

/** Draw a screen into a host element at stage size. */
function useScreenDom(host: { current: HTMLDivElement | null }, session: ProjectSession, screen: UIScreen | null, kind: UIScreenKind, theme: UITheme, deps: unknown[]): void {
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    ensureRuntimeStyles();
    el.textContent = '';
    if (!screen) return;
    const state: UIRenderState = {};
    const draw = () => { el.textContent = ''; el.append(renderScreen(screen, sampleCtx(session, kind, theme), state)); };
    state.rerender = draw;
    draw();
  }, deps);
}

async function screenThumb(session: ProjectSession, screen: UIScreen, theme: UITheme): Promise<string | undefined> {
  // A coarse picture: the background and the elements as boxes (DOM can't be drawn to a canvas directly).
  const { width: W, height: H } = session.project.settings.resolution;
  const k = 320 / W;
  const c = document.createElement('canvas');
  c.width = 320; c.height = Math.round(H * k);
  const g = c.getContext('2d')!;
  g.fillStyle = screen.background.color || '#111'; g.fillRect(0, 0, c.width, c.height);
  const bgA = screen.background.assetId ? session.project.assets.find((a) => a.id === screen.background.assetId) : null;
  if (bgA) {
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = session.assetUrl(bgA); });
      const s = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
      g.drawImage(img, (c.width - img.naturalWidth * s) / 2, (c.height - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
    } catch { /* none */ }
  }
  for (const e of screen.elements) {
    if (e.hidden) continue;
    const x = e.x * k, y = e.y * k, w = e.w * k, h = e.h * k;
    if (e.type === 'text') { g.fillStyle = e.props.color || theme.text; g.font = `700 ${Math.max(6, (e.props.size || 32) * k)}px sans-serif`; g.textBaseline = 'middle'; g.textAlign = e.props.align === 'left' ? 'left' : 'center'; g.fillText(String(e.props.text || '').replace('{title}', session.project.settings.title || ''), e.props.align === 'left' ? x : x + w / 2, y + h / 2, w); continue; }
    g.fillStyle = e.type === 'button' ? (e.props.style === 'text' ? 'transparent' : theme.button.bg) : e.type === 'panel' ? (e.props.color || theme.panel) : 'rgba(255,255,255,0.08)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = e.type === 'button' ? theme.button.border : theme.panelBorder; g.lineWidth = 1; if (e.props.style !== 'text') g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (e.type === 'button') { g.fillStyle = theme.button.text; g.font = `600 ${Math.max(6, (e.props.size || theme.button.size) * k)}px sans-serif`; g.textAlign = e.props.align === 'left' ? 'left' : 'center'; g.textBaseline = 'middle'; g.fillText(String(e.props.label || ''), e.props.align === 'left' ? x + 4 : x + w / 2, y + h / 2, w); }
  }
  return c.toDataURL('image/jpeg', 0.8);
}

/* ------------------------------------------------------------------ the workspace */

export function UIDesigner({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const ui = uiOf(p);
  const { kind, sel } = designOf(session);
  const screen = customScreen(p, kind);
  const mine = useLibrary('ui');

  const presetMenu = (e: React.MouseEvent) => {
    const items: MenuItem[] = [
      { header: true, label: t('ui.presets') },
      ...UI_PRESETS.map((pr) => ({ label: t(`ui.preset.${pr.id}`), icon: 'palette', submenu: [
        { label: t('ui.applyAll'), onClick: () => confirmAll(() => applyPreset(session, pr.id, 'all')) },
        { label: t('ui.applyThis', { screen: t(`ui.screen.${kind}`) }), onClick: () => applyPreset(session, pr.id, kind) },
      ] } as MenuItem)),
      { separator: true },
      { header: true, label: t('ui.mine') },
      ...(mine?.length ? mine.map((m) => ({ label: m.name, icon: 'bookmark', submenu: [
        { label: t('ui.applyAll'), onClick: () => confirmAll(() => applyUIPresetEntry(session, m, 'all')) },
        { label: t('ui.applyThis', { screen: t(`ui.screen.${kind}`) }), onClick: () => applyUIPresetEntry(session, m, kind) },
        { separator: true },
        { label: t('ui.exportFile'), icon: 'download', onClick: () => exportUIPreset(session, m) },
        { label: t('common.delete'), icon: 'trash', danger: true, onClick: () => deleteLibraryEntry(session, m) },
      ] } as MenuItem)) : [{ label: t('ui.mineEmpty'), disabled: true }]),
      { separator: true },
      { label: t('ui.saveMine'), icon: 'bookmarkPlus', disabled: !ui, onClick: () => saveUIPreset(session) },
      { label: t('ui.importFile'), icon: 'upload', onClick: () => importUIPresets(session) },
    ];
    openMenu(e, items);
  };
  const confirmAll = async (run: () => void) => {
    if (ui && Object.keys(ui.screens).length && !(await store.confirm(t('ui.replaceAllTitle'), t('ui.replaceAllText'), t('ui.replace')))) return;
    run();
  };
  const addMenu = (e: React.MouseEvent) => {
    if (!screen) return;
    openMenu(e, elementTypesFor(kind).map((type) => ({ label: t(`ui.el.${type}`), icon: TYPE_ICON[type], onClick: () => addElement(session, kind, type) })));
  };

  return (
    <div className="uid">
      <nav className="uid-screens" aria-label={t('ui.screens')}>
        {UI_SCREEN_KINDS.map((k) => {
          const has = !!customScreen(p, k);
          const auto = !has && (k === 'codex' || k === 'inventory' || k === 'achievements');
          return (
            <button key={k} type="button" className={cx('uid-screen', k === kind && 'on', !has && 'builtin')} onClick={() => setDesign(session, { kind: k, sel: [] })}
              title={has ? t('ui.designed') : auto ? t('ui.autoLayout') : t('ui.builtinLook')}>
              <Icon name={KIND_ICON[k]} size={14} />
              <span>{t(`ui.screen.${k}`)}</span>
              {has && <span className="uid-dot" />}
            </button>
          );
        })}
      </nav>
      <div className="uid-main">
        <div className="uid-bar">
          <strong className="uid-name">{t(`ui.screen.${kind}`)}</strong>
          {screen && <IconButton icon="plus" size={15} title={t('ui.addElement')} onClick={addMenu} />}
          <span className="grow" />
          <Button small icon="palette" kind="ghost" onClick={presetMenu}>{t('ui.presets')}</Button>
          {screen && <IconButton icon="refresh" size={14} title={t('ui.useBuiltin')} onClick={async () => {
            if (!(await store.confirm(t('ui.useBuiltinTitle'), t('ui.useBuiltinText', { screen: t(`ui.screen.${kind}`) }), t('ui.useBuiltin')))) return;
            updUI(session, t('ui.useBuiltin'), (u) => { delete u.screens[kind]; });
            setDesign(session, { sel: [] });
          }} />}
          <IconButton icon="play" size={15} title={t('ui.previewGame')} onClick={() => session.setUI({ preview: { scope: 'title', nodeId: null, key: Date.now() } })} />
        </div>
        {!ui ? <PresetGallery session={session} mine={mine || []} />
          : screen ? <DesignCanvas key={kind} session={session} kind={kind} screen={screen} sel={sel} />
          : (
            <div className="uid-empty">
              <Icon name={KIND_ICON[kind]} size={28} />
              <p>{t(kind === 'codex' || kind === 'inventory' || kind === 'achievements' ? 'ui.autoLayoutText' : 'ui.builtinText', { screen: t(`ui.screen.${kind}`) })}</p>
              <Button kind="primary" icon="penLine" onClick={() => designScreen(session, kind)}>{t('ui.designThis')}</Button>
            </div>
          )}
      </div>
    </div>
  );
}

/** First visit: pick a preset (each card draws the preset's title screen). */
function PresetGallery({ session, mine }: { session: ProjectSession; mine: LibraryEntry[] }) {
  const t = useT();
  return (
    <div className="uid-gallery">
      <h3>{t('ui.galleryTitle')}</h3>
      <p className="muted">{t('ui.galleryText')}</p>
      <div className="uid-cards">
        {UI_PRESETS.map((pr) => (
          <button key={pr.id} type="button" className="uid-card" onClick={() => applyPreset(session, pr.id, 'all')}>
            <PresetThumb session={session} presetId={pr.id} />
            <span>{t(`ui.preset.${pr.id}`)}</span>
            <span className="muted small">{t(`ui.preset.${pr.id}.hint`)}</span>
          </button>
        ))}
        {mine.map((m) => (
          <button key={m.id} type="button" className="uid-card" onClick={() => applyUIPresetEntry(session, m, 'all')}>
            {m.thumbnail ? <img src={m.thumbnail} alt="" className="uid-thumb" /> : <div className="uid-thumb" />}
            <span>{m.name}</span>
            <span className="muted small">{t('ui.mine')}</span>
          </button>
        ))}
      </div>
      <div className="row-inline"><Button small kind="ghost" icon="upload" onClick={() => importUIPresets(session)}>{t('ui.importFile')}</Button></div>
    </div>
  );
}

function PresetThumb({ session, presetId }: { session: ProjectSession; presetId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const { width: W, height: H } = session.project.settings.resolution;
  const screen = useMemo(() => {
    const s = buildPreset(presetId, session.project, rtLabel, ['title']).screens.title!;
    return s;
  }, [presetId, session.project.settings.titleScreen.backgroundAssetId, W, H]);
  const theme = UI_PRESETS.find((x) => x.id === presetId)!.theme;
  useScreenDom(host, session, screen, 'title', theme, [screen]);
  const k = 240 / W;
  return (
    <div className="uid-thumb" style={{ height: H * k }}>
      <div ref={host} className="uid-stage" style={{ width: W, height: H, transform: `scale(${k})` }} />
    </div>
  );
}

function addElement(session: ProjectSession, kind: UIScreenKind, type: UIElementType): void {
  const t = session.i18n.t;
  const { width: W, height: H } = session.project.settings.resolution;
  const size: Partial<Record<UIElementType, [number, number]>> = { button: [W * 0.2, H * 0.07], text: [W * 0.4, H * 0.08], image: [W * 0.2, H * 0.2], panel: [W * 0.4, H * 0.4] };
  const [w, h] = size[type] || [W * 0.6, H * 0.6];
  const id = newId(`uie_${kind}`);
  const props = defaultProps(type);
  if (type === 'button') props.label = rtLabel('rt.close');
  if (type === 'text') props.text = t('ui.el.text');
  updScreen(session, kind, t('ui.addElement'), (s) => { s.elements.push({ id, type, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h), props }); });
  setDesign(session, { sel: [id] });
}

/* ------------------------------------------------------------------ canvas */

type Drag = { mode: 'move' | 'resize'; handle?: string; x0: number; y0: number; start: Record<string, { x: number; y: number; w: number; h: number }>; key: string; moved: boolean };

function DesignCanvas({ session, kind, screen, sel }: { session: ProjectSession; kind: UIScreenKind; screen: UIScreen; sel: string[] }) {
  const t = useT();
  const p = session.project;
  const { width: W, height: H } = p.settings.resolution;
  const wrap = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const drag = useRef<Drag | null>(null);
  const theme = themeOf(p);
  useScreenDom(host, session, screen, kind, theme, [screen, theme, p.assets, p.items, p.codex, p.achievements, p.settings.title]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.1, Math.min((el.clientWidth - 48) / W, (el.clientHeight - 48) / H)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);

  // Keyboard: arrows nudge, Delete removes, Mod+D duplicates, Escape clears.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement as HTMLElement)?.isContentEditable) return;
      if (!wrap.current?.isConnected) return;
      if (e.key === 'Escape') { setDesign(session, { sel: [] }); return; }
      if (!sel.length) return;
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key]) { e.preventDefault(); updElements(session, kind, sel, t('ui.move'), (x) => { x.x += mv[e.key][0]; x.y += mv[e.key][1]; }, `uid-nudge-${sel.join()}`); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeElements(session, kind, sel); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateElements(session, kind, sel); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, kind, session]);

  const toStage = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const begin = (e: React.PointerEvent, id: string, handle?: string) => {
    e.stopPropagation();
    e.preventDefault();
    let ids = sel;
    if (!handle) {
      if (e.shiftKey) ids = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
      else if (!sel.includes(id)) ids = [id];
      setDesign(session, { sel: ids });
    }
    const pt = toStage(e);
    const start: Drag['start'] = {};
    for (const el of screen.elements) if (ids.includes(el.id)) start[el.id] = { x: el.x, y: el.y, w: el.w, h: el.h };
    drag.current = { mode: handle ? 'resize' : 'move', handle, x0: pt.x, y0: pt.y, start, key: `uid-drag-${Date.now()}`, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const pt = toStage(e);
    let dx = pt.x - d.x0, dy = pt.y - d.y0;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 2 / scale) return;
    d.moved = true;
    const snap = !e.altKey;
    const g: { x?: number; y?: number } = {};
    if (d.mode === 'move' && snap) {
      // Snap the selection's box to the stage center and edges, else to an 8px grid.
      const ids = Object.keys(d.start);
      const bx = Math.min(...ids.map((i) => d.start[i].x)), by = Math.min(...ids.map((i) => d.start[i].y));
      const bw = Math.max(...ids.map((i) => d.start[i].x + d.start[i].w)) - bx, bh = Math.max(...ids.map((i) => d.start[i].y + d.start[i].h)) - by;
      const tol = 6 / scale;
      const nx = bx + dx, ny = by + dy;
      if (Math.abs(nx + bw / 2 - W / 2) < tol) { dx = W / 2 - bw / 2 - bx; g.x = W / 2; } else dx = Math.round(nx / 8) * 8 - bx;
      if (Math.abs(ny + bh / 2 - H / 2) < tol) { dy = H / 2 - bh / 2 - by; g.y = H / 2; } else dy = Math.round(ny / 8) * 8 - by;
    }
    setGuides(g);
    updElements(session, kind, Object.keys(d.start), t(d.mode === 'move' ? 'ui.move' : 'ui.resize'), (el) => {
      const s = d.start[el.id];
      if (d.mode === 'move') { el.x = Math.round(s.x + dx); el.y = Math.round(s.y + dy); return; }
      const h = d.handle || 'se';
      let { x, y, w, h: hh } = s;
      if (h.includes('e')) w = s.w + dx;
      if (h.includes('s')) hh = s.h + dy;
      if (h.includes('w')) { x = s.x + dx; w = s.w - dx; }
      if (h.includes('n')) { y = s.y + dy; hh = s.h - dy; }
      if (snap) { w = Math.round(w / 4) * 4; hh = Math.round(hh / 4) * 4; }
      el.x = Math.round(x); el.y = Math.round(y); el.w = Math.max(8, Math.round(w)); el.h = Math.max(8, Math.round(hh));
    }, d.key);
  };
  const end = () => { drag.current = null; setGuides({}); };

  return (
    <div className="uid-canvas" ref={wrap} onPointerDown={() => setDesign(session, { sel: [] })}>
      <div className="uid-frame" style={{ width: W * scale, height: H * scale }}>
        <div className="uid-backdrop" />
        <div ref={host} className="uid-stage" style={{ width: W, height: H, transform: `scale(${scale})` }} />
        <div className="uid-boxes" style={{ width: W, height: H, transform: `scale(${scale})` }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          {screen.elements.map((el) => el.hidden ? null : (
            <div key={el.id} className={cx('uid-box', sel.includes(el.id) && 'on')} style={{ left: el.x, top: el.y, width: el.w, height: el.h, ['--k' as any]: 1 / scale }}
              onPointerDown={(e) => begin(e, el.id)} onDoubleClick={(e) => { e.stopPropagation(); setDesign(session, { sel: [el.id] }); session.setUI({ inspectorOpen: true }); }}
              title={el.name || t(`ui.el.${el.type}`)}>
              {sel.length === 1 && sel[0] === el.id && ['nw', 'ne', 'sw', 'se', 'e', 's'].map((h) => (
                <span key={h} className={`uid-h ${h}`} onPointerDown={(e) => begin(e, el.id, h)} />
              ))}
            </div>
          ))}
          {guides.x != null && <div className="uid-guide v" style={{ left: guides.x }} />}
          {guides.y != null && <div className="uid-guide h" style={{ top: guides.y }} />}
        </div>
      </div>
      <div className="uid-hint muted small">{t('ui.canvasHint')}</div>
    </div>
  );
}

function removeElements(session: ProjectSession, kind: UIScreenKind, ids: string[]): void {
  updScreen(session, kind, session.i18n.t('ui.removeElement'), (s) => { s.elements = s.elements.filter((e) => !ids.includes(e.id)); });
  setDesign(session, { sel: [] });
}

function duplicateElements(session: ProjectSession, kind: UIScreenKind, ids: string[]): void {
  const fresh: string[] = [];
  updScreen(session, kind, session.i18n.t('ui.duplicate'), (s) => {
    for (const e of s.elements.filter((x) => ids.includes(x.id))) { const c = deepClone(e); c.id = newId(`uie_${kind}`); c.x += 16; c.y += 16; s.elements.push(c); fresh.push(c.id); }
  });
  setDesign(session, { sel: fresh });
}

/* ------------------------------------------------------------------ inspector */

export function UIInspector({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const p = session.project;
  const { kind, sel } = designOf(session);
  const screen = customScreen(p, kind);
  const ui = uiOf(p);
  const url = (id: string) => { const a = p.assets.find((x) => x.id === id); return a ? session.assetUrl(a) : null; };
  const selected = screen?.elements.filter((e) => sel.includes(e.id)) || [];
  if (!ui) return <div className="pad muted small">{t('ui.inspectorEmpty')}</div>;
  return (
    <div className="ui-insp">
      {selected.length === 1 && screen ? <ElementInspector session={session} kind={kind} el={selected[0]} url={url} />
        : selected.length > 1 ? (
          <Section title={t('ui.nSelected', { n: selected.length })}>
            <div className="row-inline pad">
              <Button small icon="duplicate" onClick={() => duplicateElements(session, kind, sel)}>{t('ui.duplicate')}</Button>
              <Button small icon="trash" kind="ghost" onClick={() => removeElements(session, kind, sel)}>{t('common.delete')}</Button>
            </div>
          </Section>
        ) : null}
      {screen && !selected.length && (
        <Section id="ui.screen" title={t('ui.screenSection', { screen: t(`ui.screen.${kind}`) })}>
          <div className="game-form">
            <Field label={t('ui.bgColor')}><ColorInput value={screen.background.color} onChange={(v, tr) => updScreen(session, kind, t('ui.editScreen'), (s) => { s.background.color = v; }, tr ? `uid-bg-${kind}` : undefined)} /></Field>
            <Field label={t('ui.bgImage')}><AssetPicker project={p} kind="image" value={screen.background.assetId || null} onChange={(id) => updScreen(session, kind, t('ui.editScreen'), (s) => { s.background.assetId = id; })} assetUrl={url} t={t} /></Field>
            {screen.background.assetId && <Field label={t('ui.bgDim')}><NumberInput value={screen.background.dim || 0} min={0} max={1} step={0.05} onChange={(v) => updScreen(session, kind, t('ui.editScreen'), (s) => { s.background.dim = v; }, `uid-dim-${kind}`)} /></Field>}
            {kind !== 'title' && <Toggle value={!!screen.background.blur} onChange={(v) => updScreen(session, kind, t('ui.editScreen'), (s) => { s.background.blur = v; })} label={t('ui.bgBlur')} />}
            {kind === 'title' && <Field label={t('ui.music')}><AssetPicker project={p} kind="audio" value={screen.musicAssetId || null} onChange={(id) => updScreen(session, kind, t('ui.editScreen'), (s) => { s.musicAssetId = id; })} assetUrl={url} t={t} /></Field>}
          </div>
        </Section>
      )}
      {screen && !selected.length && <ElementList session={session} kind={kind} screen={screen} sel={sel} />}
      {!selected.length && <ThemeSection session={session} />}
    </div>
  );
}

function ElementList({ session, kind, screen, sel }: { session: ProjectSession; kind: UIScreenKind; screen: UIScreen; sel: string[] }) {
  const t = useT();
  const order = (id: string, dir: -1 | 1) => updScreen(session, kind, t('ui.reorder'), (s) => {
    const i = s.elements.findIndex((e) => e.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= s.elements.length) return;
    [s.elements[i], s.elements[j]] = [s.elements[j], s.elements[i]];
  });
  return (
    <Section id="ui.elements" title={<>{t('ui.elements')} <span className="muted">{screen.elements.length}</span></>}
      actions={<IconButton icon="plus" size={14} title={t('ui.addElement')} onClick={(e) => openMenu(e, elementTypesFor(kind).map((type) => ({ label: t(`ui.el.${type}`), icon: TYPE_ICON[type], onClick: () => addElement(session, kind, type) })))} />}>
      {[...screen.elements].reverse().map((el) => (
        <div key={el.id} className={cx('uid-row', sel.includes(el.id) && 'on', el.hidden && 'off')} onClick={() => setDesign(session, { sel: [el.id] })}>
          <Icon name={TYPE_ICON[el.type]} size={13} />
          <span className="grow ellipsis">{el.name || (el.type === 'button' ? el.props.label : el.type === 'text' ? String(el.props.text || '').replace('{title}', session.project.settings.title || '').replace('{message}', '…') : '') || t(`ui.el.${el.type}`)}</span>
          <IconButton icon="arrowUp" size={12} title={t('ui.forward')} onClick={(e) => { e.stopPropagation(); order(el.id, 1); }} />
          <IconButton icon="arrowDown" size={12} title={t('ui.backward')} onClick={(e) => { e.stopPropagation(); order(el.id, -1); }} />
          <IconButton icon={el.hidden ? 'eyeOff' : 'eye'} size={12} title={t(el.hidden ? 'ui.show' : 'ui.hide')} onClick={(e) => { e.stopPropagation(); updElements(session, kind, [el.id], t('ui.editElement'), (x) => { x.hidden = !x.hidden || undefined; }); }} />
        </div>
      ))}
    </Section>
  );
}

function ElementInspector({ session, kind, el, url }: { session: ProjectSession; kind: UIScreenKind; el: UIElement; url: (id: string) => string | null }) {
  const t = useT();
  const p = session.project;
  const upd = (fn: (x: UIElement) => void, merge?: string) => updElements(session, kind, [el.id], t('ui.editElement'), fn, merge);
  const setProp = (k: string, v: any, transient?: boolean) => upd((x) => { x.props = { ...x.props, [k]: v }; }, transient ? `uid-${el.id}-${k}` : undefined);
  const busIds = mixerOf(p).buses.filter((b) => b.player && !['bgm', 'sfx', 'voice', 'ambient'].includes(b.id)).map((b) => b.id);
  const prop = (d: UIPropDef) => {
    const v = el.props[d.key] ?? d.default;
    switch (d.type) {
      case 'text': return <TextInput value={String(v ?? '')} onChange={(s) => setProp(d.key, s)} placeholder={d.key === 'font' ? t('ui.themeFont') : undefined} />;
      case 'longtext': return <TextInput value={String(v ?? '')} multiline rows={2} onChange={(s) => setProp(d.key, s)} />;
      case 'number': return <NumberInput value={Number(v) || 0} min={d.min} max={d.max} step={d.step ?? 1} onChange={(n) => setProp(d.key, n, true)} />;
      case 'color': return <div className="row-inline"><ColorInput value={String(v || '')} onChange={(c, tr) => setProp(d.key, c, tr)} />{v ? <IconButton icon="close" size={12} title={t('ui.useTheme')} onClick={() => setProp(d.key, '')} /> : <span className="muted small">{t('ui.fromTheme')}</span>}</div>;
      case 'asset': return <AssetPicker project={p} kind="image" value={v || null} onChange={(id) => setProp(d.key, id)} assetUrl={url} t={t} />;
      case 'toggle': return <Toggle value={!!v} onChange={(b) => setProp(d.key, b)} />;
      case 'select': return <Select value={String(v)} onChange={(s) => setProp(d.key, s)} options={(d.options || []).map((o) => ({ value: o, label: t(d.key === 'action' ? `ui.act.${o}` : `ui.opt.${o}`) }))} />;
      case 'items': {
        const all = [...UI_SETTING_ITEMS, ...busIds];
        const on: string[] = Array.isArray(v) ? v : [];
        return (
          <div className="uid-items">
            {all.map((k) => (
              <label key={k} className="uid-item">
                <input type="checkbox" checked={on.includes(k)} onChange={(e) => setProp(d.key, e.target.checked ? all.filter((x) => x === k || on.includes(x)) : on.filter((x) => x !== k))} />
                {UI_SETTING_ITEMS.includes(k) ? rtLabel(`rt.${k}`) : mixerOf(p).buses.find((b) => b.id === k)?.name || k}
              </label>
            ))}
          </div>
        );
      }
    }
  };
  return (
    <Section title={<><Icon name={TYPE_ICON[el.type]} size={13} /> {t(`ui.el.${el.type}`)}</>}>
      <div className="game-form">
        <Field label={t('common.name')}><TextInput value={el.name || ''} placeholder={t(`ui.el.${el.type}`)} onChange={(s) => upd((x) => { x.name = s.trim() || undefined; })} /></Field>
        <div className="uid-geo">
          {(['x', 'y', 'w', 'h'] as const).map((k) => <NumberInput key={k} label={k.toUpperCase()} value={el[k]} onChange={(n) => upd((x) => { x[k] = Math.round(k === 'w' || k === 'h' ? Math.max(8, n) : n); }, `uid-geo-${el.id}-${k}`)} />)}
        </div>
        {UI_ELEMENT_PROPS[el.type].map((d) => <Field key={d.key} label={t(d.label)}>{prop(d)}</Field>)}
        {el.type === 'text' && <div className="muted small">{t('ui.tokensHint')}</div>}
        {el.type === 'button' && ['continue', 'load', 'save', 'quit', 'codex', 'inventory', 'achievements', 'extras'].includes(el.props.action) && <div className="muted small">{t('ui.hiddenWhenUnavailable')}</div>}
        <div className="row-inline">
          <Button small icon="duplicate" kind="ghost" onClick={() => duplicateElements(session, kind, [el.id])}>{t('ui.duplicate')}</Button>
          <span className="grow" />
          <Button small icon="trash" kind="ghost" onClick={() => removeElements(session, kind, [el.id])}>{t('common.delete')}</Button>
        </div>
      </div>
    </Section>
  );
}

function ThemeSection({ session }: { session: ProjectSession }) {
  const t = useT();
  const th = themeOf(session.project);
  const set = (fn: (x: UITheme) => void, transient?: string) => updUI(session, t('ui.editTheme'), (ui) => { const c = deepClone(themeOf({ ui } as unknown as Project)); fn(c); ui.theme = c; }, transient);
  const color = (label: string, get: (x: UITheme) => string, put: (x: UITheme, v: string) => void, key: string) => (
    <Field label={t(label)}><ColorInput value={get(th)} onChange={(v, tr) => set((x) => put(x, v), tr ? `uid-theme-${key}` : undefined)} /></Field>
  );
  return (
    <Section id="ui.theme" title={t('ui.theme')} tip={t('ui.themeHint')}>
      <div className="game-form">
        <Field label={t('ui.font')}><TextInput value={th.font} placeholder={t('ui.themeFont')} onChange={(v) => set((x) => { x.font = v; })} /></Field>
        {color('ui.th.text', (x) => x.text, (x, v) => { x.text = v; }, 'text')}
        {color('ui.th.muted', (x) => x.muted, (x, v) => { x.muted = v; }, 'muted')}
        {color('ui.th.accent', (x) => x.accent, (x, v) => { x.accent = v; }, 'accent')}
        {color('ui.th.panel', (x) => x.panel, (x, v) => { x.panel = v; }, 'panel')}
        {color('ui.th.panelBorder', (x) => x.panelBorder, (x, v) => { x.panelBorder = v; }, 'pb')}
        {color('ui.th.overlay', (x) => x.overlay, (x, v) => { x.overlay = v; }, 'ov')}
        <Field label={t('ui.th.radius')}><NumberInput value={th.radius} min={0} max={60} onChange={(v) => set((x) => { x.radius = v; }, 'uid-theme-r')} /></Field>
        <div className="row-label">{t('ui.th.buttons')}</div>
        {color('ui.th.btnBg', (x) => x.button.bg, (x, v) => { x.button.bg = v; }, 'bbg')}
        {color('ui.th.btnText', (x) => x.button.text, (x, v) => { x.button.text = v; }, 'btx')}
        {color('ui.th.btnBorder', (x) => x.button.border, (x, v) => { x.button.border = v; }, 'bbd')}
        {color('ui.th.btnHover', (x) => x.button.hover, (x, v) => { x.button.hover = v; }, 'bhv')}
        <Field label={t('ui.th.btnRadius')}><NumberInput value={th.button.radius} min={0} max={60} onChange={(v) => set((x) => { x.button.radius = v; }, 'uid-theme-br')} /></Field>
        <Field label={t('ui.th.btnSize')}><NumberInput value={th.button.size} min={10} max={60} onChange={(v) => set((x) => { x.button.size = v; }, 'uid-theme-bs')} /></Field>
        <Field label={t('ui.th.heading')}><NumberInput value={th.heading} min={12} max={120} onChange={(v) => set((x) => { x.heading = v; }, 'uid-theme-h')} /></Field>
        <div className="muted small">{t('ui.themeBuiltinNote')}</div>
      </div>
    </Section>
  );
}
