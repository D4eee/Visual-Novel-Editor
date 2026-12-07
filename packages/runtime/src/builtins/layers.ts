import type { Engine, Layer, LayerTypeDef, PropDef, Composition, Character, MediaEdit } from '@vne/core';
import { editLength, editStateAt, hasEdit } from '../mediaEdit';
import { CHOICE_STYLE } from '@vne/core';
import { num, parseColor, colorToString } from '../math';
import { parseRich, layoutRich, drawRich, interpolateVars, TextStyle } from '../text';
import type { RenderContext, SceneView } from '../render';
import { drawLayerList, measureCtx } from '../render';
import type { AudioCategory } from '../assets';
import { resolveFontFamily } from '../assets';
import { registerFreeDialogue } from './freeDialogue';
import { registerTextbox } from './textbox';
export { textboxLayout } from './textbox';
import { sampleClip, clipEnd } from '../animation';
import { characterFrame, drawRig } from '../rig';
import { facePortrait } from '../face';

export const TRANSFORM_PROPS: PropDef[] = [
  { key: 'x', type: 'number', label: 'prop.x', default: 0, step: 1, unit: 'px', animatable: true, group: 'transform' },
  { key: 'y', type: 'number', label: 'prop.y', default: 0, step: 1, unit: 'px', animatable: true, group: 'transform' },
  { key: 'scaleX', type: 'number', label: 'prop.scaleX', default: 1, step: 0.01, animatable: true, group: 'transform' },
  { key: 'scaleY', type: 'number', label: 'prop.scaleY', default: 1, step: 0.01, animatable: true, group: 'transform' },
  { key: 'rotation', type: 'number', label: 'prop.rotation', default: 0, step: 1, unit: '°', animatable: true, group: 'transform' },
  { key: 'anchorX', type: 'number', label: 'prop.anchorX', default: 0.5, step: 0.05, min: 0, max: 1, animatable: true, group: 'transform' },
  { key: 'anchorY', type: 'number', label: 'prop.anchorY', default: 0.5, step: 0.05, min: 0, max: 1, animatable: true, group: 'transform' },
  { key: 'opacity', type: 'number', label: 'prop.opacity', default: 1, step: 0.05, min: 0, max: 1, animatable: true, group: 'transform' },
  // 3D layers (2.2): shown when the element is a 3D layer; z grows away from the viewer.
  { key: 'z', type: 'number', label: 'prop.z', default: 0, step: 1, unit: 'px', animatable: true, group: 'three' },
  { key: 'rotationX', type: 'number', label: 'prop.rotationX', default: 0, step: 1, unit: '°', animatable: true, group: 'three' },
  { key: 'rotationY', type: 'number', label: 'prop.rotationY', default: 0, step: 1, unit: '°', animatable: true, group: 'three' },
];

const visual = (props: PropDef[]): PropDef[] => [...TRANSFORM_PROPS, ...props];

/** 2.3.2: transform properties of the dialogue box (no 3D: the box is drawn over the page). */
export const DIALOGUE_TRANSFORM_PROPS: PropDef[] = TRANSFORM_PROPS
  .filter((p) => p.group === 'transform')
  .map((p) => (p.key === 'x' ? { ...p, label: 'prop.offsetX' } : p.key === 'y' ? { ...p, label: 'prop.offsetY' } : p));

/** Is a dialogue element's transform the identity (the box sits where the text box style puts it)? */
export function dialogueTransformIsIdentity(p: Record<string, any>): boolean {
  return !num(p.x, 0) && !num(p.y, 0) && num(p.scaleX, 1) === 1 && num(p.scaleY, 1) === 1 && !num(p.rotation, 0) && num(p.opacity, 1) === 1;
}

/** Time inside a composition's animation for a scene time (start, speed and playback of the instance). */
export function compositionTime(c: Composition, sceneTime: number, p: Record<string, any>): number {
  const clip = c.animation;
  if (!clip) return sceneTime;
  const dur = Math.max(0.001, clipEnd(clip));
  const t = Math.max(0, (sceneTime - num(p.startAt, 0)) * (p.speed === undefined ? 1 : num(p.speed, 1)));
  if (p.playback === 'loop') return t % dur;
  if (p.playback === 'pingpong') { const k = t % (dur * 2); return k > dur ? dur * 2 - k : k; }
  return Math.min(dur, t);
}

function imgOf(rc: { assets: any }, id: any): HTMLImageElement | null {
  return rc.assets.image(id);
}

function naturalSize(view: SceneView | any, assetId: string | null | undefined): { width: number; height: number } | null {
  const a = view.assets?.asset(assetId);
  if (a?.meta?.width && a?.meta?.height) return { width: Number(a.meta.width), height: Number(a.meta.height) };
  const img = assetId ? view.assets?.image(assetId) : null;
  if (img && img.naturalWidth) return { width: img.naturalWidth, height: img.naturalHeight };
  return null;
}

function drawPlaceholder(ctx: CanvasRenderingContext2D, w: number, h: number, label: string, missing: boolean): void {
  ctx.save();
  ctx.fillStyle = missing ? 'rgba(220,70,100,0.16)' : 'rgba(140,150,190,0.14)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = missing ? 'rgba(255,100,130,0.8)' : 'rgba(170,180,220,0.5)';
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.setLineDash([]);
  ctx.fillStyle = missing ? '#ffb3c1' : 'rgba(220,225,245,0.8)';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2, Math.max(10, w - 12));
  ctx.restore();
}

function drawFitted(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, iw: number, ih: number, w: number, h: number, fit: string): void {
  if (fit === 'stretch' || !iw || !ih) { ctx.drawImage(img, 0, 0, w, h); return; }
  const s = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function resolveFont(rc: { assets: any; project: any }, family: string): string {
  return resolveFontFamily(rc.project, family);
}

function textStyle(rc: any, p: Record<string, any>): TextStyle {
  return {
    fontFamily: resolveFont(rc, p.fontFamily),
    fontSize: num(p.fontSize, 32),
    fontWeight: p.fontWeight || 'normal',
    italic: !!p.italic,
    color: p.color || '#ffffff',
    lineHeight: num(p.lineHeight, 1.3),
    letterSpacing: num(p.letterSpacing, 0),
    align: p.align || 'left',
  };
}

function varLookup(view: any): (name: string) => string | undefined {
  return (name: string) => {
    const v = view?.project?.variables?.find((x: any) => x.name === name);
    if (!v) return undefined;
    const val = view.vars.get(v.id);
    return val === undefined ? undefined : Array.isArray(val) ? val.join(', ') : String(val);
  };
}

function textLayout(rc: any, p: Record<string, any>) {
  const ctx: CanvasRenderingContext2D = measureCtx();
  const style = textStyle(rc, p);
  const raw = interpolateVars(String(p.text ?? ''), varLookup(rc.view || rc));
  const tokens = parseRich(raw);
  const total = [...tokens].reduce((n, t) => n + (t.kind === 'run' ? [...t.run.text].length : 0), 0);
  const reveal = p.reveal === undefined ? 1 : Math.max(0, Math.min(1, num(p.reveal, 1)));
  const maxChars = reveal >= 1 ? Infinity : Math.floor(total * reveal);
  const width = num(p.width, 0);
  const full = layoutRich(ctx, tokens, style, width);
  const shown = maxChars === Infinity ? full : layoutRich(ctx, tokens, style, width, maxChars);
  return { style, full, shown, boxWidth: width > 0 ? width : full.width };
}


/* ------------------------------------------------------------------ */

export function registerBuiltinLayers(engine: Engine): void {
  const reg = (def: LayerTypeDef) => engine.layerTypes.register(def, 'core');

  reg({
    id: 'core.background', label: 'layer.background', icon: 'image', category: 'media', visual: true,
    props: visual([
      { key: 'assetId', type: 'asset', assetKind: 'image', label: 'prop.image', default: null },
      { key: 'color', type: 'color', label: 'prop.color', default: '#20222e', animatable: true },
      { key: 'fit', type: 'select', label: 'prop.fit', default: 'cover', options: [{ value: 'cover', label: 'fit.cover' }, { value: 'contain', label: 'fit.contain' }, { value: 'stretch', label: 'fit.stretch' }] },
    ]),
    size: (_l, _p, rc) => ({ ...rc.project.settings.resolution }),
    draw(rc: RenderContext, _l, p) {
      const { width, height } = rc.project.settings.resolution;
      rc.ctx.fillStyle = p.color || '#000';
      rc.ctx.fillRect(0, 0, width, height);
      const img = imgOf(rc, p.assetId);
      if (img) drawFitted(rc.ctx, img, img.naturalWidth, img.naturalHeight, width, height, p.fit || 'cover');
      else if (p.assetId && rc.assets.imageFailed(p.assetId)) drawPlaceholder(rc.ctx, width, height, 'Missing image', true);
    },
  });

  reg({
    id: 'core.image', label: 'layer.image', icon: 'image', category: 'media', visual: true,
    props: visual([
      { key: 'assetId', type: 'asset', assetKind: 'image', label: 'prop.image', default: null },
      { key: 'width', type: 'number', label: 'prop.width', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'cropLeft', type: 'number', label: 'prop.cropLeft', default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: 'crop' },
      { key: 'cropTop', type: 'number', label: 'prop.cropTop', default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: 'crop' },
      { key: 'cropRight', type: 'number', label: 'prop.cropRight', default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: 'crop' },
      { key: 'cropBottom', type: 'number', label: 'prop.cropBottom', default: 0, min: 0, max: 1, step: 0.01, animatable: true, group: 'crop' },
    ]),
    size(_l, p, rc) {
      const n = naturalSize(rc, p.assetId);
      const w = num(p.width), h = num(p.height);
      if (w && h) return { width: w, height: h };
      if (n) {
        if (w) return { width: w, height: (w * n.height) / n.width };
        if (h) return { width: (h * n.width) / n.height, height: h };
        return n;
      }
      return { width: w || 320, height: h || 240 };
    },
    draw(rc, l, p) {
      const s = engine.layerTypes.get('core.image')!.size!(l, p, rc);
      const img = imgOf(rc, p.assetId);
      if (!img) { drawPlaceholder(rc.ctx, s.width, s.height, p.assetId ? (rc.assets.imageFailed(p.assetId) ? 'Missing image' : '…') : 'Image', !!p.assetId && rc.assets.imageFailed(p.assetId)); return; }
      const cl = num(p.cropLeft), ct = num(p.cropTop), cr = num(p.cropRight), cb = num(p.cropBottom);
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const sx = iw * cl, sy = ih * ct, sw = Math.max(1, iw * (1 - cl - cr)), sh = Math.max(1, ih * (1 - ct - cb));
      rc.ctx.drawImage(img, sx, sy, sw, sh, s.width * cl, s.height * ct, s.width * (1 - cl - cr), s.height * (1 - ct - cb));
    },
  });

  reg({
    id: 'core.character', label: 'layer.character', icon: 'user', category: 'media', visual: true,
    props: visual([
      { key: 'characterId', type: 'character', label: 'prop.character', default: null },
      { key: 'portraitId', type: 'portrait', label: 'prop.portrait', default: null },
      // Characters with a rig or image-sequence motions: what plays (keyable on the timeline).
      { key: 'motion', type: 'motion', label: 'prop.motion', default: null, animatable: true, clock: true, group: 'motion', description: 'prop.motion.desc' },
      { key: 'expression', type: 'expression', label: 'prop.expression', default: null, animatable: true, group: 'motion' },
      { key: 'motionSpeed', type: 'number', label: 'prop.motionSpeed', default: 1, min: 0, max: 8, step: 0.05, animatable: true, group: 'motion' },
      { key: 'display', type: 'select', label: 'prop.characterDisplay', default: 'auto', options: [{ value: 'auto', label: 'charDisplay.auto' }, { value: 'portrait', label: 'charDisplay.portrait' }], group: 'motion' },
      { key: 'height', type: 'number', label: 'prop.displayHeight', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'flip', type: 'boolean', label: 'prop.flip', default: false },
      { key: 'dim', type: 'number', label: 'prop.dim', default: 0, min: 0, max: 1, step: 0.05, animatable: true },
    ]),
    defaults: ({ height }) => ({ y: height, anchorY: 1 }),
    size(_l, p, rc) {
      const ch = rc.project.characters.find((c: Character) => c.id === p.characterId) as Character | undefined;
      const h = num(p.height);
      if (ch?.rig && ch.rig.parts.length && p.display !== 'portrait') {
        const { width, height } = ch.rig;
        return h ? { width: (h * width) / height, height: h } : { width, height };
      }
      const frame = ch && p.display !== 'portrait' ? characterFrame(ch, p.motion, p.expression, 0) : null;
      const assetId = frame?.kind === 'frame' ? frame.assetId : portraitAsset(rc.project, p.characterId, frame?.kind === 'portrait' && frame.portraitId ? frame.portraitId : p.portraitId);
      const n = naturalSize(rc, assetId);
      if (n) return h ? { width: (h * n.width) / n.height, height: h } : n;
      return { width: h ? h * 0.5 : 300, height: h || 600 };
    },
    createInstance: () => ({ motion: undefined as any, start: 0, restart() { this.motion = Symbol('restart'); } }),
    draw(rc, l, p) {
      const s = engine.layerTypes.get('core.character')!.size!(l, p, rc);
      const ch = rc.project.characters.find((c: Character) => c.id === p.characterId) as Character | undefined;
      const ctx = rc.ctx;
      // Motion time: from the timeline key, else since the motion was set (scripts), else the scene clock.
      let t = rc.time;
      if (typeof p.motionSince === 'number') t = p.motionSince;
      else {
        const inst = rc.view?.instance?.(l.id);
        if (inst && 'start' in inst) { if (inst.motion !== p.motion) { inst.motion = p.motion; inst.start = rc.time; } t = rc.time - inst.start; }
      }
      t *= p.motionSpeed === undefined ? 1 : num(p.motionSpeed, 1);
      const frame = ch && p.display !== 'portrait' ? characterFrame(ch, p.motion, p.expression, t) : null;
      // Lip sync and blinking (playing games only).
      const face = rc.view?.face;
      const open = !!(face && ch && face.mouthOpen(ch));
      const closed = !!(face && ch && face.eyesClosed(ch));
      if (frame?.kind === 'rig') {
        const swap = (sw: { part?: string | null; attachment?: string | null } | null | undefined) => {
          if (!sw?.part || !sw.attachment) return;
          const cur = frame.pose.parts.get(sw.part);
          frame.pose.parts.set(sw.part, { attachment: sw.attachment, opacity: cur?.opacity ?? 1 });
        };
        if (open) swap(ch!.lipSync);
        if (closed) swap(ch!.blink);
      }
      ctx.save();
      if (p.flip) { ctx.translate(s.width, 0); ctx.scale(-1, 1); }
      if (frame?.kind === 'rig' && ch?.rig) {
        ctx.scale(s.width / ch.rig.width, s.height / ch.rig.height);
        drawRig(ctx, ch.rig, frame.pose, (id) => imgOf(rc, id));
        ctx.restore();
        if (num(p.dim) > 0) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = `rgba(0,0,0,${num(p.dim) * 0.6})`; ctx.fillRect(0, 0, s.width, s.height); ctx.restore(); }
        return;
      }
      const pid = frame?.kind === 'portrait' && frame.portraitId ? frame.portraitId : p.portraitId;
      const assetId = frame?.kind === 'frame' ? frame.assetId : portraitAsset(rc.project, p.characterId, ch && (open || closed) ? facePortrait(ch, pid, open, closed) : pid);
      const img = imgOf(rc, assetId);
      if (!img) {
        ctx.restore();
        drawPlaceholder(ctx, s.width, s.height, ch ? ch.name : 'Character', !!assetId && rc.assets.imageFailed(assetId));
        return;
      }
      ctx.drawImage(img, 0, 0, s.width, s.height);
      const dim = num(p.dim);
      if (dim > 0) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = `rgba(0,0,0,${dim * 0.6})`;
        ctx.fillRect(0, 0, s.width, s.height);
      }
      ctx.restore();
    },
  });

  reg({
    id: 'core.text', label: 'layer.text', icon: 'type', category: 'text', visual: true,
    props: visual([
      { key: 'text', type: 'text', label: 'prop.text', default: 'Text' },
      { key: 'fontFamily', type: 'font', label: 'prop.font', default: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif', group: 'text' },
      { key: 'fontSize', type: 'number', label: 'prop.fontSize', default: 40, min: 4, unit: 'px', animatable: true, group: 'text' },
      { key: 'fontWeight', type: 'select', label: 'prop.fontWeight', default: 'normal', options: [{ value: 'normal', label: 'weight.normal' }, { value: '600', label: 'weight.semibold' }, { value: 'bold', label: 'weight.bold' }], group: 'text' },
      { key: 'italic', type: 'boolean', label: 'prop.italic', default: false, group: 'text' },
      { key: 'color', type: 'color', label: 'prop.color', default: '#ffffff', animatable: true, group: 'text' },
      { key: 'align', type: 'select', label: 'prop.align', default: 'left', options: [{ value: 'left', label: 'align.left' }, { value: 'center', label: 'align.center' }, { value: 'right', label: 'align.right' }], group: 'text' },
      { key: 'width', type: 'number', label: 'prop.wrapWidth', default: 0, min: 0, unit: 'px', animatable: true, group: 'text' },
      { key: 'lineHeight', type: 'number', label: 'prop.lineHeight', default: 1.3, step: 0.05, group: 'text' },
      { key: 'letterSpacing', type: 'number', label: 'prop.letterSpacing', default: 0, step: 0.5, animatable: true, group: 'text' },
      { key: 'reveal', type: 'number', label: 'prop.reveal', default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: 'text', description: 'prop.reveal.desc' },
      { key: 'strokeColor', type: 'color', label: 'prop.strokeColor', default: '#000000', animatable: true, group: 'style' },
      { key: 'strokeWidth', type: 'number', label: 'prop.strokeWidth', default: 0, min: 0, animatable: true, group: 'style' },
      { key: 'shadowColor', type: 'color', label: 'prop.shadowColor', default: 'rgba(0,0,0,0.6)', animatable: true, group: 'style' },
      { key: 'shadowBlur', type: 'number', label: 'prop.shadowBlur', default: 0, min: 0, animatable: true, group: 'style' },
    ]),
    size(_l, p, rc) {
      const { full, boxWidth } = textLayout(rc, p);
      return { width: Math.max(4, boxWidth), height: Math.max(num(p.fontSize, 32), full.height) };
    },
    draw(rc, _l, p) {
      const { style, shown, boxWidth } = textLayout(rc, p);
      const ctx = rc.ctx;
      ctx.save();
      if (num(p.shadowBlur) > 0) { ctx.shadowColor = p.shadowColor; ctx.shadowBlur = num(p.shadowBlur); ctx.shadowOffsetY = num(p.shadowBlur) / 4; }
      drawRich(ctx, shown, style, boxWidth, rc.time, { stroke: p.strokeColor, strokeWidth: num(p.strokeWidth) });
      ctx.restore();
    },
  });

  // A text box: a box of a given size whose text wraps to fit it (and can shrink to fit).
  registerTextbox(engine, reg, TRANSFORM_PROPS);

  reg({
    id: 'core.shape', label: 'layer.shape', icon: 'square', category: 'ui', visual: true,
    props: visual([
      { key: 'shape', type: 'select', label: 'prop.shape', default: 'rect', options: [{ value: 'rect', label: 'shape.rect' }, { value: 'ellipse', label: 'shape.ellipse' }, { value: 'triangle', label: 'shape.triangle' }, { value: 'line', label: 'shape.line' }, { value: 'path', label: 'shape.path' }] },
      { key: 'width', type: 'number', label: 'prop.width', default: 400, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 240, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'fill', type: 'color', label: 'prop.fill', default: 'rgba(90,110,200,0.85)', animatable: true, group: 'style' },
      { key: 'gradient', type: 'select', label: 'prop.gradient', default: 'none', options: [{ value: 'none', label: 'gradient.none' }, { value: 'linear', label: 'gradient.linear' }, { value: 'radial', label: 'gradient.radial' }], group: 'style' },
      { key: 'fill2', type: 'color', label: 'prop.fill2', default: 'rgba(20,20,40,0.9)', animatable: true, group: 'style' },
      { key: 'gradientAngle', type: 'number', label: 'prop.gradientAngle', default: 90, unit: '°', animatable: true, group: 'style' },
      { key: 'stroke', type: 'color', label: 'prop.stroke', default: 'rgba(255,255,255,0.0)', animatable: true, group: 'style' },
      { key: 'strokeWidth', type: 'number', label: 'prop.strokeWidth', default: 0, min: 0, animatable: true, group: 'style' },
      { key: 'radius', type: 'number', label: 'prop.radius', default: 12, min: 0, animatable: true, group: 'style' },
      // Free shapes (2.1): SVG path data in the shape's own box; keys with the same commands morph.
      { key: 'path', type: 'string', label: 'prop.path', default: '', animatable: true, morph: true, group: 'style', description: 'prop.path.desc' },
      { key: 'fillRule', type: 'select', label: 'prop.fillRule', default: 'nonzero', options: [{ value: 'nonzero', label: 'fillRule.nonzero' }, { value: 'evenodd', label: 'fillRule.evenodd' }], group: 'style' },
    ]),
    size: (_l, p) => ({ width: num(p.width, 100), height: num(p.height, 100) }),
    draw(rc, _l, p) {
      const ctx = rc.ctx;
      const w = num(p.width, 100), h = num(p.height, 100);
      let fill: string | CanvasGradient = p.fill;
      if (p.gradient === 'linear') {
        const a = (num(p.gradientAngle, 90) * Math.PI) / 180;
        const dx = Math.cos(a) * w / 2, dy = Math.sin(a) * h / 2;
        const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
        g.addColorStop(0, p.fill); g.addColorStop(1, p.fill2);
        fill = g;
      } else if (p.gradient === 'radial') {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) / 2);
        g.addColorStop(0, p.fill); g.addColorStop(1, p.fill2);
        fill = g;
      }
      ctx.fillStyle = fill;
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = num(p.strokeWidth);
      ctx.beginPath();
      if (p.shape === 'ellipse') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (p.shape === 'triangle') { ctx.moveTo(w / 2, 0); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); }
      else if (p.shape === 'line') { ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.lineWidth = Math.max(1, num(p.strokeWidth) || h); ctx.strokeStyle = typeof fill === 'string' ? fill : p.fill; ctx.stroke(); return; }
      else if (p.shape === 'path') {
        const P2 = (globalThis as any).Path2D;
        if (!p.path || !P2) return;
        let path: any;
        try { path = new P2(String(p.path)); } catch { return; }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.fill(path, p.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
        if (num(p.strokeWidth) > 0) ctx.stroke(path);
        return;
      }
      else roundRect(ctx, 0, 0, w, h, num(p.radius));
      ctx.fill();
      if (num(p.strokeWidth) > 0) ctx.stroke();
    },
  });

  reg({
    id: 'core.button', label: 'layer.button', icon: 'button', category: 'ui', visual: true,
    props: visual([
      { key: 'text', type: 'string', label: 'prop.text', default: 'Button' },
      { key: 'width', type: 'number', label: 'prop.width', default: 260, min: 10, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 64, min: 10, unit: 'px', animatable: true, group: 'size' },
      { key: 'fontSize', type: 'number', label: 'prop.fontSize', default: 26, min: 6, animatable: true, group: 'style' },
      { key: 'textColor', type: 'color', label: 'prop.textColor', default: '#ffffff', animatable: true, group: 'style' },
      { key: 'fill', type: 'color', label: 'prop.fill', default: 'rgba(40,46,80,0.9)', animatable: true, group: 'style' },
      { key: 'hoverFill', type: 'color', label: 'prop.hoverFill', default: 'rgba(80,100,190,0.95)', group: 'style' },
      { key: 'radius', type: 'number', label: 'prop.radius', default: 14, min: 0, group: 'style' },
      { key: 'enabled', type: 'boolean', label: 'prop.enabled', default: true },
    ]),
    size: (_l, p) => ({ width: num(p.width, 200), height: num(p.height, 60) }),
    createInstance: () => ({ hover: false, pressed: false }),
    draw(rc, l, p) {
      const ctx = rc.ctx;
      const w = num(p.width, 200), h = num(p.height, 60);
      const inst = rc.view.instance(l.id);
      ctx.fillStyle = inst?.hover && p.enabled !== false ? p.hoverFill : p.fill;
      if (p.enabled === false) ctx.globalAlpha *= 0.5;
      roundRect(ctx, 0, 0, w, h, num(p.radius));
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = p.textColor;
      ctx.font = `600 ${num(p.fontSize, 24)}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.text ?? ''), w / 2, h / 2 + 1, w - 16);
    },
  });

  // Dialogue: the scene's lines, shown in the text box. Edited in the inspector, not on the canvas.
  reg({
    id: 'core.dialogue', label: 'layer.dialogue', icon: 'message', category: 'text', visual: false,
    // 2.3.2: the dialogue box can be moved, scaled, rotated and faded like other elements. x / y are
    // offsets from where the text box style places it; the pivot (anchor) is a fraction of the box.
    props: [
      ...DIALOGUE_TRANSFORM_PROPS,
      { key: 'lines', type: 'json', label: 'scene.lines', default: [], hidden: true },
    ],
  });

  // Choice: one option of the scene. A button on the canvas and one output of the scene node.
  reg({
    id: 'core.choice', label: 'layer.choice', icon: 'choice', category: 'interactive', visual: true,
    props: visual([
      { key: 'text', type: 'string', label: 'choice.text', default: 'Choice' },
      { key: 'condition', type: 'expr', label: 'choice.condition', default: null, group: 'choiceLogic', description: 'choice.conditionHint' },
      { key: 'unavailable', type: 'select', label: 'choice.unavailable', default: 'hide', group: 'choiceLogic', options: [{ value: 'hide', label: 'choice.unavailable.hide' }, { value: 'disable', label: 'choice.unavailable.disable' }] },
      { key: 'hidden', type: 'boolean', label: 'choice.hidden', default: false, group: 'choiceLogic', description: 'choice.hiddenHint' },
      { key: 'requiresItem', type: 'item', label: 'choice.requiresItem', default: null, group: 'choiceLogic', description: 'choice.requiresItemHint' },
      { key: 'consumeItem', type: 'boolean', label: 'choice.consumeItem', default: false, group: 'choiceLogic', description: 'choice.consumeItemHint' },
      { key: 'animationId', type: 'animation', label: 'choice.animation', default: null, group: 'choiceLogic' },
      { key: 'effects', type: 'json', label: 'choice.effects', default: [], hidden: true },
      { key: 'width', type: 'number', label: 'prop.width', default: CHOICE_STYLE.width, min: 10, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: CHOICE_STYLE.height, min: 10, unit: 'px', animatable: true, group: 'size' },
      { key: 'fontSize', type: 'number', label: 'prop.fontSize', default: CHOICE_STYLE.fontSize, min: 6, animatable: true, group: 'style' },
      { key: 'textColor', type: 'color', label: 'prop.textColor', default: CHOICE_STYLE.textColor, animatable: true, group: 'style' },
      { key: 'fill', type: 'color', label: 'prop.fill', default: CHOICE_STYLE.fill, animatable: true, group: 'style' },
      { key: 'hoverFill', type: 'color', label: 'prop.hoverFill', default: CHOICE_STYLE.hoverFill, group: 'style' },
      { key: 'borderColor', type: 'color', label: 'prop.borderColor', default: CHOICE_STYLE.borderColor, group: 'style' },
      { key: 'radius', type: 'number', label: 'prop.radius', default: CHOICE_STYLE.radius, min: 0, group: 'style' },
    ]),
    size: (_l, p) => ({ width: num(p.width, CHOICE_STYLE.width), height: num(p.height, CHOICE_STYLE.height) }),
    draw(rc, l, p) {
      const ctx = rc.ctx;
      const w = num(p.width, CHOICE_STYLE.width), h = num(p.height, CHOICE_STYLE.height);
      const st = rc.view.choiceState?.(l.id);
      if (st?.disabled) ctx.globalAlpha *= 0.45;
      else if (rc.mode === 'edit' && p.hidden) ctx.globalAlpha *= 0.5;
      ctx.fillStyle = st?.hover && !st.disabled ? (p.hoverFill || CHOICE_STYLE.hoverFill) : (p.fill || CHOICE_STYLE.fill);
      roundRect(ctx, 0, 0, w, h, num(p.radius, CHOICE_STYLE.radius));
      ctx.fill();
      ctx.strokeStyle = p.borderColor || CHOICE_STYLE.borderColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const look = varLookup(rc.view);
      const text = String(p.text ?? '').replace(/\{([^{}]+)\}/g, (m, name) => look(name.trim()) ?? m);
      ctx.fillStyle = p.textColor || CHOICE_STYLE.textColor;
      ctx.font = `600 ${num(p.fontSize, CHOICE_STYLE.fontSize)}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1, w - 24);
    },
  });

  reg({
    id: 'core.hotspot', label: 'layer.hotspot', icon: 'target', category: 'interactive', visual: true,
    props: visual([
      { key: 'width', type: 'number', label: 'prop.width', default: 200, min: 1, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 200, min: 1, unit: 'px', animatable: true, group: 'size' },
      { key: 'shape', type: 'select', label: 'prop.regionShape', default: 'rect', group: 'size', options: [{ value: 'rect', label: 'region.rect' }, { value: 'ellipse', label: 'region.ellipse' }, { value: 'polygon', label: 'region.polygon' }] },
      // Polygon corners as fractions of width/height: [[x, y], ...]. Edited on the canvas.
      { key: 'points', type: 'json', label: 'prop.points', default: [[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]], hidden: true },
      { key: 'cursor', type: 'select', label: 'prop.cursor', default: 'pointer', options: [{ value: 'pointer', label: 'cursor.pointer' }, { value: 'default', label: 'cursor.default' }, { value: 'zoom-in', label: 'cursor.zoom' }] },
      { key: 'highlight', type: 'boolean', label: 'prop.highlightHover', default: false },
    ]),
    size: (_l, p) => ({ width: num(p.width, 100), height: num(p.height, 100) }),
    hitTest: (_l, p, x, y, s) => regionContains(p, x, y, s.width, s.height),
    createInstance: () => ({ hover: false }),
    draw(rc, l, p) {
      const w = num(p.width, 100), h = num(p.height, 100);
      const inst = rc.view.instance(l.id);
      const ctx = rc.ctx as CanvasRenderingContext2D;
      if (rc.mode === 'edit') {
        regionPath(ctx, p, w, h);
        ctx.fillStyle = 'rgba(80, 200, 255, 0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(80, 200, 255, 0.9)';
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (p.highlight && inst?.hover) {
        regionPath(ctx, p, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fill();
      }
    },
  });

  reg({
    id: 'core.video', label: 'layer.video', icon: 'film', category: 'media', visual: true,
    props: visual([
      { key: 'assetId', type: 'asset', assetKind: 'video', label: 'prop.video', default: null },
      { key: 'width', type: 'number', label: 'prop.width', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'autoplay', type: 'boolean', label: 'prop.autoplay', default: true, group: 'playback' },
      { key: 'loop', type: 'boolean', label: 'prop.loop', default: false, group: 'playback' },
      { key: 'muted', type: 'boolean', label: 'prop.muted', default: false, group: 'playback' },
      { key: 'volume', type: 'number', label: 'prop.volume', default: 1, min: 0, max: 1, step: 0.05, animatable: true, group: 'playback' },
    ]),
    size(_l, p, rc) {
      const a = rc.assets?.asset(p.assetId);
      const nw = Number(a?.meta?.width) || 1280, nh = Number(a?.meta?.height) || 720;
      const w = num(p.width), h = num(p.height);
      if (w && h) return { width: w, height: h };
      if (w) return { width: w, height: (w * nh) / nw };
      if (h) return { width: (h * nw) / nh, height: h };
      return { width: nw, height: nh };
    },
    createInstance: (layer, rt) => createMediaInstance(layer, rt, 'video'),
  });

  reg({
    id: 'core.audio', label: 'layer.audio', icon: 'music', category: 'media', visual: false,
    props: [
      { key: 'assetId', type: 'asset', assetKind: 'audio', label: 'prop.audio', default: null },
      { key: 'category', type: 'select', label: 'prop.audioCategory', default: 'bgm', options: [{ value: 'bgm', label: 'audio.bgm' }, { value: 'sfx', label: 'audio.sfx' }, { value: 'voice', label: 'audio.voice' }, { value: 'ambient', label: 'audio.ambient' }] },
      { key: 'autoplay', type: 'boolean', label: 'prop.autoplay', default: true },
      { key: 'loop', type: 'boolean', label: 'prop.loop', default: true },
      { key: 'volume', type: 'number', label: 'prop.volume', default: 1, min: 0, max: 1, step: 0.05, animatable: true },
      { key: 'persist', type: 'boolean', label: 'prop.persist', default: true, description: 'prop.persist.desc' },
    ],
    createInstance: (layer, rt) => createMediaInstance(layer, rt, 'audio'),
  });

  reg({
    id: 'core.group', label: 'layer.group', icon: 'folder', category: 'structure', visual: true,
    props: TRANSFORM_PROPS.map((p) => (p.key === 'anchorX' || p.key === 'anchorY' ? { ...p, hidden: true } : p)),
    defaults: () => ({ x: 0, y: 0 }),
    size: () => ({ width: 0, height: 0 }),
    draw(rc, l) { rc.drawChildren(l.id); },
  });

  reg({
    id: 'core.composition', label: 'layer.composition', icon: 'layers', category: 'structure', visual: true,
    props: visual([
      { key: 'compositionId', type: 'composition', label: 'prop.composition', default: null },
      // A composition with its own animation plays it like a clip on the scene's clock.
      { key: 'startAt', type: 'number', label: 'prop.compStart', default: 0, step: 0.05, unit: 's', description: 'prop.compStart.desc' },
      { key: 'speed', type: 'number', label: 'prop.compSpeed', default: 1, min: 0, max: 8, step: 0.05, animatable: true },
      { key: 'playback', type: 'select', label: 'prop.compPlayback', default: 'once', options: [{ value: 'once', label: 'comp.once' }, { value: 'loop', label: 'comp.loop' }, { value: 'pingpong', label: 'comp.pingpong' }] },
    ]),
    size(_l, p, rc) {
      const c: Composition | undefined = rc.project.compositions.find((x: Composition) => x.id === p.compositionId);
      return c ? { width: c.width, height: c.height } : { width: 200, height: 200 };
    },
    draw(rc, _l, p) {
      const c: Composition | undefined = rc.project.compositions.find((x: Composition) => x.id === p.compositionId);
      if (!c) { drawPlaceholder(rc.ctx, 200, 200, 'Missing composition', true); return; }
      const t = compositionTime(c, rc.time, p);
      const sampled = c.animation && (c.animation.tracks.length || c.animation.spans) ? sampleClip(rc.engine, c.animation, t, (id, key) => {
        const l = c.layers.find((x) => x.id === id);
        return l ? rc.engine.layerTypes.get(l.type)?.props.find((d) => d.key === key) : undefined;
      }, new Map(), (k) => { const l = c.layers.find((x) => x.id === k) || c.layers.find((x) => x.name.toLowerCase() === k.toLowerCase()); return l ? { id: l.id, props: l.props } : undefined; }) : null;
      const nested: SceneView = {
        ...rc.view, layers: c.layers, time: t, instance: () => undefined, visible: (l) => l.visible,
        props: sampled ? (l) => { const v = sampled.get(l.id); return v ? { ...l.props, ...v } : l.props; } : (l) => l.props,
      };
      drawLayerList(rc.ctx, nested, null, c.layers);
    },
  });

  reg({
    id: 'core.particles', label: 'layer.particles', icon: 'sparkles', category: 'effect', visual: true,
    props: visual([
      { key: 'kind', type: 'select', label: 'prop.particleKind', default: 'snow', options: [{ value: 'snow', label: 'particle.snow' }, { value: 'rain', label: 'particle.rain' }, { value: 'sparkle', label: 'particle.sparkle' }, { value: 'petals', label: 'particle.petals' }, { value: 'dust', label: 'particle.dust' }] },
      { key: 'width', type: 'number', label: 'prop.width', default: 1280, min: 1, unit: 'px', group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 720, min: 1, unit: 'px', group: 'size' },
      { key: 'count', type: 'number', label: 'prop.count', default: 120, min: 0, max: 2000, step: 1, animatable: true },
      { key: 'speed', type: 'number', label: 'prop.speed', default: 1, min: 0, step: 0.1, animatable: true },
      { key: 'size', type: 'number', label: 'prop.particleSize', default: 4, min: 0.5, step: 0.5, animatable: true },
      { key: 'wind', type: 'number', label: 'prop.wind', default: 0.2, step: 0.1, animatable: true },
      { key: 'color', type: 'color', label: 'prop.color', default: '#ffffff', animatable: true },
    ]),
    defaults: ({ width, height }) => ({ width, height }),
    size: (_l, p) => ({ width: num(p.width, 1280), height: num(p.height, 720) }),
    createInstance: (layer) => createParticles(layer),
    draw(rc, l, p) {
      // Editor preview without an instance: draw a deterministic sample
      const inst = createParticles(l);
      inst.update!(0, p, rc.time);
      inst.draw!(rc, p);
    },
  });

  registerGameLayers(engine, reg);
  registerFreeDialogue(engine, reg, TRANSFORM_PROPS);
}

/* ------------------------------------------------------------------ */
/* Game module elements: sprite (frame animation) and inventory         */
/* ------------------------------------------------------------------ */

export interface SpriteFrame { assetId: string | null }

export function spriteFrames(p: Record<string, any>): SpriteFrame[] {
  return Array.isArray(p.frames) ? p.frames.filter((f: any) => f && typeof f === 'object') : [];
}

/** The 0-based index of the frame shown (the `frame` property counts from 1). */
export function spriteIndex(p: Record<string, any>): number {
  const n = spriteFrames(p).length;
  if (!n) return 0;
  const f = Math.floor(num(p.frame, 1)) - 1;
  return ((f % n) + n) % n;
}

/** Advance a sprite's state by dt seconds. Returns true when a non-looping playback reached its end. */
export function stepSprite(s: Record<string, any>, dt: number): boolean {
  const n = spriteFrames(s).length;
  if (!s.playing || n < 1) return false;
  const fps = Math.max(0, num(s.fps, 8));
  s._acc = num(s._acc, 0) + dt * fps;
  let ended = false;
  while (s._acc >= 1) {
    s._acc -= 1;
    const dir = s.reverse ? -1 : 1;
    let f = Math.floor(num(s.frame, 1)) + dir;
    if (f > n || f < 1) {
      if (s.loop !== false) f = f > n ? 1 : n;
      else { f = f > n ? n : 1; s.playing = false; s._acc = 0; ended = true; }
    }
    s.frame = f;
    if (ended) break;
  }
  return ended;
}

export interface InventorySlot { name: string; count: number; assetId: string | null }

/** Inventory contents grouped by item (duplicates become a count). */
export function inventorySlots(project: any, list: unknown): InventorySlot[] {
  const out: InventorySlot[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = String(raw);
    const cur = out.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (cur) { cur.count++; continue; }
    const item = (project.items || []).find((i: any) => i.name.toLowerCase() === name.toLowerCase() || i.id === name);
    out.push({ name: item ? item.name : name, count: 1, assetId: item?.assetId ?? null });
  }
  return out;
}

function inventoryGeometry(p: Record<string, any>) {
  const cols = Math.max(1, Math.floor(num(p.columns, 4)));
  const rows = Math.max(1, Math.floor(num(p.rows, 1)));
  const slot = Math.max(8, num(p.slotSize, 96));
  const gap = Math.max(0, num(p.gap, 12));
  const pad = Math.max(0, num(p.padding, 12));
  return { cols, rows, slot, gap, pad, width: pad * 2 + cols * slot + (cols - 1) * gap, height: pad * 2 + rows * slot + (rows - 1) * gap };
}

function inventoryList(view: any, p: Record<string, any>): unknown {
  if (view?.items) return view.items.list(p.listVar || null);
  const id = p.listVar || view?.project?.inventoryVarId;
  return id ? view?.vars?.get(id) : [];
}

function registerGameLayers(engine: Engine, reg: (d: LayerTypeDef) => void): void {
  reg({
    id: 'core.sprite', label: 'layer.sprite', icon: 'sprite', category: 'media', visual: true,
    props: visual([
      // Frames: [{ assetId }], edited in the frame editor (double-click the element's variable in Interactions).
      { key: 'frames', type: 'json', label: 'prop.frames', default: [], hidden: true },
      { key: 'frame', type: 'number', label: 'prop.frame', default: 1, min: 1, step: 1, animatable: true, group: 'sprite' },
      { key: 'fps', type: 'number', label: 'prop.fps', default: 8, min: 0, step: 1, group: 'sprite' },
      { key: 'playing', type: 'boolean', label: 'prop.spritePlaying', default: false, group: 'sprite', description: 'prop.spritePlaying.desc' },
      { key: 'loop', type: 'boolean', label: 'prop.loop', default: true, group: 'sprite' },
      { key: 'reverse', type: 'boolean', label: 'prop.reverse', default: false, group: 'sprite' },
      { key: 'flip', type: 'boolean', label: 'prop.flip', default: false, group: 'sprite' },
      { key: 'width', type: 'number', label: 'prop.width', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
      { key: 'height', type: 'number', label: 'prop.height', default: 0, min: 0, unit: 'px', animatable: true, group: 'size' },
    ]),
    size(_l, p, rc) {
      const frames = spriteFrames(p);
      const f = frames[spriteIndex(p)] || frames[0];
      const n = f ? naturalSize(rc, f.assetId) : null;
      const w = num(p.width), h = num(p.height);
      if (w && h) return { width: w, height: h };
      if (n) {
        if (w) return { width: w, height: (w * n.height) / n.width };
        if (h) return { width: (h * n.width) / n.height, height: h };
        return n;
      }
      return { width: w || 240, height: h || 240 };
    },
    step(state, dt, ctx) {
      if (stepSprite(state, dt)) ctx.emit({ type: 'sprite.ended', layerId: ctx.layer.id });
    },
    draw(rc, l, p) {
      const s = engine.layerTypes.get('core.sprite')!.size!(l, p, rc);
      const frames = spriteFrames(p);
      const f = frames[spriteIndex(p)];
      const img = f ? imgOf(rc, f.assetId) : null;
      if (!img) {
        drawPlaceholder(rc.ctx, s.width, s.height, frames.length ? `${spriteIndex(p) + 1} / ${frames.length}` : 'Sprite', !!f?.assetId && rc.assets.imageFailed(f.assetId));
        return;
      }
      rc.ctx.save();
      if (p.flip) { rc.ctx.translate(s.width, 0); rc.ctx.scale(-1, 1); }
      rc.ctx.drawImage(img, 0, 0, s.width, s.height);
      rc.ctx.restore();
    },
  });

  reg({
    id: 'core.inventory', label: 'layer.inventory', icon: 'backpack', category: 'interactive', visual: true, interactive: true,
    props: visual([
      { key: 'listVar', type: 'variable', label: 'prop.inventoryList', default: null, group: 'inventory', description: 'prop.inventoryList.desc' },
      { key: 'columns', type: 'number', label: 'prop.columns', default: 5, min: 1, step: 1, group: 'inventory' },
      { key: 'rows', type: 'number', label: 'prop.rows', default: 1, min: 1, step: 1, group: 'inventory' },
      { key: 'slotSize', type: 'number', label: 'prop.slotSize', default: 96, min: 8, unit: 'px', group: 'inventory' },
      { key: 'gap', type: 'number', label: 'prop.gap', default: 12, min: 0, unit: 'px', group: 'inventory' },
      { key: 'padding', type: 'number', label: 'prop.padding', default: 12, min: 0, unit: 'px', group: 'inventory' },
      { key: 'radius', type: 'number', label: 'prop.radius', default: 12, min: 0, unit: 'px', group: 'style' },
      { key: 'background', type: 'color', label: 'prop.background', default: 'rgba(14,16,28,0.72)', group: 'style' },
      { key: 'slotColor', type: 'color', label: 'prop.slotColor', default: 'rgba(255,255,255,0.08)', group: 'style' },
      { key: 'selectedColor', type: 'color', label: 'prop.selectedColor', default: '#ffd36b', group: 'style' },
      { key: 'textColor', type: 'color', label: 'prop.color', default: '#ffffff', group: 'style' },
      { key: 'showNames', type: 'boolean', label: 'prop.showNames', default: false, group: 'inventory' },
      { key: 'selectable', type: 'boolean', label: 'prop.selectable', default: true, group: 'inventory', description: 'prop.selectable.desc' },
    ]),
    size: (_l, p) => { const g = inventoryGeometry(p); return { width: g.width, height: g.height }; },
    pointer(_l, p, x, y, _s, ctx) {
      if (p.selectable === false) return false;
      const g = inventoryGeometry(p);
      const cx = Math.floor((x - g.pad) / (g.slot + g.gap)), cy = Math.floor((y - g.pad) / (g.slot + g.gap));
      if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return true;
      const slots = inventorySlots(ctx.runtime.project, ctx.runtime.items.list(p.listVar || null));
      const s = slots[cy * g.cols + cx];
      const cur = ctx.runtime.items.selected;
      ctx.runtime.items.select(s && (!cur || cur.toLowerCase() !== s.name.toLowerCase()) ? s.name : null);
      return true;
    },
    draw(rc, _l, p) {
      const g = inventoryGeometry(p);
      const ctx = rc.ctx as CanvasRenderingContext2D;
      roundRect(ctx, 0, 0, g.width, g.height, num(p.radius, 12));
      ctx.fillStyle = p.background || 'transparent';
      ctx.fill();
      const slots = inventorySlots(rc.project, inventoryList(rc.view, p));
      const selected: string | null = rc.view?.items?.selected?.() ?? null;
      for (let i = 0; i < g.cols * g.rows; i++) {
        const x = g.pad + (i % g.cols) * (g.slot + g.gap), y = g.pad + Math.floor(i / g.cols) * (g.slot + g.gap);
        roundRect(ctx, x, y, g.slot, g.slot, Math.min(num(p.radius, 12), g.slot / 4));
        ctx.fillStyle = p.slotColor || 'rgba(255,255,255,0.08)';
        ctx.fill();
        const s = slots[i];
        if (!s) continue;
        if (selected && selected.toLowerCase() === s.name.toLowerCase()) { ctx.strokeStyle = p.selectedColor || '#ffd36b'; ctx.lineWidth = 3; ctx.stroke(); }
        const img = s.assetId ? imgOf(rc, s.assetId) : null;
        const inner = g.slot * 0.78, off = (g.slot - inner) / 2;
        if (img && img.naturalWidth) {
          const k = Math.min(inner / img.naturalWidth, inner / img.naturalHeight);
          const w = img.naturalWidth * k, h = img.naturalHeight * k;
          ctx.drawImage(img, x + (g.slot - w) / 2, y + (g.slot - h) / 2 - (p.showNames ? g.slot * 0.08 : 0), w, h);
        } else {
          ctx.fillStyle = p.textColor || '#fff';
          ctx.font = `600 ${Math.max(10, g.slot * 0.16)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.name, x + g.slot / 2, y + g.slot / 2, inner);
        }
        ctx.textAlign = 'center';
        if (p.showNames && img) {
          ctx.fillStyle = p.textColor || '#fff';
          ctx.font = `500 ${Math.max(9, g.slot * 0.13)}px system-ui, sans-serif`;
          ctx.textBaseline = 'bottom';
          ctx.fillText(s.name, x + g.slot / 2, y + g.slot - 3, g.slot - 6);
        }
        if (s.count > 1) {
          ctx.fillStyle = p.textColor || '#fff';
          ctx.font = `700 ${Math.max(10, g.slot * 0.17)}px system-ui, sans-serif`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(`×${s.count}`, x + g.slot - off / 2 - 2, y + 4);
        }
      }
    },
  });
}

export function portraitAsset(project: any, characterId: string | null, portraitId: string | null): string | null {
  const ch = project.characters.find((c: any) => c.id === characterId);
  if (!ch) return null;
  const p = ch.portraits.find((x: any) => x.id === portraitId) || ch.portraits[0];
  return p?.assetId || null;
}

/* ------------------------------------------------------------------ */
/* Media instances                                                       */
/* ------------------------------------------------------------------ */

export interface LayerRuntime {
  assets: any;
  audio: any;
  mode: 'edit' | 'play';
  emit(event: { type: string; [k: string]: any }): void;
  requestRender(): void;
}

function createMediaInstance(layer: Layer, rt: LayerRuntime, kind: 'video' | 'audio') {
  const p = layer.props;
  const url = rt.assets.url(p.assetId);
  const category: AudioCategory = kind === 'video' ? 'sfx' : (p.category || 'bgm');
  const useMusicChannel = kind === 'audio' && category === 'bgm' && p.persist !== false && rt.mode === 'play';
  let el: HTMLMediaElement | null = null;
  let track: { setBase(v: number): void; untrack(): void } | null = null;
  let started = false;
  let editLast = -1;
  /** 2.3: volume of the timeline clip that is playing (clip volume × fades). */
  let clipGain = 1;
  /** 2.3.1: a video edit playing (from a "play" block). */
  let edit: { e: MediaEdit; t: number; len: number; clip: string | null; paused: boolean; blank: boolean; sounds: Map<string, { el: HTMLAudioElement; tr: { setBase(v: number): void; untrack(): void } }> } | null = null;
  const assetLen = (id: string) => { const d = Number(rt.assets.asset?.(id)?.meta?.duration); return d > 0 ? d : undefined; };
  const stopEditSounds = () => { if (!edit) return; for (const x of edit.sounds.values()) { x.el.pause(); x.el.removeAttribute('src'); x.tr.untrack(); } edit.sounds.clear(); };
  const endEdit = (restore = true) => {
    if (!edit) return;
    stopEditSounds();
    edit = null;
    clipGain = 1;
    if (el && restore && url && el.src !== url) { el.pause(); el.src = url; }
  };
  /** Advance the edit and make the video and its sounds follow it. */
  const stepEdit = (dt: number) => {
    if (!edit || !el) return;
    if (!edit.paused) edit.t += dt;
    if (edit.t >= edit.len) { endEdit(); el.pause(); rt.emit({ type: 'media.ended', layerId: layer.id }); return; }
    const st = editStateAt(edit.e, edit.t, assetLen);
    edit.blank = !st.video;
    if (st.video) {
      const v = st.video;
      const src = rt.assets.url(v.clip.assetId);
      if (edit.clip !== v.clip.id) {
        edit.clip = v.clip.id;
        if (src && el.src !== src) { el.src = src; }
        const seek = () => { try { el!.currentTime = v.local; } catch { /* not seekable yet */ } };
        if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
      } else if (!el.seeking && el.readyState >= 1 && Math.abs(el.currentTime - v.local) > 0.35) { try { el.currentTime = v.local; } catch { /* ignore */ } }
      try { el.playbackRate = v.speed; } catch { /* ignore */ }
      clipGain = v.gain;
      if (edit.paused) el.pause(); else if (el.paused) el.play().catch(() => {});
    } else { edit.clip = null; if (!el.paused) el.pause(); }
    const want = new Set(st.sounds.map((x) => x.clip.id));
    for (const [id, x] of edit.sounds) if (!want.has(id)) { x.el.pause(); x.tr.untrack(); edit.sounds.delete(id); }
    for (const snd of st.sounds) {
      let x = edit.sounds.get(snd.clip.id);
      if (!x) {
        const u = rt.assets.url(snd.clip.assetId);
        if (!u || typeof Audio === 'undefined') continue;
        const a = new Audio(u);
        a.preload = 'auto';
        const seek = () => { try { a.currentTime = snd.local; } catch { /* ignore */ } };
        if (a.readyState >= 1) seek(); else a.addEventListener('loadedmetadata', seek, { once: true });
        x = { el: a, tr: rt.audio.track(a, snd.bus, 1) };
        edit.sounds.set(snd.clip.id, x);
        if (!edit.paused) a.play().catch(() => {});
      }
      try { x.el.playbackRate = snd.speed; } catch { /* ignore */ }
      x.tr.setBase(Math.max(0, Math.min(1, snd.gain)));
      if (edit.paused) x.el.pause(); else if (x.el.paused && !x.el.ended) x.el.play().catch(() => {});
    }
  };
  if (url && !useMusicChannel) {
    el = kind === 'video' ? document.createElement('video') : new Audio();
    el.preload = 'auto';
    el.src = url;
    el.loop = !!p.loop;
    if (kind === 'video') { (el as HTMLVideoElement).playsInline = true; el.muted = !!p.muted || rt.mode === 'edit'; el.crossOrigin = 'anonymous'; }
    el.addEventListener('ended', () => { if (!edit) rt.emit({ type: 'media.ended', layerId: layer.id }); });
    el.addEventListener('loadeddata', () => rt.requestRender());
    // Browsers may not decode a frame until playback or a seek; in the editor, seek so the first frame shows.
    if (kind === 'video' && rt.mode === 'edit') el.addEventListener('loadedmetadata', () => { try { if (el && el.readyState < 2) el.currentTime = 0.001; } catch { /* ignore */ } });
    el.addEventListener('seeked', () => rt.requestRender());
    track = rt.audio.track(el, category, num(p.volume, 1));
  }
  const inst = {
    element: el,
    play(offset = 0, rate = 1) {
      started = true;
      if (edit) { if (edit.paused) { edit.paused = false; return; } endEdit(); }
      if (useMusicChannel) { if (p.assetId) rt.audio.playMusic(p.assetId, num(p.volume, 1), p.loop !== false); return; }
      if (!el) return;
      try { el.playbackRate = rate > 0 ? rate : 1; } catch { /* ignore */ }
      try { if (offset) el.currentTime = offset; } catch { /* not seekable yet */ }
      el.play().catch(() => {});
    },
    clipGain(g: number) { clipGain = Math.max(0, g); },
    /** 2.3.1: play an edit (cut video clips and sound tracks). */
    playEdit(e: MediaEdit) {
      if (kind !== 'video' || !el || !hasEdit(e)) { this.play(); return; }
      endEdit(false);
      started = true;
      edit = { e, t: 0, len: editLength(e, assetLen), clip: null, paused: false, blank: false, sounds: new Map() };
      stepEdit(0);
    },
    pause() {
      if (edit) { edit.paused = true; stepEdit(0); return; }
      if (useMusicChannel) { if (rt.audio.musicAssetId === p.assetId) rt.audio.pauseMusic(); return; }
      el?.pause();
    },
    /** Still sounding (continues on the next page)? */
    isPlaying() {
      if (edit) return !edit.paused;
      if (useMusicChannel) return started && rt.audio.musicAssetId === p.assetId && rt.audio.musicPlaying;
      return !!el && started && !el.paused && !el.ended;
    },
    stop() {
      if (edit) endEdit();
      if (useMusicChannel) { rt.audio.stopMusic(); return; }
      if (!el) return;
      el.pause();
      try { el.currentTime = 0; } catch { /* ignore */ }
    },
    seek(s: number) { if (el) try { el.currentTime = s; } catch { /* ignore */ } },
    update(dt: number, props: Record<string, any>, time: number) {
      if (edit && rt.mode === 'play') stepEdit(dt);
      if (track) track.setBase(Math.min(1, num(props.volume, 1) * clipGain));
      if (rt.mode === 'edit' && el && kind === 'video' && el.readyState >= 1) {
        // Editor: follow the playhead. While time runs forward smoothly let the element play
        // (correcting large drift only); when the playhead jumps or stops, pause and seek.
        const d = el.duration || 0;
        const target = Math.max(0, time);
        const t = d ? (props.loop ? target % d : Math.min(target, d - 0.05)) : 0;
        const delta = time - editLast;
        editLast = time;
        const running = delta > 0 && delta < 0.25 && (!d || props.loop || target < d);
        if (running) {
          if (el.paused) el.play().catch(() => {});
          if (!el.seeking && Math.abs(el.currentTime - t) > 0.6) try { el.currentTime = t; } catch { /* ignore */ }
        } else {
          if (!el.paused) el.pause();
          // readyState < 2: no frame decoded yet — a seek makes the browser decode one.
          if (!el.seeking && (Math.abs(el.currentTime - t) > 0.04 || el.readyState < 2)) try { el.currentTime = Math.max(0.001, t); } catch { /* ignore */ }
        }
      }
    },
    draw(rc: RenderContext, props: Record<string, any>) {
      if (kind !== 'video') return;
      const def = rc.engine.layerTypes.get('core.video')!;
      const s = def.size!(layer, props, rc);
      const v = el as HTMLVideoElement | null;
      if (edit?.blank) return; // a gap in the edit: nothing on screen
      if (v && v.readyState >= 2) rc.ctx.drawImage(v, 0, 0, s.width, s.height);
      else drawPlaceholder(rc.ctx, s.width, s.height, p.assetId ? (url ? '▶ Video' : 'Missing video') : 'Video', !url && !!p.assetId);
    },
    dispose() {
      endEdit(false);
      track?.untrack();
      if (useMusicChannel) { if (p.persist === false || !started) return; return; }
      if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
    },
    get persistsMusic() { return useMusicChannel; },
  };
  return inst;
}

/* ------------------------------------------------------------------ */
/* Particles                                                             */
/* ------------------------------------------------------------------ */

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createParticles(layer: Layer) {
  let seed = 0;
  for (const ch of layer.id) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rand = mulberry(seed);
  const parts: { x: number; y: number; z: number; ph: number }[] = [];
  let time = 0;
  return {
    update(_dt: number, p: Record<string, any>, t: number) {
      time = t;
      const n = Math.max(0, Math.min(2000, Math.floor(num(p.count, 100))));
      while (parts.length < n) parts.push({ x: rand(), y: rand(), z: 0.4 + rand() * 0.6, ph: rand() * Math.PI * 2 });
      if (parts.length > n) parts.length = n;
    },
    draw(rc: RenderContext, p: Record<string, any>) {
      const ctx = rc.ctx;
      const w = num(p.width, 1280), h = num(p.height, 720);
      const speed = num(p.speed, 1), size = num(p.size, 4), wind = num(p.wind, 0);
      const c = parseColor(p.color);
      const kind = p.kind || 'snow';
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      for (const q of parts) {
        const fall = kind === 'rain' ? 1.4 : kind === 'sparkle' || kind === 'dust' ? 0.05 : 0.12;
        const yy = ((q.y + time * speed * fall * q.z) % 1 + 1) % 1;
        const sway = kind === 'rain' ? 0 : Math.sin(time * 1.3 + q.ph) * 0.01;
        const xx = (((q.x + time * wind * 0.05 * q.z + sway) % 1) + 1) % 1;
        const x = xx * w, y = yy * h;
        const s = size * q.z;
        let alpha = c.a * q.z;
        if (kind === 'sparkle') alpha *= 0.5 + 0.5 * Math.sin(time * 4 + q.ph * 3);
        ctx.fillStyle = colorToString({ ...c, a: Math.max(0, alpha) });
        ctx.strokeStyle = ctx.fillStyle;
        if (kind === 'rain') { ctx.lineWidth = Math.max(1, s / 3); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + wind * 4, y + s * 5); ctx.stroke(); }
        else if (kind === 'petals') { ctx.save(); ctx.translate(x, y); ctx.rotate(time * q.z + q.ph); ctx.beginPath(); ctx.ellipse(0, 0, s * 1.4, s * 0.7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        else { ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
    },
  };
}

/* Detection regions (hotspots) ------------------------------------------------ */

/** Polygon corners in pixels (points are stored as fractions of the region's size). */
export function regionPoints(p: Record<string, any>, w: number, h: number): [number, number][] {
  const pts = Array.isArray(p.points) ? p.points : [];
  return pts.filter((q: any) => Array.isArray(q) && q.length >= 2).map((q: any) => [num(q[0], 0) * w, num(q[1], 0) * h]);
}

export function regionPath(ctx: CanvasRenderingContext2D, p: Record<string, any>, w: number, h: number): void {
  ctx.beginPath();
  if (p.shape === 'ellipse') ctx.ellipse(w / 2, h / 2, Math.max(0.5, w / 2 - 1), Math.max(0.5, h / 2 - 1), 0, 0, Math.PI * 2);
  else if (p.shape === 'polygon') {
    const pts = regionPoints(p, w, h);
    if (pts.length < 3) { ctx.rect(1, 1, w - 2, h - 2); return; }
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  } else ctx.rect(1, 1, w - 2, h - 2);
}

/** Is the local point (0..w, 0..h) inside the region's shape? */
export function regionContains(p: Record<string, any>, x: number, y: number, w: number, h: number): boolean {
  if (p.shape === 'ellipse') {
    const rx = w / 2, ry = h / 2;
    if (rx <= 0 || ry <= 0) return false;
    const dx = (x - rx) / rx, dy = (y - ry) / ry;
    return dx * dx + dy * dy <= 1;
  }
  if (p.shape === 'polygon') {
    const pts = regionPoints(p, w, h);
    if (pts.length < 3) return true;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }
  return x >= 0 && y >= 0 && x <= w && y <= h;
}

