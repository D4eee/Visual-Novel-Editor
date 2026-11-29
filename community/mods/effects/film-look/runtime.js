// @ts-check
/**
 * Film look: effect nodes (Canvas 2D and GLSL). Image values are canvases; scratch canvases
 * come from ctx.pool, shaders run through ctx.shaders.run().
 *
 * @param {any} api the module runtime API
 */
export function activate(api) {
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const img = (id = 'image', label = 'film.image') => ({ id, label, type: 'image' });
  const n = (id, label, def, min, max, step) => ({ id, label: `film.${label}`, type: 'number', default: def, min, max, step });
  const OUT = [img('image', 'film.result')];

  const GRAIN = `uniform float amount; uniform float size; uniform float mono;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + floor(u_time * 24.0) * 3.7) * 43758.5453); }
void main(){ vec4 c = texture2D(u_image, uv); vec2 p = floor(uv * u_size / max(1.0, size));
 vec3 g = mono > 0.5 ? vec3(h(p)) : vec3(h(p), h(p + 7.1), h(p + 13.7));
 gl_FragColor = vec4(clamp(c.rgb + (g - 0.5) * amount * c.a, 0.0, 1.0), c.a); }`;
  api.effects.register({
    id: 'grain', label: 'film.grain', category: 'filter', animated: true,
    inputs: [img(), n('amount', 'amount', 0.18, 0, 1, 0.01), n('size', 'grainSize', 1.5, 1, 8, 0.1), { id: 'mono', label: 'film.mono', type: 'boolean', default: true }],
    outputs: OUT,
    evaluate: (ctx, i) => ({ image: i.image ? ctx.shaders.run(ctx.pool, GRAIN, i.image, { amount: num(i.amount, 0.18), size: num(i.size, 1.5), mono: i.mono ? 1 : 0 }, ctx.time) : null }),
  });

  api.effects.register({
    id: 'lightLeak', label: 'film.lightLeak', category: 'generate', animated: true,
    inputs: [img(), { id: 'color', label: 'film.color', type: 'color', default: '#ff8a3d' }, n('amount', 'amount', 0.55, 0, 1, 0.01), n('speed', 'speed', 0.15, 0, 4, 0.01)],
    outputs: OUT,
    evaluate(ctx, i) {
      const src = i.image;
      if (!src) return { image: null };
      const out = ctx.pool.acquire(src.width, src.height);
      const c = out.getContext('2d');
      c.drawImage(src, 0, 0);
      const t = ctx.time * num(i.speed, 0.15);
      const x = (0.5 + Math.sin(t * 2.1) * 0.6) * out.width, y = (0.3 + Math.cos(t * 1.3) * 0.5) * out.height;
      const g = c.createRadialGradient(x, y, 0, x, y, Math.max(out.width, out.height) * 0.7);
      g.addColorStop(0, i.color); g.addColorStop(1, 'rgba(0,0,0,0)');
      // Only where the element is drawn (source-atop), lightly over it.
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = Math.max(0, Math.min(1, num(i.amount, 0.55)));
      c.fillStyle = g;
      c.fillRect(0, 0, out.width, out.height);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      return { image: out };
    },
  });

  api.effects.register({
    id: 'letterbox', label: 'film.letterbox', category: 'composite',
    inputs: [img(), n('ratio', 'ratio', 2.39, 1, 4, 0.01), { id: 'color', label: 'film.color', type: 'color', default: '#000000' }],
    outputs: OUT,
    evaluate(ctx, i) {
      const src = i.image;
      if (!src) return { image: null };
      const out = ctx.pool.acquire(src.width, src.height);
      const c = out.getContext('2d');
      c.drawImage(src, 0, 0);
      const h = Math.min(src.height, src.width / Math.max(1, num(i.ratio, 2.39)));
      const bar = Math.max(0, (src.height - h) / 2);
      c.fillStyle = i.color;
      c.fillRect(0, 0, src.width, bar);
      c.fillRect(0, src.height - bar, src.width, bar);
      return { image: out };
    },
  });

  api.effects.register({
    id: 'gateWeave', label: 'film.gateWeave', category: 'distort', animated: true,
    inputs: [img(), n('amount', 'amount', 2, 0, 20, 0.1)],
    outputs: OUT,
    evaluate(ctx, i) {
      const src = i.image;
      if (!src) return { image: null };
      const out = ctx.pool.acquire(src.width, src.height);
      const c = out.getContext('2d');
      const f = Math.floor(ctx.time * 24);
      const r = (k) => { const v = Math.sin(f * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };
      const a = num(i.amount, 2);
      c.drawImage(src, r(1) * a, r(2) * a);
      return { image: out };
    },
  });
}
