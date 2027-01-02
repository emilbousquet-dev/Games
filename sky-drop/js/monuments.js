// ============================================================
//  SKY DROP: THE FAMOUS BUILDINGS OF PARIS
//  Churches, palaces and towers with their real shape. There are two kinds:
//   - "exact": the map knows every piece of the building (walls, slanted roofs, domes, points)
//   - "roofs": an airplane measured the roof with a laser, and we made it from triangles
//  The data is in js/paris-map.js.
// ============================================================
SD.buildMonuments = function ({ map, DATA, numbers, bytes, poly, addSolid, pile, rgb, tallOf, realOf, wallMat, keepFree }) {
  const HD = SD.HD, TILE = 1000, FINE = DATA.fine, exact = numbers(DATA.exact), tiles = new Map();
  // the colors of the roofs: zinc, slate, gold, old copper, white stone, lead, orange tiles, glass, stone
  const ROOF = ['#9aa6ae', '#5d6873', '#dca63a', '#7fae9a', '#f3eee2', '#8f9aa2', '#b9735a', '#a9c3c4', '#d3c6a8'].map((h) => rgb(h)), KIND = [0, 0, 1, 0, 2, 0, 2, 3, 2];      // kind: 0 = metal plates, 1 = gold, 2 = stone, 3 = glass
  const PLAIN = [rgb('#dccdaa'), rgb('#dccdaa', 0.8)], WHITE = [rgb('#f4efe4'), rgb('#f4efe4', 0.85)], STEEL = [rgb('#8d979c'), rgb('#8d979c', 0.85)];
  const tileAt = (x, z) => { const a = Math.floor(x / TILE), b = Math.floor(z / TILE), id = a * 1000 + b; let t = tiles.get(id); if (!t) tiles.set(id, t = { x: (a + 0.5) * TILE, z: (b + 0.5) * TILE, list: [], roofs: [], solid: false, meshes: null }); return t; };
  for (let i = 0; i < exact.length;) { const at = i, size = (exact[i] & 3) === 1 ? 3 : 2; tileAt(exact[i + 6] * FINE, exact[i + 7] * FINE).list.push(at); let n = exact[i + 4]; i += 5; while (n--) i += exact[i] * size + 1; }
  for (const r of DATA.roofs) tileAt(r.x, r.z).roofs.push(r);
  const look = (v) => ({ kind: v & 3, wall: (v >> 2) & 3, roof: (v >> 4) & 15, n: (v >> 8) & 127 });
  // read one piece. All heights grow a bit, just like the other houses (see BIG in paris.js)
  function piece(i) {
    const h = { ...look(exact[i]), y1: tallOf(exact[i + 1] / 10), y0: exact[i + 2] > 5 ? tallOf(exact[i + 2] / 10) : 0, tip: 0, rings: [], ys: null, id: i }; h.tip = h.y1 - tallOf((exact[i + 1] - exact[i + 3]) / 10); if (h.kind === 1) h.ys = []; let n = exact[i + 4]; i += 5;
    while (n--) { const k = exact[i++], r = []; for (let q = 0; q < k; q++) { r.push(exact[i++] * FINE, exact[i++] * FINE); if (h.kind === 1) h.ys.push(tallOf(exact[i++] / 10)); } h.rings.push(r); } return h;
  }
  const middle = (r) => { let x = 0, z = 0; for (let q = 0; q < r.length; q += 2) { x += r[q]; z += r[q + 1]; } return [x / r.length * 2, z / r.length * 2]; }, shrink = (r, [x, z], k) => r.map((v, q) => (q % 2 ? z + (v - z) * k : x + (v - x) * k));
  const DOME = [[1, 0], [0.98, 0.2], [0.92, 0.38], [0.83, 0.56], [0.71, 0.71], [0.56, 0.83], [0.38, 0.92], [0.2, 0.98], [0, 1]], POINT = [[1, 0], [0, 1]];

  // ---------- roofs made of laser points ----------
  function open(r) {
    if (r.P) return r; const p = numbers(r.pts), n = p.length / 3; r.P = new Float32Array(p.length); for (let i = 0; i < n; i++) { r.P[i * 3] = r.x + p[i * 3] / 10; r.P[i * 3 + 1] = tallOf(p[i * 3 + 2] / 10); r.P[i * 3 + 2] = r.z + p[i * 3 + 1] / 10; }
    r.T = new Uint16Array(bytes(r.tri).buffer); r.W = new Uint16Array(bytes(r.wall).buffer); const d = numbers(r.rings); r.shapes = []; for (let i = 0; i < d.length;) { const rings = []; let m = d[i++]; while (m--) { const k = d[i++], q = []; for (let j = 0; j < k * 2; j++) q.push(d[i++] * FINE); rings.push(q); } r.shapes.push(rings); } return r;
  }
  // how high is the roof at every meter? (to walk and land on it)
  function field(r) {
    open(r); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const P = r.P; for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
    const X = Math.floor(x0), Z = Math.floor(z0), W = Math.ceil(x1) - X + 1, H = Math.ceil(z1) - Z + 1, g = new Float32Array(W * H);
    for (let t = 0; t < r.T.length; t += 3) { const [a, b, c] = [r.T[t] * 3, r.T[t + 1] * 3, r.T[t + 2] * 3], ax = P[a], az = P[a + 2], ux = P[b] - ax, uz = P[b + 2] - az, vx = P[c] - ax, vz = P[c + 2] - az, D = ux * vz - uz * vx; if (Math.abs(D) < 1e-6) continue; const i0 = Math.floor(Math.min(ax, P[b], P[c])), i1 = Math.ceil(Math.max(ax, P[b], P[c])), j0 = Math.floor(Math.min(az, P[b + 2], P[c + 2])), j1 = Math.ceil(Math.max(az, P[b + 2], P[c + 2]));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const s = ((i - ax) * vz - (j - az) * vx) / D, q = (ux * (j - az) - uz * (i - ax)) / D; if (s < -0.02 || q < -0.02 || s + q > 1.02) continue; const k = (j - Z) * W + i - X, y = P[a + 1] + (P[b + 1] - P[a + 1]) * s + (P[c + 1] - P[a + 1]) * q; if (y > g[k]) g[k] = y; } }
    const get = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : g[j * W + i]);
    return (x, z) => { const u = x - X, v = z - Z, i = Math.floor(u), j = Math.floor(v), a = get(i, j), b = get(i + 1, j), c = get(i, j + 1), d = get(i + 1, j + 1), m = Math.max(a, b, c, d); if (!m) return 0; const f = u - i, e = v - j; return ((a || m) * (1 - f) + (b || m) * f) * (1 - e) + ((c || m) * (1 - f) + (d || m) * f) * e; };
  }
  // ---------- the Centre Pompidou: a museum with all its pipes on the outside! ----------
  const POM = { x: 3167, z: 2835, c: 0.905, s: 0.426, l: 83, w: 29 }, pom = (u, v) => [POM.x + u * POM.c + v * POM.s, POM.z - u * POM.s + v * POM.c], pomBox = (u0, u1, v0, v1) => [...pom(u0, v0), ...pom(u1, v0), ...pom(u1, v1), ...pom(u0, v1)];
  tileAt(POM.x, POM.z).pompidou = true;
  function pompidou(rest) {
    const WH = rgb('#f2f2ee'), GREY = rgb('#aeb4b8'), BLUE = rgb('#2f74c8'), GREEN = rgb('#2f9a58'), YELLOW = rgb('#f0bd28'), RED = rgb('#cf3030'), GLASS = rgb('#a9c3c4'), T = tallOf(42), F = T / 6, { l, w } = POM;
    const box = (u0, u1, v0, v1, y0, y1, k, kind = 4) => { const g = pomBox(u0, u1, v0, v1); rest.kind(kind); for (let q = 0; q < 8; q += 2) { const o = (q + 2) % 8; rest.wall2(g[q], g[q + 1], g[o], g[o + 1], y0, y1, y1, k, k); } rest.roof([g], y1, k); if (y0 > 1) rest.roof([g], y0, k, true); };
    const at = (p) => { const [x, z] = pom(p[0], p[2]); return new THREE.Vector3(x, p[1], z); }, tube = (a, b, r, k, n = 7, kind = 4) => { const A = at(a), B = at(b), D = B.clone().sub(A).normalize(), U = Math.abs(D.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), V = new THREE.Vector3().crossVectors(D, U).normalize(); U.crossVectors(V, D); rest.kind(kind);
      const P = (o, i) => { const q = i / n * Math.PI * 2, c = Math.cos(q) * r, s = Math.sin(q) * r; return [o.x + U.x * c + V.x * s, o.y + U.y * c + V.y * s, o.z + U.z * c + V.z * s]; }; for (let i = 0; i < n; i++) { rest.tri(P(A, i), P(A, i + 1), P(B, i + 1), k); rest.tri(P(A, i), P(B, i + 1), P(B, i), k); } };
    box(-l + 3, l - 3, -22, 22, 0, T, GLASS, 3);
    for (let i = 1; i <= 6; i++) box(-l, l, -w, w, i * F - 0.7, i * F, i === 6 ? GREY : WH);
    for (let i = 0; i <= 13; i++) { const u = -l + i * l * 2 / 13; for (const v of [-w, -22.6, 22.6, w]) tube([u, 0, v], [u, T + (Math.abs(v) < 25 ? 0 : 1.2), v], Math.abs(v) < 25 ? 0.45 : 0.22, WH, 6); if (i < 13) for (let f = 0; f < 6; f++) for (const v of [-w, w]) { const e = u + l * 2 / 13; tube([u, f * F, v], [e, f * F + F, v], 0.09, WH, 3); tube([u, f * F + F, v], [e, f * F, v], 0.09, WH, 3); } }
    // the street side: pipes, pipes, pipes
    for (let u = -l + 4, i = 0; u < l - 3; i++) { const k = (i * 7 + 3) % 10, c = k < 4 ? BLUE : k < 6 ? GREEN : k < 8 ? YELLOW : RED, r = c === BLUE ? 1.25 : c === GREEN ? 0.75 : c === YELLOW ? 0.6 : 0; if (r) { const top = T + (c === BLUE ? 2.5 : 1), low = (i * 3) % 4 === 1 ? F : 0; tube([u, low, 25.6], [u, top, 25.6], r, c, 9); if (c === BLUE) for (let f = 1; f < 6; f += 2) tube([u, f * F + 3.4, 25.6], [Math.min(l, u + 9), f * F + 3.4, 25.6], 0.8, c, 8); u += r * 2 + 1.1; } else { box(u, u + 4.2, 23.5, 27.6, 0, T + 4.5, RED); u += 6; } }
    for (let i = 0; i < 7; i++) { const u = -62 + i * 20; box(u - 5, u + 5, 8, 17, T, T + 3.6, i % 3 ? BLUE : WH); tube([u, T, -4], [u, T + 5.2, -4], 1.3, WH, 10); }
    // the square side: the glass tube with the escalators goes up to the roof
    let u = -l + 4, y = F; const v = -w - 2.1; tube([u - 5, y + 1.9, v], [u, y + 1.9, v], 1.85, GLASS, 10, 3); for (let f = 1; f < 6; f++) { const e = u + 23; tube([u, y + 1.9, v], [e, y + F + 1.9, v], 1.85, GLASS, 10, 3); tube([u, y + 0.15, v], [e, y + F + 0.15, v], 0.75, RED, 6); tube([e, y + F + 1.9, v], [e + 7, y + F + 1.9, v], 1.85, GLASS, 10, 3); tube([e, y + F + 0.15, v], [e + 7, y + F + 0.15, v], 0.75, RED, 6); u = e + 7; y += F; }
  }
  // ---------- three famous columns ----------
  const COLUMNS = [['obelisk', 2.32113, 48.86548], ['vendome', 2.32945, 48.86747], ['bastille', 2.36915, 48.85315], ['republic', 2.36384, 48.86738], ['nation', 2.39590, 48.84838]].map(([n, lon, lat]) => { const e = (lon - 2.2945) * 111320 * Math.cos(48.8584 * Math.PI / 180), q = (lat - 48.8584) * 110574, c = { n, x: (e + q) * Math.SQRT1_2, z: (e - q) * Math.SQRT1_2 }; (tileAt(c.x, c.z).columns ||= []).push(c); return c; });
  // ---------- the football stadiums: a roof with a hole that floats above the seats. f = how far from the middle (1 = the edge of the roof, 0.5 = the edge of the hole) ----------
  const BLUE_ = '#4a6ea8', PALE = '#b8bfc9', ARENAS = [
    { name: 'Stade de France', x: 8565.6, z: -1765.5, a: 158, b: 135, ux: -0.624, uz: 0.781, top: 42.5, seats: [BLUE_, PALE, BLUE_], roof: '#eceff2', wall: ['#cfcdc8', '#bdbbb6'], track: true, needles: 18 },
    { name: 'Parc des Princes', x: -3472, z: -821, top: 33, seats: ['#a83240', '#2b3f78', '#a83240'], roof: '#d6d4ce', wall: ['#d8d4cb', '#a8a49b'] },
    { name: 'Stade Jean Bouin', x: -3335, z: -974, top: 26, seats: ['#3f7fb8', '#dfe5ea', '#3f7fb8'], roof: '#f0f2f3', wall: ['#eef0f1', '#c3ced6'], wave: 5 }];
  const SEATS = [[0.90, 0.80], [0.70, 0.47], [0.70, 0.40], [0.60, 0.22], [0.60, 0.19], [0.515, 0.05], [0.515, 0]], RAYS = 80;
  for (const s of ARENAS) {
    s.n = 'stade'; s.out = []; s.hole = [];
    if (!s.a) {      // the laser knows the real shape of this one: look from the middle in 80 directions, how far is the hole and how far is the outside?
      let best = null, bd = 90; for (const t of tiles.values()) for (const r of t.roofs) { for (const g of open(r).shapes) { if (g.length < 2) continue; const m = middle(g[1]), d = Math.hypot(m[0] - s.x, m[1] - s.z); if (d < bd) { bd = d; best = { t, r, g, m }; } } } if (!best) { s.gone = true; continue; }
      best.t.roofs.splice(best.t.roofs.indexOf(best.r), 1); [s.x, s.z] = best.m; const far = (g, dx, dz) => { let o = 1; for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) { const ex = g[i] - g[j], ez = g[i + 1] - g[j + 1], det = dx * ez - dz * ex; if (Math.abs(det) < 1e-9) continue; const k = ((g[j] - s.x) * ez - (g[j + 1] - s.z) * ex) / det, t = ((g[j] - s.x) * dz - (g[j + 1] - s.z) * dx) / det; if (k > o && t >= 0 && t <= 1) o = k; } return o; };
      let long = 0; for (let i = 0; i < RAYS; i++) { const p = i / RAYS * 6.28319, dx = Math.cos(p), dz = Math.sin(p); s.out.push(far(best.g[0], dx, dz)); s.hole.push(far(best.g[1], dx, dz)); }
      for (const k of ['out', 'hole']) for (let n = 0; n < (k === 'out' ? 2 : 9); n++) s[k] = s[k].map((v, i, l) => (l[(i + RAYS - 1) % RAYS] + v * 2 + l[(i + 1) % RAYS]) / 4);      // round corners
      for (let i = 0; i < RAYS / 2; i++) { const l = s.hole[i] + s.hole[i + RAYS / 2]; if (l > long) { long = l; } } { let xx = 0, zz = 0, xz = 0; for (let i = 0; i < RAYS; i++) { const p = i / RAYS * 6.28319, x = Math.cos(p) * s.hole[i], z = Math.sin(p) * s.hole[i]; xx += x * x; zz += z * z; xz += x * z; } const t = Math.atan2(2 * xz, xx - zz) / 2; s.ux = Math.cos(t); s.uz = Math.sin(t); }
    } else for (let i = 0; i < RAYS; i++) { const p = i / RAYS * 6.28319, c = Math.cos(p) * s.ux + Math.sin(p) * s.uz, q = Math.cos(p) * s.uz - Math.sin(p) * s.ux, r = 1 / Math.hypot(c / s.a, q / s.b); s.out.push(r); s.hole.push(r / 2); }
    (tileAt(s.x, s.z).columns ||= []).push(s);
  }
  // f and the direction (0 to 80) make a point, and the other way around
  const far_ = (s, f, i) => { const o = s.out[i % RAYS], h = s.hole[i % RAYS]; return f < 0.5 ? h * f * 2 : h + (o - h) * (f - 0.5) * 2; };
  const spotIn = (s, f, y, i) => { const r = far_(s, f, i), p = i / RAYS * 6.28319; return [s.x + Math.cos(p) * r, y, s.z + Math.sin(p) * r]; };
  const howFar = (s, x, z) => { const dx = x - s.x, dz = z - s.z, r = Math.hypot(dx, dz), a = (Math.atan2(dz, dx) / 6.28319 + 1) % 1 * RAYS, i = Math.floor(a), t = a - i, o = s.out[i % RAYS] * (1 - t) + s.out[(i + 1) % RAYS] * t, h = s.hole[i % RAYS] * (1 - t) + s.hole[(i + 1) % RAYS] * t; return r < h ? r / h / 2 : 0.5 + (r - h) / (o - h) / 2; };
  const loop = (s, f) => { const o = []; for (let i = 0; i < RAYS; i += 2) { const p = spotIn(s, f, 0, i); o.push(p[0], p[2]); } return o; }, waveAt = (s, i) => (s.wave || 0) * Math.cos(i / RAYS * 6.28319 * 2 - 2 * Math.atan2(s.uz, s.ux));
  const seatAt = (s) => (x, z) => { const f = howFar(s, x, z); if (f > SEATS[0][0]) return SEATS[0][1] * s.top; for (let i = 1; i < SEATS.length; i++) { const [a, y] = SEATS[i - 1], [b, w] = SEATS[i]; if (a - b > 0.01 && f >= b) return s.top * (w + (y - w) * (f - b) / (a - b)); } return 0; };
  const lidAt = (s) => (x, z) => s.top - clamp01((howFar(s, x, z) - 0.5) * 2) - waveAt(s, (Math.atan2(z - s.z, x - s.x) / 6.28319 + 1) % 1 * RAYS), clamp01 = (v) => Math.max(0, Math.min(1, v));
  function stade(rest, s) {
    const N = RAYS, H = s.top, W = rgb(s.roof), GREY = rgb('#aeb4bb'), P = (f, y, i, w) => spotIn(s, f, w ? y - waveAt(s, i) : y, i);
    const ring = (f0, y0, f1, y1, k, kind, k2, w) => { rest.kind(kind); for (let i = 0; i < N; i++) { const c = k2 && i % 2 ? k2 : k, j = i + 1; rest.tri(P(f0, y0, i, w & 1), P(f1, y1, i, w & 2), P(f0, y0, j, w & 1), c); rest.tri(P(f0, y0, j, w & 1), P(f1, y1, i, w & 2), P(f1, y1, j, w & 2), c); } };
    const LID = [[0.5, H - 4], [0.97, H - 4], [1, H - 2.5], [1, H - 1.2], [0.985, H - 1], [0.5, H], [0.5, H - 4]]; for (let i = 1; i < LID.length; i++) ring(...LID[i - 1], ...LID[i], i === 1 ? GREY : W, 4, null, 3);      // the roof
    const [A, B] = s.wall.map((k) => rgb(k)), E = SEATS[0][1] * H; ring(0.9, 0, 0.9, H * 0.21, rgb('#5d7686'), 3, rgb('#4f6674')); ring(0.9, H * 0.21, 0.9, H * 0.25, W, 4); ring(0.9, H * 0.25, 0.94, E - 1, A, 4, B); ring(0.94, E - 1, 0.94, E + 1, W, 4); ring(0.94, E + 1, 0.9, E + 1, W, 4); ring(0.9, E + 1, 0.9, E, W, 4);      // the outside: glass, and the concrete below the seats
    if (!s.needles) ring(0.95, E - 1, 0.95, H - 3.5, B, 4, A, 2);
    for (let i = 1; i < SEATS.length; i++) { const [a, y] = SEATS[i - 1], [b, w] = SEATS[i], flat = a - b > 0.01, n = flat ? Math.round((y - w) * H * 0.9) : 1, c1 = rgb(flat ? s.seats[(i - 1) / 2] : '#d9dadb'), c2 = flat ? c1.map((v) => v * 0.84) : c1; for (let k = 0; k < n; k++) ring(a + (b - a) * k / n, (y + (w - y) * k / n) * H, a + (b - a) * (k + 1) / n, (y + (w - y) * (k + 1) / n) * H, k % 2 ? c2 : c1, 4); }      // three floors full of seats
    // the grass, a running track, and the football field with its white lines
    rest.kind(4); const G1 = rgb('#4c7f3c'), G2 = rgb('#5a9146'), t = s.track ? rgb('#a9503e') : G1; for (let i = 0; i < N; i++) rest.tri([s.x, 0.12, s.z], P(0.515, 0.12, i + 1), P(0.515, 0.12, i), t);
    let K = 1; for (const [p, q] of [[56, 37], [56, -37], [-56, 37], [-56, -37], [56, 0], [0, 37], [-56, 0], [0, -37]]) { const f = howFar(s, s.x + s.ux * p - s.uz * q, s.z + s.uz * p + s.ux * q); K = Math.min(K, 0.5 / f); }
    const quad = (p0, p1, q0, q1, y, k) => { const at = (p, q) => [s.x + (s.ux * p - s.uz * q) * K, y, s.z + (s.uz * p + s.ux * q) * K]; rest.tri(at(p0, q0), at(p1, q1), at(p1, q0), k); rest.tri(at(p0, q0), at(p0, q1), at(p1, q1), k); };
    if (s.track) quad(-58, 58, -39, 39, 0.16, G1); for (let i = 0; i < 11; i += 2) quad(-52.5 + i * 9.545, -52.5 + (i + 1) * 9.545, -34, 34, 0.2, G2);
    const LINE = rgb('#eceff2'), line = (p0, p1, q0, q1) => quad(p0 - 0.2, p1 + 0.2, q0 - 0.2, q1 + 0.2, 0.24, LINE); for (const e of [-1, 1]) { line(-52.5, 52.5, 34 * e, 34 * e); line(52.5 * e, 52.5 * e, -34, 34); line(36 * e, 36 * e, -20, 20); for (const q of [-20, 20]) line(Math.min(36 * e, 52.5 * e), Math.max(36 * e, 52.5 * e), q, q); } line(0, 0, -34, 34); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, p = Math.cos(a) * 9.15, q = Math.sin(a) * 9.15, u = 0.9 * Math.abs(Math.sin(a)), v = 0.9 * Math.abs(Math.cos(a)); line(p - u, p + u, q - v, q + v); }
    // needles hold the roof of the Stade de France
    for (let i = 0; i < (s.needles || 0); i++) { const c = P(0.965, 0, Math.round(i / s.needles * N)), T = [[1.1, 0], [0.9, H - 1.5], [0.55, H + 0.5], [0.1, H + 23]]; for (let k = 1; k < T.length; k++) for (let j = 0; j < 6; j++) { const V = ([r, y], a) => [c[0] + Math.cos(a) * r, y, c[2] + Math.sin(a) * r], a0 = j * 1.0472, a1 = a0 + 1.0472; rest.tri(V(T[k - 1], a0), V(T[k], a0), V(T[k - 1], a1), W); rest.tri(V(T[k - 1], a1), V(T[k], a0), V(T[k], a1), W); } }
  }
  function column(rest, c) {
    if (c.n === 'stade') return stade(rest, c);
    const lathe = (pts, n, turn, k, kind) => { rest.kind(kind); for (let s = 1; s < pts.length; s++) { const [r0, y0] = pts[s - 1], [r1, y1] = pts[s], P = (r, y, i) => { const a = turn + i / n * Math.PI * 2; return [c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r]; }; for (let i = 0; i < n; i++) { if (r0) rest.tri(P(r0, y0, i), P(r1, y1, i), P(r0, y0, i + 1), k); if (r1) rest.tri(P(r0, y0, i + 1), P(r1, y1, i), P(r1, y1, i + 1), k); } } };
    const STONE = PLAIN[0], PINK = rgb('#d2a98a'), GOLD = ROOF[2], GREEN = rgb('#6f9a86'), BRONZE = rgb('#5f7a6c'), T = 0.43 + Math.PI / 4;
    if (c.n === 'obelisk') { lathe([[7.5, 0], [7.5, 0.6], [5.4, 0.6], [5.4, 1.4], [3.4, 1.4], [3.4, 2.4], [2.9, 2.8], [2.6, 9.6], [3.0, 9.8], [3.0, 10.5], [0, 10.5]], 4, T, STONE, 2); lathe([[1.9, 10.5], [1.2, 35.4]], 4, T, PINK, 2); lathe([[1.2, 35.4], [0, 38]], 4, T, GOLD, 1); }
    else if (c.n === 'vendome') { lathe([[5.6, 0], [5.6, 1], [4.7, 1.2], [4.5, 7.4], [5.0, 7.7], [5.0, 8.4], [0, 8.4]], 4, T, BRONZE, 4); lathe([[2.9, 8.4], [2.3, 9.2], [2.25, 20], [1.95, 42], [2.4, 42.6]], 20, 0, GREEN, 4); lathe([[3.9, 42.6], [3.9, 43.6], [0, 43.6]], 4, T, BRONZE, 4); lathe([[1.5, 43.6], [1.5, 46], [1.1, 47], [0, 47.3]], 14, 0, GREEN, 4); lathe([[0.75, 47], [0.6, 48.4], [0.85, 50], [0.4, 50.7], [0.42, 51.3], [0, 51.7]], 9, 0, BRONZE, 4); }
    else if (c.n === 'republic' || c.n === 'nation') { const q = c.n === 'nation' ? 0.55 : 1, f = (l) => l.map(([r, y]) => [r * (0.6 + q * 0.4), y * q]); lathe(f([[7.5, 0], [7.5, 1.2], [4.6, 1.4], [4.2, 8], [3.0, 9], [2.7, 17], [3.2, 17.4], [3.2, 18], [0, 18]]), 16, 0, STONE, 2); lathe(f([[1.5, 18], [1.6, 19.5], [0.85, 22.4], [1.15, 24.2], [0.5, 25], [0.62, 25.9], [0, 26.8]]), 10, 0, BRONZE, 4); lathe(f([[0.25, 24], [0.2, 27.8], [0.5, 28.3], [0, 29]]).map(([r, y]) => [r, y]), 6, 0, BRONZE, 4); }
    else { lathe([[9, 0], [9, 2.8], [0, 2.8]], 28, 0, STONE, 2); lathe([[6.2, 2.8], [6.2, 5.8], [4.6, 5.8], [4.4, 13], [4.9, 13.4], [4.9, 14.2], [0, 14.2]], 4, T, STONE, 2); lathe([[2.9, 14.2], [2.1, 15], [2.05, 40], [1.9, 40.5], [2.9, 42.6]], 20, 0, GREEN, 4); lathe([[3.0, 42.6], [3.0, 43.7], [0, 43.7]], 4, T, BRONZE, 4); lathe([[1.4, 43.7], [1.4, 46.6], [0, 47.6]], 12, 0, GREEN, 4); lathe([[0.3, 47.3], [0.5, 49.2], [0.7, 50.8], [0.3, 51.6], [0.4, 52.2], [0, 52.7]], 9, 0, GOLD, 1); rest.kind(1); for (const s of [1, -1]) for (const f of [1, -1]) { const p = [[c.x, 51.2, c.z], [c.x + s * 2.4, 53.4, c.z + 0.5], [c.x + s * 0.8, 50.2, c.z]]; rest.tri(...(f > 0 ? p : [p[0], p[2], p[1]]), GOLD); } }
  }
  const makeSolid = (t) => {
    if (t.solid) return; t.solid = true; for (const c of t.columns || []) { if (c.n === 'stade') { const low = poly(loop(c, 0.94), -1, c.top * SEATS[0][1]), lid = poly(loop(c, 1), c.top - 4 - (c.wave || 0), c.top + (c.wave || 0), [loop(c, 0.5)]); low.top = seatAt(c); lid.top = lidAt(c); addSolid(map, low); addSolid(map, lid); continue; } const q = (r, y0, y1) => addSolid(map, poly([c.x - r, c.z - r, c.x + r, c.z - r, c.x + r, c.z + r, c.x - r, c.z + r], y0, y1)); if (c.n === 'bastille') { q(7.6, -1, 2.8); q(4.2, 2.7, 14.2); q(2, 14, 47); } else if (c.n === 'republic') { q(4, -1, 9); q(2.5, 8, 18); q(1, 17, 27); } else if (c.n === 'nation') { q(3, -1, 5); q(2, 4, 10); q(0.8, 9, 15); } else if (c.n === 'vendome') { q(4, -1, 8.4); q(2, 8, 47); } else { q(2.6, -1, 10.5); q(1.2, 10, 37); } } if (t.pompidou) addSolid(map, poly(pomBox(-POM.l, POM.l, -POM.w, POM.w), -1, tallOf(42)));
    for (const at of t.list) {
      const h = piece(at), r = h.rings[0]; if (keepFree(r)) continue; const m = middle(r), give = (k, y0, y1) => addSolid(map, poly(k === 1 ? r : shrink(r, m, k), y0, y1, k === 1 ? h.rings.slice(1) : [])), y0 = h.y0 > 2 ? h.y0 : -1;
      if (h.kind > 1 && h.tip > 3) { if (h.y1 - h.tip > y0 + 0.5) give(1, y0, h.y1 - h.tip + 0.5); for (const f of [0.25, 0.5, 0.75, 0.95]) give(h.kind === 2 ? Math.max(0.05, 1 - f + 0.1) : Math.sqrt(1 - f * f), h.y1 - h.tip - 0.5, h.y1 - h.tip * (1 - f)); }
      else if (h.kind === 1) {      // slanted: the floor is as slanted as the roof
        const p = h.rings.flat(), y = h.ys; let best = 0, B = 0, C = 0; for (let i = 1; i < y.length; i++) for (let j = i + 1; j < y.length; j++) { const d = Math.abs((p[i * 2] - p[0]) * (p[j * 2 + 1] - p[1]) - (p[i * 2 + 1] - p[1]) * (p[j * 2] - p[0])); if (d > best) { best = d; B = i; C = j; } }
        const c = poly(r, y0, Math.max(...y), h.rings.slice(1)), ux = p[B * 2] - p[0], uz = p[B * 2 + 1] - p[1], vx = p[C * 2] - p[0], vz = p[C * 2 + 1] - p[1], D = ux * vz - uz * vx, low = Math.min(...y), top = c.y1;
        if (best > 0.5) c.top = (x, z) => { const a = ((x - p[0]) * vz - (z - p[1]) * vx) / D, b = (ux * (z - p[1]) - uz * (x - p[0])) / D; return Math.max(low, Math.min(top, y[0] + (y[B] - y[0]) * a + (y[C] - y[0]) * b)); }; addSolid(map, c);
      } else give(1, y0, h.y1 - h.tip / 2);
    }
    for (const r of t.roofs) { const f = field(r); for (const s of r.shapes) { const c = poly(s[0], -1, 0, s.slice(1)); let top = 0; for (let i = 1; i < r.P.length; i += 3) top = Math.max(top, r.P[i]); c.y1 = top; c.top = f; addSolid(map, c); } }
  };
  function makeMesh(t, uni) {
    const walls = pile(), rest = pile(), side = (h, r, y0, ys) => {
      const windows = h.wall !== 3, white = h.roof === 4, k = white ? WHITE : h.wall === 2 ? STEEL : PLAIN;
      for (let q = 0, n = r.length; q < n; q += 2) {
        const o = (q + 2) % n, a = typeof ys === 'number' ? ys : ys[q / 2], b = typeof ys === 'number' ? ys : ys[o / 2], l = Math.hypot(r[o] - r[q], r[o + 1] - r[q + 1]), high = Math.min(a, b) - y0;
        if (windows && h.wall !== 3 && high > 5 && l > 2.8 && y0 < 40) { walls.house(Math.max(1, realOf(Math.min(a, b))), h.wall === 1 ? (white ? -2 : -1) : h.wall === 2 ? 500 + h.n : h.n); walls.wall2(r[q], r[q + 1], r[o], r[o + 1], y0, a, b); } else { rest.kind(2); rest.wall2(r[q], r[q + 1], r[o], r[o + 1], y0, a, b, k[1], k[0]); }
      }
    };
    for (const at of t.list) {
      const h = piece(at), r = h.rings[0]; if (keepFree(r)) continue; const top = ROOF[h.roof], kind = KIND[h.roof];
      if (h.kind === 1) { let i = 0; for (const g of h.rings) { side(h, g, h.y0, h.ys.slice(i, i + g.length / 2)); i += g.length / 2; } rest.kind(kind); rest.roof(h.rings, h.ys, top); }
      else if (h.kind) {
        const m = middle(r), e = h.y1 - h.tip, steps = h.kind === 2 ? POINT : DOME; if (e > h.y0 + 0.1) side(h, r, h.y0, e); rest.kind(kind);
        for (let s = 1; s < steps.length; s++) { const A = shrink(r, m, steps[s - 1][0]), B = shrink(r, m, steps[s][0]), ya = e + h.tip * steps[s - 1][1], yb = e + h.tip * steps[s][1]; for (let q = 0; q < r.length; q += 2) { const o = (q + 2) % r.length; rest.tri([A[q], ya, A[q + 1]], [B[q], yb, B[q + 1]], [A[o], ya, A[o + 1]], top); if (steps[s][0]) rest.tri([A[o], ya, A[o + 1]], [B[q], yb, B[q + 1]], [B[o], yb, B[o + 1]], top); } }
      } else { for (const g of h.rings) side(h, g, h.y0, h.y1); rest.kind(kind); rest.roof(h.rings, h.y1, h.wall === 3 && h.roof !== 3 ? PLAIN[0] : top); }
      if (h.y0 > 2) { rest.kind(2); rest.roof(h.rings, h.y0, PLAIN[1], true); }
    }
    for (const r of t.roofs) {
      open(r); const h = look(r.look), W = h.wall === 2 ? STEEL : PLAIN, P = r.P, top = ROOF[h.roof], kind = KIND[h.roof], p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      for (let i = 0; i < r.T.length; i += 3) { const a = p(r.T[i]), b = p(r.T[i + 1]), c = p(r.T[i + 2]), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, steep = ny / (Math.hypot(nx, ny, nz) || 1) < (h.roof === 3 ? 0.5 : h.roof === 1 && Math.hypot(r.x - 2250, r.z - 1850) > 450 ? 0.27 : 0.07); rest.kind(steep ? 2 : kind); rest.tri(a, b, c, steep ? W[0] : top); }
      // the walls: the points on one straight wall belong together, so the windows fit
      const next = new Map(); for (let i = 0; i < r.W.length; i += 2) { const l = next.get(r.W[i]); if (l) l.push(r.W[i + 1]); else next.set(r.W[i], [r.W[i + 1]]); }      // (at some corners two walls meet)
      const turn = (a, b, c) => { const ux = P[b * 3] - P[a * 3], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[b * 3], vz = P[c * 3 + 2] - P[b * 3 + 2]; return Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); };
      const jump = (a, b, run) => { const d = Math.abs(P[a * 3 + 1] - P[b * 3 + 1]) > 0.7; if (run.length === 2 && Math.abs(P[run[0] * 3 + 1] - P[run[1] * 3 + 1]) > 0.7) return true; return d; };      // the wall gets higher or lower here
      for (const s of next.keys()) {
        while (next.get(s).length) { const loop = [s]; let q = next.get(s).pop(); while (q !== s) { loop.push(q); const l = next.get(q); if (!l || !l.length) break; q = l.pop(); }
        const m = loop.length; if (m < 3) continue; let first = loop.findIndex((v, i) => turn(loop[(i + m - 1) % m], v, loop[(i + 1) % m]) > 0.12); if (first < 0) first = 0;
        for (let i = 0; i < m;) { const run = [loop[(first + i) % m]]; do { i++; run.push(loop[(first + i) % m]); } while (i < m && turn(run[run.length - 2], run[run.length - 1], loop[(first + i + 1) % m]) < 0.12 && !jump(run[run.length - 1], loop[(first + i + 1) % m], run));
          let low = 1e9, l = 0; for (let k = 0; k < run.length; k++) { low = Math.min(low, P[run[k] * 3 + 1]); if (k) l += Math.hypot(P[run[k] * 3] - P[run[k - 1] * 3], P[run[k] * 3 + 2] - P[run[k - 1] * 3 + 2]); }
          const A = run[0] * 3, E = run[run.length - 1] * 3; if (low > 5 && l > 2.8) { walls.house(realOf(low), h.wall === 1 ? -1 : h.wall === 2 ? 500 + h.n : h.n); walls.wall2(P[E], P[E + 2], P[A], P[A + 2], 0, low, low); rest.kind(2); for (let k = 1; k < run.length; k++) { const a = run[k - 1] * 3, b = run[k] * 3; if (P[a + 1] - low > 0.1 || P[b + 1] - low > 0.1) rest.wall2(P[b], P[b + 2], P[a], P[a + 2], low, P[b + 1], P[a + 1], W[1], W[0]); } }
          else { rest.kind(2); for (let k = 1; k < run.length; k++) { const a = run[k - 1] * 3, b = run[k] * 3; rest.wall2(P[b], P[b + 2], P[a], P[a + 2], 0, P[b + 1], P[a + 1], W[1], W[0]); } } } }
      }
    }
    if (t.pompidou) pompidou(rest); for (const c of t.columns || []) column(rest, c);
    t.meshes = []; if (walls.size) t.meshes.push(walls.mesh(wallMat(uni))); if (rest.size) t.meshes.push(rest.mesh(mat)); for (const m of t.meshes) m.castShadow = true;
  }

  // ---------- what the roofs are made of: metal plates, gold, stone or glass ----------
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSun: HD.uSun, uHaze: HD.uHaze, uSky: HD.uSky });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float stuff; varying float vStuff; varying vec3 vO, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal; vStuff = stuff;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vStuff; varying vec3 vO, vON; ${HD.NOISE} ${HD.SKYFN} float shiny = 0.0;`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 n = normalize(vON); float kind = floor(vStuff + 0.5), up = vO.y / max(0.25, length(n.xz)); vec2 d_ = length(n.xz) > 0.02 ? normalize(n.xz) : vec2(1.0, 0.0); float along = dot(vO.xz, vec2(-d_.y, d_.x)), down = length(n.xz) > 0.1 ? up : dot(vO.xz, d_);
      float fine = clamp(1.0 - fwidth(along) * 1.6, 0.0, 1.0), cloud = vnoise(vO.xz * 0.16) * 0.5 + vnoise(vec2(along * 1.9, down * 0.35)) * 0.5;
      if (kind < 0.5) { float seam = smoothstep(0.43, 0.5, abs(fract(along / 0.65) - 0.5)) * fine, row = smoothstep(0.47, 0.5, abs(fract(down / 2.1 + 0.37 * floor(along / 0.65)) - 0.5)) * fine; diffuseColor.rgb *= (0.72 + 0.5 * cloud) * (1.0 - 0.30 * seam - 0.16 * row) * mix(1.0, 0.9 + 0.2 * h21(floor(vec2(along / 0.65, down / 2.1))), fine); shiny = 0.16; }
      else if (kind < 1.5) { float rib = smoothstep(0.40, 0.5, abs(fract(along / 3.4) - 0.5)); diffuseColor.rgb *= (0.84 + 0.3 * cloud) * (1.0 - 0.15 * rib); shiny = 0.5; }
      else if (kind < 2.5) { vec2 q = abs(n.y) > 0.7 ? vO.xz : vec2(along, vO.y), g = vec2(q.x / 1.25 + 0.5 * floor(q.y / 0.55), q.y / 0.55), w = fwidth(g) + 0.01, f = abs(fract(g) - 0.5); float seen = clamp(1.0 - max(w.x, w.y) * 1.4, 0.0, 1.0), joint = max(smoothstep(0.485 - w.x, 0.5, f.x), smoothstep(0.47 - w.y, 0.5, f.y)) * seen, rain = vnoise(vec2(q.x * 0.9, vO.y * 0.055)); diffuseColor.rgb *= (0.76 + 0.34 * (vnoise(q * 0.45) * 0.6 + vnoise(q * 2.7) * 0.4)) * mix(1.0, 0.9 + 0.2 * h21(floor(g)), seen) * (1.0 - 0.3 * joint) * (1.0 - 0.28 * smoothstep(0.5, 0.85, rain) * step(abs(n.y), 0.7)); }
      else if (kind > 3.5) { diffuseColor.rgb *= 0.9 + 0.2 * cloud; shiny = 0.12; }      // paint
      else { vec2 r_ = vec2(dot(vO.xz, vec2(0.663, 0.748)), dot(vO.xz, vec2(-0.748, 0.663))); if (n.y < 0.45) r_ = vec2(along, vO.y); vec2 g = vec2(r_.x / 1.5, r_.y / 2.2), w = fwidth(g) + 0.001, f = abs(fract(g) - 0.5); float fade = clamp(1.0 - max(w.x, w.y) * 1.3, 0.0, 1.0), bar = mix(0.22, max(smoothstep(0.43 - w.x, 0.43 + w.x, f.x), smoothstep(0.45 - w.y, 0.45 + w.y, f.y)), fade); diffuseColor.rgb = mix(diffuseColor.rgb * (0.42 + 0.3 * h21(floor(g)) * fade + 0.1 * cloud), vec3(0.50, 0.55, 0.52), bar); shiny = (1.0 - bar) * 0.8; }`).replace('#include <opaque_fragment>', `
      if (shiny > 0.01) { vec3 v = normalize(vO - cameraPosition), N = normalize(vON), r = reflect(v, N); float f = (kind > 0.5 && kind < 1.5 ? 0.35 : 0.08) + 0.7 * pow(1.0 - max(dot(-v, N), 0.0), 4.0); vec3 sky = r.y > 0.0 ? skyColor(r) : uHaze * 0.45, tint = kind > 0.5 && kind < 1.5 ? vec3(1.25, 0.85, 0.32) : vec3(1.0); outgoingLight = mix(outgoingLight, sky * tint, shiny * f) + tint * vec3(1.0, 0.88, 0.66) * pow(max(dot(r, uSun), 0.0), 90.0) * shiny * 1.2; }
      #include <opaque_fragment>`);
  };
  const drop = (t) => { for (const m of t.meshes) { map.group.remove(m); m.geometry.dispose(); if (m.material !== mat) m.material.dispose(); } t.meshes = null; };
  // for the little map: the shape of every famous building
  const shapes = (f) => { for (const s of ARENAS) if (!s.gone) f([loop(s, 1), loop(s, 0.5)]); f([pomBox(-POM.l, POM.l, -POM.w, POM.w)]); for (const t of tiles.values()) { for (const at of t.list) { const h = piece(at); if (h.y0 < 3) f(h.rings); } for (const r of t.roofs) for (const s of open(r).shapes) f(s); } };
  const spots = [...ARENAS.map((s) => [s.x, s.z, (s.a || 125) + 8, 'stadium']), ...COLUMNS.map((c) => [c.x, c.z, 14, 'column'])];      // (for the warning after a crash)
  return { tiles, makeMesh, makeSolid, drop, shapes, spots };
};
