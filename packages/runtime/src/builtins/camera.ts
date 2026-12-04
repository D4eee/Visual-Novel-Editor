/**
 * Cameras (2.2): a camera element films the page in 3D. Several cameras can sit on a page; the
 * topmost visible one is used (switch them on the timeline, or with blocks). Its properties
 * follow a real camera: lens, focus and depth of field, exposure (aperture, shutter, ISO), color.
 */
import type { Engine, PropDef } from '@vne/core';
import type { ScriptContext } from '../script';
import { resolveCamera, elementZ, placement, topLevelOf } from '../camera';

export const CAMERA_TYPE = 'core.camera';

/** Distance from a 50 mm camera to the page that frames it exactly (pixels): width × 50 / 36. */
export const defaultCameraDistance = (width: number, focal = 50) => (width * focal) / 36;

const N = (key: string, def: number, group: string, o: Partial<PropDef> = {}): PropDef => ({ key, type: 'number', label: `cam.${key}`, default: def, animatable: true, group, ...o });
const B = (key: string, def: boolean, group: string): PropDef => ({ key, type: 'boolean', label: `cam.${key}`, default: def, group });

export const CAMERA_PROPS: PropDef[] = [
  // Position and orientation: x/y look at the page point in front of the camera; z is the camera's depth.
  N('x', 0, 'camera', { step: 1, unit: 'px', label: 'prop.x' }),
  N('y', 0, 'camera', { step: 1, unit: 'px', label: 'prop.y' }),
  N('z', -1778, 'camera', { step: 1, unit: 'px', label: 'prop.z' }),
  N('rotationX', 0, 'camera', { step: 0.5, unit: '°', label: 'cam.tilt' }),
  N('rotationY', 0, 'camera', { step: 0.5, unit: '°', label: 'cam.pan' }),
  N('rotation', 0, 'camera', { step: 0.5, unit: '°', label: 'cam.roll' }),
  // Lens
  N('focalLength', 50, 'lens', { min: 8, max: 600, step: 1, unit: 'mm' }),
  N('distortion', 0, 'lens', { min: -1, max: 1, step: 0.01 }),
  N('chromatic', 0, 'lens', { min: 0, max: 30, step: 0.1, unit: 'px' }),
  N('vignette', 0, 'lens', { min: 0, max: 1, step: 0.01 }),
  N('vignetteSoftness', 0.5, 'lens', { min: 0.05, max: 1, step: 0.01 }),
  // Focus and depth of field
  B('dof', true, 'focus'),
  N('focusZ', 0, 'focus', { step: 1, unit: 'px' }),
  N('aperture', 5.6, 'focus', { min: 0.95, max: 32, step: 0.1, unit: 'f/' }),
  N('dofScale', 1, 'focus', { min: 0, max: 10, step: 0.1 }),
  { key: 'blades', type: 'select', label: 'cam.blades', default: 0, group: 'focus', options: [{ value: 0, label: 'cam.bladesRound' }, { value: 5, label: '5' }, { value: 6, label: '6' }, { value: 7, label: '7' }, { value: 8, label: '8' }, { value: 9, label: '9' }] },
  // Exposure
  { key: 'exposureMode', type: 'select', label: 'cam.exposureMode', default: 'auto', group: 'exposure', options: [{ value: 'auto', label: 'cam.auto' }, { value: 'manual', label: 'cam.manual' }] },
  N('shutter', 125, 'exposure', { min: 1, max: 8000, step: 1, unit: '1/s' }),
  N('iso', 100, 'exposure', { min: 50, max: 25600, step: 50 }),
  N('exposureComp', 0, 'exposure', { min: -5, max: 5, step: 0.1, unit: 'EV' }),
  B('isoNoise', true, 'exposure'),
  B('motionBlur', true, 'exposure'),
  // Color
  N('whiteBalance', 6500, 'color', { min: 2000, max: 12000, step: 50, unit: 'K' }),
  N('tint', 0, 'color', { min: -1, max: 1, step: 0.01 }),
  N('contrast', 1, 'color', { min: 0, max: 3, step: 0.01 }),
  N('saturation', 1, 'color', { min: 0, max: 3, step: 0.01 }),
  { key: 'lut', type: 'asset', assetKind: 'lut', label: 'cam.lut', default: null, group: 'color' },
  N('lutAmount', 1, 'color', { min: 0, max: 1, step: 0.01 }),
];

export function registerCamera(engine: Engine): void {
  engine.layerTypes.register({
    id: CAMERA_TYPE, label: 'layer.camera', icon: 'camera', category: 'structure', visual: false,
    props: CAMERA_PROPS,
    defaults: ({ width, height }) => ({ x: width / 2, y: height / 2, z: -Math.round(defaultCameraDistance(width)) }),
  }, 'core');
  // Blocks: switch cameras (cut or a smooth move), focus on an element, point the camera at one.
  const CAM = { id: 'camera', type: 'layer' as const, layerTypes: [CAMERA_TYPE] };
  const scene = (ctx: ScriptContext): any => { if (!ctx.scene) throw new Error('This block needs a playing scene'); return ctx.scene; };
  engine.blocks.register({ id: 'core.switchCamera', category: 'looks', shape: 'statement', label: 'block.switchCamera', layerTypes: [CAMERA_TYPE],
    args: [CAM, { id: 'seconds', type: 'number', default: 0 }, { id: 'wait', type: 'boolean', default: false }],
    async run(ctx: ScriptContext, a) {
      const s = scene(ctx);
      const view = s.view;
      const from = Number(a.seconds) > 0 ? (view.camera?.params || resolveCamera(view)?.params || null) : null;
      view.cameraSwitch = { id: String(a.camera), from, start: view.time, duration: Math.max(0, Number(a.seconds) || 0) };
      if (a.wait && Number(a.seconds) > 0) await ctx.wait(Number(a.seconds));
    } }, 'core');
  engine.blocks.register({ id: 'core.cameraFocus', category: 'looks', shape: 'statement', label: 'block.cameraFocus', layerTypes: [CAMERA_TYPE],
    args: [CAM, { id: 'target', type: 'layer' }, { id: 'seconds', type: 'number', default: 0.8 }],
    async run(ctx: ScriptContext, a) {
      const s = scene(ctx);
      const target = s.view.layers.find((l: any) => l.id === a.target);
      if (!target) throw new Error('No such element');
      await s.tween(a.camera, 'focusZ', elementZ(s.view, target), Number(a.seconds) || 0, 'easeInOut', ctx.token);
    } }, 'core');
  engine.blocks.register({ id: 'core.cameraLookAt', category: 'looks', shape: 'statement', label: 'block.cameraLookAt', layerTypes: [CAMERA_TYPE],
    args: [CAM, { id: 'target', type: 'layer' }, { id: 'seconds', type: 'number', default: 1 }],
    async run(ctx: ScriptContext, a) {
      const s = scene(ctx);
      const target = s.view.layers.find((l: any) => l.id === a.target);
      if (!target) throw new Error('No such element');
      const P = placement(s.view, topLevelOf(s.view, target)).P;
      const sec = Number(a.seconds) || 0;
      await Promise.all([s.tween(a.camera, 'x', P[0], sec, 'easeInOut', ctx.token), s.tween(a.camera, 'y', P[1], sec, 'easeInOut', ctx.token)]);
    } }, 'core');

  // Text boxes, buttons, choices and inventories stay fixed on the screen when a camera films the page.
  for (const id of ['core.textbox', 'core.dialogue', 'core.choice', 'core.button', 'core.inventory', 'core.freeDialogue']) {
    const d = engine.layerTypes.get(id) as any;
    if (d) d.screenFixed = true;
  }
}
