/**
 * A docking window system (2.3): panels live in tab groups arranged in rows and columns,
 * or in floating windows. Drag a tab onto a group's edge to split it, onto its middle to
 * add a tab, or anywhere else to float it. Groups are resized with the bars between
 * them; a tab can be closed and opened again from the Window menu. Layouts are saved per
 * computer and can be reset to presets.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../Icon';
import { cx } from '../controls';

export type DockNode =
  | { type: 'split'; id: string; dir: 'row' | 'col'; children: DockNode[]; sizes: number[] }
  | { type: 'tabs'; id: string; panels: string[]; active: string };

export interface FloatWin { id: string; panels: string[]; active: string; x: number; y: number; w: number; h: number }

export interface DockLayout { v: 1; root: DockNode; floats: FloatWin[]; preset?: string; /** Panels the user closed (they don't come back by themselves). */ closed?: string[] }

export interface PanelSpec {
  id: string;
  title: string;
  icon: string;
  render: () => ReactNode;
  /** Panels that can't be closed (the canvas). */
  fixed?: boolean;
  badge?: ReactNode;
}

export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom';

let uid = 0;
const nid = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

/* ---------------- layout operations (pure) ---------------- */

export const tabs = (panels: string[], active = panels[0]): DockNode => ({ type: 'tabs', id: nid('g'), panels, active });
export const split = (dir: 'row' | 'col', children: DockNode[], sizes?: number[]): DockNode => ({ type: 'split', id: nid('s'), dir, children, sizes: sizes || children.map(() => 1 / children.length) });

/** Every panel id in a layout (docked and floating). */
export function layoutPanels(l: DockLayout): string[] {
  const out: string[] = [];
  const walk = (n: DockNode) => { if (n.type === 'tabs') out.push(...n.panels); else n.children.forEach(walk); };
  walk(l.root);
  for (const f of l.floats) out.push(...f.panels);
  return out;
}

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }

/** Remove a panel wherever it is; empty groups and single-child splits collapse. */
export function removePanel(l: DockLayout, panel: string): DockLayout {
  const out = clone(l);
  const prune = (n: DockNode): DockNode | null => {
    if (n.type === 'tabs') {
      n.panels = n.panels.filter((p) => p !== panel);
      if (!n.panels.length) return null;
      if (!n.panels.includes(n.active)) n.active = n.panels[0];
      return n;
    }
    const kids: DockNode[] = [], sizes: number[] = [];
    n.children.forEach((c, i) => { const r = prune(c); if (r) { kids.push(r); sizes.push(n.sizes[i] ?? 1); } });
    if (!kids.length) return null;
    if (kids.length === 1) return kids[0];
    const sum = sizes.reduce((a, b) => a + b, 0) || 1;
    n.children = kids;
    n.sizes = sizes.map((s) => s / sum);
    return n;
  };
  out.root = prune(out.root) || tabs([]);
  out.floats = out.floats.map((f) => ({ ...f, panels: f.panels.filter((p) => p !== panel), active: f.active === panel ? f.panels.find((p) => p !== panel) || '' : f.active })).filter((f) => f.panels.length);
  return out;
}

/** Find a group (docked or floating) by id. */
function findGroup(l: DockLayout, id: string): { node?: Extract<DockNode, { type: 'tabs' }>; float?: FloatWin } {
  let hit: any;
  const walk = (n: DockNode) => { if (n.type === 'tabs') { if (n.id === id) hit = n; } else n.children.forEach(walk); };
  walk(l.root);
  if (hit) return { node: hit };
  const f = l.floats.find((x) => x.id === id);
  return f ? { float: f } : {};
}

/** Put a panel into a group: as a tab (center) or beside it (an edge). */
export function dropPanel(l0: DockLayout, panel: string, groupId: string, zone: Zone): DockLayout {
  let l = removePanel(l0, panel);
  const g = findGroup(l, groupId);
  if (!g.node && !g.float) {
    // The target group disappeared (it held only this panel): nothing changes.
    return l0;
  }
  if (zone === 'center') {
    if (g.node) { g.node.panels.push(panel); g.node.active = panel; }
    else if (g.float) { g.float.panels.push(panel); g.float.active = panel; }
    return l;
  }
  if (g.float) { g.float.panels.push(panel); g.float.active = panel; return l; }
  const dir: 'row' | 'col' = zone === 'left' || zone === 'right' ? 'row' : 'col';
  const before = zone === 'left' || zone === 'top';
  const fresh = tabs([panel]);
  const replace = (n: DockNode, parent: Extract<DockNode, { type: 'split' }> | null, idx: number): boolean => {
    if (n.type === 'tabs') {
      if (n.id !== groupId) return false;
      if (parent && parent.dir === dir) {
        const share = parent.sizes[idx] / 2;
        parent.sizes[idx] = share;
        parent.children.splice(before ? idx : idx + 1, 0, fresh);
        parent.sizes.splice(before ? idx : idx + 1, 0, share);
      } else {
        const s = split(dir, before ? [fresh, n] : [n, fresh], before ? [0.35, 0.65] : [0.65, 0.35]);
        if (parent) parent.children[idx] = s; else l.root = s;
      }
      return true;
    }
    return n.children.some((c, i) => replace(c, n, i));
  };
  replace(l.root, null, 0);
  return l;
}

/** Float a panel in a new window at (x, y) inside the dock area. */
export function floatPanel(l0: DockLayout, panel: string, x: number, y: number, w = 460, h = 320): DockLayout {
  const l = removePanel(l0, panel);
  l.floats.push({ id: nid('f'), panels: [panel], active: panel, x: Math.max(0, x), y: Math.max(0, y), w, h });
  return l;
}

/** Make a panel the visible tab of its group. */
export function activate(l0: DockLayout, panel: string): DockLayout {
  const l = clone(l0);
  const walk = (n: DockNode) => { if (n.type === 'tabs') { if (n.panels.includes(panel)) n.active = panel; } else n.children.forEach(walk); };
  walk(l.root);
  for (const f of l.floats) if (f.panels.includes(panel)) f.active = panel;
  // Bring its floating window to the front.
  const i = l.floats.findIndex((f) => f.panels.includes(panel));
  if (i >= 0) l.floats.push(l.floats.splice(i, 1)[0]);
  return l;
}

/** Open a closed panel where it sits in a reference layout (next to a panel it shares a group with), else float it. */
export function reopen(l: DockLayout, panel: string, reference: DockLayout, area: { w: number; h: number }): DockLayout {
  const groups: string[][] = [];
  const walk = (n: DockNode) => { if (n.type === 'tabs') groups.push(n.panels); else n.children.forEach(walk); };
  walk(reference.root);
  const mates = groups.find((g) => g.includes(panel)) || [];
  const present = new Set(layoutPanels(l));
  for (const m of mates) {
    if (m === panel || !present.has(m)) continue;
    let gid = '';
    const find = (n: DockNode) => { if (n.type === 'tabs') { if (n.panels.includes(m)) gid = n.id; } else n.children.forEach(find); };
    find(l.root);
    const f = l.floats.find((x) => x.panels.includes(m));
    if (f) gid = f.id;
    if (gid) return dropPanel(l, panel, gid, 'center');
  }
  return floatPanel(l, panel, Math.max(0, area.w / 2 - 240), Math.max(0, area.h / 2 - 170));
}

/** A saved layout is usable: every panel once, the fixed panels present. */
export function validLayout(l: any, known: Set<string>, fixed: string[]): l is DockLayout {
  if (!l || l.v !== 1 || !l.root || !Array.isArray(l.floats)) return false;
  const seen = new Set<string>();
  let ok = true;
  const walk = (n: any) => {
    if (!n || (n.type !== 'tabs' && n.type !== 'split')) { ok = false; return; }
    if (n.type === 'tabs') { if (!Array.isArray(n.panels)) { ok = false; return; } for (const p of n.panels) { if (seen.has(p)) ok = false; seen.add(p); } }
    else { if (!Array.isArray(n.children) || !Array.isArray(n.sizes) || n.children.length !== n.sizes.length) { ok = false; return; } n.children.forEach(walk); }
  };
  walk(l.root);
  for (const f of l.floats) for (const p of f.panels || []) { if (seen.has(p)) ok = false; seen.add(p); }
  return ok && fixed.every((f) => seen.has(f));
}

/** Remove panels that no longer exist (a module was removed). */
export function pruneUnknown(l: DockLayout, known: Set<string>): DockLayout {
  let out = l;
  for (const p of layoutPanels(l)) if (!known.has(p)) out = removePanel(out, p);
  return out;
}

/* ---------------- the component ---------------- */

interface DockApi { reveal(panel: string): void; isOpen(panel: string): boolean }
const DockCtx = createContext<DockApi>({ reveal: () => {}, isOpen: () => false });
/** Show a panel from inside the dock (opens it if it is closed). */
export const useDock = () => useContext(DockCtx);

interface DragState { panel: string; from: string; x: number; y: number; target: { group: string; zone: Zone; rect: DOMRect } | null }

export function DockArea({ layout, onChange, panels, reference, maximized, onMaximize, revealRef, onClose }: {
  layout: DockLayout;
  onChange: (l: DockLayout) => void;
  panels: PanelSpec[];
  /** The layout closed panels come back to. */
  reference: DockLayout;
  /** A group shown alone (double-click a tab), or null. */
  maximized: string | null;
  onMaximize: (groupId: string | null) => void;
  revealRef?: { current: ((panel: string) => void) | null };
  /** A panel's × was clicked (default: remove it from the layout). */
  onClose?: (panel: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const byId = new Map(panels.map((p) => [p.id, p]));
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const area = () => { const r = rootRef.current?.getBoundingClientRect(); return { w: r?.width || 800, h: r?.height || 600, left: r?.left || 0, top: r?.top || 0 }; };
  const reveal = (panel: string) => {
    const l = layoutRef.current;
    if (!byId.has(panel)) return;
    const next = layoutPanels(l).includes(panel) ? activate(l, panel) : activate(reopen(l, panel, reference, area()), panel);
    onChange(next);
    if (maximized) onMaximize(null);
  };
  if (revealRef) revealRef.current = reveal;
  const api: DockApi = { reveal, isOpen: (p) => layoutPanels(layoutRef.current).includes(p) };

  /* tab dragging */
  const startTabDrag = (e: React.PointerEvent, panel: string, from: string) => {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY;
    let started = false;
    let cur: DragState | null = null;
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      started = true;
      document.body.classList.add('dock-dragging');
      let target: DragState['target'] = null;
      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      const g = els.find((el) => (el as HTMLElement).dataset?.dockGroup) as HTMLElement | undefined;
      if (g) {
        const rect = g.getBoundingClientRect();
        const fx = (ev.clientX - rect.left) / rect.width, fy = (ev.clientY - rect.top) / rect.height;
        const onStrip = !!els.find((el) => (el as HTMLElement).classList?.contains('dock-tabstrip'));
        let zone: Zone = 'center';
        if (!onStrip && !g.dataset.dockFloat) {
          const d = { left: fx, right: 1 - fx, top: fy, bottom: 1 - fy };
          const [k, v] = Object.entries(d).sort((a, b) => a[1] - b[1])[0];
          if (v < 0.28) zone = k as Zone;
        }
        // The middle of the canvas floats the panel (the canvas keeps its own space).
        if (!(zone === 'center' && g.dataset.dockBare)) target = { group: g.dataset.dockGroup!, zone, rect };
      }
      cur = { panel, from, x: ev.clientX, y: ev.clientY, target };
      setDrag(cur);
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('dock-dragging');
      setDrag(null);
      if (!started || !cur) return;
      const l = layoutRef.current;
      const inside = (() => { const a = area(); return ev.clientX >= a.left && ev.clientX <= a.left + a.w && ev.clientY >= a.top && ev.clientY <= a.top + a.h; })();
      if (cur.target && !(cur.target.group === from && cur.target.zone === 'center')) {
        const groupSize = (() => { const g = findGroup(l, from); return g.node?.panels.length ?? g.float?.panels.length ?? 0; })();
        if (cur.target.group === from && groupSize <= 1) return; // splitting a group with itself
        onChange(dropPanel(l, panel, cur.target.group, cur.target.zone));
      } else if (!cur.target && inside) {
        const a = area();
        const f = l.floats.find((x) => x.id === from && x.panels.length === 1);
        if (f) onChange({ ...l, floats: l.floats.map((x) => (x.id === from ? { ...x, x: ev.clientX - a.left - 60, y: ev.clientY - a.top - 12 } : x)) });
        else onChange(floatPanel(l, panel, ev.clientX - a.left - 60, ev.clientY - a.top - 12));
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const close = (panel: string) => (onClose ? onClose(panel) : onChange(removePanel(layoutRef.current, panel)));
  const setActive = (groupId: string, panel: string) => {
    const l = clone(layoutRef.current);
    const g = findGroup(l, groupId);
    if (g.node) g.node.active = panel;
    if (g.float) g.float.active = panel;
    onChange(l);
  };

  const tabStrip = (groupId: string, ps: string[], active: string, extra?: ReactNode, onStripDown?: (e: React.PointerEvent) => void) => (
    <div className="dock-tabstrip" role="tablist" onPointerDown={onStripDown} onDoubleClick={(e) => { if ((e.target as HTMLElement).closest('.dock-tab-close')) return; if (!onStripDown) onMaximize(maximized === groupId ? null : groupId); }}>
      {ps.map((p) => {
        const spec = byId.get(p);
        if (!spec) return null;
        return (
          <div key={p} role="tab" aria-selected={p === active} className={cx('dock-tab', p === active && 'active', drag?.panel === p && 'dragging')}
            onPointerDown={(e) => { e.stopPropagation(); setActive(groupId, p); startTabDrag(e, p, groupId); }} title={spec.title}>
            <Icon name={spec.icon} size={13} />
            <span className="dock-tab-label">{spec.title}</span>
            {spec.badge !== undefined && spec.badge !== null && spec.badge !== 0 && <span className="badge">{spec.badge}</span>}
            {!spec.fixed && <button type="button" className="dock-tab-close" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); close(p); }} aria-label="×"><Icon name="close" size={11} /></button>}
          </div>
        );
      })}
      <div className="grow" />
      {extra}
    </div>
  );

  const group = (n: Extract<DockNode, { type: 'tabs' }>) => {
    const spec = byId.get(n.active) || byId.get(n.panels[0]);
    const canvasOnly = n.panels.length === 1 && byId.get(n.panels[0])?.fixed;
    return (
      <div key={n.id} className={cx('dock-group', canvasOnly && 'bare')} data-dock-group={n.id} data-dock-bare={canvasOnly ? '1' : undefined}>
        {!canvasOnly && tabStrip(n.id, n.panels, n.active)}
        <div className="dock-body">{spec?.render()}</div>
      </div>
    );
  };

  const resize = (e: React.PointerEvent, s: Extract<DockNode, { type: 'split' }>, i: number) => {
    e.preventDefault();
    const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const total = s.dir === 'row' ? box.width : box.height;
    const p0 = s.dir === 'row' ? e.clientX : e.clientY;
    const a0 = s.sizes[i], b0 = s.sizes[i + 1];
    const min = 70 / Math.max(1, total);
    document.body.classList.add(s.dir === 'row' ? 'resizing-x' : 'resizing-y');
    const move = (ev: PointerEvent) => {
      const d = ((s.dir === 'row' ? ev.clientX : ev.clientY) - p0) / Math.max(1, total);
      const a = Math.max(min, Math.min(a0 + b0 - min, a0 + d));
      const l = clone(layoutRef.current);
      const walk = (n: DockNode): void => { if (n.type === 'split') { if (n.id === s.id) { n.sizes[i] = a; n.sizes[i + 1] = a0 + b0 - a; } else n.children.forEach(walk); } };
      walk(l.root);
      onChange(l);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing-x', 'resizing-y'); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const node = (n: DockNode): ReactNode => {
    if (n.type === 'tabs') return group(n);
    return (
      <div key={n.id} className={cx('dock-split', n.dir)}>
        {n.children.map((c, i) => (
          <DockCell key={c.id} size={n.sizes[i]} last={i === n.children.length - 1} dir={n.dir} onResize={(e) => resize(e, n, i)}>{node(c)}</DockCell>
        ))}
      </div>
    );
  };

  let maxNode: DockNode | null = null;
  if (maximized) { const walk = (n: DockNode) => { if (n.id === maximized) maxNode = n; else if (n.type === 'split') n.children.forEach(walk); }; walk(layout.root); }

  return (
    <DockCtx.Provider value={api}>
      <div className="dock-area" ref={rootRef}>
        {node(maxNode || layout.root)}
        {layout.floats.map((f, i) => (
          <FloatWindow key={f.id} win={f} z={20 + i} area={area} onChange={(w) => onChange({ ...layoutRef.current, floats: layoutRef.current.floats.map((x) => (x.id === f.id ? w : x)) })}
            onFront={() => { const l = layoutRef.current; if (l.floats[l.floats.length - 1]?.id !== f.id) onChange({ ...l, floats: [...l.floats.filter((x) => x.id !== f.id), f] }); }}
            strip={(onDown) => tabStrip(f.id, f.panels, f.active, null, onDown)}>
            {(byId.get(f.active) || byId.get(f.panels[0]))?.render()}
          </FloatWindow>
        ))}
        {drag && drag.target && (() => {
          const a = area();
          const r = drag.target.rect;
          const z = drag.target.zone;
          let x = r.left - a.left, y = r.top - a.top, w = r.width, h = r.height;
          if (z === 'left') w /= 2; else if (z === 'right') { x += w / 2; w /= 2; } else if (z === 'top') h /= 2; else if (z === 'bottom') { y += h / 2; h /= 2; }
          return <div className="dock-drop" style={{ left: x, top: y, width: w, height: h }} />;
        })()}
        {drag && <div className="dock-ghost" style={{ left: drag.x - area().left + 10, top: drag.y - area().top + 10 }}><Icon name={byId.get(drag.panel)?.icon || 'panel'} size={13} />{byId.get(drag.panel)?.title}</div>}
      </div>
    </DockCtx.Provider>
  );
}

function DockCell({ size, last, dir, onResize, children }: { size: number; last: boolean; dir: 'row' | 'col'; onResize: (e: React.PointerEvent) => void; children: ReactNode }) {
  return (
    <>
      <div className="dock-cell" style={{ flex: `${Math.max(0.0001, size)} 1 0` }}>{children}</div>
      {!last && <div className={cx('dock-resizer', dir)} onPointerDown={onResize} role="separator" aria-orientation={dir === 'row' ? 'vertical' : 'horizontal'} />}
    </>
  );
}

function FloatWindow({ win, z, area, onChange, onFront, strip, children }: {
  win: FloatWin; z: number; area: () => { w: number; h: number }; onChange: (w: FloatWin) => void; onFront: () => void;
  strip: (onDown: (e: React.PointerEvent) => void) => ReactNode; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the window inside the area when the area shrinks.
  useLayoutEffect(() => {
    const a = area();
    const x = Math.min(win.x, Math.max(0, a.w - 80)), y = Math.min(win.y, Math.max(0, a.h - 40));
    if (x !== win.x || y !== win.y) onChange({ ...win, x, y });
  });
  const drag = (e: React.PointerEvent, mode: 'move' | 'size') => {
    if (e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('.dock-tab')) return;
    e.preventDefault();
    onFront();
    const x0 = e.clientX, y0 = e.clientY, w0 = { ...win };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      const a = area();
      if (mode === 'move') onChange({ ...w0, x: Math.max(-w0.w + 80, Math.min(a.w - 80, w0.x + dx)), y: Math.max(0, Math.min(a.h - 30, w0.y + dy)) });
      else onChange({ ...w0, w: Math.max(220, w0.w + dx), h: Math.max(140, w0.h + dy) });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div ref={ref} className="dock-float" style={{ left: win.x, top: win.y, width: win.w, height: win.h, zIndex: z }} data-dock-group={win.id} data-dock-float="1" onPointerDown={onFront}>
      {strip((e) => drag(e, 'move'))}
      <div className="dock-body">{children}</div>
      <span className="dock-float-size" onPointerDown={(e) => drag(e, 'size')} />
    </div>
  );
}

/** Keep a layout in localStorage. */
export function useStoredLayout(key: string, make: () => DockLayout, known: Set<string>, fixed: string[]): [DockLayout, (l: DockLayout) => void] {
  const [l, setL] = useState<DockLayout>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || 'null');
      if (validLayout(raw, known, fixed)) return pruneUnknown(raw, known);
    } catch { /* ignore */ }
    return make();
  });
  const timer = useRef<number>(0);
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { try { localStorage.setItem(key, JSON.stringify(l)); } catch { /* ignore */ } }, 300);
  }, [l]);
  return [l, setL];
}
