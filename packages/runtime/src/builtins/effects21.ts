/**
 * Effect nodes added in 2.1, in the spirit of node-based material editors:
 * coordinates, procedural noise and patterns, textures from images, per-pixel image math,
 * displacement and UV remapping, color ramps, LUTs (.cube), bloom, film grain, dithering —
 * and the transition nodes (last page, next page, progress, wipe by map, GL Transitions code).
 *
 * Image space: x to the right and y downwards, both 0..1 (a node's "center Y 0.3" is near the
 * top). In shaders `vec2 P = vec2(uv.x, 1.0 - uv.y)`.
 */
import type { Engine, EffectNodeDef, EffectPortDef } from '@vne/core';
import { num, parseColor } from '../math';
import { ctx2d, type Canvas } from '../effects';
import { lutFromText } from '../lut';

const img = (id = 'image', label = 'fx.port.image'): EffectPortDef => ({ id, label, type: 'image' });
const n = (id: string, label: string, def: number, min?: number, max?: number, step?: number): EffectPortDef => ({ id, label, type: 'number', default: def, min, max, step });
const col = (id: string, label: string, def: string): EffectPortDef => ({ id, label, type: 'color', default: def });
const sel = (id: string, label: string, opts: string[], def: string): EffectPortDef => ({ id, label, type: 'select', default: def, inlineOnly: true, options: opts.map((o) => ({ value: o, label: `fx.opt.${o}` })) });
const bool = (id: string, label: string, def = false): EffectPortDef => ({ id, label, type: 'boolean', default: def });
const OUT = [img('image', 'fx.port.result')];
const rgb = (c: any): [number, number, number, number] => { const x = parseColor(c); return [x.r / 255, x.g / 255, x.b / 255, x.a]; };
const deg = (v: any) => (num(v) * Math.PI) / 180;

/** A blank canvas the size of the graph's output (generators draw into it). */
function blank(ctx: any, like?: Canvas | null): Canvas {
  const w = like?.width || ctx.width || 256, h = like?.height || ctx.height || 256;
  return ctx.pool.acquire(w, h);
}
const run = (ctx: any, frag: string, input: Canvas, u: Record<string, any>, second?: Canvas | null, third?: Canvas | null): Canvas =>
  ctx.shaders.run(ctx.pool, frag, input, u, ctx.time, second || null, third || null);

const HASH = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float a = h21(p); return vec2(a, h21(p + a)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
 return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), u.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), u.x), u.y); }
vec2 grad2(vec2 p){ float a = h21(p) * 6.2831853; return vec2(cos(a), sin(a)); }
float pnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0);
 float a = dot(grad2(i), f), b = dot(grad2(i+vec2(1.0,0.0)), f-vec2(1.0,0.0)), c = dot(grad2(i+vec2(0.0,1.0)), f-vec2(0.0,1.0)), d = dot(grad2(i+vec2(1.0,1.0)), f-vec2(1.0,1.0));
 return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.7071 + 0.5; }`;
const LUMA = `float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }`;

const COORDS = `uniform float mode; uniform vec2 tile; uniform vec2 offset; uniform float rot; uniform vec2 center; uniform vec4 colA; uniform vec4 colB;
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y); float asp = u_size.x / max(1.0, u_size.y);
 vec2 q = P - center; q.x *= asp; float c = cos(rot), s = sin(rot); q = mat2(c, s, -s, c) * q; q.x /= asp;
 vec2 t = (q + center) * tile + offset; float v = 0.0; vec2 rg = vec2(0.0);
 vec2 d = (P - center) * vec2(asp, 1.0); float r = length(d); float ang = fract(atan(d.y, d.x) / 6.2831853 + 0.25 - rot / 6.2831853);
 if (mode < 0.5) rg = fract(t); else if (mode < 1.5) rg = vec2(ang, r * 2.0 / max(asp, 1.0));
 else if (mode < 2.5) v = fract(t.x); else if (mode < 3.5) v = fract(t.y); else if (mode < 4.5) v = clamp(r * 2.0 / max(asp, 1.0), 0.0, 1.0);
 else if (mode < 5.5) v = ang; else v = clamp((abs(d.x) + abs(d.y)) * 1.4142 / max(asp, 1.0), 0.0, 1.0);
 if (mode < 1.5) gl_FragColor = vec4(rg, 0.0, 1.0); else gl_FragColor = mix(colA, colB, v); }`;

const FRACTAL = `uniform float kind; uniform float scale; uniform float octaves; uniform float speed; uniform float contrast; uniform float brightness; uniform float seed; uniform vec2 offset; uniform vec4 colA; uniform vec4 colB;
${HASH}
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y) * u_size / max(1.0, scale) + offset + seed * 17.13; float z = u_time * speed;
 float sum = 0.0, amp = 0.5, norm = 0.0; vec2 p = P;
 for (int k = 0; k < 8; k++) { if (float(k) >= octaves) break;
  float v = pnoise(p + vec2(z * 0.7, -z * 0.45) * float(k + 1));
  if (kind > 1.5) v = 1.0 - abs(v * 2.0 - 1.0), v = v * v; else if (kind > 0.5) v = abs(v * 2.0 - 1.0);
  sum += v * amp; norm += amp; amp *= 0.5; p = p * 2.03 + vec2(1.7, 9.2); }
 float v = sum / max(1e-4, norm); v = (v - 0.5) * contrast + 0.5 + brightness; gl_FragColor = mix(colA, colB, clamp(v, 0.0, 1.0)); }`;

const VORONOI = `uniform float scale; uniform float jitter; uniform float mode; uniform float speed; uniform float seed;
${HASH}
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y) * u_size / max(1.0, scale) + seed * 3.7; vec2 i = floor(P), f = fract(P);
 float d1 = 8.0, d2 = 8.0; vec2 cell = vec2(0.0);
 for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 o = h22(i + g);
  o = 0.5 + (o - 0.5) * jitter + 0.35 * jitter * sin(u_time * speed + 6.2831 * o) * step(0.001, speed);
  float d = length(g + o - f); if (d < d1) { d2 = d1; d1 = d; cell = i + g; } else if (d < d2) d2 = d; }
 vec3 c; if (mode < 0.5) c = vec3(clamp(d1, 0.0, 1.0)); else if (mode < 1.5) c = vec3(1.0 - smoothstep(0.0, 0.08, d2 - d1));
 else if (mode < 2.5) c = vec3(h21(cell)); else c = vec3(h21(cell), h21(cell + 7.1), h21(cell + 3.3));
 gl_FragColor = vec4(c, 1.0); }`;

const PATTERN = `uniform float shape; uniform float size; uniform float rot; uniform float soft; uniform float fill; uniform vec4 colA; uniform vec4 colB;
void main(){ vec2 px = vec2(uv.x, 1.0 - uv.y) * u_size - u_size * 0.5; float c = cos(rot), s = sin(rot); px = mat2(c, s, -s, c) * px;
 vec2 q = px / max(1.0, size); vec2 f = fract(q) - 0.5; float sw = max(0.001, soft) * 0.5; float v;
 if (shape < 0.5) { vec2 k = floor(q); v = mod(k.x + k.y, 2.0); }
 else if (shape < 1.5) v = smoothstep(fill * 0.5 + sw, fill * 0.5 - sw, abs(fract(q.x) - 0.5));
 else if (shape < 2.5) v = smoothstep(fill * 0.5 + sw, fill * 0.5 - sw, length(f));
 else if (shape < 3.5) v = smoothstep(fill * 0.5 + sw, fill * 0.5 - sw, abs(fract(length(q)) - 0.5));
 else { vec2 a = abs(f); v = 1.0 - smoothstep(fill * 0.5 - sw, fill * 0.5 + sw, min(0.5 - a.x, 0.5 - a.y) * 2.0); }
 gl_FragColor = mix(colA, colB, v); }`;

const IMAGE_FIT = `uniform vec2 isize; uniform float fit; uniform float scale; uniform vec2 offset;
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y); float ca = u_size.x / max(1.0, u_size.y), ia = isize.x / max(1.0, isize.y);
 vec2 q = (P - 0.5 - offset) / max(0.001, scale);
 if (fit < 0.5) { if (ia > ca) q.x *= ca / ia; else q.y *= ia / ca; } else if (fit < 1.5) { if (ia > ca) q.y *= ia / ca; else q.x *= ca / ia; }
 else if (fit > 2.5) { q = q * u_size / isize; }
 vec2 t = q + 0.5; if (fit > 2.5) t = fract(t);
 if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) { gl_FragColor = vec4(0.0); return; }
 gl_FragColor = texture2D(u_image2, vec2(t.x, 1.0 - t.y)); }`;

const LUT = `uniform float size; uniform float dim; uniform float amount;
vec3 look(vec3 c){ c = clamp(c, 0.0, 1.0);
 if (dim < 2.0) { float sx = (size - 1.0) / size, o = 0.5 / size; return vec3(texture2D(u_image2, vec2(c.r * sx + o, 0.5)).r, texture2D(u_image2, vec2(c.g * sx + o, 0.5)).g, texture2D(u_image2, vec2(c.b * sx + o, 0.5)).b); }
 float b = c.b * (size - 1.0); float b0 = floor(b); float b1 = min(b0 + 1.0, size - 1.0); float f = b - b0;
 float x = c.r * (size - 1.0) + 0.5; float y = 1.0 - (c.g * (size - 1.0) + 0.5) / size;
 vec3 a = texture2D(u_image2, vec2((b0 * size + x) / (size * size), y)).rgb; vec3 d = texture2D(u_image2, vec2((b1 * size + x) / (size * size), y)).rgb;
 return mix(a, d, f); }
void main(){ vec4 c = texture2D(u_image, uv); vec3 v = c.rgb / max(c.a, 1e-4); gl_FragColor = vec4(mix(v, look(v), amount) * c.a, c.a); }`;

const RAMP = `uniform vec4 c0; uniform vec4 c1; uniform vec4 c2; uniform vec4 c3; uniform vec4 pos; uniform float interp; uniform float useAlpha; uniform float amount;
${LUMA}
vec4 seg(vec4 a, vec4 b, float p0, float p1, float t){ float k = clamp((t - p0) / max(1e-4, p1 - p0), 0.0, 1.0); if (interp > 1.5) k = step(1.0, k); else if (interp > 0.5) k = k * k * (3.0 - 2.0 * k); return mix(a, b, k); }
void main(){ vec4 s = texture2D(u_image, uv); vec3 v = s.rgb / max(s.a, 1e-4); float t = luma(v);
 vec4 r = t <= pos.x ? c0 : t <= pos.y ? seg(c0, c1, pos.x, pos.y, t) : t <= pos.z ? seg(c1, c2, pos.y, pos.z, t) : t <= pos.w ? seg(c2, c3, pos.z, pos.w, t) : c3;
 float a = useAlpha > 0.5 ? s.a * r.a : r.a; gl_FragColor = vec4(mix(v, r.rgb, amount) * a, a); }`;

const THRESHOLD = `uniform float level; uniform float soft; uniform float inv;
${LUMA}
void main(){ vec4 c = texture2D(u_image, uv); float l = luma(c.rgb / max(c.a, 1e-4)); float v = smoothstep(level - soft * 0.5 - 1e-4, level + soft * 0.5 + 1e-4, l);
 if (inv > 0.5) v = 1.0 - v; gl_FragColor = vec4(vec3(v) * c.a, c.a); }`;

const CHANNEL = `uniform float ch; uniform float asAlpha;
${LUMA}
vec3 hsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x); }
void main(){ vec4 c = texture2D(u_image, uv); vec3 v = c.rgb / max(c.a, 1e-4); float x;
 if (ch < 0.5) x = v.r; else if (ch < 1.5) x = v.g; else if (ch < 2.5) x = v.b; else if (ch < 3.5) x = c.a; else if (ch < 4.5) x = luma(v); else if (ch < 5.5) x = hsv(v).x; else x = hsv(v).y;
 if (asAlpha > 0.5) gl_FragColor = vec4(vec3(x), x); else gl_FragColor = vec4(vec3(x), 1.0); }`;

const BLOOM_PICK = `uniform float threshold; uniform float knee;
${LUMA}
void main(){ vec4 c = texture2D(u_image, uv); float l = luma(c.rgb); float k = smoothstep(threshold - knee, threshold + knee, l); gl_FragColor = vec4(c.rgb * k, c.a * k); }`;
const BLOOM_ADD = `uniform float intensity; uniform vec4 tint;
void main(){ vec4 c = texture2D(u_image, uv); vec4 b = texture2D(u_image2, uv); vec3 add = b.rgb * tint.rgb * intensity;
 gl_FragColor = vec4(c.rgb + add * (1.0 - c.rgb * 0.5), max(c.a, clamp(b.a * intensity, 0.0, 1.0))); }`;

const GRAIN = `uniform float amount; uniform float size; uniform float speed; uniform float colored;
${HASH}
void main(){ vec4 c = texture2D(u_image, uv); vec2 p = floor(vec2(uv.x, 1.0 - uv.y) * u_size / max(1.0, size)); float t = floor(u_time * speed * 24.0);
 vec3 g = colored > 0.5 ? vec3(h21(p + t), h21(p + t + 31.7), h21(p + t + 77.1)) : vec3(h21(p + t)); g = (g - 0.5) * amount;
 gl_FragColor = vec4(clamp(c.rgb + g * c.a, 0.0, 1.0), c.a); }`;

const DITHER = `uniform float levels; uniform float scale; uniform float mono;
${LUMA}
float bayer(vec2 p){ vec2 q = mod(p, 4.0); int x = int(q.x), y = int(q.y);
 if (y == 0) return x == 0 ? 0.0 : x == 1 ? 8.0 : x == 2 ? 2.0 : 10.0; if (y == 1) return x == 0 ? 12.0 : x == 1 ? 4.0 : x == 2 ? 14.0 : 6.0;
 if (y == 2) return x == 0 ? 3.0 : x == 1 ? 11.0 : x == 2 ? 1.0 : 9.0; return x == 0 ? 15.0 : x == 1 ? 7.0 : x == 2 ? 13.0 : 5.0; }
void main(){ vec2 px = floor(vec2(uv.x, 1.0 - uv.y) * u_size / max(1.0, scale)); vec4 c = texture2D(u_image, (px + 0.5) * max(1.0, scale) / u_size * vec2(1.0, -1.0) + vec2(0.0, 1.0));
 vec3 v = c.rgb / max(c.a, 1e-4); if (mono > 0.5) v = vec3(luma(v)); float L = max(1.0, levels - 1.0); float th = (bayer(px) + 0.5) / 16.0 - 0.5;
 v = floor(v * L + 0.5 + th) / L; gl_FragColor = vec4(clamp(v, 0.0, 1.0) * c.a, c.a); }`;

const DISPLACE = `uniform vec2 amount; uniform float mode; uniform float angle;
${LUMA}
void main(){ vec4 m = texture2D(u_image2, uv); vec2 d;
 if (mode < 0.5) d = (m.rg - 0.5) * 2.0; else { float l = (luma(m.rgb) - 0.5) * 2.0; d = vec2(cos(angle), sin(angle)) * l; }
 vec2 o = d * amount / u_size; gl_FragColor = texture2D(u_image, uv + vec2(o.x, -o.y)); }`;

const SAMPLE_UV = `uniform float wrap;
void main(){ vec4 m = texture2D(u_image2, uv); vec2 t = m.rg; if (wrap > 0.5) t = fract(t);
 if (wrap < 0.5 && (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0)) { gl_FragColor = vec4(0.0); return; }
 gl_FragColor = texture2D(u_image, vec2(t.x, 1.0 - t.y)) * m.a; }`;

const TRANSFORM = `uniform vec2 offset; uniform float scale; uniform float rot; uniform float wrap; uniform vec2 pan;
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y) * u_size; vec2 c = u_size * 0.5; vec2 q = P - c - (offset + pan * u_time) * u_size;
 float cs = cos(-rot), sn = sin(-rot); q = mat2(cs, sn, -sn, cs) * q / max(0.001, scale); vec2 t = (q + c) / u_size;
 if (wrap > 1.5) t = abs(mod(t + 1.0, 2.0) - 1.0); else if (wrap > 0.5) t = fract(t);
 else if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) { gl_FragColor = vec4(0.0); return; }
 gl_FragColor = texture2D(u_image, vec2(t.x, 1.0 - t.y)); }`;

const TWIRL = `uniform float angle; uniform float radius; uniform vec2 center;
void main(){ vec2 P = vec2(uv.x, 1.0 - uv.y) * u_size; vec2 c = center * u_size; vec2 d = P - c; float R = radius * min(u_size.x, u_size.y);
 float r = length(d); float k = clamp(1.0 - r / max(1.0, R), 0.0, 1.0); float a = angle * k * k; float cs = cos(a), sn = sin(a);
 vec2 q = c + mat2(cs, sn, -sn, cs) * d; vec2 t = q / u_size; gl_FragColor = texture2D(u_image, vec2(t.x, 1.0 - t.y)); }`;

const IMAGE_MATH = `uniform float op; uniform float value; uniform float hasB; uniform float clampIt;
void main(){ vec4 A = texture2D(u_image, uv); vec4 Bt = texture2D(u_image2, uv); vec3 a = A.rgb / max(A.a, 1e-4); vec3 b = hasB > 0.5 ? Bt.rgb / max(Bt.a, 1e-4) : vec3(value);
 vec3 r;
 if (op < 0.5) r = a + b; else if (op < 1.5) r = a - b; else if (op < 2.5) r = a * b; else if (op < 3.5) r = a / max(b, vec3(1e-4));
 else if (op < 4.5) r = min(a, b); else if (op < 5.5) r = max(a, b); else if (op < 6.5) r = abs(a - b); else if (op < 7.5) r = 1.0 - (1.0 - a) * (1.0 - b);
 else if (op < 8.5) r = pow(max(a, 0.0), b); else if (op < 9.5) r = smoothstep(b - 0.1, b + 0.1, a); else if (op < 10.5) r = step(b, a);
 else if (op < 11.5) r = 1.0 - a; else if (op < 12.5) r = fract(a * b); else r = sin(a * b * 6.2831853) * 0.5 + 0.5;
 if (clampIt > 0.5) r = clamp(r, 0.0, 1.0); float al = hasB > 0.5 ? max(A.a, Bt.a) : A.a; gl_FragColor = vec4(r * al, al); }`;

const LERP = `uniform float amount; uniform float hasMask;
${LUMA}
void main(){ vec4 a = texture2D(u_image, uv); vec4 b = texture2D(u_image2, uv); float k = amount; if (hasMask > 0.5) { vec4 m = texture2D(u_image3, uv); k *= luma(m.rgb) * m.a + (1.0 - m.a) * 0.0; }
 gl_FragColor = mix(a, b, clamp(k, 0.0, 1.0)); }`;

const WIPE = `uniform float progress; uniform float soft; uniform float inv; uniform vec4 edge; uniform float edgeW;
${LUMA}
void main(){ vec4 a = texture2D(u_image, uv); vec4 b = texture2D(u_image2, uv); vec4 m = texture2D(u_image3, uv); float v = luma(m.rgb); if (inv > 0.5) v = 1.0 - v;
 float s = max(0.0005, soft); float p = progress * (1.0 + 2.0 * s + edgeW) - s; float k = smoothstep(v - s, v + s, p);
 vec4 col = mix(a, b, k); float rim = edgeW > 0.0 ? (smoothstep(v - s, v + s, p) - smoothstep(v - s, v + s, p - edgeW)) : 0.0;
 gl_FragColor = vec4(mix(col.rgb, edge.rgb, clamp(rim, 0.0, 1.0) * edge.a), max(col.a, rim * edge.a)); }`;

/** GL Transitions (gl-transitions.com) and similar code: `vec4 transition(vec2 uv)` with getFromColor / getToColor / progress / ratio. */
export function glTransitionSource(code: string): { frag: string; uniforms: { name: string; type: string; value: number[] }[] } {
  const uniforms: { name: string; type: string; value: number[] }[] = [];
  const body = code.replace(/^\s*uniform\s+(float|int|bool|vec2|vec3|vec4|ivec2)\s+(\w+)\s*;[ \t]*(?:\/\/\s*=\s*([^\n]*))?/gm, (_m, type, name, def) => {
    if (name === 'progress' || name === 'ratio') return '';
    const nums = String(def || '').replace(/\b[a-z]+\d*\s*\(/gi, '(').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) || [];
    const value = def && /true/.test(def) ? [1] : nums.length ? nums : [0];
    const t = type === 'int' || type === 'bool' ? 'float' : type === 'ivec2' ? 'vec2' : type;
    uniforms.push({ name, type: t, value });
    return `uniform ${t} ${name};`;
  }).replace(/\bivec2\b/g, 'vec2').replace(/^\s*precision\s+\w+\s+float\s*;/gm, '');
  const frag = `uniform float progress; uniform float ratio;
vec4 getFromColor(vec2 p){ return texture2D(u_image, p); }
vec4 getToColor(vec2 p){ return texture2D(u_image2, p); }
${body}
void main(){ gl_FragColor = transition(uv); }`;
  return { frag, uniforms };
}

/** Name = value pairs typed on a GL Transitions node ("smoothness = 0.3; direction = 1, 0"). */
function parseOverrides(s: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const part of String(s || '').split(/[;\n]/)) {
    const m = /^\s*(\w+)\s*[=:]\s*(.+)$/.exec(part);
    if (!m) continue;
    const nums = m[2].replace(/\b[a-z]+\d*\s*\(/gi, '(').match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) || (/true/.test(m[2]) ? [1] : /false/.test(m[2]) ? [0] : []);
    if (nums.length) out[m[1]] = nums;
  }
  return out;
}

export const GL_TRANSITION_EXAMPLE = `// A GL Transitions shader: vec4 transition(vec2 uv)
uniform float smoothness; // = 0.3
uniform vec2 center; // = vec2(0.5, 0.5)
vec4 transition(vec2 uv) {
  float d = distance(uv, center) / 0.7071;
  float m = smoothstep(-smoothness, 0.0, progress * (1.0 + smoothness) - d);
  return mix(getFromColor(uv), getToColor(uv), m);
}`;

export function registerEffects21(engine: Engine): void {
  const R = (def: EffectNodeDef) => engine.effectNodes.register(def, 'core');
  const W = (ctx: any, i: any) => blank(ctx, i.image || ctx.input || ctx.transition?.to);

  /* Generators ----------------------------------------------------------------- */
  R({ id: 'fx.coords', label: 'fx.coords', category: 'generate',
    inputs: [sel('mode', 'fx.port.mode', ['uv', 'polar', 'linearX', 'linearY', 'radial', 'angle', 'diamond'], 'uv'), n('tileX', 'fx.port.tileX', 1, -100, 100, 0.1), n('tileY', 'fx.port.tileY', 1, -100, 100, 0.1),
      n('offsetX', 'fx.port.offsetX', 0, -100, 100, 0.01), n('offsetY', 'fx.port.offsetY', 0, -100, 100, 0.01), n('rotation', 'fx.port.rotation', 0, -3600, 3600, 1), n('cx', 'fx.port.centerX', 0.5, -1, 2, 0.01), n('cy', 'fx.port.centerY', 0.5, -1, 2, 0.01),
      col('colorA', 'fx.port.colorA', '#000000'), col('colorB', 'fx.port.colorB', '#ffffff')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: run(ctx, COORDS, W(ctx, i), { mode: ['uv', 'polar', 'linearX', 'linearY', 'radial', 'angle', 'diamond'].indexOf(i.mode || 'uv'), tile: [num(i.tileX, 1), num(i.tileY, 1)], offset: [num(i.offsetX), num(i.offsetY)], rot: deg(i.rotation), center: [num(i.cx, 0.5), num(i.cy, 0.5)], colA: rgb(i.colorA ?? '#000000'), colB: rgb(i.colorB ?? '#ffffff') }) }) });
  R({ id: 'fx.fractalNoise', label: 'fx.fractalNoise', category: 'generate', animated: true,
    inputs: [sel('kind', 'fx.port.noiseType', ['basic', 'turbulent', 'ridged'], 'basic'), n('scale', 'fx.port.size', 120, 1, 4000, 1), n('octaves', 'fx.port.octaves', 5, 1, 8, 1), n('speed', 'fx.port.evolution', 0.3, -20, 20, 0.05),
      n('contrast', 'fx.port.contrast', 1, 0, 10, 0.05), n('brightness', 'fx.port.brightness', 0, -1, 1, 0.01), n('seed', 'fx.port.seed', 1, 0, 1000, 1), n('offsetX', 'fx.port.offsetX', 0, -1e4, 1e4, 0.1), n('offsetY', 'fx.port.offsetY', 0, -1e4, 1e4, 0.1),
      col('colorA', 'fx.port.colorA', '#000000'), col('colorB', 'fx.port.colorB', '#ffffff')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: run(ctx, FRACTAL, W(ctx, i), { kind: ['basic', 'turbulent', 'ridged'].indexOf(i.kind || 'basic'), scale: num(i.scale, 120), octaves: num(i.octaves, 5), speed: num(i.speed, 0.3), contrast: num(i.contrast, 1), brightness: num(i.brightness), seed: num(i.seed, 1), offset: [num(i.offsetX), num(i.offsetY)], colA: rgb(i.colorA ?? '#000000'), colB: rgb(i.colorB ?? '#ffffff') }) }) });
  R({ id: 'fx.voronoi', label: 'fx.voronoi', category: 'generate', animated: true,
    inputs: [sel('mode', 'fx.port.mode', ['distance', 'edges', 'cells', 'colors'], 'distance'), n('scale', 'fx.port.size', 80, 2, 4000, 1), n('jitter', 'fx.port.randomness', 1, 0, 1, 0.01), n('speed', 'fx.port.speed', 0, -20, 20, 0.05), n('seed', 'fx.port.seed', 1, 0, 1000, 1)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: run(ctx, VORONOI, W(ctx, i), { mode: ['distance', 'edges', 'cells', 'colors'].indexOf(i.mode || 'distance'), scale: num(i.scale, 80), jitter: num(i.jitter, 1), speed: num(i.speed), seed: num(i.seed, 1) }) }) });
  R({ id: 'fx.pattern', label: 'fx.pattern', category: 'generate',
    inputs: [sel('shape', 'fx.port.shape', ['checker', 'stripes', 'dots', 'rings', 'grid'], 'stripes'), n('size', 'fx.port.size', 40, 1, 4000, 1), n('angle', 'fx.port.angle', 0, -360, 360, 1),
      n('fill', 'fx.port.fill', 0.5, 0, 1, 0.01), n('soft', 'fx.port.softness', 0.05, 0, 1, 0.01), col('colorA', 'fx.port.colorA', '#000000'), col('colorB', 'fx.port.colorB', '#ffffff')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: run(ctx, PATTERN, W(ctx, i), { shape: ['checker', 'stripes', 'dots', 'rings', 'grid'].indexOf(i.shape || 'stripes'), size: num(i.size, 40), rot: deg(i.angle), fill: num(i.fill, 0.5), soft: num(i.soft, 0.05), colA: rgb(i.colorA ?? '#000000'), colB: rgb(i.colorB ?? '#ffffff') }) }) });
  R({ id: 'fx.image', label: 'fx.imageTexture', category: 'generate',
    inputs: [{ id: 'asset', label: 'fx.port.picture', type: 'asset', assetKind: 'image', inlineOnly: true, default: '' }, sel('fit', 'fx.port.fit', ['contain', 'cover', 'stretch', 'tile'], 'cover'),
      n('scale', 'fx.port.scale', 1, 0.01, 100, 0.01), n('offsetX', 'fx.port.offsetX', 0, -10, 10, 0.01), n('offsetY', 'fx.port.offsetY', 0, -10, 10, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => {
      const pic = ctx.assets?.image?.(i.asset);
      const out = W(ctx, i);
      if (!pic) return { image: out };
      return { image: run(ctx, IMAGE_FIT, out, { isize: [pic.naturalWidth || pic.width || 1, pic.naturalHeight || pic.height || 1], fit: ['contain', 'cover', 'stretch', 'tile'].indexOf(i.fit || 'cover'), scale: num(i.scale, 1), offset: [num(i.offsetX), num(i.offsetY)] }, pic) };
    } });

  /* Color ------------------------------------------------------------------------- */
  R({ id: 'fx.lut', label: 'fx.lut', category: 'color',
    inputs: [img(), { id: 'asset', label: 'fx.port.lutFile', type: 'asset', assetKind: 'lut', inlineOnly: true, default: '' }, n('amount', 'fx.port.amount', 1, 0, 1, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => {
      if (!i.image || !i.asset) return { image: i.image };
      const text = ctx.assets?.text?.(i.asset);
      if (!text) return { image: i.image };
      const l = lutFromText(`${i.asset}:${text.length}:${text.slice(-64)}`, text);
      if ('error' in l) { ctx.errors?.push(`LUT: ${l.error}`); return { image: i.image }; }
      return { image: run(ctx, LUT, i.image, { size: l.lut.size, dim: l.lut.dim, amount: num(i.amount, 1) }, l.atlas) };
    } });
  R({ id: 'fx.colorRamp', label: 'fx.colorRamp', category: 'color',
    inputs: [img(), col('c0', 'fx.port.stop1', '#000000'), n('p0', 'fx.port.at1', 0, 0, 1, 0.01), col('c1', 'fx.port.stop2', '#3a2a7a'), n('p1', 'fx.port.at2', 0.35, 0, 1, 0.01),
      col('c2', 'fx.port.stop3', '#e0607e'), n('p2', 'fx.port.at3', 0.7, 0, 1, 0.01), col('c3', 'fx.port.stop4', '#ffe9b0'), n('p3', 'fx.port.at4', 1, 0, 1, 0.01),
      sel('interp', 'fx.port.interpolation', ['linear', 'smooth', 'constant'], 'linear'), bool('useAlpha', 'fx.port.keepAlpha', true), n('amount', 'fx.port.amount', 1, 0, 1, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, RAMP, i.image, { c0: rgb(i.c0 ?? '#000'), c1: rgb(i.c1 ?? '#3a2a7a'), c2: rgb(i.c2 ?? '#e0607e'), c3: rgb(i.c3 ?? '#ffe9b0'),
      pos: [num(i.p0), Math.max(num(i.p0), num(i.p1, 0.35)), Math.max(num(i.p1, 0.35), num(i.p2, 0.7)), Math.max(num(i.p2, 0.7), num(i.p3, 1))], interp: ['linear', 'smooth', 'constant'].indexOf(i.interp || 'linear'), useAlpha: i.useAlpha === false ? 0 : 1, amount: num(i.amount, 1) }) : null }) });
  R({ id: 'fx.threshold', label: 'fx.threshold', category: 'color',
    inputs: [img(), n('level', 'fx.port.level', 0.5, 0, 1, 0.01), n('soft', 'fx.port.softness', 0.02, 0, 1, 0.01), bool('invert', 'fx.port.invert')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, THRESHOLD, i.image, { level: num(i.level, 0.5), soft: num(i.soft, 0.02), inv: i.invert ? 1 : 0 }) : null }) });
  R({ id: 'fx.channel', label: 'fx.channel', category: 'color',
    inputs: [img(), sel('channel', 'fx.port.channel', ['red', 'green', 'blue', 'alpha', 'luminance', 'hue', 'saturation'], 'luminance'), bool('asAlpha', 'fx.port.asAlpha')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, CHANNEL, i.image, { ch: ['red', 'green', 'blue', 'alpha', 'luminance', 'hue', 'saturation'].indexOf(i.channel || 'luminance'), asAlpha: i.asAlpha ? 1 : 0 }) : null }) });

  /* Filters ------------------------------------------------------------------------- */
  R({ id: 'fx.bloom', label: 'fx.bloom', category: 'filter',
    inputs: [img(), n('threshold', 'fx.port.threshold', 0.7, 0, 1, 0.01), n('radius', 'fx.port.radius', 18, 0, 200, 1), n('intensity', 'fx.port.intensity', 1.2, 0, 10, 0.05), col('tint', 'fx.port.color', '#ffffff')],
    outputs: OUT,
    evaluate: (ctx, i) => {
      if (!i.image) return { image: null };
      const bright = run(ctx, BLOOM_PICK, i.image, { threshold: num(i.threshold, 0.7), knee: 0.08 });
      const blurred = ctx.pool.acquire(bright.width, bright.height);
      const g = ctx2d(blurred);
      g.filter = `blur(${Math.max(0, num(i.radius, 18))}px)`;
      g.drawImage(bright as any, 0, 0);
      g.filter = 'none';
      return { image: run(ctx, BLOOM_ADD, i.image, { intensity: num(i.intensity, 1.2), tint: rgb(i.tint ?? '#ffffff') }, blurred) };
    } });
  R({ id: 'fx.grain', label: 'fx.grain', category: 'filter', animated: true,
    inputs: [img(), n('amount', 'fx.port.amount', 0.12, 0, 1, 0.01), n('size', 'fx.port.size', 1.5, 1, 20, 0.1), n('speed', 'fx.port.speed', 1, 0, 10, 0.1), bool('colored', 'fx.port.colored')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, GRAIN, i.image, { amount: num(i.amount, 0.12), size: num(i.size, 1.5), speed: num(i.speed, 1), colored: i.colored ? 1 : 0 }) : null }) });
  R({ id: 'fx.dither', label: 'fx.dither', category: 'filter',
    inputs: [img(), n('levels', 'fx.port.levels', 4, 2, 64, 1), n('scale', 'fx.port.pixelSize', 2, 1, 32, 1), bool('mono', 'fx.port.monochrome')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, DITHER, i.image, { levels: num(i.levels, 4), scale: num(i.scale, 2), mono: i.mono ? 1 : 0 }) : null }) });

  /* Distort ------------------------------------------------------------------------- */
  R({ id: 'fx.displaceMap', label: 'fx.displaceMap', category: 'distort',
    inputs: [img(), img('map', 'fx.port.map'), sel('mode', 'fx.port.mode', ['redGreen', 'luminance'], 'luminance'), n('amountX', 'fx.port.amountX', 30, -2000, 2000, 1), n('amountY', 'fx.port.amountY', 30, -2000, 2000, 1), n('angle', 'fx.port.angle', 0, -360, 360, 1)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image && i.map ? run(ctx, DISPLACE, i.image, { amount: [num(i.amountX, 30), num(i.amountY, 30)], mode: i.mode === 'redGreen' ? 0 : 1, angle: deg(i.angle) }, i.map) : i.image }) });
  R({ id: 'fx.sampleUV', label: 'fx.sampleUV', category: 'distort',
    inputs: [img(), img('uv', 'fx.port.uvMap'), sel('wrap', 'fx.port.wrap', ['clamp', 'repeat'], 'repeat')],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image && i.uv ? run(ctx, SAMPLE_UV, i.image, { wrap: i.wrap === 'clamp' ? 0 : 1 }, i.uv) : i.image }) });
  R({ id: 'fx.transform', label: 'fx.transform', category: 'distort', animated: true,
    inputs: [img(), n('x', 'fx.port.moveX', 0, -100, 100, 0.01), n('y', 'fx.port.moveY', 0, -100, 100, 0.01), n('scale', 'fx.port.scale', 1, 0.01, 100, 0.01), n('rotation', 'fx.port.rotation', 0, -3600, 3600, 1),
      sel('wrap', 'fx.port.wrap', ['none', 'repeat', 'mirror'], 'none'), n('panX', 'fx.port.panX', 0, -100, 100, 0.01), n('panY', 'fx.port.panY', 0, -100, 100, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, TRANSFORM, i.image, { offset: [num(i.x), num(i.y)], scale: num(i.scale, 1), rot: deg(i.rotation), wrap: ['none', 'repeat', 'mirror'].indexOf(i.wrap || 'none'), pan: [num(i.panX), num(i.panY)] }) : null }) });
  R({ id: 'fx.twirl', label: 'fx.twirl', category: 'distort',
    inputs: [img(), n('angle', 'fx.port.angle', 180, -3600, 3600, 1), n('radius', 'fx.port.radiusRel', 0.5, 0, 3, 0.01), n('cx', 'fx.port.centerX', 0.5, 0, 1, 0.01), n('cy', 'fx.port.centerY', 0.5, 0, 1, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? run(ctx, TWIRL, i.image, { angle: deg(i.angle ?? 180), radius: num(i.radius, 0.5), center: [num(i.cx, 0.5), num(i.cy, 0.5)] }) : null }) });

  /* Composite ------------------------------------------------------------------------ */
  const MATH = ['add', 'subtract', 'multiply', 'divide', 'min', 'max', 'difference', 'screen', 'power', 'smoothstep', 'step', 'oneMinus', 'fract', 'sine'];
  R({ id: 'fx.imageMath', label: 'fx.imageMath', category: 'composite',
    inputs: [img('a', 'fx.port.imageA'), img('b', 'fx.port.imageB'), sel('op', 'fx.port.op', MATH, 'multiply'), n('value', 'fx.port.valueB', 1, -1e4, 1e4, 0.05), bool('clamp', 'fx.port.clamp', true)],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.a ? run(ctx, IMAGE_MATH, i.a, { op: Math.max(0, MATH.indexOf(i.op || 'multiply')), value: num(i.value, 1), hasB: i.b ? 1 : 0, clampIt: i.clamp === false ? 0 : 1 }, i.b || null) : null }) });
  R({ id: 'fx.lerp', label: 'fx.lerp', category: 'composite',
    inputs: [img('a', 'fx.port.imageA'), img('b', 'fx.port.imageB'), img('mask', 'fx.port.mask'), n('amount', 'fx.port.amount', 0.5, 0, 1, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => {
      if (!i.a && !i.b) return { image: null };
      const a = i.a || blank(ctx, i.b), b = i.b || blank(ctx, i.a);
      return { image: run(ctx, LERP, a, { amount: num(i.amount, 0.5), hasMask: i.mask ? 1 : 0 }, b, i.mask || null) };
    } });

  /* Transitions ------------------------------------------------------------------------ */
  const T = ['transition'] as const;
  R({ id: 'tr.from', label: 'tr.from', category: 'transition', kinds: [...T], inputs: [], outputs: [img('image', 'tr.port.lastPage')],
    evaluate: (ctx) => ({ image: ctx.transition?.from || null }) });
  R({ id: 'tr.to', label: 'tr.to', category: 'transition', kinds: [...T], inputs: [], outputs: [img('image', 'tr.port.nextPage')],
    evaluate: (ctx) => ({ image: ctx.transition?.to || null }) });
  R({ id: 'tr.progress', label: 'tr.progress', category: 'transition', kinds: [...T], animated: true, inputs: [],
    outputs: [{ id: 'value', label: 'tr.port.progress', type: 'number' }, { id: 'eased', label: 'tr.port.eased', type: 'number' }, { id: 'seconds', label: 'tr.port.seconds', type: 'number' }],
    evaluate: (ctx) => { const p = Math.max(0, Math.min(1, num(ctx.transition?.progress))); return { value: p, eased: p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2, seconds: p * num(ctx.transition?.duration, 1) }; } });
  R({ id: 'tr.wipe', label: 'tr.wipe', category: 'transition', kinds: [...T],
    inputs: [img('from', 'tr.port.lastPage'), img('to', 'tr.port.nextPage'), img('map', 'tr.port.map'), n('progress', 'tr.port.progress', 0.5, 0, 1, 0.01), n('soft', 'fx.port.softness', 0.08, 0, 1, 0.01),
      bool('invert', 'fx.port.invert'), col('edge', 'fx.port.edgeColor', 'rgba(255,255,255,0)'), n('edgeWidth', 'fx.port.edgeWidth', 0, 0, 0.5, 0.01)],
    outputs: OUT,
    evaluate: (ctx, i) => {
      const from = i.from || ctx.transition?.from, to = i.to || ctx.transition?.to;
      if (!from || !to) return { image: to || from || null };
      if (!i.map) { const p = Math.max(0, Math.min(1, num(i.progress, 0.5))); return { image: run(ctx, LERP, from, { amount: p, hasMask: 0 }, to) }; }
      return { image: run(ctx, WIPE, from, { progress: Math.max(0, Math.min(1, num(i.progress, 0.5))), soft: num(i.soft, 0.08), inv: i.invert ? 1 : 0, edge: rgb(i.edge ?? 'rgba(255,255,255,0)'), edgeW: num(i.edgeWidth) }, to, i.map) };
    } });
  R({ id: 'tr.glsl', label: 'tr.glsl', category: 'transition', kinds: [...T], animated: true,
    inputs: [img('from', 'tr.port.lastPage'), img('to', 'tr.port.nextPage'), n('progress', 'tr.port.progress', 0.5, 0, 1, 0.01),
      { id: 'code', label: 'fx.port.code', type: 'string', inlineOnly: true, default: GL_TRANSITION_EXAMPLE }, { id: 'params', label: 'tr.port.params', type: 'string', inlineOnly: true, default: '' }],
    outputs: OUT,
    evaluate: (ctx, i) => {
      const from = i.from || ctx.transition?.from, to = i.to || ctx.transition?.to;
      if (!from || !to) return { image: to || from || null };
      const { frag, uniforms } = glTransitionSource(String(i.code || ''));
      const over = parseOverrides(i.params);
      const u: Record<string, any> = { progress: Math.max(0, Math.min(1, num(i.progress, 0.5))), ratio: from.width / Math.max(1, from.height) };
      for (const x of uniforms) {
        const v = over[x.name] || x.value;
        const size = x.type === 'vec2' ? 2 : x.type === 'vec3' ? 3 : x.type === 'vec4' ? 4 : 1;
        u[x.name] = size === 1 ? num(v[0]) : Array.from({ length: size }, (_, k) => num(v[k] ?? v[0]));
      }
      const out = run(ctx, frag, from, u, to);
      const err = ctx.shaders.compileError(frag);
      if (err) ctx.errors?.push(`GLSL: ${err.split('\n')[0]}`);
      return { image: out };
    } });

  // Element-only and screen-only inputs.
  const input = engine.effectNodes.get('fx.input');
  if (input) input.kinds = ['effect', 'post'];
}

/** The LUT shader (u_image2 = the table atlas from lutFromText), shared with cameras (2.2). */
export const LUT_SHADER = LUT;
