/**
 * Live node previews (2.1): while an effect, screen-effect or transition graph is open, the
 * renderer reports every node's outputs for that graph (globalThis.__vneFxProbe, see
 * runtime/effects.ts fxProbe). Images are drawn into small canvases on the nodes and numbers
 * are written next to their titles, a few times a second, without re-rendering React.
 */
import { useEffect, useRef } from 'react';

export interface PreviewStore { targets: Map<string, Set<HTMLElement>>; last: Map<string, number> }

const fmt = (v: number) => (Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

/** Ask the canvases to draw once (previews only arrive when a frame is drawn). */
export function requestRedraw(): void {
  if (typeof window === 'undefined') return;
  clearTimeout((requestRedraw as any).h);
  (requestRedraw as any).h = setTimeout(() => window.dispatchEvent(new Event('vne-redraw')), 30);
}

export function usePreviews(key: string | null): PreviewStore {
  const ref = useRef<PreviewStore>({ targets: new Map(), last: new Map() });
  useEffect(() => {
    if (!key) return;
    const st = ref.current;
    const probe = {
      key,
      node: (id: string, outputs: Record<string, any>) => {
        const now = performance.now();
        for (const [port, v] of Object.entries(outputs || {})) {
          const k = `${id}:${port}`;
          const set = st.targets.get(k);
          if (!set?.size) continue;
          if (now - (st.last.get(k) || 0) < 110) continue;
          st.last.set(k, now);
          for (const el of set) {
            if (el instanceof HTMLCanvasElement && v && typeof v === 'object' && 'width' in v && v.width > 0) {
              const aspect = v.height / v.width;
              const w = el.width;
              const h = Math.max(24, Math.min(160, Math.round(w * aspect)));
              if (el.height !== h) el.height = h;
              const g = el.getContext('2d');
              if (!g) continue;
              g.clearRect(0, 0, w, h);
              try { g.drawImage(v as any, 0, 0, w, h); } catch { /* a canvas from another context */ }
            } else if (el.tagName === 'SPAN' && typeof v === 'number') el.textContent = `= ${fmt(v)}`;
          }
        }
      },
    };
    (globalThis as any).__vneFxProbe = probe;
    requestRedraw();
    return () => { if ((globalThis as any).__vneFxProbe === probe) delete (globalThis as any).__vneFxProbe; };
  }, [key]);
  return ref.current;
}

function useTarget(store: PreviewStore, id: string, port: string) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const k = `${id}:${port}`;
    let set = store.targets.get(k);
    if (!set) store.targets.set(k, (set = new Set()));
    set.add(el);
    store.last.delete(k);
    requestRedraw();
    return () => { set!.delete(el); };
  }, [store, id, port]);
  return ref;
}

export function NodePreview({ store, id, port }: { store: PreviewStore; id: string; port: string }) {
  const ref = useTarget(store, id, port);
  return <canvas ref={ref as any} className="node-preview" width={188} height={106} />;
}

export function NumberPreview({ store, id, port }: { store: PreviewStore; id: string; port: string }) {
  const ref = useTarget(store, id, port);
  return <span ref={ref as any} className="node-number" />;
}
