import { PreviewPanel } from '../preview/PreviewPanel';
import type { SceneData, ScriptStack } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useSession, useT } from '../state/store';
import { sceneOf, updateScene } from './sceneOps';
import { CompositionCanvas, addLayerMenu } from './CompositionCanvas';
import { openMenu } from '../ui/Menu';
import { LayersPanel } from './LayersPanel';
import { Timeline } from './Timeline';
import { EffectsPanel } from '../effects/EffectsPanel';
import { GeoNodesPanel } from '../geometry/GeoNodesPanel';
import { SceneLockBanner, SceneCommentsButton } from '../team/TeamWindow';
import { BlockWorkspace, WStack, newBlock } from '../script/BlockEditor';
import { ModuleWorkspace } from '../modules/ModuleWorkspace';
import { Tabs, Button, useResizable } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { GLOBAL_NODE_ID } from '@vne/core';
import { GamePanel, GameModal } from '../script/GameEditors';
import type { GameOpen } from '../script/GameEditors';
import { pageElements } from './pageContext';
import { useEffect, useState } from 'react';
import { ScriptView } from './ScriptView';
import { IconButton, cx, shortcut } from '../ui/controls';

export function SceneEditor({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const node = session.project.nodes[nodeId];
  const scene = sceneOf(session, nodeId);
  const ui = session.sceneUI(nodeId);
  const [layersW, startLayers] = useResizable('scene.layers', 236, 180, 420);
  const [dockH, startDock] = useResizable('scene.dock', 300, 160, 640);
  const [layersHidden, setLayersHidden] = useStoredFlag('vne.scene.layersHidden');
  const [dockHidden, setDockHidden] = useStoredFlag('vne.scene.dockHidden');
  // Mod+\ gives the canvas all the room (and brings the panels back).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== '\\') return;
      e.preventDefault();
      const focus = !(layersHidden && dockHidden);
      setLayersHidden(focus);
      setDockHidden(focus);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layersHidden, dockHidden]);
  if (!node || !scene) return null;
  const chapter = session.project.chapters.find((c) => c.id === node.chapterId);
  const isGlobal = nodeId === GLOBAL_NODE_ID;
  const bottomPanels = session.ext.panels.filter((p) => p.location === 'bottom');
  const tabs = [
    { id: 'timeline', label: t('scene.timeline'), icon: 'timeline', badge: scene.animations.length || null },
    { id: 'behaviors', label: t('scene.behaviors'), icon: 'script', badge: scene.scripts.length || null },
    ...bottomPanels.map((p) => ({ id: p.id, label: t(p.title), icon: p.icon || 'module' })),
  ];

  return (
    <div className="scene-editor">
      
      {!isGlobal && <SceneLockBanner session={session} nodeId={nodeId} />}<div className="node-head">
        {isGlobal ? (
          <div className="crumbs">
            <span className="crumb current"><Icon name="globe" size={13} />{t('global.title')}</span>
            <span className="muted small global-hint">{t('global.headerHint')}</span>
          </div>
        ) : (
          <div className="crumbs">
            <button type="button" className="crumb" onClick={() => session.setUI({ chapterId: node.chapterId, active: 0 })}><Icon name="book" size={13} /><span className="crumb-text">{chapter?.name}</span></button>
            <Icon name="chevronRight" size={12} />
            <span className="crumb current"><Icon name="scene" size={13} /><span className="crumb-text">#{scene.number} {node.name}</span></span>
          </div>
        )}
        <Tabs value={ui.subTab} onChange={(v) => session.setSceneUI(nodeId, { subTab: v })} tabs={[
          { id: 'composition', label: t('workspace.composition'), icon: 'layers' },
          ...(isGlobal ? [] : [{ id: 'script' as const, label: t('workspace.script'), icon: 'fileText' }]),
          { id: 'modules', label: t('workspace.modules'), icon: 'module', badge: node.modules.length || null },
        ]} />
        <div className="grow" />
        <SceneCommentsButton session={session} nodeId={nodeId} />
        {ui.subTab === 'composition' && (
          <span className="panel-toggles">
            <IconButton icon="layers" size={15} active={!layersHidden} title={layersHidden ? t('scene.showLayers') : t('scene.hideLayers')} onClick={() => setLayersHidden(!layersHidden)} />
            <IconButton icon="timeline" size={15} active={!dockHidden} title={dockHidden ? t('scene.showDock') : t('scene.hideDock')} onClick={() => setDockHidden(!dockHidden)} />
            <IconButton icon="maximize" size={15} active={layersHidden && dockHidden} title={`${t('scene.focusCanvas')} (${shortcut('Mod+\\')})`} onClick={() => { const f = !(layersHidden && dockHidden); setLayersHidden(f); setDockHidden(f); }} />
          </span>
        )}
        {!isGlobal && <Button small icon="play" className="head-preview" onClick={() => session.setUI({ preview: { scope: 'scene', nodeId, key: Date.now() } })} title={t('preview.thisScene')}><span>{t('preview.thisScene')}</span></Button>}
      </div>
      {ui.effectsOpen && (
        <Modal title={ui.effectsOpen === 'screen' ? `${t('post.graph')} · ${nodeId === GLOBAL_NODE_ID ? t('post.allPages') : session.project.nodes[nodeId]?.name || ''}`
          : scene.layers.some((l) => l.id === ui.selectedLayers[0]) ? t('effects.editFor', { layer: scene.layers.find((l) => l.id === ui.selectedLayers[0])?.name || '' }) : t('effects.title')}
          icon={<Icon name={ui.effectsOpen === 'screen' ? 'screenFx' : 'sparkles'} size={16} />} width={1100} onClose={() => session.setSceneUI(nodeId, { effectsOpen: false })}>
          <div className="effects-modal"><EffectsPanel key={String(ui.effectsOpen)} session={session} nodeId={nodeId} initialMode={ui.effectsOpen === 'screen' ? 'screen' : 'layer'} /></div>
        </Modal>
      )}
      {ui.geoOpen && ui.selectedLayers[0] && (
        <Modal title={t('geo.editFor', { layer: scene.layers.find((l) => l.id === ui.selectedLayers[0])?.name || '' })} icon={<Icon name="geoNodes" size={16} />} width={1180} onClose={() => session.setSceneUI(nodeId, { geoOpen: false })}>
          <div className="effects-modal"><GeoNodesPanel session={session} nodeId={nodeId} /></div>
        </Modal>
      )}
      {ui.subTab === 'script' && !isGlobal ? <ScriptView session={session} nodeId={nodeId} /> : ui.subTab === 'modules' ? <ModuleWorkspace session={session} nodeId={nodeId} /> : (
        <div className="scene-body">
          <div className="scene-top">
            {layersHidden ? (
              <button type="button" className="layers-strip" onClick={() => setLayersHidden(false)} title={t('scene.showLayers')}><Icon name="layers" size={15} /><span>{t('scene.layersShort')}</span></button>
            ) : (
              <>
                <div className="scene-layers" style={{ width: layersW }}>
                  <LayersPanel session={session} nodeId={nodeId} />
                </div>
                <div className="resizer-x" onPointerDown={(e) => startLayers(e, 1)} role="separator" aria-orientation="vertical" />
              </>
            )}
            <div className="scene-canvas"><CompositionCanvas session={session} nodeId={nodeId} />
              {session.ui.preview?.docked && session.ui.preview.nodeId === nodeId && <PreviewPanel key={session.ui.preview.key} session={session} />}
            </div>
          </div>
          {!dockHidden && <div className="resizer-y" onPointerDown={(e) => startDock(e, -1, 'y')} role="separator" aria-orientation="horizontal" />}
          <div className={cx('scene-dock', dockHidden && 'collapsed')} style={dockHidden ? undefined : { height: dockH }}>
            <Tabs value={ui.bottomTab} onChange={(v) => { session.setSceneUI(nodeId, { bottomTab: v }); if (dockHidden) setDockHidden(false); }} tabs={tabs} className="dock-tabs"
              right={<IconButton icon={dockHidden ? 'chevronUp' : 'chevronDown'} size={14} title={dockHidden ? t('scene.showDock') : t('scene.hideDock')} onClick={() => setDockHidden(!dockHidden)} />} />
            {!dockHidden && <div className="dock-body">
              {(ui.bottomTab === 'timeline' || !tabs.some((x) => x.id === ui.bottomTab)) && <Timeline session={session} nodeId={nodeId} />}
              {ui.bottomTab === 'behaviors' && <SceneScripts session={session} nodeId={nodeId} scene={scene} />}
              {bottomPanels.filter((p) => p.id === ui.bottomTab).map((p) => <ModulePanelHost key={p.id} session={session} panel={p} nodeId={nodeId} />)}
            </div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** A remembered on/off switch (per computer). */
function useStoredFlag(key: string): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  return [v, (x: boolean) => { setV(x); try { localStorage.setItem(key, x ? '1' : '0'); } catch { /* ignore */ } }];
}

function SceneScripts({ session, nodeId, scene }: { session: ProjectSession; nodeId: string; scene: SceneData }) {
  const t = useT();
  const ui = session.sceneUI(nodeId);
  const isGlobal = nodeId === GLOBAL_NODE_ID;
  // 2.1: on a page, show this page's scripts, the global ones, or both (global ones faded).
  const scope: 'page' | 'global' | 'both' = isGlobal ? 'page' : ui.scriptScope || 'page';
  const globalScene = (session.project.nodes[GLOBAL_NODE_ID]?.data as SceneData | undefined) || null;
  const globalIds = new Set((globalScene?.scripts || []).map((s) => s.id));
  const pageStacks: WStack[] = scene.scripts.map((s) => ({ ...s }));
  const globalStacks: WStack[] = (globalScene?.scripts || []).map((s) => ({ ...s }));
  const stacks = scope === 'global' ? globalStacks : scope === 'both' ? [...globalStacks, ...pageStacks] : pageStacks;
  // The selected element may also be an inherited or a global one.
  const layer = pageElements(session, nodeId).find((e) => e.layer.id === ui.selectedLayers[0])?.layer;
  const [gameOpen, setGameOpen] = useState<GameOpen>(null);
  const testing = !!(session.ui.preview?.docked && session.ui.preview.nodeId === nodeId);
  const { width: W, height: H } = session.project.settings.resolution;
  const hat = () => newBlock(session.engine.blocks.get('core.whenSceneStarts')!);
  const onChange = (recipe: (draft: WStack[]) => void, label: string) => session.update(label, (d) => {
    const own = d.nodes[nodeId].data as SceneData;
    const glob = d.nodes[GLOBAL_NODE_ID]?.data as SceneData | undefined;
    const list = (scope === 'global' ? [...(glob?.scripts || [])] : scope === 'both' ? [...(glob?.scripts || []), ...own.scripts] : [...own.scripts]) as unknown as WStack[];
    recipe(list);
    for (const st of list) if (st.hat === null) st.hat = hat();
    if (scope === 'page') own.scripts = list as unknown as ScriptStack[];
    else if (scope === 'global') { if (glob) glob.scripts = list as unknown as ScriptStack[]; }
    else {
      // Scripts that were global stay global; new ones belong to this page.
      if (glob) glob.scripts = list.filter((x) => globalIds.has(x.id)) as unknown as ScriptStack[];
      own.scripts = list.filter((x) => !globalIds.has(x.id)) as unknown as ScriptStack[];
    }
  });
  const switcher = !isGlobal && (
    <div className="seg script-scope" role="tablist" aria-label={t('script.scope')}>
      {(['page', 'global', 'both'] as const).map((k) => (
        <button key={k} type="button" className={cx('seg-btn', scope === k && 'active')} title={t(`script.scope.${k}Hint`)} onClick={() => session.setSceneUI(nodeId, { scriptScope: k })}>
          <Icon name={k === 'page' ? 'scene' : k === 'global' ? 'globe' : 'layers'} size={12} />{t(`script.scope.${k}`)}
          {k !== 'page' && globalIds.size > 0 && <span className="count">{globalIds.size}</span>}
        </button>
      ))}
    </div>
  );
  return (
    <BlockWorkspace
      stacks={stacks}
      mode="scene"
      ctx={{ project: session.project, scene: scope === 'global' && globalScene ? globalScene : scene, t, engine: session.engine, nodeId: scope === 'global' ? GLOBAL_NODE_ID : nodeId, hostPage: scope === 'global' ? nodeId : null }}
      selectedStack={ui.scriptId}
      onSelectStack={(id) => session.setSceneUI(nodeId, { scriptId: id })}
      onChange={onChange}
      running={session.runningBlocks}
      selectedLayer={layer?.id || null}
      onSelectLayer={(id) => session.setSceneUI(nodeId, { selectedLayers: [id] })}
      onNewElement={(e) => openMenu(e, addLayerMenu(session, nodeId, t, { x: W / 2, y: H / 2 }, { fromScripts: true }))}
      onOpenElement={(id) => setGameOpen({ kind: 'element', id })}
      categoryExtra={(cat, api) => cat === 'game' ? <GamePanel session={session} nodeId={nodeId} api={api} setOpen={setGameOpen} /> : null}
      stackClass={(s) => (scope === 'both' && globalIds.has(s.id) ? 'foreign' : undefined)}
      stackBadge={(s) => ((isGlobal || scope !== 'page') && globalIds.has(s.id) || isGlobal ? <span className="blk-badges">{(isGlobal || scope === 'both') && <Icon name="globe" size={12} title={t('script.globalScript')} />}{s.persist && <Icon name="repeat" size={12} title={t('script.persistOn')} />}</span> : null)}
      stackMenuExtra={(s) => ((isGlobal || globalIds.has(s.id)) ? [{ label: s.persist ? t('script.persistOff') : t('script.persist'), icon: 'repeat', hint: t('script.persistHint'), onClick: () => onChange((draft) => { const x = draft.find((y) => y.id === s.id); if (x) { if (x.persist) delete x.persist; else x.persist = true; } }, t('script.persist')) }] : [])}
      header={isGlobal ? (
        <div className="blk-test-bar"><Icon name="globe" size={13} /><span className="muted small">{t('global.scriptsHint')}</span>
          <GameModal session={session} nodeId={nodeId} open={gameOpen} onClose={() => setGameOpen(null)} /></div>
      ) : (
        <div className="blk-test-bar">
          {switcher}
          {scope === 'global' && <span className="muted small scope-hint" title={t('script.scope.globalNote')}>{t('script.scope.globalNote')}</span>}
          <GameModal session={session} nodeId={nodeId} open={gameOpen} onClose={() => setGameOpen(null)} />
          <div className="grow" />
          {testing
            ? <Button small icon="stop" onClick={() => session.setUI({ preview: null })}>{t('script.stopTest')}</Button>
            : <Button small kind="primary" icon="play" onClick={() => session.setUI({ preview: { scope: 'scene', nodeId, key: Date.now(), docked: true } })} title={t('script.testHint')}>{t('script.test')}</Button>}
          {testing && <Button small kind="ghost" icon="refresh" onClick={() => session.setUI({ preview: { scope: 'scene', nodeId, key: Date.now(), docked: true } })}>{t('preview.restart')}</Button>}
        </div>
      )}
    />
  );
}

import { useRef } from 'react';
import { makeMountContext, safeMount, PanelDef } from '../modules/editorApi';

export function ModulePanelHost({ session, panel, nodeId }: { session: ProjectSession; panel: PanelDef; nodeId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return safeMount(ref.current, panel.mount, makeMountContext(session, panel.moduleId, { nodeId }), (err) => session.moduleError(panel.moduleId, err, 'panel'));
  }, [panel.id, nodeId]);
  return <div ref={ref} className="module-mount fill" />;
}
