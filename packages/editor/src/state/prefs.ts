/**
 * Editor preferences: how the editor looks and behaves on this computer (not saved in projects).
 * Kept in localStorage and applied as CSS variables on the document root.
 */
import { useSyncExternalStore } from 'react';

export type ThemeName =
  | 'dark' | 'blackGold' | 'blackRed' | 'blackBlue' | 'blackViolet' | 'midnight' | 'dim' | 'warm'
  | 'white' | 'ivory' | 'lavender'
  | 'graphite' | 'slate' | 'fog';

/** 2.0: the look of panels: solid colors, or frosted glass over the desktop (macOS app) or a wallpaper. */
export type Appearance = 'solid' | 'glass';
export type GlassBackdrop = 'desktop' | 'aurora' | 'dusk' | 'ocean' | 'ember' | 'mist' | 'image';

export interface EditorPrefs {
  theme: ThemeName;
  /** Custom background color; overrides the theme's when set. */
  background: string | null;
  /** Custom accent color ('' = the theme's). */
  accent: string;
  appearance: Appearance;
  /** Glass: what shows behind the panels. `desktop` is the real desktop (macOS app only). */
  glassBackdrop: GlassBackdrop;
  /** Glass: a picture of the user's own (a data URL, scaled down). */
  glassImage: string | null;
  /** Glass: how see-through panels are (0 = almost solid, 1 = very clear) and how much they blur. */
  glassClarity: number;
  glassBlur: number;
  /** The editor's icon (2.0): a built-in one, or `custom:<id>`. Shown in the editor and on the Dock / taskbar. */
  icon: string;
  /** Icons added by the user (data URLs, 512 px PNG). */
  customIcons: { id: string; name: string; data: string }[];
  /** Text size factor (1 = 13 px body text). */
  fontScale: number;
  /** Whole-interface zoom (1 = 100 %). */
  zoom: number;
  /** Interface font ('' = system). */
  uiFont: string;
  /** Behind the stage on the scene canvas. */
  canvasBackdrop: 'checker' | 'dark' | 'light' | 'custom';
  canvasColor: string;
  reduceMotion: boolean;
  /** Save the project file automatically while editing. */
  autoSave: boolean;
  autoSaveSeconds: number;
  undoLimit: number;
  /** Ease of keyframes made from the inspector, canvas and presets. */
  defaultEase: string;
  /** Timeline clock: seconds (1.25 s) or frames (00:01:08 at the fps below). */
  timeDisplay: 'seconds' | 'frames';
  fps: number;
  snap: boolean;
  /** Draw audio waveforms in timeline media bars. */
  timelineWaveforms: boolean;
  /**
   * Framing guides on the scene canvas (2.2): on/off, and which ones. The frame is the camera's
   * picture (or the page without a camera); the monitor is a small live picture of the camera.
   */
  guides: { on: boolean; frame: boolean; thirds: boolean; safe: boolean; center: boolean; monitor: boolean };
  /** What the AI assistant may do: change the project, or only read it and answer. */
  aiMode: 'edit' | 'read';
  /** 2.3.2: most model rounds in one reply before the assistant pauses (say "continue" to go on). */
  aiMaxSteps: number;
  /** The manuscript (1.5): off hides its panel, button and every link hint (the text stays in the project). */
  manuscript: boolean;
  /** Link hints: the thin bars beside linked paragraphs and the hover cards on nodes and lines. */
  manuscriptHints: boolean;
  /** External tools (1.6): Plugalyzer runs VST3 plugins offline; butler uploads to itch.io. Empty: found on the PATH. */
  plugalyzerPath: string;
  butlerPath: string;
  /** Extra folders searched for .vst3 plugins. */
  vst3Folders: string[];
}

export const DEFAULT_PREFS: EditorPrefs = {
  theme: 'dark', background: null, accent: '', appearance: 'solid', glassBackdrop: 'aurora', glassImage: null, glassClarity: 0.5, glassBlur: 24, icon: 'default', customIcons: [], fontScale: 1, zoom: 1, uiFont: '',
  canvasBackdrop: 'checker', canvasColor: '#2a2d39', reduceMotion: false,
  autoSave: false, autoSaveSeconds: 60, undoLimit: 300, defaultEase: 'easeInOut', timeDisplay: 'seconds', fps: 30, snap: true,
  timelineWaveforms: true, guides: { on: true, frame: true, thirds: true, safe: false, center: false, monitor: true }, aiMode: 'edit', aiMaxSteps: 60, manuscript: true, manuscriptHints: true,
  plugalyzerPath: '', butlerPath: '', vst3Folders: [],
};

export type ThemeFamily = 'black' | 'white' | 'gray';

export interface ThemeDef {
  family: ThemeFamily;
  /** Light themes get dark text, light panels and darker lines. */
  light?: boolean;
  bg: string;
  accent: string;
  label: string;
}

/** 2.0 themes, by family. Older names (midnight, dim, warm) stay in the black family. */
export const THEMES: Record<ThemeName, ThemeDef> = {
  dark: { family: 'black', bg: '#121318', accent: '#7d8bff', label: 'prefs.theme.dark' },
  blackGold: { family: 'black', bg: '#100f0c', accent: '#d8ab4c', label: 'prefs.theme.blackGold' },
  blackRed: { family: 'black', bg: '#120d0e', accent: '#e2525e', label: 'prefs.theme.blackRed' },
  blackBlue: { family: 'black', bg: '#0b0f17', accent: '#4f8dff', label: 'prefs.theme.blackBlue' },
  blackViolet: { family: 'black', bg: '#110d17', accent: '#a77cff', label: 'prefs.theme.blackViolet' },
  midnight: { family: 'black', bg: '#0b0c10', accent: '#7d8bff', label: 'prefs.theme.midnight' },
  dim: { family: 'black', bg: '#1b1d24', accent: '#7d8bff', label: 'prefs.theme.dim' },
  warm: { family: 'black', bg: '#16130f', accent: '#f2a541', label: 'prefs.theme.warm' },
  white: { family: 'white', light: true, bg: '#eef0f4', accent: '#4f5fe0', label: 'prefs.theme.white' },
  ivory: { family: 'white', light: true, bg: '#f1ebdf', accent: '#b5772a', label: 'prefs.theme.ivory' },
  lavender: { family: 'white', light: true, bg: '#eee9f7', accent: '#8a5ad6', label: 'prefs.theme.lavender' },
  graphite: { family: 'gray', bg: '#28292d', accent: '#8fa3c0', label: 'prefs.theme.graphite' },
  slate: { family: 'gray', bg: '#222a36', accent: '#62a6e0', label: 'prefs.theme.slate' },
  fog: { family: 'gray', light: true, bg: '#d6d9df', accent: '#4f6a94', label: 'prefs.theme.fog' },
};

export const THEME_FAMILIES: { id: ThemeFamily; label: string }[] = [
  { id: 'black', label: 'prefs.family.black' },
  { id: 'white', label: 'prefs.family.white' },
  { id: 'gray', label: 'prefs.family.gray' },
];

/** Wallpapers behind glass panels when the desktop does not show through. */
export const GLASS_BACKDROPS: Record<Exclude<GlassBackdrop, 'desktop' | 'image'>, string> = {
  aurora: 'radial-gradient(circle at 18% 22%, #5b4bd6 0, transparent 42%), radial-gradient(circle at 82% 18%, #1f9ad6 0, transparent 40%), radial-gradient(circle at 70% 85%, #c2449b 0, transparent 45%), linear-gradient(135deg, #141629, #1d1433)',
  dusk: 'radial-gradient(circle at 20% 80%, #ff8a5c 0, transparent 45%), radial-gradient(circle at 80% 20%, #7a5cff 0, transparent 45%), linear-gradient(160deg, #2b1d3f, #4a2440)',
  ocean: 'radial-gradient(circle at 25% 25%, #1fb7c9 0, transparent 45%), radial-gradient(circle at 80% 75%, #2a5bd7 0, transparent 50%), linear-gradient(160deg, #0b1d2e, #0f2c44)',
  ember: 'radial-gradient(circle at 30% 70%, #e2525e 0, transparent 45%), radial-gradient(circle at 75% 25%, #d8ab4c 0, transparent 42%), linear-gradient(160deg, #1a0f0f, #2a1612)',
  mist: 'radial-gradient(circle at 20% 25%, #c9d6ff 0, transparent 45%), radial-gradient(circle at 80% 70%, #f3c8e8 0, transparent 45%), linear-gradient(160deg, #e8ebf3, #dfe4ee)',
};

/** Built-in icons (files in the editor's icons/ folder; `default` is icon.png). */
export const BUILTIN_ICONS: { id: string; file: string; label: string }[] = [
  { id: 'default', file: './icon.png', label: 'prefs.icon.default' },
  { id: 'blue', file: './icons/blue.png', label: 'prefs.icon.blue' },
  { id: 'lavender', file: './icons/lavender.png', label: 'prefs.icon.lavender' },
  { id: 'crimson', file: './icons/crimson.png', label: 'prefs.icon.crimson' },
  { id: 'violet', file: './icons/violet.png', label: 'prefs.icon.violet' },
  { id: 'gold', file: './icons/gold.png', label: 'prefs.icon.gold' },
];

/** The image of the chosen icon (falls back to the default). */
export function iconUrl(p: EditorPrefs = prefs): string {
  if (p.icon.startsWith('custom:')) { const c = p.customIcons.find((x) => `custom:${x.id}` === p.icon); if (c) return c.data; }
  return BUILTIN_ICONS.find((x) => x.id === p.icon)?.file || './icon.png';
}

export const ACCENTS = ['#7d8bff', '#4ea8ff', '#2ec4b6', '#3ecf8e', '#f2a541', '#ef6f6c', '#e06bd6', '#b58cff'];

const KEY = 'vne.editor.prefs';
let prefs: EditorPrefs = load();
const listeners = new Set<() => void>();

function load(): EditorPrefs {
  let p: EditorPrefs;
  try { p = { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) }; } catch { p = { ...DEFAULT_PREFS }; }
  if (!THEMES[p.theme]) p.theme = 'dark';
  // Before 2.0 the accent was always set; the old default now means "the theme's accent".
  if (p.accent === '#7d8bff') p.accent = '';
  if (!Array.isArray(p.customIcons)) p.customIcons = [];
  return p;
}

export function getPrefs(): EditorPrefs { return prefs; }

export function setPrefs(patch: Partial<EditorPrefs>): void {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
  applyPrefs(prefs);
  for (const l of listeners) l();
}

export function resetPrefs(): void { setPrefs({ ...DEFAULT_PREFS }); }

export function usePrefs(): EditorPrefs {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => prefs);
}

/* ------------------------------------------------------------------ */
/* Colors                                                               */
/* ------------------------------------------------------------------ */

function parseHex(c: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** Mix toward white (amount > 0) or black (amount < 0). */
function shade(c: string, amount: number): string {
  const rgb = parseHex(c) || [18, 19, 24];
  const target = amount >= 0 ? 255 : 0;
  const a = Math.abs(amount);
  return hex(rgb[0] + (target - rgb[0]) * a, rgb[1] + (target - rgb[1]) * a, rgb[2] + (target - rgb[2]) * a);
}
const rgba = (c: string, a: number) => { const rgb = parseHex(c) || [125, 139, 255]; return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`; };
export const luminance = (c: string) => { const rgb = parseHex(c) || [0, 0, 0]; return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255; };

const mix = (a: string, b: string, t: number) => { const x = parseHex(a) || [0, 0, 0], y = parseHex(b) || [0, 0, 0]; return hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };

/** Every color variable of a theme (and a custom background / accent). */
export function themeVars(p: EditorPrefs): Record<string, string> {
  const th = THEMES[p.theme] || THEMES.dark;
  const bg = p.background && parseHex(p.background) ? p.background : th.bg;
  const accent = p.accent && parseHex(p.accent) ? p.accent : th.accent;
  const light = p.background ? luminance(bg) > 0.35 : !!th.light;
  const v: Record<string, string> = {};
  if (!light) {
    Object.assign(v, {
      '--bg': bg, '--bg-2': shade(bg, 0.025), '--panel': shade(bg, 0.045), '--panel-2': shade(bg, 0.07), '--panel-3': shade(bg, 0.1),
      '--line': shade(bg, 0.09), '--line-2': shade(bg, 0.15), '--line-3': shade(bg, 0.22),
      '--text': mix('#e4e6ef', accent, 0.04), '--text-2': '#b7bbcb', '--muted': '#858aa0', '--fg-rgb': '255, 255, 255',
      '--ok': '#3ecf8e', '--warn': '#f2c14e', '--err': '#ef5f6b',
      '--scroll': shade(bg, 0.17), '--scroll-hover': shade(bg, 0.25),
      '--graph-bg': shade(bg, 0.005), '--graph-dot': shade(bg, 0.1), '--node-bg': shade(bg, 0.06),
      '--float-bg': rgba(shade(bg, 0.06), 0.92), '--popover': shade(bg, 0.075), '--shadow': '0 10px 34px rgba(0, 0, 0, 0.45)',
      '--expr-bg': mix(shade(bg, 0.1), accent, 0.06), '--expr-line': mix(shade(bg, 0.18), accent, 0.08),
    });
  } else {
    Object.assign(v, {
      '--bg': bg, '--bg-2': shade(bg, -0.02), '--panel': mix(bg, '#ffffff', 0.55), '--panel-2': mix(bg, '#ffffff', 0.25), '--panel-3': shade(bg, -0.05),
      '--line': shade(bg, -0.08), '--line-2': shade(bg, -0.14), '--line-3': shade(bg, -0.22),
      '--text': '#1b1d25', '--text-2': '#3d4151', '--muted': '#6a6f82', '--fg-rgb': '20, 22, 32',
      '--ok': '#17945e', '--warn': '#b07a12', '--err': '#cf3c4a',
      '--scroll': shade(bg, -0.18), '--scroll-hover': shade(bg, -0.28),
      '--graph-bg': shade(bg, -0.015), '--graph-dot': shade(bg, -0.12), '--node-bg': mix(bg, '#ffffff', 0.7),
      '--float-bg': rgba(mix(bg, '#ffffff', 0.6), 0.94), '--popover': mix(bg, '#ffffff', 0.75), '--shadow': '0 10px 30px rgba(30, 32, 48, 0.18)',
      '--expr-bg': mix(bg, '#ffffff', 0.4), '--expr-line': shade(bg, -0.14),
    });
  }
  Object.assign(v, { '--accent': accent, '--accent-2': shade(accent, light ? -0.1 : -0.15), '--accent-soft': rgba(accent, light ? 0.14 : 0.16), '--accent-rgb': (parseHex(accent) || [125, 139, 255]).join(', '), '--on-accent': luminance(shade(accent, light ? -0.1 : -0.15)) > 0.55 ? '#17140d' : '#ffffff' });
  return v;
}

/** Whether the chosen theme is a light one. */
export function isLight(p: EditorPrefs = prefs): boolean {
  const th = THEMES[p.theme] || THEMES.dark;
  return p.background && parseHex(p.background) ? luminance(p.background) > 0.35 : !!th.light;
}

/** Glass (2.0): panels become see-through over the desktop (macOS app) or a wallpaper. */
function applyGlass(p: EditorPrefs, vars: Record<string, string>): void {
  const root = document.documentElement;
  const glass = p.appearance === 'glass';
  root.classList.toggle('glass', glass);
  const desktop = glass && p.glassBackdrop === 'desktop' && !!window.vneHost?.setVibrancy;
  root.classList.toggle('glass-desktop', desktop);
  window.vneHost?.setVibrancy?.(desktop ? (isLight(p) ? 'light' : 'dark') : null).catch?.(() => {});
  if (!glass) { root.style.removeProperty('--glass-wall'); return; }
  const k = Math.max(0, Math.min(1, p.glassClarity ?? 0.5));
  // The more clear, the less of each panel color is kept.
  const keep = (a: number) => String(Math.max(0.12, Math.min(0.95, a - k * 0.5)));
  // The surfaces keep their color but let the backdrop through; floating things stay more solid.
  for (const [name, a] of [['bg', 0.35], ['bg-2', 0.5], ['panel', 0.62], ['panel-2', 0.66], ['panel-3', 0.72], ['node-bg', 0.8], ['graph-bg', 0.3], ['popover', 1.05], ['float-bg', 0.95]] as const) {
    const c = parseHex(vars[`--${name}`]) || (/rgba?\(([^)]+)\)/.exec(vars[`--${name}`] || '')?.[1].split(',').slice(0, 3).map(Number) as any) || [20, 20, 24];
    root.style.setProperty(`--${name}`, `rgba(${c.join(', ')}, ${keep(a)})`);
  }
  root.style.setProperty('--glass-blur', `${Math.max(0, Math.min(60, p.glassBlur ?? 24))}px`);
  const wall = p.glassBackdrop === 'image' && p.glassImage ? `center / cover no-repeat url("${p.glassImage}")`
    : desktop ? 'transparent'
    : GLASS_BACKDROPS[(p.glassBackdrop in GLASS_BACKDROPS ? p.glassBackdrop : (isLight(p) ? 'mist' : 'aurora')) as keyof typeof GLASS_BACKDROPS];
  root.style.setProperty('--glass-wall', wall);
}

/** The chosen icon in the page (favicon, brand, home) and on the Dock / taskbar. */
let lastIcon = '';
function applyIcon(p: EditorPrefs): void {
  const url = iconUrl(p);
  document.documentElement.style.setProperty('--app-icon', `url("${url}")`);
  for (const l of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'))) l.href = url;
  if (url === lastIcon) return;
  lastIcon = url;
  if (!window.vneHost?.setAppIcon) return;
  if (p.icon === 'default') { window.vneHost.setAppIcon(null).catch(() => {}); return; }
  // The Dock wants a PNG; built-in icons are files, custom ones are data URLs already.
  (url.startsWith('data:') ? Promise.resolve(url) : fetch(url).then((r) => r.blob()).then((b) => new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(b); })))
    .then((data) => window.vneHost!.setAppIcon!(data)).catch(() => {});
}

/** Write the preferences into CSS variables (and the window zoom on desktop). */
export function applyPrefs(p: EditorPrefs = prefs): void {
  const root = document.documentElement;
  const light = isLight(p);
  const vars: Record<string, string> = {
    ...themeVars(p),
    '--fs': String(Math.max(0.8, Math.min(1.4, p.fontScale || 1))),
    '--canvas-backdrop': p.canvasBackdrop === 'dark' ? '#0d0e12' : p.canvasBackdrop === 'light' ? '#d9dbe3' : p.canvasBackdrop === 'custom' ? p.canvasColor : '',
  };
  for (const [k, v] of Object.entries(vars)) { if (v) root.style.setProperty(k, v); else root.style.removeProperty(k); }
  if (p.uiFont) root.style.setProperty('--font', `${p.uiFont}, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`);
  else root.style.removeProperty('--font');
  root.classList.toggle('reduce-motion', !!p.reduceMotion);
  root.classList.toggle('canvas-backdrop-custom', p.canvasBackdrop !== 'checker');
  root.classList.toggle('light', light);
  root.dataset.theme = p.theme;
  root.style.colorScheme = light ? 'light' : 'dark';
  applyGlass(p, vars);
  applyIcon(p);
  const z = Math.max(0.7, Math.min(1.6, p.zoom || 1));
  if (window.vneHost?.setZoom) { window.vneHost.setZoom(z).catch(() => {}); (root.style as any).zoom = ''; }
  else (root.style as any).zoom = z === 1 ? '' : String(z);
}
