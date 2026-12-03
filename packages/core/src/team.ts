/**
 * Teams (1.4): roles, permissions, who works on which chapter or scene, task status and
 * comments. The data lives in the project (`project.team`) so it is kept between sessions;
 * the rules here are applied twice when a project is shared: by each editor before it makes a
 * change (so people get a clear message) and by the room, which refuses changes a member may
 * not make (so a modified editor cannot get around them).
 */
import type { Id, Project } from './types';
import type { Op, Seg } from './collab';
import { DIALOGUE_LAYER, CHOICE_LAYER } from './elements';

/** What a member may change. */
export type Perm =
  | 'story'     // the story graph: nodes, connections, chapters, non-scene node settings
  | 'scenes'    // scene content: elements, animation, interactions, compositions, effect graphs
  | 'dialogue'  // dialogue lines, choice texts and translations
  | 'assets'    // importing and organizing assets
  | 'data'      // characters, variables, items, project settings, modules
  | 'comment'   // write comments and replies, resolve them
  | 'tasks'     // change task status and notes (of the member's own or unassigned tasks)
  | 'manuscript'; // write the manuscript (1.5)

export const PERMS: Perm[] = ['story', 'scenes', 'dialogue', 'manuscript', 'assets', 'data', 'comment', 'tasks'];

export type RoleId = 'editor' | 'writer' | 'viewer' | 'custom';
export const ROLES: RoleId[] = ['editor', 'writer', 'viewer', 'custom'];
export const ROLE_PERMS: Record<Exclude<RoleId, 'custom'>, Perm[]> = {
  editor: [...PERMS],
  writer: ['dialogue', 'manuscript', 'comment', 'tasks'],
  viewer: [],
};

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export const TASK_STATUSES: TaskStatus[] = ['todo', 'doing', 'review', 'done'];

/** A person on the team (kept with the project; gets a personal invitation code when shared). */
export interface TeamPerson {
  id: Id;
  name: string;
  role: RoleId;
  /** For role "custom". */
  perms?: Perm[];
  color?: string;
}

/** Who works on a chapter or story node, and how far it is. The id is the chapter's or node's. */
export interface TeamTask {
  id: Id;
  kind: 'node' | 'chapter';
  /** Person ids; "host" is the person who shares the project. Empty: anyone may edit it. */
  assignees: string[];
  status?: TaskStatus;
  note?: string;
}

export interface CommentTarget {
  /** manuscript: a manuscript block (id). */
  kind: 'project' | 'node' | 'layer' | 'line' | 'manuscript';
  /** The story node (scene) for node, layer and line comments. */
  nodeId?: Id;
  /** The element or line. */
  id?: Id;
}
export interface CommentAuthor { name: string; personId?: Id | null; color?: string; host?: boolean }
export interface TeamReply { id: Id; author: CommentAuthor; text: string; time: string }
export interface TeamComment {
  id: Id;
  target: CommentTarget;
  author: CommentAuthor;
  text: string;
  time: string;
  resolved?: boolean;
  replies: TeamReply[];
}

export interface TeamData {
  people: TeamPerson[];
  tasks: TeamTask[];
  comments: TeamComment[];
}

export const HOST_PERSON = 'host';

export function emptyTeam(): TeamData { return { people: [], tasks: [], comments: [] }; }
export function teamOf(p: Project): TeamData {
  const t = (p as any).team as Partial<TeamData> | undefined;
  return { people: t?.people || [], tasks: t?.tasks || [], comments: t?.comments || [] };
}

export function permsOf(role: RoleId | 'host' | undefined | null, custom?: Perm[] | null): Perm[] {
  if (role === 'host') return [...PERMS];
  if (role === 'custom') return (custom || []).filter((p) => PERMS.includes(p));
  return ROLE_PERMS[(role || 'viewer') as Exclude<RoleId, 'custom'>] ? [...ROLE_PERMS[(role || 'viewer') as Exclude<RoleId, 'custom'>]] : [];
}

/** Who is making a change. */
export interface Actor {
  /** The person sharing the project: may do everything, and manages the team. */
  host: boolean;
  perms: Perm[];
  /** Team person this member is (joined with a personal code), if any. */
  personId?: Id | null;
  name: string;
}

export const HOST_ACTOR: Actor = { host: true, perms: [...PERMS], personId: HOST_PERSON, name: '' };

/** The people assigned to a node: its own task's, else its chapter's (empty: open to everyone). */
export function assigneesOf(p: Project, nodeId: Id): string[] {
  const team = teamOf(p);
  const own = team.tasks.find((t) => t.kind === 'node' && t.id === nodeId);
  if (own && own.assignees.length) return own.assignees;
  const node = p.nodes[nodeId];
  if (!node) return [];
  const ch = team.tasks.find((t) => t.kind === 'chapter' && t.id === node.chapterId);
  return ch?.assignees || [];
}

export function chapterAssignees(p: Project, chapterId: Id): string[] {
  return teamOf(p).tasks.find((t) => t.kind === 'chapter' && t.id === chapterId)?.assignees || [];
}

const isAssignee = (a: Actor, list: string[]) => a.host || !list.length || (!!a.personId && list.includes(a.personId));

/** May this actor change the content of this node (permissions aside)? */
export function mayWorkOn(p: Project, a: Actor, nodeId: Id): boolean {
  return isAssignee(a, assigneesOf(p, nodeId));
}

export type DenialReason = 'perm' | 'assigned' | 'manage' | 'author';
export interface Denial {
  reason: DenialReason;
  /** The permission that was missing (reason "perm"). */
  perm?: Perm;
  /** The node or chapter that is assigned to others (reason "assigned"). */
  nodeId?: Id;
  chapterId?: Id;
  assignees?: string[];
}

const segId = (s: Seg | undefined): string | null => (s && typeof s === 'object' ? s.id : typeof s === 'string' ? s : null);

/** What an operation changes: the permission it needs and where (for assignments). */
export function classifyOp(p: Project, op: Op): { perm: Perm | 'manage' | 'team' | 'free'; nodeId?: Id; chapterId?: Id } {
  const path = op.p;
  const top = path[0];
  if (path.length === 0) return { perm: 'manage' };
  switch (top) {
    case 'nodes': {
      const nodeId = segId(path[1]);
      if (!nodeId) return { perm: 'story' };
      const node = p.nodes[nodeId];
      if (path.length === 2) {
        // A whole node added or removed.
        const v: any = op.k === 'set' ? op.v : null;
        return { perm: 'story', nodeId: node ? nodeId : undefined, chapterId: v?.chapterId || node?.chapterId };
      }
      if (path[2] !== 'data') return { perm: 'story', nodeId };
      const isScene = !!node && !!(node.data && Array.isArray((node.data as any).layers));
      if (!isScene) return { perm: 'story', nodeId };
      if (path[3] === 'layers') {
        const layerId = segId(path[4]);
        const layer = layerId ? (node.data as any).layers.find((l: any) => l.id === layerId) : null;
        const type = layer?.type ?? ((op.k === 'ins' || op.k === 'set') && path.length <= 5 ? (op.v as any)?.type : undefined);
        if (type === DIALOGUE_LAYER && (path.length <= 5 || (path[5] === 'props' && path[6] === 'lines'))) return { perm: 'dialogue', nodeId };
        if (type === CHOICE_LAYER && path[5] === 'props' && path[6] === 'text') return { perm: 'dialogue', nodeId };
      }
      return { perm: 'scenes', nodeId };
    }
    case 'edges': {
      const id = segId(path[1]) || (op.k === 'rm' ? op.id : null);
      const edge = id ? p.edges.find((e) => e.id === id) : null;
      const from = edge?.from.node ?? (op.k === 'ins' || op.k === 'set' ? (op.v as any)?.from?.node : undefined);
      return { perm: 'story', nodeId: from && p.nodes[from] ? from : undefined };
    }
    case 'chapters': {
      const id = segId(path[1]) || (op.k === 'rm' ? op.id : null);
      return { perm: 'story', chapterId: id || undefined };
    }
    case 'compositions': case 'effectGraphs': case 'transitionGraphs': case 'behaviors': return { perm: 'scenes' };
    case 'localization': return { perm: 'dialogue' };
    case 'assets': return { perm: 'assets' };
    case 'team': return { perm: 'team' };
    case 'manuscript': {
      // A block under a chapter heading linked to a chapter follows that chapter's assignment.
      const blocks: any[] = (p as any).manuscript?.blocks || [];
      // A new block counts as part of the block it was inserted after.
      const id = segId(path[2]) || (op.k === 'rm' ? op.id : op.k === 'ins' ? op.after : null);
      const idx = id ? blocks.findIndex((b) => b.id === id) : -1;
      let chapterId: Id | undefined;
      for (let i = idx; i >= 0; i--) { const b = blocks[i]; if (/^\s*#(?!#)/.test(String(b.text || ''))) { chapterId = b.link?.chapterId || undefined; break; } }
      return { perm: 'manuscript', chapterId: chapterId && p.chapters.some((c) => c.id === chapterId) ? chapterId : undefined };
    }
    case 'editor': case 'modified': return { perm: 'free' };
    default: return { perm: 'data' };
  }
}

/**
 * Check a change against the actor's permissions and assignments. Returns null when it is
 * allowed, otherwise why not. `p` is the project before the change.
 */
export function checkOps(p: Project, ops: Op[], a: Actor): Denial | null {
  if (a.host) return null;
  for (const op of ops) {
    const c = classifyOp(p, op);
    if (c.perm === 'free') continue;
    if (c.perm === 'manage') return { reason: 'manage' };
    if (c.perm === 'team') { const d = checkTeamOp(p, op, a); if (d) return d; continue; }
    if (!a.perms.includes(c.perm)) return { reason: 'perm', perm: c.perm };
    if (c.nodeId && !mayWorkOn(p, a, c.nodeId)) return { reason: 'assigned', nodeId: c.nodeId, assignees: assigneesOf(p, c.nodeId) };
    if (!c.nodeId && c.chapterId) {
      const list = chapterAssignees(p, c.chapterId);
      if (!isAssignee(a, list)) return { reason: 'assigned', chapterId: c.chapterId, assignees: list };
    }
  }
  return null;
}

const sameAuthor = (x: CommentAuthor | undefined, a: Actor) =>
  !!x && (x.personId ? x.personId === a.personId : !a.personId && x.name === a.name && !x.host);

function checkTeamOp(p: Project, op: Op, a: Actor): Denial | null {
  const path = op.p;
  const team = teamOf(p);
  const part = path[1];
  if (part === 'people' || path.length === 1) return { reason: 'manage' };
  if (part === 'tasks') {
    const id = segId(path[2]) || (op.k === 'rm' ? op.id : null);
    const task = id ? team.tasks.find((t) => t.id === id) : null;
    if (op.k === 'rm' || (path.length <= 3 && op.k !== 'ord')) {
      // Adding or removing a whole task: fine without assignees (a status on an open scene).
      const v: any = op.k === 'ins' || op.k === 'set' ? op.v : null;
      if (op.k === 'rm' || (v?.assignees?.length ?? 0) > 0 || (task?.assignees.length ?? 0) > 0) return { reason: 'manage' };
      if (!a.perms.includes('tasks')) return { reason: 'perm', perm: 'tasks' };
      return v?.kind === 'node' && p.nodes[v.id] && !mayWorkOn(p, a, v.id) ? { reason: 'assigned', nodeId: v.id, assignees: assigneesOf(p, v.id) } : null;
    }
    if (path[3] === 'assignees' || path[3] === 'kind' || path[3] === 'id') return { reason: 'manage' };
    if (!a.perms.includes('tasks')) return { reason: 'perm', perm: 'tasks' };
    if (task && !isAssignee(a, task.kind === 'node' ? assigneesOf(p, task.id) : task.assignees)) return { reason: 'assigned', nodeId: task.kind === 'node' ? task.id : undefined, chapterId: task.kind === 'chapter' ? task.id : undefined, assignees: task.assignees };
    return null;
  }
  if (part === 'comments') {
    if (!a.perms.includes('comment')) return { reason: 'perm', perm: 'comment' };
    const id = segId(path[2]) || (op.k === 'rm' ? op.id : null);
    const c = id ? team.comments.find((x) => x.id === id) : null;
    if (path.length <= 3) {
      if (op.k === 'ord') return null;
      if (op.k === 'rm') return c && sameAuthor(c.author, a) ? null : { reason: 'author' };
      // A new comment must be the actor's own.
      const v: any = (op as any).v;
      if (c) return sameAuthor(c.author, a) ? null : { reason: 'author' };
      return sameAuthor(v?.author, a) ? null : { reason: 'author' };
    }
    if (!c) return null; // the comment is gone: the operation is skipped anyway
    if (path[3] === 'resolved') return null;
    if (path[3] === 'replies') {
      const rid = segId(path[4]) || (op.k === 'rm' ? op.id : null);
      const r = rid ? c.replies.find((x) => x.id === rid) : null;
      if (r) return sameAuthor(r.author, a) ? null : { reason: 'author' };
      const v: any = (op as any).v;
      if (op.k === 'ins' || op.k === 'set') return path.length === 4 && op.k === 'set' ? { reason: 'author' } : sameAuthor(v?.author, a) ? null : { reason: 'author' };
      return null;
    }
    return sameAuthor(c.author, a) ? null : { reason: 'author' };
  }
  return { reason: 'manage' };
}

/** Comments about a node (and its elements and lines). */
export function commentsFor(p: Project, nodeId: Id | null, opts: { open?: boolean } = {}): TeamComment[] {
  return teamOf(p).comments.filter((c) => (nodeId === null || c.target.nodeId === nodeId || (c.target.kind === 'node' && c.target.id === nodeId)) && (!opts.open || !c.resolved));
}
