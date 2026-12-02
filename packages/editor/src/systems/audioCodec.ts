/**
 * Audio and picture encoding in the editor (1.6), used by export compression and VST3
 * processing: decode any audio the browser plays, write WAV, encode Opus (WebCodecs) into an
 * Ogg file, and re-encode pictures as WebP.
 */

export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

export async function decodeAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, 1, 48000);
  return ctx.decodeAudioData(bytes.slice(0));
}

export async function resample(buf: AudioBuffer, rate: number): Promise<AudioBuffer> {
  if (buf.sampleRate === rate) return buf;
  const ctx = new OfflineAudioContext(buf.numberOfChannels, Math.ceil(buf.duration * rate), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return ctx.startRendering();
}

/** 24-bit PCM WAV. */
export function encodeWav(buf: AudioBuffer): Uint8Array {
  const ch = buf.numberOfChannels, n = buf.length, bps = 3;
  const data = n * ch * bps;
  const out = new Uint8Array(44 + data);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + data, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * bps, true); v.setUint16(32, ch * bps, true); v.setUint16(34, 24, true);
  str(36, 'data'); v.setUint32(40, data, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
      out[o++] = x & 0xff; out[o++] = (x >> 8) & 0xff; out[o++] = (x >> 16) & 0xff;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Ogg Opus */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < bytes.length; i++) c = ((c << 8) ^ CRC_TABLE[((c >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  return c >>> 0;
}

class OggWriter {
  private parts: Uint8Array[] = [];
  private seq = 0;
  private serial = (Math.random() * 0xffffffff) >>> 0;

  /** One page holding whole packets. */
  page(packets: Uint8Array[], granule: number, flags: number): void {
    const lacing: number[] = [];
    for (const p of packets) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
    const body = packets.reduce((s, p) => s + p.length, 0);
    const page = new Uint8Array(27 + lacing.length + body);
    const v = new DataView(page.buffer);
    page.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
    page[4] = 0; page[5] = flags;
    v.setUint32(6, granule >>> 0, true); v.setUint32(10, Math.floor(granule / 0x100000000), true);
    v.setUint32(14, this.serial, true); v.setUint32(18, this.seq++, true); v.setUint32(22, 0, true);
    page[26] = lacing.length;
    page.set(lacing, 27);
    let o = 27 + lacing.length;
    for (const p of packets) { page.set(p, o); o += p.length; }
    v.setUint32(22, crc32(page), true);
    this.parts.push(page);
  }

  bytes(): Uint8Array {
    const n = this.parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of this.parts) { out.set(p, o); o += p.length; }
    return out;
  }
}

export function opusSupported(): boolean {
  return typeof (globalThis as any).AudioEncoder === 'function';
}

/** Opus in Ogg, 48 kHz, at `bitrate` bits per second. Null when this browser cannot encode Opus. */
export async function encodeOggOpus(input: AudioBuffer, bitrate: number): Promise<Uint8Array | null> {
  const AE = (globalThis as any).AudioEncoder;
  const AD = (globalThis as any).AudioData;
  if (!AE || !AD) return null;
  const channels = Math.min(2, input.numberOfChannels);
  const cfg = { codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate };
  try { if (!(await AE.isConfigSupported(cfg)).supported) return null; } catch { return null; }
  const buf = await resample(input, 48000);
  const packets: { data: Uint8Array; samples: number }[] = [];
  let failed: any = null;
  const enc = new AE({
    output: (chunk: any) => { const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); packets.push({ data: d, samples: Math.round(((chunk.duration ?? 20000) * 48000) / 1e6) }); },
    error: (e: any) => { failed = e; },
  });
  enc.configure(cfg);
  const frames = 4800;
  const chans = Array.from({ length: channels }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < buf.length; i += frames) {
    const n = Math.min(frames, buf.length - i);
    const planar = new Float32Array(n * channels);
    for (let c = 0; c < channels; c++) planar.set(chans[c].subarray(i, i + n), c * n);
    const ad = new AD({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((i / 48000) * 1e6), data: planar });
    enc.encode(ad);
    ad.close();
    if (failed) break;
  }
  await enc.flush();
  enc.close();
  if (failed || !packets.length) return null;

  const preSkip = 312;
  const ogg = new OggWriter();
  const head = new Uint8Array(19);
  const hv = new DataView(head.buffer);
  head.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0); // OpusHead
  head[8] = 1; head[9] = channels; hv.setUint16(10, preSkip, true); hv.setUint32(12, input.sampleRate, true); hv.setInt16(16, 0, true); head[18] = 0;
  ogg.page([head], 0, 0x02);
  const vendor = new TextEncoder().encode('Visual Novel Editor');
  const tags = new Uint8Array(8 + 4 + vendor.length + 4);
  const tv = new DataView(tags.buffer);
  tags.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0); // OpusTags
  tv.setUint32(8, vendor.length, true); tags.set(vendor, 12); tv.setUint32(12 + vendor.length, 0, true);
  ogg.page([tags], 0, 0);
  const total = preSkip + buf.length;
  let granule = preSkip;
  let page: Uint8Array[] = [];
  let segs = 0, size = 0;
  for (let i = 0; i < packets.length; i++) {
    const p = packets[i];
    const need = Math.floor(p.data.length / 255) + 1;
    if (page.length && (segs + need > 255 || size + p.data.length > 8000)) { ogg.page(page, Math.min(granule, total), 0); page = []; segs = 0; size = 0; }
    page.push(p.data); segs += need; size += p.data.length;
    granule += p.samples;
  }
  ogg.page(page, total, 0x04);
  return ogg.bytes();
}

/* ------------------------------------------------------------------ pictures */

/** Re-encode a picture as WebP (optionally fitting within maxSize px). Null if it cannot. */
export async function encodeWebp(bytes: ArrayBuffer, quality: number, maxSize = 0): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  const blob = new Blob([bytes]);
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(blob); } catch { return null; }
  let w = bmp.width, h = bmp.height;
  if (maxSize > 0 && Math.max(w, h) > maxSize) { const k = maxSize / Math.max(w, h); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k)); }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const out = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/webp', Math.max(0.05, Math.min(1, quality))));
  if (!out || out.type !== 'image/webp') return null;
  return { data: new Uint8Array(await out.arrayBuffer()), width: w, height: h };
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function sha1Hex(bytes: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-1', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(n: number): string {
  if (n < 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}
