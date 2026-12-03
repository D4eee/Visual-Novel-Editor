/**
 * "My nodes" (2.1): node groups kept for reuse in any graph and any project, on this computer.
 * Effect-type groups (effects, screen effects, transitions) and geometry groups are kept apart.
 */
import type { GroupData } from '@vne/core';

export interface MyNode { id: string; name: string; kind: 'fx' | 'geo'; data: GroupData; saved: string }
const KEY = 'vne.myNodes.v1';

function readAll(): MyNode[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeAll(list: MyNode[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
}

export function myNodes(kind: 'fx' | 'geo'): MyNode[] {
  return readAll().filter((m) => m.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
}

/** Save (or replace by name) a group. */
export function saveMyNode(kind: 'fx' | 'geo', name: string, data: GroupData): void {
  const list = readAll().filter((m) => !(m.kind === kind && m.name.toLowerCase() === name.toLowerCase()));
  list.push({ id: `my_${Date.now().toString(36)}`, name, kind, data: JSON.parse(JSON.stringify({ ...data, name })), saved: new Date().toISOString() });
  writeAll(list);
}

export function removeMyNode(id: string): void {
  writeAll(readAll().filter((m) => m.id !== id));
}
