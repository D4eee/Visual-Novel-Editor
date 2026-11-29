/**
 * Text box element (core.textbox): a box in one of many shapes (plain, speech or thought
 * bubble, shout, caption, note paper, chat message, ribbon…) whose text wraps to its size.
 *
 * Steps: a text box can hold a list of steps. Each click on the box (or a timer) shows the
 * next one. Every step has its own text, speaker, color, entry effect and speed, an image
 * shown on the left or right (a portrait), a message it sends when it appears (interactions
 * listen to it) and an optional sound. "Append" mode keeps earlier steps on screen (NVL).
 */
import type { Engine, LayerTypeDef, PropDef } from '@vne/core';
import { num } from '../math';
import { parseRich, layoutRich, drawRich, interpolateVars, countChars, type TextStyle, type CharFx } from '../text';
import { measureCtx } from '../render';
import { resolveFontFamily } from '../assets';

export interface TextStep {
  id: string;
  text: string;
  speaker?: string;
  color?: string;
  /** none, typewriter, fade, slide, pop, wave, shake (default: the box's stepEffect). */
  effect?: string;
  /** Characters per second (default: the box's typeSpeed). */
  speed?: number;
  /** Image beside the text. Absent: keep the previous step's; assetId null: no image. */
  image?: { assetId: string | null; side?: 'left' | 'right' };
  /** Message sent when the step appears ("when I receive" interactions react to it). */
  event?: string;
  /** Sound played when the step appears. */
  sound?: string | null;
}

export const BOX_SHAPES = ['rounded', 'rect', 'pill', 'ellipse', 'bubble', 'thought', 'shout', 'caption', 'paper', 'chat', 'ribbon', 'none'];
export const STEP_EFFECTS = ['none', 'typewriter', 'fade', 'slide', 'pop', 'wave', 'shake'];
const CHAR_FADE = 0.28;

const opts = (list: string[], prefix: string) => list.map((v) => ({ value: v, label: `${prefix}.${v}` }));

export function textboxProps(transform: PropDef[]): PropDef[] {
  return [
    ...transform,
    { key: 'text', type: 'text', label: 'prop.text', default: 'Type here. The text wraps to the size of the box.', translatable: true },
    { key: 'speaker', type: 'string', label: 'prop.speaker', default: '', translatable: true, description: 'prop.tbSpeaker.desc' },
    // Steps
    { key: 'steps', type: 'textSteps', label: 'prop.steps', default: [], group: 'steps', description: 'prop.steps.desc' },
    { key: 'step', type: 'number', label: 'prop.step', default: 0, min: 0, step: 1, animatable: true, clock: true, group: 'steps', description: 'prop.step.desc' },
    { key: 'stepMode', type: 'select', label: 'prop.stepMode', default: 'replace', options: opts(['replace', 'append'], 'stepMode'), group: 'steps' },
    { key: 'advance', type: 'select', label: 'prop.advance', default: 'click', options: opts(['click', 'auto', 'none'], 'advance'), group: 'steps', description: 'prop.advance.desc' },
    { key: 'autoDelay', type: 'number', label: 'prop.autoDelay', default: 1.5, min: 0, step: 0.1, unit: 's', group: 'steps' },
    { key: 'endAction', type: 'select', label: 'prop.endAction', default: 'stay', options: opts(['stay', 'hide', 'loop'], 'endAction'), group: 'steps' },
    { key: 'stepEffect', type: 'select', label: 'prop.stepEffect', default: 'typewriter', options: opts(STEP_EFFECTS, 'textFx'), group: 'steps' },
    { key: 'typeSpeed', type: 'number', label: 'prop.typeSpeed', default: 40, min: 1, step: 5, unit: '/s', group: 'steps' },
    { key: 'imageMode', type: 'select', label: 'prop.imageMode', default: 'inside', options: opts(['inside', 'outside'], 'imageMode'), group: 'steps' },
    { key: 'imageHeight', type: 'number', label: 'prop.imageHeight', default: 0, min: 0, unit: 'px', group: 'steps', description: 'prop.imageHeight.desc' },
    { key: 'showNext', type: 'boolean', label: 'prop.showNext', default: true, group: 'steps' },
    // Size
    { key: 'width', type: 'number', label: 'prop.width', default: 560, min: 10, unit: 'px', animatable: true, group: 'size' },
    { key: 'height', type: 'number', label: 'prop.height', default: 220, min: 10, unit: 'px', animatable: true, group: 'size' },
    { key: 'padding', type: 'number', label: 'prop.padding', default: 20, min: 0, unit: 'px', animatable: true, group: 'size' },
    { key: 'overflow', type: 'select', label: 'prop.overflow', default: 'clip', options: [{ value: 'clip', label: 'overflow.clip' }, { value: 'shrink', label: 'overflow.shrink' }, { value: 'visible', label: 'overflow.visible' }], group: 'size', description: 'prop.overflow.desc' },
    // Text
    { key: 'fontFamily', type: 'font', label: 'prop.font', default: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif', group: 'text' },
    { key: 'fontSize', type: 'number', label: 'prop.fontSize', default: 30, min: 4, unit: 'px', animatable: true, group: 'text' },
    { key: 'fontWeight', type: 'select', label: 'prop.fontWeight', default: 'normal', options: [{ value: 'normal', label: 'weight.normal' }, { value: '600', label: 'weight.semibold' }, { value: 'bold', label: 'weight.bold' }], group: 'text' },
    { key: 'italic', type: 'boolean', label: 'prop.italic', default: false, group: 'text' },
    { key: 'color', type: 'color', label: 'prop.color', default: '#ffffff', animatable: true, group: 'text' },
    { key: 'align', type: 'select', label: 'prop.align', default: 'left', options: [{ value: 'left', label: 'align.left' }, { value: 'center', label: 'align.center' }, { value: 'right', label: 'align.right' }], group: 'text' },
    { key: 'verticalAlign', type: 'select', label: 'prop.verticalAlign', default: 'top', options: [{ value: 'top', label: 'valign.top' }, { value: 'middle', label: 'valign.middle' }, { value: 'bottom', label: 'valign.bottom' }], group: 'text' },
    { key: 'lineHeight', type: 'number', label: 'prop.lineHeight', default: 1.45, step: 0.05, group: 'text' },
    { key: 'letterSpacing', type: 'number', label: 'prop.letterSpacing', default: 0, step: 0.5, animatable: true, group: 'text' },
    { key: 'reveal', type: 'number', label: 'prop.reveal', default: 1, min: 0, max: 1, step: 0.01, animatable: true, group: 'text', description: 'prop.reveal.desc' },
    { key: 'nameColor', type: 'color', label: 'prop.nameColor', default: '#ffcf6b', animatable: true, group: 'text' },
    { key: 'nameSize', type: 'number', label: 'prop.nameSize', default: 0, min: 0, unit: 'px', group: 'text', description: 'prop.nameSize.desc' },
    // Box
    { key: 'boxShape', type: 'select', label: 'prop.boxShape', default: 'rounded', options: opts(BOX_SHAPES, 'boxShape'), group: 'style' },
    { key: 'fill', type: 'color', label: 'prop.boxFill', default: 'rgba(16,18,30,0.78)', animatable: true, group: 'style' },
    { key: 'gradient', type: 'select', label: 'prop.gradient', default: 'none', options: [{ value: 'none', label: 'gradient.none' }, { value: 'linear', label: 'gradient.linear' }], group: 'style' },
    { key: 'fill2', type: 'color', label: 'prop.fill2', default: 'rgba(40,30,70,0.9)', animatable: true, group: 'style' },
    { key: 'stroke', type: 'color', label: 'prop.stroke', default: 'rgba(255,255,255,0.25)', animatable: true, group: 'style' },
    { key: 'strokeWidth', type: 'number', label: 'prop.strokeWidth', default: 1, min: 0, animatable: true, group: 'style' },
    { key: 'radius', type: 'number', label: 'prop.radius', default: 14, min: 0, animatable: true, group: 'style' },
    { key: 'accent', type: 'color', label: 'prop.accent', default: '#ff6f9f', animatable: true, group: 'style', description: 'prop.accent.desc' },
    { key: 'tailSide', type: 'select', label: 'prop.tailSide', default: 'bottom', options: [{ value: 'bottom', label: 'side.bottom' }, { value: 'top', label: 'side.top' }, { value: 'left', label: 'side.left' }, { value: 'right', label: 'side.right' }], group: 'style' },
    { key: 'tailPos', type: 'number', label: 'prop.tailPos', default: 0.25, min: 0, max: 1, step: 0.01, animatable: true, group: 'style' },
    { key: 'tailSize', type: 'number', label: 'prop.tailSize', default: 28, min: 0, unit: 'px', animatable: true, group: 'style' },
    { key: 'textStrokeColor', type: 'color', label: 'prop.strokeColor', default: '#000000', animatable: true, group: 'style' },
    { key: 'textStrokeWidth', type: 'number', label: 'prop.textStrokeWidth', default: 0, min: 0, animatable: true, group: 'style' },
    { key: 'shadowColor', type: 'color', label: 'prop.shadowColor', default: 'rgba(0,0,0,0.6)', animatable: true, group: 'style' },
    { key: 'shadowBlur', type: 'number', label: 'prop.shadowBlur', default: 0, min: 0, animatable: true, group: 'style' },
    { key: 'boxShadowBlur', type: 'number', label: 'prop.boxShadowBlur', default: 0, min: 0, animatable: true, group: 'style' },
  ];
}

/* ------------------------------------------------------------------ steps */

export function stepsOf(p: Record<string, any>): TextStep[] {
  return Array.isArray(p.steps) ? (p.steps as TextStep[]).filter((s) => s && typeof s === 'object') : [];
}

export function stepIndex(p: Record<string, any>, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.round(num(p.step, 0))));
}

/** The image a step shows: its own, or the latest one before it. */
function stepImage(steps: TextStep[], idx: number): { assetId: string; side: 'left' | 'right' } | null {
  for (let i = idx; i >= 0; i--) {
    const im = steps[i]?.image;
    if (im === undefined) continue;
    return im && im.assetId ? { assetId: im.assetId, side: im.side === 'right' ? 'right' : 'left' } : null;
  }
  return null;
}

function stepSpeaker(steps: TextStep[], idx: number, fallback: string): string {
  const s = steps[idx]?.speaker;
  return s === undefined ? fallback : s;
}

/** Seconds a step takes to appear fully. */
export function stepDuration(p: Record<string, any>, step: TextStep | undefined, chars: number): number {
  const fx = step?.effect || p.stepEffect || 'typewriter';
  if (fx === 'none' || chars <= 0) return 0;
  const speed = Math.max(1, num(step?.speed, 0) || num(p.typeSpeed, 40));
  return (chars - 1) / speed + (fx === 'typewriter' || fx === 'wave' || fx === 'shake' ? 0 : CHAR_FADE);
}

function charFx(effect: string, t: number, speed: number, offset: number, size: number, time: number): CharFx {
  return (i, _ch) => {
    if (i < offset) return {};
    const k = i - offset;
    const start = k / speed;
    if (effect === 'none') return {};
    const u = Math.max(0, Math.min(1, (t - start) / CHAR_FADE));
    switch (effect) {
      case 'typewriter': return t >= start ? {} : null;
      case 'fade': return { alpha: u };
      case 'slide': { const e = 1 - Math.pow(1 - u, 3); return { alpha: u, dy: (1 - e) * size * 0.7 }; }
      case 'pop': { const c = 2.2; const e = u >= 1 ? 1 : 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); return { alpha: Math.min(1, u * 3), scale: Math.max(0.01, e) }; }
      case 'wave': return t >= start ? { dy: Math.sin(time * 6 + k * 0.55) * size * 0.12 } : null;
      case 'shake': return t >= start ? { dx: (Math.random() - 0.5) * size * 0.1, dy: (Math.random() - 0.5) * size * 0.1 } : null;
      default: return {};
    }
  };
}

/* ------------------------------------------------------------------ layout */

function lookup(view: any) {
  return (name: string) => {
    const v = view?.project?.variables?.find((x: any) => x.name === name);
    if (!v || !view.vars) return undefined;
    const val = view.vars.get(v.id);
    return val === undefined ? undefined : Array.isArray(val) ? val.join(', ') : String(val);
  };
}

const escapeTags = (s: string) => s.replace(/\[/g, '［');

/** What the box shows now: text (with markup), the animated part and the image. */
function content(rc: any, p: Record<string, any>) {
  const steps = stepsOf(p);
  const vars = lookup(rc.view || rc);
  if (!steps.length) {
    return { text: interpolateVars(String(p.text ?? ''), vars), speaker: String(p.speaker || ''), image: null as ReturnType<typeof stepImage>, effect: 'none', offset: 0, t: Infinity, speed: 40, idx: -1, n: 0 };
  }
  const idx = stepIndex(p, steps.length);
  const cur = steps[idx];
  const effect = cur.effect || p.stepEffect || 'typewriter';
  const speed = Math.max(1, num(cur.speed, 0) || num(p.typeSpeed, 40));
  // Time since this step appeared: the game counts it; on the timeline the key tells it.
  const t = typeof p._stepT === 'number' ? p._stepT : typeof p.stepSince === 'number' ? p.stepSince : Infinity;
  const fallback = String(p.speaker || '');
  const piece = (s: TextStep, i: number) => {
    const body = interpolateVars(String(s.text ?? ''), vars);
    const colored = s.color ? `[color=${s.color}]${body}[/color]` : body;
    // In append mode earlier speakers stay in front of their lines.
    const who = p.stepMode === 'append' ? stepSpeaker(steps, i, fallback) : '';
    return who ? `[b][color=${p.nameColor || '#ffcf6b'}]${escapeTags(who)}[/color][/b]  ${colored}` : colored;
  };
  let text: string;
  let offset = 0;
  if (p.stepMode === 'append') {
    const before = steps.slice(0, idx).map(piece);
    const prefix = before.length ? `${before.join('\n')}\n` : '';
    offset = countChars(parseRich(prefix));
    text = prefix + piece(cur, idx);
  } else text = piece(cur, idx);
  return { text, speaker: p.stepMode === 'append' ? '' : stepSpeaker(steps, idx, fallback), image: stepImage(steps, idx), effect, offset, t, speed, idx, n: steps.length };
}

export function textboxLayout(rc: any, p: Record<string, any>) {
  const ctx: CanvasRenderingContext2D = measureCtx();
  const w = num(p.width, 560), h = num(p.height, 220);
  const pad = Math.max(0, Math.min(num(p.padding, 0), w / 2 - 1, h / 2 - 1));
  const c = content(rc, p);
  // The image takes a column inside the box (outside: it stands on the box).
  let imgW = 0;
  if (c.image && p.imageMode !== 'outside') {
    const a = rc.assets?.asset?.(c.image.assetId);
    const ih = num(p.imageHeight, 0) || Math.max(10, h - pad * 2);
    const ratio = a?.meta?.width && a?.meta?.height ? Number(a.meta.width) / Number(a.meta.height) : 0.75;
    imgW = Math.min(w * 0.45, ih * ratio) + pad * 0.6;
  }
  const shape = p.boxShape || 'rounded';
  const insetX = shape === 'ellipse' || shape === 'thought' || shape === 'shout' ? w * 0.1 : shape === 'caption' ? 10 : shape === 'ribbon' ? h * 0.35 : 0;
  const insetY = shape === 'ellipse' || shape === 'thought' || shape === 'shout' ? h * 0.12 : 0;
  const nameSize = c.speaker ? num(p.nameSize, 0) || num(p.fontSize, 30) * 0.82 : 0;
  const nameH = nameSize ? nameSize * 1.3 + 4 : 0;
  const inner = Math.max(1, w - pad * 2 - imgW - insetX * 2), innerH = Math.max(1, h - pad * 2 - nameH - insetY * 2);
  let style: TextStyle = {
    fontFamily: resolveFontFamily(rc.project, p.fontFamily), fontSize: num(p.fontSize, 30), fontWeight: p.fontWeight || 'normal', italic: !!p.italic,
    color: p.color || '#ffffff', lineHeight: num(p.lineHeight, 1.45), letterSpacing: num(p.letterSpacing, 0), align: p.align || 'left',
  };
  const tokens = parseRich(c.text);
  let full = layoutRich(ctx, tokens, style, inner);
  if (p.overflow === 'shrink') {
    for (let i = 0; i < 24 && full.height > innerH && style.fontSize > 6; i++) {
      style = { ...style, fontSize: Math.max(6, style.fontSize * 0.92) };
      full = layoutRich(ctx, tokens, style, inner);
    }
  }
  const total = countChars(tokens);
  const reveal = p.reveal === undefined ? 1 : Math.max(0, Math.min(1, num(p.reveal, 1)));
  const shown = reveal >= 1 ? full : layoutRich(ctx, tokens, style, inner, Math.floor(total * reveal));
  // Append mode: when the text outgrows the box, the newest lines stay in view.
  let scroll = 0;
  if (p.stepMode === 'append' && c.n && full.height > innerH && p.overflow !== 'visible') scroll = full.height - innerH;
  const free = innerH - full.height;
  const y = pad + insetY + nameH + (scroll ? -scroll : p.verticalAlign === 'middle' ? Math.max(0, free / 2) : p.verticalAlign === 'bottom' ? Math.max(0, free) : 0);
  const textX = pad + insetX + (c.image?.side === 'left' && imgW ? imgW : 0);
  return { style, full, shown, pad, inner, y, x: textX, w, h, imgW, nameH, nameSize, content: c, total };
}

/* ------------------------------------------------------------------ box shapes */

function boxPath(ctx: CanvasRenderingContext2D, w: number, h: number, r: number, tail: { side: string; pos: number; size: number } | null): void {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const base = tail ? Math.min(tail.size * 1.1, (tail.side === 'left' || tail.side === 'right' ? h : w) - r * 2 - 2) : 0;
  const along = (len: number) => Math.max(r + base / 2, Math.min(len - r - base / 2, (tail?.pos ?? 0.5) * len));
  const has = (s: string) => !!tail && tail.size > 0 && base > 2 && tail.side === s;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  if (has('top')) { const c = along(w); ctx.lineTo(c - base / 2, 0); ctx.lineTo(c - base * 0.15, -tail!.size); ctx.lineTo(c + base / 2, 0); }
  ctx.lineTo(w - r, 0); ctx.arcTo(w, 0, w, r, r);
  if (has('right')) { const c = along(h); ctx.lineTo(w, c - base / 2); ctx.lineTo(w + tail!.size, c + base * 0.15); ctx.lineTo(w, c + base / 2); }
  ctx.lineTo(w, h - r); ctx.arcTo(w, h, w - r, h, r);
  if (has('bottom')) { const c = along(w); ctx.lineTo(c + base / 2, h); ctx.lineTo(c - base * 0.15, h + tail!.size); ctx.lineTo(c - base / 2, h); }
  ctx.lineTo(r, h); ctx.arcTo(0, h, 0, h - r, r);
  if (has('left')) { const c = along(h); ctx.lineTo(0, c + base / 2); ctx.lineTo(-tail!.size, c - base * 0.15); ctx.lineTo(0, c - base / 2); }
  ctx.lineTo(0, r); ctx.arcTo(0, 0, r, 0, r);
  ctx.closePath();
}

/** A cloud: bumps along an ellipse. */
function cloudPath(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const n = Math.max(8, Math.round((w + h) / 70));
  const cx = w / 2, cy = h / 2, rx = w / 2 * 0.92, ry = h / 2 * 0.88;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    if (i === 0) { ctx.moveTo(x, y); continue; }
    const m = ((i - 0.5) / n) * Math.PI * 2;
    ctx.quadraticCurveTo(cx + Math.cos(m) * rx * 1.22, cy + Math.sin(m) * ry * 1.22, x, y);
  }
  ctx.closePath();
}

/** A jagged burst for shouting. */
function burstPath(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const n = Math.max(12, Math.round((w + h) / 45));
  const cx = w / 2, cy = h / 2;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    // Deterministic irregular spikes.
    const j = Math.sin(i * 12.9898) * 43758.5453;
    const jitter = (j - Math.floor(j)) * 0.12;
    const k = i % 2 === 0 ? 0.62 + jitter : 0.5 - jitter * 0.4;
    const x = cx + Math.cos(a) * w * k * (i % 2 === 0 ? 1.02 : 1), y = cy + Math.sin(a) * h * k * (i % 2 === 0 ? 1.08 : 1);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawBox(ctx: CanvasRenderingContext2D, w: number, h: number, p: Record<string, any>): void {
  const shape = p.boxShape || 'rounded';
  if (shape === 'none') return;
  const paint = (): void => {
    if (p.gradient === 'linear') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, p.fill || 'transparent');
      g.addColorStop(1, p.fill2 || p.fill || 'transparent');
      ctx.fillStyle = g;
    } else ctx.fillStyle = p.fill || 'transparent';
    ctx.fill();
  };
  const outline = (): void => {
    const sw = num(p.strokeWidth, 0);
    if (sw <= 0 || !p.stroke) return;
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = sw; ctx.strokeStyle = p.stroke; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  };
  ctx.save();
  if (num(p.boxShadowBlur) > 0) { ctx.shadowColor = p.shadowColor || 'rgba(0,0,0,.5)'; ctx.shadowBlur = num(p.boxShadowBlur); ctx.shadowOffsetY = num(p.boxShadowBlur) / 4; }
  const r = num(p.radius, 14);
  const tail = { side: p.tailSide || 'bottom', pos: num(p.tailPos, 0.25), size: num(p.tailSize, 28) };
  const accent = p.accent || '#ff6f9f';
  switch (shape) {
    case 'ellipse': ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); paint(); outline(); break;
    case 'thought': {
      cloudPath(ctx, w, h); paint(); outline();
      const dir = tail.side;
      const start = dir === 'left' || dir === 'right' ? { x: dir === 'left' ? w * 0.04 : w * 0.96, y: tail.pos * h } : { x: tail.pos * w, y: dir === 'top' ? h * 0.04 : h * 0.96 };
      const st = { x: dir === 'left' ? -1 : dir === 'right' ? 1 : 0, y: dir === 'top' ? -1 : dir === 'bottom' ? 1 : 0 };
      const s = Math.max(6, tail.size);
      for (const [d, rr] of [[0.7, 0.34], [1.35, 0.22], [1.85, 0.13]]) { ctx.beginPath(); ctx.arc(start.x + st.x * s * d, start.y + st.y * s * d, s * rr, 0, Math.PI * 2); paint(); outline(); }
      break;
    }
    case 'shout': burstPath(ctx, w, h); paint(); outline(); break;
    case 'caption': {
      boxPath(ctx, w, h, Math.min(r, 6), null); paint(); outline();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = accent; ctx.fillRect(0, 0, Math.max(4, Math.min(10, w * 0.02)), h);
      break;
    }
    case 'paper': {
      const fold = Math.min(w, h) * 0.16;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h - fold); ctx.lineTo(w - fold, h); ctx.lineTo(0, h); ctx.closePath();
      paint(); outline();
      ctx.shadowColor = 'transparent';
      // Ruled lines and the folded corner.
      ctx.save();
      ctx.globalAlpha *= 0.35;
      ctx.strokeStyle = accent; ctx.lineWidth = 1;
      const gap = Math.max(14, num(p.fontSize, 30) * num(p.lineHeight, 1.45));
      for (let y = num(p.padding, 20) + gap; y < h - 4; y += gap) { ctx.beginPath(); ctx.moveTo(8, y); ctx.lineTo(w - (y > h - fold ? fold : 8), y); ctx.stroke(); }
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(w, h - fold); ctx.lineTo(w - fold, h - fold); ctx.lineTo(w - fold, h); ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill();
      break;
    }
    case 'chat': {
      const rr = Math.min(h / 2, Math.max(r, 18));
      boxPath(ctx, w, h, rr, null); paint(); outline();
      // A small curled tail at a bottom corner.
      const left = tail.side !== 'right';
      const x0 = left ? rr * 0.4 : w - rr * 0.4;
      const s = Math.max(8, tail.size * 0.6) * (left ? -1 : 1);
      ctx.beginPath(); ctx.moveTo(x0, h - rr * 0.8); ctx.quadraticCurveTo(x0 + s * 0.2, h, x0 + s, h + Math.abs(s) * 0.25); ctx.quadraticCurveTo(x0 - s * 0.2, h + 2, x0 - s * 1.2, h - 2); ctx.closePath();
      paint();
      break;
    }
    case 'ribbon': {
      const n = Math.min(h * 0.35, w * 0.15);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w - n, h / 2); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.lineTo(n, h / 2); ctx.closePath();
      paint(); outline();
      break;
    }
    default: {
      const rr = shape === 'rect' ? 0 : shape === 'pill' ? h / 2 : r;
      boxPath(ctx, w, h, rr, shape === 'bubble' ? tail : null);
      paint(); outline();
    }
  }
  ctx.restore();
}

/** Clip to the inside of the shape (so text and images stay in the box). */
function clipBox(ctx: CanvasRenderingContext2D, w: number, h: number, p: Record<string, any>): void {
  const shape = p.boxShape || 'rounded';
  if (shape === 'none' || shape === 'shout' || shape === 'thought' || shape === 'ellipse') { ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); return; }
  const r = shape === 'rect' ? 0 : shape === 'pill' ? h / 2 : shape === 'chat' ? Math.min(h / 2, Math.max(num(p.radius, 14), 18)) : num(p.radius, 14);
  boxPath(ctx, w, h, r, null);
  ctx.clip();
}

/* ------------------------------------------------------------------ element */

export function registerTextbox(engine: Engine, reg: (d: LayerTypeDef) => void, transform: PropDef[]): void {
  const done = (state: Record<string, any>): boolean => {
    const steps = stepsOf(state);
    if (!steps.length) return true;
    const idx = stepIndex(state, steps.length);
    const chars = countChars(parseRich(String(steps[idx]?.text ?? '')));
    return (state._stepT ?? Infinity) >= stepDuration(state, steps[idx], chars);
  };
  /** Next step (or finish). Returns what happened. */
  const advance = (state: Record<string, any>, emit: (e: any) => void, layerId: string): 'typed' | 'next' | 'end' | null => {
    const steps = stepsOf(state);
    if (!steps.length) return null;
    if (!done(state)) { state._stepT = 1e6; return 'typed'; } // first click finishes the typing
    const idx = stepIndex(state, steps.length);
    if (idx < steps.length - 1) { state.step = idx + 1; return 'next'; }
    if (state._ended) return null;
    state._ended = true;
    emit({ type: 'textbox.done', layerId });
    if (state.endAction === 'loop') { state.step = 0; state._ended = false; state._shown = -1; }
    else if (state.endAction === 'hide') state._hide = true;
    return 'end';
  };

  reg({
    id: 'core.textbox', label: 'layer.textbox', icon: 'textbox', category: 'text', visual: true,
    props: textboxProps(transform),
    size: (_l, p) => ({ width: num(p.width, 560), height: num(p.height, 220) }),
    interactiveWhen: (p) => stepsOf(p).length > 0 && p.advance !== 'none' && !p._hide,
    step(state, dt, ctx) {
      const steps = stepsOf(state);
      if (!steps.length) return;
      const idx = stepIndex(state, steps.length);
      if (state._shown !== idx) {
        state._shown = idx;
        state._stepT = 0;
        state._autoT = 0;
        state._ended = false;
        const s = steps[idx];
        ctx.emit({ type: 'textbox.step', layerId: ctx.layer.id, step: idx + 1 });
        if (s.event) ctx.emit({ type: 'message', name: String(s.event) });
        if (s.sound) { try { ctx.runtime?.audio?.playSound?.(s.sound, 1, 'sfx'); } catch { /* no sound */ } }
        return;
      }
      state._stepT = (state._stepT || 0) + dt;
      if (state.advance === 'auto' && done(state)) {
        state._autoT = (state._autoT || 0) + dt;
        if (state._autoT >= num(state.autoDelay, 1.5)) { state._autoT = 0; advance(state, ctx.emit, ctx.layer.id); }
      }
    },
    pointer(layer, p, _x, _y, _size, ctx) {
      if (!stepsOf(p).length || p.advance === 'none' || p._hide) return false;
      advance(ctx.state || p, ctx.emit, layer.id);
      return true;
    },
    draw(rc, _l, p) {
      if (p._hide) return;
      const ctx = rc.ctx as CanvasRenderingContext2D;
      const L = textboxLayout(rc, p);
      const { w, h, pad } = L;
      const c = L.content;
      // A portrait standing on the box (drawn first: the box covers its lower part).
      const img = c.image ? rc.assets.image(c.image.assetId) : null;
      if (img && p.imageMode === 'outside') {
        const ih = num(p.imageHeight, 0) || h * 1.6;
        const iw = img.naturalWidth ? (ih * img.naturalWidth) / img.naturalHeight : ih * 0.75;
        const x = c.image!.side === 'right' ? w - iw - pad : pad;
        ctx.drawImage(img, x, h * 0.2 - ih, iw, ih);
      }
      drawBox(ctx, w, h, p);
      ctx.save();
      if (p.overflow !== 'visible') clipBox(ctx, w, h, p);
      if (img && p.imageMode !== 'outside') {
        const ih = num(p.imageHeight, 0) || Math.max(10, h - pad * 2);
        const iw = L.imgW - pad * 0.6;
        const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0.75;
        const dw = Math.min(iw, ih * ratio), dh = dw / ratio;
        const x = c.image!.side === 'right' ? w - pad - dw : pad;
        ctx.drawImage(img, x, h - pad - dh, dw, dh);
      }
      // Speaker name above the text.
      if (c.speaker && L.nameSize) {
        ctx.save();
        ctx.font = `bold ${L.nameSize}px ${L.style.fontFamily}`;
        ctx.textBaseline = 'top';
        ctx.fillStyle = p.nameColor || '#ffcf6b';
        ctx.textAlign = L.style.align === 'center' ? 'center' : L.style.align === 'right' ? 'right' : 'left';
        const ax = L.style.align === 'center' ? L.x + L.inner / 2 : L.style.align === 'right' ? L.x + L.inner : L.x;
        ctx.fillText(c.speaker, ax, L.y - L.nameH + 2);
        ctx.restore();
      }
      ctx.translate(L.x, L.y);
      if (num(p.shadowBlur) > 0) { ctx.shadowColor = p.shadowColor; ctx.shadowBlur = num(p.shadowBlur); ctx.shadowOffsetY = num(p.shadowBlur) / 4; }
      const animate = c.n > 0 && c.t !== Infinity && c.effect !== 'none';
      drawRich(ctx, L.shown, L.style, L.inner, rc.time, {
        stroke: p.textStrokeColor, strokeWidth: num(p.textStrokeWidth),
        charFx: animate ? charFx(c.effect, c.t, c.speed, c.offset, L.style.fontSize, rc.time) : undefined,
      });
      ctx.restore();
      // "Click for more" marker once the step has appeared.
      if (c.n > 0 && p.showNext !== false && p.advance === 'click' && (c.t === Infinity || c.t >= stepDuration(p, stepsOf(p)[c.idx], L.total - c.offset))) {
        const last = c.idx >= c.n - 1 && p.endAction !== 'loop';
        if (!last || c.t === Infinity) {
          const s = Math.max(8, L.style.fontSize * 0.36);
          const bob = Math.sin(rc.time * 5) * s * 0.25;
          ctx.save();
          ctx.fillStyle = p.nameColor || '#ffcf6b';
          ctx.globalAlpha *= last ? 0 : 0.9;
          ctx.beginPath(); ctx.moveTo(w - pad - s * 2, h - pad - s * 1.4 + bob); ctx.lineTo(w - pad, h - pad - s * 1.4 + bob); ctx.lineTo(w - pad - s, h - pad - s * 0.4 + bob); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
    },
  });
}
