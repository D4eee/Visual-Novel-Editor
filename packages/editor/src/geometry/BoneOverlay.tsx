/**
 * Bones on the canvas: shown while an element with bones (or one of its bones) is selected.
 * Drag a joint to move a bone, drag its tip to turn it (Alt: also change its length).
 * With the timeline's record mode or an animated property, the change becomes a keyframe.
 */
import type { Layer, SceneData } from '@vne/core';
import { worldMatrix, parentSpace, apply, invert, bonesOf, type SceneView } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { setLayerProps } from '../scene/sceneOps';
import { isBone, boneOwner } from './geoOps';

type P = { x: number; y: number };

export function BoneOverlay({ session, nodeId, scene, view, selected, toScreen, toStage }: {
  session: ProjectSession; nodeId: string; scene: SceneData; view: SceneView; selected: string[];
  toScreen: (p: P) => P; toStage: (clientX: number, clientY: number) => P | null;
}) {
  const t = session.i18n.t;
  const first = scene.layers.find((l) => l.id === selected[0]);
  if (!first || selected.length !== 1) return null;
  const owner = isBone(first) ? boneOwner(scene, first) : first;
  if (!owner) return null;
  const bones = bonesOf(scene.layers, owner.id);
  if (!bones.length) return null;
  const bound = !!owner.deform?.bind;

  const local = (bone: Layer, e: { clientX: number; clientY: number }) => {
    const q = toStage(e.clientX, e.clientY);
    const inv = invert(parentSpace(view, bone));
    return q && inv ? apply(inv, q.x, q.y) : null;
  };

  const drag = (e: React.PointerEvent, bone: Layer, part: 'joint' | 'tip') => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    session.setSceneUI(nodeId, { selectedLayers: [bone.id] });
    if (bone.locked) return;
    const mergeKey = `bone-${part}-${Date.now()}`;
    const p0 = view.props(bone);
    const move = (ev: PointerEvent) => {
      const lp = local(bone, ev);
      if (!lp) return;
      if (part === 'joint') {
        setLayerProps(session, nodeId, bone.id, { x: Math.round(lp.x * 10) / 10, y: Math.round(lp.y * 10) / 10 }, { mergeKey, label: t('bones.move') });
        return;
      }
      const jx = Number(p0.x) || 0, jy = Number(p0.y) || 0;
      const ang = (Math.atan2(lp.y - jy, lp.x - jx) * 180) / Math.PI;
      const cur = Number(p0.rotation) || 0;
      // Keep turning from the current angle (no 360° jumps in keyframes).
      const r = cur + ((((ang - cur) % 360) + 540) % 360) - 180;
      const patch: Record<string, any> = { rotation: Math.round(r * 10) / 10 };
      if (ev.altKey) {
        const sx = Number(p0.scaleX ?? 1) || 1;
        patch.length = Math.max(4, Math.round(Math.hypot(lp.x - jx, lp.y - jy) / sx));
      }
      setLayerProps(session, nodeId, bone.id, patch, { mergeKey, label: t('bones.rotate') });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <g className={`bone-overlay${bound ? ' bound' : ''}`}>
      {bones.map((b) => {
        const p = view.props(b);
        const m = worldMatrix(view, b.id);
        const len = Number(p.length) || 120;
        const a = toScreen(apply(m, 0, 0)), z = toScreen(apply(m, len, 0));
        const dx = z.x - a.x, dy = z.y - a.y, L = Math.hypot(dx, dy) || 1;
        const w = Math.min(10, Math.max(4, L * 0.12));
        const nx = (-dy / L) * w, ny = (dx / L) * w;
        const k = { x: a.x + dx * 0.18, y: a.y + dy * 0.18 };
        const active = selected.includes(b.id);
        const color = String(p.boneColor || '#5ad1ff');
        return (
          <g key={b.id} className={`bone${active ? ' active' : ''}${b.locked ? ' locked' : ''}`} style={{ ['--bone' as any]: color }}>
            <polygon points={`${a.x},${a.y} ${k.x + nx},${k.y + ny} ${z.x},${z.y} ${k.x - nx},${k.y - ny}`} className="bone-body" onPointerDown={(e) => drag(e, b, 'tip')}>
              <title>{`${b.name} — ${t('bones.dragHint')}`}</title>
            </polygon>
            <circle cx={a.x} cy={a.y} r={5.5} className="bone-joint" onPointerDown={(e) => drag(e, b, 'joint')}><title>{t('bones.jointHint')}</title></circle>
            <circle cx={z.x} cy={z.y} r={4} className="bone-tip" onPointerDown={(e) => drag(e, b, 'tip')}><title>{t('bones.tipHint')}</title></circle>
          </g>
        );
      })}
      {!bound && (() => {
        const c = toScreen(apply(worldMatrix(view, bones[0].id), 0, 0));
        return <text x={c.x + 10} y={c.y + 18} className="bone-note">{t('bones.notBound')}</text>;
      })()}
    </g>
  );
}
