import { Engine, EffectNode, GROUP_NODE, REROUTE_NODE, layoutGraph } from '@vne/core';

/** Sizes match GraphCanvas: header, one row per port pair, an image preview, one row per inline value. */
const HEAD = 36, ROW = 24, PREVIEW = 162, VALUE = 30, PAD = 12;

/**
 * Arrange a node graph so no two nodes overlap (2.1.1). Used when a ready-made graph is added or the
 * AI writes one: their stored positions do not know how tall nodes are with previews.
 */
export function tidyNodeGraph(engine: Engine, g: { nodes: EffectNode[]; edges: { from: { node: string; port: string }; to: { node: string; port: string } }[] }, kind: 'fx' | 'geo' = 'fx'): void {
  const connected = new Set(g.edges.map((e) => `${e.to.node}:${e.to.port}`));
  layoutGraph(g as any, (n) => {
    if (n.type === REROUTE_NODE) return { w: 18, h: 18 };
    if (n.type === GROUP_NODE) {
      const d: any = n.values || {};
      const rows = Math.max((d.inputs || []).length, (d.outputs || []).length, 1);
      return { w: 220, h: HEAD + rows * ROW + (kind === 'fx' ? PREVIEW : 0) + PAD };
    }
    const def: any = kind === 'fx' ? engine.effectNodes.get(n.type) : engine.geoNodes.get(n.type);
    if (!def) return { w: 210, h: HEAD + ROW + PAD };
    const ins = (def.inputs || []).filter((x: any) => !x.inlineOnly);
    const outs = def.outputs || [];
    const inline = (def.inputs || []).filter((x: any) => x.inlineOnly || (!connected.has(`${n.id}:${x.id}`) && !['image', 'geometry', 'deform'].includes(x.type)));
    const preview = kind === 'fx' && outs.some((x: any) => x.type === 'image');
    const w = kind === 'geo' ? 220 : n.type === 'fx.shader' || n.type === 'tr.glsl' ? 320 : 210;
    const code = w === 320 ? 140 : 0; // the code box
    return { w, h: HEAD + Math.max(ins.length, outs.length) * ROW + (preview ? PREVIEW : 0) + inline.length * VALUE + code + PAD };
  });
}
