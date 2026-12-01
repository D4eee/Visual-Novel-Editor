/**
 * Team (1.4): comments, task status, assignments and the team list, as editor operations.
 * Every change goes through session.update, so in a shared project the same rules apply as
 * for everything else (roles and assignments are checked before the change and by the room).
 */
import type { Actor, CommentAuthor, CommentTarget, Denial, Perm, Project, RoleId, TaskStatus, TeamComment, TeamData, TeamPerson, TeamTask } from '@vne/core';
import { manuscriptOf, HOST_ACTOR, HOST_PERSON, assigneesOf, emptyTeam, hasSceneData, mayWorkOn, newId, teamOf } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store } from '../state/store';
import type { MenuItem } from '../ui/Menu';

const NAME_KEY = 'vne.collab.name';
const COLORS = ['#ff8a5b', '#4fc3f7', '#ffd54f', '#81c784', '#ba68c8', '#f06292', '#4db6ac', '#9575cd', '#e57373', '#aed581'];

/** Who is acting in this editor (everything is allowed when the project is not shared). */
export function actorOf(session: ProjectSession): Actor {
  return session.collab ? session.collab.actor() : { ...HOST_ACTOR, name: myName(session) };
}

export const isHost = (session: ProjectSession) => !session.collab || session.collab.role === 'host';

function myName(session: ProjectSession): string {
  const c = session.collab;
  if (c) return c.self.name;
  try { return localStorage.getItem(NAME_KEY) || session.i18n.t('team.me'); } catch { return session.i18n.t('team.me'); }
}

/** The author recorded on comments written here. */
export function me(session: ProjectSession): CommentAuthor {
  const c = session.collab;
  if (!c) return { name: myName(session), host: true };
  const m = c.self;
  if (c.role === 'host') return { name: m.name, host: true, personId: HOST_PERSON, color: m.color };
  return { name: m.name, personId: m.personId || null, color: m.color };
}

export function can(session: ProjectSession, perm: Perm): boolean { return actorOf(session).perms.includes(perm); }

/** May this editor change the content of the node (assignments; roles aside)? */
export function mayWork(session: ProjectSession, nodeId: string): boolean {
  return !session.collab || mayWorkOn(session.project, actorOf(session), nodeId);
}

/** Read-only for this editor: the scene is someone else's, or the role changes nothing in scenes. */
export function sceneLock(session: ProjectSession, nodeId: string): null | { kind: 'assigned'; names: string[] } | { kind: 'role'; dialogueOnly: boolean } {
  if (!session.collab || !session.collab.hasRoles) return null;
  const a = actorOf(session);
  if (a.host) return null;
  if (!mayWorkOn(session.project, a, nodeId)) return { kind: 'assigned', names: assigneesOf(session.project, nodeId).map((id) => personName(session, id)) };
  if (!a.perms.includes('scenes')) return { kind: 'role', dialogueOnly: a.perms.includes('dialogue') };
  return null;
}

export function personName(session: ProjectSession, id: string): string {
  if (id === HOST_PERSON) {
    // The person sharing, by name when known (in the room, or the name saved in this editor when it is theirs).
    const host = session.collab?.members.find((m) => m.role === 'host' || m.kind === 'host');
    if (host) return host.name;
    if (!session.collab) { try { const n = localStorage.getItem(NAME_KEY); if (n) return n; } catch { /* ignore */ } }
    return session.i18n.t('team.hostPerson');
  }
  return teamOf(session.project).people.find((p) => p.id === id)?.name || '?';
}
export function personColor(session: ProjectSession, id: string): string {
  if (id === HOST_PERSON) return session.collab?.members.find((m) => m.role === 'host')?.color || '#8fa3bf';
  const people = teamOf(session.project).people;
  const p = people.find((x) => x.id === id);
  return p?.color || COLORS[Math.max(0, people.indexOf(p!)) % COLORS.length];
}

/** Why a change was refused, in the editor's language. */
export function denialMessage(session: ProjectSession, d: Denial | null): string {
  const t = session.i18n.t;
  if (!d) return t('team.denied.generic');
  switch (d.reason) {
    case 'perm': return t('team.denied.perm', { what: t(`perm.${d.perm}`) });
    case 'assigned': return t('team.denied.assigned', { names: (d.assignees || []).map((id) => personName(session, id)).join(', ') || '?' });
    case 'manage': return t('team.denied.manage');
    default: return t('team.denied.author');
  }
}

function edit(session: ProjectSession, label: string, fn: (team: TeamData, d: Project) => void, mergeKey?: string): void {
  session.update(label, (d) => {
    if (!d.team) d.team = emptyTeam();
    fn(d.team, d);
  }, mergeKey ? { mergeKey } : undefined);
}

/* ------------------------------------------------------------------ comments */

export function addComment(session: ProjectSession, target: CommentTarget, text: string): string {
  const id = newId('cmt');
  const body = text.trim();
  if (!body) return '';
  edit(session, session.i18n.t('team.addComment'), (team) => {
    team.comments.push({ id, target, author: me(session), text: body.slice(0, 4000), time: new Date().toISOString(), replies: [] });
  });
  return id;
}

export function replyComment(session: ProjectSession, commentId: string, text: string): void {
  const body = text.trim();
  if (!body) return;
  edit(session, session.i18n.t('team.reply'), (team) => {
    const c = team.comments.find((x) => x.id === commentId);
    if (c) c.replies.push({ id: newId('rpl'), author: me(session), text: body.slice(0, 4000), time: new Date().toISOString() });
  });
}

export function resolveComment(session: ProjectSession, commentId: string, resolved: boolean): void {
  edit(session, session.i18n.t(resolved ? 'team.resolve' : 'team.reopen'), (team) => {
    const c = team.comments.find((x) => x.id === commentId);
    if (c) c.resolved = resolved;
  });
}

export function deleteComment(session: ProjectSession, commentId: string, replyId?: string): void {
  edit(session, session.i18n.t('team.deleteComment'), (team) => {
    if (replyId) { const c = team.comments.find((x) => x.id === commentId); if (c) c.replies = c.replies.filter((r) => r.id !== replyId); }
    else team.comments = team.comments.filter((x) => x.id !== commentId);
  });
}

export function isMine(session: ProjectSession, a: CommentAuthor): boolean {
  const m = me(session);
  if (isHost(session)) return true;
  return a.personId ? a.personId === m.personId : !m.personId && a.name === m.name && !a.host;
}

/** What a comment is about, for people. */
export function targetLabel(session: ProjectSession, tg: CommentTarget): string {
  const t = session.i18n.t;
  const p = session.project;
  if (tg.kind === 'project') return t('team.target.project');
  if (tg.kind === 'manuscript') {
    const b = manuscriptOf(p).blocks.find((x) => x.id === tg.id);
    if (!b) return `${t('ms.title')} › ${t('team.target.gone')}`;
    return `${t('ms.title')} › “${b.text.length > 40 ? `${b.text.slice(0, 40)}…` : b.text}”`;
  }
  const node = tg.nodeId ? p.nodes[tg.nodeId] : null;
  const nodeName = node?.name || t('team.target.gone');
  if (tg.kind === 'node') return nodeName;
  if (!node || !hasSceneData(node)) return nodeName;
  if (tg.kind === 'layer') return `${nodeName} › ${node.data.layers.find((l) => l.id === tg.id)?.name || t('team.target.gone')}`;
  for (const l of node.data.layers) {
    const line = Array.isArray(l.props?.lines) ? l.props.lines.find((x: any) => x.id === tg.id) : null;
    if (line) { const txt = String(line.text || ''); return `${nodeName} › “${txt.length > 40 ? `${txt.slice(0, 40)}…` : txt}”`; }
  }
  return `${nodeName} › ${t('team.target.gone')}`;
}

/** Go to what a comment is about. */
export function goTo(session: ProjectSession, tg: CommentTarget): void {
  if (tg.kind === 'manuscript' && tg.id) { session.setUI({ manuscript: session.ui.manuscript || 'split', manuscriptFocus: { blockId: tg.id, key: Date.now() } }); return; }
  if (!tg.nodeId || !session.project.nodes[tg.nodeId]) return;
  session.openNode(tg.nodeId);
  if (tg.kind === 'layer' && tg.id) session.setSceneUI(tg.nodeId, { selectedLayers: [tg.id] });
}

export function openComments(session: ProjectSession, target?: CommentTarget): void {
  store.open({ kind: 'team', tab: 'comments', target });
}

/* ------------------------------------------------------------------ tasks and assignments */

export function taskOf(p: Project, id: string): TeamTask | undefined { return teamOf(p).tasks.find((t) => t.id === id); }

export function setStatus(session: ProjectSession, nodeId: string, status: TaskStatus): void {
  edit(session, session.i18n.t('team.setStatus'), (team) => {
    const t = team.tasks.find((x) => x.id === nodeId);
    if (t) t.status = status;
    else team.tasks.push({ id: nodeId, kind: 'node', assignees: [], status });
  });
}

export function setNote(session: ProjectSession, id: string, kind: 'node' | 'chapter', note: string): void {
  edit(session, session.i18n.t('team.taskNote'), (team) => {
    const t = team.tasks.find((x) => x.id === id);
    if (t) t.note = note;
    else team.tasks.push({ id, kind, assignees: [], note });
  }, `task-note-${id}`);
}

export function setAssignees(session: ProjectSession, id: string, kind: 'node' | 'chapter', people: string[]): void {
  edit(session, session.i18n.t('team.assign'), (team) => {
    const t = team.tasks.find((x) => x.id === id);
    if (t) t.assignees = [...people];
    else team.tasks.push({ id, kind, assignees: [...people], ...(kind === 'node' ? { status: 'todo' as TaskStatus } : {}) });
  });
}

export function toggleAssignee(session: ProjectSession, id: string, kind: 'node' | 'chapter', person: string): void {
  const cur = taskOf(session.project, id)?.assignees || [];
  setAssignees(session, id, kind, cur.includes(person) ? cur.filter((x) => x !== person) : [...cur, person]);
}

/* ------------------------------------------------------------------ people */

export function addPerson(session: ProjectSession, name: string, role: RoleId): string {
  const id = newId('per');
  edit(session, session.i18n.t('team.addPerson'), (team) => {
    team.people.push({ id, name: name.trim().slice(0, 40) || session.i18n.t('team.newPerson'), role, color: COLORS[team.people.length % COLORS.length] });
  });
  return id;
}

export function updatePerson(session: ProjectSession, id: string, patch: Partial<TeamPerson>, mergeKey?: string): void {
  edit(session, session.i18n.t('team.editPerson'), (team) => {
    const p = team.people.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
  }, mergeKey);
}

export function removePerson(session: ProjectSession, id: string): void {
  edit(session, session.i18n.t('team.removePerson'), (team) => {
    team.people = team.people.filter((x) => x.id !== id);
    for (const t of team.tasks) if (t.assignees.includes(id)) t.assignees = t.assignees.filter((x) => x !== id);
  });
}

/** Everyone who can be assigned: the person sharing, then the team list. */
export function assignable(session: ProjectSession): { id: string; name: string; color: string }[] {
  return [{ id: HOST_PERSON, name: personName(session, HOST_PERSON), color: personColor(session, HOST_PERSON) },
    ...teamOf(session.project).people.map((p) => ({ id: p.id, name: p.name, color: personColor(session, p.id) }))];
}

/* ------------------------------------------------------------------ menus */

/** Right-click items for a story node (status, assignment, comments, access). */
export function nodeTeamItems(session: ProjectSession, nodeId: string): MenuItem[] {
  const t = session.i18n.t;
  const p = session.project;
  const node = p.nodes[nodeId];
  if (!node) return [];
  const task = taskOf(p, nodeId);
  const items: MenuItem[] = [];
  items.push({ label: t('team.status'), icon: 'kanban', submenu: (['todo', 'doing', 'review', 'done'] as TaskStatus[]).map((s) => ({ label: t(`status.${s}`), checked: (task?.status || 'todo') === s && !!task, onClick: () => setStatus(session, nodeId, s) })) });
  if (isHost(session)) {
    const cur = task?.assignees || [];
    items.push({ label: t('team.assignTo'), icon: 'userCog', submenu: [
      ...assignable(session).map((a) => ({ label: a.name, checked: cur.includes(a.id), onClick: () => toggleAssignee(session, nodeId, 'node', a.id) })),
      { separator: true },
      { label: t('team.addPersonMenu'), icon: 'userPlus', onClick: () => store.open({ kind: 'team', tab: 'people' }) },
    ] });
  }
  items.push({ label: t('team.addComment'), icon: 'comment', onClick: () => openComments(session, { kind: 'node', nodeId, id: nodeId }) });
  if (session.collab && session.collab.role !== 'host' && !mayWork(session, nodeId)) {
    items.push({ label: t('team.requestAccess'), icon: 'key', onClick: () => requestAccess(session, 'node', nodeId) });
  }
  items.push({ separator: true });
  return items;
}

export async function requestAccess(session: ProjectSession, kind: 'node' | 'chapter' | 'role', target: string | null, role: RoleId | null = null): Promise<void> {
  const c = session.collab;
  const t = session.i18n.t;
  if (!c) return;
  const message = await store.prompt(t('team.requestTitle'), t('team.requestMessage'), '');
  if (message === null) return;
  try {
    await c.request(kind, target, message, role);
    store.toast(t('team.requestSent'), 'success');
  } catch (err: any) {
    store.toast(t('collab.err.other', { error: err?.message || String(err) }), 'error');
  }
}

/** Comments about this node that are not resolved. */
export function openCount(p: Project, nodeId: string): number {
  return teamOf(p).comments.filter((c) => !c.resolved && (c.target.nodeId === nodeId)).length;
}

export type { TeamComment };
