import { projectLanguages, languageName, extrasOf, extrasHaveContent, galleryAssets, musicAssets, replayScenes, endingNodes, customScreen, themeOf, themeVars, uiOf, presetScreen, codexOf, achievementsOf, mixerOf } from '@vne/core';
import type { EndingData, StoryNode, UIScreenKind, UIScreen, UIAction } from '@vne/core';
import { renderScreen, type UIRenderCtx, type SettingView } from './uiRender';
import type { GameRuntime } from './game';
import { sceneLinks, sceneTitle } from './unlocks';

type Screen = 'save' | 'load' | 'log' | 'settings' | 'menu' | 'confirm' | 'extras' | 'codex' | 'inventory' | 'achievements';
export type ExtrasTab = 'gallery' | 'music' | 'replay' | 'endings' | 'map';

/** Title screen, quick menu and system screens (save/load, backlog, settings). */
export class SystemUI {
  private quick: HTMLDivElement;
  private screen: HTMLDivElement | null = null;
  private title: HTMLDivElement | null = null;
  private ending: HTMLDivElement | null = null;
  private current: Screen | null = null;
  private t: (k: string, p?: any) => string;

  constructor(private rt: GameRuntime) {
    this.t = rt.i18n.t;
    this.quick = document.createElement('div');
    this.quick.className = 'vne-quick';
    this.quick.addEventListener('pointerdown', (e) => e.stopPropagation());
    rt.stage.overlay.append(this.quick);
    // The project's UI theme restyles the built-in screens too.
    if (uiOf(rt.project)) for (const [k, v] of Object.entries(themeVars(themeOf(rt.project), ''))) if (v) rt.stage.overlay.style.setProperty(k, v);
    rt.stage.overlay.style.removeProperty('--ui-font');
    if (themeOf(rt.project).font && uiOf(rt.project)) rt.stage.overlay.style.setProperty('--ui-font', themeOf(rt.project).font);
    this.refreshQuick();
    rt.i18n.subscribe(() => { this.refreshQuick(); if (this.current) this.open(this.current); if (this.title) this.showTitle(); });
  }

  get isOpen(): boolean {
    return !!this.screen || !!this.title || !!this.ending;
  }

  get titleVisible(): boolean {
    return !!this.title;
  }

  /** Menus pause the game clock; the ending card does not. */
  get blocksGame(): boolean {
    return !!this.screen;
  }

  refreshQuick(): void {
    const rt = this.rt;
    this.quick.textContent = '';
    const add = (label: string, fn: () => void, on = false) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (on) b.classList.add('on');
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      this.quick.append(b);
    };
    if (rt.replaying) {
      add(this.t('rt.endReplay'), () => { rt.toTitle(); this.open('extras', 'replay'); });
      add(this.t('rt.log'), () => this.open('log'));
      add(this.t('rt.auto'), () => { rt.autoMode = !rt.autoMode; if (rt.autoMode) rt.scene?.advance(); this.refreshQuick(); }, rt.autoMode);
      add(this.t('rt.skip'), () => { rt.skipMode = !rt.skipMode; if (rt.skipMode) rt.scene?.advance(); this.refreshQuick(); }, rt.skipMode);
      this.quick.style.display = this.title ? 'none' : 'flex';
      return;
    }
    if (rt.opts.mode === 'game') {
      add(this.t('rt.save'), () => this.open('save'));
      add(this.t('rt.load'), () => this.open('load'));
      add(this.t('rt.qsave'), () => rt.quickSave());
      add(this.t('rt.qload'), () => rt.quickLoad());
    }
    add(this.t('rt.log'), () => this.open('log'));
    add(this.t('rt.auto'), () => { rt.autoMode = !rt.autoMode; if (rt.autoMode) rt.scene?.advance(); this.refreshQuick(); }, rt.autoMode);
    add(this.t('rt.skip'), () => { rt.skipMode = !rt.skipMode; if (rt.skipMode) rt.scene?.advance(); this.refreshQuick(); }, rt.skipMode);
    add(this.t('rt.settings'), () => this.open('settings'));
    if (rt.opts.mode === 'game') add(this.t('rt.menu'), () => this.open('menu'));
    this.quick.style.display = this.title ? 'none' : 'flex';
  }

  toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'vne-toast';
    el.textContent = msg;
    this.rt.stage.overlay.append(el);
    setTimeout(() => el.remove(), 1800);
  }

  closeAll(): void {
    this.screen?.remove();
    this.screen = null;
    this.current = null;
  }

  private makeScreen(title: string): HTMLDivElement {
    this.closeAll();
    const s = document.createElement('div');
    s.className = 'vne-screen';
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    const h = document.createElement('h2');
    h.textContent = title;
    const close = this.button(this.t('rt.close'), () => this.closeAll(), 'small vne-close');
    s.append(h, close);
    this.rt.stage.overlay.append(s);
    this.screen = s;
    return s;
  }

  private button(label: string, fn: () => void, extra = ''): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `vne-btn ${extra}`;
    b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  open(which: Screen, sub?: ExtrasTab): void {
    const rt = this.rt;
    // Screens designed in the editor (1.6); codex, inventory and achievements always use a designed layout.
    const designed = which !== 'confirm' ? customScreen(rt.project, which as UIScreenKind) : null;
    if (designed || which === 'codex' || which === 'inventory' || which === 'achievements') {
      this.openDesigned(which as UIScreenKind, designed || this.fallbackScreen(which as UIScreenKind), { extrasTab: sub });
      return;
    }
    if (which === 'extras') { this.openExtras(sub); this.current = 'extras'; return; }
    if (which === 'save' || which === 'load') {
      const s = this.makeScreen(this.t(which === 'save' ? 'rt.save' : 'rt.load'));
      const grid = document.createElement('div');
      grid.className = 'vne-slots';
      const slots = which === 'load' ? ['auto', 'quick', '1', '2', '3', '4', '5', '6', '7'] : ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
      for (const slot of slots) {
        const data = rt.readSave(slot);
        const b = document.createElement('button');
        b.className = 'vne-slot';
        if (data?.thumb) { const img = document.createElement('img'); img.src = data.thumb; img.alt = ''; b.append(img); }
        else { const e = document.createElement('div'); e.className = 'empty'; e.textContent = this.t('rt.empty'); b.append(e); }
        const label = document.createElement('div');
        label.style.fontWeight = '700';
        label.textContent = slot === 'auto' ? this.t('rt.autosave') : slot === 'quick' ? this.t('rt.quicksave') : this.t('rt.slot', { n: slot });
        const meta = document.createElement('div');
        meta.style.opacity = '0.7';
        meta.style.fontSize = '13px';
        meta.textContent = data ? `${new Date(data.time).toLocaleString()} · ${data.nodeName}` : '';
        b.append(label, meta);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (which === 'save') { if (rt.saveGame(slot)) { this.toast(this.t('rt.saved')); this.open('save'); } }
          else if (data) rt.loadGame(slot);
        });
        if (which === 'load' && !data) b.disabled = true;
        grid.append(b);
      }
      s.append(grid);
    } else if (which === 'log') {
      const s = this.makeScreen(this.t('rt.log'));
      const log = document.createElement('div');
      log.className = 'vne-log';
      if (!rt.backlog.length) log.textContent = this.t('rt.noLog');
      for (const e of rt.backlog) {
        const row = document.createElement('div');
        row.className = 'entry';
        if (e.kind === 'choice') { row.classList.add('pick'); row.textContent = `→ ${e.text}`; }
        else {
          if (e.voice) {
            const v = document.createElement('button');
            v.className = 'vne-voice';
            v.title = this.t('rt.replayVoice');
            v.textContent = '▶';
            v.addEventListener('click', (ev) => { ev.stopPropagation(); rt.playVoice(e.voice!); });
            row.append(v);
          }
          if (e.name) { const w = document.createElement('span'); w.className = 'who'; w.textContent = e.name; row.append(w); }
          row.append(document.createTextNode(stripTags(e.text)));
        }
        log.append(row);
      }
      s.append(log);
      requestAnimationFrame(() => (log.scrollTop = log.scrollHeight));
    } else if (which === 'settings') {
      const s = this.makeScreen(this.t('rt.settings'));
      const grid = document.createElement('div');
      grid.className = 'vne-settings';
      const ps = rt.playerSettings;
      const range = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, fmt?: (v: number) => string) => {
        const l = document.createElement('label');
        l.textContent = label;
        const wrap = document.createElement('div');
        wrap.style.display = 'flex';
        wrap.style.gap = '12px';
        wrap.style.alignItems = 'center';
        const r = document.createElement('input');
        r.type = 'range';
        r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(value);
        const out = document.createElement('span');
        out.style.minWidth = '64px';
        out.textContent = fmt ? fmt(value) : String(value);
        r.addEventListener('input', () => { const v = Number(r.value); out.textContent = fmt ? fmt(v) : String(v); set(v); });
        wrap.append(r, out);
        grid.append(l, wrap);
      };
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      range(this.t('rt.textSpeed'), ps.textSpeed, 0, 120, 5, (v) => rt.updateSettings({ textSpeed: v }), (v) => (v === 0 ? this.t('rt.instant') : String(v)));
      range(this.t('rt.autoDelay'), ps.autoDelay, 0.3, 6, 0.1, (v) => rt.updateSettings({ autoDelay: v }), (v) => `${v.toFixed(1)}s`);
      range(this.t('rt.master'), ps.volumes.master, 0, 1, 0.05, (v) => rt.updateSettings({ volumes: { ...rt.playerSettings.volumes, master: v } }), pct);
      range(this.t('rt.bgm'), ps.volumes.bgm, 0, 1, 0.05, (v) => rt.updateSettings({ volumes: { ...rt.playerSettings.volumes, bgm: v } }), pct);
      range(this.t('rt.sfx'), ps.volumes.sfx, 0, 1, 0.05, (v) => rt.updateSettings({ volumes: { ...rt.playerSettings.volumes, sfx: v } }), pct);
      range(this.t('rt.voice'), ps.volumes.voice, 0, 1, 0.05, (v) => rt.updateSettings({ volumes: { ...rt.playerSettings.volumes, voice: v } }), pct);
      const check = (label: string, value: boolean, set: (v: boolean) => void) => {
        const l = document.createElement('label');
        l.textContent = label;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = value;
        cb.addEventListener('change', () => set(cb.checked));
        grid.append(l, cb);
      };
      check(this.t('rt.skipUnread'), !!ps.skipUnread, (v) => rt.updateSettings({ skipUnread: v }));
      check(this.t('rt.autoWaitVoice'), ps.autoWaitVoice !== false, (v) => rt.updateSettings({ autoWaitVoice: v }));
      const ll = document.createElement('label');
      ll.textContent = this.t('rt.language');
      const sel = document.createElement('select');
      // Multi-language games list their story languages; others choose the menu language.
      const story = projectLanguages(rt.sourceProject);
      const opts: [string, string][] = story.length ? story.map((c) => [c, languageName(c)]) : [['en', 'English'], ['zh-CN', '简体中文']];
      const current = story.length ? ps.storyLocale || story[0] : ps.locale;
      for (const [v, label] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = label; if (current === v) o.selected = true; sel.append(o); }
      sel.style.fontSize = '18px';
      sel.addEventListener('change', () => rt.updateSettings(story.length ? { storyLocale: sel.value } : { locale: sel.value }));
      grid.append(ll, sel);
      if (rt.project.settings.window.allowFullscreenToggle && document.fullscreenEnabled) {
        const fl = document.createElement('label');
        fl.textContent = this.t('rt.fullscreen');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!document.fullscreenElement;
        cb.addEventListener('change', () => { if (cb.checked) document.documentElement.requestFullscreen().catch(() => {}); else document.exitFullscreen().catch(() => {}); rt.updateSettings({ fullscreen: cb.checked }); });
        grid.append(fl, cb);
      }
      s.append(grid);
    } else if (which === 'menu') {
      const s = this.makeScreen(this.t('rt.menu'));
      const col = document.createElement('div');
      col.style.display = 'flex';
      col.style.flexDirection = 'column';
      col.style.gap = '12px';
      col.append(
        this.button(this.t('rt.resume'), () => this.closeAll()),
        this.button(this.t('rt.save'), () => this.open('save')),
        this.button(this.t('rt.load'), () => this.open('load')),
        this.button(this.t('rt.settings'), () => this.open('settings')),
        ...(this.available('codex') ? [this.button(this.t('rt.codex'), () => this.open('codex'))] : []),
        ...(this.available('inventory') ? [this.button(this.t('rt.inventory'), () => this.open('inventory'))] : []),
        ...(this.available('achievements') ? [this.button(this.t('rt.achievements'), () => this.open('achievements'))] : []),
        this.button(this.t('rt.title'), () => this.confirm(this.t('rt.returnTitle'), () => { this.closeAll(); rt.toTitle(); })),
      );
      if (rt.opts.onQuit) col.append(this.button(this.t('rt.quit'), () => rt.opts.onQuit!()));
      s.append(col);
    }
    this.current = which;
  }

  /* ----------------------------------------------------------------- */
  /* Extras: gallery, music room, scene replay, endings, route map       */
  /* ----------------------------------------------------------------- */

  private extrasTab: ExtrasTab | null = null;

  private restoreTitleMusic(): void {
    const rt = this.rt;
    const m = customScreen(rt.project, 'title')?.musicAssetId ?? rt.project.settings.titleScreen.musicAssetId;
    if (this.title) { if (m) rt.audio.playMusic(m); else rt.audio.stopMusic(); }
  }

  private openExtras(sub?: ExtrasTab, into?: HTMLElement, reopenInto?: (id?: ExtrasTab) => void): void {
    const rt = this.rt;
    const x = extrasOf(rt.project);
    const u = rt.unlocks;
    const hide = x.locked === 'hide';
    const tabs: { id: ExtrasTab; label: string; ids: string[]; kind: 'cg' | 'music' | 'nodes' | 'endings' | null }[] = [];
    if (x.gallery && galleryAssets(rt.project).length) tabs.push({ id: 'gallery', label: this.t('rt.gallery'), ids: galleryAssets(rt.project).map((a) => a.id), kind: 'cg' });
    if (x.music && musicAssets(rt.project).length) tabs.push({ id: 'music', label: this.t('rt.musicRoom'), ids: musicAssets(rt.project).map((a) => a.id), kind: 'music' });
    if (x.replay && replayScenes(rt.project).length) tabs.push({ id: 'replay', label: this.t('rt.replay'), ids: replayScenes(rt.project).map((n) => n.id), kind: 'nodes' });
    if (x.endings && endingNodes(rt.project).length) tabs.push({ id: 'endings', label: this.t('rt.endings'), ids: endingNodes(rt.project).map((n) => n.id), kind: 'endings' });
    if (x.routeMap) tabs.push({ id: 'map', label: this.t('rt.routeMap'), ids: [], kind: null });
    const tab = tabs.find((t) => t.id === (sub || this.extrasTab)) || tabs[0];
    this.extrasTab = tab?.id || null;
    let s: HTMLElement;
    if (into) s = into;
    else {
      s = this.makeScreen(this.t('rt.extras'));
      s.classList.add('vne-extras');
      // Leaving the music room brings back the title music.
      const close = s.querySelector('.vne-close') as HTMLButtonElement | null;
      close?.addEventListener('click', () => this.restoreTitleMusic());
    }
    const reopen = (id?: ExtrasTab) => (into ? reopenInto!(id) : this.openExtras(id));
    const bar = document.createElement('div');
    bar.className = 'vne-tabs';
    for (const t of tabs) {
      const b = this.button(t.kind ? `${t.label} ${u.count(t.kind, t.ids)}/${t.ids.length}` : t.label, () => reopen(t.id), t.id === tab?.id ? 'on' : '');
      bar.append(b);
    }
    s.append(bar);
    const body = document.createElement('div');
    body.className = 'vne-extras-body';
    s.append(body);
    if (!tab) return;
    const mystery = () => { const d = document.createElement('div'); d.className = 'mystery'; d.textContent = '???'; return d; };

    if (tab.id === 'gallery') {
      const grid = document.createElement('div');
      grid.className = 'vne-gallery';
      const list = galleryAssets(rt.project);
      const open = list.filter((a) => u.has('cg', a.id));
      const view = (i: number) => {
        const a = open[i];
        if (!a) return;
        const v = document.createElement('div');
        v.className = 'vne-cg-view';
        const img = document.createElement('img');
        img.src = rt.assets.url(a.id) || '';
        img.alt = a.name;
        v.append(img);
        if (into) { v.style.zIndex = '40'; }
        v.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          v.remove();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          if (open.length > 1 && e.clientX > r.left + r.width * 0.7) view((i + 1) % open.length);
          else if (open.length > 1 && e.clientX < r.left + r.width * 0.3) view((i - 1 + open.length) % open.length);
        });
        (into ? rt.stage.overlay : s).append(v);
      };
      for (const a of list) {
        const unlocked = u.has('cg', a.id);
        if (!unlocked && hide) continue;
        const b = document.createElement('button');
        b.className = 'vne-thumb';
        if (unlocked) {
          const img = document.createElement('img');
          img.src = rt.assets.url(a.id) || '';
          img.alt = a.name;
          b.append(img);
          b.addEventListener('click', (e) => { e.stopPropagation(); view(open.indexOf(a)); });
        } else { b.disabled = true; b.append(mystery()); }
        grid.append(b);
      }
      body.append(grid);
    } else if (tab.id === 'music') {
      const list = document.createElement('div');
      list.className = 'vne-list';
      for (const a of musicAssets(rt.project)) {
        const unlocked = u.has('music', a.id);
        if (!unlocked && hide) continue;
        const playing = rt.audio.musicAssetId === a.id;
        const b = this.button(unlocked ? `${playing ? '■' : '▶'}  ${a.name.replace(/\.[a-z0-9]+$/i, '')}` : '???', () => {
          if (rt.audio.musicAssetId === a.id) rt.audio.stopMusic(); else rt.audio.playMusic(a.id);
          reopen('music');
        }, playing ? 'row on' : 'row');
        b.disabled = !unlocked;
        list.append(b);
      }
      body.append(list);
    } else if (tab.id === 'replay') {
      const list = document.createElement('div');
      list.className = 'vne-list';
      for (const n of replayScenes(rt.project)) {
        const unlocked = u.has('nodes', n.id);
        if (!unlocked && hide) continue;
        const b = this.button(unlocked ? sceneTitle(n) : '???', () => rt.replayScene(n.id), 'row');
        b.disabled = !unlocked;
        list.append(b);
      }
      body.append(list);
    } else if (tab.id === 'endings') {
      const list = document.createElement('div');
      list.className = 'vne-list';
      for (const n of endingNodes(rt.project)) {
        const unlocked = u.has('endings', n.id);
        if (!unlocked && hide) continue;
        const row = document.createElement('div');
        row.className = `vne-ending-row${unlocked ? ' on' : ''}`;
        row.textContent = unlocked ? `✓  ${(n.data as EndingData).label || n.name}` : '???';
        list.append(row);
      }
      body.append(list);
    } else if (tab.id === 'map') {
      body.append(this.routeMap(hide));
    }
    this.reopenExtras = reopen;
  }

  private reopenExtras: (id?: ExtrasTab) => void = (id) => this.openExtras(id);

  private mapChapter: string | null = null;

  private routeMap(hide: boolean): HTMLElement {
    const rt = this.rt;
    const p = rt.project;
    const u = rt.unlocks;
    const wrap = document.createElement('div');
    wrap.className = 'vne-map';
    const chapters = p.chapters.filter((c) => Object.values(p.nodes).some((n) => n.chapterId === c.id && n.type === 'core.scene'));
    if (!chapters.length) return wrap;
    const cid = chapters.some((c) => c.id === this.mapChapter) ? this.mapChapter! : chapters[0].id;
    if (chapters.length > 1) {
      const bar = document.createElement('div');
      bar.className = 'vne-tabs small';
      for (const c of chapters) {
        // Chapters the player has not entered stay unnamed.
        const known = Object.values(p.nodes).some((n) => n.chapterId === c.id && u.has('nodes', n.id));
        if (!known && hide) continue;
        bar.append(this.button(known ? c.name : '???', () => { this.mapChapter = c.id; this.reopenExtras('map'); }, c.id === cid ? 'on' : ''));
      }
      wrap.append(bar);
    }
    const nodes = Object.values(p.nodes).filter((n) => n.chapterId === cid && (n.type === 'core.scene' || n.type === 'core.ending'));
    const shown = nodes.filter((n) => u.has('nodes', n.id) || !hide);
    const W = 260, H = 72;
    const xs = shown.map((n) => n.x), ys = shown.map((n) => n.y);
    const minX = Math.min(...xs, 0), minY = Math.min(...ys, 0);
    const maxX = Math.max(...xs.map((x) => x + W), W), maxY = Math.max(...ys.map((y) => y + H), H);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `${minX - 30} ${minY - 30} ${maxX - minX + 60} ${maxY - minY + 60}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const ids = new Set(shown.map((n) => n.id));
    for (const l of sceneLinks(p)) {
      if (!ids.has(l.from) || !ids.has(l.to)) continue;
      const a = p.nodes[l.from], b = p.nodes[l.to];
      const seen = u.has('nodes', a.id) && u.has('nodes', b.id);
      const path = document.createElementNS(NS, 'path');
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
      const dx = Math.max(40, Math.abs(x2 - x1) / 2);
      path.setAttribute('d', `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`);
      path.setAttribute('class', seen ? 'edge on' : 'edge');
      svg.append(path);
    }
    for (const n of shown) {
      const seen = u.has('nodes', n.id);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', `node ${n.type === 'core.ending' ? 'ending' : ''} ${seen ? 'on' : ''} ${n.id === rt.currentNodeId ? 'here' : ''}`);
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', String(n.x)); r.setAttribute('y', String(n.y)); r.setAttribute('width', String(W)); r.setAttribute('height', String(H)); r.setAttribute('rx', '10');
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(n.x + W / 2)); t.setAttribute('y', String(n.y + H / 2 + 10)); t.setAttribute('text-anchor', 'middle');
      const label = n.type === 'core.ending' ? ((n.data as EndingData).label || n.name) : sceneTitle(n as StoryNode);
      t.textContent = seen ? (label.length > 14 ? `${label.slice(0, 13)}…` : label) : '???';
      g.append(r, t);
      svg.append(g);
    }
    wrap.append(svg);
    return wrap;
  }

  private confirm(message: string, yes: () => void): void {
    const designed = customScreen(this.rt.project, 'confirm');
    if (designed) { this.openDesigned('confirm', designed, { message, yes, no: () => this.open('menu') }); return; }
    const s = this.makeScreen('');
    const p = document.createElement('p');
    p.style.fontSize = '24px';
    p.textContent = message;
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.gap = '16px';
    row.append(this.button(this.t('rt.yes'), yes), this.button(this.t('rt.no'), () => this.open('menu')));
    s.append(p, row);
    this.current = 'confirm';
  }

  /* ----------------------------------------------------------------- */
  /* Designed screens (1.6)                                             */
  /* ----------------------------------------------------------------- */

  private fallbackScreen(kind: UIScreenKind): UIScreen {
    const { width: W, height: H } = this.rt.project.settings.resolution;
    return presetScreen(uiOf(this.rt.project)?.preset || 'minimal', kind, W, H, (k) => this.t(k));
  }

  /** Whether a button's action can do something now (buttons that cannot are not shown). */
  available(a: UIAction): boolean {
    const rt = this.rt;
    const game = rt.opts.mode === 'game';
    const anySave = !!rt.readSave('auto') || !!rt.readSave('quick') || Array.from({ length: 30 }, (_, i) => String(i + 1)).some((s) => rt.readSave(s));
    switch (a) {
      case 'continue': return game && !!rt.readSave('auto') && !!this.title;
      case 'load': return game && (!this.title || anySave);
      case 'save': case 'quickSave': return game && !this.title && !rt.replaying;
      case 'quickLoad': return game && !!rt.readSave('quick');
      case 'quit': return !!rt.opts.onQuit;
      case 'extras': return extrasHaveContent(rt.project);
      case 'codex': return codexOf(rt.project).entries.length > 0;
      case 'inventory': return rt.project.items.length > 0 && !this.title;
      case 'achievements': return achievementsOf(rt.project).length > 0;
      case 'menu': return game && !this.title;
      case 'title': return !this.title;
      case 'resume': return !this.title;
      case 'start': return !!this.title || !rt.currentNodeId;
      default: return true;
    }
  }

  private act(a: UIAction, extra: { yes?: () => void; no?: () => void } = {}): void {
    const rt = this.rt;
    switch (a) {
      case 'start': this.closeAll(); this.hideTitle(); rt.newGame(); break;
      case 'continue': this.closeAll(); this.hideTitle(); rt.loadGame('auto'); break;
      case 'load': case 'save': case 'settings': case 'log': case 'extras': case 'codex': case 'inventory': case 'achievements': case 'menu': this.open(a); break;
      case 'title': this.confirm(this.t('rt.returnTitle'), () => { this.closeAll(); rt.toTitle(); }); break;
      case 'back': case 'resume': this.closeAll(); if (this.title) this.restoreTitleMusic(); break;
      case 'quit': rt.opts.onQuit?.(); break;
      case 'quickSave': this.closeAll(); rt.quickSave(); break;
      case 'quickLoad': this.closeAll(); rt.quickLoad(); break;
      case 'yes': extra.yes?.(); break;
      case 'no': if (extra.no) extra.no(); else this.closeAll(); break;
    }
  }

  private ctx(kind: UIScreenKind, state: any, extra: { message?: string; yes?: () => void; no?: () => void; extrasTab?: ExtrasTab } = {}): UIRenderCtx {
    const rt = this.rt;
    const p = rt.project;
    const ps = rt.playerSettings;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const story = projectLanguages(rt.sourceProject);
    const busName = (id: string) => mixerOf(p).buses.find((b) => b.id === id)?.name || id;
    return {
      t: (k, q) => this.t(k, q),
      theme: themeOf(p),
      font: p.settings.textbox.fontFamily || 'system-ui, sans-serif',
      url: (id) => (id ? rt.assets.url(id) : null),
      tokens: { title: p.settings.title || '', message: extra.message || '' },
      available: (a) => this.available(a),
      act: (a) => this.act(a, extra),
      slots: (mode) => {
        const n = Array.from({ length: 30 }, (_, i) => String(i + 1));
        return mode === 'load' ? ['auto', 'quick', ...n] : n;
      },
      slot: (slot, mode) => {
        const d = rt.readSave(slot);
        const label = slot === 'auto' ? this.t('rt.autosave') : slot === 'quick' ? this.t('rt.quicksave') : this.t('rt.slot', { n: slot });
        return { slot, label, meta: d ? `${new Date(d.time).toLocaleString()} · ${d.nodeName}` : '', thumb: d?.thumb || null, empty: !d, disabled: mode === 'load' && !d };
      },
      pickSlot: (slot, mode) => {
        if (mode === 'save') { if (rt.saveGame(slot)) { this.toast(this.t('rt.saved')); state.rerender?.(); } }
        else if (rt.readSave(slot)) { this.closeAll(); this.hideTitle(); rt.loadGame(slot); }
      },
      settings: (items) => {
        const out: SettingView[] = [];
        for (const k of items) {
          if (k === 'textSpeed') out.push({ key: k, label: this.t('rt.textSpeed'), kind: 'range', value: ps.textSpeed, min: 0, max: 120, step: 5, format: (v) => (v === 0 ? this.t('rt.instant') : String(v)) });
          else if (k === 'autoDelay') out.push({ key: k, label: this.t('rt.autoDelay'), kind: 'range', value: ps.autoDelay, min: 0.3, max: 6, step: 0.1, format: (v) => `${v.toFixed(1)}s` });
          else if (k === 'master' || k === 'bgm' || k === 'sfx' || k === 'voice' || k === 'ambient') out.push({ key: k, label: this.t(`rt.${k}`), kind: 'range', value: ps.volumes[k] ?? 1, min: 0, max: 1, step: 0.05, format: pct });
          else if (k === 'skipUnread') out.push({ key: k, label: this.t('rt.skipUnread'), kind: 'check', value: !!ps.skipUnread });
          else if (k === 'autoWaitVoice') out.push({ key: k, label: this.t('rt.autoWaitVoice'), kind: 'check', value: ps.autoWaitVoice !== false });
          else if (k === 'language') {
            const opts: [string, string][] = story.length ? story.map((c) => [c, languageName(c)]) : [['en', 'English'], ['zh-CN', '简体中文']];
            out.push({ key: k, label: this.t('rt.language'), kind: 'select', value: story.length ? ps.storyLocale || story[0] : ps.locale, options: opts });
          } else if (k === 'fullscreen') { if (p.settings.window.allowFullscreenToggle && document.fullscreenEnabled) out.push({ key: k, label: this.t('rt.fullscreen'), kind: 'check', value: !!document.fullscreenElement }); }
          else if (mixerOf(p).buses.some((b) => b.id === k)) out.push({ key: k, label: busName(k), kind: 'range', value: ps.volumes[k] ?? 1, min: 0, max: 1, step: 0.05, format: pct });
        }
        return out;
      },
      setSetting: (k, v) => {
        if (k === 'textSpeed' || k === 'autoDelay') rt.updateSettings({ [k]: v } as any);
        else if (k === 'skipUnread' || k === 'autoWaitVoice') rt.updateSettings({ [k]: v } as any);
        else if (k === 'language') rt.updateSettings(story.length ? { storyLocale: String(v) } : { locale: String(v) });
        else if (k === 'fullscreen') { if (v) document.documentElement.requestFullscreen().catch(() => {}); else document.exitFullscreen().catch(() => {}); rt.updateSettings({ fullscreen: !!v }); }
        else rt.updateSettings({ volumes: { ...rt.playerSettings.volumes, [k]: Number(v) } });
      },
      backlog: () => rt.backlog.map((e) => ({ name: e.name, text: e.kind === 'choice' ? e.text : stripTags(e.text), choice: e.kind === 'choice', voice: !!e.voice })),
      replayVoice: (i) => { const e = rt.backlog[i]; if (e?.voice) rt.playVoice(e.voice); },
      items: () => {
        const counts = new Map<string, number>();
        for (const k of rt.items.list()) counts.set(k.toLowerCase(), (counts.get(k.toLowerCase()) || 0) + 1);
        return p.items.filter((it) => counts.has(it.name.toLowerCase()) || counts.has(it.id.toLowerCase())).map((it) => ({ id: it.id, name: it.name, description: it.description || '', icon: it.assetId ? rt.assets.url(it.assetId) : null, count: counts.get(it.name.toLowerCase()) || counts.get(it.id.toLowerCase()) || 1 }));
      },
      achievements: () => achievementsOf(p).map((a) => ({ a, unlocked: rt.unlocks.has('achievements', a.id), icon: a.assetId ? rt.assets.url(a.assetId) : null })),
      codex: () => codexOf(p).entries.map((e) => ({ e, unlocked: e.unlock === 'always' || rt.unlocks.has('codex', e.id), image: e.assetId ? rt.assets.url(e.assetId) : null })),
      extras: (container) => this.openExtras(extra.extrasTab, container, (id) => { extra.extrasTab = id; state.rerender?.(); }),
    };
  }

  private openDesigned(kind: UIScreenKind, screen: UIScreen, extra: { message?: string; yes?: () => void; no?: () => void; extrasTab?: ExtrasTab } = {}): void {
    const rt = this.rt;
    this.closeAll();
    const state: any = {};
    const draw = () => {
      this.screen?.remove();
      const root = renderScreen(screen, this.ctx(kind, state, extra), state);
      root.addEventListener('pointerdown', (e) => e.stopPropagation());
      rt.stage.overlay.append(root);
      this.screen = root;
    };
    state.rerender = draw;
    draw();
    this.current = kind as Screen;
  }

  private closeCodexPop: (() => void) | null = null;

  /** The codex entry popup (clicking a term in dialogue). */
  showCodexEntry(id: string): void {
    const rt = this.rt;
    const e = codexOf(rt.project).entries.find((x) => x.id === id);
    if (!e) return;
    rt.unlocks.add('codex', e.id);
    this.closeCodexPop?.();
    const pop = document.createElement('div');
    pop.className = 'vne-codex-pop';
    if (e.category) { const c = document.createElement('div'); c.className = 'cat'; c.textContent = e.category; pop.append(c); }
    const h = document.createElement('div'); h.className = 'title'; h.textContent = e.name; pop.append(h);
    const img = e.assetId ? rt.assets.url(e.assetId) : null;
    if (img) { const im = document.createElement('img'); im.src = img; im.alt = ''; pop.append(im); }
    for (const para of e.text.split(/\n{2,}/)) { const p = document.createElement('p'); p.textContent = para; pop.append(p); }
    // Any click closes it (and does not advance the dialogue).
    const off = () => { pop.remove(); rt.stage.overlay.removeEventListener('pointerdown', close, true); this.closeCodexPop = null; };
    const close = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); off(); };
    this.closeCodexPop = off;
    rt.stage.overlay.addEventListener('pointerdown', close, true);
    rt.stage.overlay.append(pop);
  }

  /** "Achievement unlocked" card. */
  achievementToast(name: string, icon: string | null): void {
    const el = document.createElement('div');
    el.className = 'vne-ach-toast';
    const ic = document.createElement('div'); ic.className = 'icon';
    if (icon) ic.style.backgroundImage = `url("${icon}")`; else ic.textContent = '★';
    const tx = document.createElement('div');
    const k = document.createElement('div'); k.className = 'k'; k.textContent = this.t('rt.achievementUnlocked');
    const n = document.createElement('div'); n.className = 'n'; n.textContent = name;
    tx.append(k, n);
    el.append(ic, tx);
    this.rt.stage.overlay.append(el);
    setTimeout(() => el.remove(), 3600);
  }

  showTitle(): void {
    const rt = this.rt;
    this.title?.remove();
    const designed = customScreen(rt.project, 'title');
    if (designed) {
      const st: any = {};
      const root = renderScreen(designed, this.ctx('title', st), st);
      root.style.zIndex = '15';
      root.classList.remove('blur');
      root.addEventListener('pointerdown', (e) => e.stopPropagation());
      rt.stage.overlay.append(root);
      this.title = root;
      const music = designed.musicAssetId;
      if (music) rt.audio.playMusic(music);
      this.refreshQuick();
      return;
    }
    const t = document.createElement('div');
    t.className = 'vne-title';
    t.addEventListener('pointerdown', (e) => e.stopPropagation());
    const bg = rt.project.settings.titleScreen.backgroundAssetId;
    const url = bg ? rt.assets.url(bg) : null;
    t.style.background = url ? `center / cover no-repeat url("${url}")` : 'radial-gradient(circle at 50% 35%, #2b3360, #0c0d16 70%)';
    if (rt.project.settings.titleScreen.showTitle) {
      const h = document.createElement('h1');
      h.textContent = rt.project.settings.title;
      t.append(h);
    }
    const hasSave = !!rt.readSave('auto') || ['1', '2', '3', '4', '5', '6', '7', '8', '9'].some((s) => rt.readSave(s));
    t.append(this.button(this.t('rt.start'), () => { this.hideTitle(); rt.newGame(); }));
    if (hasSave) {
      if (rt.readSave('auto')) t.append(this.button(this.t('rt.continue'), () => { this.hideTitle(); rt.loadGame('auto'); }));
      t.append(this.button(this.t('rt.load'), () => this.open('load')));
    }
    if (extrasHaveContent(rt.project)) t.append(this.button(this.t('rt.extras'), () => this.open('extras')));
    t.append(this.button(this.t('rt.settings'), () => this.open('settings')));
    if (rt.opts.onQuit) t.append(this.button(this.t('rt.quit'), () => rt.opts.onQuit!()));
    rt.stage.overlay.append(t);
    this.title = t;
    const music = rt.project.settings.titleScreen.musicAssetId;
    if (music) rt.audio.playMusic(music);
    this.refreshQuick();
  }

  hideTitle(): void {
    if (!this.title) return;
    this.title.remove();
    this.title = null;
    this.refreshQuick();
  }

  showEnding(label: string, message: string): Promise<void> {
    return new Promise((resolve) => {
      this.ending?.remove();
      const e = document.createElement('div');
      e.className = 'vne-ending';
      const h = document.createElement('h2');
      h.textContent = label;
      e.append(h);
      if (message) { const p = document.createElement('p'); p.textContent = message; e.append(p); }
      const hint = document.createElement('div');
      hint.style.opacity = '0.6';
      hint.style.marginTop = '24px';
      hint.textContent = this.t('rt.clickToContinue');
      e.append(hint);
      const done = () => { e.remove(); this.ending = null; resolve(); };
      setTimeout(() => e.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); done(); }), 400);
      this.rt.stage.overlay.append(e);
      this.ending = e;
    });
  }

  dispose(): void {
    this.closeAll();
    this.title?.remove();
    this.ending?.remove();
    this.quick.remove();
  }
}

function stripTags(s: string): string {
  return s.replace(/\[\/?(b|i|u|color|size|wave|shake|wait|speed)(=[^\]]*)?\]/gi, '');
}
