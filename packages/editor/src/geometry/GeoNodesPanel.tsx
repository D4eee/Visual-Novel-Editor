/**
 * Geometry nodes editor: a node graph on an element that moves it, makes copies of it and
 * bends it with math (time, waves, noise, index of each copy…), and turns its bones.
 * Opened from the element's right-click menu (canvas or layers panel) or the inspector.
 */
import { useEffect, useRef, useState } from 'react';
import type { EffectNode, GeoGraph, GeoPortDef, Layer, SceneData } from '@vne/core';
import { migrateValueNodes } from '@vne/core';
import { GEO_PRESETS, bonesOf } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT } from '../state/store';
import { sceneOf, updateScene } from '../scene/sceneOps';
import { NodeGraphEditor } from '../graph/NodeGraphEditor';
import { Button, IconButton, NumberInput, ColorInput, Select, Toggle, Empty, TextInput } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu, MenuItem } from '../ui/Menu';
import { addBone, bindBones, setDeform, unbindBones, removeGeometry } from './geoOps';
import { effectGraphOf } from '@vne/core';

const TYPE_COLORS: Record<string, string> = { number: '#6cc4ff', vector: '#8f7cff', color: '#f08cc0', boolean: '#c48cff', geometry: '#3ecf8e', deform: '#f2a65a', any: '#9aa0b4' };
const CAT_COLORS: Record<string, string> = { input: '#4fc3c8', output: '#3ecf8e', instance: '#3ecf8e', transform: '#2fb380', deform: '#f2a65a', value: '#6cc4ff', math: '#6cc4ff', vector: '#8f7cff', bone: '#5ad1ff', drive: '#ef8f5f', module: '#25a89c' };
const CAT_ICONS: Record<string, string> = { input: 'jumpIn', output: 'jumpOut', instance: 'boxes', transform: 'move', deform: 'spline', value: 'hash', math: 'hash', vector: 'move', bone: 'bone', drive: 'link', module: 'module' };
const CATS = ['input', 'value', 'math', 'vector', 'instance', 'transform', 'deform', 'bone', 'drive', 'output', 'module'];

export function geoCompatible(a: string, b: string): boolean {
  if (a === b) return true;
  if ((a === 'number' && b === 'boolean') || (a === 'boolean' && b === 'number')) return true;
  if (a === 'number' && b === 'vector') return true;
  return false;
}

export function GeoNodesPanel({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const scene = sceneOf(session, nodeId)!;
  const ui = session.sceneUI(nodeId);
  const layer = scene.layers.find((l) => l.id === ui.selectedLayers[0]);
  const frameRef = useRef<() => void>(() => {});
  const refit = () => setTimeout(() => frameRef.current(), 30);
  const defs = session.engine.geoNodes;
  // Frame the graph when the editor opens (and when another element is picked).
  useEffect(() => { refit(); }, [layer?.id]);

  if (!layer) return <Empty icon="geoNodes" title={t('geo.selectLayer')}>{t('geo.selectLayerText')}</Empty>;
  const graph: GeoGraph | null = layer.geometry || null;

  const edit = (label: string, fn: (g: GeoGraph) => void, mk?: string) => updateScene(session, nodeId, label, (s) => {
    const l = s.layers.find((x) => x.id === layer.id);
    if (!l) return;
    if (!l.geometry) l.geometry = { nodes: [], edges: [] };
    fn(l.geometry);
  }, mk);

  const applyPreset = (id: string) => {
    const p = GEO_PRESETS.find((x) => x.id === id)!;
    updateScene(session, nodeId, t('geo.applyPreset'), (s) => { const l = s.layers.find((x) => x.id === layer.id); if (l) { const g = p.make(); migrateValueNodes(g); l.geometry = g; } });
    refit();
  };

  const presetBar = (
    <div className="preset-grid geo-presets">
      {GEO_PRESETS.map((p) => <button key={p.id} type="button" className="preset" onClick={() => applyPreset(p.id)} title={t(`${p.label}.hint`)}><Icon name={p.id === 'empty' ? 'plus' : 'geoNodes'} size={15} /><span>{t(p.label)}</span></button>)}
    </div>
  );

  if (!graph) {
    return <div className="effects-empty"><p className="muted small">{t('geo.intro')}</p>{presetBar}</div>;
  }

  const errors = (session as any).__fxErrors?.get?.(layer.id) as string[] | undefined;

  return (
    <div className="effects-panel geo-panel">
      <div className="fx-side">
        <div className="side-head"><span><Icon name="geoNodes" size={13} /> {layer.name}</span></div>
        <div className="row-label">{t('geo.presets')}</div>
        {presetBar}
        <BonesBox session={session} nodeId={nodeId} scene={scene} layer={layer} />
        {errors?.length ? <div className="issue error"><Icon name="error" size={14} />{errors[0]}</div> : null}
        <div className="grow" />
        <p className="muted small">{t('geo.help')}</p>
        <Button small icon="trash" kind="ghost" onClick={() => removeGeometry(session, nodeId, layer.id)}>{t('geo.remove')}</Button>
      </div>
      <NodeGraphEditor
        graph={graph} edit={(label, fn, mk) => edit(label, (g) => fn(g), mk)} defs={defs as any} kind="geo" categories={CATS}
        catLabel={(c) => t(`geocat.${c}`)} catColor={(c) => CAT_COLORS[c] || '#8fa3bf'} catIcon={(c) => CAT_ICONS[c] || 'geoNodes'}
        typeColors={TYPE_COLORS} compatible={geoCompatible} nodeWidth={() => 220} frameRef={frameRef} ariaLabel={t('geo.title')} t={t}
        renderValue={(port, n, onChange) => <GeoValue port={port as GeoPortDef} node={n} layer={layer} scene={scene} session={session} onChange={onChange} />}
      />
    </div>
  );
}

/** Bones of the element: add, bind, mesh settings. Shared by the geometry editor and the inspector. */
export function BonesBox({ session, nodeId, scene, layer }: { session: ProjectSession; nodeId: string; scene: SceneData; layer: Layer }) {
  const t = session.i18n.t;
  const bones = bonesOf(scene.layers, layer.id);
  const d = layer.deform || {};
  const bound = !!d.bind;
  return (
    <div className="bones-box">
      <div className="row-label"><span><Icon name="bone" size={12} /> {t('bones.title')}</span><IconButton icon="plus" size={13} title={t('bones.add')} onClick={() => addBone(session, nodeId, layer.id)} /></div>
      {!bones.length ? <p className="muted small">{t('bones.none')}</p> : <>
        <div className="bone-list">
          {bones.map((b) => <button key={b.id} type="button" className="bone-chip" onClick={() => session.setSceneUI(nodeId, { selectedLayers: [b.id] })}><Icon name="bone" size={11} />{b.name}</button>)}
        </div>
        <div className="row-inline">
          <Button small icon="link" kind={bound ? 'ghost' : 'primary'} title={t('bones.bindHint')} onClick={() => bindBones(session, nodeId, layer.id)}>{bound ? t('bones.rebind') : t('bones.bind')}</Button>
          {bound && <Button small icon="unlink" kind="ghost" onClick={() => unbindBones(session, nodeId, layer.id)}>{t('bones.unbind')}</Button>}
        </div>
        <p className="muted small">{bound ? t('bones.boundText') : t('bones.unboundText')}</p>
      </>}
      {(bones.length > 0 || layer.geometry) && <div className="bones-settings">
        <label className="fx-value"><span>{t('bones.grid')}</span><NumberInput value={Number(d.grid ?? 16)} min={2} max={48} step={1} onChange={(v, tr) => setDeform(session, nodeId, layer.id, { grid: v }, tr ? 'deform-grid' : undefined)} /></label>
        <label className="fx-value" title={t('bones.falloffHint')}><span>{t('bones.falloff')}</span><NumberInput value={Number(d.falloff ?? 3)} min={0.5} max={8} step={0.1} onChange={(v, tr) => setDeform(session, nodeId, layer.id, { falloff: v }, tr ? 'deform-falloff' : undefined)} /></label>
        <label className="fx-value" title={t('bones.padHint')}><span>{t('bones.pad')}</span><NumberInput value={Number(d.pad ?? 64)} min={0} max={512} step={4} onChange={(v, tr) => setDeform(session, nodeId, layer.id, { pad: v }, tr ? 'deform-pad' : undefined)} /></label>
        <label className="fx-value"><span>{t('bones.showMesh')}</span><Toggle value={!!d.showMesh} onChange={(v) => setDeform(session, nodeId, layer.id, { showMesh: v })} /></label>
      </div>}
    </div>
  );
}

function GeoValue({ port, node, layer, scene, session, onChange }: { port: GeoPortDef; node: EffectNode; layer: Layer; scene: SceneData; session: ProjectSession; onChange: (v: any, transient?: boolean) => void }) {
  const t = session.i18n.t;
  const v = node.values?.[port.id] ?? port.default;
  let control: React.ReactNode = null;
  switch (port.type) {
    case 'number': control = <NumberInput value={Number(v ?? 0)} min={port.min} max={port.max} step={port.step ?? 0.1} onChange={onChange} />; break;
    case 'vector': {
      const vv = v && typeof v === 'object' ? v : { x: Number(v) || 0, y: Number(v) || 0 };
      control = <span className="vec-input">
        <NumberInput value={Number(vv.x) || 0} step={1} onChange={(x, tr) => onChange({ ...vv, x }, tr)} title="x" />
        <NumberInput value={Number(vv.y) || 0} step={1} onChange={(y, tr) => onChange({ ...vv, y }, tr)} title="y" />
      </span>;
      break;
    }
    case 'color': control = <ColorInput value={String(v ?? '#ffffff')} onChange={onChange} />; break;
    case 'boolean': control = <Toggle value={!!v} onChange={(x) => onChange(x)} />; break;
    case 'select': control = <Select value={v} options={(port.options || []).map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(x) => onChange(x)} />; break;
    case 'layer': control = <Select value={v || ''} options={[{ value: '', label: t('effects.thisLayer') }, ...scene.layers.filter((l) => l.id !== layer.id).map((l) => ({ value: l.id, label: l.name }))]} onChange={(x) => onChange(x)} />; break;
    case 'bone': {
      const bones = bonesOf(scene.layers, layer.id);
      control = <Select value={v || ''} placeholder={bones.length ? t('geo.chooseBone') : t('bones.none')} options={bones.map((b) => ({ value: b.id, label: b.name }))} onChange={(x) => onChange(x)} />;
      break;
    }
    case 'prop': {
      const target = scene.layers.find((l) => l.id === node.values?.layer) || layer;
      const props = session.engine.layerProps(target.type).filter((p) => p.type === 'number').map((p) => ({ value: p.key, label: t(p.label) }));
      const fx = target.effect ? effectGraphOf(session.project, target.effect) : null;
      for (const p of fx?.params || []) if (p.type === 'number') props.push({ value: `fx.${p.id}`, label: `${t('geo.effectParam')}: ${p.name}` });
      control = <Select value={v} options={props} onChange={(x) => onChange(x)} />;
      break;
    }
    case 'variable': control = <Select value={v || ''} placeholder={t('vars.choose')} options={session.project.variables.map((x) => ({ value: x.id, label: x.name }))} onChange={(x) => onChange(x)} />; break;
    case 'string': control = <TextInput value={String(v ?? '')} onChange={(x) => onChange(x)} />; break;
    default: return null;
  }
  return <label className="fx-value"><span>{t(port.label)}</span>{control}</label>;
}
