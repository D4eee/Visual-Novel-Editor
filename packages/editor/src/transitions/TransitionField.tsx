/**
 * Picking a transition (2.1): the built-in ones, the project's transition graphs, ready-made
 * graphs (copied into the project when picked) and a new empty graph. Used for a page's
 * entrance, the project default and story connections.
 */
import type { Project, TransitionRef } from '@vne/core';
import { TRANSITION_PRESETS, ensureTransitionPreset, newId } from '@vne/core';
import { tidyNodeGraph } from '../graph/layout';
import type { ProjectSession } from '../state/session';
import { Field, Select, NumberInput, ColorInput, Button } from '../ui/controls';

export const TRANSITION_TAB = 'transition:';

/** Open a transition graph in its own tab. */
export function openTransitionGraph(session: ProjectSession, graphId: string): void {
  session.openCustom(`${TRANSITION_TAB}${graphId}`);
}

/** A new empty transition graph (last page → cross-fade → output). Mutates the project. */
export function newTransitionGraph(project: Project, name: string): string {
  const id = newId('trg');
  const k = (p: string) => newId(p);
  const from = k('trn'), to = k('trn'), pr = k('trn'), w = k('trn'), out = k('trn');
  (project.transitionGraphs ||= []).push({
    id, name, kind: 'transition', params: [],
    nodes: [
      { id: from, type: 'tr.from', x: 40, y: 40, values: {} }, { id: to, type: 'tr.to', x: 40, y: 200, values: {} }, { id: pr, type: 'tr.progress', x: 40, y: 360, values: {} },
      { id: w, type: 'tr.wipe', x: 380, y: 60, values: {} }, { id: out, type: 'fx.output', x: 700, y: 60, values: {} },
    ],
    edges: [
      { id: k('tre'), from: { node: from, port: 'image' }, to: { node: w, port: 'from' } }, { id: k('tre'), from: { node: to, port: 'image' }, to: { node: w, port: 'to' } },
      { id: k('tre'), from: { node: pr, port: 'eased' }, to: { node: w, port: 'progress' } }, { id: k('tre'), from: { node: w, port: 'image' }, to: { node: out, port: 'image' } },
    ],
  });
  return id;
}

export function transitionLabel(session: ProjectSession, tr: TransitionRef | null | undefined): string {
  const t = session.i18n.t;
  if (!tr) return '';
  if (tr.type === 'graph') return (session.project.transitionGraphs || []).find((g) => g.id === tr.graphId)?.name || t('tr.missing');
  const d = session.engine.transitions.get(tr.type);
  return d ? t(d.label) : tr.type;
}

/**
 * `value` null = use what comes next (`inheritLabel`); without `inheritLabel` a transition is required.
 * `apply` receives a mutator for the project draft, so picking a ready-made graph can add it.
 */
/** Built-in transitions with the same look as a ready-made graph: Dissolve = Cross-fade, Blinds = Blinds. */
const SUPERSEDED = new Set(['dissolve', 'blinds']);

export function TransitionField({ session, value, label, inheritLabel, apply }: {
  session: ProjectSession; value: TransitionRef | null | undefined; label: string; inheritLabel?: string;
  apply: (actionLabel: string, fn: (draft: Project, current: TransitionRef | null) => TransitionRef | null, mergeKey?: string) => void;
}) {
  const t = session.i18n.t;
  const graphs = session.project.transitionGraphs || [];
  const inProject = new Set(graphs.map((g) => g.presetId).filter(Boolean));
  const val = !value ? '' : value.type === 'graph' ? `graph:${value.graphId}` : `t:${value.type}`;
  const options = [
    ...(inheritLabel ? [{ value: '', label: inheritLabel }] : []),
    // Built-ins that a ready-made graph repeats are listed only where they are already in use (2.1.1).
    ...session.engine.transitions.list().filter((x) => !SUPERSEDED.has(x.id) || val === `t:${x.id}`).map((x) => ({ value: `t:${x.id}`, label: t(x.label), group: t('tr.builtIn') })),
    ...graphs.map((g) => ({ value: `graph:${g.id}`, label: g.name, group: t('tr.project') })),
    ...TRANSITION_PRESETS.filter((p) => !inProject.has(p.id)).map((p) => ({ value: `preset:${p.id}`, label: t(p.label), group: t('tr.readyMade') })),
    { value: 'new', label: t('tr.new'), group: t('tr.project') },
  ];
  const dur = value?.duration ?? 0.8;
  const pick = (v: string) => apply(t('scene.edit'), (draft) => {
    if (!v) return null;
    if (v.startsWith('t:')) return { type: v.slice(2), duration: dur, params: {} };
    if (v.startsWith('graph:')) return { type: 'graph', graphId: v.slice(6), duration: dur };
    if (v.startsWith('preset:')) { const had = (draft.transitionGraphs || []).length; const g = ensureTransitionPreset(draft, v.slice(7)); if (g && (draft.transitionGraphs || []).length > had) { tidyNodeGraph(session.engine, g); const pr = TRANSITION_PRESETS.find((x) => x.id === v.slice(7)); if (pr) g.name = t(pr.label); } return g ? { type: 'graph', graphId: g.id, duration: dur } : null; }
    if (v === 'new') { const id = newTransitionGraph(draft, t('tr.newName', { n: (draft.transitionGraphs || []).length + 1 })); setTimeout(() => openTransitionGraph(session, id), 0); return { type: 'graph', graphId: id, duration: dur }; }
    return null;
  });
  const def = value && value.type !== 'graph' ? session.engine.transitions.get(value.type) : null;
  const setParam = (key: string, v: any) => apply(t('scene.edit'), (_d, cur) => (cur ? { ...cur, params: { ...(cur.params || {}), [key]: v } } : cur));
  return (
    <>
      <Field label={label}><Select value={val} options={options} onChange={pick} /></Field>
      {value && (
        <>
          <Field label={t('scene.duration')}><NumberInput value={value.duration} min={0} step={0.1} unit="s" onChange={(v) => apply(t('scene.edit'), (_d, cur) => (cur ? { ...cur, duration: v } : cur), 'trdur')} /></Field>
          {def?.params?.map((p) => (
            <Field key={p.key} label={t(p.label)}>
              {p.type === 'color' ? <ColorInput value={String(value.params?.[p.key] ?? p.default)} onChange={(v) => setParam(p.key, v)} />
                : p.type === 'select' ? <Select value={String(value.params?.[p.key] ?? p.default)} options={(p.options || []).map((o) => ({ value: String(o.value), label: t(o.label) }))} onChange={(v) => setParam(p.key, v)} />
                  : <NumberInput value={Number(value.params?.[p.key] ?? p.default)} min={p.min} max={p.max} step={0.05} onChange={(v) => setParam(p.key, v)} />}
            </Field>
          ))}
          {value.type === 'graph' && value.graphId && <Button small icon="transition" onClick={() => openTransitionGraph(session, value.graphId!)}>{t('tr.edit')}</Button>}
        </>
      )}
    </>
  );
}
