/**
 * Collaboration UI: share a project (host), join a room (editor or browser), the members
 * bar in the top bar, and where others are (story graph badges, canvas outlines and cursors).
 */
import { useEffect, useState } from 'react';
import type { ProjectSession } from '../state/session';
import { store, useSession, useStore, useT } from '../state/store';
import { Button, Field, IconButton, TextInput, Toggle, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { openMenuBelow } from '../ui/Menu';
import { SyncedHistory } from '@vne/core';
import { guestPage, hostInfo } from '../host';
import type { Member } from './transport';
import { CollabError, HttpTransport, transportFor } from './transport';
import { denialMessage, requestAccess } from '../team/teamOps';
import { requestSubject, requestText } from '../team/TeamWindow';

const NAME_KEY = 'vne.collab.name';
const ADDR_KEY = 'vne.collab.lastAddress';
const SHARE_KEY = 'vne.collab.share';
const load = (k: string, d = '') => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

export async function defaultName(): Promise<string> {
  const saved = load(NAME_KEY);
  if (saved) return saved;
  try { const info = await hostInfo(); const n = info.home?.split(/[\\/]/).filter(Boolean).pop(); if (n) return n; } catch { /* ignore */ }
  return '';
}

export function Avatar({ m, size = 22, ring }: { m: Pick<Member, 'name' | 'color'>; size?: number; ring?: boolean }) {
  const letter = (m.name || '?').trim().slice(0, 1).toUpperCase();
  return <span className={cx('avatar', ring && 'ring')} style={{ background: m.color, width: size, height: size, fontSize: Math.round(size * 0.48) }} aria-hidden>{letter}</span>;
}

/* ------------------------------------------------------------------ top bar */

export function CollabButton({ session }: { session: ProjectSession }) {
  useSession(session);
  const t = useT();
  const c = session.collab;
  if (!c) {
    if (guestPage) return null;
    return <IconButton icon="users" title={t('collab.share')} onClick={() => store.open({ kind: 'share' })} />;
  }
  const others = c.others();
  const status = c.status;
  const where = (m: Member) => {
    const id = m.presence?.nodeId;
    return id ? session.project.nodes[id]?.name || t('collab.aScene') : t('collab.onGraph');
  };
  const menu = (e: React.MouseEvent) => openMenuBelow(e.currentTarget as HTMLElement, [
    { header: true, label: `${t('collab.room')}: ${c.roomName}` },
    { label: `${c.me.name} (${t('collab.you')})`, icon: 'user', disabled: true },
    ...others.map((m) => ({ label: `${m.name} · ${where(m)}`, icon: m.kind === 'browser' ? 'globe' : 'user', onClick: () => follow(session, m) })),
    ...(others.length ? [] : [{ label: t('collab.alone'), disabled: true }]),
    { separator: true },
    ...(c.role === 'host' ? [{ label: t('collab.manage'), icon: 'settings', onClick: () => store.open({ kind: 'share' }) }] : []),
    ...(c.role === 'guest' && !guestPage ? [{ label: t('collab.leave'), icon: 'logout', onClick: () => store.closeSession(store.sessions.indexOf(session)) }] : []),
  ]);
  return (
    <button type="button" className={cx('collab-bar', status)} onClick={menu} title={t(`collab.status.${status}`)}>
      <span className={cx('collab-dot', status)} />
      <span className="avatars">
        <Avatar m={c.me} ring />
        {others.slice(0, 4).map((m) => <Avatar key={m.id} m={m} />)}
        {others.length > 4 && <span className="avatar more">+{others.length - 4}</span>}
      </span>
      {status !== 'online' && <span className="collab-status-text">{t(`collab.status.${status}`)}</span>}
    </button>
  );
}

/** Go to where someone is (their scene, or the story graph). */
export function follow(session: ProjectSession, m: Member): void {
  const id = m.presence?.nodeId;
  if (id && session.project.nodes[id]) session.openNode(id);
  else session.setUI({ active: 0 });
}

/* ------------------------------------------------------------------ notices */

/** Toasts for status changes and edits that collide (call once per session). */
export function useCollabNotices(session: ProjectSession | null): void {
  const t = useT();
  useEffect(() => {
    const c = session?.collab;
    if (!c) return;
    c.onConflict = (who, label) => store.toast(t('collab.conflict', { name: who.name, label: label || t('collab.aChange') }), 'info');
    c.onStatus = (s) => {
      if (s === 'reconnecting') store.toast(t('collab.status.reconnecting'), 'info');
      else if (s === 'online') store.toast(t('collab.reconnected'), 'success');
      else if (s === 'closed') store.toast(t(c.role === 'host' ? 'collab.stopped' : 'collab.roomClosed'), c.role === 'host' ? 'info' : 'error');
      else if (s === 'removed') store.toast(t('collab.removed'), 'error');
    };
    if (session!.history instanceof SyncedHistory) session!.history.onSkipped = (n: number) => store.toast(t('collab.undoSkipped', { n }), 'info');
    // Roles and assignments (1.4): a refused change, and access requests and their answers.
    let lastDenied = 0;
    c.onDenied = (d) => {
      if (Date.now() - lastDenied < 1500) return;
      lastDenied = Date.now();
      store.toast(denialMessage(session!, d), 'error', d?.reason === 'assigned' && d.nodeId ? { label: t('team.requestAccess'), run: () => requestAccess(session!, 'node', d.nodeId!) } : undefined);
    };
    c.onRequest = (r, isNew) => {
      if (isNew) store.toast(t('team.newRequest', { name: r.name, what: requestText(session!, r) }), 'info', { label: t('team.review'), run: () => store.open({ kind: 'team', tab: 'people' }) });
      else if (r.member === c.me.id) store.toast(t(r.status === 'approved' ? 'team.requestApproved' : 'team.requestDenied', { what: requestSubject(session!, r) }), r.status === 'approved' ? 'success' : 'info');
    };
  }, [session, session?.collab]);
}

/* ------------------------------------------------------------------ share (host) */

export function ShareDialog({ session, onClose }: { session: ProjectSession; onClose: () => void }) {
  useSession(session);
  const t = useT();
  const c = session.collab;
  const [status, setStatus] = useState<any>(null);
  const saved = (() => { try { return JSON.parse(load(SHARE_KEY, '{}')); } catch { return {}; } })();
  const [name, setName] = useState(load(NAME_KEY));
  const [port, setPort] = useState<string>(String(saved.port || ''));
  const [bind, setBind] = useState<string>(saved.bind || '');
  const [publicUrl, setPublicUrl] = useState<string>(saved.publicUrl || '');
  const [advanced, setAdvanced] = useState(!!(saved.port || saved.bind || saved.publicUrl));
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!name) defaultName().then((n) => setName((x) => x || n)); }, []);
  const refresh = async () => { try { setStatus(await import('../host').then((h) => h.call('collab.status'))); } catch { setStatus(null); } };
  useEffect(() => { if (!c) return; refresh(); const id = setInterval(refresh, 3000); return () => clearInterval(id); }, [c]);

  const start = async () => {
    setBusy(true);
    try {
      keep(NAME_KEY, name.trim());
      const opts = { port: Number(port) || undefined, bind: bind.trim() || undefined, publicUrl: publicUrl.trim() || null };
      keep(SHARE_KEY, JSON.stringify({ port: opts.port, bind: opts.bind, publicUrl: opts.publicUrl }));
      await session.startSharing({ hostName: name.trim() || t('collab.host'), ...opts });
      await refresh();
    } catch (err: any) {
      store.toast(t('collab.startFailed', { error: err?.message || String(err) }), 'error');
    } finally { setBusy(false); }
  };
  const stop = async () => {
    if (!(await store.confirm(t('collab.stopTitle'), t('collab.stopText'), t('collab.stop'), true))) return;
    await session.stopSharing();
    store.toast(t('collab.stopped'), 'info');
  };
  const set = async (patch: Record<string, unknown>) => { const { call } = await import('../host'); setStatus(await call('collab.settings', patch)); };

  if (!c) {
    return (
      <Modal title={t('collab.shareTitle')} icon={<Icon name="users" size={16} />} onClose={onClose} width={520}
        footer={<><Button kind="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button kind="primary" icon="users" disabled={busy || !name.trim()} onClick={start}>{t('collab.start')}</Button></>}>
        <p className="muted">{t('collab.shareIntro')}</p>
        <Field label={t('collab.yourName')}><TextInput live value={name} onChange={setName} placeholder={t('collab.namePlaceholder')} /></Field>
        <ul className="collab-points small muted">
          <li>{t('collab.point.save')}</li>
          <li>{t('collab.point.undo')}</li>
          <li>{t('collab.point.network')}</li>
        </ul>
        <button type="button" className="link small" onClick={() => setAdvanced(!advanced)}><Icon name={advanced ? 'chevronDown' : 'chevronRight'} size={12} /> {t('collab.advanced')}</button>
        {advanced && (
          <div className="collab-advanced">
            <div className="row-inline">
              <Field label={t('collab.port')} hint={t('collab.portHint')}><TextInput live value={port} onChange={setPort} placeholder="5280" /></Field>
              <Field label={t('collab.bind')} hint={t('collab.bindHint')}><TextInput live value={bind} onChange={setBind} placeholder="0.0.0.0" /></Field>
            </div>
            <Field label={t('collab.publicUrl')} hint={t('collab.publicUrlHint')}><TextInput live value={publicUrl} onChange={setPublicUrl} placeholder="https://…" /></Field>
          </div>
        )}
      </Modal>
    );
  }

  const addresses: { label: string; url: string; kind: string }[] = status?.addresses || [];
  const best = addresses.find((a) => a.kind === 'public') || addresses.find((a) => a.kind === 'lan') || addresses[0];
  const code = status?.code || '';
  const invite = best ? t('collab.inviteText', { project: session.project.name, url: best.url, code, link: `${best.url}#code=${code}` }) : '';
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); store.toast(t('collab.copied'), 'success'); } catch { store.toast(text); } };
  return (
    <Modal title={t('collab.sharingTitle')} icon={<Icon name="users" size={16} />} onClose={onClose} width={560}
      footer={<><Button kind="danger" icon="stop" onClick={stop}>{t('collab.stop')}</Button><span className="grow" /><Button kind="primary" onClick={onClose}>{t('common.done')}</Button></>}>
      <div className="collab-code">
        <div>
          <div className="row-label">{t('collab.codeEditor')}</div>
          <div className="code-big mono">{code || '…'}</div>
        </div>
        <div className="grow" />
        <Button small icon="copy" onClick={() => copy(invite)} disabled={!invite}>{t('collab.copyInvite')}</Button>
      </div>
      <div className="collab-roles-note">
        <Icon name="userCog" size={14} />
        <span className="grow small">{t('collab.rolesNote')}</span>
        <Button small icon="users" onClick={() => store.open({ kind: 'team', tab: 'people' })}>{t('collab.rolesButton')}</Button>
      </div>
      <div className="row-label">{t('collab.addresses')}</div>
      <p className="muted small">{t('collab.addressesHint')}</p>
      <div className="collab-addresses">
        {addresses.map((a) => (
          <div key={a.url} className={cx('collab-addr', a.kind)}>
            <span className="mono">{a.url}</span>
            <span className="muted small">{a.kind === 'public' ? t('collab.addr.public') : a.kind === 'local' ? t('collab.addr.local') : a.label}</span>
            <IconButton icon="copy" size={13} title={t('collab.copyLink')} onClick={() => copy(`${a.url}#code=${code}`)} />
          </div>
        ))}
      </div>
      <p className="muted small">{t('collab.browserHint')}</p>
      <div className="row-label">{t('collab.members', { n: status?.members?.filter((m: Member) => m.online).length || 1 })}</div>
      <div className="collab-members">
        {(status?.members || c.members).map((m: Member) => (
          <div key={m.id} className={cx('collab-member', !m.online && 'offline')}>
            <Avatar m={m} />
            <span className="grow">{m.name}{m.id === c.me.id ? ` (${t('collab.you')})` : ''}</span>
            <span className="muted small">{m.kind === 'host' ? t('collab.kind.host') : `${t(`role.${m.role === 'host' ? 'editor' : m.role || 'editor'}`)} · ${m.kind === 'browser' ? t('collab.kind.browser') : t('collab.kind.desktop')}`}{m.online ? '' : ` · ${t('collab.offline')}`}</span>
            {m.kind !== 'host' && <IconButton icon="close" size={13} title={t('collab.removeMember')} onClick={async () => {
              if (!(await store.confirm(t('collab.removeTitle'), t('collab.removeText', { name: m.name }), t('collab.removeMember'), true))) return;
              const { call } = await import('../host'); await call('collab.remove', { memberId: m.id }); refresh();
            }} />}
          </div>
        ))}
      </div>
      <div className="collab-settings">
        <Toggle value={status?.allowJoin !== false} onChange={(v) => set({ allowJoin: v })} label={t('collab.allowJoin')} />
        <Button small kind="ghost" icon="refresh" onClick={() => set({ newCode: true })}>{t('collab.newCode')}</Button>
      </div>
      <PublicUrlField value={status?.publicUrl || ''} onCommit={(v) => set({ publicUrl: v || null })} />
    </Modal>
  );
}

function PublicUrlField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(value); }, [value, focused]);
  return (
    <Field label={t('collab.publicUrl')} hint={t('collab.publicUrlHint')}>
      <input className="input" value={draft} placeholder="https://…" onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { setFocused(false); if (draft.trim() !== value.replace(/\/$/, '') && draft.trim() !== value) onCommit(draft.trim()); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
    </Field>
  );
}

/* ------------------------------------------------------------------ join */

export function JoinDialog({ onClose, initial }: { onClose: () => void; initial?: { address?: string; code?: string } }) {
  const t = useT();
  const [address, setAddress] = useState(initial?.address || load(ADDR_KEY));
  const [code, setCode] = useState(initial?.code || '');
  const [name, setName] = useState(load(NAME_KEY));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!name) defaultName().then((n) => setName((x) => x || n)); }, []);
  const go = async () => {
    setBusy(true); setError('');
    try {
      const { transport, code: fromLink } = transportFor(address);
      keep(ADDR_KEY, address.trim()); keep(NAME_KEY, name.trim());
      const ok = await store.joinRoom(transport, (code || fromLink || '').trim().toUpperCase(), name.trim());
      if (ok) onClose();
    } catch (err: any) {
      setError(joinError(err, t));
    } finally { setBusy(false); }
  };
  return (
    <Modal title={t('collab.joinTitle')} icon={<Icon name="users" size={16} />} onClose={onClose} width={460}
      footer={<><Button kind="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button kind="primary" icon="login" disabled={busy || !address.trim() || !name.trim()} onClick={go}>{busy ? t('collab.joining') : t('collab.join')}</Button></>}>
      <p className="muted">{t('collab.joinIntro')}</p>
      <Field label={t('collab.address')} hint={t('collab.addressHint')}><TextInput live value={address} onChange={(v) => { setAddress(v); const m = /code=([A-Za-z0-9]+)/.exec(v); if (m) setCode(m[1].toUpperCase()); }} placeholder="192.168.1.20:5280" /></Field>
      <Field label={t('collab.code')}><TextInput live value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="ABC123" /></Field>
      <Field label={t('collab.yourName')}><TextInput live value={name} onChange={setName} placeholder={t('collab.namePlaceholder')} /></Field>
      {error && <p className="error-text">{error}</p>}
    </Modal>
  );
}

function joinError(err: any, t: (k: string, p?: any) => string): string {
  if (err instanceof CollabError) {
    if (err.code === 'code') return t('collab.err.code');
    if (err.code === 'rate') return t('collab.err.rate');
    if (err.code === 'locked') return t('collab.err.locked');
    if (err.code === 'closed') return t('collab.roomClosed');
    if (err.code === 'network') return t('collab.err.network');
    if (err.code === 'name') return t('collab.err.name');
    if (err.code === 'update') return t('collab.err.update');
  }
  return t('collab.err.other', { error: err?.message || String(err) });
}

/* ------------------------------------------------------------------ browser guests */

/** The start page of a browser that opened a room's address. */
export function GuestStart() {
  const st = useStore();
  const t = useT();
  const fromHash = /code=([A-Za-z0-9]+)/.exec(location.hash)?.[1]?.toUpperCase() || '';
  const [code, setCode] = useState(fromHash);
  useEffect(() => {
    const on = () => { const c = /code=([A-Za-z0-9]+)/.exec(location.hash)?.[1]; if (c) setCode(c.toUpperCase()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [name, setName] = useState(load(NAME_KEY));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(false);
  const room = guestPage?.room || '';
  useEffect(() => { const s = st.session; if (s?.collab && (s.collab.status === 'closed' || s.collab.status === 'removed')) setLeft(true); });
  const go = async () => {
    setBusy(true); setError('');
    try {
      keep(NAME_KEY, name.trim());
      const transport = new HttpTransport(new URL('./', location.href).href);
      const ok = await store.joinRoom(transport, code.trim().toUpperCase(), name.trim(), 'browser');
      if (!ok) setError(t('collab.err.other', { error: '' }));
    } catch (err: any) { setError(joinError(err, t)); } finally { setBusy(false); }
  };
  if (st.session && !left) return null;
  return (
    <div className="guest-start">
      <div className="guest-card">
        <img src="./icon.png" alt="" className="guest-icon" />
        <h1>{left ? t('collab.roomClosed') : t('collab.guestTitle', { room })}</h1>
        {left ? <p className="muted">{t('collab.guestClosedText')}</p> : (
          <>
            <p className="muted">{t('collab.guestIntro')}</p>
            <Field label={t('collab.yourName')}><TextInput live value={name} onChange={setName} placeholder={t('collab.namePlaceholder')} /></Field>
            <Field label={t('collab.code')}><TextInput live value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="ABC123" onEnter={() => { if (name.trim() && code.trim()) go(); }} /></Field>
            {error && <p className="error-text">{error}</p>}
            <Button kind="primary" icon="login" disabled={busy || !name.trim() || !code.trim()} onClick={go}>{busy ? t('collab.joining') : t('collab.join')}</Button>
            <p className="muted small">{t('collab.guestLimits')}</p>
          </>
        )}
        {left && <Button onClick={() => location.reload()}>{t('collab.rejoin')}</Button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ presence */

/** Avatars of the people who have this story node open (story graph). */
export function NodePresence({ session, nodeId }: { session: ProjectSession; nodeId: string }) {
  const c = session.collab;
  if (!c) return null;
  const here = c.others().filter((m) => m.presence?.nodeId === nodeId);
  if (!here.length) return null;
  return (
    <span className="gnode-presence" title={here.map((m) => m.name).join(', ')}>
      {here.slice(0, 3).map((m) => <Avatar key={m.id} m={m} size={16} />)}
    </span>
  );
}

/** Others' selections and pointers on the scene canvas (screen-space SVG). */
export function RemotePresence({ session, nodeId, corners, toScreen }: {
  session: ProjectSession; nodeId: string;
  corners: (layerId: string) => { x: number; y: number }[] | null;
  toScreen: (p: { x: number; y: number }) => { x: number; y: number };
}) {
  const c = session.collab;
  if (!c) return null;
  const here = c.others().filter((m) => m.presence?.nodeId === nodeId);
  return (
    <g className="remote-presence">
      {here.map((m) => (
        <g key={m.id} style={{ ['--who' as any]: m.color }}>
          {(m.presence?.selection || []).map((id) => {
            const cs = corners(id);
            if (!cs) return null;
            const editing = m.presence?.editing?.kind === 'layer' && m.presence.editing.id === id;
            return (
              <g key={id}>
                <polygon points={cs.map((p) => `${p.x},${p.y}`).join(' ')} className={cx('remote-box', editing && 'editing')} />
                <text x={cs[0].x + 2} y={cs[0].y - 5} className="remote-label">{m.name}</text>
              </g>
            );
          })}
          {m.presence?.cursor && (() => {
            const p = toScreen(m.presence.cursor);
            return (
              <g className="remote-cursor" transform={`translate(${p.x} ${p.y})`}>
                <path d="M0 0 L0 15 L4 11 L7 18 L10 17 L7 10 L12 10 Z" />
                <text x={14} y={22}>{m.name}</text>
              </g>
            );
          })()}
        </g>
      ))}
    </g>
  );
}
