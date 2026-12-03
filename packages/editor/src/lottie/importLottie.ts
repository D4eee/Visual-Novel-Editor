/**
 * Lottie import in the editor (2.1): pick a Bodymovin .json, convert it into a composition
 * of elements with keyframes (core/lottie.ts), bring in its pictures, and place it on the page
 * as a looping composition element.
 */
import type { Asset, Layer } from '@vne/core';
import { lottieToComposition, createLayer, newId } from '@vne/core';
import type { ProjectSession } from '../state/session';
import { store } from '../state/store';
import { call, guestFile } from '../host';
import { importFiles } from '../sidebar/AssetLibrary';

/** Text of a file picked with store.pickFiles (local path or a browser guest's file). */
export async function readPickedText(path: string): Promise<string> {
  const f = guestFile(path);
  if (f) return f.text();
  const b64: string = await call('fs.readBase64', { path });
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

export async function importLottie(session: ProjectSession, nodeId: string, at?: { x: number; y: number }): Promise<string | null> {
  const t = session.i18n.t;
  const paths = await store.pickFiles(t('lottie.pick'), [{ name: 'Lottie (Bodymovin JSON)', extensions: ['json', 'lottie'] }]);
  if (!paths?.length) return null;
  const path = paths[0];
  let text: string;
  try { text = await readPickedText(path); } catch (err: any) { store.toast(`${t('lottie.failed')}: ${err?.message || err}`, 'error'); return null; }
  return importLottieText(session, nodeId, text, path, at);
}

/** Convert and add (also used by the AI tool and tests). Returns the new element id. */
export async function importLottieText(session: ProjectSession, nodeId: string, text: string, path = '', at?: { x: number; y: number }): Promise<string | null> {
  const t = session.i18n.t;
  const fileName = path.split(/[\\/]/).pop()?.replace(/\.(json|lottie)$/i, '') || 'Lottie';
  let result;
  try {
    result = lottieToComposition(text, { createLayer: (type, name, props) => createLayer(session.engine, session.project, type, name, props), newId }, fileName);
  } catch (err: any) { store.toast(`${t('lottie.failed')}: ${err?.message || err}`, 'error'); return null; }
  // Pictures: embedded ones are written into the project; others are looked for next to the file.
  const byRef = new Map<string, Asset>();
  for (const pic of result.pictures) {
    try {
      if (pic.dataUri) {
        const m = /^data:([^;]+);base64,(.*)$/s.exec(pic.dataUri);
        if (!m) continue;
        const ext = m[1].split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        const r = await call('assets.import', { path: session.path, files: [{ name: `${fileName}-${pic.refId}.${ext}`, dataBase64: m[2] }], existing: session.project.assets });
        if (r.assets.length) session.update(t('assets.import', { n: r.assets.length }), (d) => { d.assets.push(...r.assets); });
        const a = r.assets[0] || session.project.assets.find((x) => r.reused.includes(x.id));
        if (a) byRef.set(pic.refId, a);
      } else if (pic.file && path && !path.startsWith('guestfile:')) {
        const dir = path.replace(/[\\/][^\\/]*$/, '');
        const [a] = await importFiles(session, [`${dir}/${pic.file}`]);
        if (a) byRef.set(pic.refId, a);
      }
    } catch { /* missing picture: the image element stays empty */ }
  }
  const missingPics = result.pictures.filter((p) => !byRef.has(p.refId)).length;
  const comp = result.composition;
  for (const pl of result.pictureLayers) {
    const l = comp.layers.find((x) => x.id === pl.layerId);
    const a = byRef.get(pl.refId);
    if (l && a) l.props.assetId = a.id;
  }
  const { width: W, height: H } = session.project.settings.resolution;
  let layerId: string | null = null;
  session.update(t('lottie.history', { name: comp.name }), (d) => {
    d.compositions.push(comp);
    const s = d.nodes[nodeId]?.data as { layers: Layer[] } | undefined;
    if (!s) return;
    const el = createLayer(session.engine, d, 'core.composition', comp.name, { compositionId: comp.id, playback: 'loop', startAt: 0, x: at?.x ?? W / 2, y: at?.y ?? H / 2 });
    s.layers.push(el);
    layerId = el.id;
  });
  if (layerId) session.setSceneUI(nodeId, { selectedLayers: [layerId] });
  const notes = [...result.warnings.map((w) => `· ${w}`)];
  if (missingPics) notes.push(`· ${t('lottie.missingPictures', { n: missingPics })}`);
  store.toast(notes.length ? `${t('lottie.doneWith', { n: comp.layers.length })}\n${t('lottie.notConverted')}\n${notes.slice(0, 8).join('\n')}` : t('lottie.done', { n: comp.layers.length }), notes.length ? 'info' : 'success');
  return layerId;
}
