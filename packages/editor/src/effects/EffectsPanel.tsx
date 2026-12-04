import { useMemo, useRef, useState } from 'react';
import type { EffectGraph, SceneData, EffectParam } from '@vne/core';
import { newId, GLOBAL_NODE_ID } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useSession, useT, store } from '../state/store';
import { sceneOf, updateScene } from '../scene/sceneOps';
import { EFFECT_PRESETS, POST_PRESETS } from './presets';
import { tidyNodeGraph } from '../graph/layout';
import { FxGraph } from './FxGraph';
import { effectMenuItems, saveEffectAsPreset, applyEffectPreset, useEffectPresets } from './userPresets';
import { Button, IconButton, Select, Empty, TextInput, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu } from '../ui/Menu';


export function EffectsPanel({ session, nodeId, initialMode }: { session: ProjectSession; nodeId: string; initialMode?: 'layer' | 'screen' }) {
  useSession(session);
  const t = useT();
  const scene = sceneOf(session, nodeId)!;
  const ui = session.sceneUI(nodeId);
  const layer = scene.layers.find((l) => l.id === ui.selectedLayers[0]);
  const mine = useEffectPresets();
  // Element effects, or the screen effect of the whole page (2.1).
  const [modeSel, setMode] = useState<'layer' | 'screen' | null>(initialMode || null);
  const mode = modeSel || (layer ? 'layer' : 'screen');
  // Fit the view after a preset replaces the graph (the graph renders on the next pass).
  const frameRef = useRef<() => void>(() => {});
  const refit = () => setTimeout(() => frameRef.current(), 60);

  // The window's title follows the mode (it is keyed by `effectsOpen`).
  const switchMode = (m: 'layer' | 'screen') => { setMode(m); session.setSceneUI(nodeId, { effectsOpen: m === 'screen' ? 'screen' : true }); };
  const switcher = (
    <div className="seg fx-mode" role="tablist">
      <button type="button" className={cx('seg-btn', mode === 'layer' && 'active')} onClick={() => switchMode('layer')} title={t('post.elementHint')}><Icon name="sparkles" size={12} />{t('post.element')}</button>
      <button type="button" className={cx('seg-btn', mode === 'screen' && 'active')} onClick={() => switchMode('screen')} title={t('post.screenHint')}><Icon name="screenFx" size={12} />{t('post.screen')}</button>
    </div>
  );

  if (mode === 'screen') return <ScreenEffect session={session} nodeId={nodeId} scene={scene} switcher={switcher} />;
  if (!layer) {
    // Pick the element here instead of a dead end (2.1.1).
    const visual = scene.layers.filter((l) => session.engine.layerTypes.get(l.type)?.visual !== false && l.type !== 'core.bone');
    return (
      <div className="effects-empty">{switcher}
        <Empty icon="sparkles" title={t('effects.pickElement')}>{t('effects.selectLayerText')}</Empty>
        <div className="fx-pick-list">
          {visual.map((l) => <button key={l.id} type="button" className="fx-pick" onClick={() => session.setSceneUI(nodeId, { selectedLayers: [l.id] })}>
            <Icon name={(session.engine.layerTypes.get(l.type) as any)?.icon || 'layers'} size={14} /><span className="grow">{l.name}</span>{l.effect ? <Icon name="sparkles" size={12} className="muted" /> : null}
          </button>)}
          {!visual.length && <span className="muted small">{t('effects.noElements')}</span>}
        </div>
      </div>
    );
  }

  const linked = layer.effect?.kind === 'ref' ? session.project.effectGraphs.find((g) => g.id === (layer.effect as any).graphId) : null;
  const graph: EffectGraph | null = layer.effect?.kind === 'inline' ? layer.effect.graph : linked || null;

  /** Edit the graph wherever it lives (inline on the layer, or shared in the project library). */
  const edit = (label: string, fn: (g: EffectGraph) => void, mk?: string) => {
    session.update(label, (d) => {
      const s = d.nodes[nodeId].data as SceneData;
      const l = s.layers.find((x) => x.id === layer.id)!;
      if (l.effect?.kind === 'inline') fn(l.effect.graph);
      else if (l.effect?.kind === 'ref') { const g = d.effectGraphs.find((x) => x.id === (l.effect as any).graphId); if (g) fn(g); }
    }, mk ? { mergeKey: mk } : undefined);
  };

  // A camera's effect works on its whole picture, like a screen effect (2.2).
  const isCam = layer.type === 'core.camera';
  const presets = isCam ? POST_PRESETS : EFFECT_PRESETS;
  const applyPreset = (id: string) => {
    const p = presets.find((x) => x.id === id)!;
    updateScene(session, nodeId, t('effects.add'), (s) => { const l = s.layers.find((x) => x.id === layer.id)!; const g = p.make(); if (p.id !== 'empty') g.name = t(p.label); if (isCam) g.kind = 'post'; tidyNodeGraph(session.engine, g); l.effect = { kind: 'inline', graph: g }; });
    refit();
  };

  if (!graph) {
    return (
      <div className="effects-empty">
        {switcher}
        <div className="preset-grid">
          {isCam && <p className="muted small">{t('cam.effectHint')}</p>}
          {presets.map((p) => <button key={p.id} type="button" className="preset" onClick={() => applyPreset(p.id)}><Icon name={p.id === 'empty' ? 'plus' : isCam ? 'camera' : 'sparkles'} size={16} /><span>{t(p.label)}</span></button>)}
        </div>
        {!!mine?.length && <>
          <div className="row-label">{t('fxp.mine')}</div>
          <div className="preset-grid">
            {mine.map((p) => <button key={p.id} type="button" className="preset mine" title={p.description} onClick={() => { applyEffectPreset(session, nodeId, [layer.id], p); refit(); }}><Icon name="bookmark" size={16} /><span>{p.name}</span></button>)}
          </div>
        </>}
        {session.project.effectGraphs.length > 0 && (
          <div className="row-inline">
            <span className="muted small">{t('effects.useShared')}</span>
            <Select value={null} placeholder={t('common.choose')} options={session.project.effectGraphs.map((g) => ({ value: g.id, label: g.name }))} onChange={(gid) => updateScene(session, nodeId, t('effects.link'), (s) => { s.layers.find((x) => x.id === layer.id)!.effect = { kind: 'ref', graphId: gid, params: {} }; })} />
          </div>
        )}
      </div>
    );
  }

  const errors = (session as any).__fxErrors?.get?.(layer.id) as string[] | undefined;

  return (
    <div className="effects-panel">
      <div className="fx-side">
        {switcher}
        <div className="side-head"><span><Icon name="sparkles" size={13} /> {layer.name}</span></div>
        {linked ? (
          <div className="fx-shared"><Icon name="link" size={13} /> {t('effects.sharedGraph', { name: linked.name })}
            <Button small kind="ghost" onClick={() => updateScene(session, nodeId, t('effects.unlink'), (s) => { const l = s.layers.find((x) => x.id === layer.id)!; l.effect = { kind: 'inline', graph: JSON.parse(JSON.stringify(linked)) }; })}>{t('effects.makeLocal')}</Button>
          </div>
        ) : null}
        <div className="fxp-bar">
          <Button small icon="bookmarkPlus" title={t('fxp.saveAsHint')} onClick={() => saveEffectAsPreset(session, layer)}>{t('fxp.saveAs')}</Button>
          <Button small kind="ghost" icon="bookmark" title={t('fxp.loadHint')} onClick={(e) => { const at = { clientX: e.clientX, clientY: e.clientY }; openMenu(at, effectMenuItems(session, nodeId, [layer.id], () => refit(), false), { search: true }); }}>{t('fxp.load')}</Button>
          {!linked && <IconButton icon="upload" size={14} title={`${t('effects.share')} — ${t('effects.shareHint')}`} onClick={async () => {
            const name = await store.prompt(t('effects.share'), t('common.name'), graph.name || layer.name);
            if (!name) return;
            const gid = newId('fxg');
            session.update(t('effects.share'), (d) => {
              const l = (d.nodes[nodeId].data as SceneData).layers.find((x) => x.id === layer.id)!;
              if (l.effect?.kind !== 'inline') return;
              d.effectGraphs.push({ ...JSON.parse(JSON.stringify(l.effect.graph)), id: gid, name });
              l.effect = { kind: 'ref', graphId: gid, params: {} };
            });
          }} />}
        </div>
        <div className="row-label">{t('effects.params')}<IconButton icon="plus" size={13} title={t('effects.addParam')} onClick={() => edit(t('effects.addParam'), (g) => { g.params.push({ id: `p${g.params.length + 1}`, name: `Param ${g.params.length + 1}`, type: 'number', default: 1, min: 0, max: 10 }); })} /></div>
        {graph.params.map((p, i) => <ParamRow key={p.id} p={p} onChange={(np) => edit(t('effects.editParam'), (g) => { g.params[i] = np; })} onRemove={() => edit(t('effects.removeParam'), (g) => { g.params.splice(i, 1); })} t={t} />)}
        {!graph.params.length && <div className="muted small">{t('effects.paramsHint')}</div>}
        {errors?.length ? <div className="issue error"><Icon name="error" size={14} />{errors[0]}</div> : null}
        <div className="grow" />
        <Button small icon="trash" kind="ghost" onClick={() => updateScene(session, nodeId, t('effects.remove'), (s) => { s.layers.find((x) => x.id === layer.id)!.effect = null; })}>{t('effects.remove')}</Button>
      </div>
      <FxGraph session={session} graph={graph} edit={edit} kind={isCam ? 'post' : 'effect'} scene={scene} layer={layer} probeKey={isCam ? `camera:${layer.id}` : layer.id} frameRef={frameRef} />
    </div>
  );
}

/** The screen effect of a page (or of every page, on the global page) (2.1). */
function ScreenEffect({ session, nodeId, scene, switcher }: { session: ProjectSession; nodeId: string; scene: SceneData; switcher: React.ReactNode }) {
  const t = session.i18n.t;
  const frameRef = useRef<() => void>(() => {});
  const isGlobal = nodeId === GLOBAL_NODE_ID;
  const post = scene.post || null;
  const linked = post?.kind === 'ref' ? session.project.effectGraphs.find((g) => g.id === post.graphId) : null;
  const graph: EffectGraph | null = post?.kind === 'inline' ? post.graph : linked || null;
  const edit = (label: string, fn: (g: EffectGraph) => void, mk?: string) => session.update(label, (d) => {
    const s = d.nodes[nodeId].data as SceneData;
    if (s.post?.kind === 'inline') fn(s.post.graph);
    else if (s.post?.kind === 'ref') { const g = d.effectGraphs.find((x) => x.id === (s.post as any).graphId); if (g) fn(g); }
  }, mk ? { mergeKey: mk } : undefined);
  const use = (make: () => EffectGraph, name?: string) => {
    updateScene(session, nodeId, t('post.add'), (s) => { const g = make(); g.kind = 'post'; if (name) g.name = name; tidyNodeGraph(session.engine, g); s.post = { kind: 'inline', graph: g }; });
    setTimeout(() => frameRef.current(), 60);
  };
  const hint = <p className="muted small">{isGlobal ? t('post.introGlobal') : t('post.intro')}</p>;
  if (!graph) {
    return (
      <div className="effects-empty">
        {switcher}
        {hint}
        <div className="preset-grid">
          {POST_PRESETS.map((p) => <button key={p.id} type="button" className="preset" onClick={() => use(p.make, p.id === 'empty' ? undefined : t(p.label))}><Icon name={p.id === 'empty' ? 'plus' : 'screenFx'} size={16} /><span>{t(p.label)}</span></button>)}
        </div>
        {session.project.effectGraphs.length > 0 && (
          <div className="row-inline">
            <span className="muted small">{t('effects.useShared')}</span>
            <Select value={null} placeholder={t('common.choose')} options={session.project.effectGraphs.map((g) => ({ value: g.id, label: g.name }))} onChange={(gid) => updateScene(session, nodeId, t('effects.link'), (s) => { s.post = { kind: 'ref', graphId: gid, params: {} }; })} />
          </div>
        )}
      </div>
    );
  }
  const errors = (session as any).__fxErrors?.get?.(`post:${nodeId}`) as string[] | undefined;
  return (
    <div className="effects-panel">
      <div className="fx-side">
        {switcher}
        <div className="side-head"><span><Icon name="screenFx" size={13} /> {isGlobal ? t('post.allPages') : t('post.thisPage')}</span></div>
        {hint}
        {linked && <div className="fx-shared"><Icon name="link" size={13} /> {t('effects.sharedGraph', { name: linked.name })}</div>}
        {errors?.length ? <div className="issue error"><Icon name="error" size={14} />{errors[0]}</div> : null}
        <div className="grow" />
        <Button small icon="trash" kind="ghost" onClick={() => updateScene(session, nodeId, t('post.remove'), (s) => { s.post = null; })}>{t('post.remove')}</Button>
      </div>
      <FxGraph session={session} graph={graph} edit={edit} kind="post" scene={scene} probeKey={`post:${nodeId}`} frameRef={frameRef} />
    </div>
  );
}

function ParamRow({ p, onChange, onRemove, t }: { p: EffectParam; onChange: (p: EffectParam) => void; onRemove: () => void; t: (k: string) => string }) {
  return (
    <div className="param-row">
      <TextInput value={p.name} onChange={(v) => onChange({ ...p, name: v })} ariaLabel={t('common.name')} />
      <code className="muted small" title={t('effects.paramId')}>{p.id}</code>
      <Select value={p.type} options={[{ value: 'number', label: t('vars.number') }, { value: 'color', label: t('prop.color') }, { value: 'boolean', label: t('vars.boolean') }]} onChange={(v) => onChange({ ...p, type: v as any, default: v === 'number' ? 1 : v === 'color' ? '#ffffff' : false })} />
      <IconButton icon="close" size={12} title={t('common.remove')} onClick={onRemove} />
    </div>
  );
}

export { useMemo };
