/**
 * Designed system screens (1.6): draws a UIScreen from the project as DOM inside the stage
 * overlay (stage pixels), with its widgets — save slots, settings, backlog, inventory,
 * achievements, codex. The game passes real data and actions; the editor passes sample data and
 * draws the same thing for the designer.
 */
import type { UIScreen, UIElement, UITheme, UIAction, CodexEntry, Achievement } from '@vne/core';
import { themeVars } from '@vne/core';

export interface SlotView { slot: string; label: string; meta: string; thumb?: string | null; empty: boolean; disabled?: boolean }
export interface BacklogView { name?: string; text: string; choice?: boolean; voice?: boolean }
export interface ItemView { id: string; name: string; description: string; icon?: string | null; count: number }
export interface SettingView { key: string; label: string; kind: 'range' | 'check' | 'select'; value: number | boolean | string; min?: number; max?: number; step?: number; options?: [string, string][]; format?: (v: number) => string }

export interface UIRenderCtx {
  t(key: string, p?: any): string;
  theme: UITheme;
  font: string;
  url(assetId: string | null | undefined): string | null;
  /** Editor: draw only, no actions. */
  edit?: boolean;
  tokens: Record<string, string>;
  available(a: UIAction): boolean;
  act(a: UIAction, el: UIElement): void;
  slots(mode: 'save' | 'load'): string[];
  slot(slot: string, mode: 'save' | 'load'): SlotView;
  pickSlot(slot: string, mode: 'save' | 'load'): void;
  settings(items: string[]): SettingView[];
  setSetting(key: string, v: number | boolean | string): void;
  backlog(): BacklogView[];
  replayVoice?(i: number): void;
  items(): ItemView[];
  achievements(): { a: Achievement; unlocked: boolean; icon?: string | null }[];
  codex(): { e: CodexEntry; unlocked: boolean; image?: string | null }[];
  /** Fill the Extras widget (the game draws its tabs). */
  extras(container: HTMLElement, size: number): void;
}

const css = (el: HTMLElement, s: Partial<CSSStyleDeclaration> | Record<string, string>) => Object.assign(el.style, s);
const div = (cls?: string) => { const d = document.createElement('div'); if (cls) d.className = cls; return d; };
const fill = (s: string, tokens: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in tokens ? tokens[k] : m));

/** The screen as a DOM element (positioned to fill the overlay). */
export interface UIRenderState { page?: Record<string, number>; codexSel?: string | null; rerender?: () => void }

export function renderScreen(screen: UIScreen, ctx: UIRenderCtx, state: UIRenderState = {}): HTMLDivElement {
  const root = div('vne-ui');
  for (const [k, v] of Object.entries(themeVars(ctx.theme, ctx.font))) root.style.setProperty(k, v);
  const bg = screen.background;
  css(root, { background: bg.color || 'transparent' });
  if (bg.blur) root.classList.add('blur');
  if (bg.assetId) {
    const u = ctx.url(bg.assetId);
    if (u) {
      const img = div('vne-ui-bg');
      css(img, { backgroundImage: `url("${u}")` });
      root.append(img);
      if (bg.dim) { const d = div('vne-ui-bg'); css(d, { background: `rgba(0,0,0,${bg.dim})` }); root.append(d); }
    }
  }
  const shift = ctx.edit ? new Map<string, number>() : closeUp(screen, ctx);
  for (const e of screen.elements) {
    if (e.hidden) continue;
    const node = renderElement(e, screen, ctx, state);
    if (!node) continue;
    node.dataset.uiel = e.id;
    css(node, { left: `${e.x}px`, top: `${e.y - (shift.get(e.id) || 0)}px`, width: `${e.w}px`, height: `${e.h}px` });
    node.classList.add('vne-ui-el');
    root.append(node);
  }
  return root;
}

/**
 * Buttons that can't be used now are left out; buttons below them in the same column move up
 * so menus have no gaps.
 */
function closeUp(screen: UIScreen, ctx: UIRenderCtx): Map<string, number> {
  const out = new Map<string, number>();
  const buttons = screen.elements.filter((e) => e.type === 'button' && !e.hidden);
  const key = (e: UIElement) => `${Math.round(e.x)}:${Math.round(e.w)}`;
  const cols = new Map<string, UIElement[]>();
  for (const b of buttons) cols.set(key(b), [...(cols.get(key(b)) || []), b]);
  for (const col of cols.values()) {
    if (col.length < 2) continue;
    col.sort((a, b) => a.y - b.y);
    let moved = 0;
    for (let i = 0; i < col.length; i++) {
      const b = col[i];
      if (!ctx.available(b.props?.action || 'none')) { const next = col[i + 1]; moved += next ? next.y - b.y : 0; continue; }
      if (moved) out.set(b.id, moved);
    }
  }
  return out;
}

function renderElement(e: UIElement, screen: UIScreen, ctx: UIRenderCtx, state: UIRenderState): HTMLElement | null {
  const p = e.props || {};
  switch (e.type) {
    case 'panel': {
      const d = div('vne-ui-panel');
      css(d, { background: p.color || 'var(--ui-panel)', border: `${p.borderWidth ?? 1}px solid ${p.border || 'var(--ui-panel-border)'}`, borderRadius: `${p.radius ?? 12}px`, opacity: String(p.opacity ?? 1) });
      const u = ctx.url(p.assetId);
      if (u) css(d, { backgroundImage: `url("${u}")`, backgroundSize: p.fit === 'stretch' ? '100% 100%' : p.fit || 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' });
      return d;
    }
    case 'image': {
      const d = div('vne-ui-image');
      const u = ctx.url(p.assetId);
      if (u) css(d, { backgroundImage: `url("${u}")`, backgroundSize: p.fit === 'stretch' ? '100% 100%' : p.fit || 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' });
      else if (ctx.edit) d.classList.add('placeholder');
      css(d, { borderRadius: `${p.radius ?? 0}px`, opacity: String(p.opacity ?? 1) });
      return d;
    }
    case 'text': {
      const d = div('vne-ui-text');
      d.textContent = fill(String(p.text ?? ''), ctx.tokens);
      css(d, { fontSize: `${p.size || 32}px`, color: p.color || 'var(--ui-text)', textAlign: p.align || 'center', fontWeight: p.weight === 'normal' ? '400' : '700', justifyContent: p.align === 'left' ? 'flex-start' : p.align === 'right' ? 'flex-end' : 'center' });
      if (p.font) d.style.fontFamily = p.font;
      if (p.shadow) d.style.textShadow = '0 4px 24px rgba(0,0,0,.6)';
      return d;
    }
    case 'button': {
      const a: UIAction = p.action || 'none';
      if (!ctx.edit && !ctx.available(a)) return null;
      const b = document.createElement('button');
      b.className = `vne-ui-btn ${p.style || 'theme'}`;
      b.textContent = fill(String(p.label ?? ''), ctx.tokens);
      if (p.size) b.style.fontSize = `${p.size}px`;
      if (p.color) b.style.color = p.color;
      if (p.bg) b.style.background = p.bg;
      b.style.justifyContent = p.align === 'left' ? 'flex-start' : p.align === 'right' ? 'flex-end' : 'center';
      if (ctx.edit && !ctx.available(a)) b.classList.add('maybe');
      b.addEventListener('click', (ev) => { ev.stopPropagation(); if (!ctx.edit) ctx.act(a, e); });
      return b;
    }
    case 'saveSlots': return slotsWidget(e, screen, ctx, state);
    case 'settings': return settingsWidget(e, ctx);
    case 'backlog': return backlogWidget(e, ctx);
    case 'inventory': return inventoryWidget(e, ctx);
    case 'achievements': return achievementsWidget(e, ctx);
    case 'codex': return codexWidget(e, ctx, state);
    case 'extras': {
      const d = div('vne-ui-extras');
      d.style.setProperty('--ui-size', `${p.size || 18}px`);
      ctx.extras(d, p.size || 18);
      return d;
    }
  }
  return null;
}

function slotsWidget(e: UIElement, screen: UIScreen, ctx: UIRenderCtx, state: UIRenderState): HTMLElement {
  const p = e.props;
  const mode: 'save' | 'load' = screen.kind === 'save' ? 'save' : 'load';
  const cols = Math.max(1, p.columns || 3), rows = Math.max(1, p.rows || 3), per = cols * rows;
  const all = ctx.slots(mode);
  const pages = Math.max(1, Math.min(p.pages || 1, Math.ceil(all.length / per)));
  const page = Math.min(pages - 1, state.page?.[e.id] || 0);
  const wrap = div('vne-ui-slots');
  wrap.style.fontSize = `${p.size || 16}px`;
  const grid = div('grid');
  css(grid, { gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` });
  for (const slot of all.slice(page * per, page * per + per)) {
    const v = ctx.slot(slot, mode);
    const b = document.createElement('button');
    b.className = 'vne-ui-slot';
    if (p.thumbs !== false) {
      const th = div('thumb');
      if (v.thumb) css(th, { backgroundImage: `url("${v.thumb}")` });
      else th.textContent = v.empty ? ctx.t('rt.empty') : '';
      b.append(th);
    }
    const info = div('info');
    const l = div('label'); l.textContent = v.label;
    const m = div('meta'); m.textContent = v.meta;
    info.append(l, m);
    b.append(info);
    if (v.disabled) b.disabled = true;
    b.addEventListener('click', (ev) => { ev.stopPropagation(); if (!ctx.edit) ctx.pickSlot(slot, mode); });
    grid.append(b);
  }
  wrap.append(grid);
  if (pages > 1) {
    const nav = div('pages');
    for (let i = 0; i < pages; i++) {
      const b = document.createElement('button');
      b.className = `vne-ui-page${i === page ? ' on' : ''}`;
      b.textContent = String(i + 1);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); state.page = { ...(state.page || {}), [e.id]: i }; state.rerender?.(); });
      nav.append(b);
    }
    wrap.append(nav);
  }
  return wrap;
}

function settingsWidget(e: UIElement, ctx: UIRenderCtx): HTMLElement {
  const p = e.props;
  const wrap = div('vne-ui-settings');
  css(wrap, { fontSize: `${p.size || 20}px`, gridTemplateColumns: (p.columns || 1) > 1 ? `repeat(2, ${p.labelWidth || 240}px 1fr)` : `${p.labelWidth || 240}px 1fr` });
  for (const s of ctx.settings(Array.isArray(p.items) ? p.items : [])) {
    const l = document.createElement('label');
    l.textContent = s.label;
    const cell = div('cell');
    if (s.kind === 'range') {
      const r = document.createElement('input');
      r.type = 'range'; r.min = String(s.min ?? 0); r.max = String(s.max ?? 1); r.step = String(s.step ?? 0.05); r.value = String(s.value);
      const out = document.createElement('span');
      out.className = 'out';
      out.textContent = s.format ? s.format(Number(s.value)) : String(s.value);
      r.addEventListener('input', () => { out.textContent = s.format ? s.format(Number(r.value)) : r.value; if (!ctx.edit) ctx.setSetting(s.key, Number(r.value)); });
      cell.append(r, out);
    } else if (s.kind === 'check') {
      const b = document.createElement('button');
      b.className = `vne-ui-toggle${s.value ? ' on' : ''}`;
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!!s.value));
      b.addEventListener('click', (ev) => { ev.stopPropagation(); if (ctx.edit) return; const v = !b.classList.contains('on'); b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v)); ctx.setSetting(s.key, v); });
      cell.append(b);
    } else {
      const sel = document.createElement('select');
      for (const [v, label] of s.options || []) { const o = document.createElement('option'); o.value = v; o.textContent = label; if (v === s.value) o.selected = true; sel.append(o); }
      sel.addEventListener('change', () => { if (!ctx.edit) ctx.setSetting(s.key, sel.value); });
      cell.append(sel);
    }
    wrap.append(l, cell);
  }
  return wrap;
}

function backlogWidget(e: UIElement, ctx: UIRenderCtx): HTMLElement {
  const p = e.props;
  const wrap = div('vne-ui-log');
  wrap.style.fontSize = `${p.size || 20}px`;
  const list = ctx.backlog();
  if (!list.length) { const d = div('empty'); d.textContent = ctx.t('rt.noLog'); wrap.append(d); }
  list.forEach((x, i) => {
    const row = div(x.choice ? 'entry pick' : 'entry');
    if (x.choice) row.textContent = `→ ${x.text}`;
    else {
      if (x.voice && ctx.replayVoice) {
        const v = document.createElement('button');
        v.className = 'vne-voice';
        v.textContent = '▶';
        v.title = ctx.t('rt.replayVoice');
        v.addEventListener('click', (ev) => { ev.stopPropagation(); ctx.replayVoice!(i); });
        row.append(v);
      }
      if (x.name) { const w = document.createElement('span'); w.className = 'who'; w.textContent = x.name; if (p.nameColor) w.style.color = p.nameColor; row.append(w); }
      row.append(document.createTextNode(x.text));
    }
    wrap.append(row);
  });
  requestAnimationFrame(() => (wrap.scrollTop = wrap.scrollHeight));
  return wrap;
}

function inventoryWidget(e: UIElement, ctx: UIRenderCtx): HTMLElement {
  const p = e.props;
  const wrap = div('vne-ui-inv');
  wrap.style.fontSize = `${p.size || 18}px`;
  const grid = div('grid');
  css(grid, { gridTemplateColumns: `repeat(${p.columns || 6}, ${p.slot || 96}px)` });
  const detail = div('detail');
  const items = ctx.items();
  const show = (it: ItemView | null) => {
    detail.textContent = '';
    if (!it) { detail.textContent = items.length ? '' : ctx.t('rt.noItems'); return; }
    const h = div('name'); h.textContent = it.count > 1 ? `${it.name} ×${it.count}` : it.name;
    const d = div('desc'); d.textContent = it.description;
    detail.append(h, d);
  };
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'vne-ui-item';
    css(b, { width: `${p.slot || 96}px`, height: `${p.slot || 96}px` });
    if (it.icon) css(b, { backgroundImage: `url("${it.icon}")` });
    else b.textContent = it.name.slice(0, 2);
    if (it.count > 1) { const c = div('count'); c.textContent = String(it.count); b.append(c); }
    b.title = it.name;
    b.addEventListener('pointerenter', () => show(it));
    b.addEventListener('click', (ev) => { ev.stopPropagation(); show(it); });
    grid.append(b);
  }
  show(items[0] || null);
  wrap.append(grid, detail);
  return wrap;
}

function achievementsWidget(e: UIElement, ctx: UIRenderCtx): HTMLElement {
  const p = e.props;
  const wrap = div('vne-ui-ach');
  css(wrap, { fontSize: `${p.size || 18}px`, gridTemplateColumns: `repeat(${p.columns || 2}, 1fr)` });
  const list = ctx.achievements();
  if (!list.length) { const d = div('empty'); d.textContent = ctx.t('rt.noAchievements'); wrap.append(d); }
  for (const { a, unlocked, icon } of list) {
    const row = div(`row${unlocked ? ' on' : ''}`);
    const ic = div('icon');
    if (unlocked && icon) css(ic, { backgroundImage: `url("${icon}")` });
    else ic.textContent = unlocked ? '★' : '?';
    const tx = div('tx');
    const n = div('name'); n.textContent = unlocked || !a.hidden ? a.name : '???';
    const d = div('desc'); d.textContent = unlocked || !a.hidden ? a.description : ctx.t('rt.hiddenAchievement');
    tx.append(n, d);
    row.append(ic, tx);
    wrap.append(row);
  }
  return wrap;
}

function codexWidget(e: UIElement, ctx: UIRenderCtx, state: UIRenderState): HTMLElement {
  const p = e.props;
  const wrap = div('vne-ui-codex');
  css(wrap, { fontSize: `${p.size || 19}px`, gridTemplateColumns: `${p.listWidth || 320}px 1fr` });
  const list = div('list');
  const view = div('view');
  const entries = ctx.codex();
  const open = entries.filter((x) => x.unlocked);
  const sel = open.find((x) => x.e.id === state.codexSel) || open[0];
  const byCat = new Map<string, typeof entries>();
  for (const x of entries) { const k = x.e.category || ''; byCat.set(k, [...(byCat.get(k) || []), x]); }
  for (const [cat, xs] of byCat) {
    if (cat) { const h = div('cat'); h.textContent = cat; list.append(h); }
    for (const x of xs) {
      const b = document.createElement('button');
      b.className = `vne-ui-entry${x === sel ? ' on' : ''}`;
      b.textContent = x.unlocked ? x.e.name : '???';
      b.disabled = !x.unlocked;
      b.addEventListener('click', (ev) => { ev.stopPropagation(); state.codexSel = x.e.id; state.rerender?.(); });
      list.append(b);
    }
  }
  if (!entries.length) { const d = div('empty'); d.textContent = ctx.t('rt.noEntries'); list.append(d); }
  if (sel) {
    const h = div('title'); h.textContent = sel.e.name;
    view.append(h);
    if (sel.image) { const im = document.createElement('img'); im.src = sel.image; im.alt = ''; view.append(im); }
    for (const para of sel.e.text.split(/\n{2,}/)) { const pp = document.createElement('p'); pp.textContent = para; view.append(pp); }
  }
  wrap.append(list, view);
  return wrap;
}

/** Styles for designed screens (added to the runtime stylesheet). */
export const UI_CSS = `
.vne-ui { position: absolute; inset: 0; z-index: 20; font-family: var(--ui-font); color: var(--ui-text); overflow: hidden; }
.vne-ui.blur { backdrop-filter: blur(8px); }
.vne-ui-bg { position: absolute; inset: 0; background-size: cover; background-position: center; }
.vne-ui-el { position: absolute; box-sizing: border-box; }
.vne-ui-text { display: flex; align-items: center; line-height: 1.25; white-space: pre-wrap; letter-spacing: .02em; }
.vne-ui-image.placeholder { background: repeating-linear-gradient(45deg, rgba(255,255,255,.06) 0 10px, rgba(255,255,255,.02) 10px 20px); border: 1px dashed rgba(255,255,255,.3); }
.vne-ui-btn { appearance: none; display: flex; align-items: center; font: inherit; font-size: var(--ui-btn-size); font-weight: 600; color: var(--ui-btn-text); cursor: pointer; padding: 0 22px; border-radius: var(--ui-btn-radius); transition: background .12s, color .12s, transform .12s; }
.vne-ui-btn.theme { background: var(--ui-btn-bg); border: 1px solid var(--ui-btn-border); }
.vne-ui-btn.ghost { background: transparent; border: 1px solid var(--ui-btn-border); }
.vne-ui-btn.text { background: transparent; border: 0; padding: 0 4px; }
.vne-ui-btn:hover { background: var(--ui-btn-hover); }
.vne-ui-btn.text:hover { background: transparent; color: var(--ui-accent); transform: translateX(6px); }
.vne-ui-btn.maybe { opacity: .55; border-style: dashed; }
.vne-ui-slots { display: flex; flex-direction: column; gap: 12px; }
.vne-ui-slots .grid { flex: 1; display: grid; gap: 14px; min-height: 0; }
.vne-ui-slot { appearance: none; display: flex; gap: 12px; align-items: stretch; text-align: left; font: inherit; color: var(--ui-text); background: var(--ui-btn-bg); border: 1px solid var(--ui-btn-border); border-radius: var(--ui-radius); padding: 8px; cursor: pointer; min-height: 0; overflow: hidden; }
.vne-ui-slot:hover { background: var(--ui-btn-hover); }
.vne-ui-slot:disabled { opacity: .45; cursor: default; }
.vne-ui-slot .thumb { aspect-ratio: 16/9; height: 100%; max-width: 55%; flex: none; background: rgba(0,0,0,.35) center / cover no-repeat; border-radius: calc(var(--ui-radius) * .6); display: flex; align-items: center; justify-content: center; color: var(--ui-muted); font-size: .85em; }
.vne-ui-slot .info { display: flex; flex-direction: column; justify-content: center; gap: 4px; min-width: 0; }
.vne-ui-slot .label { font-weight: 700; }
.vne-ui-slot .meta { color: var(--ui-muted); font-size: .82em; overflow: hidden; text-overflow: ellipsis; }
.vne-ui-slots .pages { display: flex; gap: 8px; justify-content: center; }
.vne-ui-page { appearance: none; font: inherit; min-width: 2.2em; padding: 4px 10px; border-radius: var(--ui-btn-radius); color: var(--ui-text); background: transparent; border: 1px solid var(--ui-btn-border); cursor: pointer; }
.vne-ui-page.on { background: var(--ui-accent); color: #000; border-color: var(--ui-accent); }
.vne-ui-settings { display: grid; gap: 16px 24px; align-content: start; overflow: auto; }
.vne-ui-settings label { display: flex; align-items: center; color: var(--ui-text); }
.vne-ui-settings .cell { display: flex; align-items: center; gap: 14px; }
.vne-ui-settings input[type=range] { flex: 1; accent-color: var(--ui-accent); }
.vne-ui-settings .out { min-width: 4em; color: var(--ui-muted); }
.vne-ui-settings select { font: inherit; color: var(--ui-text); background: var(--ui-btn-bg); border: 1px solid var(--ui-btn-border); border-radius: var(--ui-btn-radius); padding: 4px 10px; }
.vne-ui-toggle { appearance: none; width: 2.6em; height: 1.4em; border-radius: 1em; border: 1px solid var(--ui-btn-border); background: var(--ui-btn-bg); position: relative; cursor: pointer; }
.vne-ui-toggle::after { content: ''; position: absolute; top: .15em; left: .15em; width: 1em; height: 1em; border-radius: 50%; background: var(--ui-muted); transition: left .15s; }
.vne-ui-toggle.on { background: var(--ui-accent); }
.vne-ui-toggle.on::after { left: 1.4em; background: #fff; }
.vne-ui-log { overflow: auto; line-height: 1.6; padding-right: 8px; }
.vne-ui-log .entry { padding: 8px 0; border-bottom: 1px solid var(--ui-panel-border); }
.vne-ui-log .entry.pick { color: var(--ui-accent); }
.vne-ui-log .who { font-weight: 700; margin-right: .6em; color: var(--ui-accent); }
.vne-ui-log .empty, .vne-ui-inv .detail, .vne-ui-codex .empty, .vne-ui-ach .empty { color: var(--ui-muted); }
.vne-ui-inv { display: flex; flex-direction: column; gap: 18px; overflow: auto; }
.vne-ui-inv .grid { display: grid; gap: 12px; }
.vne-ui-item { appearance: none; position: relative; border-radius: var(--ui-radius); border: 1px solid var(--ui-btn-border); background: var(--ui-btn-bg) center / 78% no-repeat; color: var(--ui-text); font: inherit; cursor: pointer; }
.vne-ui-item:hover { background-color: var(--ui-btn-hover); }
.vne-ui-item .count { position: absolute; right: 4px; bottom: 2px; font-size: .8em; font-weight: 700; }
.vne-ui-inv .detail .name { font-weight: 700; color: var(--ui-text); margin-bottom: 6px; }
.vne-ui-ach { display: grid; gap: 12px; align-content: start; overflow: auto; }
.vne-ui-ach .row { display: flex; gap: 14px; align-items: center; padding: 10px 12px; border-radius: var(--ui-radius); border: 1px solid var(--ui-panel-border); opacity: .55; }
.vne-ui-ach .row.on { opacity: 1; background: var(--ui-btn-bg); }
.vne-ui-ach .icon { width: 2.6em; height: 2.6em; flex: none; border-radius: var(--ui-radius); background: rgba(0,0,0,.3) center / cover; display: flex; align-items: center; justify-content: center; font-size: 1.2em; color: var(--ui-accent); }
.vne-ui-ach .name { font-weight: 700; }
.vne-ui-ach .desc { color: var(--ui-muted); font-size: .88em; }
.vne-ui-codex { display: grid; gap: 24px; min-height: 0; }
.vne-ui-codex .list { overflow: auto; display: flex; flex-direction: column; gap: 4px; padding-right: 6px; }
.vne-ui-codex .cat { color: var(--ui-accent); font-weight: 700; font-size: .85em; margin: 10px 0 2px; letter-spacing: .06em; }
.vne-ui-entry { appearance: none; text-align: left; font: inherit; color: var(--ui-text); background: transparent; border: 0; border-radius: var(--ui-btn-radius); padding: 6px 10px; cursor: pointer; }
.vne-ui-entry:hover, .vne-ui-entry.on { background: var(--ui-btn-hover); }
.vne-ui-entry:disabled { color: var(--ui-muted); cursor: default; background: transparent; }
.vne-ui-codex .view { overflow: auto; line-height: 1.65; }
.vne-ui-codex .view .title { font-size: 1.5em; font-weight: 700; margin-bottom: 12px; }
.vne-ui-codex .view img { max-width: 100%; max-height: 40%; border-radius: var(--ui-radius); margin-bottom: 12px; display: block; }
.vne-ui-codex .view p { margin: 0 0 .8em; }
.vne-ui-extras { display: flex; flex-direction: column; align-items: center; min-height: 0; font-size: var(--ui-size); }
.vne-ui-extras .vne-btn { font-family: var(--ui-font); background: var(--ui-btn-bg); border-color: var(--ui-btn-border); color: var(--ui-btn-text); border-radius: var(--ui-btn-radius); }
.vne-ui-extras .vne-btn.on { background: var(--ui-accent); color: #000; }
.vne-term { text-decoration: underline; text-decoration-style: dotted; text-underline-offset: 3px; cursor: help; }
.vne-codex-pop { position: absolute; left: 50%; top: 14%; transform: translateX(-50%); width: min(62%, 820px); max-height: 60%; overflow: auto; z-index: 35; background: var(--ui-panel, rgba(12,14,26,.94)); border: 1px solid var(--ui-panel-border, rgba(255,255,255,.2)); border-radius: var(--ui-radius, 12px); padding: 22px 26px; font-family: var(--ui-font, system-ui); color: var(--ui-text, #fff); font-size: 19px; line-height: 1.6; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
.vne-codex-pop .title { font-size: 26px; font-weight: 700; margin-bottom: 8px; }
.vne-codex-pop .cat { color: var(--ui-accent, #8ea0ff); font-size: 14px; letter-spacing: .06em; margin-bottom: 6px; }
.vne-codex-pop img { max-width: 40%; float: right; margin: 0 0 10px 16px; border-radius: 8px; }
.vne-codex-pop p { margin: 0 0 .7em; }
.vne-ach-toast { position: absolute; right: 24px; top: 24px; z-index: 45; display: flex; gap: 12px; align-items: center; padding: 12px 18px; border-radius: var(--ui-radius, 12px); background: var(--ui-panel, rgba(12,14,26,.94)); border: 1px solid var(--ui-accent, #8ea0ff); color: var(--ui-text, #fff); font-family: var(--ui-font, system-ui); animation: vne-ach-in .4s ease; box-shadow: 0 12px 40px rgba(0,0,0,.45); }
.vne-ach-toast .icon { width: 44px; height: 44px; border-radius: 8px; background: rgba(0,0,0,.3) center / cover; display: flex; align-items: center; justify-content: center; color: var(--ui-accent, #8ea0ff); font-size: 22px; }
.vne-ach-toast .k { font-size: 13px; color: var(--ui-muted, rgba(255,255,255,.6)); letter-spacing: .06em; }
.vne-ach-toast .n { font-size: 19px; font-weight: 700; }
@keyframes vne-ach-in { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
`;
