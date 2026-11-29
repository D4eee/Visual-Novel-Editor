/**
 * Ready-made kinds of text box (the "Text boxes" section of the Add element menu). Each is a
 * core.textbox with its own look; ADV, NVL and chat come with steps to click through.
 */
import { newId } from '@vne/core';

export interface TextboxKind {
  id: string;
  icon: string;
  /** Properties for a stage of width W and height H, with the editor's strings. */
  props(W: number, H: number, t: (k: string, p?: any) => string): Record<string, any>;
}

const steps = (texts: { text: string; speaker?: string; effect?: string }[]) => texts.map((s) => ({ id: newId('stp'), ...s }));

export const TEXTBOX_KINDS: TextboxKind[] = [
  {
    id: 'basic', icon: 'textbox',
    props: (W, H, t) => ({ x: W / 2, y: H / 2, text: t('layer.textbox.sample') }),
  },
  {
    id: 'adv', icon: 'message',
    props: (W, H, t) => {
      const w = Math.round(W * 0.86), h = Math.round(H * 0.26);
      return {
        x: W / 2, y: H - h / 2 - Math.round(H * 0.04), width: w, height: h, padding: Math.round(h * 0.14),
        boxShape: 'rounded', radius: 18, fill: 'rgba(14,16,30,0.86)', gradient: 'linear', fill2: 'rgba(36,28,64,0.9)',
        stroke: 'rgba(255,255,255,0.35)', strokeWidth: 2, fontSize: Math.round(H * 0.034), nameColor: '#ffcf6b', boxShadowBlur: 18,
        speaker: t('tbKind.sample.speaker'), stepEffect: 'typewriter', typeSpeed: 40, imageMode: 'inside',
        steps: steps([{ text: t('tbKind.sample.adv1') }, { text: t('tbKind.sample.adv2') }, { text: t('tbKind.sample.adv3'), effect: 'wave' }]),
      };
    },
  },
  {
    id: 'nvl', icon: 'book',
    props: (W, H, t) => ({
      x: W / 2, y: H / 2, width: Math.round(W * 0.9), height: Math.round(H * 0.86), padding: Math.round(H * 0.06),
      boxShape: 'rect', fill: 'rgba(0,0,0,0.62)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, fontSize: Math.round(H * 0.032), lineHeight: 1.7,
      stepMode: 'append', stepEffect: 'fade', typeSpeed: 50,
      steps: steps([{ text: t('tbKind.sample.nvl1') }, { text: t('tbKind.sample.nvl2') }, { text: t('tbKind.sample.nvl3') }]),
    }),
  },
  {
    id: 'bubble', icon: 'quote',
    props: (W, H, t) => ({
      x: W / 2, y: H * 0.35, width: 460, height: 150, padding: 22, boxShape: 'bubble', radius: 28, fill: '#ffffff', stroke: '#1d1d2b', strokeWidth: 3,
      color: '#1d1d2b', fontSize: 28, align: 'center', verticalAlign: 'middle', tailSide: 'bottom', tailPos: 0.3, tailSize: 34, text: t('tbKind.sample.bubble'),
    }),
  },
  {
    id: 'thought', icon: 'quote',
    props: (W, H, t) => ({
      x: W / 2, y: H * 0.35, width: 460, height: 190, padding: 30, boxShape: 'thought', fill: '#f3f4ff', stroke: '#5a5f8a', strokeWidth: 2.5,
      color: '#2a2d4a', fontSize: 26, italic: true, align: 'center', verticalAlign: 'middle', tailSide: 'bottom', tailPos: 0.3, tailSize: 30, text: t('tbKind.sample.thought'),
    }),
  },
  {
    id: 'shout', icon: 'bolt',
    props: (W, H, t) => ({
      x: W / 2, y: H * 0.35, width: 520, height: 260, padding: 30, boxShape: 'shout', fill: '#ffe14d', stroke: '#1d1d2b', strokeWidth: 4,
      color: '#1d1d2b', fontSize: 44, fontWeight: 'bold', align: 'center', verticalAlign: 'middle', text: t('tbKind.sample.shout'),
      steps: steps([{ text: t('tbKind.sample.shout'), effect: 'shake' }]), stepEffect: 'pop', advance: 'none', showNext: false,
    }),
  },
  {
    id: 'caption', icon: 'type',
    props: (W, H, t) => ({
      x: Math.round(W * 0.05) + 330, y: Math.round(H * 0.1), width: 660, height: 90, padding: 22, boxShape: 'caption', radius: 4,
      fill: 'rgba(10,10,16,0.82)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, accent: '#ffcf6b', color: '#f2f2f2', fontSize: 26, italic: true, verticalAlign: 'middle',
      text: t('tbKind.sample.caption'),
    }),
  },
  {
    id: 'chat', icon: 'message',
    props: (W, H, t) => ({
      x: W / 2, y: H * 0.5, width: 420, height: 96, padding: 20, boxShape: 'chat', radius: 26, fill: '#3b82f6', stroke: 'rgba(0,0,0,0)', strokeWidth: 0,
      color: '#ffffff', fontSize: 24, verticalAlign: 'middle', tailSide: 'right', tailSize: 26, stepEffect: 'fade', typeSpeed: 60,
      steps: steps([{ text: t('tbKind.sample.chat1') }, { text: t('tbKind.sample.chat2') }]),
    }),
  },
  {
    id: 'note', icon: 'file',
    props: (W, H, t) => ({
      x: W / 2, y: H / 2, width: 420, height: 320, padding: 28, boxShape: 'paper', fill: '#fff6c9', stroke: 'rgba(120,100,40,0.35)', strokeWidth: 1,
      accent: '#7aa7d9', color: '#3a3320', fontSize: 26, lineHeight: 1.6, rotation: -2, boxShadowBlur: 14, shadowColor: 'rgba(0,0,0,0.35)',
      text: t('tbKind.sample.note'),
    }),
  },
  {
    id: 'ribbon', icon: 'bookmark',
    props: (W, H, t) => ({
      x: W / 2, y: H * 0.18, width: 640, height: 96, padding: 20, boxShape: 'ribbon', fill: '#c2334d', gradient: 'linear', fill2: '#8e1f37',
      stroke: 'rgba(255,255,255,0.5)', strokeWidth: 2, color: '#fff7e8', fontSize: 34, fontWeight: 'bold', align: 'center', verticalAlign: 'middle', text: t('tbKind.sample.ribbon'),
    }),
  },
  {
    id: 'toast', icon: 'bell',
    props: (W, H, t) => ({
      x: W / 2, y: Math.round(H * 0.08), width: 520, height: 70, padding: 16, boxShape: 'pill', fill: 'rgba(20,22,34,0.9)', stroke: 'rgba(255,255,255,0.2)', strokeWidth: 1,
      color: '#ffffff', fontSize: 24, align: 'center', verticalAlign: 'middle', boxShadowBlur: 16, text: t('tbKind.sample.toast'),
    }),
  },
];
