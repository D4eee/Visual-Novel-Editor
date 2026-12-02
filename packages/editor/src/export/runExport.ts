/** Export the game (used by the Export and Publish dialogs). */
import { serializeProject } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { call } from '../host';
import { compressOf, prepareCompressed } from './compress';
import { formatBytes } from '../systems/audioCodec';

export async function renderIcons(url: string): Promise<Record<number, string>> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const out: Record<number, string> = {};
  for (const s of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d')!;
    const k = Math.max(s / img.naturalWidth, s / img.naturalHeight);
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
    out[s] = c.toDataURL('image/png').split(',')[1];
  }
  return out;
}

export async function runExport(session: ProjectSession, targets: string[], outDir: string, log: (line: string) => void): Promise<{ outputs: { target: string; path: string }[]; warnings: string[]; logs: string[] }> {
  const t = session.i18n.t;
  const s = session.project.settings;
  let icons: Record<number, string> | undefined;
  const iconAsset = session.project.assets.find((a) => a.id === s.iconAssetId);
  if (iconAsset) { try { icons = await renderIcons(session.assetUrl(iconAsset)); } catch (err: any) { log(`${t('export.iconFailed')}: ${err?.message || err}`); } }
  let overrides: Record<string, string> | undefined;
  const cs = compressOf(session.project);
  if (cs.images || cs.audio) {
    log(t('export.compressing'));
    let last = 0;
    const r = await prepareCompressed(session, cs, (done, total, name) => { const now = Date.now(); if (name && now - last > 400) { last = now; log(t('export.compressStep', { done: done + 1, total, name })); } });
    overrides = r.overrides;
    if (r.count) log(t('export.compressed', { n: r.count, before: formatBytes(r.before), after: formatBytes(r.after) }));
    if (r.skipped.includes('opus')) log(t('export.noOpus'));
    const failed = r.skipped.filter((x) => x !== 'opus');
    if (failed.length) log(t('export.compressSkipped', { names: failed.slice(0, 6).join(', ') }));
  }
  const r = await call('export.run', { path: session.path, json: serializeProject(session.project), options: { outputDir: outDir, targets, icons, zipWindows: true, overrides } });
  for (const l of r.logs) log(l);
  return r;
}
