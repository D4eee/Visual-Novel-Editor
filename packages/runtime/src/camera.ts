/**
 * Cameras and 3D layers (2.2).
 *
 * World space: page pixels, x to the right, y down, z away from the viewer (the page is z = 0).
 * A camera at (x, y, z) looks along its own +z; its focal length F in pixels is width × mm / 36, so
 * a 50 mm camera at z = −F frames the page exactly. Elements are flat planes: a 3D layer has a depth
 * and turns around X and Y about its anchor point; other elements lie on the page plane.
 *
 * Planes parallel to the camera are drawn with an affine transform on the 2D canvas (crisp, cheap).
 * Tilted planes (a turned camera or a turned layer) are drawn in true perspective with WebGL.
 * Depth of field blurs each plane by its circle of confusion; exposure, white balance, lens and
 * grain run as one pass over the filmed picture; then the camera's own effect graph.
 */
import type { Layer, LayerEffect } from '@vne/core';
import { num, multiply, invert, apply, layerMatrix, Mat } from './math';
import { ctx2d, makeCanvas, type Canvas } from './effects';
import type { SceneView } from './render';
import { layerSize, linkMatrix, effectiveVisible, childrenOf, drawSingleLayer, applyScreenEffects, layerContains2D } from './render';
import { CAMERA_TYPE, defaultCameraDistance } from './builtins/camera';
import { lutFromText } from './lut';
import { LUT_SHADER } from './builtins/effects21';

type V3 = [number, number, number];
type M3 = [number, number, number, number, number, number, number, number, number]; // row-major

/* ------------------------------------------------------------------ */
/* Math                                                                  */
/* ------------------------------------------------------------------ */

const rad = (d: number) => (d * Math.PI) / 180;
function mul3(a: M3, b: M3): M3 {
  const r = new Array(9).fill(0) as M3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
const mv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mtv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Rotation: turn around Y (pan), then X (tilt), then Z (roll), degrees; y points down. */
export function rotation3(rx: number, ry: number, rz: number): M3 {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(rad(rx)), Math.sin(rad(rx)), Math.cos(rad(ry)), Math.sin(rad(ry)), Math.cos(rad(rz)), Math.sin(rad(rz))];
  const X: M3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const Y: M3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Z: M3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mul3(mul3(Y, X), Z);
}

/* ------------------------------------------------------------------ */
/* Camera state                                                          */
/* ------------------------------------------------------------------ */

export interface CameraParams {
  x: number; y: number; z: number; rotationX: number; rotationY: number; rotation: number;
  focalLength: number; distortion: number; chromatic: number; vignette: number; vignetteSoftness: number;
  dof: boolean; focusZ: number; aperture: number; dofScale: number; blades: number;
  exposureMode: 'auto' | 'manual'; shutter: number; iso: number; exposureComp: number; isoNoise: boolean; motionBlur: boolean;
  whiteBalance: number; tint: number; contrast: number; saturation: number; lut: string | null; lutAmount: number;
}

/** A camera as used for one frame: its parameters, rotation, position and focal length in pixels. */
export interface CameraState {
  id: string;
  layer: Layer;
  params: CameraParams;
  width: number;
  height: number;
  /** Focal length in pixels. */
  F: number;
  R: M3;
  C: V3;
}

/** A camera switch in progress (blocks): blends from the last camera's parameters to the new camera. */
export interface CameraSwitch { id: string; from: CameraParams | null; start: number; duration: number }

const NUMERIC: (keyof CameraParams)[] = ['x', 'y', 'z', 'rotationX', 'rotationY', 'rotation', 'focalLength', 'distortion', 'chromatic', 'vignette', 'vignetteSoftness', 'focusZ', 'aperture', 'dofScale', 'shutter', 'iso', 'exposureComp', 'whiteBalance', 'tint', 'contrast', 'saturation', 'lutAmount'];

export function cameraParams(p: Record<string, any>, width: number, height: number): CameraParams {
  return {
    x: num(p.x, width / 2), y: num(p.y, height / 2), z: num(p.z, -defaultCameraDistance(width)),
    rotationX: num(p.rotationX), rotationY: num(p.rotationY), rotation: num(p.rotation),
    focalLength: Math.max(1, num(p.focalLength, 50)), distortion: num(p.distortion), chromatic: num(p.chromatic), vignette: num(p.vignette), vignetteSoftness: num(p.vignetteSoftness, 0.5),
    dof: p.dof !== false, focusZ: num(p.focusZ), aperture: Math.max(0.5, num(p.aperture, 5.6)), dofScale: num(p.dofScale, 1), blades: num(p.blades),
    exposureMode: p.exposureMode === 'manual' ? 'manual' : 'auto', shutter: Math.max(1, num(p.shutter, 125)), iso: Math.max(25, num(p.iso, 100)), exposureComp: num(p.exposureComp),
    isoNoise: p.isoNoise !== false, motionBlur: p.motionBlur !== false,
    whiteBalance: num(p.whiteBalance, 6500), tint: num(p.tint), contrast: num(p.contrast, 1), saturation: num(p.saturation, 1),
    lut: p.lut ? String(p.lut) : null, lutAmount: num(p.lutAmount, 1),
  };
}

export function blendCameraParams(a: CameraParams, b: CameraParams, t: number): CameraParams {
  const out: any = { ...(t < 0.5 ? a : b) };
  for (const k of NUMERIC) out[k] = (a[k] as number) + ((b[k] as number) - (a[k] as number)) * t;
  return out;
}

export function makeCamera(id: string, layer: Layer, params: CameraParams, width: number, height: number): CameraState {
  return { id, layer, params, width, height, F: (width * params.focalLength) / 36, R: rotation3(params.rotationX, params.rotationY, params.rotation), C: [params.x, params.y, params.z] };
}

const isCamera = (l: Layer) => l.type === CAMERA_TYPE;

/** Cameras of the view, in layer order (the last one is on top). */
export function cameraLayers(view: SceneView): Layer[] {
  return view.layers.filter(isCamera);
}

/**
 * The camera filming the page this frame: a camera switched to by a block (blending in), else
 * the topmost visible camera inside its in/out points. Null when the page has no camera.
 */
export function resolveCamera(view: SceneView): CameraState | null {
  const { width, height } = view.project.settings.resolution;
  const cams = cameraLayers(view);
  if (!cams.length) return null;
  const sw = view.cameraSwitch;
  let layer: Layer | undefined = sw ? cams.find((l) => l.id === sw.id) : undefined;
  if (!layer) for (let i = cams.length - 1; i >= 0; i--) if (effectiveVisible(view, cams[i])) { layer = cams[i]; break; }
  if (!layer) return null;
  let params = cameraParams(view.props(layer), width, height);
  if (sw && sw.id === layer.id && sw.from && sw.duration > 0) {
    const t = Math.max(0, Math.min(1, (view.time - sw.start) / sw.duration));
    const e = t * t * (3 - 2 * t);
    if (t < 1) params = blendCameraParams(sw.from, params, e);
  }
  return makeCamera(layer.id, layer, params, width, height);
}

/** Camera-space point (x right, y down, z forward) of a world point. */
export function toCamera(cam: CameraState, p: V3): V3 {
  return mtv(cam.R, sub(p, cam.C));
}

/** Screen point (page pixels) and depth of a world point; null behind the camera. */
export function projectPoint(cam: CameraState, p: V3): { x: number; y: number; depth: number } | null {
  const q = toCamera(cam, p);
  if (q[2] <= 1) return null;
  return { x: cam.width / 2 + (cam.F * q[0]) / q[2], y: cam.height / 2 + (cam.F * q[1]) / q[2], depth: q[2] };
}

/** The ray from the camera through a screen point. */
export function screenRay(cam: CameraState, sx: number, sy: number): { o: V3; d: V3 } {
  return { o: cam.C, d: mv(cam.R, [(sx - cam.width / 2) / cam.F, (sy - cam.height / 2) / cam.F, 1]) };
}

/* ------------------------------------------------------------------ */
/* Where elements are in 3D                                              */
/* ------------------------------------------------------------------ */

/** The outermost group of an element (3D placement belongs to top-level elements). */
export function topLevelOf(view: SceneView, layer: Layer): Layer {
  let cur = layer;
  const guard = new Set<string>();
  while (cur.parentId && !guard.has(cur.id)) {
    guard.add(cur.id);
    const p = view.layers.find((l) => l.id === cur.parentId);
    if (!p) break;
    cur = p;
  }
  return cur;
}

/** Stays on the screen above the camera's picture instead of being filmed. */
export function isScreenLayer(view: SceneView, layer: Layer): boolean {
  const top = topLevelOf(view, layer);
  if (top.space === 'screen') return true;
  if (top.space === 'world') return false;
  return !!(view.engine.layerTypes.get(top.type) as any)?.screenFixed;
}

/** A top-level element's plane: its anchor point P (page), depth and turn (identity for flat elements). */
export interface Placement { P: V3; R: M3; flat: boolean }

export function placement(view: SceneView, top: Layer): Placement {
  const props = view.props(top);
  const size = layerSize(view, top, props);
  const m = top.link ? multiply(linkMatrix(view, top), layerMatrix(props, size.width, size.height)) : layerMatrix(props, size.width, size.height);
  const a = apply(m, num(props.anchorX, 0.5) * size.width, num(props.anchorY, 0.5) * size.height);
  if (!top.threeD) return { P: [a.x, a.y, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], flat: true };
  const rx = num(props.rotationX), ry = num(props.rotationY);
  return { P: [a.x, a.y, num(props.z)], R: rotation3(rx, ry, 0), flat: Math.abs(rx) < 1e-6 && Math.abs(ry) < 1e-6 };
}

/** World point of a page-plane point (x, y) of an element whose plane is `pl`. */
export function placeOnPlane(pl: Placement, x: number, y: number): V3 {
  const d = mv(pl.R, [x - pl.P[0], y - pl.P[1], 0]);
  return [pl.P[0] + d[0], pl.P[1] + d[1], pl.P[2] + d[2]];
}

/** Where the camera ray through a screen point meets an element's plane, as a page-plane point. */
export function planePointAt(cam: CameraState, pl: Placement, sx: number, sy: number): { x: number; y: number } | null {
  const { o, d } = screenRay(cam, sx, sy);
  const n = mv(pl.R, [0, 0, 1]);
  const den = dot(d, n);
  if (Math.abs(den) < 1e-9) return null;
  const t = dot(sub(pl.P, o), n) / den;
  if (t <= 0) return null;
  const h: V3 = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  const local = mtv(pl.R, sub(h, pl.P));
  return { x: pl.P[0] + local[0], y: pl.P[1] + local[1] };
}

/** True when the plane is parallel to the picture (drawn with an affine transform). */
function parallel(cam: CameraState, pl: Placement): boolean {
  const p = cam.params;
  return pl.flat && Math.abs(p.rotationX) < 1e-6 && Math.abs(p.rotationY) < 1e-6;
}

/** Page → screen affine map of a plane parallel to the camera (null when behind it). */
function planeAffine(cam: CameraState, pl: Placement): Mat | null {
  const depth = pl.P[2] - cam.C[2];
  if (depth <= 1) return null;
  const k = cam.F / depth;
  const r = -rad(cam.params.rotation), c = Math.cos(r), s = Math.sin(r);
  // screen = center + k · Rz(−roll) · (p − C)
  const a = k * c, b = k * s, cc = -k * s, d = k * c;
  return [a, b, cc, d, cam.width / 2 - (a * cam.C[0] + cc * cam.C[1]), cam.height / 2 - (b * cam.C[0] + d * cam.C[1])];
}

/* ------------------------------------------------------------------ */
/* Photography                                                           */
/* ------------------------------------------------------------------ */

/** Exposure gain: auto keeps the picture as authored (± compensation); manual follows aperture, shutter and ISO (f/5.6, 1/125 s, ISO 100 = 1). */
export function exposureGain(p: CameraParams): number {
  if (p.exposureMode !== 'manual') return Math.pow(2, p.exposureComp);
  const ev = Math.log2((p.aperture * p.aperture) / (1 / p.shutter)) - Math.log2(p.iso / 100);
  const ref = Math.log2((5.6 * 5.6) * 125);
  return Math.pow(2, ref - ev + p.exposureComp);
}

/** Film grain from the ISO (0 at ISO 100). */
export function isoGrain(p: CameraParams): number {
  return p.isoNoise ? Math.max(0, Math.min(0.4, Math.log2(p.iso / 100) * 0.035)) : 0;
}

/** Color of a black body (approximation), 0..1. */
export function kelvinRGB(k: number): V3 {
  const t = Math.max(1000, Math.min(40000, k)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}

/** Channel gains of a white balance setting (6500 K = neutral) and tint (− green, + magenta). */
export function whiteBalanceGain(kelvin: number, tint: number): V3 {
  const ref = kelvinRGB(6500), cur = kelvinRGB(kelvin);
  let g: V3 = [ref[0] / Math.max(0.05, cur[0]), ref[1] / Math.max(0.05, cur[1]), ref[2] / Math.max(0.05, cur[2])];
  g = [g[0] * (1 + tint * 0.12), g[1] * (1 - tint * 0.22), g[2] * (1 + tint * 0.12)];
  const lum = g[0] * 0.2126 + g[1] * 0.7152 + g[2] * 0.0722;
  return [g[0] / lum, g[1] / lum, g[2] / lum];
}

/**
 * Blur (pixels on the screen) of something `depth` pixels in front of the camera: the thin-lens
 * circle of confusion on a 36 mm sensor, with the page at about 3 m from a default camera.
 */
export function circleOfConfusion(cam: CameraState, depth: number): number {
  const p = cam.params;
  if (!p.dof || p.dofScale <= 0) return 0;
  const mmPerPx = (3000 * 36) / (50 * cam.width);
  const f = p.focalLength;
  const S = Math.max(f * 1.01, Math.max(1, toCamera(cam, [cam.C[0], cam.C[1], p.focusZ])[2]) * mmPerPx);
  const D = Math.max(1, depth) * mmPerPx;
  const coc = ((f * f) / (p.aperture * (S - f))) * (Math.abs(D - S) / D);
  return Math.min(120, coc * (cam.width / 36) * p.dofScale);
}

/* ------------------------------------------------------------------ */
/* Shaders                                                               */
/* ------------------------------------------------------------------ */

/** Bokeh blur: 64 samples on a disc, or a polygon with `blades` sides. Straight alpha in and out. */
const BOKEH = `uniform float radius; uniform float blades;
void main(){ vec4 acc = vec4(0.0);
 for (int i = 0; i < 64; i++) { float fi = float(i); float r = sqrt((fi + 0.5) / 64.0); float a = fi * 2.39996323;
  vec2 o = vec2(cos(a), sin(a)) * r;
  if (blades > 2.5) { float seg = 6.2831853 / blades; float ang = mod(a, seg) - seg * 0.5; o *= cos(seg * 0.5) / cos(ang); }
  vec4 c = texture2D(u_image, uv + o * radius / u_size); acc += vec4(c.rgb * c.a, c.a); }
 gl_FragColor = acc.a > 0.0 ? vec4(acc.rgb / acc.a, acc.a / 64.0) : vec4(0.0); }`;

/** The camera's look in one pass: motion blur, lens (distortion, color fringes), exposure, white balance, contrast, saturation, vignette, grain. */
const CAMERA_POST = `uniform float gain; uniform vec3 wb; uniform float contrast; uniform float saturation; uniform float distortion; uniform float chroma;
uniform float vignette; uniform float vsoft; uniform float grain; uniform vec2 motion;
float hh(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec2 lens(vec2 q){ vec2 c = q - 0.5; c.x *= u_size.x / u_size.y; float r2 = dot(c, c); c *= 1.0 + distortion * r2 * 0.9; c.x /= u_size.x / u_size.y; return c + 0.5; }
vec3 pick(vec2 q){ vec2 d = lens(q); vec2 off = (d - 0.5) * 2.0 * chroma / u_size.x;
 if (d.x < 0.0 || d.y < 0.0 || d.x > 1.0 || d.y > 1.0) return vec3(0.0);
 return vec3(texture2D(u_image, d + off).r, texture2D(u_image, d).g, texture2D(u_image, d - off).b); }
void main(){ vec3 col = vec3(0.0); float n = length(motion) > 0.5 ? 12.0 : 1.0;
 for (int i = 0; i < 12; i++) { if (float(i) >= n) break; float t = n > 1.0 ? float(i) / (n - 1.0) - 0.5 : 0.0; col += pick(uv + motion * t / u_size); }
 col /= n; col *= gain * wb;
 col = (col - 0.5) * contrast + 0.5; float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); col = mix(vec3(l), col, saturation);
 vec2 v = (uv - 0.5) * vec2(u_size.x / u_size.y, 1.0) * 1.2; float vg = 1.0 - smoothstep(mix(0.9, 0.15, vsoft), 1.0, length(v)); col *= mix(1.0, vg, vignette);
 col += (hh(uv * u_size + fract(u_time * 7.3) * 91.0) - 0.5) * grain;
 gl_FragColor = vec4(clamp(col, 0.0, 1.0), texture2D(u_image, uv).a); }`;

/* ------------------------------------------------------------------ */
/* Perspective planes (WebGL)                                            */
/* ------------------------------------------------------------------ */

const QUAD_VERT = `attribute vec4 a_pos; attribute vec2 a_uv; varying vec2 v_uv; void main(){ v_uv = a_uv; gl_Position = a_pos; }`;
const QUAD_FRAG = `precision mediump float; varying vec2 v_uv; uniform sampler2D u_tex; void main(){ gl_FragColor = texture2D(u_tex, v_uv); }`;

/** Draws textured planes in perspective into its own WebGL canvas (premultiplied alpha). */
class PlaneRenderer {
  private gl: WebGLRenderingContext | null = null;
  canvas: Canvas | null = null;
  private prog: WebGLProgram | null = null;
  private buf: WebGLBuffer | null = null;
  private tex: WebGLTexture | null = null;
  supported = true;

  private init(): WebGLRenderingContext | null {
    if (this.gl) return this.gl;
    if (!this.supported) return null;
    try {
      this.canvas = makeCanvas(2, 2);
      const gl = (this.canvas as any).getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true }) as WebGLRenderingContext | null;
      if (!gl) { this.supported = false; return null; }
      const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, QUAD_VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, QUAD_FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      this.prog = prog;
      this.buf = gl.createBuffer();
      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      this.gl = gl;
      return gl;
    } catch {
      this.supported = false;
      return null;
    }
  }

  /** Draw `image` onto the plane whose corners (clip space x, y, z, w) are given (top-left, top-right, bottom-right, bottom-left). Returns the canvas. */
  draw(width: number, height: number, image: Canvas, corners: [number, number, number, number][]): Canvas | null {
    const gl = this.init();
    if (!gl || !this.canvas || !this.prog) return null;
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image as any);
    gl.uniform1i(gl.getUniformLocation(this.prog, 'u_tex'), 0);
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const order = [0, 1, 2, 0, 2, 3];
    const data: number[] = [];
    for (const i of order) data.push(...corners[i], ...uv[i]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    const ap = gl.getAttribLocation(this.prog, 'a_pos'), au = gl.getAttribLocation(this.prog, 'a_uv');
    gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(au); gl.vertexAttribPointer(au, 2, gl.FLOAT, false, 24, 16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return this.canvas;
  }
}

let planes: PlaneRenderer | null = null;

/* ------------------------------------------------------------------ */
/* Drawing a page through a camera                                       */
/* ------------------------------------------------------------------ */

const lastFrame = new WeakMap<SceneView, { time: number; x: number; y: number; id: string }>();

/** Elements filmed by the camera, back to front: farther planes first, then layer order. */
export function worldOrder(view: SceneView): Layer[] {
  const tops = childrenOf(view.layers, null).filter((l) => !isCamera(l) && !isScreenLayer(view, l));
  const idx = new Map(tops.map((l, i) => [l.id, i]));
  const depth = (l: Layer) => (l.threeD ? num(view.props(l).z) : 0);
  return tops.slice().sort((a, b) => depth(b) - depth(a) || idx.get(a.id)! - idx.get(b.id)!);
}

/** Elements that stay on the screen, in layer order. */
export function screenOrder(view: SceneView): Layer[] {
  return childrenOf(view.layers, null).filter((l) => !isCamera(l) && isScreenLayer(view, l));
}

/** Render one top-level element into a buffer in its own coordinates (with `pad` around it). */
function renderLocal(view: SceneView, layer: Layer, scale: number, pad: number): { canvas: Canvas; m: Mat; size: { width: number; height: number } } | null {
  const props = view.props(layer);
  const size = layerSize(view, layer, props);
  if (!(size.width > 0 && size.height > 0)) return null;
  const own = layerMatrix(props, size.width, size.height);
  const m = layer.link ? multiply(linkMatrix(view, layer), own) : own;
  const inv = invert(m);
  if (!inv) return null;
  const bw = (size.width + pad * 2) * scale, bh = (size.height + pad * 2) * scale;
  const canvas = view.pool.acquire(bw, bh);
  const g = ctx2d(canvas);
  g.setTransform(scale, 0, 0, scale, pad * scale, pad * scale);
  g.transform(inv[0], inv[1], inv[2], inv[3], inv[4], inv[5]);
  drawSingleLayer(g, view, layer, view.layers);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas, m, size };
}

function blurCanvas(view: SceneView, canvas: Canvas, radius: number, blades: number): Canvas {
  if (radius < 0.4) return canvas;
  const out = view.shaders.run(view.pool, BOKEH, canvas, { radius, blades }, view.time);
  if (out !== canvas) return out;
  const c = view.pool.acquire(canvas.width, canvas.height); // no WebGL: the canvas blur filter
  const g = ctx2d(c);
  g.filter = `blur(${(radius / 2).toFixed(2)}px)`;
  g.drawImage(canvas as any, 0, 0);
  g.filter = 'none';
  return c;
}

/**
 * Draw a page through its camera into `ctx` (whose transform maps page pixels to its pixels):
 * the filmed elements in 3D, the camera's look and effect graph, then the elements fixed to the screen.
 */
export function drawCameraScene(ctx: CanvasRenderingContext2D, view: SceneView, cam: CameraState, background: string): void {
  const W = cam.width, H = cam.height;
  const base = ctx.getTransform();
  const s = Math.max(0.25, Math.min(2, Math.sqrt(Math.abs(base.a * base.d - base.b * base.c)) || 1));
  const frame = view.pool.acquire(W * s, H * s);
  const f = ctx2d(frame);
  f.setTransform(s, 0, 0, s, 0, 0);
  f.fillStyle = background;
  f.fillRect(0, 0, W, H);
  const p = cam.params;
  const blades = p.blades >= 3 ? p.blades : 0;

  for (const layer of worldOrder(view)) {
    if (!effectiveVisible(view, layer)) continue;
    const def = view.engine.layerTypes.get(layer.type);
    if (def && !def.visual) continue;
    const props = view.props(layer);
    if (props.__span === false) continue;
    const pl = placement(view, layer);
    const centerDepth = toCamera(cam, pl.P)[2];
    if (centerDepth <= 1 && parallel(cam, pl)) continue;
    const blur = circleOfConfusion(cam, centerDepth);
    if (parallel(cam, pl)) {
      const A = planeAffine(cam, pl);
      if (!A) continue;
      if (blur < 0.4) {
        // Crisp: draw the element straight through the plane's transform.
        f.save();
        f.setTransform(s, 0, 0, s, 0, 0);
        f.transform(A[0], A[1], A[2], A[3], A[4], A[5]);
        drawSingleLayer(f, view, layer, view.layers);
        f.restore();
        continue;
      }
      const k = Math.sqrt(Math.abs(A[0] * A[3] - A[1] * A[2])) * s; // buffer pixels per page pixel on screen
      const sc = Math.max(0.1, Math.min(2, k));
      const pad = 24 + Math.ceil((blur * s) / Math.max(0.05, k) * 1.2);
      const r = renderLocal(view, layer, sc, pad);
      if (!r) continue;
      const img = blurCanvas(view, r.canvas, blur * s * (sc / Math.max(0.05, k)), blades);
      const M = multiply(A, r.m);
      f.save();
      f.setTransform(s, 0, 0, s, 0, 0);
      f.transform(M[0], M[1], M[2], M[3], M[4], M[5]);
      if (layer.blend && layer.blend !== 'normal') f.globalCompositeOperation = layer.blend as GlobalCompositeOperation;
      f.drawImage(img as any, -pad, -pad, r.size.width + pad * 2, r.size.height + pad * 2);
      f.restore();
      continue;
    }
    // Tilted plane: perspective with WebGL (or the affine map of its center, without WebGL).
    const sc = Math.max(0.25, Math.min(2, (cam.F / Math.max(50, centerDepth)) * s));
    const pad = 16 + Math.ceil(blur * 1.5);
    const r = renderLocal(view, layer, sc, pad);
    if (!r) continue;
    const img = blurCanvas(view, r.canvas, blur * sc, blades);
    const corner = (lx: number, ly: number) => { const q = apply(r.m, lx, ly); return placeOnPlane(pl, q.x, q.y); };
    const pts = [corner(-pad, -pad), corner(r.size.width + pad, -pad), corner(r.size.width + pad, r.size.height + pad), corner(-pad, r.size.height + pad)];
    planes ||= new PlaneRenderer();
    const clip = pts.map((w) => { const q = toCamera(cam, w); return [(2 * cam.F / W) * q[0], -(2 * cam.F / H) * q[1], q[2] - 2, q[2]] as [number, number, number, number]; });
    const glc = clip.some((c) => c[3] > 1) ? planes.draw(Math.round(W * s), Math.round(H * s), img, clip) : null;
    if (glc) {
      f.save();
      f.setTransform(1, 0, 0, 1, 0, 0);
      if (layer.blend && layer.blend !== 'normal') f.globalCompositeOperation = layer.blend as GlobalCompositeOperation;
      f.drawImage(glc as any, 0, 0);
      f.restore();
    } else {
      // Fallback: the affine map through three projected corners.
      const a = projectPoint(cam, pts[0]), b = projectPoint(cam, pts[1]), d = projectPoint(cam, pts[3]);
      if (!a || !b || !d) continue;
      const bw = r.size.width + pad * 2, bh = r.size.height + pad * 2;
      f.save();
      f.setTransform(s, 0, 0, s, 0, 0);
      f.transform((b.x - a.x) / bw, (b.y - a.y) / bw, (d.x - a.x) / bh, (d.y - a.y) / bh, a.x, a.y);
      f.drawImage(img as any, 0, 0, bw, bh);
      f.restore();
    }
  }

  // The camera's look: one pass when anything differs from neutral.
  const gain = exposureGain(p);
  const wb = whiteBalanceGain(p.whiteBalance, p.tint);
  const grain = isoGrain(p);
  let motion: [number, number] = [0, 0];
  const center = projectPoint(cam, [cam.C[0], cam.C[1], p.focusZ]);
  const prev = lastFrame.get(view);
  if (center && prev && prev.id === cam.id && view.time > prev.time && view.time - prev.time < 0.5 && p.motionBlur) {
    // Screen speed of the focus point the camera looked at last frame, times the shutter time.
    const was = projectPoint(cam, [prev.x, prev.y, p.focusZ]);
    if (was) {
      const dt = view.time - prev.time;
      const vx = (center.x - was.x) / dt, vy = (center.y - was.y) / dt;
      const len = Math.min(80, Math.hypot(vx, vy) / p.shutter);
      if (len > 0.75) { const k = len / Math.hypot(vx, vy); motion = [vx * k * s, -vy * k * s]; }
    }
  }
  lastFrame.set(view, { time: view.time, x: cam.C[0], y: cam.C[1], id: cam.id });
  const neutral = Math.abs(gain - 1) < 1e-3 && Math.abs(wb[0] - 1) + Math.abs(wb[1] - 1) + Math.abs(wb[2] - 1) < 3e-3 && Math.abs(p.contrast - 1) < 1e-3 && Math.abs(p.saturation - 1) < 1e-3
    && Math.abs(p.distortion) < 1e-3 && p.chromatic < 0.05 && p.vignette < 1e-3 && grain < 1e-3 && !motion[0] && !motion[1];
  let filmed: Canvas = frame;
  if (!neutral) {
    filmed = view.shaders.run(view.pool, CAMERA_POST, frame, {
      gain, wb, contrast: p.contrast, saturation: p.saturation, distortion: p.distortion, chroma: p.chromatic * s,
      vignette: p.vignette, vsoft: p.vignetteSoftness, grain, motion,
    }, view.time);
  }
  if (p.lut && p.lutAmount > 0) {
    const text = view.assets.text?.(p.lut);
    if (text) {
      const l = lutFromText(`${p.lut}:${text.length}:${text.slice(-64)}`, text);
      if (!('error' in l)) filmed = view.shaders.run(view.pool, LUT_SHADER, filmed, { size: l.lut.size, dim: l.lut.dim, amount: p.lutAmount }, view.time, l.atlas);
    }
  }
  // The camera's own effect graph (like a screen effect, only for this camera).
  const fx = cam.layer.effect as LayerEffect | null | undefined;
  if (fx) {
    if (filmed === frame) { /* applyScreenEffects works in place */ } else {
      const c = ctx2d(frame); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'copy'; c.drawImage(filmed as any, 0, 0); c.restore(); filmed = frame;
    }
    applyScreenEffects(filmed, view, [{ key: `camera:${cam.id}`, effect: fx }]);
  }

  ctx.save();
  ctx.drawImage(filmed as any, 0, 0, W, H);
  ctx.restore();
  // Elements fixed to the screen: text boxes, buttons… in layer order, above the filmed picture.
  for (const l of screenOrder(view)) drawSingleLayer(ctx, view, l, view.layers);
}

/* ------------------------------------------------------------------ */
/* Pointer through the camera                                             */
/* ------------------------------------------------------------------ */

/** The page point (as if there were no camera) under a screen point, for an element filmed by the camera. */
export function pagePointThroughCamera(view: SceneView, cam: CameraState, layer: Layer, sx: number, sy: number): { x: number; y: number } | null {
  const top = topLevelOf(view, layer);
  const pl = placement(view, top);
  if (parallel(cam, pl)) {
    const A = planeAffine(cam, pl);
    const inv = A && invert(A);
    return inv ? apply(inv, sx, sy) : null;
  }
  return planePointAt(cam, pl, sx, sy);
}

/** Is the screen point on the element, seen through the camera? */
export function layerContainsThroughCamera(view: SceneView, cam: CameraState, layer: Layer, sx: number, sy: number): boolean {
  if (isScreenLayer(view, layer)) return layerContains2D(view, layer, sx, sy);
  const q = pagePointThroughCamera(view, cam, layer, sx, sy);
  return !!q && layerContains2D(view, layer, q.x, q.y);
}

/** Layers to test for a pointer, topmost first: screen elements, then filmed elements front to back. */
export function pointerOrder(view: SceneView): Layer[] {
  const rank = new Map<string, number>();
  const world = worldOrder(view);
  world.forEach((l, i) => rank.set(l.id, i));
  const screen = screenOrder(view);
  screen.forEach((l, i) => rank.set(l.id, 100000 + i));
  const pos = new Map(view.layers.map((l, i) => [l.id, i]));
  return view.layers
    .filter((l) => !isCamera(l))
    .sort((a, b) => {
      const ra = rank.get(topLevelOf(view, a).id) ?? -1, rb = rank.get(topLevelOf(view, b).id) ?? -1;
      return rb - ra || pos.get(b.id)! - pos.get(a.id)!;
    });
}

/**
 * The page-plane outline of what a camera sees (where its picture corners meet the page, z = 0),
 * for the editor's camera frame. Null when a corner looks away from the page.
 */
export function cameraFrameOnPage(cam: CameraState, z = 0): { x: number; y: number }[] | null {
  const pl: Placement = { P: [0, 0, z], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], flat: true };
  const pts = [[0, 0], [cam.width, 0], [cam.width, cam.height], [0, cam.height]].map(([x, y]) => planePointAt(cam, pl, x, y));
  return pts.every(Boolean) ? (pts as { x: number; y: number }[]) : null;
}

/** Camera-space depth of an element's plane (for focusing on it). */
export function elementDepth(view: SceneView, cam: CameraState, layer: Layer): number {
  return toCamera(cam, placement(view, topLevelOf(view, layer)).P)[2];
}

/** World z of an element's plane (its focus distance setting). */
export function elementZ(view: SceneView, layer: Layer): number {
  return placement(view, topLevelOf(view, layer)).P[2];
}


