import { Engine } from '@vne/core';
import { registerBuiltinBasics } from './builtins/basics';
import { registerBuiltinNodes } from './builtins/nodes';
import { registerBuiltinLayers } from './builtins/layers';
import { registerBuiltinBlocks } from './builtins/blocks';
import { registerGameBlocks } from './builtins/game';
import { registerBuiltinEffects } from './builtins/effects';
import { registerGeometry } from './builtins/geonodes';

/** Create an engine with every built-in node, layer, block, effect, interpolator and transition registered. */
export function createEngine(): Engine {
  const engine = new Engine();
  registerBuiltinBasics(engine);
  registerBuiltinNodes(engine);
  registerBuiltinLayers(engine);
  registerBuiltinBlocks(engine);
  registerGameBlocks(engine);
  registerBuiltinEffects(engine);
  registerGeometry(engine);
  return engine;
}

export * from './math';
export * from './animation';
export { motionDuration, sampleRigTrack, motionLocalTime, rigPose, boneWorlds, attachmentMatrix, drawRig, hitRigPart, characterFrame } from './rig';
export type { Pose, BonePose } from './rig';
export { invert as rigInvert, apply as rigApply, local as rigLocal } from './rig';
export type { Mat as RigMat } from './rig';
export { compileExpr, evalExpr, EXPR_FUNCTIONS } from './trackExpr';
export { compositionTime } from './builtins/layers';
export * from './assets';
export * from './effects';
export * from './render';
export * from './text';
export * from './stage';
export * from './narrative';
export * from './state';
export * from './script';
export * from './scene';
export * from './game';
export * from './modules';
export * from './editview';
export * from './geometry';
export { GEO_PRESETS, BONE_PROPS } from './builtins/geonodes';
export { TRANSFORM_PROPS, portraitAsset, regionPoints, regionContains, regionPath, spriteFrames, spriteIndex, stepSprite, inventorySlots } from './builtins/layers';
export * from './globals';
export { varNameFn } from './builtins/nodes';
export { runtimeStrings } from './strings';
export { Faces, facePortrait, loudness } from './face';
export { Unlocks, sceneLinks } from './unlocks';
export { renderScreen, UI_CSS } from './uiRender';
export type { UIRenderCtx, UIRenderState, SlotView, BacklogView, ItemView, SettingView } from './uiRender';
export { MixGraph, BUILTIN_EFFECTS, createEffect } from './mixer';
export { ensureRuntimeStyles } from './styles';
