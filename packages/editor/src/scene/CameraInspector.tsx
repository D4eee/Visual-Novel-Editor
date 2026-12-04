/**
 * Inspector parts for cameras and 3D layers (2.2).
 */
import type { Layer, SceneData } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { useT } from '../state/store';
import { Icon } from '../ui/Icon';
import { Button, Field, Select, Toggle } from '../ui/controls';
import { openMenu } from '../ui/Menu';
import { updateScene, setLayerProps } from './sceneOps';
import { pageHasCamera } from './CameraOverlay';

const CAMERA = 'core.camera';

/** The camera a page uses when nothing switched cameras: the topmost visible one. */
export function activeCameraId(scene: SceneData): string | null {
  for (let i = scene.layers.length - 1; i >= 0; i--) if (scene.layers[i].type === CAMERA && scene.layers[i].visible !== false) return scene.layers[i].id;
  return null;
}

/** World depth (z) of an element's plane: its own z on a 3D layer, else the page (0). */
export function layerDepth(scene: SceneData, layer: Layer): number {
  let top = layer;
  const guard = new Set<string>();
  while (top.parentId && !guard.has(top.id)) { guard.add(top.id); const p = scene.layers.find((l) => l.id === top.parentId); if (!p) break; top = p; }
  return top.threeD ? Number(top.props.z) || 0 : 0;
}

export function CameraTools({ session, nodeId, scene, layer }: { session: ProjectSession; nodeId: string; scene: SceneData; layer: Layer }) {
  const t = useT();
  const ui = session.sceneUI(nodeId);
  const active = activeCameraId(scene) === layer.id;
  const makeActive = () => updateScene(session, nodeId, t('cam.makeActive'), (s) => {
    const i = s.layers.findIndex((l) => l.id === layer.id);
    if (i < 0) return;
    const [l] = s.layers.splice(i, 1);
    l.visible = true;
    s.layers.push(l); // the topmost camera is used
  });
  const focusMenu = (e: React.MouseEvent) => openMenu(e, scene.layers
    .filter((l) => l.type !== CAMERA && session.engine.layerTypes.get(l.type)?.visual !== false)
    .map((l) => ({ label: l.name, icon: session.engine.layerTypes.get(l.type)?.icon || 'layers', hint: `z ${layerDepth(scene, l)}`,
      onClick: () => setLayerProps(session, nodeId, layer.id, { focusZ: layerDepth(scene, l) }, { label: t('cam.focusOn', { name: l.name }) }) })), { search: true, title: t('cam.focusOnTitle') });
  return (
    <div className="camera-tools">
      <div className={active ? 'camera-status on' : 'camera-status'}>
        <Icon name={active ? 'camera' : 'eyeOff'} size={13} />
        <span className="grow">{active ? t('cam.isActive') : t('cam.notActive')}</span>
        {!active && <Button small onClick={makeActive}>{t('cam.makeActive')}</Button>}
      </div>
      <div className="row-inline camera-buttons">
        <Button small icon="camera" kind={ui.cameraView ? 'primary' : undefined} onClick={() => session.setSceneUI(nodeId, { cameraView: !ui.cameraView })}>{ui.cameraView ? t('cam.pageView') : t('cam.cameraView')}</Button>
        <Button small icon="focus" onClick={focusMenu}>{t('cam.focusOnButton')}</Button>
      </div>
      <p className="muted small">{t('cam.help')}</p>
    </div>
  );
}

/** 3D layer switch, and whether the element is filmed by the camera or stays on the screen. */
export function SpaceFields({ session, nodeId, scene, layer }: { session: ProjectSession; nodeId: string; scene: SceneData; layer: Layer }) {
  const t = useT();
  if (layer.type === CAMERA || layer.parentId) return null; // 3D placement belongs to top-level elements
  const def = session.engine.layerTypes.get(layer.type) as any;
  const cam = pageHasCamera(session, scene.layers);
  const set = (label: string, fn: (l: Layer) => void) => updateScene(session, nodeId, label, (s) => { const l = s.layers.find((x) => x.id === layer.id); if (l) fn(l); });
  return (
    <div className="space-fields">
      <Toggle value={!!layer.threeD} label={<><Icon name="cube" size={13} /> {t('layer.threeD')}</>} onChange={(v) => set(t('layer.threeD'), (l) => { if (v) l.threeD = true; else delete l.threeD; })} />
      {cam && (
        <Field label={t('layer.space')}>
          <Select value={layer.space || ''} options={[
            { value: '', label: t(def?.screenFixed ? 'layer.space.defaultScreen' : 'layer.space.defaultWorld') },
            { value: 'world', label: t('layer.space.world') },
            { value: 'screen', label: t('layer.space.screen') },
          ]} onChange={(v) => set(t('layer.space'), (l) => { if (v) l.space = v as any; else delete l.space; })} />
        </Field>
      )}
    </div>
  );
}
