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
import { Tabs, Button } from '../ui/controls';
import { DockArea, useStoredLayout, layoutPanels, removePanel, reopen, tabs as dockTabs, split as dockSplit } from '../ui/dock/Dock';
import type { DockLayout, DockNode, PanelSpec } from '../ui/dock/Dock';
import { Sequence } from './Sequence';
import { usePlayback } from './playback';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { GLOBAL_NODE_ID } from '@vne/core';
import { GamePanel, GameModal } from '../script/GameEditors';
import type { GameOpen } from '../script/GameEditors';
import { pageElements } from './pageContext';
import { useEffect, useRef, useState } from 'react';
import { ScriptView } from './ScriptView';
import { IconButton, cx, shortcut } from '../ui/controls';

export function SceneEditor({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const node = session.project.nodes[nodeId];
  const scene = sceneOf(session, nodeId);
  const ui = session.sceneUI(nodeId);
  usePlayback(session, nodeId, scene || null);
  const bottomPanels = session.ext.panels.filter((p) => p.location === 'bottom');
  const modIds = bottomPanels.map((p) => `mod:${p.id}`);
  const known = new Set(['layers', 'canvas', 'timeline', 'keyframes', 'behaviors', ...modIds]);
  const [layout, setLayout] = useStoredLayout('vne.dock.scene.v1', () => scenePreset('default', modIds), known, ['canvas']);
  const [maximized, setMaximized] = useState<string | null>(null);
  const revealRef = useRef<((p: string) => void) | null>(null);
  // Panels that are new (a module added one) open beside the timeline; closed ones stay closed.
  useEffect(() => {
    const present = new Set(layoutPanels(layout));
    const closed = new Set(layout.closed || []);
    const missing = [...known].filter((p) => !present.has(p) && !closed.has(p));
    if (missing.length) { let l = layout; for (const p of missing) l = reopen(l, p, scenePreset(layout.preset || 'default', modIds), { w: 1000, h: 600 }); setLayout(l); }
  }, [modIds.join(',')]);
  // Other parts of the editor ask for a panel (e.g. "edit scripts" on an element).
  useEffect(() => { if (ui.reveal?.panel) revealRef.current?.(ui.reveal.panel); }, [ui.reveal?.at]);
  // Mod+\ gives the canvas all the room (and brings the panels back).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== '\\') return;
      e.preventDefault();
      setMaximized((m) => (m ? null : groupOf(layout, 'canvas')));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layout]);
  if (!node || !scene) return null;
  const chapter = session.project.nodes[nodeId] && session.project.chapters.find((c) => c.id === node.chapterId);
  const isGlobal = nodeId === GLOBAL_NODE_ID;
  const setL = (l: DockLayout) => setLayout(l);
  const panels: PanelSpec[] = [
    { id: 'canvas', title: t('dock.canvas'), icon: 'image', fixed: true, render: () => (
      <div className="scene-canvas"><CompositionCanvas session={session} nodeId={nodeId} />
        {session.ui.preview?.docked && session.ui.preview.nodeId === nodeId && <PreviewPanel key={session.ui.preview.key} session={session} />}
      </div>
    ) },
    { id: 'layers', title: t('scene.layersShort'), icon: 'layers', render: () => <div className="scene-layers"><LayersPanel session={session} nodeId={nodeId} /></div> },
    { id: 'timeline', title: t('scene.timeline'), icon: 'timeline', badge: scene.animations.length > 1 ? scene.animations.length : null, render: () => <Sequence session={session} nodeId={nodeId} /> },
    { id: 'keyframes', title: t('dock.keyframes'), icon: 'keyframe', render: () => <Timeline session={session} nodeId={nodeId} mode="keys" /> },
    { id: 'behaviors', title: t('scene.behaviors'), icon: 'script', badge: scene.scripts.length || null, render: () => <SceneScripts session={session} nodeId={nodeId} scene={scene} /> },
    ...bottomPanels.map((p) => ({ id: `mod:${p.id}`, title: t(p.title), icon: p.icon || 'module', render: () => <ModulePanelHost key={p.id} session={session} panel={p} nodeId={nodeId} /> })),
  ];
  const panelOpen = (id: string) => layoutPanels(layout).includes(id);
  const windowMenu = (e: React.MouseEvent) => openMenu(e, [
    { header: true, label: t('dock.panels') },
    ...panels.filter((p) => !p.fixed).map((p) => ({ label: p.title, icon: p.icon, checked: panelOpen(p.id), onClick: () => {
      if (panelOpen(p.id)) setL({ ...removePanel(layout, p.id), closed: [...new Set([...(layout.closed || []), p.id])] });
      else revealRef.current?.(p.id);
    } })),
    { separator: true },
    { header: true, label: t('dock.layouts') },
    ...SCENE_PRESETS.map((id) => ({ label: t(`dock.preset.${id}`), icon: PRESET_ICONS[id], checked: layout.preset === id, hint: t(`dock.preset.${id}Hint`), onClick: () => { setMaximized(null); setL(scenePreset(id, modIds)); } })),
    { separator: true },
    { label: `${t('scene.focusCanvas')}`, icon: 'maximize', hint: shortcut('Mod+\\'), checked: !!maximized, onClick: () => setMaximized(maximized ? null : groupOf(layout, 'canvas')) },
    { label: t('dock.reset'), icon: 'refresh', onClick: () => { setMaximized(null); setL(scenePreset(layout.preset || 'default', modIds)); } },
  ]);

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
            <IconButton icon="layers" size={15} active={panelOpen('layers')} title={panelOpen('layers') ? t('scene.hideLayers') : t('scene.showLayers')} onClick={() => panelOpen('layers') ? setL({ ...removePanel(layout, 'layers'), closed: [...new Set([...(layout.closed || []), 'layers'])] }) : revealRef.current?.('layers')} />
            <IconButton icon="timeline" size={15} active={panelOpen('timeline')} title={panelOpen('timeline') ? t('scene.hideDock') : t('scene.showDock')} onClick={() => panelOpen('timeline') ? setL({ ...removePanel(layout, 'timeline'), closed: [...new Set([...(layout.closed || []), 'timeline'])] }) : revealRef.current?.('timeline')} />
            <Button small kind="ghost" icon="panel" className="window-menu-btn" onClick={windowMenu} title={t('dock.windowHint')}><span>{t('dock.window')}</span></Button>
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
          <DockArea layout={layout} onChange={(l) => setL({ ...l, closed: (l.closed || []).filter((p) => !layoutPanels(l).includes(p)) })} panels={panels} reference={scenePreset(layout.preset || 'default', modIds)}
            maximized={maximized} onMaximize={setMaximized} revealRef={revealRef} onClose={(p) => setL({ ...removePanel(layout, p), closed: [...new Set([...(layout.closed || []), p])] })} />
        </div>
      )}
    </div>
  );
}

/* ---------------- window layouts ---------------- */

const SCENE_PRESETS = ['default', 'editing', 'animation', 'scripting'] as const;
const PRESET_ICONS: Record<string, string> = { default: 'layout', editing: 'scissors', animation: 'keyframe', scripting: 'script' };

/** The scene editor's preset layouts. */
export function scenePreset(id: string, mods: string[] = []): DockLayout {
  const L = () => dockTabs(['layers']);
  const C = () => dockTabs(['canvas']);
  let root: DockNode;
  if (id === 'editing') {
    root = dockSplit('col', [dockSplit('row', [dockTabs(['layers', 'behaviors']), C(), dockTabs(['keyframes'])], [0.18, 0.57, 0.25]), dockTabs(['timeline', ...mods])], [0.5, 0.5]);
  } else if (id === 'animation') {
    root = dockSplit('col', [dockSplit('row', [L(), C()], [0.2, 0.8]), dockSplit('row', [dockTabs(['keyframes']), dockTabs(['timeline', 'behaviors', ...mods])], [0.6, 0.4])], [0.55, 0.45]);
  } else if (id === 'scripting') {
    root = dockSplit('row', [L(), dockSplit('col', [C(), dockTabs(['behaviors', 'timeline', 'keyframes', ...mods])], [0.45, 0.55])], [0.18, 0.82]);
  } else {
    id = 'default';
    // On narrower screens the keyframes share the timeline's group (clicking an element switches to them).
    const narrow = typeof window !== 'undefined' && window.innerWidth < 1500;
    const bottom = narrow ? dockTabs(['timeline', 'keyframes', 'behaviors', ...mods]) : dockSplit('row', [dockTabs(['timeline', 'behaviors', ...mods]), dockTabs(['keyframes'])], [0.62, 0.38]);
    root = dockSplit('row', [L(), dockSplit('col', [C(), bottom], [0.56, 0.44])], narrow ? [0.25, 0.75] : [0.2, 0.8]);
  }
  return { v: 1, root, floats: [], preset: id };
}

function groupOf(l: DockLayout, panel: string): string | null {
  let id: string | null = null;
  const walk = (n: DockNode) => { if (n.type === 'tabs') { if (n.panels.includes(panel)) id = n.id; } else n.children.forEach(walk); };
  walk(l.root);
  return id;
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

import { makeMountContext, safeMount, PanelDef } from '../modules/editorApi';

export function ModulePanelHost({ session, panel, nodeId }: { session: ProjectSession; panel: PanelDef; nodeId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return safeMount(ref.current, panel.mount, makeMountContext(session, panel.moduleId, { nodeId }), (err) => session.moduleError(panel.moduleId, err, 'panel'));
  }, [panel.id, nodeId]);
  return <div ref={ref} className="module-mount fill" />;
}
