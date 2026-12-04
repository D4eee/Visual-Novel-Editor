import { BONE_LAYER } from '@vne/runtime';
import { rigMenuItems } from '../geometry/geoOps';
import { useState } from 'react';
import type { SceneData, Layer, Track } from '@vne/core';
import { newId, createLayer, remapIds, createAnimation } from '@vne/core';
import { clipEnd } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { useSession, useT } from '../state/store';
import { layerTree, deleteLayers, duplicateLayers, updateScene, sceneOf } from './sceneOps';
import { elementUsage, precompose } from './sceneOps';
import { addLayerMenu, reorder } from './CompositionCanvas';
import { IconButton, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu } from '../ui/Menu';
import { GLOBAL_NODE_ID } from '@vne/core';
import { pageCtx, openGlobalPage, revealElement, moveElements, pageName } from './pageContext';

export function LayersPanel({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  useSession(session);
  const t = useT();
  const scene = sceneOf(session, nodeId)!;
  const ui = session.sceneUI(nodeId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; pos: 'above' | 'below' | 'into' } | null>(null);
  const rows = layerTree(scene);
  const sel = new Set(ui.selectedLayers);

  const select = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && ui.selectedLayers.length) {
      const ids = rows.map((r) => r.layer.id);
      const a = ids.indexOf(ui.selectedLayers[0]), b = ids.indexOf(id);
      session.setSceneUI(nodeId, { selectedLayers: ids.slice(Math.min(a, b), Math.max(a, b) + 1) });
    } else if (e.metaKey || e.ctrlKey) session.setSceneUI(nodeId, { selectedLayers: sel.has(id) ? ui.selectedLayers.filter((x) => x !== id) : [...ui.selectedLayers, id] });
    else session.setSceneUI(nodeId, { selectedLayers: [id] });
  };

  const toggle = (id: string, key: 'visible' | 'locked') => updateScene(session, nodeId, key === 'visible' ? t('layer.toggleVisible') : t('layer.toggleLock'), (s) => { const l = s.layers.find((x) => x.id === id); if (l) l[key] = !l[key]; });

  const group = () => {
    const ids = ui.selectedLayers;
    if (!ids.length) return;
    const g = createLayer(session.engine, session.project, 'core.group', t('layer.group'));
    updateScene(session, nodeId, t('layer.groupSelection'), (s) => {
      const first = s.layers.findIndex((l) => ids.includes(l.id));
      const parent = s.layers[first]?.parentId ?? null;
      g.parentId = parent;
      s.layers.splice(Math.max(0, first), 0, g);
      for (const l of s.layers) if (ids.includes(l.id)) l.parentId = g.id;
    });
    session.setSceneUI(nodeId, { selectedLayers: [g.id] });
  };

  const ungroup = (id: string) => updateScene(session, nodeId, t('layer.ungroup'), (s) => {
    const g = s.layers.find((l) => l.id === id);
    if (!g) return;
    for (const l of s.layers) if (l.parentId === id) {
      l.parentId = g.parentId;
      if (typeof l.props.x === 'number') { l.props.x += g.props.x || 0; l.props.y += g.props.y || 0; }
    }
    s.layers = s.layers.filter((l) => l.id !== id);
  });

  const applyDrop = (targetId: string, pos: 'above' | 'below' | 'into') => {
    if (!drag || drag === targetId) return;
    const moving = sel.has(drag) ? ui.selectedLayers : [drag];
    updateScene(session, nodeId, t('layer.reorder'), (s) => {
      const isDesc = (a: string, b: string): boolean => { let cur = s.layers.find((l) => l.id === a); while (cur?.parentId) { if (cur.parentId === b) return true; cur = s.layers.find((l) => l.id === cur!.parentId); } return false; };
      if (moving.some((m) => m === targetId || isDesc(targetId, m))) return;
      const target = s.layers.find((l) => l.id === targetId)!;
      const moved = s.layers.filter((l) => moving.includes(l.id));
      s.layers = s.layers.filter((l) => !moving.includes(l.id));
      let idx = s.layers.findIndex((l) => l.id === targetId);
      for (const m of moved) {
        let parent = pos === 'into' ? target.id : target.parentId;
        // Only bones live inside an element; other elements land next to it.
        if (m.type !== BONE_LAYER) {
          for (let guard = 0; parent && guard < 64; guard++) {
            const p = s.layers.find((l) => l.id === parent);
            if (!p || p.type === 'core.group') break;
            parent = p.parentId;
          }
        }
        m.parentId = parent || null;
      }
      // list is drawn top-first, array is bottom-first: "above" in the panel = after in the array
      if (pos === 'above' || pos === 'into') idx += 1;
      s.layers.splice(idx, 0, ...moved);
    });
  };

  const icon = (l: Layer) => session.engine.layerTypes.get(l.type)?.icon || 'layers';
  const dragIsBone = !!drag && scene.layers.find((x) => x.id === drag)?.type === BONE_LAYER;

  // Elements and Interactions are bound: each element shows how many scripts use it.
  const usage = elementUsage(session.engine, scene.scripts, new Set(scene.layers.map((l) => l.id)));
  return (
    <div className="layers-panel" onKeyDown={(e) => {
      if ((e.target as HTMLElement).closest('input')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selectedLayers.length) { e.preventDefault(); deleteLayers(session, nodeId, ui.selectedLayers); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') { e.preventDefault(); group(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateLayers(session, nodeId, ui.selectedLayers); }
    }}>
      <div className="side-head">
        <span>{t('scene.layers')}</span>
        <span className="grow" />
        <IconButton icon="folder" size={14} title={`${t('layer.groupSelection')} (Mod+G)`} disabled={!ui.selectedLayers.length} onClick={group} />
        <IconButton icon="plus" size={14} title={t('layer.add')} onClick={(e) => { const { width, height } = session.project.settings.resolution; openMenu(e, addLayerMenu(session, nodeId, t, { x: width / 2, y: height / 2 })); }} />
      </div>
      <div className="layer-list" role="tree" tabIndex={-1}>
        {rows.map(({ layer: l, depth }) => {
          const def = session.engine.layerTypes.get(l.type);
          const animated = scene.animations.some((a) => a.tracks.some((tr) => tr.layerId === l.id));
          const scripted = usage.byElement.get(l.id) || 0;
          return (
            <div key={l.id} role="treeitem" aria-selected={sel.has(l.id)} tabIndex={0}
              className={cx('layer-row', sel.has(l.id) && 'active', !l.visible && 'hidden', drop?.id === l.id && `drop-${drop.pos}`, !def && 'missing')}
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={(e) => select(e, l.id)}
              onDoubleClick={() => setRenaming(l.id)}
              draggable={renaming !== l.id}
              onDragStart={(e) => { setDrag(l.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.name); }}
              onDragEnd={() => { setDrag(null); setDrop(null); }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const y = (e.clientY - r.top) / r.height;
                const into = l.type === 'core.group' || (dragIsBone && l.type !== 'core.group' && session.engine.layerTypes.get(l.type)?.visual !== false) || (dragIsBone && l.type === BONE_LAYER);
                setDrop({ id: l.id, pos: into && y > 0.3 && y < 0.7 ? 'into' : y < 0.5 ? 'above' : 'below' });
              }}
              onDrop={(e) => { e.preventDefault(); if (drop) applyDrop(drop.id, drop.pos); setDrag(null); setDrop(null); }}
              onContextMenu={(e) => { e.preventDefault(); if (!sel.has(l.id)) session.setSceneUI(nodeId, { selectedLayers: [l.id] }); const ids = sel.has(l.id) ? ui.selectedLayers : [l.id]; openMenu(e, [
                ...rigMenuItems(session, nodeId, l),
                { label: t('common.rename'), icon: 'text', onClick: () => setRenaming(l.id) },
                { label: t('common.duplicate'), icon: 'duplicate', shortcut: 'Mod+D', onClick: () => duplicateLayers(session, nodeId, ids) },
                { label: t('layer.groupSelection'), icon: 'folder', onClick: group },
                ...(l.type === 'core.group' ? [{ label: t('layer.ungroup'), icon: 'folderOpen', onClick: () => ungroup(l.id) }] : []),
                { separator: true },
                { label: t('layer.bringFront'), icon: 'arrowUp', onClick: () => reorder(session, nodeId, ids, 'front') },
                { label: t('layer.forward'), onClick: () => reorder(session, nodeId, ids, 'up') },
                { label: t('layer.backward'), onClick: () => reorder(session, nodeId, ids, 'down') },
                { label: t('layer.sendBack'), icon: 'arrowDown', onClick: () => reorder(session, nodeId, ids, 'back') },
                { separator: true },
                ...(nodeId === GLOBAL_NODE_ID
                  ? [{ label: t('global.behind'), icon: 'arrowDown', checked: l.zone === 'back', hint: t('global.behindHint'), onClick: () => updateScene(session, nodeId, t('global.behind'), (s) => { for (const x of s.layers) if (ids.includes(x.id)) x.zone = l.zone === 'back' ? 'front' : 'back'; }) }]
                  : [{ label: t('global.makeGlobal'), icon: 'globe', hint: t('global.makeGlobalHint'), onClick: () => moveElements(session, nodeId, GLOBAL_NODE_ID, ids) }]),
                { label: t('layer.precompose'), icon: 'package', hint: t('layer.precomposeHint'), onClick: () => precompose(session, nodeId, ids) },
                { label: t('layer.saveComposition'), icon: 'layers', onClick: () => saveAsComposition(session, nodeId, ids) },
                ...(l.type === 'core.composition' && l.props.compositionId ? [{ label: t('layer.unpackComposition'), icon: 'folderOpen', onClick: () => unpackComposition(session, nodeId, l.id) }] : []),
                ...(l.type === 'core.group' && l.sourceCompositionId && session.project.compositions.some((c) => c.id === l.sourceCompositionId)
                  ? [{ label: t('layer.updateComposition', { name: session.project.compositions.find((c) => c.id === l.sourceCompositionId)!.name }), icon: 'refresh', onClick: () => updateComposition(session, nodeId, l.id) }] : []),
                { label: t('common.delete'), icon: 'trash', danger: true, onClick: () => deleteLayers(session, nodeId, ids) },
              ]); }}>
              {l.type === 'core.group' ? <Icon name="folder" size={14} className="layer-icon" /> : <Icon name={icon(l)} size={14} className="layer-icon" />}
              {renaming === l.id ? (
                <input className="inline-edit" autoFocus defaultValue={l.name} onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) updateScene(session, nodeId, t('common.rename'), (s) => { s.layers.find((x) => x.id === l.id)!.name = v; }); setRenaming(null); }}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
              ) : <span className="layer-name" title={def ? t(def.label) : t('layer.missingType', { type: l.type })}>{l.name}</span>}
              {!def && <Icon name="warning" size={12} className="err" />}
              {animated && <Icon name="keyframe" size={11} className="layer-flag" />}
              {scripted > 0 && (
                <button type="button" className="layer-flag script-badge" title={t('layer.scriptsBadge', { n: scripted })}
                  onClick={(e) => { e.stopPropagation(); session.setSceneUI(nodeId, { selectedLayers: [l.id], reveal: { panel: 'behaviors', at: Date.now() } }); }}>
                  <Icon name="script" size={11} />{scripted > 1 ? scripted : null}
                </button>
              )}
              {l.effect && <Icon name="sparkles" size={11} className="layer-flag" />}
              {l.geometry && <Icon name="geoNodes" size={11} className="layer-flag" title={t('geo.title')} />}
              {l.deform?.bind && <Icon name="bone" size={11} className="layer-flag" title={t('bones.bound')} />}
              <span className="layer-tools">
                <IconButton icon={l.locked ? 'lock' : 'unlock'} size={13} title={t('layer.toggleLock')} active={l.locked} onClick={(e) => { e.stopPropagation(); toggle(l.id, 'locked'); }} />
                <IconButton icon={l.visible ? 'eye' : 'eyeOff'} size={13} title={t('layer.toggleVisible')} onClick={(e) => { e.stopPropagation(); toggle(l.id, 'visible'); }} />
              </span>
            </div>
          );
        })}
        {!rows.length && <div className="muted small pad">{nodeId === GLOBAL_NODE_ID ? t('global.empty') : t('layer.none')}</div>}
        <ContextRows session={session} nodeId={nodeId} />
      </div>
    </div>
  );
}

/** Elements on this page that live elsewhere: inherited from earlier pages, and the global page's. */
function ContextRows({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  const t = useT();
  const pc = pageCtx(session, nodeId);
  const icon = (l: Layer) => session.engine.layerTypes.get(l.type)?.icon || 'layers';
  const globals = [...pc.globalFront].reverse().concat([...pc.globalBack].reverse());
  if (pc.isGlobal) return <div className="layer-note"><Icon name="globe" size={13} />{t('global.note')}</div>;
  return (
    <>
      {pc.inherited.length > 0 && (
        <>
          <div className="layer-section" title={t('inherit.sectionHint')}><Icon name="inherit" size={12} />{t('inherit.section')}<span className="muted">{pc.inherited.length}</span></div>
          {pc.inherited.slice().reverse().map((e) => (
            <div key={e.layer.id} className={cx('layer-row context', e.paused && 'paused', session.sceneUI(nodeId).selectedLayers.includes(e.layer.id) && 'active')} role="treeitem" tabIndex={0}
              title={t(e.paused ? 'inherit.rowPaused' : 'inherit.row', { page: pageName(session, e.fromNodeId) })}
              onClick={() => session.setSceneUI(nodeId, { selectedLayers: [e.layer.id] })}
              onDoubleClick={() => revealElement(session, e.fromNodeId, e.layer.id)}
              onContextMenu={(ev) => { ev.preventDefault(); openMenu(ev, [{ label: t('inherit.open', { page: pageName(session, e.fromNodeId) }), icon: 'arrowRight', onClick: () => revealElement(session, e.fromNodeId, e.layer.id) }]); }}>
              <Icon name={icon(e.layer)} size={14} className="layer-icon" />
              <span className="layer-name">{e.layer.name}</span>
              <span className="layer-from">{pageName(session, e.fromNodeId)}</span>
              <Icon name={e.paused ? 'paused' : 'play'} size={11} className="layer-flag" title={t(e.paused ? 'inherit.paused' : 'inherit.running')} />
            </div>
          ))}
        </>
      )}
      {globals.length > 0 && (
        <>
          <div className="layer-section" title={t('global.sectionHint')}><Icon name="globe" size={12} />{t('global.section')}<span className="muted">{globals.length}</span>
            <span className="grow" /><button type="button" className="link-btn" onClick={() => openGlobalPage(session)}>{t('global.edit')}</button></div>
          {globals.map((l) => (
            <div key={l.id} className={cx('layer-row context', !l.visible && 'hidden', session.sceneUI(nodeId).selectedLayers.includes(l.id) && 'active')} role="treeitem" tabIndex={0} title={t('global.row')}
              onClick={() => session.setSceneUI(nodeId, { selectedLayers: [l.id] })}
              onDoubleClick={() => openGlobalPage(session, l.id)}
              onContextMenu={(ev) => { ev.preventDefault(); openMenu(ev, [
                { label: t('global.editOn'), icon: 'arrowRight', onClick: () => openGlobalPage(session, l.id) },
                { label: t('global.moveHere'), icon: 'arrowDown', onClick: () => moveElements(session, GLOBAL_NODE_ID, nodeId, [l.id]) },
              ]); }}>
              <Icon name={icon(l)} size={14} className="layer-icon" />
              <span className="layer-name">{l.name}</span>
              {l.zone === 'back' && <span className="layer-from">{t('global.behindShort')}</span>}
            </div>
          ))}
        </>
      )}
    </>
  );
}

function saveAsComposition(session: ProjectSession, nodeId: string, ids: string[]): void {
  const t = session.i18n.t;
  const scene = session.project.nodes[nodeId].data as SceneData;
  const layers = scene.layers.filter((l) => ids.includes(l.id) || (l.parentId && ids.includes(l.parentId)));
  const { width, height } = session.project.settings.resolution;
  session.update(t('layer.saveComposition'), (d) => {
    d.compositions.push({ id: newId('cmp'), name: layers[0]?.name || t('layer.composition'), width, height, layers: JSON.parse(JSON.stringify(layers)) });
  });
  (globalThis as any).__vneStore?.toast(t('layer.compositionSaved'), 'success');
}

/** Replace a composition layer by an editable group holding copies of the composition's layers. */
function unpackComposition(session: ProjectSession, nodeId: string, layerId: string): void {
  const t = session.i18n.t;
  const scene = session.project.nodes[nodeId].data as SceneData;
  const inst = scene.layers.find((l) => l.id === layerId);
  const comp = session.project.compositions.find((c) => c.id === inst?.props.compositionId);
  if (!inst || !comp) return;
  const groupId = newId('lyr');
  const remapped = remapIds(JSON.parse(JSON.stringify({ layers: comp.layers, tracks: comp.animation?.tracks || [] })) as { layers: Layer[]; tracks: Track[] });
  const copies = remapped.value.layers.map((l) => ({ ...l, parentId: l.parentId || groupId }));
  // The composition's own animation comes along into the scene's animation, at the instance's start.
  const start = Number(inst.props.startAt) || 0;
  const ui = session.sceneUI(nodeId);
  updateScene(session, nodeId, t('layer.unpackComposition'), (s) => {
    const i = s.layers.findIndex((l) => l.id === layerId);
    const group: Layer = { id: groupId, type: 'core.group', name: comp.name, parentId: inst.parentId, visible: inst.visible, locked: false, props: { ...inst.props }, sourceCompositionId: comp.id };
    delete group.props.compositionId;
    delete group.props.speed;
    delete group.props.playback;
    s.layers.splice(i, 1, group, ...copies);
    if (comp.animation && (remapped.value.tracks.length || comp.animation.spans)) {
      let clip = s.animations.find((c) => c.id === ui.clipId) || s.animations[0];
      if (!clip) { clip = createAnimation(comp.name, 3); s.animations.push(clip); }
      for (const tr of remapped.value.tracks) clip.tracks.push({ ...tr, keyframes: tr.keyframes.map((k) => ({ ...k, t: Math.round((k.t + start) * 1000) / 1000 })) });
      for (const [id, sp] of Object.entries(comp.animation.spans || {})) {
        const nid = remapped.map.get(id);
        if (nid && sp) clip.spans = { ...(clip.spans || {}), [nid]: { in: (sp.in || 0) + start, out: sp.out == null ? null : sp.out + start } };
      }
      clip.duration = Math.max(clip.duration, start + clipEnd(comp.animation));
    }
  });
  session.setSceneUI(nodeId, { selectedLayers: [groupId] });
}

/** Write a group's layers back into the composition it was unpacked from (every instance updates). */
function updateComposition(session: ProjectSession, nodeId: string, groupId: string): void {
  const t = session.i18n.t;
  const scene = session.project.nodes[nodeId].data as SceneData;
  const group = scene.layers.find((l) => l.id === groupId);
  if (!group?.sourceCompositionId) return;
  const inside = new Set<string>([groupId]);
  let grew = true;
  while (grew) { grew = false; for (const l of scene.layers) if (l.parentId && inside.has(l.parentId) && !inside.has(l.id)) { inside.add(l.id); grew = true; } }
  const layers = scene.layers.filter((l) => l.id !== groupId && inside.has(l.id)).map((l) => ({ ...JSON.parse(JSON.stringify(l)), parentId: l.parentId === groupId ? null : l.parentId }));
  const name = session.project.compositions.find((c) => c.id === group.sourceCompositionId)?.name || '';
  // Keys of these elements in the scene's animation become the composition's animation again.
  const start = Number(group.props.startAt) || 0;
  const ui = session.sceneUI(nodeId);
  const clip = scene.animations.find((c) => c.id === ui.clipId) || scene.animations[0];
  const tracks = (clip?.tracks || []).filter((tr) => inside.has(tr.layerId) && tr.layerId !== groupId);
  const spans = Object.entries(clip?.spans || {}).filter(([id]) => inside.has(id) && id !== groupId);
  session.update(t('layer.updateComposition', { name }), (d) => {
    const c = d.compositions.find((x) => x.id === group.sourceCompositionId);
    if (!c) return;
    const r = remapIds(JSON.parse(JSON.stringify({ layers, tracks })) as { layers: Layer[]; tracks: Track[] });
    c.layers = r.value.layers;
    if (tracks.length || spans.length) {
      const sh = (v: number) => Math.round((v - start) * 1000) / 1000;
      const anim = { ...(c.animation || createAnimation(name, 1)), tracks: r.value.tracks.map((tr) => ({ ...tr, keyframes: tr.keyframes.map((k) => ({ ...k, t: Math.max(0, sh(k.t)) })) })) };
      anim.spans = spans.length ? Object.fromEntries(spans.map(([id, sp]) => [r.map.get(id) || id, { in: Math.max(0, sh(sp.in || 0)), out: sp.out == null ? null : sh(sp.out) }])) : undefined;
      anim.duration = Math.max(0.1, clipEnd(anim));
      c.animation = anim;
    } else if (c.animation) c.animation = null;
  });
  (globalThis as any).__vneStore?.toast(t('layer.compositionUpdated', { name }), 'success');
}
