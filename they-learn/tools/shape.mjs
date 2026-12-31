// Tools for building metal, leather and cloth shapes out of points and triangles.
import { Vector3 } from 'three';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
export const curve = (keys, x) => { let i = 1; while (i < keys.length - 1 && x > keys[i][0]) i++; const [a, p] = keys[i - 1], [b, q] = keys[i]; return mix(p, q, smooth(a, b, x)); };
export const random = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
export const FULL = [-Math.PI, Math.PI];
export const V = (x, y, z) => new Vector3(x, y, z);

// Everything in one outfit that is made of the same material.
export class Part {
  constructor(material) { this.material = material; this.pos = []; this.uv = []; this.wear = []; this.skin = []; this.index = []; this.smooth = []; this.group = 0; }
  vert(p, u, v, wear, skin) { this.pos.push(p.x, p.y, p.z); this.uv.push(u, v); this.wear.push(clamp(wear, 0, 1)); this.skin.push(skin); this.smooth.push(this.group); return this.smooth.length - 1; }
  tri(a, b, c) { this.index.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  point(i) { return V(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); }
  // Smooth inside a group of points, sharp between groups. Also finds ridges, because metal gets rubbed shiny there.
  finish() {
    const key = i => `${this.smooth[i]}|${[0, 1, 2].map(k => Math.round(this.pos[i * 3 + k] * 2e4)).join(',')}`, keys = this.smooth.map((_, i) => key(i)), sum = new Map(), near = new Map();
    for (let i = 0; i < this.index.length; i += 3) {
      const t = this.index.slice(i, i + 3), p = t.map(v => this.point(v)), n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));
      t.forEach((v, k) => { const s = keys[v]; sum.set(s, (sum.get(s) || V(0, 0, 0)).add(n)); if (!near.has(s)) near.set(s, []); near.get(s).push(p[(k + 1) % 3], p[(k + 2) % 3]); });
    }
    for (const n of sum.values()) n.normalize();
    const ridge = new Map();
    for (const [k, list] of near) { const n = sum.get(k), p = this.point(this.first(keys, k)); let s = 0; for (const q of list) { const d = p.clone().sub(q), l = d.length(); if (l > 1e-6) s += d.dot(n) / l; } ridge.set(k, s / list.length); }
    this.normal = keys.flatMap(k => (sum.get(k) || V(0, 1, 0)).toArray());
    this.ridge = keys.map(k => ridge.get(k) || 0);
  }
  first(keys, k) { if (!this.firsts) { this.firsts = new Map(); keys.forEach((s, i) => { if (!this.firsts.has(s)) this.firsts.set(s, i); }); } return this.firsts.get(k); }
}

const e1 = V(), e2 = V(), c = V();
// A curved sheet: at(t, a) gives a point, with t along it and a around it.
// "sides" says which edges show the thickness of the metal: a = start, b = end, s = the two sides.
export function sheet(part, { at, arc = () => FULL, rings, segs, length, round = 0.1, thick = 0.004, skin, core, edge = true, sides = 'abs' }) {
  const near = edge ? [0, 0.0015, 0.004, 0.009].map(m => m / length).filter(t => t < 0.3) : [0], N = near.at(-1) * 1.5;
  const ts = [...new Set([...near, ...Array.from({ length: rings - 1 }, (_, i) => (i + 1) / rings).filter(t => t > N && t < 1 - N), ...near.map(t => 1 - t)])].sort((a, b) => a - b);
  const full = arc(0)[1] - arc(0)[0] > Math.PI * 2 - 0.01, grid = [];
  part.group++;
  for (const t of ts) {
    const [a0, a1] = arc(t), row = [];
    for (let j = 0; j <= segs; j++) {
      const a = mix(a0, a1, j / segs), side = full ? 1 : Math.min(j, segs - j) / segs * (a1 - a0) * round;
      row.push(part.vert(at(t, a), a * round, t * length, edge ? 1 - Math.min(Math.min(t, 1 - t) * length, side) / 0.012 : 0, skin(t, a)));
    }
    grid.push(row);
  }
  for (let i = 0; i < ts.length - 1; i++) for (let j = 0; j < segs; j++) part.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
  if (!core || !edge) return;
  const rim = (ids, inner) => {
    part.group++;
    const pair = ids.map((id, k) => {
      const p = part.point(id), n = e1.subVectors(part.point(inner[k]), p).normalize().clone(), s = e2.subVectors(part.point(ids[Math.min(k + 1, ids.length - 1)]), part.point(ids[Math.max(k - 1, 0)])).normalize();
      return [p, p.clone().addScaledVector(c.crossVectors(n, s).normalize(), thick)];
    });
    const flip = pair.reduce((s, [p, q]) => s + q.distanceTo(core(p)) - p.distanceTo(core(p)), 0) > 0 ? -1 : 1;
    const strip = pair.map(([p, q], k) => [part.vert(p, k * 0.02, 0, 1, part.skin[ids[k]]), part.vert(p.clone().lerp(q, flip), k * 0.02, thick, 0.4, part.skin[ids[k]])]);
    for (let k = 0; k < strip.length - 1; k++) part.quad(strip[k][0], strip[k + 1][0], strip[k + 1][1], strip[k][1]);
  };
  if (sides.includes('a')) rim(grid[0], grid[1]); if (sides.includes('b')) rim(grid.at(-1), grid.at(-2));
  if (!full && sides.includes('s')) { rim(grid.map(r => r[0]), grid.map(r => r[1])); rim(grid.map(r => r.at(-1)), grid.map(r => r.at(-2))); }
}

// A round nail head.
export function rivet(part, p, n, size, skin) {
  part.group++; const s = V(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), u = n.clone().cross(s), N = 9;
  const ring = (r, z, w) => Array.from({ length: N }, (_, i) => { const a = i / N * Math.PI * 2; return part.vert(p.clone().addScaledVector(s, Math.cos(a) * r).addScaledVector(u, Math.sin(a) * r).addScaledVector(n, z), i / 40, z * 5, w, skin); });
  const A = ring(size, -0.001, 0.2), B = ring(size * 0.78, size * 0.48, 0.7), top = part.vert(p.clone().addScaledVector(n, size * 0.72), 0, 0, 1, skin);
  for (let i = 0; i < N; i++) { const k = (i + 1) % N; part.quad(A[i], A[k], B[k], B[i]); part.tri(B[i], B[k], top); }
}
// A pipe that follows a path. path(t) gives the middle, size(t, a) the thickness.
export function pipe(part, path, size, { rings = 20, segs = 12, length = 0.2, skin, up = V(0, 1, 0), wear = 0 }) {
  part.group++; const rows = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, p = path(t), d = path(Math.min(1, t + 0.01)).sub(path(Math.max(0, t - 0.01))).normalize(), x = up.clone().cross(d).normalize(), y = d.clone().cross(x), row = [];
    for (let j = 0; j <= segs; j++) { const a = j / segs * Math.PI * 2, r = size(t, a), [rx, ry] = Array.isArray(r) ? r : [r, r]; row.push(part.vert(p.clone().addScaledVector(x, Math.cos(a) * rx).addScaledVector(y, Math.sin(a) * ry), j / segs * 0.1, t * length, wear, typeof skin === 'function' ? skin(t) : skin)); }
    rows.push(row);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) part.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
}
// A buckle: a small metal frame with a pin.
export function buckle(part, p, n, up, w, h, skin) {
  const s = up.clone().cross(n).normalize(), y = n.clone().cross(s), at = (a, b, z) => p.clone().addScaledVector(s, a).addScaledVector(y, b).addScaledVector(n, z);
  const box = a => { const k = (Math.abs(Math.cos(a)) ** 6 + Math.abs(Math.sin(a)) ** 6) ** (-1 / 6); return [Math.cos(a) * k * w / 2, Math.sin(a) * k * h / 2]; };
  pipe(part, t => { const [a, b] = box(t * Math.PI * 2 + 0.4); return at(a, b, 0.003); }, () => 0.0026, { rings: 28, segs: 6, skin, up: n, wear: 0.5 });
  pipe(part, t => at(mix(-w / 2, w / 2, t), 0, 0.005), () => 0.0016, { rings: 3, segs: 5, skin, up: n, wear: 0.5 });
}
// A block with soft edges, like a leather pouch.
export function pouch(part, p, [x, y, z], [w, h, d], skin) {
  part.group++; const N = 14, rows = [];
  for (let i = 0; i <= N; i++) { const b = (i / N - 0.5) * Math.PI, row = []; for (let j = 0; j <= N * 2; j++) { const a = j / (N * 2) * Math.PI * 2, f = v => Math.sign(v) * Math.abs(v) ** 0.38; row.push(part.vert(p.clone().addScaledVector(x, f(Math.cos(a)) * f(Math.cos(b)) * w / 2).addScaledVector(y, f(Math.sin(b)) * h / 2).addScaledVector(z, f(Math.sin(a)) * f(Math.cos(b)) * d / 2), a * 0.05, b * 0.05, 0.3, skin)); } rows.push(row); }
  for (let i = 0; i < N; i++) for (let j = 0; j < N * 2; j++) part.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
}
