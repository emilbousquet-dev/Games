// ============================================================
//  SKY DROP: LIFE IN THE STREETS
//  Sharp roads, driving cars, parked cars, people, lamps, benches, zebra crossings and chimneys.
//  The streets are the real ones (js/street-map.js), so the cars even follow the real one-way streets.
//  Only the streets close to you exist: everything is built and thrown away while you fly.
// ============================================================
SD.buildStreets = function ({ map, detail, bytes, wallsOf, treesOf, touching, ready }) {
  const DATA = SD.STREET_MAP, HD = SD.HD, SHAPES = SD.StreetModels(), UNIT = DATA.unit, TILE = DATA.tile, PADS = [[0, 330, 37], [0, 12, 27]];
  let near_ = 1, seed = 11; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

  // ---------- the street map ----------
  // kind: 0 = ring road, 1, 2, 3 = big streets, 4 = normal street, 5 = tiny street, 6 = only for people, 7 = path in a park
  const d = new Int16Array(bytes(DATA.roads).buffer), roads = [], tiles = new Map(), corners = new Map(), key = (x, z) => (x + 32768) * 65536 + z + 32768;
  const tileAt = (x, z) => { const i = Math.floor(x / TILE), j = Math.floor(z / TILE), id = i * 1000 + j; if (!tiles.has(id)) tiles.set(id, { i, j, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, roads: [], at: 0, n: 0, built: null }); return tiles.get(id); };
  const corner = (k) => { if (!corners.has(k)) corners.set(k, []); return corners.get(k); };
  for (let i = 0; i < d.length;) {
    const f = d[i] & 255, W = d[i + 1] / 10, n = d[i + 2], p = new Float32Array(n * 3); i += 3; let l = 0;       // points: x, z, how far from the start
    const a = key(d[i], d[i + 1]), b = key(d[i + n * 2 - 2], d[i + n * 2 - 1]); for (let q = 0; q < n; q++, i += 2) { p[q * 3] = d[i] * UNIT; p[q * 3 + 1] = d[i + 1] * UNIT; if (q) l += Math.hypot(p[q * 3] - p[q * 3 - 3], p[q * 3 + 1] - p[q * 3 - 2]); p[q * 3 + 2] = l; }
    const m = (n >> 1) * 3, r = { id: roads.length, kind: f & 7, go: !!(f & 8), back: !!(f & 16), deck: !!(f & 32), park: f & 128 ? 2 : f & 64 ? 1 : 0, W, p, n, L: l, a, b, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (let q = 0; q < n; q++) { r.x0 = Math.min(r.x0, p[q * 3]); r.x1 = Math.max(r.x1, p[q * 3]); r.z0 = Math.min(r.z0, p[q * 3 + 1]); r.z1 = Math.max(r.z1, p[q * 3 + 1]); } r.two = r.go && r.back; roads.push(r);
    tileAt((p[m - 3] + p[m]) / 2, (p[m - 2] + p[m + 1]) / 2).roads.push(r); corner(a).push(r); if (b !== a) corner(b).push(r);
  }
  { let at = 0; const h = DATA.heads; for (let i = 0; i < h.length; i += 3) { const t = tileAt((h[i] + 0.5) * TILE, (h[i + 1] + 0.5) * TILE); t.at = at; t.n = h[i + 2]; at += h[i + 2]; } }
  const things = new Uint16Array(bytes(DATA.things).buffer), spot = { x: 0, z: 0, dx: 0, dz: 1 };
  // the place on a road, s meters from its start (and which way the road goes there)
  function along(r, s) { const p = r.p; let i = 1; while (i < r.n - 1 && p[i * 3 + 2] < s) i++; const q = i * 3, l = p[q + 2] - p[q - 1] || 1, t = Math.min(1, Math.max(0, (s - p[q - 1]) / l)); spot.dx = (p[q] - p[q - 3]) / l; spot.dz = (p[q + 1] - p[q - 2]) / l; spot.x = p[q - 3] + (p[q] - p[q - 3]) * t; spot.z = p[q - 2] + (p[q + 1] - p[q - 2]) * t; return spot; }

  // ---------- the road itself: asphalt, stripes, stone edges and zebra crossings, painted over the photo ----------
  const roadMat = (over) => {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: over ? -2 : 0.5, polygonOffsetUnits: over ? -4 : 2 });
    m.onBeforeCompile = (s) => {
      s.uniforms.detail = detail; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 way; attribute vec2 what; varying vec4 vWay; varying vec2 vWhat; varying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = way; vWhat = what; vSpot = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vWay; varying vec2 vWhat; varying vec3 vSpot; uniform sampler2D detail; ${HD.NOISE}
        float on(float d) { return clamp(0.5 + d / max(fwidth(d), 1e-4), 0.0, 1.0); }
        float dash(float v, float every, float len) { float f = abs(mod(v, every) - every * 0.5); return on(len * 0.5 - f); }`).replace('#include <color_fragment>', `
        float away = length(cameraPosition - vSpot), fade = 1.0 - smoothstep(190.0, 470.0, away); if (fade < 0.01) discard;
        float u = vWay.x, v = vWay.y, hw = vWay.z, L = vWay.w, a = abs(u), kind = floor(vWhat.x + 0.5), marks = floor(vWhat.y + 0.5); vec2 P = vSpot.xz; vec3 k; float alpha = fade;
        float fine = texture2D(detail, P / 1.9).b * 2.0, fine2 = texture2D(detail, P.yx / 4.7 + 0.3).g * 2.0, spots = vnoise(P * 0.33) * 0.6 + vnoise(P * 0.071 + 4.0) * 0.4, grain = mix(1.0, fine * mix(1.0, fine2, 0.35), 0.75 * (1.0 - smoothstep(30.0, 140.0, away)));
        if (kind > 21.5) { vec2 g = vec2(P.x / 0.9 + 0.5 * floor(P.y / 0.6), P.y / 0.6), w = fwidth(g) + 0.01, f = abs(fract(g) - 0.5); k = vec3(0.33, 0.315, 0.285) * (0.78 + 0.2 * spots + 0.2 * h21(floor(g))) * grain * (1.0 - 0.45 * max(smoothstep(0.48 - w.x, 0.5, f.x), smoothstep(0.48 - w.y, 0.5, f.y)) * clamp(1.0 - w.x * 1.5, 0.0, 1.0)); }     // the stones of a bridge
        else if (kind > 19.5) {                                                         // the sidewalk
          float o = a - hw, stone = on(o) * on(0.3 - o); vec2 q = vec2(v, a) / 0.9; vec3 pave = vec3(0.285, 0.275, 0.255) * (0.86 + 0.28 * spots) * grain;
          if (kind > 20.5) { vec2 g = vec2(v / 0.6 + 0.5 * floor(o / 0.4), o / 0.4), w = fwidth(g) + 0.02, f = abs(fract(g) - 0.5); pave = vec3(0.36, 0.33, 0.28) * (0.8 + 0.35 * h21(floor(g))) * grain * (1.0 - 0.45 * max(smoothstep(0.47 - w.x, 0.5, f.x), smoothstep(0.47 - w.y, 0.5, f.y)) * clamp(1.0 - w.x * 1.5, 0.0, 1.0)); }
          vec3 granite = vec3(0.43, 0.42, 0.40) * (0.85 + 0.3 * h21(vec2(floor(v), 3.0))) * grain * (1.0 - 0.5 * on(0.012 - abs(fract(v) - 0.5)) * step(1.0, L)); k = mix(pave, granite, stone); k = mix(vec3(0.10, 0.10, 0.10) * grain, k, on(o)); alpha *= 1.0 - smoothstep(1.7, 2.8, o);
        } else {
          k = vec3(0.150, 0.150, 0.154) * (0.80 + 0.42 * spots) * grain; float patch_ = step(0.86, h21(floor(vec2(u / 2.3, v / 6.0) + hw))) * step(2.0, L); k *= 1.0 - patch_ * 0.16;
          if (kind > 4.5 && kind < 6.5) {                                          // little streets have old square stones
            vec2 st = L < 1.0 ? P : vec2(u, v), g = vec2(st.x / 0.16 + 0.5 * floor(st.y / 0.16), st.y / 0.16), f = abs(fract(g) - 0.5); float far_ = clamp(1.0 - fwidth(st.y) * 5.0, 0.0, 1.0); k = vec3(0.19, 0.182, 0.17) * (0.82 + 0.36 * spots) * mix(1.0, (0.72 + 0.5 * h21(floor(g))) * (1.0 - 0.5 * smoothstep(0.36, 0.5, max(f.x, f.y))), far_) * mix(1.0, grain, 0.5);
          }
          k *= 1.0 - 0.22 * smoothstep(0.7, 0.0, hw - a) * step(1.0, L);
          float wear = 0.55 + 0.45 * smoothstep(0.25, 0.6, vnoise(P * 2.1) * 0.6 + vnoise(P * 9.0) * 0.4), w = 0.0, ok = on(min(v, L - v) - 9.0) * step(26.0, L);
          if (kind > 8.5) { float s = mod(u + hw, 1.0); w = on(abs(s - 0.5) - 0.25) * on(hw - 0.3 - a); }                    // zebra!
          else {
            float lo = -hw + (mod(floor(marks / 2.0), 2.0) > 0.5 ? 2.1 : 0.0), hi = hw - (mod(marks, 2.0) > 0.5 ? 2.1 : 0.0), c_ = (lo + hi) * 0.5, n_ = floor(marks / 16.0 + 0.01) + 1.0; marks = mod(marks, 16.0);      // where the lanes are (next to the parked cars)
            if (n_ > 1.5) { float q = (u - lo) / (hi - lo) * n_, k_ = floor(q + 0.5); if (k_ > 0.5 && k_ < n_ - 0.5) w = ok * on(0.07 - abs(q - k_) * (hi - lo) / n_) * dash(v, 13.0, 3.0); }      // one way, more lanes
            if (marks > 7.5) { w = ok * on(0.07 - abs(u - c_)) * dash(v, 6.5, 3.0); marks -= 8.0; }                          // the line in the middle
            if (marks > 3.5) { w = max(w, ok * on(0.07 - abs(abs(u - c_) - (hi - lo) * 0.25)) * dash(v, 13.0, 3.0)); marks -= 4.0; }           // more lanes
            if (marks > 1.5) { w = max(w, ok * on(0.05 - abs(u + hw - 2.1)) * dash(v, 1.0, 0.5)); marks -= 2.0; }            // parking places
            if (marks > 0.5) w = max(w, ok * on(0.05 - abs(u - hw + 2.1)) * dash(v, 1.0, 0.5));
          }
          k = mix(k, vec3(0.62, 0.62, 0.60) * (0.9 + 0.1 * grain), w * wear * 0.92);
        }
        diffuseColor = vec4(k, alpha);`);
    };
    return m;
  };
  const flatRoad = roadMat(false), deckRoad = roadMat(true);
  function strips() {
    const pos = [], way = [], what = [], idx = []; const put = (x, y, z, u, v, hw, L, k, m) => { pos.push(x, y, z); way.push(u, v, hw, L); what.push(k, m); return pos.length / 3 - 1; };
    return {
      strip(r, half, y, kind, marks) {
        const p = r.p; let a0 = -1, b0 = -1;
        for (let q = 0; q < r.n; q++) {
          const i = q * 3, A = Math.max(0, i - 3), B = Math.min((r.n - 1) * 3, i + 3); let ux = 0, uz = 0;
          if (q) { const l = Math.hypot(p[i] - p[A], p[i + 1] - p[A + 1]) || 1; ux += (p[i] - p[A]) / l; uz += (p[i + 1] - p[A + 1]) / l; } if (q < r.n - 1) { const l = Math.hypot(p[B] - p[i], p[B + 1] - p[i + 1]) || 1; ux += (p[B] - p[i]) / l; uz += (p[B + 1] - p[i + 1]) / l; }
          const l = Math.hypot(ux, uz) || 1, k = half * Math.min(1.6, (q && q < r.n - 1 ? 2 : 1) / l), nx = -uz / l * k, nz = ux / l * k, Y = (x, z) => (typeof y === 'number' ? y : y(x, z, p[i], p[i + 1])), a = put(p[i] + nx, Y(p[i] + nx, p[i + 1] + nz), p[i + 1] + nz, half, p[i + 2], r.W / 2, r.L, kind, marks), b = put(p[i] - nx, Y(p[i] - nx, p[i + 1] - nz), p[i + 1] - nz, -half, p[i + 2], r.W / 2, r.L, kind, marks);
          if (q) idx.push(a0, a, b0, b0, a, b); a0 = a; b0 = b;
        }
      },
      disc(x, z, half, y, hw, kind, N = 10) { const m = put(x, y, z, 0, 0, hw, 0, kind, 0); let o = -1; for (let i = 0; i <= N; i++) { const t = i / N * 6.2832, e = put(x + Math.sin(t) * half, y, z + Math.cos(t) * half, half, 0, hw, 0, kind, 0); if (i) idx.push(m, o, e); o = e; } },
      zebra(x, z, a, W) { const s = Math.sin(a), c = Math.cos(a), h = W / 2, at = (u, v) => put(x - c * u + s * v, 0, z + s * u + c * v, u, v, h, 0, 9, 0), p = [at(h, -1.9), at(-h, -1.9), at(h, 1.9), at(-h, 1.9)]; idx.push(p[0], p[2], p[1], p[1], p[2], p[3]); },
      mesh(m, order) { if (!idx.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const n = new Int8Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 127; g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('way', new THREE.Float32BufferAttribute(way, 4)); g.setAttribute('what', new THREE.Float32BufferAttribute(what, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, m); o.renderOrder = order; o.receiveShadow = true; map.group.add(o); return o; },
    };
  }

  // ---------- build one square of 500 m ----------
  const PARKED = ['hatch', 'suv', 'sedan', 'van'];
  const list = () => ({ m: [], c: [], n: 0 }), push = (l, x, y, z, turn, s = 1, col) => { const a = Math.sin(turn) * s, b = Math.cos(turn) * s; l.m.push(b, 0, -a, 0, 0, s, 0, 0, a, 0, b, 0, x, y, z, 1); if (col) l.c.push(col.r, col.g, col.b); l.n++; };
  // every zebra crossing belongs to a street: the people and the cars need to know that
  function zebrasOf(t) {
    if (t.zebras) return t.zebras; t.zebras = []; const list_ = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = tiles.get((t.i + i) * 1000 + t.j + j); if (q) for (const r of q.roads) if (r.kind > 0 && r.kind < 6) list_.push(r); }
    for (let q = t.at; q < t.at + t.n; q++) {
      const e = things[q * 3 + 2]; if (((e >> 5) & 7) !== 4) continue; const x = t.i * TILE + things[q * 3] / 65535 * TILE, z = t.j * TILE + things[q * 3 + 1] / 65535 * TILE; let best = null, bd = 3, bs = 0;
      for (const r of list_) { if (x < r.x0 - 3 || x > r.x1 + 3 || z < r.z0 - 3 || z > r.z1 + 3) continue; const p = r.p; for (let i = 3; i < r.n * 3; i += 3) { const ux = p[i] - p[i - 3], uz = p[i + 1] - p[i - 2], l2 = ux * ux + uz * uz || 1, k = Math.min(1, Math.max(0, ((x - p[i - 3]) * ux + (z - p[i - 2]) * uz) / l2)), d = Math.hypot(x - p[i - 3] - ux * k, z - p[i - 2] - uz * k); if (d < bd) { bd = d; best = r; bs = p[i - 1] + Math.sqrt(l2) * k; } } }
      if (!best || best.L < 5) continue; const o = along(best, bs), E = { x: o.x, z: o.z, a: Math.atan2(o.dx, o.dz), W: best.W, road: best, s: bs, busy: 0 }; if ((best.zebras || []).some((w) => Math.abs(w.s - bs) < 6)) continue; (best.zebras = best.zebras || []).push(E); t.zebras.push(E);
    }
    return t.zebras;
  }
  const LAND = SD.PLACES.filter((p) => p.map === 'paris' && p.r && !p.y), onPad = (x, z) => LAND.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 2.5);      // nothing stands on the big red targets
  // big stone floors, where the photo from the sky is not sharp enough: around the Arc de Triomphe, and the Trocadéro. [x, z, how big] or [x, z, x, z, how wide]
  const FLOORS = [[1230, -1174.6, 44], [-21, -674, -21, -543, 24], [-63, -545, -61, -372, 12.5], [25.5, -545, 27, -372, 12], [-76, -532, 38, -532, 13.5]];
  // Streets that cross this street or run next to it. A parked car may not stand on those!
  function others(r) { const o = [], I = Math.floor(r.x0 / TILE), J = Math.floor(r.z0 / TILE); for (let i = I - 1; i <= Math.floor(r.x1 / TILE) + 1; i++) for (let j = J - 1; j <= Math.floor(r.z1 / TILE) + 1; j++) { const t = tiles.get(i * 1000 + j); if (t) for (const q of t.roads) { const m = q.W / 2 + 4; if (q !== r && q.kind < 6 && q.x0 - m < r.x1 && q.x1 + m > r.x0 && q.z0 - m < r.z1 && q.z1 + m > r.z0) o.push(q); } } return o; }
  const onStreet = (l, x, z, m) => l.some((q) => { const w = q.W / 2 + m, p = q.p; if (x < q.x0 - w || x > q.x1 + w || z < q.z0 - w || z > q.z1 + w) return false; for (let n = 3; n < q.n * 3; n += 3) { const ux = p[n] - p[n - 3], uz = p[n + 1] - p[n - 2], l2 = ux * ux + uz * uz || 1, k = Math.max(0, Math.min(1, ((x - p[n - 3]) * ux + (z - p[n - 2]) * uz) / l2)), dx = x - p[n - 3] - ux * k, dz = z - p[n - 2] - uz * k; if (dx * dx + dz * dz < w * w) return true; } return false; });
  // the street on a bridge: it follows the slope, so it is made of short pieces
  const onDeck = (x, z, cx, cz) => map.rise(x, z, cx, cz) + 0.025;
  function bridge(over, r, h, paint, marks) {
    const p = [], q = r.p, end = (r.n - 1) * 3, flush = () => { if (p.length > 3) over.strip({ n: p.length / 3, p: p.slice(), W: r.W, L: r.L }, h, onDeck, paint, marks); p.length = 0; };
    for (let i = 0; i < end; i += 3) { const l = Math.hypot(q[i + 3] - q[i], q[i + 4] - q[i + 1]), n = Math.max(1, Math.ceil(l / 3)); for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, x = q[i] + (q[i + 3] - q[i]) * t, z = q[i + 1] + (q[i + 4] - q[i + 1]) * t; if (r.deck || map.rise(x, z) > 0) p.push(x, z, q[i + 2] + (q[i + 5] - q[i + 2]) * t); else flush(); } } flush();
  }
  function build(t) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = tiles.get((t.i + i) * 1000 + t.j + j); if (q) zebrasOf(q); }
    const walk = strips(), road = strips(), over = strips(), L = t.lists = { lamp: list(), bench: list(), signal: list(), metro: list(), pole: list(), man: list() }; for (const id of PARKED) L[id] = list();
    for (const f of FLOORS) { if (Math.floor(f[0] / TILE) !== t.i || Math.floor(f[1] / TILE) !== t.j) continue; if (f.length < 4) walk.disc(f[0], f[1], f[2], 0, f[2], 22, 60); else walk.strip({ n: 2, p: [f[0], f[1], 0, f[2], f[3], 100], W: f[4] * 2, L: 100 }, f[4], 0, 22, 0); }
    t.roads.sort((a, b) => b.kind - a.kind);          // big streets are painted last, on top of the small ones
    for (const r of t.roads) {
      if (r.kind > 6) continue; const h = r.W / 2, one = r.go !== r.back, paint = r.W > 20 ? 5 : r.kind, ln = lanes(r), many = ln.go.length, marks = paint > 4 ? 0 : (r.two && r.W > 6.8 ? 8 : 0) + (r.two && many > 1 ? 4 : 0) + (r.park ? 1 : 0) + (r.park > 1 ? 2 : 0) + (r.two || many < 2 ? 0 : 16 * (many - 1)), layer = r.deck ? over : road; if (r.up) bridge(over, r, h, paint, marks); if (r.deck) continue;
      if (!r.deck && r.kind > 0) { walk.strip(r, h + 2.8, 0, r.kind === 6 ? 21 : 20, 0); const p = r.p, e = (r.n - 1) * 3; if (h < 9) { walk.disc(p[0], p[1], h + 2.8, 0, h, 20); walk.disc(p[e], p[e + 1], h + 2.8, 0, h, 20); } }
      layer.strip(r, h, 0, paint, marks); { const p = r.p, e = (r.n - 1) * 3; if (h < 9) { road.disc(p[0], p[1], h, 0, h, r.kind); road.disc(p[e], p[e + 1], h, 0, h, r.kind); } }
      const near = r.park ? others(r) : null; for (let side = 0; side < r.park; side++) for (let s = 9 + hash(r.id, 1) * 3; s < r.L - 9;) {       // parked cars
        const q = hash(r.id * 2 + side, s), id = q < 0.5 ? 'hatch' : q < 0.75 ? 'suv' : q < 0.9 ? 'sedan' : 'van', c = SHAPES.cars[id], full = hash(s, r.id + side * 7) < 0.8; s += c.L / 2;
        if (full && s < r.L - 9 && !(r.zebras || []).some((w) => Math.abs(w.s - s) < c.L / 2 + 3.4)) { const o1 = { ...along(r, Math.max(0.1, s - 10)) }, o2 = { ...along(r, Math.min(r.L - 0.1, s + 10)) }, bend = Math.abs(o1.dx * o2.dz - o1.dz * o2.dx) > 0.16, o = along(r, s), off = (h - (r.two && r.W < 7.6 ? 0.8 : 1.02) + hash(s, 3) * 0.12) * (side ? -1 : 1), flip = r.two && side ? Math.PI : 0, x = o.x - o.dz * off, z = o.z + o.dx * off, e = c.L * 0.42; if (!bend && ![0, e, -e].some((f) => onStreet(near, x + o.dx * f, z + o.dz * f, 0.75) || onStreet([r], x + o.dx * f, z + o.dz * f, -1.35))) push(L[id], x, 0, z, Math.atan2(o.dx, o.dz) + flip + (hash(s, 9) - 0.5) * 0.03, 1, SHAPES.paintColor(hash(r.id, s * 3.1))); }
        s += c.L / 2 + 0.5 + hash(s, 5) * 0.9;
      }
    }
    const near6 = [], free = (x, z, m = 0.12) => !onPad(x, z) && !onStreet(near6, x, z, m) && map.deckAt(x, z) >= 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = tiles.get((t.i + i) * 1000 + t.j + j); if (q) for (const r of q.roads) if (r.kind < 6 && !r.deck) near6.push(r); }
    for (let q = t.at; q < t.at + t.n; q++) {
      let x = t.i * TILE + things[q * 3] / 65535 * TILE, z = t.j * TILE + things[q * 3 + 1] / 65535 * TILE; const e = things[q * 3 + 2], a = (e >> 8) / 256 * Math.PI * 2, k = (e >> 5) & 7;
      if (k === 4 || k === 2 || onPad(x, z)) continue; const high = map.deckAt(x, z); if (high < 0) continue;
      if (high === 0 && !free(x, z)) { let ok = false; for (let m = 0.5; m < 5 && !ok; m += 0.5) for (let g = 0; g < 8 && !ok; g++) { const X = x + Math.sin(g * 0.785) * m, Z = z + Math.cos(g * 0.785) * m; if (free(X, Z, 0.3)) { x = X; z = Z; ok = true; } } if (!ok) continue; }       // nothing stands on the road: move it to the sidewalk
      if (k < 4) traffic.addSolid(x, z, k === 1 ? 0.75 : k === 3 ? 0.7 : 0.22); push([L.lamp, L.bench, L.signal, L.metro][k], x, high, z, k === 0 ? a + Math.PI / 2 : a, k === 0 ? 1.1 : 1);
    }
    t.posts = traffic.lights.posts(t, free); for (const q of t.posts) { traffic.addSolid(q.x, q.z, 0.2); push(q.car ? L.signal : L.pole, q.x, 0, q.z, q.turn); if (q.man) push(L.man, q.x, 0, q.z, q.to); }
    for (const e of t.zebras) road.zebra(e.x, e.z, e.a, e.W);
    t.trees = treesOf(t.i, t.j); for (let q = 0; q < t.trees.length; q += 2) traffic.addSolid(t.trees[q], t.trees[q + 1], 0.45);
    for (const l of Object.values(L)) { l.m = new Float32Array(l.m); l.c = new Float32Array(l.c); }
    t.built = [walk.mesh(flatRoad, HD.under(-18)), road.mesh(flatRoad, HD.under(-17)), over.mesh(deckRoad, 1)].filter(Boolean);
  }
  function drop(t) { for (let q = t.at; q < t.at + t.n; q++) traffic.dropSolid(t.i * TILE + things[q * 3] / 65535 * TILE, t.j * TILE + things[q * 3 + 1] / 65535 * TILE); for (let q = 0; q < t.trees.length; q += 2) traffic.dropSolid(t.trees[q], t.trees[q + 1]); for (const q of t.posts || []) traffic.dropSolid(q.x, q.z); t.posts = null; for (const m of t.built) { map.group.remove(m); m.geometry.dispose(); } t.built = null; t.lists = null; }

  // ---------- crowds: thousands of the same thing. The close ones get a detailed shape, the far ones a simple shape ----------
  const herds = [], TOUCH = matchMedia('(pointer: coarse)').matches ? 0.65 : 1;          // phones draw them less far
  function herd(name, shapes, mat, reach, room, colored, shadow) {
    const levels = shapes.map((g, i) => {
      const m = new THREE.InstancedMesh(g, mat, room[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.receiveShadow = i < 2; m.castShadow = !!shadow && i < shadow; if (colored) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room[i] * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); } map.group.add(m); return { m, r: reach[i] * TOUCH, room: room[i] };
    });
    const h = { name, levels, x: 1e9, y: 0, z: 1e9, stale: true, from: 'lists' }; herds.push(h); return h;
  }
  const eye = { x: 0, y: 0, z: 0, on: false };       // which way the camera looks: things behind you don't need to be drawn
  function fill(h, p, places) {
    h.x = p.x; h.y = p.y; h.z = p.z; h.ex = eye.x; h.ey = eye.y; h.ez = eye.z; h.stale = false; const lv = h.levels, n = lv.length, count = lv.map(() => 0), far = lv[n - 1].r * near_, R2 = lv.map((l) => (l.r * near_) ** 2);
    if (p.y < far) for (const t of places) {
      const l = t.lists && t.lists[h.name]; if (!l || !l.n || Math.abs(t.x - p.x) > far + t.half || Math.abs(t.z - p.z) > far + t.half) continue; const m = l.m, c = l.c, col = c.length > 0;
      for (let i = 0; i < l.n; i++) {
        const o = i * 16, dx = m[o + 12] - p.x, dy = m[o + 13] - p.y, dz = m[o + 14] - p.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > R2[n - 1] || (eye.on && d2 > 3600 && dx * eye.x + dy * eye.y + dz * eye.z < 0.12 * Math.sqrt(d2))) continue;
        let q = 0; while (d2 > R2[q]) q++; const v = lv[q], k = count[q]; if (k >= v.room) continue; count[q]++; const to = v.m.instanceMatrix.array, at = k * 16; for (let e = 0; e < 16; e++) to[at + e] = m[o + e]; if (col) { const w = v.m.instanceColor.array; w[k * 3] = c[i * 3]; w[k * 3 + 1] = c[i * 3 + 1]; w[k * 3 + 2] = c[i * 3 + 2]; }
      }
    }
    lv.forEach((v, q) => { v.m.count = count[q]; v.m.visible = count[q] > 0; if (!count[q]) return; const a = v.m.instanceMatrix; a.updateRange.count = count[q] * 16; a.needsUpdate = true; if (v.m.instanceColor) { v.m.instanceColor.updateRange.count = count[q] * 3; v.m.instanceColor.needsUpdate = true; } });
  }
  for (const id of PARKED) { const c = SHAPES.cars[id]; herd(id, c.shapes, c.paint, [55, 150, 460], [260, 900, 3200], true, 2); }
  const PR = SHAPES.props; herd('lamp', PR.lamp, SHAPES.propMat, [110, 520], [500, 2600], false, 1); herd('bench', PR.bench, SHAPES.propMat, [150], [700], false, 1); herd('signal', PR.signal, SHAPES.propMat, [190], [500], false, 1); herd('pole', PR.pole, SHAPES.propMat, [120], [400], false, 1); herd('man', PR.man, SHAPES.propMat, [120], [600], false, 1); herd('metro', PR.metro, PR.metroMat, [420], [40], false, 1);
  const POTS = ['chimney', 'chimneyB', 'chimneyC', 'chimneyD', 'chimneyE', 'chimneyF'], roofs = new Set([...POTS.map((id) => herd(id, PR[id], SHAPES.propMat, [140, 640], [260, 1900], true, 1)), herd('party', PR.party, SHAPES.propMat, [640], [7000], true, 0), herd('skylight', PR.skylight, SHAPES.propMat, [260], [2500], true, 0)]);

  // On the roofs: where two houses meet stands a low wall, and the chimneys stand on those walls. So you can see which chimneys belong to which house.
  const inRings = (rings, x, z) => { let yes = false; for (const g of rings) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > z) !== (g[j + 1] > z) && x < (g[j] - g[i]) * (z - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) yes = !yes; return yes; };
  function chimneys(t) {
    const out = {}; for (const id of [...POTS, 'party', 'skylight']) out[id] = list();
    wallsOf(t, (r, h) => {
      if (h < 11.5 || h > 47) return; const mine = [];
      const wall = (x, z, dx, dz, room) => {          // from the front of the house (x, z) to the back (dx, dz = which way)
        let l = 0; const s = 0.5; while (l < room && inRings(r, x + dx * (l + s), z + dz * (l + s))) l += s; if (l < 3.5) return; const mx = x + dx * l / 2, mz = z + dz * l / 2; for (const m of mine) if (Math.hypot(m[0] - mx, m[1] - mz) < 6.5) return; mine.push([mx, mz]);
        const turn = Math.atan2(dx, dz), g = 0.82 + hash(mx, mz) * 0.3, p = out.party, a = Math.sin(turn), b = Math.cos(turn); p.m.push(b, 0, -a, 0, 0, 0.8 + hash(mz, mx) * 0.7, 0, 0, a * l, 0, b * l, 0, x, h, z, 1); p.c.push(g, g, g * 0.98); p.n++;
        for (const e of [-1, 1]) { const u = hash(mx + e, mz) * 0.7 + 0.15, w = (2.4 + hash(mz, mx + e) * 2.6) * e, X = x + dx * l * u - dz * w, Z = z + dz * l * u + dx * w; if (hash(mz + e * 3, mx) < 0.75 && inRings(r, X + dz * 1.2, Z - dx * 1.2) && inRings(r, X - dz * 1.2, Z + dx * 1.2)) { push(out.skylight, X, h, Z, turn, 0.8 + u * 0.5); out.skylight.c.push(1, 1, 1); } }      // roof windows
        const many = l > 9 ? 2 : 1, kind = Math.floor(hash(mx * 0.7, mz) * 6); for (let i = 0; i < many; i++) {
          const k = hash(mx + i * 3.1, mz), o = POTS[(kind + (k > 0.75 ? 1 + i : 0)) % 6], L = out[o], at = many > 1 ? l * (i ? 0.70 + k * 0.08 : 0.20 + k * 0.10) : l * (0.4 + k * 0.2), long = 0.72 + hash(mz + i, mx) * 0.6, high = 0.8 + hash(mx, mz + i * 7) * 0.55, wide = 0.9 + k * 0.35;
          const q = 0.72 + hash(mx + 1, k) * 0.5, warm = (hash(k, mx) - 0.5) * 0.22; L.m.push(b * wide, 0, -a * wide, 0, 0, high, 0, 0, a * long, 0, b * long, 0, x + dx * at, h, z + dz * at, 1); L.c.push(q * (1 + warm), q, q * (1 - warm)); L.n++; }
      };
      for (const g of r) for (let q = 0; q < g.length; q += 2) {
        const ax = g[q], az = g[q + 1], bx = g[(q + 2) % g.length], bz = g[(q + 3) % g.length], len = Math.hypot(bx - ax, bz - az); if (len < 4) continue; const dx = (bx - ax) / len, dz = (bz - az) / len, N = SD.Facade.lots(len);
        // (the inside of the house is on the left of the wall)
        for (let i = 1; i < N; i++) wall(bx - dx * len * i / N, bz - dz * len * i / N, -dz, dx, 20);
        // another house stands against this wall: that is a border too
        if (len > 6) { const x = (ax + bx) / 2, z = (az + bz) / 2, o = touching(x + dz * 0.9, h, z - dx * 0.9); if (o) wall(ax - dz * 0.2, az + dx * 0.2, dx, dz, Math.min(len, 18)); }
      }
    });
    for (const l of Object.values(out)) { l.m = new Float32Array(l.m); l.c = new Float32Array(l.c); } t.lists = out; t.half = 500; for (const h of roofs) h.stale = true;
  }

  // ---------- cars that drive and people that walk: js/traffic.js ----------
  const signals = []; for (const t of tiles.values()) for (let q = t.at; q < t.at + t.n; q++) if (((things[q * 3 + 2] >> 5) & 7) === 2) signals.push(t.i * TILE + things[q * 3] / 65535 * TILE, t.j * TILE + things[q * 3 + 1] / 65535 * TILE);      // where are traffic lights in the real Paris?
  const traffic = SD.buildTraffic({ map, roads, tiles, corners, along, TILE, SHAPES, PADS, R, signals, ready }), { lanes } = traffic;

  // ---------- every frame ----------
  const half = TILE / 2; for (const t of tiles.values()) t.half = half;
  const LIMIT = 900;
  function stream(p, all, houses) {
    let best = null, bd = 1e9; const see = 520 * near_;
    for (const t of tiles.values()) {
      const dist = Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z)) - half; if (t.built) { if (dist > see + 260 || p.y > LIMIT + 200) drop(t); else for (const m of t.built) m.visible = dist < see && p.y < 520; continue; }
      if (dist < see + 60 && p.y < LIMIT && t.roads.length) { if (all) { build(t); for (const h of herds) h.stale = true; } else if (dist < bd) { bd = dist; best = t; } }
    }
    if (best) { build(best); for (const h of herds) h.stale = true; }
    else for (const t of houses.values()) { if (t.mesh && !t.lists && p.y < LIMIT && Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z)) - 500 < 640 * near_) { chimneys(t); if (!all) break; } else if (t.lists && !t.mesh) t.lists = null; }
    if (all) { for (const h of herds) fill(h, p, roofs.has(h) ? houses.values() : tiles.values()); traffic.restart(); }
  }
  let turnOf = 0;
  function update(dt, p, state, houses) {
    // the things that stand still: check one kind every frame, and only if you moved
    if (SD.cam) { const e = SD.cam.matrixWorld.elements; eye.x = -e[8]; eye.y = -e[9]; eye.z = -e[10]; eye.on = true; }
    for (let i = 0; i < herds.length; i++) { const h = herds[turnOf = (turnOf + 1) % herds.length]; if (h.stale || Math.hypot(h.x - p.x, h.y - p.y, h.z - p.z) > 9 || h.ex * eye.x + h.ey * eye.y + h.ez * eye.z < 0.985) { if (p.y > h.levels[h.levels.length - 1].r + 60 && h.levels.every((l) => !l.m.visible)) { h.x = p.x; h.y = p.y; h.z = p.z; continue; } fill(h, p, roofs.has(h) ? houses.values() : tiles.values()); break; } }
    traffic.update(dt, p, state, near_);
  }
  // you can't walk through cars, people, lamps, trees and chimneys (this only counts while you walk, never while you fly)
  function bump(p) {
    let out = null; const car = (x, z, turn, w, l) => { const dx = p.x - x, dz = p.z - z, s = Math.sin(turn), c = Math.cos(turn), a = dx * c - dz * s, b = dx * s + dz * c, oa = w + 0.5 - Math.abs(a), ob_ = l + 0.5 - Math.abs(b); if (oa <= 0 || ob_ <= 0) return; if (oa < ob_) { const q = Math.sign(a) || 1; out = { x: c * q, z: -s * q, push: oa }; } else { const q = Math.sign(b) || 1; out = { x: s * q, z: c * q, push: ob_ }; } return out; };
    if (p.y < 1.55) {
      const t = tiles.get(Math.floor(p.x / TILE) * 1000 + Math.floor(p.z / TILE)); if (t && t.lists) for (const id of [...PARKED, 'lamp', 'signal', 'pole', 'metro', 'bench']) { const l = t.lists[id], m = l.m, c = SHAPES.cars[id]; for (let i = 0; i < l.n && !out; i++) { const x = m[i * 16 + 12], z = m[i * 16 + 14], dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > 14) continue; if (c) car(x, z, Math.atan2(m[i * 16 + 8], m[i * 16 + 10]), c.W / 2, c.L / 2); else { const q = Math.hypot(dx, dz) || 1; if (q < 0.6) out = { x: dx / q, z: dz / q, push: 0.6 - q }; } } }
      if (!out && t && t.trees) for (let i = 0; i < t.trees.length; i += 2) { const dx = p.x - t.trees[i], dz = p.z - t.trees[i + 1], q = Math.hypot(dx, dz) || 1; if (q < 0.75) { out = { x: dx / q, z: dz / q, push: 0.75 - q }; break; } }
    }
    return out || traffic.bump(p, car);
  }
  // Which car is under you? One that drives, or one that is parked
  let hidden = null;
  function carAt(p) {
    const c = traffic.carAt(p); if (c || p.y > 2.8) return c; const t = tiles.get(Math.floor(p.x / TILE) * 1000 + Math.floor(p.z / TILE)); if (!t || !t.lists) return null;
    for (const id of PARKED) { const l = t.lists[id], m = l.m, s = SHAPES.cars[id]; if (p.y > s.H + 0.3) continue; for (let i = 0; i < l.n; i++) { const o = i * 16, dx = p.x - m[o + 12], dz = p.z - m[o + 14]; if (dx * dx + dz * dz > 12) continue; const turn = Math.atan2(m[o + 8], m[o + 10]), a = Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)), b = Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)); if (a < s.W / 2 + 0.3 && b < s.L / 2 + 0.3) return { parked: [id, l, i], type: id, x: m[o + 12], y: 0, z: m[o + 14], turn, color: new THREE.Color(l.c[i * 3], l.c[i * 3 + 1], l.c[i * 3 + 2]) }; } }
    return null;
  }
  // take the good car away. The broken one is made in js/crash.js
  function wreck(hit) { if (hit.car) return traffic.wreck(hit.car); const [id, l, i] = hit.parked; hidden = [id, l, i, l.m.slice(i * 16, i * 16 + 12)]; l.m.fill(0, i * 16, i * 16 + 12); herds.find((h) => h.name === id).stale = true; }
  function heal() { traffic.heal(); if (hidden) { const [id, l, i, old] = hidden; l.m.set(old, i * 16); herds.find((h) => h.name === id).stale = true; hidden = null; } }
  return { stream, update, bump, carAt, wreck, heal, hit: traffic.hit, fans: traffic.fans, quality(k) { near_ = k; for (const h of herds) h.stale = true; }, get cars() { return traffic.cars; }, get people() { return traffic.people; }, traffic, roads, tiles, herds, shapes: SHAPES, deckRoad };
};
