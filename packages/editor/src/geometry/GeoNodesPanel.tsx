/**
 * Geometry nodes editor: a node graph on an element that moves it, makes copies of it and
 * bends it with math (time, waves, noise, index of each copy…), and turns its bones.
 * Opened from the element's right-click menu (canvas or layers panel) or the inspector.
 */
import { useEffect, useRef, useState } from 'react';
import type { EffectNode, GeoGraph, GeoPortDef, Layer, SceneData } from '@vne/core';
import { newId } from '@vne/core';
import { GEO_PRESETS, bonesOf } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT } from '../state/store';
import { sceneOf, updateScene } from '../scene/sceneOps';
import { GraphCanvas, GNode, GEdge, View, fitView } from '../graph/GraphCanvas';
import { Button, IconButton, NumberInput, ColorInput, Select, Toggle, Empty, TextInput } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu, MenuItem } from '../ui/Menu';
import { addBone, bindBones, setDeform, unbindBones, removeGeometry } from './geoOps';
import { effectGraphOf } from '@vne/core';

const TYPE_COLORS: Record<string, string> = { number: '#6cc4ff', vector: '#8f7cff', color: '#f08cc0', boolean: '#c48cff', geometry: '#3ecf8e', deform: '#f2a65a' };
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
  const [view, setView] = useState<View>({ x: 40, y: 30, zoom: 0.85 });
  const [sel, setSel] = useState<{ nodes: string[]; edges: string[] }>({ nodes: [], edges: [] });
  const ref = useRef<HTMLDivElement>(null);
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
    updateScene(session, nodeId, t('geo.applyPreset'), (s) => { const l = s.layers.find((x) => x.id === layer.id); if (l) l.geometry = p.make(); });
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

  const connectedIn = new Set(graph.edges.map((e) => `${e.to.node}:${e.to.port}`));
  const errors = (session as any).__fxErrors?.get?.(layer.id) as string[] | undefined;
  const gnodes: GNode[] = graph.nodes.map((n) => {
    const def = defs.get(n.type);
    const linkable = (p: GeoPortDef) => !p.inlineOnly;
    const ins = (def?.inputs || []).filter(linkable).map((p) => ({ id: p.id, label: t(p.label), type: p.type, color: TYPE_COLORS[p.type] || '#9aa0b4' }));
    const outs = (def?.outputs || []).map((p) => ({ id: p.id, label: t(p.label), type: p.type, color: TYPE_COLORS[p.type] || '#9aa0b4' }));
    const inline = (def?.inputs || []).filter((p) => p.inlineOnly || (!connectedIn.has(`${n.id}:${p.id}`) && p.type !== 'geometry' && p.type !== 'deform'));
    const cat = def ? (def.owner && def.owner !== 'core' ? 'module' : def.category) : 'module';
    return {
      id: n.id, x: n.x, y: n.y, width: 220,
      title: def ? t(def.label) : n.type, subtitle: def ? t(`geocat.${cat}`) : t('effects.missingNode'),
      color: def ? CAT_COLORS[cat] || '#8fa3bf' : '#ef5f6b', icon: CAT_ICONS[cat] || 'geoNodes',
      inputs: ins, outputs: outs, status: def ? null : 'error',
      body: inline.length ? <div className="fx-values" data-nodrag>{inline.map((p) => <GeoValue key={p.id} port={p} node={n} layer={layer} scene={scene} session={session}
        onChange={(v, tr) => edit(t('effects.editValue'), (g) => { const x = g.nodes.find((y) => y.id === n.id)!; x.values = { ...x.values, [p.id]: v }; }, tr ? `geov-${n.id}-${p.id}` : undefined)} />)}</div> : undefined,
    };
  });
  const gedges: GEdge[] = graph.edges.map((e) => {
    const from = graph.nodes.find((n) => n.id === e.from.node);
    const port = from && defs.get(from.type)?.outputs.find((p) => p.id === e.from.port);
    return { id: e.id, from: e.from, to: e.to, color: TYPE_COLORS[port?.type || 'number'] || '#9aa0b4' };
  });
  const portType = (nid: string, port: string, side: 'in' | 'out') => {
    const n = graph.nodes.find((x) => x.id === nid);
    const def = n && defs.get(n.type);
    return (side === 'in' ? def?.inputs : def?.outputs)?.find((p) => p.id === port)?.type;
  };

  const addNode = (type: string, at?: { x: number; y: number }, link?: { node: string; port: string; side: 'in' | 'out'; type: string }) => {
    const def = defs.get(type)!;
    const id = newId('gn');
    const pos = at || { x: (200 - view.x) / view.zoom, y: (120 - view.y) / view.zoom };
    edit(t('effects.addNode'), (g) => {
      g.nodes.push({ id, type, x: Math.round(pos.x), y: Math.round(pos.y), values: {} });
      if (!link) return;
      if (link.side === 'out') {
        const ip = def.inputs.find((p) => !p.inlineOnly && geoCompatible(link.type, p.type));
        if (ip) g.edges.push({ id: newId('ge'), from: { node: link.node, port: link.port }, to: { node: id, port: ip.id } });
      } else {
        const op = def.outputs.find((p) => geoCompatible(p.type, link.type));
        if (op) { g.edges = g.edges.filter((e) => !(e.to.node === link.node && e.to.port === link.port)); g.edges.push({ id: newId('ge'), from: { node: id, port: op.id }, to: { node: link.node, port: link.port } }); }
      }
    });
    setSel({ nodes: [id], edges: [] });
  };

  const menuItems = (onPick: (type: string) => void, filter?: (d: any) => boolean): MenuItem[] => {
    const items: MenuItem[] = [];
    for (const c of CATS) {
      const list = defs.list().filter((d) => (d.owner && d.owner !== 'core' ? 'module' : d.category) === c && (!filter || filter(d)));
      if (!list.length) continue;
      items.push({ header: true, label: t(`geocat.${c}`) });
      for (const d of list) items.push({ label: t(d.label), icon: CAT_ICONS[c], hint: t(`${d.label}.hint`) !== `${d.label}.hint` ? t(`${d.label}.hint`) : undefined, onClick: () => onPick(d.id) });
    }
    return items;
  };

  const frame = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setView(fitView(graph.nodes.map((n) => ({ x: n.x, y: n.y, width: 230 })), r.width, r.height, 40));
  };
  frameRef.current = frame;
  const deleteSel = () => edit(t('effects.delete'), (g) => {
    g.nodes = g.nodes.filter((n) => !sel.nodes.includes(n.id));
    g.edges = g.edges.filter((e) => !sel.edges.includes(e.id) && !sel.nodes.includes(e.from.node) && !sel.nodes.includes(e.to.node));
  });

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
      <div className="fx-graph" ref={ref}>
        <GraphCanvas
          nodes={gnodes} edges={gedges} view={view} onView={setView} grid={10}
          selectedNodes={new Set(sel.nodes)} selectedEdges={new Set(sel.edges)}
          onSelect={(nodes, edges) => setSel({ nodes, edges })}
          onMove={(pos) => edit(t('effects.moveNodes'), (g) => { for (const p of pos) { const n = g.nodes.find((x) => x.id === p.id); if (n) { n.x = p.x; n.y = p.y; } } })}
          canConnect={(from, to) => {
            if (from.node === to.node) return t('graph.err.selfData');
            const a = portType(from.node, from.port, 'out'), b = portType(to.node, to.port, 'in');
            return a && b && geoCompatible(a, b) ? true : t('graph.err.typeMismatch');
          }}
          onConnect={(from, to) => edit(t('graph.connect'), (g) => {
            g.edges = g.edges.filter((e) => !(e.to.node === to.node && e.to.port === to.port));
            g.edges.push({ id: newId('ge'), from, to });
          })}
          onDetachEdge={(id) => edit(t('graph.disconnect'), (g) => { g.edges = g.edges.filter((e) => e.id !== id); })}
          onDropConnection={(from, world, screen) => openMenu(screen, menuItems((type) => addNode(type, world, from), (d) => (from.side === 'out' ? d.inputs : d.outputs).some((p: GeoPortDef) => !p.inlineOnly && (from.side === 'out' ? geoCompatible(from.type, p.type) : geoCompatible(p.type, from.type)))), { search: true })}
          onCanvasDoubleClick={(world, screen) => openMenu(screen, menuItems((type) => addNode(type, world)), { search: true })}
          onContextMenu={(target, e, world) => {
            if (target.kind === 'canvas') openMenu(e as any, menuItems((type) => addNode(type, world)), { search: true });
            else openMenu(e as any, [{ label: t('common.delete'), icon: 'trash', danger: true, onClick: deleteSel }]);
          }}
          onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); } if (e.key === 'f') frame(); }}
          portsCompatible={(a, b) => geoCompatible(a.type, b.type)}
          ariaLabel={t('geo.title')}
        />
        <div className="graph-toolbar small">
          <Button small icon="plus" onClick={(e) => openMenu(e, menuItems((type) => addNode(type)), { search: true })}>{t('effects.addNode')}</Button>
          <IconButton icon="fit" size={14} title={t('graph.frameAll')} onClick={frame} />
        </div>
      </div>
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
