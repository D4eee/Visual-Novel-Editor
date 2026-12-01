/**
 * Route tester (1.5): plays every branch of the story and lists what it found — scenes no route
 * reaches, choices never offered, branches never taken, stops without an ending, endless loops —
 * and the shortest route to each ending.
 */
import { useEffect, useState } from 'react';
import type { RouteFinding, RouteReport, RouteStep, SceneData } from '@vne/core';
import { exploreRoutes, choiceLayers } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store, useT } from '../state/store';
import { Modal } from '../ui/Modal';
import { Button, cx } from '../ui/controls';
import { Icon } from '../ui/Icon';

const READ_CPM = 400; // characters (or about 230 words) a minute

export function RouteTester({ session, onClose }: { session: ProjectSession; onClose: () => void }) {
  const t = useT();
  const p = session.project;
  const [report, setReport] = useState<RouteReport | null>(null);
  const [run, setRun] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    setReport(null);
    const id = setTimeout(() => {
      try { setReport(exploreRoutes(session.engine, session.project)); }
      catch (err: any) { store.toast(err?.message || String(err), 'error'); }
    }, 30);
    return () => clearTimeout(id);
  }, [run]);

  const nodeName = (id?: string) => (id && p.nodes[id] ? p.nodes[id].name : '?');
  const choiceText = (nodeId: string, id?: string) => {
    const n = p.nodes[nodeId];
    const c = id && n?.type === 'core.scene' ? choiceLayers(n.data as SceneData).find((l) => l.id === id) : null;
    return c ? String(c.props.text ?? '') : '';
  };
  const go = (nodeId?: string) => { if (!nodeId) return; onClose(); session.focusNode(nodeId); };

  const Route = ({ steps }: { steps: RouteStep[] }) => (
    <ol className="rt-route">
      {steps.filter((s) => p.nodes[s.nodeId] && (p.nodes[s.nodeId].type === 'core.scene' || p.nodes[s.nodeId].type === 'core.ending' || s.port)).map((s, i) => {
        const n = p.nodes[s.nodeId];
        const label = n.type === 'core.condition' && s.port ? `${n.name} → ${t(s.port === 'true' ? 'port.true' : 'port.false')}` : n.name;
        return (
          <li key={i}>
            <button type="button" className="link" onClick={() => go(s.nodeId)}>{label}</button>
            {s.choiceId && <span className="rt-choice">▸ {choiceText(s.nodeId, s.choiceId)}</span>}
          </li>
        );
      })}
    </ol>
  );

  const findingText = (f: RouteFinding) => {
    const node = nodeName(f.nodeId);
    switch (f.code) {
      case 'neverReached': return t('routes.f.neverReached', { node });
      case 'blocked': return t('routes.f.blocked', { node });
      case 'choiceNever': return t('routes.f.choiceNever', { node, choice: choiceText(f.nodeId!, f.choiceId) });
      case 'branchNever': return t('routes.f.branchNever', { node, port: t(f.port === 'true' ? 'port.true' : 'port.false') });
      case 'deadEnd': return f.choiceId ? t('routes.f.deadEndChoice', { node, choice: choiceText(f.nodeId!, f.choiceId) }) : f.port === 'noChoice' ? t('routes.f.noChoice', { node }) : t('routes.f.deadEnd', { node });
      case 'loop': return t('routes.f.loop', { node });
      case 'noEnding': return t('routes.f.noEnding');
      case 'capped': return t('routes.f.capped', { n: report?.states ?? 0 });
    }
  };
  const minutes = (words?: number) => Math.max(1, Math.round((words || 0) / READ_CPM * 1.0));
  const order: Record<string, number> = { error: 0, warning: 1, info: 2 };
  const findings = (report?.findings || []).slice().sort((a, b) => order[a.severity] - order[b.severity]);
  const reachedEndings = report?.endings.filter((e) => e.reached).length || 0;

  return (
    <Modal title={t('routes.title')} icon={<Icon name="routes" size={16} />} width={760} onClose={onClose} className="routes-dialog"
      footer={<><span className="muted small grow">{t('routes.footer')}</span><Button icon="refresh" onClick={() => setRun((x) => x + 1)}>{t('routes.again')}</Button><Button kind="primary" onClick={onClose}>{t('common.close')}</Button></>}>
      {!report ? <div className="rt-wait"><Icon name="refresh" size={16} className="spin" /> {t('routes.running')}</div> : (
        <div className="rt">
          <div className="rt-cards">
            <div className="rt-card"><span>{t('routes.scenes')}</span><b>{report.scenes.reached}/{report.scenes.total}</b></div>
            <div className="rt-card"><span>{t('routes.choices')}</span><b>{report.choices.offered}/{report.choices.total}</b></div>
            <div className="rt-card"><span>{t('routes.endings')}</span><b className={cx(report.endings.length > 0 && reachedEndings < report.endings.length && 'warn')}>{reachedEndings}/{report.endings.length}</b></div>
            <div className="rt-card"><span>{t('routes.problems')}</span><b className={cx(findings.some((f) => f.severity === 'error') ? 'err' : findings.some((f) => f.severity === 'warning') ? 'warn' : 'ok')}>{findings.filter((f) => f.severity !== 'info').length}</b></div>
          </div>

          <h4>{t('routes.findings')}</h4>
          {findings.length === 0 ? <div className="rt-ok"><Icon name="circleCheck" size={16} /> {t('routes.allGood')}</div> : (
            <ul className="rt-list">
              {findings.map((f, i) => {
                const key = `f${i}`;
                return (
                  <li key={key} className={cx('rt-item', f.severity)}>
                    <Icon name={f.severity === 'error' ? 'error' : f.severity === 'warning' ? 'warning' : 'info'} size={14} />
                    <div className="rt-item-body">
                      <div>{findingText(f)}</div>
                      <div className="rt-item-actions">
                        {f.nodeId && <button type="button" className="link" onClick={() => go(f.nodeId)}>{t('routes.show')}</button>}
                        {f.example && f.example.length > 1 && <button type="button" className="link" onClick={() => setOpen(open === key ? null : key)}>{t(open === key ? 'routes.hideRoute' : 'routes.howToGetThere')}</button>}
                      </div>
                      {open === key && f.example && <Route steps={f.example} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {report.endings.length > 0 && <>
            <h4>{t('routes.endingRoutes')}</h4>
            <ul className="rt-list">
              {report.endings.map((e) => {
                const key = `e${e.nodeId}`;
                return (
                  <li key={key} className={cx('rt-item', e.reached ? 'ok' : 'warning')}>
                    <Icon name={e.reached ? 'flag' : 'warning'} size={14} />
                    <div className="rt-item-body">
                      <div><b>{e.label}</b>{e.label !== e.name && <span className="muted"> · {e.name}</span>}</div>
                      {e.reached ? <div className="muted small">{t('routes.shortest', { scenes: e.scenes ?? 0, lines: e.lines ?? 0, minutes: minutes(e.words) })}</div> : <div className="muted small">{t('routes.unreachableEnding')}</div>}
                      <div className="rt-item-actions">
                        <button type="button" className="link" onClick={() => go(e.nodeId)}>{t('routes.show')}</button>
                        {e.route && <button type="button" className="link" onClick={() => setOpen(open === key ? null : key)}>{t(open === key ? 'routes.hideRoute' : 'routes.showRoute')}</button>}
                      </div>
                      {open === key && e.route && <Route steps={e.route} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>}
          {report.longest && <div className="muted small rt-longest">{t('routes.longest', { scenes: report.longest.scenes, lines: report.longest.lines })} <button type="button" className="link" onClick={() => setOpen(open === 'long' ? null : 'long')}>{t(open === 'long' ? 'routes.hideRoute' : 'routes.showRoute')}</button>{open === 'long' && <Route steps={report.longest.route} />}</div>}
          {report.unknownVars.length > 0 && <div className="muted small rt-note"><Icon name="info" size={12} /> {t('routes.unknownVars', { names: report.unknownVars.map((id) => p.variables.find((v) => v.id === id)?.name || id).join(', ') })}</div>}
        </div>
      )}
    </Modal>
  );
}
