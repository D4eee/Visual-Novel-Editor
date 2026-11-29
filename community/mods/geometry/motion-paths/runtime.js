// @ts-check
/**
 * Motion paths: geometry nodes (API 1.8) that output an offset vector over time.
 * Connect the Offset output to "Move element" (one element) or "Change copies" (every copy:
 * the copy's index shifts its phase, so copies follow each other along the path).
 *
 * @param {any} api the module runtime API
 */
export function activate(api) {
  const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) ? Number(v) : d);
  const n = (id, label, def, min, max, step) => ({ id, label: `mp.${label}`, type: 'number', default: def, min, max, step });
  const OUT = [{ id: 'offset', label: 'mp.offset', type: 'vector' }, { id: 'angle', label: 'mp.angle', type: 'number' }];
  // Phase of the current copy: copies are spread evenly around one loop.
  const phase = (ctx, spread) => (ctx.instance.count > 1 ? (ctx.instance.index / ctx.instance.count) * num(spread, 1) : 0);
  const heading = (dx, dy) => (Math.atan2(dy, dx) * 180) / Math.PI;

  api.geometry.register({
    id: 'orbit', label: 'mp.orbit', category: 'module',
    inputs: [n('radiusX', 'radiusX', 120, 0, 4000, 1), n('radiusY', 'radiusY', 60, 0, 4000, 1), n('speed', 'turnsPerSecond', 0.25, -10, 10, 0.01), n('tilt', 'tilt', 0, -360, 360, 1), n('spread', 'spread', 1, 0, 4, 0.05)],
    outputs: OUT,
    evaluate(ctx, i) {
      const a = (ctx.time * num(i.speed, 0.25) + phase(ctx, i.spread)) * Math.PI * 2;
      const t = (num(i.tilt) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
      const x = Math.cos(a) * num(i.radiusX, 120), y = Math.sin(a) * num(i.radiusY, 60);
      const dx = -Math.sin(a) * num(i.radiusX, 120), dy = Math.cos(a) * num(i.radiusY, 60);
      return { offset: { x: x * c - y * s, y: x * s + y * c }, angle: heading(dx * c - dy * s, dx * s + dy * c) };
    },
  });

  api.geometry.register({
    id: 'lissajous', label: 'mp.lissajous', category: 'module',
    inputs: [n('width', 'width', 300, 0, 4000, 1), n('height', 'height', 160, 0, 4000, 1), n('a', 'freqX', 3, 0, 20, 1), n('b', 'freqY', 2, 0, 20, 1), n('speed', 'speed', 0.1, -10, 10, 0.01), n('spread', 'spread', 1, 0, 4, 0.05)],
    outputs: OUT,
    evaluate(ctx, i) {
      const t = (ctx.time * num(i.speed, 0.1) + phase(ctx, i.spread)) * Math.PI * 2;
      const A = num(i.a, 3), B = num(i.b, 2), W = num(i.width, 300) / 2, H = num(i.height, 160) / 2;
      return { offset: { x: Math.sin(A * t + Math.PI / 2) * W, y: Math.sin(B * t) * H }, angle: heading(A * Math.cos(A * t + Math.PI / 2) * W, B * Math.cos(B * t) * H) };
    },
  });

  api.geometry.register({
    id: 'bounce', label: 'mp.bounce', category: 'module',
    inputs: [n('height', 'jumpHeight', 120, 0, 4000, 1), n('period', 'period', 0.8, 0.05, 20, 0.05), n('travel', 'travel', 0, -4000, 4000, 1), n('squash', 'squash', 0.15, 0, 1, 0.01), n('spread', 'spread', 1, 0, 4, 0.05)],
    outputs: [...OUT, { id: 'stretch', label: 'mp.stretch', type: 'number' }],
    evaluate(ctx, i) {
      const p = ctx.time / Math.max(0.05, num(i.period, 0.8)) + phase(ctx, i.spread);
      const f = p - Math.floor(p);
      const y = -4 * f * (1 - f) * num(i.height, 120);
      // Squash on landing (near f = 0 / 1), stretch at take-off.
      const land = Math.max(0, 1 - Math.min(f, 1 - f) * 10);
      return { offset: { x: num(i.travel) * (p % 1), y }, angle: 0, stretch: 1 - land * num(i.squash, 0.15) };
    },
  });

  api.geometry.register({
    id: 'swarm', label: 'mp.swarm', category: 'module',
    inputs: [n('range', 'range', 140, 0, 4000, 1), n('speed', 'speed', 0.6, 0, 10, 0.01), n('seed', 'seed', 1, 0, 9999, 1)],
    outputs: OUT,
    evaluate(ctx, i) {
      const k = ctx.instance.index * 12.9898 + num(i.seed, 1) * 78.233;
      const r = (q) => { const v = Math.sin(k * q) * 43758.5453; return v - Math.floor(v); };
      const t = ctx.time * num(i.speed, 0.6);
      const R = num(i.range, 140);
      const x = (Math.sin(t * (0.7 + r(1.1)) + r(2.3) * 6.28) + Math.sin(t * (1.3 + r(3.7)) + r(4.1) * 6.28) * 0.5) * R * 0.66;
      const y = (Math.cos(t * (0.9 + r(5.3)) + r(6.7) * 6.28) + Math.cos(t * (1.7 + r(7.9)) + r(8.3) * 6.28) * 0.5) * R * 0.66;
      return { offset: { x, y }, angle: 0 };
    },
  });
}
