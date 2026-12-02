/**
 * What the player has unlocked for the Extras menu (1.5): images seen, music heard, scenes and
 * endings reached, and the story nodes visited (for the route map). Kept across playthroughs in
 * the game's storage; previews keep it in memory only.
 */
import type { Project, SceneData, StoryNode } from '@vne/core';

export type UnlockKind = 'cg' | 'music' | 'nodes' | 'endings' | 'codex' | 'achievements';

export class Unlocks {
  private sets: Record<UnlockKind, Set<string>> = { cg: new Set(), music: new Set(), nodes: new Set(), endings: new Set(), codex: new Set(), achievements: new Set() };
  private timer: any = 0;

  constructor(private key: string | null, readonly all = false) {
    if (!key) return;
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      for (const k of Object.keys(this.sets) as UnlockKind[]) if (Array.isArray(raw[k])) for (const v of raw[k]) this.sets[k].add(String(v));
    } catch { /* ignore */ }
  }

  has(kind: UnlockKind, id: string): boolean {
    return this.all || this.sets[kind].has(id);
  }

  /** Unlock; true when it was not unlocked before. */
  add(kind: UnlockKind, id: string | null | undefined): boolean {
    if (!id || this.sets[kind].has(id)) return false;
    this.sets[kind].add(id);
    this.persist();
    return true;
  }

  count(kind: UnlockKind, ids: string[]): number {
    return ids.filter((id) => this.has(kind, id)).length;
  }

  private persist(): void {
    if (!this.key) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const out: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(this.sets)) out[k] = [...v];
      try { localStorage.setItem(this.key!, JSON.stringify(out)); } catch { /* ignore */ }
    }, 200);
  }
}

/** Scene-to-scene connections, following logic nodes in between (for the route map). */
export function sceneLinks(p: Project): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  const isStop = (n: StoryNode | undefined) => !!n && (n.type === 'core.scene' || n.type === 'core.ending');
  for (const n of Object.values(p.nodes)) {
    if (n.type !== 'core.scene' && n.type !== 'core.start') continue;
    const seen = new Set<string>([n.id]);
    const queue = p.edges.filter((e) => e.from.node === n.id).map((e) => e.to.node);
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const m = p.nodes[id];
      if (!m) continue;
      if (isStop(m)) { if (!out.some((x) => x.from === n.id && x.to === id)) out.push({ from: n.id, to: id }); continue; }
      if (m.type === 'core.jumpIn') {
        const num = (m.data as any).number;
        for (const j of Object.values(p.nodes)) if (j.type === 'core.jumpOut' && (j.data as any).number === num) queue.push(j.id);
      }
      for (const e of p.edges) if (e.from.node === id) queue.push(e.to.node);
    }
  }
  return out;
}

/** Scene name for players (the node name). */
export const sceneTitle = (n: StoryNode) => n.name || String((n.data as SceneData).number ?? '');
