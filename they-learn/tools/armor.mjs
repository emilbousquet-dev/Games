// Builds plate armour around a body. Rays go from the middle of each limb to the skin,
// and the metal is laid just above it, so every plate really fits.
import { Vector3 } from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const curve = (keys, x) => {
  let i = 1; while (i < keys.length - 1 && x > keys[i][0]) i++;
  const [a, p] = keys[i - 1], [b, q] = keys[i]; return mix(p, q, smooth(a, b, x));
};
const random = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const FULL = [-Math.PI, Math.PI];

export class Part {
  constructor(name, material) { this.name = name; this.material = material; this.pos = []; this.uv = []; this.wear = []; this.skin = []; this.index = []; this.smooth = []; this.group = 0; }
  vert(p, u, v, wear, skin) { this.pos.push(p.x, p.y, p.z); this.uv.push(u, v); this.wear.push(clamp(wear, 0, 1)); this.skin.push(skin); this.smooth.push(this.group); return this.smooth.length - 1; }
  tri(a, b, c) { this.index.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  // Smooth normals inside a group of points, sharp edges between groups.
  normals() {
    const sum = new Map(), key = i => `${this.smooth[i]}|${[0, 1, 2].map(k => Math.round(this.pos[i * 3 + k] * 2e4)).join(',')}`;
    const p = i => new Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    for (let i = 0; i < this.index.length; i += 3) {
      const t = this.index.slice(i, i + 3), n = p(t[1]).sub(p(t[0])).cross(p(t[2]).sub(p(t[0])));
      for (const v of t) { const k = key(v); sum.set(k, (sum.get(k) || new Vector3()).add(n)); }
    }
    return this.smooth.flatMap((_, i) => (sum.get(key(i)) || new Vector3(0, 1, 0)).clone().normalize().toArray());
  }
}

// A curved sheet of metal: at(t, a) gives a point, with t along the plate and a around it.
function sheet(part, { at, arc = () => FULL, rings, segs, length, thick = 0.005, skin, edge = true }) {
  const near = edge ? [0, 0.003, 0.007, 0.013, 0.021].map(m => m / length).filter(t => t < 0.3) : [0];
  const ts = [...new Set([...near, ...Array.from({ length: rings - 1 }, (_, i) => (i + 1) / rings).filter(t => t > near.at(-1) * 1.5 && t < 1 - near.at(-1) * 1.5), ...near.map(t => 1 - t)])].sort((a, b) => a - b);
  const full = arc(0)[1] - arc(0)[0] > Math.PI * 2 - 0.01, grid = [], c = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  part.group++;
  for (const t of ts) {
    const [a0, a1] = arc(t), row = [];
    for (let j = 0; j <= segs; j++) {
      const a = mix(a0, a1, j / segs), p = at(t, a), side = full ? 1 : Math.min(j, segs - j) / segs * 6;
      const rim = Math.min(Math.min(t, 1 - t) * length / 0.012, side * 2);
      row.push(part.vert(p, a * 0.16, t * length, 1 - rim, skin(t, a)));
    }
    grid.push(row);
  }
  for (let i = 0; i < ts.length - 1; i++) for (let j = 0; j < segs; j++) part.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]);
  // The visible thickness of the metal.
  const point = i => new Vector3(part.pos[i * 3], part.pos[i * 3 + 1], part.pos[i * 3 + 2]);
  const rim = (ids, inner) => {
    part.group++;
    const pair = ids.map((id, k) => {
      const p = point(id), n = e1.subVectors(point(inner[k]), p).normalize().clone();
      const s = e2.subVectors(point(ids[Math.min(k + 1, ids.length - 1)]), point(ids[Math.max(k - 1, 0)])).normalize();
      const inward = c.crossVectors(n, s).normalize().clone(), q = p.clone().addScaledVector(inward, thick);
      return [p, q];
    });
    // Both sides are drawn, so only the direction toward the body matters.
    const flip = pair.reduce((s, [p, q]) => s + q.distanceTo(part.core(p)) - p.distanceTo(part.core(p)), 0) > 0 ? -1 : 1;
    const strip = pair.map(([p, q], k) => [part.vert(p, k * 0.02, 0, 1, part.skin[ids[k]]), part.vert(p.clone().lerp(q, flip), k * 0.02, thick, 0.5, part.skin[ids[k]])]);
    for (let k = 0; k < strip.length - 1; k++) part.quad(strip[k][0], strip[k + 1][0], strip[k + 1][1], strip[k][1]);
  };
  rim(grid[0], grid[1]); rim(grid.at(-1), grid.at(-2));
  if (!full) { rim(grid.map(r => r[0]), grid.map(r => r[1])); rim(grid.map(r => r.at(-1)), grid.map(r => r.at(-2))); }
}

export function buildArmor(h) {
  const id = Object.fromEntries(h.bones.map((b, i) => [b.name, i])), J = n => h.bones[id[n]].world.clone();
  const main = i => h.bones[h.skin[i][0]?.[0] ?? 0].name, rigid = n => () => [[id[n], 1]];
  const two = (a, b, w) => (t, x) => { const k = clamp(typeof w === 'function' ? w(t, x) : w, 0, 1); return [[id[a], 1 - k], [id[b], k]].sort((p, q) => q[1] - p[1]); };
  const trisOf = (faces, test) => faces.filter(f => f.every(([i]) => test(main(i)))).flatMap(f => { const v = f.map(c => h.verts[c[0]]); return [[v[0], v[1], v[2]], [v[0], v[2], v[3]]]; });
  const suit = h.groups['helper-tights'], body = h.groups.body, parts = [];
  const e1 = new Vector3(), e2 = new Vector3(), pv = new Vector3(), tv = new Vector3(), qv = new Vector3();
  const reach = (o, d, tris) => {
    let far = NaN;
    for (const [a, b, c] of tris) {
      e1.subVectors(b, a); e2.subVectors(c, a); pv.crossVectors(d, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-12) continue;
      tv.subVectors(o, a); const u = tv.dot(pv) / det; if (u < -1e-4 || u > 1.0001) continue;
      qv.crossVectors(tv, e1); const v = d.dot(qv) / det; if (v < -1e-4 || u + v > 1.0001) continue;
      const t = e2.dot(qv) / det; if (t > 0 && !(far > t)) far = t;
    }
    return far;
  };

  // Measures the body around an axis, and returns a smooth radius for any height and angle.
  function measure(a, b, ref, tris, blur = 2, T0 = -0.2, T1 = 1.2) {
    const NT = 25, NA = 36, d = b.clone().sub(a).normalize(), n0 = ref.clone().addScaledVector(d, -ref.dot(d)).normalize(), n1 = new Vector3().crossVectors(d, n0);
    const dir = x => n0.clone().multiplyScalar(Math.cos(x)).addScaledVector(n1, Math.sin(x)), mid = t => a.clone().lerp(b, t);
    let g = Array.from({ length: NT }, (_, i) => Array.from({ length: NA }, (_, j) => reach(mid(mix(T0, T1, i / (NT - 1))), dir(j / NA * Math.PI * 2), tris)));
    const near = (i, j, self) => { let s = 0, n = 0; for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { if (!x && !y && !self) continue; const v = g[i + x]?.[(j + y + NA) % NA]; if (v === v && v !== undefined) { s += v; n++; } } return n ? s / n : NaN; };
    for (let k = 0; k < 60 && g.some(r => r.some(v => v !== v)); k++) g = g.map((r, i) => r.map((v, j) => v === v ? v : near(i, j, false)));
    const raw = g; for (let k = 0; k < blur; k++) g = g.map((r, i) => r.map((_, j) => near(i, j, true)));
    // Smoothing may never push the metal under the skin.
    g = g.map((r, i) => r.map((v, j) => Math.max(v, raw[i][j] - (blur > 8 ? 0.012 : 0.004))));
    const radius = (t, x) => {
      const u = clamp((t - T0) / (T1 - T0), 0, 1) * (NT - 1), i = Math.min(NT - 2, Math.floor(u)), w = (((x / (Math.PI * 2)) % 1 + 1) % 1) * NA, j = Math.floor(w) % NA, k = (j + 1) % NA, f = w - Math.floor(w);
      return mix(mix(g[i][j], g[i][k], f), mix(g[i + 1][j], g[i + 1][k], f), u - i);
    };
    return { length: a.distanceTo(b), mid, dir, radius, at: (t, x, r) => mid(t).addScaledVector(dir(x), r) };
  }
  const plate = (part, m, o) => {
    const [t0, t1] = o.t, len = (t1 - t0) * m.length;
    part.core = p => { const a = m.mid(0), d = m.mid(1).sub(a).normalize(); return a.addScaledVector(d, p.clone().sub(a).dot(d)); };
    const roll = o.roll ?? 0.004;
    sheet(part, { rings: 10, segs: 28, ...o, length: Math.abs(len), at: (t, x) => {
      const r = m.radius(mix(t0, t1, t), x) + (o.off ?? 0.012) + roll * (bump(t * Math.abs(len), 0.006, 0.005) + bump((1 - t) * Math.abs(len), 0.006, 0.005));
      return m.at(mix(t0, t1, t), x, o.shape ? o.shape(r, t, x) : r);
    } });
  };
  const rivet = (part, p, n, size, skin) => {
    part.group++; const s = new Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), u = n.clone().cross(s);
    const ring = (r, z) => Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return part.vert(p.clone().addScaledVector(s, Math.cos(a) * r).addScaledVector(u, Math.sin(a) * r).addScaledVector(n, z), i / 40, z * 5, 0.8, skin); });
    const A = ring(size, 0), B = ring(size * 0.72, size * 0.55), top = part.vert(p.clone().addScaledVector(n, size * 0.75), 0, 0, 1, skin);
    for (let i = 0; i < 8; i++) { const k = (i + 1) % 8; part.quad(A[i], A[k], B[k], B[i]); part.tri(B[i], B[k], top); }
  };
  const make = (name, material, build) => { const p = new Part(name, material); build(p); parts.push(p); return p; };
  const up = new Vector3(0, 1, 0), front = new Vector3(0, 0, 1);

  // Cloth under the armour, and gloves.
  const mesh = (name, material, faces) => make(name, material, p => {
    const map = new Map();
    for (const f of faces) p.quad(...f.map(([v, t]) => { const k = v + '/' + t; if (!map.has(k)) map.set(k, p.vert(h.verts[v], h.uvs[t]?.[0] * 3 || 0, h.uvs[t]?.[1] * 3 || 0, 0, h.skin[v])); return map.get(k); }));
  });
  mesh('gloves', 'leather', body.filter(f => f.every(([i]) => /^(hand|thumb|f_)/.test(main(i)))));

  // Chest and back.
  const hips = J('hips'), waist = hips.y + 0.1, neck = J('neck');
  const torso = trisOf(suit, n => /^(spine|hips|shoulder|neck)/.test(n)), tz = (hips.z + J('spine.003').z) / 2 + 0.02;
  const trunk = measure(new Vector3(0, waist, tz), new Vector3(0, neck.y - 0.02, tz), front, torso.filter(t => t.every(v => Math.abs(v.x) < 0.2)), 12, -0.6, 1.1);
  // The cloth goes in a little where metal covers it, so it never pokes through.
  make('suit', 'mail', p => {
    const map = new Map(), normal = new Map();
    for (const f of suit) { const v = f.map(c => h.verts[c[0]]), n = v[2].clone().sub(v[0]).cross(v[3].clone().sub(v[1])); for (const [i] of f) normal.set(i, (normal.get(i) || new Vector3()).add(n)); }
    const tuck = i => {
      const v = h.verts[i], q = v.clone().addScaledVector(normal.get(i).clone().normalize(), -0.007), t = (v.y - waist) / trunk.length;
      if (!/^(spine|hips|shoulder)/.test(main(i)) || Math.abs(v.x) > 0.24) return q;
      const k = smooth(-0.15, 0.02, t) * smooth(1.08, 0.9, t) * smooth(0.24, 0.15, Math.abs(v.x));
      return q.lerp(new Vector3(0, v.y, tz), k * 0.24);
    };
    for (const f of suit) p.quad(...f.map(([v, t]) => { const k = v + '/' + t; if (!map.has(k)) map.set(k, p.vert(tuck(v), h.uvs[t]?.[0] * 3 || 0, h.uvs[t]?.[1] * 3 || 0, 0, h.skin[v])); return map.get(k); }));
  });
  const chestSkin = two('spine.003', 'spine.001', t => smooth(0.45, 0, t) * 0.7);
  make('chest', 'steel', p => {
    const wide = t => mix(1.62, 0.95, smooth(0.35, 0.95, t));
    plate(p, trunk, { t: [0, 0.93], arc: t => [-wide(t), wide(t)], off: 0.02, rings: 20, segs: 40, roll: 0.006, skin: chestSkin,
      shape: (r, t, x) => r + 0.03 * bump(t, 0.42, 0.34) * Math.cos(clamp(x, -1.5, 1.5)) + 0.012 * bump(x, 0, 0.09) * smooth(0.95, 0.6, t) - 0.012 * bump(t, 0, 0.12) });
    plate(p, trunk, { t: [0, 0.96], arc: t => [Math.PI - wide(t), Math.PI + wide(t)], off: 0.016, rings: 16, segs: 32, roll: 0.006, skin: chestSkin });
    for (const s of [-1, 1]) for (const t of [0.12, 0.3, 0.48]) { const x = s * (wide(t) - 0.12), r = trunk.radius(t * 0.93, x) + 0.024 + 0.03 * bump(t, 0.42, 0.34) * Math.max(0, Math.cos(x)); rivet(p, trunk.at(t * 0.93, x, r), trunk.dir(x), 0.0065, chestSkin(t)); }
  });
  make('belt', 'leather', p => plate(p, trunk, { t: [-0.075, 0.045], off: 0.03, segs: 40, rings: 4, roll: 0.002, skin: two('hips', 'spine.001', 0.5) }));
  make('buckle', 'gold', p => { const z = trunk.radius(-0.015, 0) + 0.034; p.core = () => trunk.mid(0); for (const r of [0.028]) sheet(p, { rings: 4, segs: 20, length: 0.05, edge: false, thick: 0.004, skin: two('hips', 'spine.001', 0.5), at: (t, x) => trunk.mid(-0.015).add(new Vector3(Math.sin(x) * mix(r, 0.013, t), Math.cos(x) * mix(r, 0.013, t), z + Math.sin(t * Math.PI) * 0.006)) }); });

  // Bands of metal around the hips.
  make('skirt', 'steel', p => { for (let i = 0; i < 4; i++) plate(p, trunk, { t: [-0.06 - i * 0.075, -0.17 - i * 0.075], off: 0.03, segs: 44, rings: 4, skin: rigid('hips'), shape: (r, t) => Math.max(r, 0.15) + 0.006 * i + 0.014 * t }); });

  // Neck.
  make('collar', 'steel', p => {
    const m = measure(neck.clone().add(new Vector3(0, -0.05, 0)), J('head').add(new Vector3(0, 0.02, -0.01)), front, trisOf([...suit, ...body], n => /^(neck|spine.003|shoulder|head)/.test(n)).filter(t => t.every(v => Math.abs(v.x) < 0.09)), 4);
    for (let i = 0; i < 3; i++) plate(p, m, { t: [0.02 + i * 0.24, 0.36 + i * 0.24], off: 0.02, segs: 32, rings: 4, skin: two('neck', 'spine.003', 0.85 - i * 0.35), shape: (r, t) => Math.min(r, 0.105) + 0.035 * (1 - (i + t) / 3) ** 2 });
  });

  for (const s of ['.L', '.R']) {
    const S = J('upper_arm' + s), E = J('forearm' + s), W = J('hand' + s), H = J('thigh' + s), K = J('shin' + s), A = J('foot' + s), T = J('toe' + s);
    const arm = measure(S, E, up, trisOf(suit, n => n === 'upper_arm' + s || n === 'shoulder' + s || n === 'forearm' + s), 3), fore = measure(E, W, up, trisOf([...suit, ...body], n => n === 'forearm' + s || n === 'hand' + s), 3);
    const thigh = measure(H, K, front, trisOf(suit, n => n === 'thigh' + s || n === 'shin' + s), 3), shin = measure(K, A, front, trisOf([...suit, ...body], n => n === 'shin' + s || n === 'foot' + s), 3);
    const flip = s === '.L' ? 1 : -1;
    make('shoulder' + s, 'steel', p => {
      for (let i = 0; i < 5; i++) {
        const w = 1.95 - i * 0.12;
        plate(p, arm, { t: [-0.2 + i * 0.15, 0.03 + i * 0.15], arc: () => [-w, w], off: 0.05 - i * 0.006, segs: 30, rings: 5, roll: 0.005, skin: two('shoulder' + s, 'upper_arm' + s, 0.35 + i * 0.22),
          shape: (r, t) => i ? Math.min(r, 0.125) + 0.004 * t : Math.min(r, 0.125) * Math.sqrt(clamp(0.25 + 0.75 * t * 1.6, 0, 1)) + 0.004 });
      }
      for (const x of [-1.3, -0.5, 0.5, 1.3]) rivet(p, arm.at(0.0, x, Math.min(arm.radius(0, x) + 0.05, 0.125) + 0.004), arm.dir(x), 0.007, two('shoulder' + s, 'upper_arm' + s, 0.35)(0));
    });
    make('arm' + s, 'steel', p => {
      plate(p, arm, { t: [0.5, 0.86], off: 0.011, skin: rigid('upper_arm' + s) });
      plate(p, fore, { t: [0.12, 0.93], off: 0.012, rings: 14, skin: rigid('forearm' + s), shape: (r, t, x) => r + 0.012 * bump(t, 0, 0.12) + 0.016 * smooth(0.8, 1, t) + 0.004 * bump(x, 0, 0.12) });
      // Elbow cup.
      const c = E.clone(), d = arm.dir(0), side = E.clone().sub(S).normalize(), b = side.clone().cross(d); p.core = () => c;
      sheet(p, { rings: 8, segs: 24, length: 0.1, edge: false, skin: two('upper_arm' + s, 'forearm' + s, 0.5), at: (t, x) => { const a = mix(0.06, 1.55, t), q = Math.sin(a), back = b.clone().multiplyScalar(-flip); return c.clone().addScaledVector(back, 0.012 + Math.cos(a) * 0.058).addScaledVector(side, Math.cos(x) * q * 0.062).addScaledVector(d, Math.sin(x) * q * 0.058); } });
    });
    make('leg' + s, 'steel', p => {
      plate(p, thigh, { t: [0.2, 0.86], arc: () => [-2.1, 2.1], off: 0.013, rings: 14, skin: rigid('thigh' + s), shape: (r, t, x) => r + 0.005 * bump(x, 0, 0.12) });
      plate(p, shin, { t: [0.13, 0.94], off: 0.012, rings: 16, skin: rigid('shin' + s), shape: (r, t, x) => r + 0.007 * bump(x, 0, 0.13) + 0.012 * bump(t, 0, 0.08) + 0.012 * smooth(0.86, 1, t) });
      // Knee cup with a ridge.
      const r0 = thigh.radius(1, 0); p.core = () => K;
      sheet(p, { rings: 9, segs: 28, length: 0.13, edge: false, skin: two('thigh' + s, 'shin' + s, 0.5), at: (t, x) => { const a = mix(0.05, 1.7, t), q = Math.sin(a); return K.clone().add(new Vector3(Math.sin(x) * q * 0.073, Math.cos(x) * q * 0.08, r0 - 0.035 + Math.cos(a) * 0.058 + 0.008 * bump(Math.sin(x) * q, 0, 0.12))); } });
    });
    make('foot' + s, 'steel', p => {
      const toe = T.clone().add(new Vector3(0, 0.005, 0.085)), heel = A.clone().add(new Vector3(0, -0.035, -0.07)), end = toe.clone().sub(heel);
      const m = measure(heel, heel.clone().add(end), up, trisOf([...body, ...suit], n => n === 'foot' + s || n === 'toe' + s), 3, -0.1, 1.15);
      for (let i = 0; i < 6; i++) plate(p, m, { t: [0.02 + i * 0.165, 0.22 + i * 0.165], arc: () => [-2.0, 2.0], off: 0.012 - i * 0.0006, rings: 3, segs: 22, roll: 0.0025, skin: i > 3 ? rigid('toe' + s) : rigid('foot' + s), shape: (r, t) => Math.min(r, 0.085) * (i === 5 ? Math.sqrt(1 - 0.75 * t * t) : 1) });
    });
  }

  // Helmet: a pointed visor with a dark eye slit.
  const skull = body.flat().map(c => c[0]).filter(i => main(i) === 'head').map(i => h.verts[i]);
  const eyes = h.groups['helper-l-eye'].flat().map(c => h.verts[c[0]]), eye = eyes.reduce((a, v) => a.add(v), new Vector3()).divideScalar(eyes.length);
  const top = Math.max(...skull.map(v => v.y)) + 0.024, low = Math.min(...skull.map(v => v.y)) - 0.022, tall = top - low;
  const cz = (Math.max(...skull.map(v => v.z)) + Math.min(...skull.map(v => v.z))) / 2 - 0.008, slit = (eye.y - low) / tall, headSkin = rigid('head');
  const shell = (s, x, grow = 0) => {
    const dome = s > 0.56 ? Math.sqrt(Math.max(0, 1 - ((s - 0.56) / 0.44) ** 2)) : 1;
    const w = curve([[0, 0.083], [0.25, 0.093], [0.56, 0.099]], s), f = curve([[0, 0.104], [0.26, 0.122], [0.56, 0.12]], s), b = curve([[0, 0.092], [0.3, 0.108], [0.56, 0.118]], s);
    const cx = Math.cos(x), sx = Math.sin(x), r = 1 / Math.sqrt((sx / w) ** 2 + (cx / (cx > 0 ? f : b)) ** 2);
    const beak = 0.036 * bump(x, 0, 0.34) * curve([[0, 0.35], [0.28, 1], [0.5, 0.45], [0.62, 0]], s), ridge = 0.008 * (bump(x, 0, 0.07) + bump(Math.abs(x), Math.PI, 0.07)) * smooth(0.5, 0.66, s);
    const R = (r + grow) * dome + beak + ridge * dome;
    return new Vector3(sx * R, low + s * tall, cz + cx * R);
  };
  const gap = x => 0.0105 / tall * smooth(1.2, 0.85, Math.abs(x));
  make('helmet', 'steel', p => {
    p.core = v => new Vector3(0, v.y, cz);
    sheet(p, { rings: 16, segs: 56, length: tall * slit, skin: headSkin, at: (t, x) => shell(mix(0, slit - gap(x), t), x, 0.004 * bump(t, 0, 0.06)) });
    sheet(p, { rings: 20, segs: 56, length: tall * (1 - slit), skin: headSkin, at: (t, x) => shell(mix(slit + gap(x), 0.9995, Math.sin(t * Math.PI / 2)), x, 0.0035 + 0.006 * bump(t, 0, 0.05)) });
    for (const x of [-1.45, 1.45]) { const q = shell(slit, x, 0.006); rivet(p, q, new Vector3(Math.sin(x), 0, Math.cos(x)), 0.011, headSkin()); }
    for (const x of [-2.6, -2.1, 2.1, 2.6]) rivet(p, shell(0.07, x, 0.003), new Vector3(Math.sin(x), 0, Math.cos(x)), 0.005, headSkin());
  });
  make('holes', 'dark', p => {
    p.core = v => v; p.group++;
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
      const x = s * (0.36 + i * 0.15), y = slit - 0.17 - k * 0.13, q = (dx, dy) => shell(y + dy, x + dx, 0.0012), w = 0.018, v = 0.042;
      p.quad(...[[-w, -v], [w, -v], [w, v], [-w, v]].map(([a, b]) => p.vert(q(a, b), 0, 0, 0, headSkin())));
    }
    // Darkness inside the helmet.
    sheet(p, { rings: 8, segs: 24, length: 0.2, edge: false, skin: headSkin, at: (t, x) => shell(mix(0.02, 0.97, t), x, 0).lerp(new Vector3(0, low + mix(0.02, 0.97, t) * tall, cz), 0.26) });
  });
  make('eyes', 'eyes', p => { p.core = v => v; for (const s of [-1, 1]) sheet(p, { rings: 6, segs: 12, length: 0.02, edge: false, skin: headSkin, at: (t, x) => { const q = shell(slit, s * 0.32), a = t * Math.PI; return new Vector3(q.x + Math.sin(a) * Math.cos(x) * 0.013, q.y + Math.sin(a) * Math.sin(x) * 0.006, q.z - 0.012 + Math.cos(a) * 0.005); } }); });

  // Torn cloth in front, behind, and a cape.
  const cloth = (name, { width, topAt, long, rows, cols, seed, skin, out }) => make(name, 'cloth', p => {
    const rnd = random(seed), cut = Array.from({ length: cols + 1 }, () => 1 - rnd() ** 2 * 0.3), fold = rnd() * 6, grid = []; p.core = v => v; p.group++;
    for (let i = 0; i <= rows; i++) grid.push(Array.from({ length: cols + 1 }, (_, j) => {
      const u = j / cols * 2 - 1, v = i / rows * (i > rows * 0.6 ? mix(1, cut[j], (i / rows - 0.6) / 0.4) : 1), q = topAt(u);
      q.x += u * width(v) - u * width(0); q.y -= v * long; q.addScaledVector(out, (0.02 + 0.05 * v) * Math.sin(u * 7 + fold) * Math.min(1, v * 3) * 0.45 + v * 0.05);
      return p.vert(q, u * width(v), v * long, v > 0.93 ? 0.6 : 0, skin(v, u));
    }));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) p.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
  });
  const hang = (v, u) => { const k = smooth(0.1, 1, v) * 0.75, l = clamp(0.5 + u * 0.4, 0, 1); return [[id.hips, 1 - k], [id['thigh.L'], k * l], [id['thigh.R'], k * (1 - l)]].sort((a, b) => b[1] - a[1]); };
  const around = (x, t, off) => trunk.at(t, x, Math.max(trunk.radius(t, x), 0.15) + off);
  cloth('tabard', { width: v => 0.125 + v * 0.03, topAt: u => around(u * 0.75, -0.06, 0.046), long: 0.56, rows: 18, cols: 16, seed: 7, skin: hang, out: front });
  cloth('tabard_back', { width: v => 0.14 + v * 0.05, topAt: u => around(Math.PI - u * 0.8, -0.06, 0.046), long: 0.6, rows: 18, cols: 16, seed: 21, skin: hang, out: new Vector3(0, 0, -1) });
  cloth('cape', { width: v => 0.17 + v * 0.17, topAt: u => around(Math.PI - u * 1.0, 0.9, 0.035), long: 1.22, rows: 30, cols: 28, seed: 33, out: new Vector3(0, 0, -1),
    skin: v => { const k = smooth(0.05, 0.6, v), q = smooth(0.5, 1, v) * 0.35; return [[id['spine.003'], 1 - k], [id.hips, k * (1 - q)], [id['thigh.L'], k * q / 2], [id['thigh.R'], k * q / 2]].sort((a, b) => b[1] - a[1]); } });
  return parts;
}

// A real sword shape. The hand holds the origin and the blade points along +y.
export function buildSword({ blade = 0.92, width = 0.052, guard = 0.2, grip = 0.2 } = {}) {
  const none = () => [[0, 1]], parts = [];
  const steel = new Part('blade', 'blade'); steel.core = v => v;
  const N = 30, base = grip * 0.42, half = v => width / 2 * (1 - 0.28 * v) * Math.sqrt(clamp((1 - v) / 0.09, 0, 1)), ridge = v => 0.0042 * (1 - 0.45 * v);
  // Hollow in the middle, sharp at both sides.
  const cross = [[-1, 0], [-0.8, 0.45], [-0.3, 1], [-0.16, 0.55], [0.16, 0.55], [0.3, 1], [0.8, 0.45], [1, 0]];
  for (const s of [1, -1]) for (let k = 0; k < cross.length - 1; k++) {
    steel.group++; let last = null;
    for (let i = 0; i <= N; i++) {
      const v = i / N, deep = smooth(0.78, 0.62, v), row = [cross[k], cross[k + 1]].map(([x, z]) => steel.vert(new Vector3(x * half(v), base + v * blade, s * ridge(v) * (Math.abs(x) < 0.2 ? mix(1, z, deep) : z) * Math.min(1, half(v) / 0.01)), x * 0.03, v * blade, Math.abs(x) > 0.75 ? 1 : 0.1, none()));
      if (last) steel.quad(last[0], last[1], row[1], row[0]); last = row;
    }
  }
  parts.push(steel);
  const tube = (part, at, rings, segs, length) => { part.core = v => v; sheet(part, { rings, segs, length, edge: false, thick: 0.0005, skin: none, at }); };
  const metal = new Part('guard', 'gold');
  tube(metal, (t, a) => { const x = (t * 2 - 1) * guard / 2, w = Math.abs(t * 2 - 1), r = (0.009 + 0.006 * w ** 3) * Math.min(1, (1 - w) * 14 + 0.05); return new Vector3(x, base - 0.008 + w * w * 0.018 + Math.cos(a) * r, Math.sin(a) * r * 1.15); }, 26, 12, guard);
  tube(metal, (t, a) => { const b = t * Math.PI, r = Math.sin(b); return new Vector3(Math.cos(a) * r * 0.024, base - grip - 0.03 - Math.cos(b) * 0.024, Math.sin(a) * r * 0.017); }, 12, 16, 0.05);
  parts.push(metal);
  const wrap = new Part('grip', 'leather');
  tube(wrap, (t, a) => { const r = 0.0135 + 0.003 * Math.sin(t * Math.PI) + 0.0012 * Math.abs(Math.sin(t * 40 + a / 2)); return new Vector3(Math.cos(a) * r, base - 0.012 - t * (grip - 0.006), Math.sin(a) * r * 0.8); }, 60, 12, grip);
  parts.push(wrap);
  return parts;
}
