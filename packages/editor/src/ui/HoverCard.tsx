/**
 * Hover cards: a small card that appears when the pointer rests on something for a moment and
 * stays while the pointer moves onto it (so its buttons can be clicked). Used for manuscript links
 * on paragraphs, story nodes and dialogue lines. Nothing shows until the pointer rests.
 */
import { ReactNode, useLayoutEffect, useRef, useState } from 'react';

interface HoverState { el: HTMLElement; render: () => ReactNode; side: 'right' | 'below' | 'left'; key: number }

let setState: ((s: HoverState | null) => void) | null = null;
let openTimer = 0;
let closeTimer = 0;
let current: HoverState | null = null;

export function hoverOpen(el: HTMLElement, render: () => ReactNode, opts: { delay?: number; side?: HoverState['side'] } = {}): void {
  clearTimeout(closeTimer);
  clearTimeout(openTimer);
  if (current?.el === el) return;
  openTimer = window.setTimeout(() => {
    if (!el.isConnected) return;
    current = { el, render, side: opts.side || 'right', key: Date.now() };
    setState?.(current);
  }, opts.delay ?? 450);
}

export function hoverClose(ms = 160): void {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => { current = null; setState?.(null); }, ms);
}

export function hoverCloseNow(): void {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  current = null;
  setState?.(null);
}

/** Props that give an element a hover card. `render` returning null shows nothing. */
export function hoverProps(render: () => ReactNode, opts: { delay?: number; side?: HoverState['side'] } = {}) {
  return {
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { if (e.buttons || e.pointerType === 'touch') return; hoverOpen(e.currentTarget, render, opts); },
    onPointerLeave: () => hoverClose(),
    onPointerDown: () => { clearTimeout(openTimer); },
  };
}

export function HoverCardHost() {
  const [s, set] = useState<HoverState | null>(null);
  setState = set;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (!s || !ref.current) { setPos(null); return; }
    const r = s.el.getBoundingClientRect();
    const b = ref.current.getBoundingClientRect();
    let x = s.side === 'below' ? r.left : s.side === 'left' ? r.left - b.width - 8 : r.right + 8;
    let y = s.side === 'below' ? r.bottom + 6 : r.top - 4;
    if (x + b.width > window.innerWidth - 8) x = Math.max(8, r.left - b.width - 8);
    if (x < 8) x = 8;
    if (y + b.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - b.height - 8);
    setPos({ x: Math.round(x), y: Math.round(y) });
  }, [s?.key]);
  useLayoutEffect(() => {
    if (!s) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== 'Escape') return; if (e.type === 'pointerdown' && ref.current?.contains(e.target as Node)) return; hoverCloseNow(); };
    const wheel = (e: Event) => { if (!ref.current?.contains(e.target as Node)) hoverCloseNow(); };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('wheel', wheel, true);
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', close, true); window.removeEventListener('wheel', wheel, true); };
  }, [s?.key]);
  if (!s) return null;
  const body = s.render();
  if (!body) return null;
  return (
    <div ref={ref} className="hover-card" role="dialog" style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
      onPointerEnter={() => clearTimeout(closeTimer)} onPointerLeave={() => hoverClose()}>
      {body}
    </div>
  );
}
