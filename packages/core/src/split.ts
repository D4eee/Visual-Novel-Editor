/**
 * Project layout on disk (format 7): `project.vne.json` holds everything except the story
 * nodes, each node is `nodes/<id>.json`, and per-person editor state (views, last chapter)
 * goes to `.vne/editor.json`, which is not shared. Small files that change one at a time
 * merge cleanly in Git and sync well through shared folders.
 */
import type { Project } from './types';

export const NODE_DIR = 'nodes';

export interface SplitProject {
  /** project.vne.json without nodes, editor state and the modified time. */
  main: Record<string, unknown>;
  /** File name (without folder) → node. */
  nodes: Record<string, unknown>;
  editor: unknown;
}

const SAFE = /^[\w-]{1,120}$/;
export const nodeFileName = (id: string) => `${SAFE.test(id) ? id : encodeURIComponent(id).replace(/%/g, '_')}.json`;

export function splitProject(project: Project): SplitProject {
  const { nodes, editor, modified, ...rest } = project as Project & { modified?: string };
  void modified;
  const files: Record<string, unknown> = {};
  for (const [id, node] of Object.entries(nodes || {})) files[nodeFileName(id)] = node;
  return { main: { ...rest, nodeFiles: NODE_DIR }, nodes: files, editor };
}

/** Put a split project back together (nodes keyed by their own ids). */
export function joinProject(main: Record<string, any>, nodes: unknown[], editor?: unknown, modified?: string): Project {
  const { nodeFiles, ...rest } = main;
  void nodeFiles;
  const out: any = { ...rest, nodes: { ...(rest.nodes || {}) } };
  for (const n of nodes) if (n && typeof n === 'object' && typeof (n as any).id === 'string') out.nodes[(n as any).id] = n;
  if (editor && typeof editor === 'object') out.editor = editor;
  if (modified) out.modified = modified;
  return out as Project;
}

/** Stable text for a file in the split layout (two-space indent, final newline). */
export const fileText = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
