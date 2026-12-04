/**
 * Video edits (2.3.1): a "play" block can carry its own cut — video clips on one track
 * (each from any video file) and sound clips on audio tracks. These functions say what
 * plays at a time of the edit; the video element and the editor's preview follow them.
 */
import type { AudioClipItem, MediaEdit } from '@vne/core';
import { clipLength, clipStateAt } from './timelineMedia';

export const VIDEO_TRACK = 'V1';

export function emptyEdit(): MediaEdit {
  return { video: [], audioTracks: [], audio: [] };
}

/** An edit has something to play. */
export function hasEdit(e: any): e is MediaEdit {
  return !!e && typeof e === 'object' && ((e.video?.length || 0) + (e.audio?.length || 0)) > 0;
}

export type AssetLength = (assetId: string) => number | undefined;

/** Length of an edit: the end of its last switched-on clip. */
export function editLength(e: MediaEdit, len: AssetLength): number {
  let end = 0;
  for (const c of [...(e.video || []), ...(e.audio || [])]) if (c.enabled !== false) end = Math.max(end, c.start + clipLength(c, len(c.assetId)));
  return end;
}

export interface EditSound { clip: AudioClipItem; local: number; gain: number; speed: number; bus: string }
export interface EditState {
  /** The video clip on screen, or null in a gap. */
  video: { clip: AudioClipItem; local: number; gain: number; speed: number } | null;
  /** Sound clips that play now (muted / unsoloed tracks left out). */
  sounds: EditSound[];
}

/** What plays at time t of an edit. */
export function editStateAt(e: MediaEdit, t: number, len: AssetLength): EditState {
  let video: EditState['video'] = null;
  for (const c of e.video || []) {
    const st = clipStateAt(c, t, len(c.assetId));
    if (st.active) video = { clip: c, local: st.local, gain: e.videoTrack?.mute ? 0 : st.gain * (e.videoTrack?.volume ?? 1), speed: st.speed };
  }
  const tracks = e.audioTracks || [];
  const solo = tracks.some((x) => x.solo);
  const sounds: EditSound[] = [];
  for (const c of e.audio || []) {
    const tr = tracks.find((x) => x.id === c.trackId);
    if (!tr || tr.mute || (solo && !tr.solo)) continue;
    const st = clipStateAt(c, t, len(c.assetId));
    if (st.active) sounds.push({ clip: c, local: st.local, gain: st.gain * (tr.volume ?? 1), speed: st.speed, bus: tr.bus || 'sfx' });
  }
  return { video, sounds };
}
