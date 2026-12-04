/**
 * A transition graph in its own tab (2.1): the node graph, and a preview that plays the
 * transition between two pages of the story (or two sample pictures) on a loop or at a fixed
 * point. "Used by" lists the pages, connections and the project default that use it.
 */
import { useEffect, useRef, useState } from 'react';
import type { EffectGraph, SceneData } from '@vne/core';
import { hasSceneData } from '@vne/core';
import { CanvasPool, ShaderRunner, drawTransitionGraph } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { FxGraph } from '../effects/FxGraph';
import { Button, Field, NumberInput, Select, TextInput, Toggle } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { pageCanvas } from '../ai/snapshot';
import { TRANSITION_TAB } from './TransitionField';

function sample(label: string, a: string, b: string, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, a); gr.addColorStop(1, b);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = `600 ${Math.round(h / 5)}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, w / 2, h / 2);
  return c;
}

/** Where a transition graph is used. */
export function transitionUses(session: ProjectSession, graphId: string): { label: string; nodeId?: string; edgeId?: string }[] {
  const p = session.project, t = session.i18n.t;
  const out: { label: string; nodeId?: string; edgeId?: string }[] = [];
  if (p.settings.defaultTransition?.type === 'graph' && p.settings.defaultTransition.graphId === graphId) out.push({ label: t('settings.defaultTransition') });
  for (const n of Object.values(p.nodes)) if (hasSceneData(n) && (n.data as SceneData).transition?.type === 'graph' && (n.data as SceneData).transition?.graphId === graphId) out.push({ label: n.name, nodeId: n.id });
  for (const n of Object.values(p.nodes)) if (n.type === 'core.transition' && (n.data as any).transition?.type === 'graph' && (n.data as any).transition.graphId === graphId) out.push({ label: `${t('node.transition')}: ${n.name}`, nodeId: n.id });
  for (const e of p.edges) if (e.transition?.type === 'graph' && e.transition.graphId === graphId) out.push({ label: `${p.nodes[e.from.node]?.name || '?'} → ${p.nodes[e.to.node]?.name || '?'}`, edgeId: e.id });
  return out;
}

export function TransitionWorkspace({ session, graphId }: { session: ProjectSession; graphId: string }) {
  useSession(session);
  const t = useT();
  const graph = (session.project.transitionGraphs || []).find((g) => g.id === graphId) || null;
  const frameRef = useRef<() => void>(() => {});
  const scenes = Object.values(session.project.nodes).filter((n) => n.type === 'core.scene');
  const [fromId, setFrom] = useState<string>('');
  const [toId, setTo] = useState<string>('');
  const [dur, setDur] = useState(1);
  const [loop, setLoop] = useState(true);
  const [at, setAt] = useState(0.5);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pics = useRef<{ from: HTMLCanvasElement; to: HTMLCanvasElement } | null>(null);
  const deps = useRef({ pool: new CanvasPool(), shaders: new ShaderRunner() });
  const graphRef = useRef<EffectGraph | null>(graph);
  graphRef.current = graph;
  const [errors, setErrors] = useState<string[]>([]);

  // The two pictures: chosen pages, or samples.
  useEffect(() => {
    let alive = true;
    const { width: W, height: H } = session.project.settings.resolution;
    const k = Math.min(1, 640 / Math.max(W, H));
    const w = Math.round(W * k), h = Math.round(H * k);
    (async () => {
      const from = fromId ? await pageCanvas(session, fromId, 640).catch(() => null) : null;
      const to = toId ? await pageCanvas(session, toId, 640).catch(() => null) : null;
      if (!alive) return;
      pics.current = { from: from || sample('A', '#c0392b', '#f39c12', w, h), to: to || sample('B', '#1f3b5c', '#3498db', w, h) };
    })();
    return () => { alive = false; };
  }, [fromId, toId, session.project.settings.resolution.width, session.project.settings.resolution.height]);

  // Play it.
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    let lastErr = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const c = canvasRef.current, pp = pics.current, g = graphRef.current;
      if (!c || !pp || !g) return;
      if (c.width !== pp.to.width || c.height !== pp.to.height) { c.width = pp.to.width; c.height = pp.to.height; }
      const elapsed = (performance.now() - t0) / 1000;
      const cycle = dur + 0.8;
      const p = loop ? Math.min(1, Math.max(0, ((elapsed % cycle) - 0.4) / Math.max(0.05, dur))) : at;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      const errs: string[] = [];
      try {
        drawTransitionGraph(ctx, { engine: session.engine, project: session.project, pool: deps.current.pool, shaders: deps.current.shaders, vars: { get: () => 0 } as any, assets: session.assets, time: elapsed }, g, pp.from, pp.to, p, dur, {}, errs);
      } catch (err: any) { errs.push(String(err?.message || err)); }
      deps.current.pool.releaseAll();
      const e = errs[0] || '';
      if (e !== lastErr) { lastErr = e; setErrors(errs); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dur, loop, at, session]);

  if (!graph) return <div className="effects-empty"><p className="muted">{t('tr.missing')}</p></div>;
  const edit = (label: string, fn: (g: EffectGraph) => void, mk?: string) => session.update(label, (d) => { const g = (d.transitionGraphs || []).find((x) => x.id === graphId); if (g) fn(g); }, mk ? { mergeKey: mk } : undefined);
  const uses = transitionUses(session, graphId);
  const pageOptions = [{ value: '', label: t('tr.sample') }, ...scenes.map((n) => ({ value: n.id, label: n.name }))];

  return (
    <div className="effects-panel transition-ws">
      <div className="fx-side">
        <div className="side-head"><span><Icon name="transition" size={13} /> {t('tr.graph')}</span></div>
        <Field label={t('common.name')}><TextInput value={graph.name} onChange={(v) => edit(t('common.rename'), (g) => { g.name = v; }, 'trname')} /></Field>
        <div className="tr-preview"><canvas ref={canvasRef} /></div>
        <div className="row-inline">
          <Toggle value={loop} onChange={setLoop} label={t('tr.loop')} />
          {!loop && <input type="range" min={0} max={1} step={0.01} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={t('tr.port.progress')} />}
        </div>
        <Field label={t('tr.previewDuration')}><NumberInput value={dur} min={0.1} max={10} step={0.1} unit="s" onChange={(v) => setDur(v)} /></Field>
        <Field label={t('tr.fromPage')}><Select value={fromId} options={pageOptions} onChange={setFrom} /></Field>
        <Field label={t('tr.toPage')}><Select value={toId} options={pageOptions} onChange={setTo} /></Field>
        {errors.length ? <div className="issue error"><Icon name="error" size={14} />{errors[0]}</div> : null}
        <div className="row-label">{t('tr.usedBy')}</div>
        {uses.length ? <div className="tr-uses">{uses.map((u, i) => (
          <button key={i} type="button" className="chip" onClick={() => {
            if (u.nodeId && session.project.nodes[u.nodeId]?.type === 'core.transition') session.focusNode(u.nodeId);
            else if (u.nodeId) session.openNode(u.nodeId);
            else if (u.edgeId) { session.setUI({ active: 0, selection: { nodes: [], edges: [u.edgeId] } }); }
          }}>{u.label}</button>
        ))}</div> : <div className="muted small">{t('tr.unused')}</div>}
        <div className="grow" />
        <p className="muted small">{t('tr.help')}</p>
        <Button small icon="trash" kind="ghost" onClick={async () => {
          if (uses.length && !(await store.confirm(t('tr.deleteTitle'), t('tr.deleteUsed', { n: uses.length }), t('common.delete'), true))) return;
          session.update(t('tr.delete'), (d) => {
            d.transitionGraphs = (d.transitionGraphs || []).filter((g) => g.id !== graphId);
            const clear = (tr: any) => !(tr?.type === 'graph' && tr.graphId === graphId);
            for (const n of Object.values(d.nodes)) if (hasSceneData(n) && !clear((n.data as SceneData).transition)) (n.data as SceneData).transition = null;
            for (const e of d.edges) if (!clear(e.transition)) delete e.transition;
            for (const n of Object.values(d.nodes)) if (n.type === 'core.transition' && !clear((n.data as any).transition)) (n.data as any).transition = null;
            if (!clear(d.settings.defaultTransition)) d.settings.defaultTransition = { type: 'fade', duration: d.settings.defaultTransition.duration || 0.6, params: {} };
          });
          const i = session.ui.tabs.findIndex((x) => x.kind === 'custom' && x.id === `${TRANSITION_TAB}${graphId}`);
          if (i >= 0) session.closeTab(i);
        }}>{t('tr.delete')}</Button>
      </div>
      <FxGraph session={session} graph={graph} edit={edit} kind="transition" probeKey={`transition:${graphId}`} frameRef={frameRef} />
    </div>
  );
}
