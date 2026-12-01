/**
 * Voice manager (1.5): every dialogue line that can be voiced, the file name it is recorded as,
 * matching recorded files to lines, and scripts for voice actors.
 */
import type { Asset, Id, Project, SceneData, StoryNode } from './types';
import { sceneLines } from './elements';

export interface VoiceLine {
  nodeId: Id;
  nodeName: string;
  chapterId: Id;
  chapterName: string;
  sceneNumber: string;
  lineId: Id;
  /** 1-based position in the scene. */
  index: number;
  speakerId: Id | null;
  /** Character name, the line's own speaker name, or "" for narration. */
  speaker: string;
  /** Text without markup. */
  text: string;
  voiceAssetId: Id | null;
  /** The stored file name, or the one "Assign file names" would give it. */
  key: string;
  keyStored: boolean;
  note: string;
}

const MARKUP = /\[\/?(b|i|u|color|size|wave|shake|wait|speed)(=[^\]]*)?\]/gi;
export const plainText = (s: string) => s.replace(MARKUP, '').replace(/\r?\n/g, ' ').trim();

/** Scenes in reading order: by chapter, then scene number, then position. */
export function scenesInOrder(p: Project): StoryNode[] {
  const order = new Map(p.chapters.map((c, i) => [c.id, i]));
  const num = (n: StoryNode) => String((n.data as SceneData).number ?? '');
  return Object.values(p.nodes).filter((n) => n.type === 'core.scene').sort((a, b) =>
    (order.get(a.chapterId) ?? 99) - (order.get(b.chapterId) ?? 99)
    || num(a).localeCompare(num(b), undefined, { numeric: true })
    || a.y - b.y || a.x - b.x);
}

const pad = (n: number) => String(n).padStart(3, '0');
const safe = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');

export function suggestVoiceKey(p: Project, node: StoryNode, index: number): string {
  const ci = p.chapters.findIndex((c) => c.id === node.chapterId);
  return `c${ci + 1}-s${safe(String((node.data as SceneData).number ?? '')) || '0'}-${pad(index)}`;
}

export function voiceLines(p: Project): VoiceLine[] {
  const out: VoiceLine[] = [];
  for (const n of scenesInOrder(p)) {
    const chapter = p.chapters.find((c) => c.id === n.chapterId);
    sceneLines(n.data as SceneData).forEach((l, i) => {
      const ch = l.speakerId ? p.characters.find((c) => c.id === l.speakerId) : null;
      out.push({
        nodeId: n.id, nodeName: n.name, chapterId: n.chapterId, chapterName: chapter?.name || '', sceneNumber: String((n.data as SceneData).number ?? ''),
        lineId: l.id, index: i + 1, speakerId: l.speakerId || null, speaker: ch?.name || l.speakerName || '', text: plainText(l.text),
        voiceAssetId: l.voiceAssetId || null, key: l.voiceKey || suggestVoiceKey(p, n, i + 1), keyStored: !!l.voiceKey, note: l.voiceNote || '',
      });
    });
  }
  return out;
}

/** Give every line without a file name one (unique). Works on a draft; returns how many it named. */
export function assignVoiceKeys(draft: Project, filter?: (l: VoiceLine) => boolean): number {
  const lines = voiceLines(draft);
  const used = new Set(lines.filter((l) => l.keyStored).map((l) => l.key.toLowerCase()));
  let n = 0;
  for (const l of lines) {
    if (l.keyStored || (filter && !filter(l))) continue;
    let key = l.key, k = 2;
    while (used.has(key.toLowerCase())) key = `${l.key}-${k++}`;
    used.add(key.toLowerCase());
    const line = sceneLines(draft.nodes[l.nodeId].data as SceneData).find((x) => x.id === l.lineId);
    if (line) { line.voiceKey = key; n++; }
  }
  return n;
}

const stem = (name: string) => name.replace(/\.[a-z0-9]{1,5}$/i, '').trim().toLowerCase();

/** Audio assets whose name (without extension) is a line's file name, for lines without a voice. */
export function matchVoiceAssets(p: Project, assets: Asset[] = p.assets, opts: { replace?: boolean } = {}): { nodeId: Id; lineId: Id; assetId: Id }[] {
  const byName = new Map<string, Asset>();
  for (const a of assets) if (a.kind === 'audio') byName.set(stem(a.name), a);
  const out: { nodeId: Id; lineId: Id; assetId: Id }[] = [];
  for (const l of voiceLines(p)) {
    if (l.voiceAssetId && !opts.replace) continue;
    const a = byName.get(l.key.toLowerCase());
    if (a && a.id !== l.voiceAssetId) out.push({ nodeId: l.nodeId, lineId: l.lineId, assetId: a.id });
  }
  return out;
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * A script for voice actors: one row per line, in reading order. `speaker` limits it to one
 * character (id), or narration (""), or everyone (undefined).
 */
export function actorScript(p: Project, opts: { speakerId?: Id | ''; format: 'csv' | 'txt'; missingOnly?: boolean; labels: { file: string; character: string; line: string; note: string; scene: string } }): string {
  const lines = voiceLines(p).filter((l) => (opts.speakerId === undefined || (opts.speakerId === '' ? !l.speakerId : l.speakerId === opts.speakerId)) && (!opts.missingOnly || !l.voiceAssetId));
  if (opts.format === 'csv') {
    const L = opts.labels;
    const rows = [[L.file, L.character, L.line, L.note, L.scene].join(',')];
    for (const l of lines) rows.push([l.key, l.speaker, l.text, l.note, `${l.chapterName} / ${l.nodeName}`].map(csvCell).join(','));
    return '﻿' + rows.join('\r\n') + '\r\n';
  }
  const out: string[] = [];
  let scene = '';
  for (const l of lines) {
    const head = `${l.chapterName} · ${l.nodeName}`;
    if (head !== scene) { if (out.length) out.push(''); out.push(`== ${head} ==`, ''); scene = head; }
    out.push(`[${l.key}] ${l.speaker ? `${l.speaker}: ` : ''}${l.text}${l.note ? `  (${l.note})` : ''}`);
  }
  return out.join('\n') + '\n';
}
