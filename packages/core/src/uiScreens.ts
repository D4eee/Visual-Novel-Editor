/**
 * System screens (1.6): the title screen, save/load, settings, backlog, menu, confirm box,
 * Extras, codex and inventory, designed like pages. A project without `ui` (or without a screen
 * of some kind) keeps the built-in screens; a theme restyles both. Presets build a whole set of
 * screens in one style, to be changed afterwards.
 */
import type { Id, Project } from './types';
import { newId } from './util';

export type UIScreenKind = 'title' | 'menu' | 'save' | 'load' | 'settings' | 'log' | 'confirm' | 'extras' | 'codex' | 'inventory' | 'achievements';

export const UI_SCREEN_KINDS: UIScreenKind[] = ['title', 'menu', 'save', 'load', 'settings', 'log', 'confirm', 'extras', 'codex', 'inventory', 'achievements'];

export type UIElementType = 'panel' | 'text' | 'image' | 'button' | 'saveSlots' | 'settings' | 'backlog' | 'inventory' | 'extras' | 'codex' | 'achievements';

/** What a button does. */
export type UIAction =
  | 'start' | 'continue' | 'load' | 'save' | 'settings' | 'log' | 'extras' | 'codex' | 'inventory' | 'achievements'
  | 'menu' | 'title' | 'back' | 'resume' | 'quit' | 'quickSave' | 'quickLoad' | 'yes' | 'no' | 'none';

export const UI_ACTIONS: UIAction[] = ['start', 'continue', 'load', 'save', 'settings', 'log', 'extras', 'codex', 'inventory', 'achievements', 'menu', 'title', 'back', 'resume', 'quit', 'quickSave', 'quickLoad', 'yes', 'no', 'none'];

export interface UIElement {
  id: Id;
  type: UIElementType;
  name?: string;
  x: number; y: number; w: number; h: number;
  props: Record<string, any>;
  hidden?: boolean;
}

export interface UIScreen {
  kind: UIScreenKind;
  /** Behind everything: a color (with alpha over the game), an image, and darkening of the image. */
  background: { color: string; assetId?: Id | null; dim?: number; blur?: boolean };
  /** Title screen only: music while it shows. */
  musicAssetId?: Id | null;
  elements: UIElement[];
}

export interface UITheme {
  /** CSS font family ('' = the project's text box font). */
  font: string;
  text: string;
  muted: string;
  accent: string;
  panel: string;
  panelBorder: string;
  radius: number;
  button: { bg: string; text: string; border: string; hover: string; radius: number; size: number };
  /** Backdrop of built-in screens. */
  overlay: string;
  /** Title of built-in screens (px). */
  heading: number;
}

export interface ProjectUI {
  /** The preset the screens came from (informational). */
  preset?: string;
  theme: UITheme;
  screens: Partial<Record<UIScreenKind, UIScreen>>;
}

/** Items the settings element can show, in order. Bus ids of the mixer may be added too. */
export const UI_SETTING_ITEMS = ['textSpeed', 'autoDelay', 'master', 'bgm', 'sfx', 'voice', 'ambient', 'skipUnread', 'autoWaitVoice', 'language', 'fullscreen'];

/* ------------------------------------------------------------------ element properties (for the inspector) */

export type UIPropType = 'text' | 'longtext' | 'number' | 'color' | 'asset' | 'select' | 'toggle' | 'items';
export interface UIPropDef { key: string; type: UIPropType; label: string; options?: string[]; min?: number; max?: number; step?: number; default?: any }

const fit = ['cover', 'contain', 'stretch'];
export const UI_ELEMENT_PROPS: Record<UIElementType, UIPropDef[]> = {
  panel: [
    { key: 'color', type: 'color', label: 'ui.p.color', default: 'rgba(10,12,22,0.82)' },
    { key: 'border', type: 'color', label: 'ui.p.border', default: 'rgba(255,255,255,0.14)' },
    { key: 'borderWidth', type: 'number', label: 'ui.p.borderWidth', min: 0, max: 20, default: 1 },
    { key: 'radius', type: 'number', label: 'ui.p.radius', min: 0, max: 200, default: 12 },
    { key: 'assetId', type: 'asset', label: 'ui.p.image', default: null },
    { key: 'fit', type: 'select', label: 'ui.p.fit', options: fit, default: 'cover' },
    { key: 'opacity', type: 'number', label: 'ui.p.opacity', min: 0, max: 1, step: 0.05, default: 1 },
  ],
  text: [
    { key: 'text', type: 'longtext', label: 'ui.p.text', default: '{title}' },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 8, max: 240, default: 32 },
    { key: 'color', type: 'color', label: 'ui.p.color', default: '' },
    { key: 'align', type: 'select', label: 'ui.p.align', options: ['left', 'center', 'right'], default: 'center' },
    { key: 'weight', type: 'select', label: 'ui.p.weight', options: ['normal', 'bold'], default: 'bold' },
    { key: 'font', type: 'text', label: 'ui.p.font', default: '' },
    { key: 'shadow', type: 'toggle', label: 'ui.p.shadow', default: true },
  ],
  image: [
    { key: 'assetId', type: 'asset', label: 'ui.p.image', default: null },
    { key: 'fit', type: 'select', label: 'ui.p.fit', options: fit, default: 'contain' },
    { key: 'radius', type: 'number', label: 'ui.p.radius', min: 0, max: 200, default: 0 },
    { key: 'opacity', type: 'number', label: 'ui.p.opacity', min: 0, max: 1, step: 0.05, default: 1 },
  ],
  button: [
    { key: 'label', type: 'text', label: 'ui.p.label', default: 'Button' },
    { key: 'action', type: 'select', label: 'ui.p.action', options: UI_ACTIONS, default: 'back' },
    { key: 'style', type: 'select', label: 'ui.p.style', options: ['theme', 'ghost', 'text'], default: 'theme' },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 8, max: 120, default: 0 },
    { key: 'align', type: 'select', label: 'ui.p.align', options: ['left', 'center', 'right'], default: 'center' },
    { key: 'color', type: 'color', label: 'ui.p.textColor', default: '' },
    { key: 'bg', type: 'color', label: 'ui.p.bg', default: '' },
  ],
  saveSlots: [
    { key: 'columns', type: 'number', label: 'ui.p.columns', min: 1, max: 6, default: 3 },
    { key: 'rows', type: 'number', label: 'ui.p.rows', min: 1, max: 6, default: 3 },
    { key: 'pages', type: 'number', label: 'ui.p.pages', min: 1, max: 20, default: 3 },
    { key: 'thumbs', type: 'toggle', label: 'ui.p.thumbs', default: true },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 8, max: 48, default: 16 },
  ],
  settings: [
    { key: 'items', type: 'items', label: 'ui.p.items', default: UI_SETTING_ITEMS },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 20 },
    { key: 'labelWidth', type: 'number', label: 'ui.p.labelWidth', min: 60, max: 600, default: 240 },
    { key: 'columns', type: 'number', label: 'ui.p.columns', min: 1, max: 2, default: 1 },
  ],
  backlog: [
    { key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 20 },
    { key: 'nameColor', type: 'color', label: 'ui.p.nameColor', default: '' },
  ],
  inventory: [
    { key: 'columns', type: 'number', label: 'ui.p.columns', min: 1, max: 12, default: 6 },
    { key: 'slot', type: 'number', label: 'ui.p.slot', min: 32, max: 256, default: 96 },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 18 },
  ],
  extras: [{ key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 18 }],
  codex: [
    { key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 19 },
    { key: 'listWidth', type: 'number', label: 'ui.p.listWidth', min: 120, max: 800, default: 320 },
  ],
  achievements: [
    { key: 'columns', type: 'number', label: 'ui.p.columns', min: 1, max: 4, default: 2 },
    { key: 'size', type: 'number', label: 'ui.p.size', min: 10, max: 48, default: 18 },
  ],
};

/** Element types each screen offers in its "Add" menu (special content first). */
export function elementTypesFor(kind: UIScreenKind): UIElementType[] {
  const special: Partial<Record<UIScreenKind, UIElementType>> = { save: 'saveSlots', load: 'saveSlots', settings: 'settings', log: 'backlog', inventory: 'inventory', extras: 'extras', codex: 'codex', achievements: 'achievements' };
  const s = special[kind];
  return [...(s ? [s] : []), 'button', 'text', 'panel', 'image'];
}

export function defaultProps(type: UIElementType): Record<string, any> {
  const out: Record<string, any> = {};
  for (const d of UI_ELEMENT_PROPS[type]) out[d.key] = Array.isArray(d.default) ? [...d.default] : d.default;
  return out;
}

/* ------------------------------------------------------------------ themes and presets */

export const DEFAULT_THEME: UITheme = {
  font: '', text: '#ffffff', muted: 'rgba(255,255,255,0.62)', accent: '#8ea0ff', panel: 'rgba(12,14,26,0.84)', panelBorder: 'rgba(255,255,255,0.14)', radius: 12,
  button: { bg: 'rgba(255,255,255,0.08)', text: '#ffffff', border: 'rgba(255,255,255,0.22)', hover: 'rgba(255,255,255,0.18)', radius: 10, size: 22 },
  overlay: 'rgba(8,9,16,0.86)', heading: 40,
};

export interface UIPreset { id: string; theme: UITheme; /** Background of full screens (title gets an image when the project has one). */ bg: string }

export const UI_PRESETS: UIPreset[] = [
  { id: 'minimal', bg: 'rgba(10,11,18,0.88)', theme: DEFAULT_THEME },
  {
    id: 'classic', bg: 'rgba(30,20,12,0.9)',
    theme: {
      font: 'Georgia, "Songti SC", "STSong", serif', text: '#f6ead2', muted: 'rgba(246,234,210,0.62)', accent: '#d9b46a', panel: 'rgba(48,32,18,0.88)', panelBorder: 'rgba(217,180,106,0.55)', radius: 4,
      button: { bg: 'rgba(60,40,20,0.7)', text: '#f6ead2', border: 'rgba(217,180,106,0.7)', hover: 'rgba(120,84,40,0.8)', radius: 2, size: 23 },
      overlay: 'rgba(24,16,8,0.9)', heading: 44,
    },
  },
  {
    id: 'scifi', bg: 'rgba(2,10,18,0.9)',
    theme: {
      font: '"Orbitron", "Rajdhani", "Segoe UI", system-ui, sans-serif', text: '#d8fbff', muted: 'rgba(160,230,240,0.6)', accent: '#38e1ff', panel: 'rgba(4,20,32,0.82)', panelBorder: 'rgba(56,225,255,0.6)', radius: 0,
      button: { bg: 'rgba(0,40,60,0.55)', text: '#d8fbff', border: 'rgba(56,225,255,0.75)', hover: 'rgba(56,225,255,0.25)', radius: 0, size: 21 },
      overlay: 'rgba(0,8,16,0.9)', heading: 38,
    },
  },
  {
    id: 'pixel', bg: 'rgba(20,16,36,0.94)',
    theme: {
      font: '"Press Start 2P", "Courier New", ui-monospace, monospace', text: '#fff8e1', muted: 'rgba(255,248,225,0.6)', accent: '#ffcc33', panel: '#2a2142', panelBorder: '#fff8e1', radius: 0,
      button: { bg: '#3d2f63', text: '#fff8e1', border: '#fff8e1', hover: '#5a4590', radius: 0, size: 18 },
      overlay: 'rgba(20,16,36,0.94)', heading: 30,
    },
  },
];

const eid = (kind: string) => newId(`uie_${kind}`);

function el(kind: string, type: UIElementType, x: number, y: number, w: number, h: number, props: Record<string, any> = {}, name?: string): UIElement {
  return { id: eid(kind), type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), props: { ...defaultProps(type), ...props }, ...(name ? { name } : {}) };
}

/**
 * Labels are stored as text in the screen (players' language follows the game's translations);
 * `labels(key)` gives the preset's labels in the editor's language.
 */
export function presetScreen(presetId: string, kind: UIScreenKind, W: number, H: number, labels: (key: string) => string): UIScreen {
  const p = UI_PRESETS.find((x) => x.id === presetId) || UI_PRESETS[0];
  const th = p.theme;
  const L = labels;
  const bw = Math.round(W * 0.24), bh = Math.round(th.button.size * 2.4);
  const heading = (text: string) => el(kind, 'text', W * 0.08, H * 0.06, W * 0.6, th.heading * 1.6, { text, size: th.heading, align: presetId === 'minimal' ? 'left' : 'center', weight: 'bold', shadow: false });
  const center = presetId !== 'minimal';
  const head = (text: string) => { const h = heading(text); if (center) { h.x = Math.round(W * 0.2); h.w = Math.round(W * 0.6); } return h; };
  const back = (action: UIAction = 'back') => el(kind, 'button', W - W * 0.04 - W * 0.12, H * 0.06, W * 0.12, bh * 0.8, { label: L(action === 'no' ? 'rt.no' : 'rt.close'), action, style: presetId === 'minimal' ? 'ghost' : 'theme', size: Math.round(th.button.size * 0.8) });
  const frame = (x: number, y: number, w: number, h: number) => el(kind, 'panel', x, y, w, h, { color: th.panel, border: th.panelBorder, borderWidth: presetId === 'pixel' ? 4 : presetId === 'classic' ? 2 : 1, radius: th.radius });
  const bodyY = H * 0.2, bodyH = H * 0.72;
  const screen = (elements: UIElement[], color = p.bg): UIScreen => ({ kind, background: { color, assetId: null, dim: 0, blur: presetId !== 'pixel' }, elements });
  switch (kind) {
    case 'title': {
      const titleText = el(kind, 'text', W * 0.1, H * (presetId === 'minimal' ? 0.18 : 0.16), W * 0.8, H * 0.2, { text: '{title}', size: Math.round(H * (presetId === 'pixel' ? 0.07 : 0.1)), align: presetId === 'minimal' ? 'left' : 'center', weight: 'bold', shadow: true });
      if (presetId === 'minimal') { titleText.x = Math.round(W * 0.08); }
      const acts: [UIAction, string][] = [['start', 'rt.start'], ['continue', 'rt.continue'], ['load', 'rt.load'], ['extras', 'rt.extras'], ['codex', 'rt.codex'], ['achievements', 'rt.achievements'], ['settings', 'rt.settings'], ['quit', 'rt.quit']];
      const x = presetId === 'minimal' ? W * 0.08 : (W - bw) / 2;
      const y0 = H * (presetId === 'minimal' ? 0.46 : 0.44);
      // Fit every button above the bottom edge (buttons that can't be used are hidden in the game and the rest close up).
      const gap = Math.min(bh + Math.round(H * 0.012), (H * 0.95 - y0) / acts.length);
      const bt = Math.min(bh, Math.round(gap * 0.86));
      const buttons = acts.map(([a, k], i) => el(kind, 'button', x, y0 + i * gap, bw, bt, { label: L(k), action: a, style: presetId === 'minimal' ? 'text' : 'theme', align: presetId === 'minimal' ? 'left' : 'center' }, L(k)));
      return { kind, background: { color: presetId === 'minimal' ? '#0c0d16' : p.bg.replace(/[\d.]+\)$/, '1)'), assetId: null, dim: 0.25 }, musicAssetId: null, elements: [titleText, ...buttons] };
    }
    case 'menu': {
      const fw = bw + W * 0.08, items: [UIAction, string][] = [['resume', 'rt.resume'], ['save', 'rt.save'], ['load', 'rt.load'], ['settings', 'rt.settings'], ['log', 'rt.log'], ['title', 'rt.title'], ['quit', 'rt.quit']];
      const fh = items.length * (bh + 12) + H * 0.16;
      const fx = (W - fw) / 2, fy = (H - fh) / 2;
      return screen([frame(fx, fy, fw, fh), el(kind, 'text', fx, fy + H * 0.025, fw, th.heading * 1.4, { text: L('rt.menu'), size: Math.round(th.heading * 0.8) }),
        ...items.map(([a, k], i) => el(kind, 'button', fx + W * 0.04, fy + H * 0.12 + i * (bh + 12), bw, bh, { label: L(k), action: a }, L(k)))]);
    }
    case 'save': case 'load':
      return screen([head(L(kind === 'save' ? 'rt.save' : 'rt.load')), back(), frame(W * 0.06, bodyY, W * 0.88, bodyH), el(kind, 'saveSlots', W * 0.08, bodyY + H * 0.03, W * 0.84, bodyH - H * 0.06, { size: Math.max(12, Math.round(th.button.size * 0.7)) })]);
    case 'settings':
      return screen([head(L('rt.settings')), back(), frame(W * 0.18, bodyY, W * 0.64, bodyH), el(kind, 'settings', W * 0.21, bodyY + H * 0.04, W * 0.58, bodyH - H * 0.08, { size: Math.round(th.button.size * 0.9) })]);
    case 'log':
      return screen([head(L('rt.log')), back(), frame(W * 0.12, bodyY, W * 0.76, bodyH), el(kind, 'backlog', W * 0.15, bodyY + H * 0.03, W * 0.7, bodyH - H * 0.06, { size: Math.round(th.button.size * 0.9), nameColor: th.accent })]);
    case 'confirm': {
      const fw = W * 0.46, fh = H * 0.3, fx = (W - fw) / 2, fy = (H - fh) / 2;
      return screen([frame(fx, fy, fw, fh), el(kind, 'text', fx + W * 0.02, fy + fh * 0.15, fw - W * 0.04, fh * 0.35, { text: '{message}', size: Math.round(th.button.size * 1.1), weight: 'normal', shadow: false }),
        el(kind, 'button', fx + fw / 2 - bw * 0.6 - 10, fy + fh * 0.6, bw * 0.6, bh, { label: L('rt.yes'), action: 'yes' }, L('rt.yes')),
        el(kind, 'button', fx + fw / 2 + 10, fy + fh * 0.6, bw * 0.6, bh, { label: L('rt.no'), action: 'no' }, L('rt.no'))], 'rgba(0,0,0,0.55)');
    }
    case 'extras':
      return screen([head(L('rt.extras')), back(), el(kind, 'extras', W * 0.06, bodyY - H * 0.02, W * 0.88, bodyH + H * 0.02, { size: Math.round(th.button.size * 0.8) })]);
    case 'codex':
      return screen([head(L('rt.codex')), back(), frame(W * 0.06, bodyY, W * 0.88, bodyH), el(kind, 'codex', W * 0.08, bodyY + H * 0.03, W * 0.84, bodyH - H * 0.06, { size: Math.round(th.button.size * 0.85), listWidth: Math.round(W * 0.24) })]);
    case 'inventory':
      return screen([head(L('rt.inventory')), back(), frame(W * 0.1, bodyY, W * 0.8, bodyH), el(kind, 'inventory', W * 0.13, bodyY + H * 0.04, W * 0.74, bodyH - H * 0.08, { slot: Math.round(H * 0.13), columns: 6 })]);
    case 'achievements':
      return screen([head(L('rt.achievements')), back(), frame(W * 0.1, bodyY, W * 0.8, bodyH), el(kind, 'achievements', W * 0.13, bodyY + H * 0.04, W * 0.74, bodyH - H * 0.08, { size: Math.round(th.button.size * 0.8) })]);
  }
}

/** A whole set of screens in one preset style. */
export function buildPreset(presetId: string, p: Project, labels: (key: string) => string, kinds: UIScreenKind[] = UI_SCREEN_KINDS): ProjectUI {
  const { width: W, height: H } = p.settings.resolution;
  const pr = UI_PRESETS.find((x) => x.id === presetId) || UI_PRESETS[0];
  const screens: Partial<Record<UIScreenKind, UIScreen>> = {};
  for (const k of kinds) screens[k] = presetScreen(pr.id, k, W, H, labels);
  // The title screen keeps the project's title image and music.
  if (screens.title) {
    screens.title.background.assetId = p.settings.titleScreen.backgroundAssetId || null;
    screens.title.musicAssetId = p.settings.titleScreen.musicAssetId || null;
  }
  return { preset: pr.id, theme: JSON.parse(JSON.stringify(pr.theme)), screens };
}

export function uiOf(p: Project): ProjectUI | null {
  const u = (p as any).ui as ProjectUI | undefined;
  return u && u.theme && u.screens ? u : null;
}

export function themeOf(p: Project): UITheme {
  const u = uiOf(p);
  return u ? { ...DEFAULT_THEME, ...u.theme, button: { ...DEFAULT_THEME.button, ...(u.theme.button || {}) } } : DEFAULT_THEME;
}

export function customScreen(p: Project, kind: UIScreenKind): UIScreen | null {
  return uiOf(p)?.screens?.[kind] || null;
}

/** CSS variables for a theme (the runtime and the editor's preview both use them). */
export function themeVars(t: UITheme, fallbackFont: string): Record<string, string> {
  return {
    '--ui-font': t.font || fallbackFont, '--ui-text': t.text, '--ui-muted': t.muted, '--ui-accent': t.accent, '--ui-panel': t.panel, '--ui-panel-border': t.panelBorder,
    '--ui-radius': `${t.radius}px`, '--ui-btn-bg': t.button.bg, '--ui-btn-text': t.button.text, '--ui-btn-border': t.button.border, '--ui-btn-hover': t.button.hover,
    '--ui-btn-radius': `${t.button.radius}px`, '--ui-btn-size': `${t.button.size}px`, '--ui-overlay': t.overlay, '--ui-heading': `${t.heading}px`,
  };
}

/** Asset ids the screens use (the exporter keeps them). */
export function uiAssetIds(p: Project): Id[] {
  const out = new Set<Id>();
  const u = uiOf(p);
  if (!u) return [];
  for (const s of Object.values(u.screens)) {
    if (!s) continue;
    if (s.background.assetId) out.add(s.background.assetId);
    if (s.musicAssetId) out.add(s.musicAssetId);
    for (const e of s.elements) if (typeof e.props.assetId === 'string' && e.props.assetId) out.add(e.props.assetId);
  }
  return [...out];
}

/** Give a copied set of screens fresh element ids. */
export function reidentify(ui: ProjectUI): ProjectUI {
  const c: ProjectUI = JSON.parse(JSON.stringify(ui));
  for (const [k, s] of Object.entries(c.screens)) if (s) for (const e of s.elements) e.id = eid(k);
  return c;
}
