/**
 * Effect-type node graphs (element effects, screen effects, transitions) in the shared node
 * graph editor: categories, colors and the inline value editors of effect nodes.
 */
import type { EffectGraph, EffectNode, EffectPortDef, Layer, SceneData } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { NodeGraphEditor, PortLike } from '../graph/NodeGraphEditor';
import { NumberInput, ColorInput, Select, Toggle, TextInput, cx } from '../ui/controls';
import { GL_TRANSITION_EXAMPLE } from '@vne/runtime';
import { ReactNode } from 'react';

export const FX_TYPE_COLORS: Record<string, string> = { image: '#e6b35a', number: '#6cc4ff', color: '#f08cc0', boolean: '#c48cff', select: '#9aa0b4', string: '#9aa0b4', layer: '#9aa0b4', prop: '#9aa0b4', variable: '#9aa0b4', any: '#9aa0b4' };
const CAT_ICONS: Record<string, string> = { input: 'jumpIn', output: 'jumpOut', color: 'palette', filter: 'filter', distort: 'wand', generate: 'sparkles', composite: 'layers', math: 'hash', value: 'variable', drive: 'link', transition: 'transition', module: 'module' };
const CATS = ['transition', 'generate', 'color', 'filter', 'distort', 'composite', 'value', 'math', 'drive', 'module', 'input', 'output'];

export function fxCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  if ((a === 'number' && b === 'boolean') || (a === 'boolean' && b === 'number')) return true;
  return false;
}

export function fxCatColor(c: string): string {
  return ({ input: '#3ecf8e', output: '#3ecf8e', color: '#f08cc0', filter: '#e6b35a', distort: '#b48cf0', generate: '#f2a65a', composite: '#6c8cff', math: '#6cc4ff', value: '#4fc3c8', drive: '#ef8f5f', transition: '#e0607e', module: '#25a89c' } as Record<string, string>)[c] || '#8fa3bf';
}

export interface FxGraphProps {
  session: ProjectSession;
  graph: EffectGraph;
  edit: (label: string, fn: (g: EffectGraph) => void, mk?: string) => void;
  kind: 'effect' | 'transition' | 'post';
  /** The page the graph belongs to (element and property pickers). */
  scene?: SceneData | null;
  /** The element that owns an element effect. */
  layer?: Layer | null;
  probeKey: string | null;
  frameRef?: { current: () => void };
  toolbarExtra?: ReactNode;
}

export function FxGraph(p: FxGraphProps) {
  const { session } = p;
  const t = session.i18n.t;
  return (
    <NodeGraphEditor
      graph={p.graph} edit={(label, fn, mk) => p.edit(label, (g) => fn(g), mk)}
      defs={session.engine.effectNodes as any} kind={p.kind} categories={CATS}
      catLabel={(c) => t(`fxcat.${c}`)} catColor={fxCatColor} catIcon={(c) => CAT_ICONS[c] || 'sparkles'}
      typeColors={FX_TYPE_COLORS} compatible={fxCompatible}
      nodeWidth={(n) => (n.type === 'fx.shader' || n.type === 'tr.glsl' ? 320 : 210)}
      renderValue={(port, node, onChange) => <FxValue port={port as EffectPortDef} node={node} graph={p.graph} session={session} scene={p.scene || null} layer={p.layer || null} onChange={onChange} />}
      probeKey={p.probeKey} frameRef={p.frameRef} toolbarExtra={p.toolbarExtra}
      ariaLabel={p.kind === 'transition' ? t('tr.graph') : p.kind === 'post' ? t('post.graph') : t('effects.graph')} t={t}
    />
  );
}

/** A LUT is a .cube file among the project's other files. */
export const isLutAsset = (a: { name: string; path: string }) => /\.cube$/i.test(a.path || a.name);

export function FxValue({ port, node, graph, session, scene, layer, onChange }: { port: EffectPortDef | PortLike; node: EffectNode; graph: EffectGraph; session: ProjectSession; scene: SceneData | null; layer: Layer | null; onChange: (v: any, transient?: boolean) => void }) {
  const t = session.i18n.t;
  const pd = port as EffectPortDef;
  const v = node.values?.[port.id] ?? pd.default;
  const layers = scene?.layers || [];
  let control: React.ReactNode = null;
  switch (port.type) {
    case 'number': control = <NumberInput value={Number(v ?? 0)} min={pd.min} max={pd.max} step={pd.step ?? 0.1} onChange={onChange} />; break;
    case 'color': control = <ColorInput value={String(v ?? '#ffffff')} onChange={onChange} />; break;
    case 'boolean': control = <Toggle value={!!v} onChange={(x) => onChange(x)} />; break;
    case 'select': control = <Select value={v} options={(pd.options || []).map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(x) => onChange(x)} />; break;
    case 'layer': control = <Select value={v || ''} options={[{ value: '', label: layer ? t('effects.thisLayer') : t('common.none') }, ...layers.filter((l) => l.id !== layer?.id).map((l) => ({ value: l.id, label: l.name }))]} onChange={(x) => onChange(x)} />; break;
    case 'prop': {
      const target = layers.find((l) => l.id === node.values?.layer) || layer;
      if (!target) return null;
      control = <Select value={v} options={session.engine.layerProps(target.type).filter((x) => x.type === 'number' || x.type === 'color').map((x) => ({ value: x.key, label: t(x.label) }))} onChange={(x) => onChange(x)} />;
      break;
    }
    case 'variable': control = <Select value={v || ''} placeholder={t('vars.choose')} options={session.project.variables.map((x) => ({ value: x.id, label: x.name }))} onChange={(x) => onChange(x)} />; break;
    case 'asset': {
      const list = session.project.assets.filter((a) => (pd.assetKind === 'lut' ? isLutAsset(a) : !pd.assetKind || a.kind === pd.assetKind));
      control = <Select value={v || ''} placeholder={list.length ? t('common.choose') : pd.assetKind === 'lut' ? t('fx.noLut') : t('common.none')} options={list.map((a) => ({ value: a.id, label: a.name }))} onChange={(x) => onChange(x)} />;
      break;
    }
    case 'string':
      if (port.id === 'param') control = <Select value={v || ''} placeholder={t('effects.chooseParam')} options={graph.params.map((x) => ({ value: x.id, label: x.name }))} onChange={(x) => onChange(x)} />;
      else if (port.id === 'code') control = <textarea className={cx('input', 'code')} rows={node.type === 'tr.glsl' ? 10 : 7} defaultValue={String(v ?? (node.type === 'tr.glsl' ? GL_TRANSITION_EXAMPLE : ''))} spellCheck={false} onBlur={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />;
      else if (port.id === 'params') control = <textarea className={cx('input', 'code')} rows={2} placeholder="smoothness = 0.3" defaultValue={String(v ?? '')} spellCheck={false} onBlur={(e) => onChange(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />;
      else control = <TextInput value={String(v ?? '')} onChange={(x) => onChange(x)} />;
      break;
    default: return null;
  }
  return <label className="fx-value"><span>{t(port.label)}</span>{control}</label>;
}
