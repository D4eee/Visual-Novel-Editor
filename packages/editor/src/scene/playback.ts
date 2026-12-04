/**
 * Editor playback of a page's animation (2.3: one loop for every timeline panel).
 * Plays forward or backward at a rate (J / K / L), loops the work area, and plays the
 * sound in sync: audio elements' clips and the sound clips on the audio tracks, with
 * their speed, volume, fades and the tracks' mute / solo / volume.
 */
import { useEffect, useRef } from 'react';
import type { AnimationClip, SceneData } from '@vne/core';
import { clipEnd, clipStateAt, audibleTracks } from '@vne/runtime';
import type { ProjectSession } from '../state/session';
import { clipOf } from './sceneOps';

export function usePlayback(session: ProjectSession, nodeId: string, scene: SceneData | null): void {
  const ui = session.sceneUI(nodeId);
  const clip = scene ? clipOf(scene, ui.clipId) : null;
  const audio = useRef(new Map<string, HTMLAudioElement>());
  const rate = ui.playRate || 1;

  useEffect(() => {
    if (!ui.playing || !clip || !scene) return;
    let raf = 0;
    let last = performance.now();
    const wa = clip.workArea;
    const end = wa ? wa.end : Math.max(0.1, clipEnd(clip));
    const start = wa ? wa.start : 0;
    const s0 = session.sceneUI(nodeId);
    if (rate > 0 && (s0.time < start || s0.time >= end - 1e-3)) session.setSceneUI(nodeId, { time: start });
    if (rate < 0 && s0.time <= start + 1e-3) session.setSceneUI(nodeId, { time: end });
    const step = (now: number) => {
      const s = session.sceneUI(nodeId);
      const c = clipOf(sceneNow(session, nodeId) || scene, s.clipId) || clip;
      let time = s.time + ((now - last) / 1000) * rate;
      last = now;
      if (rate > 0 && time >= end) {
        if (c.loop || wa) { time = start + ((time - start) % Math.max(0.01, end - start)); stopAll(); }
        else { session.setSceneUI(nodeId, { time: end, playing: false, playRate: 1 }); stopAll(); return; }
      } else if (rate < 0 && time <= start) {
        session.setSceneUI(nodeId, { time: start, playing: false, playRate: 1 }); stopAll(); return;
      }
      sync(c, sceneNow(session, nodeId) || scene, time);
      session.setSceneUI(nodeId, { time });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); stopAll(); };
  }, [ui.playing, clip?.id, clip?.workArea?.start, clip?.workArea?.end, rate]);

  const stopAll = () => { for (const a of audio.current.values()) a.pause(); audio.current.clear(); };

  /** Start, stop and set the volume of every sounding clip at `time`. */
  const sync = (c: AnimationClip, sc: SceneData, time: number) => {
    // Sound only plays forward at up to 4× (like an editing program); otherwise it is silent.
    const audible = rate > 0 && rate <= 4;
    const want = new Map<string, { url: string; local: number; gain: number; speed: number }>();
    if (audible) {
      for (const m of c.media) {
        const layer = sc.layers.find((l) => l.id === m.layerId);
        if (!layer || layer.type !== 'core.audio') continue;
        const asset = session.project.assets.find((a) => a.id === layer.props.assetId);
        const url = asset ? session.assetUrl(asset) : null;
        if (!url) continue;
        const st = clipStateAt(m, time, Number(asset?.meta.duration) || Infinity);
        if (st.active) want.set(m.id, { url, local: st.local, gain: st.gain * Number(layer.props.volume ?? 1), speed: st.speed });
      }
      const on = audibleTracks(c);
      const tracks = new Map((c.audioTracks || []).map((x) => [x.id, x]));
      for (const a of c.audio || []) {
        if (!on.has(a.trackId)) continue;
        const asset = session.project.assets.find((x) => x.id === a.assetId);
        const url = asset ? session.assetUrl(asset) : null;
        if (!url) continue;
        const st = clipStateAt(a, time, Number(asset?.meta.duration) || Infinity);
        if (st.active) want.set(a.id, { url, local: st.local, gain: st.gain * (tracks.get(a.trackId)?.volume ?? 1), speed: st.speed });
      }
    }
    for (const [id, el] of audio.current) if (!want.has(id)) { el.pause(); audio.current.delete(id); }
    for (const [id, w] of want) {
      let el = audio.current.get(id);
      if (!el) {
        el = new Audio(w.url);
        try { el.currentTime = Math.max(0, w.local); } catch { /* not seekable yet */ }
        el.play().catch(() => {});
        audio.current.set(id, el);
      }
      try { el.playbackRate = w.speed * rate; } catch { /* ignore */ }
      el.volume = Math.max(0, Math.min(1, w.gain));
    }
  };
}

function sceneNow(session: ProjectSession, nodeId: string): SceneData | null {
  const n = session.project.nodes[nodeId];
  return n ? (n.data as SceneData) : null;
}
