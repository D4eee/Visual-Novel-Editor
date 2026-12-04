/**
 * Transition nodes in the story graph (2.1.1): a node between two pages that sets the next page's
 * transition. Each new node has its own transition graph.
 */
import type { Engine } from './registry';
import type { Project, StoryNode, TransitionRef } from './types';
import { createNode } from './defaults';
import { connect } from './graph';

/**
 * Put a transition node on a connection: A → transition → B. The connection's own transition (if any),
 * or `transition`, replaces the node's new graph. Mutates the draft; returns the node.
 */
export function insertTransitionNode(engine: Engine, draft: Project, edgeId: string, name: string, transition?: TransitionRef | null): StoryNode | null {
  const e = draft.edges.find((x) => x.id === edgeId);
  if (!e) return null;
  const a = draft.nodes[e.from.node], b = draft.nodes[e.to.node];
  if (!a || !b) return null;
  // Between the two pages, moved down until it does not cover another node (nodes are about 240 × 110).
  const x = Math.round((a.x + b.x) / 2 / 16) * 16;
  let y = Math.round(((a.y + b.y) / 2 + 60) / 16) * 16;
  const others = Object.values(draft.nodes).filter((o) => o.chapterId === b.chapterId);
  for (let k = 0; k < 40 && others.some((o) => Math.abs(o.x - x) < 250 && Math.abs(o.y - y) < 120); k++) y += 128;
  const n = createNode(engine, draft, 'core.transition', b.chapterId, x, y, name);
  const given = transition !== undefined ? transition : e.transition;
  if (given !== undefined) {
    const own = (n.data as any).transition;
    if (own?.type === 'graph') draft.transitionGraphs = (draft.transitionGraphs || []).filter((g) => g.id !== own.graphId);
    (n.data as any).transition = given;
  } else {
    const own = (n.data as any).transition;
    const g = own?.type === 'graph' ? (draft.transitionGraphs || []).find((x) => x.id === own.graphId) : null;
    if (g) g.name = name;
  }
  draft.nodes[n.id] = n;
  draft.edges = draft.edges.filter((x) => x.id !== edgeId);
  connect(engine, draft, e.from, { node: n.id, port: 'in' });
  connect(engine, draft, { node: n.id, port: 'out' }, e.to);
  return n;
}
