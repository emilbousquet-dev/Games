// Clothes for a body: plate armour, chainmail, helmets, straps. Rays go from the middle of each limb
// to the skin and the metal is laid just above it, so every plate really fits the body it is made for.
import { BufferGeometry, BufferAttribute, Ray, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Part, sheet, rivet, pipe, buckle, pouch, clamp, mix, smooth, bump, curve, random, FULL, V } from './shape.mjs';

const UP = V(0, 1, 0), FRONT = V(0, 0, 1);

export function dress(h, choose) {
  const id = Object.fromEntries(h.bones.map((b, i) => [b.name, i])), J = n => h.bones[id[n]].world.clone();
  const main = i => h.bones[h.skin[i][0]?.[0] ?? 0].name, rigid = n => () => [[id[n], 1]];
  const two = (a, b, w) => (t, x) => { const k = clamp(typeof w === 'function' ? w(t, x) : w, 0, 1); return [[id[a], 1 - k], [id[b], k]].sort((p, q) => q[1] - p[1]); };
  const trisOf = (faces, test) => faces.filter(f => f.every(([i]) => test(main(i)))).flatMap(f => { const v = f.map(q => h.verts[q[0]]); return [[v[0], v[1], v[2]], [v[0], v[2], v[3]]]; });
  const suit = h.groups['helper-tights'], body = h.groups.body, bag = new Map(), out = {}, rnd = random(5);
  const part = m => { if (!bag.has(m)) bag.set(m, new Part(m)); return bag.get(m); };

  // The farthest skin that a ray from inside the body goes through.
  const reach = tris => {
    if (!tris.length) return () => NaN;
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(tris.flat().flatMap(v => v.toArray())), 3)); const bvh = new MeshBVH(g, { indirect: true }), ray = new Ray();
    return (o, d) => { ray.set(o, d); let far = NaN; for (const hit of bvh.raycast(ray, DoubleSide)) if (!(far > hit.distance)) far = hit.distance; return far; };
  };
  // Measures the body around an axis, and returns a smooth radius for any height and angle.
  function measure(a, b, ref, tris, blur = 2, T0 = -0.2, T1 = 1.2, NT = 25) {
    const NA = 36, d = b.clone().sub(a).normalize(), n0 = ref.clone().addScaledVector(d, -ref.dot(d)).normalize(), n1 = V().crossVectors(d, n0);
    const dir = x => n0.clone().multiplyScalar(Math.cos(x)).addScaledVector(n1, Math.sin(x)), mid = t => a.clone().lerp(b, t), cast = reach(tris);
    let g = Array.from({ length: NT }, (_, i) => Array.from({ length: NA }, (_, j) => cast(mid(mix(T0, T1, i / (NT - 1))), dir(j / NA * Math.PI * 2))));
    const near = (i, j, self) => { let s = 0, n = 0; for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { if (!x && !y && !self) continue; const v = g[i + x]?.[(j + y + NA) % NA]; if (v === v && v !== undefined) { s += v; n++; } } return n ? s / n : NaN; };
    for (let k = 0; k < 60 && g.some(r => r.some(v => v !== v)); k++) g = g.map((r, i) => r.map((v, j) => v === v ? v : near(i, j, false)));
    const raw = g; for (let k = 0; k < blur; k++) g = g.map((r, i) => r.map((_, j) => near(i, j, true)));
    g = g.map((r, i) => r.map((v, j) => Math.max(v, raw[i][j] - (blur > 8 ? 0.012 : 0.004)))); // smoothing may never push the metal under the skin
    const radius = (t, x) => {
      const u = clamp((t - T0) / (T1 - T0), 0, 1) * (NT - 1), i = Math.min(NT - 2, Math.floor(u)), w = (((x / (Math.PI * 2)) % 1 + 1) % 1) * NA, j = Math.floor(w) % NA, k = (j + 1) % NA, f = w - Math.floor(w);
      return mix(mix(g[i][j], g[i][k], f), mix(g[i + 1][j], g[i + 1][k], f), u - i);
    };
    return { length: a.distanceTo(b), mid, dir, radius, at: (t, x, r) => mid(t).addScaledVector(dir(x), r) };
  }

  // One metal plate. trim: which edges get a raised brass border (a = start, b = end, s = sides).
  function plate(material, m, { t: [t0, t1], arc = () => FULL, off = 0.012, shape, skin, rings = 10, segs = 40, roll = 0.003, thick = 0.004, trim = '', trimW = 0.01, trimUp = 0.0026, trimOf = 'gold', rivets = [], size = 0.0042, sides }) {
    const len = Math.abs(t1 - t0) * m.length, core = p => { const a = m.mid(0), d = m.mid(1).sub(a).normalize(); return a.addScaledVector(d, p.clone().sub(a).dot(d)); };
    const R = (t, x) => { const r = m.radius(mix(t0, t1, t), x) + off; return shape ? shape(r, t, x) : r; }, round = Math.max(0.02, R(0.5, 0));
    if (trim) roll = 0;
    const at = (t, x, up = 0) => m.at(mix(t0, t1, t), x, R(t, x) + up + roll * (bump(t * len, 0.005, 0.004) + bump((1 - t) * len, 0.005, 0.004)));
    sheet(part(material), { at, arc, rings, segs, length: len, round, thick, skin, core, sides });
    const lift = s => trimUp * Math.max(0, Math.sin(s * Math.PI)) ** 0.5 + 0.0006, w = trimW / len;
    const band = (a, b, wide = trimUp) => sheet(part(trimOf), { at: (s, x) => at(mix(a, b, s), x, lift(s) * wide / trimUp), arc: s => arc(mix(a, b, s)), rings: 6, segs, length: Math.abs(b - a) * len, round, skin: (s, x) => skin(mix(a, b, s), x), edge: false });
    if (trim.includes('a')) band(0, w); if (trim.includes('b')) band(1 - w, 1);
    if (trim.includes('s')) for (const k of [0, 1]) sheet(part(trimOf), { at: (t, s) => { const [a0, a1] = arc(t); return at(t, k ? a1 - s * trimW / round : a0 + s * trimW / round, lift(s)); }, arc: () => [0, 1], rings, segs: 6, length: len, round: trimW, skin: (t, s) => skin(t, arc(t)[k]), edge: false });
    for (const [t, x, s = size, mat = trimOf] of rivets) rivet(part(mat), at(t, x, 0.0004), m.dir(x), s, skin(t, x));
    return { at, band, core, len };
  }
  // A leather belt around a limb, with a buckle.
  function strap(m, t, arc, off, skin, face, w = 0.02) {
    const p = plate('leather', m, { t: [t - w / 2 / m.length, t + w / 2 / m.length], arc: () => arc, off, skin, rings: 3, segs: 24, roll: 0.0008, thick: 0.0025 });
    if (face !== undefined) buckle(part('gold'), p.at(0.5, face), m.dir(face), m.mid(1).sub(m.mid(0)).normalize(), 0.02, w * 1.35, skin(0.5, face));
  }
  // The body, or tight clothes on it. grow moves it outward along the skin.
  function cover(material, faces, { grow = 0, scale = 3, tuck = null, bones = null } = {}) {
    const p = part(material), map = new Map(), normal = new Map(); p.group++;
    for (const f of faces) { const v = f.map(q => h.verts[q[0]]), n = v[2].clone().sub(v[0]).cross(v[3].clone().sub(v[1])); for (const [i] of f) normal.set(i, (normal.get(i) || V()).add(n)); }
    for (const n of normal.values()) n.normalize();
    for (const f of faces) p.quad(...f.map(([i, t]) => {
      const k = i + '/' + t; if (!map.has(k)) { let q = h.verts[i].clone().addScaledVector(normal.get(i), typeof grow === 'function' ? grow(h.verts[i], normal.get(i)) : grow); if (tuck) q = tuck(i, q); map.set(k, p.vert(q, (h.uvs[t]?.[0] || 0) * scale, (h.uvs[t]?.[1] || 0) * scale, 0, bones || (h.skin[i].length ? h.skin[i] : [[id.head, 1]]))); }
      return map.get(k);
    }));
  }
  const on = (faces, test) => faces.filter(f => f.every(([i]) => test(main(i), h.verts[i])));

  // The upper body as one long shape.
  const hips = J('hips'), waist = hips.y + 0.1, neck = J('neck'), torso = trisOf(suit, n => /^(spine|hips|shoulder|neck)/.test(n)), tz = (hips.z + J('spine.003').z) / 2 + 0.02;
  const trunk = measure(V(0, waist, tz), V(0, neck.y - 0.02, tz), FRONT, torso.filter(t => t.every(v => Math.abs(v.x) < 0.2)), 12, -0.6, 1.1);
  const angles = (a, b) => Array.from({ length: 13 }, (_, i) => mix(a, b, i / 12)), memo = new Map();
  const deepAt = t => Math.max(...angles(-0.7, 0.7).map(x => trunk.radius(t, x) * Math.cos(x))), wideAt = t => Math.max(...angles(1.0, 1.57).flatMap(x => [trunk.radius(t, x) * Math.sin(x), trunk.radius(t, -x) * Math.sin(x)]));
  const once = (name, f) => t => { const k = name + t.toFixed(4); if (!memo.has(k)) memo.set(k, f(t)); return memo.get(k); }, deep = once('d', deepAt), wide = once('w', wideAt);
  const most = Math.max(...angles(0.1, 0.75).map(deep)), widest = Math.max(...angles(0.3, 0.7).map(wide));
  // A flat front: the metal goes straight over the chest instead of following it.
  const flat = (t, x, off) => {
    const f = Math.max(deep(t) - 0.012, most - 0.012 - 0.05 * Math.abs((t - 0.5) / 0.5) ** 2.4), w = Math.max(wide(t), widest - 0.045 * Math.abs((t - 0.55) / 0.5) ** 2);
    const k = Math.cos(x), n = k > 0 ? 2.7 : 2.3, b = k > 0 ? f : Math.max(trunk.radius(t, Math.PI) - 0.004, 0.09);
    return Math.max((Math.abs(Math.sin(x) / w) ** n + Math.abs(k / b) ** n) ** (-1 / n), trunk.radius(t, x) - 0.014) + off;
  };
  const bodySkin = t => { const k = h.torso(waist + t * trunk.length).slice(0, 4); return () => k; };
  const flutes = (x, n) => { const k = x * n, f = Math.abs(k - Math.round(k)) * 2; return (1 - f) ** 3; }; // sharp ridges, like real gothic armour
  const LR = [['.L', 1], ['.R', -1]];

  const armOf = {}, legOf = {};
  for (const [s] of LR) {
    const S = J('upper_arm' + s), E = J('forearm' + s), W = J('hand' + s), H = J('thigh' + s), K = J('shin' + s), A = J('foot' + s);
    armOf[s] = { S, E, W, upper: measure(S, E, UP, trisOf(suit, n => n === 'upper_arm' + s || n === 'shoulder' + s || n === 'forearm' + s), 3), fore: measure(E, W, UP, trisOf([...suit, ...body], n => n === 'forearm' + s || n === 'hand' + s), 3) };
    legOf[s] = { H, K, A, thigh: measure(H, K, FRONT, trisOf(suit, n => n === 'thigh' + s || n === 'shin' + s), 3), shin: measure(K, A, FRONT, trisOf([...suit, ...body], n => n === 'shin' + s || n === 'foot' + s), 3) };
  }

  // Head measurements.
  const skull = body.flat().map(q => q[0]).filter(i => main(i) === 'head').map(i => h.verts[i]), eyeBall = ['helper-l-eye', 'helper-r-eye'].map(g => { const v = h.groups[g].flat().map(q => h.verts[q[0]]); return v.reduce((a, p) => a.add(p), V()).divideScalar(v.length); }), eye = eyeBall[0].clone(); eye.x = Math.abs(eye.x);
  const top = Math.max(...skull.map(v => v.y)) + 0.024, low = Math.min(...skull.map(v => v.y)) - 0.022, tall = top - low, cz = (Math.max(...skull.map(v => v.z)) + Math.min(...skull.map(v => v.z))) / 2 - 0.008, slit = (eye.y - low) / tall, headSkin = rigid('head');
  const shell = (s, x, grow = 0) => {
    const dome = s > 0.56 ? Math.sqrt(Math.max(0, 1 - ((s - 0.56) / 0.44) ** 2)) : 1;
    const w = curve([[0, 0.083], [0.25, 0.093], [0.56, 0.099]], s), f = curve([[0, 0.112], [0.3, 0.117], [0.56, 0.117]], s), b = curve([[0, 0.092], [0.3, 0.108], [0.56, 0.118]], s);
    const k = Math.cos(x), y = Math.sin(x), n = k > 0 ? 2 + 2.6 * smooth(0, 0.35, k) * smooth(0.95, 0.6, s) : 2, R = ((Math.abs(y / w) ** n + Math.abs(k / (k > 0 ? f : b)) ** n) ** (-1 / n) + grow) * dome;
    return V(y * R, low + s * tall, cz + k * R);
  };
  const outward = (p, y = 0.4) => p.clone().sub(V(0, Math.min(p.y, low + 0.56 * tall), cz)).normalize();
  const eyesAt = (points, r = 0.013) => { const p = part('eyes'); out.eyes = points.map(q => q.toArray()); for (const q of points) sheet(p, { rings: 6, segs: 14, length: 0.02, edge: false, skin: headSkin, at: (t, x) => { const a = t * Math.PI; return V(q.x + Math.sin(a) * Math.cos(x) * r, q.y + Math.sin(a) * Math.sin(x) * r * 0.46, q.z + Math.cos(a) * 0.005); } }); };

  const W = {
    // ---- cloth, mail and skin
    cover, on, suit: suit, body, main, trunk,
    under(material = 'mail', test = () => true) {
      const tuck = (i, q) => {
        const v = h.verts[i], t = (v.y - waist) / trunk.length; if (!/^(spine|hips|shoulder)/.test(main(i)) || Math.abs(v.x) > 0.24) return q;
        const k = smooth(-0.15, 0.02, t) * smooth(1.08, 0.9, t) * smooth(0.24, 0.15, Math.abs(v.x)); return q.lerp(V(0, v.y, tz), k * 0.24);
      };
      cover(material, on(suit, test), { grow: -0.006, tuck });
    },
    hands(material = 'leather') { cover(material, on(body, n => /^(hand|thumb|f_)/.test(n)), { grow: material === 'leather' ? 0.0015 : 0 }); },
    claws(size = 1) {
      for (const [s, k] of LR) for (const f of ['thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky']) {
        const a = J(`${f}.02${s}`), b = J(`${f}.03${s}`), d = b.clone().sub(a).normalize(), tip = b.clone().addScaledVector(d, 0.02), L = 0.062 * size * (f === 'thumb' ? 0.7 : 1);
        pipe(part('bone'), t => tip.clone().addScaledVector(d, t * L - 0.006).addScaledVector(UP, 0.004 - t * t * L * 0.5), t => 0.0072 * (1 - t) ** 0.7 + 0.0002, { rings: 9, segs: 7, length: L, skin: [[id[`${f}.03${s}`], 1]], up: FRONT });
      }
    },
    teeth() { for (const g of ['helper-upper-teeth', 'helper-lower-teeth']) cover('bone', h.groups[g], { bones: [[id.head, 1]] }); cover('dark', h.groups['helper-tongue'], { bones: [[id.head, 1]] }); },
    eyeballs() { for (const g of ['helper-l-eye', 'helper-r-eye']) cover('dark', h.groups[g], { bones: [[id.head, 1]] }); eyesAt(eyeBall.map(p => p.clone().add(V(0, -0.001, 0.0125))), 0.0062); },
    // Thick quilted cloth, like soldiers wore. It ends at the hips, so it never touches the legs.
    gambeson() {
      const quilt = (t, x) => 0.007 * Math.abs(Math.sin(x * 11)) ** 0.6 - 0.004 * bump(t % 0.25, 0.125, 0.02);
      const p = plate('cloth', trunk, { t: [0.97, -0.42], arc: () => FULL, off: 0, segs: 132, rings: 30, thick: 0.012, skin: (t, x) => bodySkin(mix(0.97, -0.42, t))(), shape: (r, t, x) => { const y = mix(0.97, -0.42, t); return Math.max(trunk.radius(y, x), y > 0.3 ? flat(y, x, -0.006) : 0) * (y < -0.1 ? 1 + (-0.1 - y) * 0.22 : 1) + 0.012 + quilt(t, x); } });
      for (const [s] of LR) plate('cloth', armOf[s].upper, { t: [-0.12, 1.0], off: 0.01, segs: 60, rings: 16, thick: 0.01, skin: two('shoulder' + s, 'upper_arm' + s, t => 0.35 + t * 2.2), shape: (r, t, x) => Math.min(r, 0.085) + quilt(t, x) });
      return p;
    },
    fur(count = 900, long = 0.075) {
      const spots = on(suit, (n, v) => /^(spine.003|shoulder|neck|upper_arm)/.test(n) && v.y > neck.y - 0.16 && Math.abs(v.x) < 0.25), p = part('fur');
      for (let i = 0; i < count; i++) {
        const f = spots[Math.floor(rnd() * spots.length)], a = f.map(([q]) => h.verts[q]), u = rnd(), v = rnd(), q = a[0].clone().lerp(a[1], u).lerp(a[3].clone().lerp(a[2], u), v), n = a[2].clone().sub(a[0]).cross(a[3].clone().sub(a[1])).normalize();
        const d = n.clone().multiplyScalar(0.75).add(V((rnd() - 0.5) * 0.7, -0.75 + rnd() * 0.3, (rnd() - 0.5) * 0.7)).normalize(), side = d.clone().cross(n).normalize(), L = long * (0.6 + rnd() * 0.7), w = L * 0.2, sk = h.skin[f[0][0]]; q.addScaledVector(n, 0.012); p.group++;
        const rows = [0, 0.35, 0.7, 1].map(t => { const m = q.clone().addScaledVector(d, t * L).addScaledVector(UP, -t * t * L * 0.35), z = w * (1 - t) ** 0.7; return [p.vert(m.clone().addScaledVector(side, z), rnd(), t, t, sk), p.vert(m.clone().addScaledVector(n, z * 0.5), rnd(), t, t, sk), p.vert(m.clone().addScaledVector(side, -z), rnd(), t, t, sk)]; });
        for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) p.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
      }
    },

    // ---- body armour
    chest({ material = 'paint', trim = 'gold', lames = 'steel' } = {}) {
      const open = t => mix(1.5, 0.92, smooth(0.2, 0.95, t)), topSkin = bodySkin(0.72), T = t => mix(0.34, 0.93, t), fan = (t, x) => 0.0036 * flutes(x / (0.55 + t * 0.5), 4) * smooth(0.02, 0.12, t) * smooth(0.72, 0.4, t) * smooth(1.15, 0.95, Math.abs(x) / (0.55 + t * 0.5));
      const side = [0.1, 0.3, 0.5].flatMap(t => [-1, 1].map(k => [t, k * (open(t) - 0.17), 0.0055]));
      const f = plate(material, trunk, { t: [0.34, 0.93], arc: t => [-open(t), open(t)], rings: 34, segs: 110, trim: 'abs', trimOf: trim, trimW: 0.012, skin: topSkin, rivets: side, shape: (r, t, x) => flat(T(t), x, 0.026) + fan(t, x) });
      f.band(0.79, 0.805, 0.0016); f.band(0.83, 0.838, 0.0012);
      const b = plate(material, trunk, { t: [0.34, 0.95], arc: t => [Math.PI - open(t), Math.PI + open(t)], rings: 26, segs: 90, trim: 'abs', trimOf: trim, trimW: 0.012, skin: topSkin, shape: (r, t, x) => flat(mix(0.34, 0.95, t), x, 0.022) + fan(t, x - Math.PI) });
      b.band(0.79, 0.805, 0.0016);
      [[0.22, 0.44, 0.018], [0.1, 0.31, 0.013], [-0.06, 0.19, 0.008]].forEach(([a, e, off], i) => plate(lames, trunk, { t: [e, a], rings: 7, segs: 84, trim: 'b', trimOf: trim, trimW: 0.007, trimUp: 0.0018, skin: bodySkin((a + e) / 2), rivets: [-1.35, -1.0, 1.0, 1.35, 2.2, -2.2].map(x => [0.72, x, 0.0045]), shape: (r, t, x) => flat(mix(e, a, t), x, off + 0.003 * t) }));
      const flank = (t, x) => flat(t, x, 0.03);
      for (const k of [-1, 1]) for (const t of [0.42, 0.55]) { const m = { ...trunk, radius: flank }; strap(m, t, k > 0 ? [1.2, 2.0] : [-2.0, -1.2], 0.003, topSkin, k * 1.45, 0.022); }
    },
    belt() {
      const sk = two('hips', 'spine.001', 0.5), m = { ...trunk, radius: (t, x) => trunk.radius(t, x) + 0.028 };
      strap(m, -0.02, FULL, 0.004, sk, 0, 0.042); const side = trunk.radius(-0.05, 1.05) + 0.045;
      for (const x of [-0.7, -0.45, 0.45, 0.7, 2.4, -2.4]) rivet(part('gold'), m.at(-0.02, x, m.radius(-0.02, x) + 0.0045), trunk.dir(x), 0.0042, sk());
      for (const [x, w] of [[1.12, 0.075], [-1.0, 0.055]]) { const d = trunk.dir(x), y = UP.clone(), s = y.clone().cross(d), c = trunk.at(-0.13, x, side + 0.014); pouch(part('leather'), c, [s, y, d], [w, w * 1.05, 0.04], [[id.hips, 1]]); pouch(part('leather'), c.clone().addScaledVector(y, w * 0.24).addScaledVector(d, 0.005), [s, y, d], [w * 1.06, w * 0.62, 0.042], [[id.hips, 1]]); rivet(part('gold'), c.clone().addScaledVector(d, 0.0255).addScaledVector(y, w * 0.02), d, 0.0055, [[id.hips, 1]]); }
    },
    fauld({ material = 'steel', trim = 'gold', count = 3 } = {}) { for (let i = 0; i < count; i++) plate(material, trunk, { t: [-0.05 - i * 0.085, -0.17 - i * 0.085], off: 0.028, segs: 84, rings: 7, trim: 'b', trimOf: trim, trimW: 0.0075, trimUp: 0.0018, skin: rigid('hips'), rivets: [-2.3, -1.3, -0.5, 0.5, 1.3, 2.3].map(x => [0.7, x, 0.0045]), shape: (r, t) => Math.max(r, 0.15) + 0.006 * i + 0.012 * t }); },
    tassets({ material = 'paint', trim = 'gold' } = {}) { for (const [s] of LR) plate(material, legOf[s].thigh, { t: [0.05, 0.44], arc: t => { const w = mix(1.02, 0.62, smooth(0.45, 1, t)); return [-w, w]; }, off: 0.03, rings: 22, segs: 46, trim: 'abs', trimOf: trim, trimW: 0.009, skin: two('hips', 'thigh' + s, t => 0.55 + t * 0.6), shape: (r, t, x) => Math.min(r, 0.14) + 0.012 * t + 0.003 * flutes(x, 2.6) * smooth(0.1, 0.3, t) * smooth(0.95, 0.75, t) }); },
    gorget({ trim = 'gold' } = {}) {
      const m = measure(neck.clone().add(V(0, -0.05, 0)), J('head').add(V(0, 0.02, -0.01)), FRONT, trisOf([...suit, ...body], n => /^(neck|spine.003|shoulder|head)/.test(n)).filter(t => t.every(v => Math.abs(v.x) < 0.09)), 4);
      for (let i = 0; i < 3; i++) plate('steel', m, { t: [0.36 + i * 0.24, 0.02 + i * 0.24], off: 0.02, segs: 60, rings: 6, trim: i === 2 ? 'a' : 'b', trimOf: trim, trimW: 0.006, trimUp: 0.0016, skin: two('neck', 'spine.003', 0.85 - i * 0.35), shape: (r, t) => Math.min(r, 0.105) + 0.035 * (1 - (i + 1 - t) / 3) ** 2 });
    },
    pauldrons({ material = 'paint', trim = 'gold', big = 1, side = null, spikes = false } = {}) {
      for (const [s] of LR) { if (side && s !== side) continue; const arm = armOf[s].upper, R = 0.128 * big;
        for (let i = 4; i >= 0; i--) {
          const w = 2.05 - i * 0.12, sk = two('shoulder' + s, 'upper_arm' + s, 0.32 + i * 0.22);
          plate(material, arm, { t: [i ? -0.2 + i * 0.145 : -0.26, 0.07 + i * 0.15], arc: () => [-w, w], off: 0.05 - i * 0.006, segs: 64, rings: i ? 7 : 18, trim: 'b', trimOf: trim, trimW: i ? 0.007 : 0.011, trimUp: i ? 0.0018 : 0.003, skin: sk, rivets: i ? [[0.6, -w + 0.2, 0.005], [0.6, w - 0.2, 0.005], [0.6, 0, 0.004]] : [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map(x => [0.86, x, 0.005]),
            shape: (r, t, x) => i ? Math.min(r * big, R) - 0.004 * i + 0.006 * t : (Math.min(r * big, R) + 0.004) * Math.sqrt(clamp(0.1 + 1.3 * t, 0, 1)) + 0.003 * flutes(x, 2.4) * smooth(0.25, 0.5, t) * smooth(0.86, 0.7, t) });
        }
        if (spikes) for (const [t, x, L] of [[-0.02, 0, 0.13], [0.03, 0.7, 0.1], [0.03, -0.7, 0.1], [-0.12, 0.35, 0.09], [-0.12, -0.35, 0.09]]) { const p = arm.at(t, x, R * 0.94), d = arm.dir(x).addScaledVector(arm.mid(1).sub(arm.mid(0)).normalize(), 0.12); pipe(part('steel'), k => p.clone().addScaledVector(d, k * L * big), k => 0.017 * big * (1 - k) + 0.0004, { rings: 6, segs: 10, length: L, skin: two('shoulder' + s, 'upper_arm' + s, 0.35)(0), up: FRONT, wear: 0.4 }); }
      }
    },
    arms({ trim = 'gold', upper = true, only = null } = {}) {
      for (const [s, k] of LR) { if (only && s !== only) continue; const { S, E, upper: arm, fore } = armOf[s], up = rigid('upper_arm' + s), lo = rigid('forearm' + s), mid = two('upper_arm' + s, 'forearm' + s, 0.5);
        if (upper) { plate('steel', arm, { t: [0.44, 0.85], off: 0.011, segs: 48, rings: 12, trim: 'b', trimOf: trim, trimW: 0.008, skin: up, shape: (r, t, x) => r + 0.0022 * flutes(x, 1.6) * smooth(0.1, 0.4, t) * smooth(0.95, 0.7, t) }); plate('steel', arm, { t: [0.8, 0.95], off: 0.014, arc: () => [-1.9, 1.9], segs: 40, rings: 5, skin: up, rivets: [[0.5, -1.7], [0.5, 1.7]] }); }
        plate('steel', fore, { t: [0.1, 0.9], off: 0.012, rings: 26, segs: 56, trim: 'a', trimOf: trim, trimW: 0.008, skin: lo, rivets: [0.25, 0.45, 0.65].flatMap(t => [[t, 2.6, 0.0036], [t, -2.6, 0.0036]]), shape: (r, t, x) => r + 0.01 * bump(t, 0, 0.12) + 0.0055 * bump(x, 0, 0.1) * smooth(0.05, 0.2, t) + 0.0025 * (bump(x, 0.8, 0.09) + bump(x, -0.8, 0.09)) });
        strap(fore, 0.32, FULL, 0.0155, lo, 2.2, 0.018); strap(fore, 0.68, FULL, 0.0155, lo, 2.2, 0.018);
        // Elbow: a cup, and a round wing that protects the side.
        const d = arm.dir(0), side = E.clone().sub(S).normalize(), back = side.clone().cross(d).multiplyScalar(-k), cup = (t, x, g = 0) => { const a = mix(0.02, 1.62, t), q = Math.sin(a); return E.clone().addScaledVector(back, 0.012 + Math.cos(a) * (0.06 + g)).addScaledVector(side, Math.cos(x) * q * (0.064 + g)).addScaledVector(d, Math.sin(x) * q * (0.06 + g)); };
        sheet(part('steel'), { rings: 14, segs: 40, length: 0.1, round: 0.06, skin: mid, core: () => E, at: (t, x) => cup(t, x, 0.0035 * bump(Math.sin(x) * Math.sin(t * 1.6), 0, 0.12)) });
        sheet(part(trim), { rings: 5, segs: 40, length: 0.01, round: 0.06, edge: false, skin: mid, at: (t, x) => cup(0.9 + t * 0.1, x, 0.0006 + 0.0024 * Math.sin(t * Math.PI) ** 0.5) });
        const wing = (t, x, g) => { const r = 0.012 + t * 0.05 * (1 + 0.1 * Math.cos(x * 6)); return E.clone().addScaledVector(d, 0.058 + 0.01 * (1 - t * t) + g).addScaledVector(side, Math.cos(x) * r).addScaledVector(back, Math.sin(x) * r + 0.012); };
        sheet(part('steel'), { rings: 10, segs: 48, length: 0.05, round: 0.04, skin: mid, core: () => E, sides: 'b', at: (t, x) => wing(t, x, 0.0022 * Math.abs(Math.cos(x * 3)) * t) }); rivet(part(trim), wing(0, 0, 0.001).add(wing(0, Math.PI, 0.001)).multiplyScalar(0.5), d, 0.013, mid(0));
        sheet(part(trim), { rings: 4, segs: 48, length: 0.008, round: 0.04, edge: false, skin: mid, at: (t, x) => wing(0.86 + 0.14 * t, x, 0.001 + 0.0032 * Math.sin(t * Math.PI) ** 0.5) });
      }
    },
    gauntlets({ trim = 'gold', only = null } = {}) {
      for (const [s] of LR) { if (only && s !== only) continue; const { fore, W: wrist } = armOf[s], lo = rigid('forearm' + s), ha = rigid('hand' + s), knuckle = J('f_middle.01' + s);
        plate('steel', fore, { t: [0.72, 1.04], off: 0.018, segs: 60, rings: 16, trim: 'ab', trimOf: trim, trimW: 0.007, skin: lo, rivets: Array.from({ length: 8 }, (_, i) => [0.24, i * 0.785, 0.0036]), shape: (r, t, x) => Math.min(r, 0.062) + 0.024 * (1 - t) ** 1.6 + 0.002 * flutes(x, 1.27) * smooth(0.2, 0.4, t) });
        const palm = measure(wrist, knuckle, UP, trisOf(body, n => n === 'hand' + s || /^f_.*01/.test(n)), 3);
        [[-0.02, 0.36], [0.27, 0.66], [0.56, 0.98]].reverse().forEach((t, i) => plate('steel', palm, { t, arc: () => [-1.22, 1.22], off: 0.0095 - i * 0.0012, segs: 34, rings: 6, trim: 'b', trimOf: trim, trimW: 0.0045, trimUp: 0.0012, thick: 0.002, skin: ha, rivets: [[0.45, -1.05, 0.0028], [0.45, 1.05, 0.0028]], shape: (r, t, x) => r + 0.0016 * flutes(x, 1.65) }));
        for (const f of ['f_index', 'f_middle', 'f_ring', 'f_pinky', 'thumb']) for (let k = 1; k <= 3; k++) {
          const a = J(`${f}.0${k}${s}`), b = k < 3 ? J(`${f}.0${k + 1}${s}`) : a.clone().add(a.clone().sub(J(`${f}.02${s}`)).normalize().multiplyScalar(0.025)), up = f === 'thumb' ? V(0, 1, 0.75) : UP;
          const m = measure(a, b, up, trisOf(body, n => n.startsWith(f + '.') && n.endsWith(s)), 1, -0.1, 1.1, 7), sk = rigid(`${f}.0${k}${s}`);
          plate('steel', m, { t: [-0.06, k === 3 ? 1 : 0.94], arc: () => [-1.3, 1.3], off: 0.0036, segs: 16, rings: 5, roll: 0.0012, thick: 0.0015, skin: sk, shape: (r, t, x) => Math.min(r, 0.0165) * (k === 3 ? Math.sqrt(1 - 0.7 * t * t) : 1) + 0.0012 * bump(x, 0, 0.25) });
          if (k === 1 && f !== 'thumb') rivet(part(trim), m.at(0.02, 0, m.radius(0.02, 0) + 0.005), m.dir(0), 0.0058, sk());
        }
      }
    },
    legs({ trim = 'gold', material = 'steel', knee = 'paint' } = {}) {
      for (const [s, k] of LR) { const { K, thigh, shin } = legOf[s], up = rigid('thigh' + s), lo = rigid('shin' + s), mid = two('thigh' + s, 'shin' + s, 0.5);
        plate(material, thigh, { t: [0.22, 0.85], arc: () => [-2.15, 2.15], off: 0.013, rings: 26, segs: 64, trim: 'as', trimOf: trim, trimW: 0.008, skin: up, shape: (r, t, x) => r + 0.006 * bump(x, 0, 0.09) + 0.0025 * (bump(x, 0.65, 0.07) + bump(x, -0.65, 0.07)) * smooth(0.05, 0.25, t) });
        for (const t of [0.42, 0.68]) strap(thigh, t, [2.0, Math.PI * 2 - 2.0], 0.006, up, Math.PI, 0.02);
        plate(material, thigh, { t: [0.8, 0.95], arc: () => [-1.75, 1.75], off: 0.018, rings: 6, segs: 46, skin: up, rivets: [[0.5, -1.5], [0.5, 1.5]] }); plate(material, shin, { t: [0.17, 0.03], arc: () => [-1.7, 1.7], off: 0.02, rings: 6, segs: 46, skin: lo, rivets: [[0.5, -1.45], [0.5, 1.45]] });
        plate(material, shin, { t: [0.13, 0.94], off: 0.012, rings: 28, segs: 64, trim: 'b', trimOf: trim, trimW: 0.009, skin: lo, rivets: [0.2, 0.4, 0.6, 0.8].flatMap(t => [[t, 1.7, 0.0036], [t, -1.7, 0.0036]]), shape: (r, t, x) => r + 0.008 * bump(x, 0, 0.1) + 0.012 * smooth(0.86, 1, t) + 0.002 * (bump(Math.abs(x), 1.57, 0.04)) });
        strap(shin, 0.36, FULL, 0.016, lo, k * 2.2, 0.018); strap(shin, 0.72, FULL, 0.016, lo, k * 2.2, 0.018);
        const r0 = thigh.radius(1, 0), cup = (t, x, g = 0) => { const a = mix(0.02, 1.75, t), q = Math.sin(a); return K.clone().add(V(Math.sin(x) * q * (0.075 + g), Math.cos(x) * q * (0.082 + g), r0 - 0.033 + Math.cos(a) * (0.06 + g) + 0.009 * bump(Math.sin(x) * q, 0, 0.11))); };
        sheet(part(knee), { rings: 14, segs: 48, length: 0.13, round: 0.075, skin: mid, core: () => K, at: (t, x) => cup(t, x) }); sheet(part(trim), { rings: 5, segs: 48, length: 0.01, round: 0.075, edge: false, skin: mid, at: (t, x) => cup(0.92 + t * 0.08, x, 0.0006 + 0.0026 * Math.sin(t * Math.PI) ** 0.5) });
        const sx = Math.sign(K.x), wx = thigh.radius(1, sx * 1.57) + 0.016, wing = (t, x, g) => { const r = 0.012 + t * 0.052 * (1 + 0.1 * Math.cos(x * 6)); return K.clone().add(V(sx * (wx + 0.01 * (1 - t * t) + g), Math.cos(x) * r, Math.sin(x) * r - 0.006)); };
        sheet(part(material), { rings: 10, segs: 48, length: 0.05, round: 0.04, skin: mid, core: () => K, sides: 'b', at: (t, x) => wing(t, x, 0.0022 * Math.abs(Math.cos(x * 3)) * t) }); rivet(part(trim), wing(0, 0, 0.001).add(wing(0, Math.PI, 0.001)).multiplyScalar(0.5), V(sx, 0, 0), 0.013, mid(0));
        sheet(part(trim), { rings: 4, segs: 48, length: 0.008, round: 0.04, edge: false, skin: mid, at: (t, x) => wing(0.86 + 0.14 * t, x, 0.001 + 0.0032 * Math.sin(t * Math.PI) ** 0.5) });
      }
    },
    shoes(material = 'steel') {
      for (const [s] of LR) { const A = J('foot' + s), T = J('toe' + s), toe = T.clone().add(V(0, 0.005, 0.085)), heel = A.clone().add(V(0, -0.035, -0.07)), m = measure(heel, toe, UP, trisOf([...body, ...suit], n => n === 'foot' + s || n === 'toe' + s), 3, -0.1, 1.15);
        const boot = material === 'leather', N = boot ? 1 : 7;
        if (boot) { plate('leather', m, { t: [0, 1.04], off: 0.009, rings: 26, segs: 44, roll: 0.002, skin: (t, x) => two('foot' + s, 'toe' + s, smooth(0.55, 0.8, t))(t, x), shape: (r, t, x) => Math.min(r, 0.09) * Math.sqrt(1 - 0.85 * smooth(0.8, 1, t) ** 2) + 0.0015 * Math.sin(t * 60) * smooth(0.45, 0.6, t) * smooth(0.85, 0.7, t) }); plate('leather', legOf[s].shin, { t: [0.3, 0.97], off: 0.01, rings: 26, segs: 46, roll: 0.005, skin: rigid('shin' + s), shape: (r, t, x) => r + 0.004 * bump(t, 0, 0.07) + 0.002 * Math.sin(t * 38 + x * 2) * smooth(0.6, 0.85, t) }); for (const t of [0.42, 0.64, 0.86]) strap(legOf[s].shin, t, FULL, 0.014, rigid('shin' + s), 1.2, 0.016); }
        else { for (let i = N - 1; i >= 0; i--) plate(material, m, { t: [0.02 + i * 0.14, 0.2 + i * 0.14], arc: () => [-2.0, 2.0], off: 0.0125 - i * 0.0006, rings: 6, segs: 36, roll: 0.0025, skin: i > 4 ? rigid('toe' + s) : rigid('foot' + s), rivets: [[0.5, -1.7, 0.0036], [0.5, 1.7, 0.0036]], shape: (r, t, x) => Math.min(r, 0.085) * (i === N - 1 ? Math.sqrt(1 - 0.75 * t * t) : 1) + 0.002 * bump(x, 0, 0.12) }); cover('leather', on(body, n => /^(foot|toe)/.test(n) && n.endsWith(s)), { grow: 0.002 }); }
      }
    },

    // ---- helmets
    helm({ material = 'paint', trim = 'gold', comb = true } = {}) {
      const p = part(material), g = part(trim), st = part('steel'), gap = x => 0.0105 / tall * smooth(1.2, 0.85, Math.abs(x)), core = v => V(0, v.y, cz), hs = headSkin, round = 0.105;
      sheet(p, { rings: 26, segs: 112, length: tall * slit, round, skin: hs, core, at: (t, x) => shell(mix(0, slit - gap(x), t), x) });
      sheet(p, { rings: 34, segs: 112, length: tall * (1 - slit), round, skin: hs, core, sides: 'a', at: (t, x) => shell(mix(slit + gap(x), 0.9998, Math.sin(t * Math.PI / 2)), x, 0.0035 + 0.0016 * flutes(x, 1.91) * smooth(0.25, 0.4, t) * smooth(0.98, 0.7, t)) });
      const lift = t => Math.sin(clamp(t, 0, 1) * Math.PI) ** 0.45, ribbon = (part, a, b, up, x0 = -Math.PI, x1 = Math.PI) => sheet(part, { rings: 6, segs: 112, length: 0.02, round, skin: hs, edge: false, arc: () => [x0, x1], at: (t, x) => shell(mix(a(x), b(x), t), x, 0.0006 + up * lift(t)) });
      ribbon(g, x => slit + gap(x) + 0.001, x => slit + gap(x) + 0.03 / tall, 0.0062); ribbon(st, x => slit - gap(x) - 0.013 / tall, x => slit - gap(x), 0.0028, -1.35, 1.35); ribbon(g, () => 0, () => 0.013 / tall, 0.0036); ribbon(st, () => 0.02 / tall, () => 0.026 / tall, 0.0016);
      for (let i = 0; i < 20; i++) { const x = (i + 0.5) / 20 * Math.PI * 2, q = shell(slit + gap(x) + 0.016 / tall, x, 0.0064); rivet(st, q, outward(q), 0.0042, hs()); }
      for (let i = 0; i < 16; i++) { const x = (i + 0.5) / 16 * Math.PI * 2, q = shell(0.036 / tall, x, 0.0004); rivet(g, q, outward(q), 0.0036, hs()); }
      for (const x of [-1.42, 1.42]) { const q = shell(slit, x, 0.004); rivet(g, q, outward(q), 0.0125, hs()); }
      // Breathing holes: rows of small slots, cut flush into the flat front.
      const dk = part('dark'); dk.group++;
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) { if (i === 5 && k === 2) continue; const x = s * (0.2 + i * 0.125 + (k % 2) * 0.06), y = slit - 0.15 - k * 0.09, w = 0.016, v = 0.027; dk.quad(...[[-w, -v], [w, -v], [w, v], [-w, v]].map(([a, b]) => dk.vert(shell(y + b, x + a, 0.0011), 0, 0, 0, hs()))); }
      sheet(dk, { rings: 8, segs: 24, length: 0.2, edge: false, skin: hs, at: (t, x) => shell(mix(0.02, 0.97, t), x, 0).lerp(V(0, low + mix(0.02, 0.97, t) * tall, cz), 0.13) }); // darkness inside
      if (comb) { const mid = t => t < 0.5 ? shell(mix(0.63, 1, Math.sin(t * Math.PI)), 0, 0.002) : shell(mix(0.42, 1, Math.sin(t * Math.PI)), Math.PI, 0.002); sheet(st, { rings: 40, segs: 14, length: 0.4, round: 0.01, edge: false, skin: hs, arc: () => [-1, 1], at: (t, x) => { const q = mid(t), n = outward(q); return q.addScaledVector(n, -0.002 + 0.017 * Math.sin(t * Math.PI) ** 0.5 * (1 - Math.abs(x) ** 2.4)).add(V(x * 0.0058, 0, 0)); } }); }
      eyesAt([-1, 1].map(s => shell(slit, s * 0.32).add(V(0, 0, -0.009))));
    },
    // An iron hat with a wide brim: you can see the dead face under it.
    kettle() {
      const p = part('steel'), core = v => V(0, v.y, cz), line = slit + 0.045 / tall, brim = (t, x) => { const r = 1 + t * 0.62, q = shell(line, x, 0.006); return V(q.x * r, q.y - t * t * 0.03 + 0.004 * Math.sin(x * 3 + 1) * t, cz + (q.z - cz) * r); };
      sheet(p, { rings: 30, segs: 90, length: tall * (1 - line), round: 0.105, skin: headSkin, core, sides: 'a', at: (t, x) => shell(mix(line, 0.9998, Math.sin(t * Math.PI / 2)), x, 0.006 + 0.0022 * flutes(x, 0.96) * smooth(0.1, 0.3, t)) });
      sheet(p, { rings: 12, segs: 90, length: 0.065, round: 0.13, skin: headSkin, core: v => v.clone().add(V(0, -1, 0)), sides: 'b', at: brim });
      sheet(p, { rings: 5, segs: 90, length: 0.02, round: 0.105, edge: false, skin: headSkin, at: (t, x) => shell(line + t * 0.022 / tall, x, 0.0066 + 0.003 * Math.sin(t * Math.PI) ** 0.5) });
      for (let i = 0; i < 18; i++) { const x = i / 18 * Math.PI * 2, q = shell(line + 0.011 / tall, x, 0.0095); rivet(p, q, outward(q), 0.0042, headSkin()); }
      for (const s of [-1, 1]) pipe(part('leather'), t => shell(mix(line, 0.06, t), s * mix(1.4, 0.75, t), mix(0.004, -0.012, t)), () => [0.009, 0.0018], { rings: 14, segs: 8, skin: headSkin(), up: V(s, 0, 0) });
    },
    horned() {
      const p = part('steel'), core = v => V(0, v.y, cz), line = slit + 0.03 / tall, bone = part('bone');
      sheet(p, { rings: 30, segs: 96, length: tall * (1 - line), round: 0.11, skin: headSkin, core, sides: 'a', at: (t, x) => shell(mix(line, 0.9998, Math.sin(t * Math.PI / 2)), x, 0.007 + 0.0025 * flutes(x, 1.27) * smooth(0.1, 0.3, t)) });
      sheet(part('gold'), { rings: 6, segs: 96, length: 0.03, round: 0.11, edge: false, skin: headSkin, at: (t, x) => shell(line + t * 0.04 / tall, x, 0.0076 + 0.005 * Math.sin(t * Math.PI) ** 0.5) });
      sheet(p, { rings: 22, segs: 90, length: tall * line, round: 0.11, skin: headSkin, core, arc: t => { const o = mix(0.5, 0.95, smooth(0.55, 0.95, t)); return [o, Math.PI * 2 - o]; }, at: (t, x) => shell(mix(0.02, line, t), x, 0.004 + 0.006 * (1 - t)) });
      for (let i = 0; i < 16; i++) { const x = (i + 0.5) / 16 * Math.PI * 2, q = shell(line + 0.02 / tall, x, 0.0125); rivet(p, q, outward(q), 0.0055, headSkin()); }
      for (const s of [-1, 1]) { const a = shell(0.72, s * 1.5, 0); pipe(bone, t => a.clone().add(V(s * (0.17 * Math.sin(t * 1.7)), 0.03 + 0.24 * t * t - 0.05 * Math.sin(t * 3.1), 0.1 * t * t)), (t, x) => 0.035 * (1 - t) ** 0.75 * (1 + 0.05 * Math.sin(t * 70)) + 0.0006, { rings: 48, segs: 16, length: 0.4, skin: headSkin(), up: FRONT }); pipe(part('gold'), t => a.clone().add(V(s * (-0.006 + t * 0.03), 0.026 - 0.002 * t, 0)), () => 0.04, { rings: 3, segs: 20, skin: headSkin(), up: FRONT }); }
      out.eyes = eyeBall.map(q => q.clone().add(V(0, 0, 0.02)).toArray());
    },
    // Where the cape is tied: a row of points over the shoulders. The cape itself is real cloth, see src/cape.js.
    cape() {
      const at = u => trunk.at(0.955 - 0.075 * u * u, Math.PI - u * 1.12, flat(0.92, Math.PI - u * 1.12, 0.034 + 0.006 * u * u));
      out.cape = Array.from({ length: 13 }, (_, i) => at(i / 12 * 2 - 1).toArray());
      for (const u of [-1, 1]) { const p = at(u), d = trunk.dir(Math.PI - u * 1.12); rivet(part('gold'), p.clone().addScaledVector(d, 0.002), d, 0.021, bodySkin(0.72)()); }
    },
  };
  choose(W);
  out.parts = [...bag.values()]; for (const p of out.parts) p.finish();
  return out;
}
