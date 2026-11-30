/**
 * The Team window (1.4): a task board of the scenes, comments, the team list with roles and
 * invitations, and who changed what. Works without sharing too (board and comments as notes);
 * roles, invitations and requests matter once the project is shared.
 */
import { useEffect, useMemo, useState } from 'react';
import type { CommentTarget, Perm, RoleId, StoryNode, TaskStatus, TeamComment } from '@vne/core';
import { HOST_PERSON, PERMS, ROLES, TASK_STATUSES, assigneesOf, hasSceneData, permsOf, teamOf, GLOBAL_NODE_TYPE } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store, useSession, useT } from '../state/store';
import { Modal } from '../ui/Modal';
import { Button, Empty, IconButton, Select, Tabs, TextInput, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { openMenu } from '../ui/Menu';
import { Avatar } from '../collab/CollabUI';
import type { AccessRequest, Invite, Member, RoomHistory } from '../collab/transport';
import {
  addComment, addPerson, assignable, can, deleteComment, goTo, isHost, isMine, mayWork, nodeTeamItems, personColor, personName, removePerson,
  replyComment, requestAccess, resolveComment, sceneLock, setAssignees, setStatus, targetLabel, taskOf, toggleAssignee, updatePerson,
} from './teamOps';
import { call } from '../host';

type Tab = 'board' | 'comments' | 'people' | 'activity';

export function TeamWindow({ session, onClose, tab: initial, target, nodeId }: { session: ProjectSession; onClose: () => void; tab?: Tab; target?: CommentTarget; nodeId?: string }) {
  useSession(session);
  const t = useT();
  const [tab, setTab] = useState<Tab>(initial || 'board');
  const team = teamOf(session.project);
  const open = team.comments.filter((c) => !c.resolved).length;
  const pending = session.collab?.role === 'host' ? session.collab.requests.filter((r) => r.status === 'pending').length : 0;
  return (
    <Modal title={t('team.title')} icon={<Icon name="kanban" size={16} />} onClose={onClose} width={1120} className="team-window">
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'board', label: t('team.tab.board'), icon: 'kanban' },
        { id: 'comments', label: t('team.tab.comments'), icon: 'comment', badge: open ? <span className="badge">{open}</span> : undefined },
        { id: 'people', label: t('team.tab.people'), icon: 'users', badge: pending ? <span className="badge warn">{pending}</span> : undefined },
        { id: 'activity', label: t('team.tab.activity'), icon: 'history' },
      ]} />
      <div className="team-body">
        {tab === 'board' && <Board session={session} />}
        {tab === 'comments' && <Comments session={session} target={target} nodeId={nodeId ?? target?.nodeId} />}
        {tab === 'people' && <People session={session} />}
        {tab === 'activity' && <Activity session={session} />}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ board */

function scenesOf(session: ProjectSession): StoryNode[] {
  return Object.values(session.project.nodes).filter((n) => hasSceneData(n) && n.type !== GLOBAL_NODE_TYPE);
}

function Board({ session }: { session: ProjectSession }) {
  const t = useT();
  const p = session.project;
  const [chapter, setChapter] = useState<string>('');
  const [person, setPerson] = useState<string>('');
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const comments = teamOf(p).comments;
  const nodes = scenesOf(session).filter((n) => (!chapter || n.chapterId === chapter) && (!person || assigneesOf(p, n.id).includes(person)));
  const order = new Map(p.chapters.map((c, i) => [c.id, i]));
  const num = (n: StoryNode) => Number((n.data as any)?.number) || 0;
  nodes.sort((a, b) => (order.get(a.chapterId)! - order.get(b.chapterId)!) || num(a) - num(b) || a.y - b.y || a.x - b.x);
  const statusOf = (id: string): TaskStatus => taskOf(p, id)?.status || 'todo';
  const people = assignable(session);
  const canMove = can(session, 'tasks');
  return (
    <div className="team-board-wrap">
      <div className="team-toolbar">
        <Select value={chapter} options={[{ value: '', label: t('team.allChapters') }, ...p.chapters.map((c) => ({ value: c.id, label: c.name }))]} onChange={setChapter} />
        <Select value={person} options={[{ value: '', label: t('team.everyone') }, ...people.map((x) => ({ value: x.id, label: x.name }))]} onChange={setPerson} />
        <span className="grow" />
        <span className="muted small">{canMove ? t('team.boardHint') : t('team.boardReadOnly')}</span>
      </div>
      <div className="team-board">
        {TASK_STATUSES.map((s) => {
          const list = nodes.filter((n) => statusOf(n.id) === s);
          return (
            <div key={s} className={cx('board-col', `st-${s}`, over === s && 'over')}
              onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s); } }}
              onDragLeave={() => setOver((o) => (o === s ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); if (drag && statusOf(drag) !== s) setStatus(session, drag, s); setDrag(null); }}>
              <div className="board-col-head"><span className={cx('status-dot', `st-${s}`)} />{t(`status.${s}`)}<span className="muted small">{list.length}</span></div>
              <div className="board-cards">
                {list.map((n) => {
                  const who = assigneesOf(p, n.id);
                  const open = comments.filter((c) => !c.resolved && c.target.nodeId === n.id).length;
                  const locked = !mayWork(session, n.id);
                  const note = taskOf(p, n.id)?.note;
                  return (
                    <div key={n.id} className={cx('board-card', locked && 'locked')} draggable={canMove}
                      onDragStart={(e) => { setDrag(n.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.id); }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      onDoubleClick={() => { store.open(null); session.openNode(n.id); }}
                      onContextMenu={(e) => { e.preventDefault(); openMenu(e, [{ label: t('graph.openScene'), icon: 'arrowRight', onClick: () => { store.open(null); session.openNode(n.id); } }, { separator: true }, ...nodeTeamItems(session, n.id)]); }}>
                      <div className="board-card-title">
                        {locked && <Icon name="lock" size={11} />}
                        <span className="grow">{n.name}</span>
                        <IconButton icon="more" size={13} title={t('common.more')} onClick={(e) => openMenu(e, [{ label: t('graph.openScene'), icon: 'arrowRight', onClick: () => { store.open(null); session.openNode(n.id); } }, { separator: true }, ...nodeTeamItems(session, n.id)])} />
                      </div>
                      <div className="muted small">{p.chapters.find((c) => c.id === n.chapterId)?.name}</div>
                      {note && <div className="board-card-note small">{note}</div>}
                      <div className="board-card-foot">
                        <span className="avatars">{who.slice(0, 4).map((id) => <Avatar key={id} m={{ name: personName(session, id), color: personColor(session, id) }} size={18} />)}</span>
                        {!who.length && <span className="muted small">{t('team.open')}</span>}
                        <span className="grow" />
                        {open > 0 && <button type="button" className="chip" onClick={() => store.open({ kind: 'team', tab: 'comments', nodeId: n.id })}><Icon name="comment" size={11} />{open}</button>}
                      </div>
                    </div>
                  );
                })}
                {!list.length && <div className="board-empty muted small">{t('team.noCards')}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <ChapterAssignments session={session} />
    </div>
  );
}

function ChapterAssignments({ session }: { session: ProjectSession }) {
  const t = useT();
  const p = session.project;
  const host = isHost(session);
  return (
    <div className="team-chapters">
      <div className="row-label">{t('team.chapterAssignments')}</div>
      <p className="muted small">{t('team.chapterAssignmentsHint')}</p>
      <div className="team-chapter-list">
        {p.chapters.map((c) => {
          const who = taskOf(p, c.id)?.assignees || [];
          return (
            <div key={c.id} className="team-chapter">
              <span className="grow">{c.name}</span>
              <span className="avatars">{who.map((id) => <Avatar key={id} m={{ name: personName(session, id), color: personColor(session, id) }} size={18} />)}</span>
              <span className="muted small">{who.length ? who.map((id) => personName(session, id)).join(', ') : t('team.open')}</span>
              {host && <Button small icon="userCog" onClick={(e) => openMenu(e, assignable(session).map((a) => ({ label: a.name, checked: who.includes(a.id), onClick: () => toggleAssignee(session, c.id, 'chapter', a.id) })))}>{t('team.assign')}</Button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ comments */

function Comments({ session, target, nodeId }: { session: ProjectSession; target?: CommentTarget; nodeId?: string }) {
  const t = useT();
  const p = session.project;
  const [show, setShow] = useState<'open' | 'resolved' | 'all'>('open');
  const [scope, setScope] = useState<string>(nodeId || '');
  const [draft, setDraft] = useState('');
  const [draftTarget, setDraftTarget] = useState<CommentTarget>(target || (nodeId ? { kind: 'node', nodeId, id: nodeId } : { kind: 'project' }));
  const canWrite = can(session, 'comment');
  const list = teamOf(p).comments
    .filter((c) => (show === 'all' || (show === 'open' ? !c.resolved : !!c.resolved)) && (!scope || c.target.nodeId === scope))
    .slice().reverse();
  const nodes = scenesOf(session).concat(Object.values(p.nodes).filter((n) => !hasSceneData(n) && n.type !== GLOBAL_NODE_TYPE));
  const send = () => { if (addComment(session, draftTarget, draft)) setDraft(''); };
  return (
    <div className="team-comments">
      <div className="team-toolbar">
        <Select value={show} options={[{ value: 'open', label: t('team.show.open') }, { value: 'resolved', label: t('team.show.resolved') }, { value: 'all', label: t('team.show.all') }]} onChange={setShow} />
        <Select value={scope} options={[{ value: '', label: t('team.allNodes') }, ...nodes.map((n) => ({ value: n.id, label: n.name }))]} onChange={setScope} />
      </div>
      {canWrite ? (
        <div className="comment-composer">
          <div className="muted small"><Icon name="comment" size={12} /> {t('team.commentOn', { target: targetLabel(session, draftTarget) })}
            {draftTarget.kind !== 'project' && <button type="button" className="link small" onClick={() => setDraftTarget({ kind: 'project' })}>{t('team.onProjectInstead')}</button>}
          </div>
          <TextInput live multiline rows={2} value={draft} onChange={setDraft} placeholder={t('team.commentPlaceholder')} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
          <div className="row-inline"><span className="grow" /><Button small kind="primary" icon="send" disabled={!draft.trim()} onClick={send}>{t('team.post')}</Button></div>
        </div>
      ) : <p className="muted small">{t('team.cannotComment')}</p>}
      {!list.length ? <Empty icon="comment" title={t('team.noComments')}>{t('team.noCommentsText')}</Empty> : (
        <div className="comment-list">{list.map((c) => <Thread key={c.id} session={session} c={c} />)}</div>
      )}
    </div>
  );
}

function when(session: ProjectSession, iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(session.i18n.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function Thread({ session, c }: { session: ProjectSession; c: TeamComment }) {
  const t = useT();
  const [reply, setReply] = useState('');
  const canWrite = can(session, 'comment');
  return (
    <div className={cx('comment', c.resolved && 'resolved')}>
      <div className="comment-head">
        <button type="button" className="link small comment-target" onClick={() => { store.open(null); goTo(session, c.target); }}>{targetLabel(session, c.target)}</button>
        <span className="grow" />
        {canWrite && <Button small kind="ghost" icon={c.resolved ? 'refresh' : 'circleCheck'} onClick={() => resolveComment(session, c.id, !c.resolved)}>{c.resolved ? t('team.reopen') : t('team.resolve')}</Button>}
        {isMine(session, c.author) && <IconButton icon="trash" size={13} title={t('team.deleteComment')} onClick={() => deleteComment(session, c.id)} />}
      </div>
      <Message session={session} a={c.author} text={c.text} time={c.time} />
      {c.replies.map((r) => (
        <div key={r.id} className="comment-reply">
          <Message session={session} a={r.author} text={r.text} time={r.time} onDelete={isMine(session, r.author) ? () => deleteComment(session, c.id, r.id) : undefined} />
        </div>
      ))}
      {canWrite && !c.resolved && (
        <div className="comment-reply-box">
          <input className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('team.replyPlaceholder')} aria-label={t('team.reply')}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && reply.trim()) { e.preventDefault(); replyComment(session, c.id, reply); setReply(''); } }} />
        </div>
      )}
    </div>
  );
}

function Message({ session, a, text, time, onDelete }: { session: ProjectSession; a: TeamComment['author']; text: string; time: string; onDelete?: () => void }) {
  const t = useT();
  return (
    <div className="comment-msg">
      <Avatar m={{ name: a.name, color: a.color || (a.personId ? personColor(session, a.personId) : '#8fa3bf') }} size={20} />
      <div className="grow">
        <div className="comment-meta"><b>{a.name}</b>{a.host && <span className="muted small"> · {t('collab.kind.host')}</span>}<span className="muted small"> · {when(session, time)}</span>
          {onDelete && <IconButton icon="close" size={11} title={t('team.deleteComment')} onClick={onDelete} />}</div>
        <div className="comment-text">{text}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ people */

function PermBoxes({ value, onChange, disabled }: { value: Perm[]; onChange: (v: Perm[]) => void; disabled?: boolean }) {
  const t = useT();
  return (
    <div className="perm-boxes">
      {PERMS.map((p) => (
        <label key={p} className={cx('perm-box', disabled && 'disabled')} title={t(`perm.${p}.hint`)}>
          <input type="checkbox" checked={value.includes(p)} disabled={disabled} onChange={(e) => onChange(e.target.checked ? [...value, p] : value.filter((x) => x !== p))} />
          {t(`perm.${p}`)}
        </label>
      ))}
    </div>
  );
}

const roleOptions = (t: (k: string) => string) => ROLES.map((r) => ({ value: r, label: t(`role.${r}`) }));

function People({ session }: { session: ProjectSession }) {
  const t = useT();
  const c = session.collab;
  const host = isHost(session);
  const team = teamOf(session.project);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [base, setBase] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<RoleId>('writer');
  const peopleKey = JSON.stringify(team.people.map((p) => [p.id, p.role]));
  useEffect(() => {
    if (!c || c.role !== 'host') return;
    c.invites().then(setInvites).catch(() => setInvites([]));
    call('collab.status').then((st: any) => {
      const a = (st?.addresses || []) as { kind: string; url: string }[];
      setBase((a.find((x) => x.kind === 'public') || a.find((x) => x.kind === 'lan') || a[0])?.url || '');
    }).catch(() => {});
  }, [c, peopleKey]);
  const link = (code: string) => (base ? `${base}#code=${code}` : code);
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); store.toast(t('collab.copied'), 'success'); } catch { store.toast(text); } };
  const me = c?.self;
  return (
    <div className="team-people">
      {c && c.role !== 'host' && me && (
        <div className="team-me">
          <Avatar m={me} />
          <div className="grow">
            <div><b>{me.name}</b> · {t(`role.${me.role === 'host' ? 'editor' : me.role || 'editor'}`)}</div>
            <div className="muted small">{t('team.youCan', { list: (me.perms || PERMS).map((p) => t(`perm.${p}`)).join(', ') || t('team.nothing') })}</div>
          </div>
          <Button small icon="key" onClick={() => requestAccess(session, 'role', null, 'editor')}>{t('team.requestRole')}</Button>
        </div>
      )}
      {c?.role === 'host' && <Requests session={session} />}
      <div className="row-label">{t('team.people')}</div>
      <p className="muted small">{t('team.peopleHint')}</p>
      <div className="team-person-list">
        <div className="team-person host">
          <Avatar m={{ name: personName(session, HOST_PERSON), color: personColor(session, HOST_PERSON) }} />
          <span className="grow"><b>{personName(session, HOST_PERSON)}</b></span>
          <span className="muted small">{t('team.hostRole')}</span>
        </div>
        {team.people.map((p) => {
          const inv = invites.find((i) => i.personId === p.id);
          const online = c?.members.find((m) => m.personId === p.id && m.online);
          return (
            <div key={p.id} className="team-person">
              <Avatar m={{ name: p.name, color: personColor(session, p.id) }} />
              {host ? <TextInput value={p.name} onChange={(v) => updatePerson(session, p.id, { name: v.trim().slice(0, 40) || p.name })} className="person-name" /> : <span className="person-name"><b>{p.name}</b></span>}
              {online && <span className="online-dot" title={t('team.online')} />}
              {host ? <Select value={p.role} options={roleOptions(t)} onChange={(v) => updatePerson(session, p.id, { role: v as RoleId, ...(v === 'custom' && !p.perms ? { perms: ['dialogue', 'comment'] as Perm[] } : {}) })} />
                : <span className="muted small">{t(`role.${p.role}`)}</span>}
              {inv && <span className="invite-code mono" title={t('team.personalCode')}>{inv.code}<IconButton icon="copy" size={12} title={t('collab.copyLink')} onClick={() => copy(link(inv.code))} /></span>}
              {host && <IconButton icon="trash" size={13} title={t('team.removePerson')} onClick={async () => { if (await store.confirm(t('team.removePerson'), t('team.removePersonText', { name: p.name }), t('common.delete'), true)) removePerson(session, p.id); }} />}
              {p.role === 'custom' && <PermBoxes value={p.perms || []} disabled={!host} onChange={(v) => updatePerson(session, p.id, { perms: v })} />}
              {p.role !== 'custom' && <div className="muted small person-perms">{permsOf(p.role).map((x) => t(`perm.${x}`)).join(' · ') || t('team.nothing')}</div>}
            </div>
          );
        })}
        {!team.people.length && <p className="muted small">{t('team.noPeople')}</p>}
      </div>
      {host && (
        <div className="row-inline team-add">
          <TextInput live value={newName} onChange={setNewName} placeholder={t('team.newPersonName')} onEnter={() => { if (newName.trim()) { addPerson(session, newName, newRole); setNewName(''); } }} />
          <Select value={newRole} options={roleOptions(t)} onChange={(v) => setNewRole(v as RoleId)} />
          <Button small icon="userPlus" disabled={!newName.trim()} onClick={() => { addPerson(session, newName, newRole); setNewName(''); }}>{t('team.addPerson')}</Button>
        </div>
      )}
      {c?.role === 'host' && (
        <>
          <div className="row-label">{t('team.roleCodes')}</div>
          <p className="muted small">{t('team.roleCodesHint')}</p>
          <div className="team-codes">
            {invites.filter((i) => !i.personId).map((i) => (
              <div key={i.code} className="team-code"><span>{t(`role.${i.role}`)}</span><span className="mono">{i.code}</span><IconButton icon="copy" size={12} title={t('collab.copyLink')} onClick={() => copy(link(i.code))} /></div>
            ))}
          </div>
          <OnlineMembers session={session} />
        </>
      )}
      <div className="row-label">{t('team.roles')}</div>
      <div className="role-table">
        {(['editor', 'writer', 'viewer'] as RoleId[]).map((r) => <div key={r}><b>{t(`role.${r}`)}</b><span className="muted small">{permsOf(r).map((x) => t(`perm.${x}`)).join(' · ') || t('team.viewOnly')}</span></div>)}
        <div><b>{t('role.custom')}</b><span className="muted small">{t('team.customHint')}</span></div>
      </div>
    </div>
  );
}

function OnlineMembers({ session }: { session: ProjectSession }) {
  const t = useT();
  const c = session.collab!;
  const guests = c.members.filter((m) => m.role !== 'host' && !m.personId);
  if (!guests.length) return null;
  const addToTeam = async (m: Member) => {
    const { addPerson: add } = await import('./teamOps');
    const id = add(session, m.name, (m.role === 'host' ? 'editor' : m.role || 'editor') as RoleId);
    // The room learns the new person with the change; then link the member to it.
    setTimeout(() => c.bindPerson(m.id, id).catch((err) => store.toast(String(err?.message || err), 'error')), 600);
  };
  return (
    <>
      <div className="row-label">{t('team.guests')}</div>
      <p className="muted small">{t('team.guestsHint')}</p>
      <div className="team-person-list">
        {guests.map((m) => (
          <div key={m.id} className={cx('team-person', !m.online && 'offline')}>
            <Avatar m={m} />
            <span className="grow">{m.name}</span>
            <Select value={(m.role || 'editor') as string} options={roleOptions(t)} onChange={(v) => c.setRole(m.id, v as RoleId, v === 'custom' ? (m.custom || ['comment']) : undefined).catch((err) => store.toast(String(err?.message || err), 'error'))} />
            <Button small icon="userPlus" onClick={() => addToTeam(m)}>{t('team.addToTeam')}</Button>
            {m.role === 'custom' && <PermBoxes value={m.custom || []} onChange={(v) => c.setRole(m.id, 'custom', v)} />}
          </div>
        ))}
      </div>
    </>
  );
}

function Requests({ session }: { session: ProjectSession }) {
  const t = useT();
  const c = session.collab!;
  const list = c.requests.filter((r) => r.status === 'pending');
  if (!list.length) return null;
  return (
    <div className="team-requests">
      <div className="team-requests-title"><Icon name="inbox" size={13} /><span>{t('team.requests')}</span></div>
      {list.map((r) => (
        <div key={r.id} className="team-request">
          <div className="grow">
            <div><b>{r.name}</b> · {requestText(session, r)}</div>
            {r.message && <div className="muted small">“{r.message}”</div>}
          </div>
          <Button small kind="primary" onClick={() => approve(session, r)}>{t('team.approve')}</Button>
          <Button small kind="ghost" onClick={() => c.answer(r.id, false)}>{t('team.deny')}</Button>
        </div>
      ))}
    </div>
  );
}

/** What a request is about: a scene or chapter name, or a role. */
export function requestSubject(session: ProjectSession, r: AccessRequest): string {
  if (r.kind === 'role') return session.i18n.t(`role.${r.role || 'editor'}`);
  return (r.kind === 'chapter' ? session.project.chapters.find((c) => c.id === r.target)?.name : session.project.nodes[r.target || '']?.name) || '?';
}

export function requestText(session: ProjectSession, r: AccessRequest): string {
  const t = session.i18n.t;
  if (r.kind === 'role') return t('team.req.role', { role: t(`role.${r.role || 'editor'}`) });
  const name = r.kind === 'chapter' ? session.project.chapters.find((c) => c.id === r.target)?.name : session.project.nodes[r.target || '']?.name;
  return t('team.req.node', { name: name || '?' });
}

/** Approve: give the access asked for (assign the scene, or change the role), then tell the member. */
export async function approve(session: ProjectSession, r: AccessRequest): Promise<void> {
  const c = session.collab!;
  const m = c.members.find((x) => x.id === r.member);
  try {
    if (r.kind === 'role') {
      const role = (r.role || 'editor') as RoleId;
      if (m?.personId) updatePerson(session, m.personId, { role });
      else if (m) await c.setRole(m.id, role);
    } else if (r.target) {
      let personId = m?.personId || null;
      if (!personId && m) {
        personId = addPerson(session, m.name, (m.role === 'host' ? 'editor' : m.role || 'writer') as RoleId);
        await new Promise((res) => setTimeout(res, 600));
        await c.bindPerson(m.id, personId);
      }
      if (personId) {
        const kind = r.kind === 'chapter' ? 'chapter' : 'node';
        const cur = taskOf(session.project, r.target)?.assignees || [];
        if (!cur.includes(personId)) setAssignees(session, r.target, kind, [...cur, personId]);
      }
    }
    await c.answer(r.id, true);
  } catch (err: any) {
    store.toast(String(err?.message || err), 'error');
  }
}

/* ------------------------------------------------------------------ activity */

function Activity({ session }: { session: ProjectSession }) {
  const t = useT();
  const c = session.collab;
  const [member, setMember] = useState<string>('');
  const [data, setData] = useState<RoomHistory | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!c) return;
    let live = true;
    const load = () => c.roomHistory({ member: member || null, limit: 300 }).then((d) => { if (live) { setData(d); setError(''); } }).catch((err) => live && setError(String(err?.message || err)));
    load();
    const id = setInterval(load, 4000);
    return () => { live = false; clearInterval(id); };
  }, [c, member]);
  const steps = useMemo(() => session.history.steps().past.slice().reverse(), [session.version]);
  if (!c) {
    return (
      <div className="team-activity">
        <p className="muted small">{t('team.activitySolo')}</p>
        <div className="activity-list">
          {steps.slice(0, 200).map((s, i) => <div key={i} className="activity-row"><span className="grow">{s.label}</span><span className="muted small">{new Date(s.time).toLocaleTimeString(session.i18n.locale)}</span></div>)}
          {!steps.length && <p className="muted small">{t('team.noActivity')}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="team-activity">
      <div className="team-toolbar">
        <Select value={member} options={[{ value: '', label: t('team.everyone') }, ...(data?.people || []).map((p) => ({ value: p.id, label: `${p.name}${p.online ? '' : ` (${t('collab.offline')})`}` }))]} onChange={setMember} />
        <span className="muted small">{t('team.activityHint')}</span>
      </div>
      {error && <p className="error-text">{error}</p>}
      <div className="activity-list">
        {(data?.events || []).map((e) => (
          <div key={e.seq} className="activity-row">
            <Avatar m={{ name: e.name, color: e.color }} size={18} />
            <b>{e.name}</b>
            <span className="grow">{e.label || t('collab.aChange')}</span>
            {e.nodes.filter((id) => session.project.nodes[id]).slice(0, 3).map((id) => (
              <button key={id} type="button" className="chip" onClick={() => { store.open(null); session.openNode(id); }}>{session.project.nodes[id].name}</button>
            ))}
            <span className="muted small">{new Date(e.time).toLocaleTimeString(session.i18n.locale)}</span>
          </div>
        ))}
        {data && !data.events.length && <p className="muted small">{t('team.noActivity')}</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ top bar */

export function TeamButton({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const team = teamOf(session.project);
  const open = team.comments.filter((c) => !c.resolved).length;
  const pending = session.collab?.role === 'host' ? session.collab.requests.filter((r) => r.status === 'pending').length : 0;
  return (
    <span className="team-button">
      <IconButton icon="kanban" title={`${t('team.title')}${open ? ` · ${t('team.openComments', { n: open })}` : ''}`} onClick={() => store.open({ kind: 'team', tab: pending ? 'people' : undefined })} />
      {(pending > 0 || open > 0) && <span className={cx('team-button-badge', pending > 0 && 'warn')}>{pending || open}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ story graph badges */

/** Status, assignees, open comments and a lock on a story node. */
export function NodeTeamBadges({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  const p = session.project;
  const team = (p as any).team;
  if (!team) return null;
  const task = taskOf(p, nodeId);
  const who = assigneesOf(p, nodeId);
  const open = team.comments.filter((c: TeamComment) => !c.resolved && c.target.nodeId === nodeId).length;
  const locked = !!session.collab && !mayWork(session, nodeId);
  if (!task?.status && !who.length && !open && !locked) return null;
  const t = session.i18n.t;
  return (
    <span className="gnode-team">
      {locked && <span className="gnode-lock" title={t('team.lockedFor', { names: who.map((id) => personName(session, id)).join(', ') })}><Icon name="lock" size={10} /></span>}
      {task?.status && <span className={cx('status-dot', `st-${task.status}`)} title={t(`status.${task.status}`)} />}
      {who.slice(0, 2).map((id) => <Avatar key={id} m={{ name: personName(session, id), color: personColor(session, id) }} size={14} />)}
      {open > 0 && <button type="button" className="gnode-comments" title={t('team.openComments', { n: open })} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); store.open({ kind: 'team', tab: 'comments', nodeId }); }}><Icon name="comment" size={10} />{open}</button>}
    </span>
  );
}

/** Open comments on this scene (scene header). */
export function SceneCommentsButton({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  const t = useT();
  const n = teamOf(session.project).comments.filter((c) => !c.resolved && c.target.nodeId === nodeId).length;
  return (
    <button type="button" className={cx('scene-comments-btn', n > 0 && 'has')} title={n ? t('team.openComments', { n }) : t('team.addComment')} onClick={() => store.open({ kind: 'team', tab: 'comments', nodeId })}>
      <Icon name="comment" size={13} />{n > 0 && <span>{n}</span>}
    </button>
  );
}

/** A banner on scenes this editor may only look at. */
export function SceneLockBanner({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  const t = useT();
  const lock = sceneLock(session, nodeId);
  if (!lock) return null;
  return (
    <div className="scene-lock-banner">
      <Icon name="lock" size={13} />
      <span className="grow">{lock.kind === 'assigned' ? t('team.lockedFor', { names: lock.names.join(', ') || '?' }) : lock.dialogueOnly ? t('team.dialogueOnly') : t('team.viewOnlyRole')}</span>
      {lock.kind === 'assigned' ? <Button small icon="key" onClick={() => requestAccess(session, 'node', nodeId)}>{t('team.requestAccess')}</Button>
        : <Button small icon="key" onClick={() => requestAccess(session, 'role', null, 'editor')}>{t('team.requestRole')}</Button>}
    </div>
  );
}

