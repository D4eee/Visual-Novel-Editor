/**
 * Camera helpers on the scene canvas (2.2): the camera's frame on the page, framing guides
 * (thirds, safe areas, center) and the toolbar switch that turns all guides off in one click.
 */
import type { ProjectSession } from '../state/session';
import { usePrefs, setPrefs } from '../state/prefs';
import { useT } from '../state/store';
import { Icon } from '../ui/Icon';
import { IconButton, cx } from '../ui/controls';
import { openMenu } from '../ui/Menu';

type P = { x: number; y: number };

/** A point inside a quadrilateral (top-left, top-right, bottom-right, bottom-left) at (u, v) in 0..1. */
export function quadPoint(q: P[], u: number, v: number): P {
  const top = { x: q[0].x + (q[1].x - q[0].x) * u, y: q[0].y + (q[1].y - q[0].y) * u };
  const bot = { x: q[3].x + (q[2].x - q[3].x) * u, y: q[3].y + (q[2].y - q[3].y) * u };
  return { x: top.x + (bot.x - top.x) * v, y: top.y + (bot.y - top.y) * v };
}

const line = (q: P[], a: [number, number], b: [number, number], cls: string, key: string) => {
  const p = quadPoint(q, a[0], a[1]), r = quadPoint(q, b[0], b[1]);
  return <line key={key} x1={p.x} y1={p.y} x2={r.x} y2={r.y} className={cls} />;
};
const rect = (q: P[], m: number, cls: string, key: string) => {
  const pts = [quadPoint(q, m, m), quadPoint(q, 1 - m, m), quadPoint(q, 1 - m, 1 - m), quadPoint(q, m, 1 - m)];
  return <polygon key={key} points={pts.map((p) => `${p.x},${p.y}`).join(' ')} className={cls} />;
};

/**
 * SVG for the canvas overlay. `frame` is the picture's outline on screen (the camera's frame on the
 * page, or the page itself); `cameraLabel` names the camera when its frame is drawn.
 */
export function FramingGuides({ frame, cameraLabel, showFrame }: { frame: P[]; cameraLabel?: string | null; showFrame: boolean }) {
  const g = usePrefs().guides;
  if (!g?.on) return null;
  return (
    <g className="framing-guides">
      {showFrame && g.frame && <polygon points={frame.map((p) => `${p.x},${p.y}`).join(' ')} className="camera-frame" />}
      {showFrame && g.frame && cameraLabel && <text x={frame[0].x + 6} y={frame[0].y - 6} className="camera-frame-label">{cameraLabel}</text>}
      {g.thirds && <>{line(frame, [1 / 3, 0], [1 / 3, 1], 'guide-thirds', 't1')}{line(frame, [2 / 3, 0], [2 / 3, 1], 'guide-thirds', 't2')}
        {line(frame, [0, 1 / 3], [1, 1 / 3], 'guide-thirds', 't3')}{line(frame, [0, 2 / 3], [1, 2 / 3], 'guide-thirds', 't4')}</>}
      {g.safe && <>{rect(frame, 0.05, 'guide-safe action', 's1')}{rect(frame, 0.1, 'guide-safe title', 's2')}</>}
      {g.center && <>{line(frame, [0.47, 0.5], [0.53, 0.5], 'guide-center', 'c1')}{line(frame, [0.5, 0.47], [0.5, 0.53], 'guide-center', 'c2')}</>}
    </g>
  );
}

/** Toolbar: one click shows or hides every guide; the arrow picks which guides. */
export function GuidesButton({ hasCamera }: { hasCamera: boolean }) {
  const t = useT();
  const prefs = usePrefs();
  const g = prefs.guides || { on: true, frame: true, thirds: true, safe: false, center: false, monitor: true };
  const set = (patch: Partial<typeof g>) => setPrefs({ guides: { ...g, ...patch } });
  const item = (k: keyof typeof g, label: string) => ({ label: t(label), checked: !!g[k], onClick: () => set({ [k]: !g[k], on: true } as any) });
  return (
    <span className={cx('guides-btn', g.on && 'on')}>
      <IconButton icon="guides" size={15} title={g.on ? t('guides.hide') : t('guides.show')} active={g.on} onClick={() => set({ on: !g.on })} />
      <button type="button" className="guides-more" aria-label={t('guides.choose')} title={t('guides.choose')} onClick={(e) => openMenu(e, [
        item('frame', 'guides.frame'), item('thirds', 'guides.thirds'), item('safe', 'guides.safe'), item('center', 'guides.center'),
        ...(hasCamera ? [{ separator: true }, item('monitor', 'guides.monitor')] : []),
      ])}><Icon name="chevronDown" size={11} /></button>
    </span>
  );
}

/** Is the page filmed by a camera (has a camera element)? */
export function pageHasCamera(session: ProjectSession, layers: { type: string }[]): boolean {
  return layers.some((l) => l.type === 'core.camera') && !!session.engine.layerTypes.get('core.camera');
}
