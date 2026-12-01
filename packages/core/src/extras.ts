/**
 * The Extras menu (1.5): what the gallery, music room, scene replay, endings list and route map
 * contain. Authors choose by tagging images "CG" and audio "BGM" (asset tags), and by marking
 * scenes as replayable; endings and the route map come from the story graph.
 */
import type { Asset, ExtrasSettings, Id, Layer, Project, SceneData, StoryNode, EndingData } from './types';

export const CG_TAG = 'CG';
export const BGM_TAG = 'BGM';

export const DEFAULT_EXTRAS: ExtrasSettings = { enabled: false, gallery: true, music: true, replay: true, endings: true, routeMap: true, locked: 'mystery' };

export function extrasOf(p: Project): ExtrasSettings {
  return { ...DEFAULT_EXTRAS, ...(p.settings.extras || {}) };
}

export const hasTag = (a: Asset, tag: string) => a.tags.some((t) => t.trim().toLowerCase() === tag.toLowerCase());

export function galleryAssets(p: Project): Asset[] {
  return p.assets.filter((a) => a.kind === 'image' && hasTag(a, CG_TAG));
}

export function musicAssets(p: Project): Asset[] {
  return p.assets.filter((a) => a.kind === 'audio' && hasTag(a, BGM_TAG));
}

export function replayScenes(p: Project): StoryNode[] {
  return Object.values(p.nodes).filter((n) => n.type === 'core.scene' && (n.data as SceneData).replay);
}

export function endingNodes(p: Project): StoryNode<EndingData>[] {
  return Object.values(p.nodes).filter((n) => n.type === 'core.ending') as StoryNode<EndingData>[];
}

/** Image and audio assets a scene uses directly (elements, backgrounds, media). */
export function sceneAssetIds(layers: Layer[]): Id[] {
  const out = new Set<Id>();
  for (const l of layers) {
    const p = l.props || {};
    for (const k of ['assetId', 'imageAssetId', 'backgroundAssetId', 'musicAssetId']) if (typeof p[k] === 'string' && p[k]) out.add(p[k]);
    if (Array.isArray(p.frames)) for (const f of p.frames) if (f && typeof f.assetId === 'string') out.add(f.assetId);
  }
  return [...out];
}

/** Whether any part of the Extras menu has something to show. */
export function extrasHaveContent(p: Project): boolean {
  const x = extrasOf(p);
  if (!x.enabled) return false;
  return (x.gallery && galleryAssets(p).length > 0) || (x.music && musicAssets(p).length > 0) || (x.replay && replayScenes(p).length > 0)
    || (x.endings && endingNodes(p).length > 0) || x.routeMap;
}
