/**
 * Bones and geometry nodes: editing operations used by the canvas, the layers panel and the
 * inspector. Bones are child elements (type core.bone) of the element they bend.
 */
import type { Layer, SceneData } from '@vne/core';
import { createLayer, newId } from '@vne/core';
import { BONE_LAYER, bonesOf, boneMatrices, layerSize, GEO_PRESETS } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { sceneOf, updateScene } from '../scene/sceneOps';
import type { MenuItem } from '../ui/Menu';
import { openComments } from '../team/teamOps';

export const isBone = (l: Layer | undefined | null): boolean => !!l && l.type === BONE_LAYER;

/** The element a bone belongs to (walks up through parent bones). */
export function boneOwner(scene: SceneData, bone: Layer): Layer | null {
  let cur: Layer | undefined = bone;
  const seen = new Set<string>();
  while (cur && isBone(cur) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = cur.parentId ? scene.layers.find((l) => l.id === cur!.parentId) : undefined;
  }
  return cur && !isBone(cur) ? cur : null;
}

/** Whether an element can have bones and geometry nodes. */
export function canRig(session: ProjectSession, l: Layer | undefined | null): boolean {
  if (!l || isBone(l) || l.type === 'core.group') return false;
  return session.engine.layerTypes.get(l.type)?.visual !== false;
}

/** Add a bone to an element (or as a child of a bone, starting at its tip). */
export function addBone(session: ProjectSession, nodeId: string, targetId: string): string | null {
  const t = session.i18n.t;
  const scene = sceneOf(session, nodeId);
  const target = scene?.layers.find((l) => l.id === targetId);
  if (!scene || !target) return null;
  const owner = isBone(target) ? boneOwner(scene, target) : target;
  if (!owner) return null;
  const n = bonesOf(scene.layers, owner.id).length + 1;
  const size = sizeOf(session, scene, owner);
  const extra: Record<string, any> = isBone(target)
    ? { x: Number(target.props.length) || 120, y: 0, rotation: 0, length: Math.round((Number(target.props.length) || 120) * 0.8) }
    : { x: Math.round(size.width / 2), y: Math.round(size.height * 0.85), rotation: -90, length: Math.max(20, Math.round(size.height * 0.35)) };
  const bone = createLayer(session.engine, session.project, BONE_LAYER, `${t('layer.bone')} ${n}`, extra);
  bone.parentId = target.id;
  updateScene(session, nodeId, t('bones.add'), (s) => {
    // Bones sit right after their element (or after the last bone of it) in the list.
    const ids = new Set([owner.id, ...bonesOf(s.layers, owner.id).map((b) => b.id)]);
    let at = -1;
    s.layers.forEach((l, i) => { if (ids.has(l.id)) at = i; });
    s.layers.splice(at + 1, 0, bone);
    // Already bound: the new bone joins at its current place, so nothing jumps.
    const o = s.layers.find((l) => l.id === owner.id)!;
    if (o.deform?.bind) o.deform.bind = { ...o.deform.bind, ...bindOf(s, o, [bone.id]) };
  });
  session.setSceneUI(nodeId, { selectedLayers: [bone.id] });
  return bone.id;
}

function sizeOf(session: ProjectSession, scene: SceneData, l: Layer): { width: number; height: number } {
  const view: any = { engine: session.engine, project: session.project, assets: session.assets, layers: scene.layers, props: (x: Layer) => x.props, reportError: () => {} };
  return layerSize(view, l, l.props);
}

/** Bone rest matrices (their base values, not the animation) of an element. */
function bindOf(s: SceneData, owner: Layer, only?: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, m] of boneMatrices(s.layers, owner.id, (l) => l.props)) if (!only || only.includes(id)) out[id] = m.map((v) => Math.round(v * 1e5) / 1e5);
  return out;
}

/** Bind (or rebind) the bones: their current base pose becomes the rest pose. */
export function bindBones(session: ProjectSession, nodeId: string, ownerId: string): void {
  updateScene(session, nodeId, session.i18n.t('bones.bind'), (s) => {
    const o = s.layers.find((l) => l.id === ownerId);
    if (!o) return;
    o.deform = { grid: 16, falloff: 3, pad: 64, ...(o.deform || {}), bind: bindOf(s, o) };
  });
}

export function unbindBones(session: ProjectSession, nodeId: string, ownerId: string): void {
  updateScene(session, nodeId, session.i18n.t('bones.unbind'), (s) => {
    const o = s.layers.find((l) => l.id === ownerId);
    if (o?.deform) o.deform = { ...o.deform, bind: null };
  });
}

export function setDeform(session: ProjectSession, nodeId: string, ownerId: string, patch: Record<string, any>, mergeKey?: string): void {
  updateScene(session, nodeId, session.i18n.t('bones.settings'), (s) => {
    const o = s.layers.find((l) => l.id === ownerId);
    if (o) o.deform = { grid: 16, falloff: 3, pad: 64, ...(o.deform || {}), ...patch };
  }, mergeKey);
}

/** Open the geometry nodes editor of an element (starting it with an empty graph). */
export function openGeometry(session: ProjectSession, nodeId: string, layerId: string): void {
  const scene = sceneOf(session, nodeId);
  const l = scene?.layers.find((x) => x.id === layerId);
  if (!l) return;
  if (!l.geometry) {
    updateScene(session, nodeId, session.i18n.t('geo.add'), (s) => {
      const x = s.layers.find((y) => y.id === layerId);
      if (x && !x.geometry) x.geometry = GEO_PRESETS[0].make();
    });
  }
  session.setSceneUI(nodeId, { selectedLayers: [layerId], geoOpen: true });
}

export function removeGeometry(session: ProjectSession, nodeId: string, layerId: string): void {
  updateScene(session, nodeId, session.i18n.t('geo.remove'), (s) => {
    const x = s.layers.find((y) => y.id === layerId);
    if (x) delete x.geometry;
  });
}

/** Right-click menu entries for an element (or a bone). */
export function rigMenuItems(session: ProjectSession, nodeId: string, l: Layer): MenuItem[] {
  const t = session.i18n.t;
  const scene = sceneOf(session, nodeId);
  if (!scene) return [];
  if (isBone(l)) {
    const owner = boneOwner(scene, l);
    return [
      { label: t('bones.addChild'), icon: 'bone', onClick: () => addBone(session, nodeId, l.id) },
      ...(owner ? [
        { label: owner.deform?.bind ? t('bones.rebind') : t('bones.bind'), icon: 'link', hint: t('bones.bindHint'), onClick: () => bindBones(session, nodeId, owner.id) },
        { label: t('geo.open'), icon: 'geoNodes', onClick: () => openGeometry(session, nodeId, owner.id) },
      ] : []),
      { separator: true },
    ];
  }
  const comment: MenuItem = { label: session.i18n.t('team.addComment'), icon: 'comment', onClick: () => openComments(session, { kind: 'layer', nodeId, id: l.id }) };
  if (!canRig(session, l)) return [comment, { separator: true }];
  const bones = bonesOf(scene.layers, l.id);
  return [
    comment,
    { label: t('geo.open'), icon: 'geoNodes', hint: t('geo.openHint'), onClick: () => openGeometry(session, nodeId, l.id) },
    { label: t('bones.add'), icon: 'bone', hint: t('bones.addHint'), onClick: () => addBone(session, nodeId, l.id) },
    ...(bones.length ? [{ label: l.deform?.bind ? t('bones.rebind') : t('bones.bind'), icon: 'link', hint: t('bones.bindHint'), onClick: () => bindBones(session, nodeId, l.id) }] : []),
    ...(l.deform?.bind ? [{ label: t('bones.unbind'), icon: 'unlink', onClick: () => unbindBones(session, nodeId, l.id) }] : []),
    { separator: true },
  ];
}

/** Copy bones along with a duplicated element (and point the copy's bind at the new bones). */
export function duplicateBones(s: SceneData, src: Layer, copy: Layer): Layer[] {
  const bones = bonesOf(s.layers, src.id);
  if (!bones.length) return [];
  const map = new Map<string, string>([[src.id, copy.id]]);
  for (const b of bones) map.set(b.id, newId('lyr'));
  const out = bones.map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: map.get(b.id)!, parentId: map.get(b.parentId!) || copy.id }));
  if (copy.deform?.bind) {
    const bind: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(copy.deform.bind)) if (map.has(k)) bind[map.get(k)!] = v;
    copy.deform = { ...copy.deform, bind };
  }
  for (const n of copy.geometry?.nodes || []) if (n.values?.bone && map.has(n.values.bone)) n.values = { ...n.values, bone: map.get(n.values.bone) };
  return out;
}
