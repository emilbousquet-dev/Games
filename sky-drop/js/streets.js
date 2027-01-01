// ============================================================
//  SKY DROP: LIFE IN THE STREETS
//  Sharp roads, driving cars, parked cars, people, lamps, benches, zebra crossings and chimneys.
//  The streets are the real ones (js/street-map.js), so the cars even follow the real one-way streets.
//  Only the streets close to you exist: everything is built and thrown away while you fly.
// ============================================================
SD.buildStreets = function ({ map, detail, bytes, wallsOf }) {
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
    const m = (n >> 1) * 3, r = { id: roads.length, kind: f & 7, go: !!(f & 8), back: !!(f & 16), deck: !!(f & 32), park: f & 128 ? 2 : f & 64 ? 1 : 0, W, p, n, L: l, a, b, bus: false }; r.two = r.go && r.back; roads.push(r);
    tileAt((p[m - 3] + p[m]) / 2, (p[m - 2] + p[m + 1]) / 2).roads.push(r); corner(a).push(r); if (b !== a) corner(b).push(r);
  }
  { let at = 0; const h = DATA.heads; for (let i = 0; i < h.length; i += 3) { const t = tileAt((h[i] + 0.5) * TILE, (h[i + 1] + 0.5) * TILE); t.at = at; t.n = h[i + 2]; at += h[i + 2]; } }
  const things = new Uint16Array(bytes(DATA.things).buffer), spot = { x: 0, z: 0, dx: 0, dz: 1 };
  // the place on a road, s meters from its start (and which way the road goes there)
  function along(r, s) { const p = r.p; let i = 1; while (i < r.n - 1 && p[i * 3 + 2] < s) i++; const q = i * 3, l = p[q + 2] - p[q - 1] || 1, t = Math.min(1, Math.max(0, (s - p[q - 1]) / l)); spot.dx = (p[q] - p[q - 3]) / l; spot.dz = (p[q + 1] - p[q - 2]) / l; spot.x = p[q - 3] + (p[q] - p[q - 3]) * t; spot.z = p[q - 2] + (p[q + 1] - p[q - 2]) * t; return spot; }

  // ---------- the road itself: asphalt, stripes, stone edges and zebra crossings, painted over the photo ----------
  const roadMat = (over) => {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', depthTest: over, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: over, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.onBeforeCompile = (s) => {
      s.uniforms.detail = detail; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 way; attribute vec2 what; varying vec4 vWay; varying vec2 vWhat; varying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = way; vWhat = what; vSpot = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vWay; varying vec2 vWhat; varying vec3 vSpot; uniform sampler2D detail; ${HD.NOISE}
        float on(float d) { return clamp(0.5 + d / max(fwidth(d), 1e-4), 0.0, 1.0); }
        float dash(float v, float every, float len) { float f = abs(mod(v, every) - every * 0.5); return on(len * 0.5 - f); }`).replace('#include <color_fragment>', `
        float away = length(cameraPosition - vSpot), fade = 1.0 - smoothstep(190.0, 470.0, away); if (fade < 0.01) discard;
        float u = vWay.x, v = vWay.y, hw = vWay.z, L = vWay.w, a = abs(u), kind = vWhat.x, marks = vWhat.y; vec2 P = vSpot.xz; vec3 k; float alpha = fade;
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
            if (marks > 7.5) { w = ok * on(0.07 - abs(u)) * dash(v, 6.5, 3.0); marks -= 8.0; }                               // the line in the middle
            if (marks > 3.5) { w = max(w, ok * on(0.07 - abs(a - hw * 0.5)) * dash(v, 13.0, 3.0)); marks -= 4.0; }           // more lanes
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
          const l = Math.hypot(ux, uz) || 1, k = half * Math.min(1.6, (q && q < r.n - 1 ? 2 : 1) / l), nx = -uz / l * k, nz = ux / l * k, a = put(p[i] + nx, y, p[i + 1] + nz, half, p[i + 2], r.W / 2, r.L, kind, marks), b = put(p[i] - nx, y, p[i + 1] - nz, -half, p[i + 2], r.W / 2, r.L, kind, marks);
          if (q) idx.push(a0, a, b0, b0, a, b); a0 = a; b0 = b;
        }
      },
      disc(x, z, half, y, hw, kind) { const m = put(x, y, z, 0, 0, hw, 0, kind, 0); let o = -1; for (let i = 0; i <= 10; i++) { const t = i / 10 * 6.2832, e = put(x + Math.sin(t) * half, y, z + Math.cos(t) * half, half, 0, hw, 0, kind, 0); if (i) idx.push(m, o, e); o = e; } },
      zebra(x, z, a, W) { const s = Math.sin(a), c = Math.cos(a), h = W / 2, at = (u, v) => put(x - c * u + s * v, 0, z + s * u + c * v, u, v, h, 0, 9, 0), p = [at(h, -1.6), at(-h, -1.6), at(h, 1.6), at(-h, 1.6)]; idx.push(p[0], p[1], p[2], p[1], p[3], p[2]); },
      mesh(m, order) { if (!idx.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const n = new Int8Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 127; g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('way', new THREE.Float32BufferAttribute(way, 4)); g.setAttribute('what', new THREE.Float32BufferAttribute(what, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, m); o.renderOrder = order; o.receiveShadow = true; map.group.add(o); return o; },
    };
  }

  // ---------- build one square of 500 m ----------
  const PARKED = ['hatch', 'suv', 'sedan', 'van'];
  const list = () => ({ m: [], c: [], n: 0 }), push = (l, x, y, z, turn, s = 1, col) => { const a = Math.sin(turn) * s, b = Math.cos(turn) * s; l.m.push(b, 0, -a, 0, 0, s, 0, 0, a, 0, b, 0, x, y, z, 1); if (col) l.c.push(col.r, col.g, col.b); l.n++; };
  function build(t) {
    const walk = strips(), road = strips(), over = strips(), L = t.lists = { lamp: list(), bench: list(), signal: list(), metro: list() }; for (const id of PARKED) L[id] = list();
    t.roads.sort((a, b) => b.kind - a.kind);          // big streets are painted last, on top of the small ones
    for (const r of t.roads) {
      if (r.kind > 6) continue; const h = r.W / 2, one = r.go !== r.back, paint = r.W > 20 ? 5 : r.kind, marks = paint > 4 ? 0 : (!one && r.W > 6.8 ? 8 : 0) + (r.kind < 3 && r.W > 9.5 ? 4 : 0) + (r.park ? 1 : 0) + (r.park > 1 ? 2 : 0), layer = r.deck ? over : road;
      if (!r.deck && r.kind > 0) { walk.strip(r, h + 2.8, 0, r.kind === 6 ? 21 : 20, 0); const p = r.p, e = (r.n - 1) * 3; if (h < 9) { walk.disc(p[0], p[1], h + 2.8, 0, h, 20); walk.disc(p[e], p[e + 1], h + 2.8, 0, h, 20); } }
      layer.strip(r, h, r.deck ? 1.52 : 0, paint, marks); if (!r.deck) { const p = r.p, e = (r.n - 1) * 3; if (h < 9) { road.disc(p[0], p[1], h, 0, h, r.kind); road.disc(p[e], p[e + 1], h, 0, h, r.kind); } }
      for (let side = 0; side < r.park; side++) for (let s = 9 + hash(r.id, 1) * 3; s < r.L - 9;) {       // parked cars
        const q = hash(r.id * 2 + side, s), id = q < 0.5 ? 'hatch' : q < 0.75 ? 'suv' : q < 0.9 ? 'sedan' : 'van', c = SHAPES.cars[id], full = hash(s, r.id + side * 7) < 0.8; s += c.L / 2;
        if (full && s < r.L - 9) { const o = along(r, s), off = (h - 1.02 + hash(s, 3) * 0.12) * (side ? -1 : 1), flip = r.two && side ? Math.PI : 0; push(L[id], o.x - o.dz * off, 0, o.z + o.dx * off, Math.atan2(o.dx, o.dz) + flip + (hash(s, 9) - 0.5) * 0.03, 1, SHAPES.paintColor(hash(r.id, s * 3.1))); }
        s += c.L / 2 + 0.5 + hash(s, 5) * 0.9;
      }
    }
    for (let q = t.at; q < t.at + t.n; q++) {
      const x = t.i * TILE + things[q * 3] / 65535 * TILE, z = t.j * TILE + things[q * 3 + 1] / 65535 * TILE, e = things[q * 3 + 2], a = (e >> 8) / 256 * Math.PI * 2, k = (e >> 5) & 7;
      if (k === 4) road.zebra(x, z, a, (e & 31) + 1); else push([L.lamp, L.bench, L.signal, L.metro][k], x, 0, z, k === 0 ? a + Math.PI / 2 : k === 2 ? a + Math.PI / 2 : a, k === 0 ? 1.1 : 1);
    }
    for (const l of Object.values(L)) { l.m = new Float32Array(l.m); l.c = new Float32Array(l.c); }
    t.built = [walk.mesh(flatRoad, -18), road.mesh(flatRoad, -17), over.mesh(deckRoad, 1)].filter(Boolean);
  }
  function drop(t) { for (const m of t.built) { map.group.remove(m); m.geometry.dispose(); } t.built = null; t.lists = null; }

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
  const PR = SHAPES.props; herd('lamp', PR.lamp, SHAPES.propMat, [110, 520], [500, 2600], false, 1); herd('bench', PR.bench, SHAPES.propMat, [150], [700], false, 1); herd('signal', PR.signal, SHAPES.propMat, [190], [500], false, 1); herd('metro', PR.metro, PR.metroMat, [420], [40], false, 1);
  const pots = herd('chimney', PR.chimney, SHAPES.propMat, [140, 640], [900, 6500], false, 1);

  // chimneys stand on the walls between the houses, a few meters behind the street
  const inRings = (rings, x, z) => { let yes = false; for (const g of rings) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > z) !== (g[j + 1] > z) && x < (g[j] - g[i]) * (z - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) yes = !yes; return yes; };
  function chimneys(t) {
    const l = list(); wallsOf(t, (r, h) => {
      if (h < 11.5 || h > 40) return; let last = null;
      for (const g of r) for (let q = 0; q < g.length; q += 2) {
        const ax = g[q], az = g[q + 1], bx = g[(q + 2) % g.length], bz = g[(q + 3) % g.length], len = Math.hypot(bx - ax, bz - az); if (len < 11) continue; const dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.floor(len / 13);
        for (let i = 0; i < n; i++) { const s = (i + 0.5 + (hash(ax + i, az) - 0.5) * 0.5) * len / n, x = ax + dx * s, z = az + dz * s, back = 3.6 + hash(az, i) * 2.5; const ok = (o) => inRings(r, x - dz * o, z + dx * o); if (!ok(back - 2.4) || !ok(back + 2.6)) continue; const X = x - dz * back, Z = z + dx * back; if (last && Math.hypot(X - last[0], Z - last[1]) < 7) continue; last = [X, Z]; push(l, X, h, Z, Math.atan2(dz, -dx), 0.92 + hash(X, Z) * 0.35); }
      }
    });
    l.m = new Float32Array(l.m); l.c = new Float32Array(0); t.lists = { chimney: l }; t.half = 500; pots.stale = true;
  }

  // ---------- driving cars ----------
  const TYPES = ['hatch', 'suv', 'sedan', 'van', 'taxi', 'bus'], ROOM = 90, drivers = {}, CARS = [], MOST = matchMedia('(pointer: coarse)').matches ? 130 : 260;
  for (const id of TYPES) { const c = SHAPES.cars[id]; drivers[id] = [0, 1, 2].map((l) => { const m = new THREE.InstancedMesh(c.shapes[l], c.paint, ROOM * 2); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 6), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; map.group.add(m); return m; }); }
  const SPEED = [17, 11.5, 10.5, 9.5, 7.5, 4.5, 3], LIKELY = [0.8, 1, 0.8, 0.6, 0.28, 0.05];
  // soft dark spots under everything that moves
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; void main() { vec2 q = max(abs(v) - 0.55, 0.0) / 0.45; gl_FragColor = vec4(0.02, 0.025, 0.04, 0.62 * (1.0 - smoothstep(0.0, 1.0, length(q)))); }' }), 620);
  shade.frustumCulled = false; shade.renderOrder = -10; shade.count = 0; map.group.add(shade);
  const lane = (c) => { const r = c.road, h = r.W / 2; return r.two ? (r.park ? h * 0.5 - 0.4 : h * 0.5) : r.park ? (r.park > 1 ? 0 : -1.0) * (c.dir > 0 ? 1 : -1) : r.W > 20 ? (c.id % 4 - 1.5) * 6.4 : r.W > 7.8 ? (c.id % 2 ? 0.5 : -0.5) * h : 0; };
  function aim(c, ahead) { let r = c.road, s = c.s + ahead, dir = c.dir; if (s > r.L && c.next) { const o = c.road, d0 = c.dir; s -= r.L; c.road = r = c.next[0]; c.dir = dir = c.next[1]; const w = lane(c); c.road = o; c.dir = d0; const q = along(r, dir > 0 ? s : r.L - s); return [q.x - q.dz * dir * w, q.z + q.dx * dir * w]; } const w = lane(c), q = along(r, dir > 0 ? s : r.L - s); return [q.x - q.dz * dir * w, q.z + q.dx * dir * w]; }
  // at a crossroads: pick a street you may drive into. Going straight is the most likely
  function choose(c, road, dir, foot) {
    const k = dir > 0 ? road.b : road.a, o = along(road, dir > 0 ? road.L : 0), ux = o.dx * dir, uz = o.dz * dir; let best = null, score = -1e9;
    for (const r of corners.get(k)) for (const e of [1, -1]) {
      if ((e > 0 ? r.a : r.b) !== k || (r === road && e === -dir)) continue; if (foot ? r.kind === 0 : !(e > 0 ? r.go : r.back)) continue;
      if (c.type === 'bus' && r.kind > 3) continue; const q = along(r, e > 0 ? 0 : r.L), t = (q.dx * ux + q.dz * uz) * e, v = (foot ? t * 0.3 : t < -0.85 ? -9 : t * 1.4) + R() * 1.6 - (foot ? 0 : r.kind * 0.12); if (v > score) { score = v; best = [r, e, t]; }
    }
    return best;
  }
  function spawn(c, p, min, max, foot) {
    for (let tries = 0; tries < 14; tries++) {
      const a = R() * 6.2832, q = min + (max - min) * R(), t = tiles.get(Math.floor((p.x + Math.sin(a) * q) / TILE) * 1000 + Math.floor((p.z + Math.cos(a) * q) / TILE)); if (!t || !t.roads.length) continue;
      const r = t.roads[Math.floor(R() * t.roads.length)]; if (foot ? r.kind === 0 || r.L < 4 : !(r.go || r.back) || R() > LIKELY[r.kind] * Math.min(1, r.L / 40)) continue;
      const s = R() * r.L, o = along(r, s), l = Math.hypot(o.x - p.x, o.z - p.z); if (l < min || l > max) continue;
      c.road = r; c.s = s; c.dir = foot ? (R() < 0.5 ? 1 : -1) : r.two ? (R() < 0.5 ? 1 : -1) : r.go ? 1 : -1; if (c.dir < 0) c.s = r.L - s; c.next = choose(c, r, c.dir, foot); c.live = true;
      if (foot) { c.side = R() < 0.5 ? 1 : -1; const g = step1(c); c.x = g[0]; c.z = g[1]; } else { const g = aim(c, 0); c.x = g[0]; c.z = g[1]; c.y = r.deck ? 1.52 : 0; const d1 = along(r, c.dir > 0 ? c.s : r.L - c.s); c.turn = Math.atan2(d1.dx * c.dir, d1.dz * c.dir); c.v = SPEED[r.kind] * 0.7; c.wait = 0; if (CARS.some((o2) => o2 !== c && o2.live && Math.hypot(o2.x - c.x, o2.z - c.z) < 11)) { c.live = false; continue; } }
      return true;
    }
    c.live = false; return false;
  }
  for (let i = 0; i < MOST; i++) { const q = R(), type = q < 0.36 ? 'hatch' : q < 0.56 ? 'suv' : q < 0.68 ? 'sedan' : q < 0.8 ? 'van' : q < 0.93 ? 'taxi' : 'bus'; CARS.push({ id: i, type, L: SHAPES.cars[type].L, live: false, road: null, next: null, s: 0, dir: 1, v: 0, x: 0, y: 0, z: 0, turn: 0, wait: 0, keen: 0.85 + R() * 0.3, color: type === 'taxi' ? new THREE.Color(['#141518', '#50555b', '#dfe0e0'][i % 3]) : SHAPES.paintColor(R()) }); }
  function drive(dt, p, reach, me) {
    const live = CARS.filter((c) => c.live), folks = PEOPLE.filter((q) => q.live && q.near);
    for (const c of live) {
      const r = c.road, left = r.L - c.s, ux = Math.sin(c.turn), uz = Math.cos(c.turn), look = 4 + c.L / 2 + c.v * 0.75; let want = SPEED[r.kind] * c.keen, stop = 1e9;
      if (c.next && left < 16 && c.next[2] < 0.8) want = Math.min(want, c.next[2] < 0.3 ? 4 : 6.5); if (!c.next && left < 14) want = Math.min(want, 2 + left * 0.4);
      const block = (x, z, wide, back) => { const dx = x - c.x, dz = z - c.z, f = dx * ux + dz * uz; if (f > 0 && f < look + back && Math.abs(dx * uz - dz * ux) < wide) stop = Math.min(stop, f - back - c.L / 2); };
      if (c.wait < 7) for (const o of live) { if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 700) continue; const same = Math.sin(o.turn) * ux + Math.cos(o.turn) * uz; if (same > 0.4) block(o.x, o.z, 1.7, o.L / 2); else if (same > -0.75 && o.id < c.id) block(o.x, o.z, 2.6, o.L / 2 + 0.8); }
      for (const q of folks) block(q.x, q.z, 1.35, 0.8); if (me) block(me.x, me.z, 1.9, 1.2);         // cars always stop for people, and for you!
      if (stop < look) want = Math.min(want, Math.max(0, (stop - 1.4) * 0.9)); c.v += Math.max(-9 * dt, Math.min(2.6 * dt, want - c.v)); if (c.v < 0.25) { c.wait += dt; if (want < 0.05) c.v = Math.max(0, c.v - 4 * dt); } else c.wait = Math.max(0, c.wait - dt * 0.4); if (c.wait > 9) c.wait = 0;
      c.s += c.v * dt; let guard = 0;
      while (c.s > c.road.L && guard++ < 4) { if (!c.next) { c.live = false; break; } c.s -= c.road.L; c.road = c.next[0]; c.dir = c.next[1]; c.next = choose(c, c.road, c.dir); }
      if (!c.live) continue;
      // the front of the car follows the street, and the back follows the front, just like a real car
      const base = c.L * 0.3, [gx, gz] = aim(c, base), fx = c.x + Math.sin(c.turn) * base, fz = c.z + Math.cos(c.turn) * base, l = Math.hypot(gx - fx, gz - fz), k = l > 9 ? 1 : Math.min(1, dt * (1.5 + c.v * 0.55)), nx = fx + (gx - fx) * k, nz = fz + (gz - fz) * k, bx = c.x - Math.sin(c.turn) * base, bz = c.z - Math.cos(c.turn) * base;
      if (c.v > 0.05) { const t = Math.atan2(nx - bx, nz - bz); c.turn = t; c.x = nx - Math.sin(t) * base; c.z = nz - Math.cos(t) * base; } c.y += ((c.road.deck ? 1.52 : 0) - c.y) * Math.min(1, dt * 2.4);
      if (Math.hypot(c.x - p.x, c.z - p.z) > reach + 120) c.live = false;
    }
  }

  // ---------- people ----------
  const PEOPLE = [], FOLK = matchMedia('(pointer: coarse)').matches ? 80 : 170, FANS = 64; let cheer = 0;
  const folks_ = []; SD.People.load((k) => { SD.People.meshes(k, 40, map.group); folks_.push(k); });          // 21 different real people (see people.js)
  const someone = (c) => { const l = folks_.filter((k) => k.ready); c.kind = l.length > (matchMedia('(pointer: coarse)').matches ? 7 : 15) ? l[Math.floor(R() * l.length)] : null; c.pick = l.length; };
  for (let i = 0; i < FOLK; i++) PEOPLE.push({ id: i, live: false, near: false, road: null, next: null, s: 0, dir: 1, side: 1, v: 1.1 + R() * 0.6, x: 0, z: 0, y: 0, turn: 0, step: R() * 6, seed: 1 + i, size: 0.96 + R() * 0.07 });
  for (let i = 0; i < FANS; i++) { const a = i / FANS * 6.2832 + R() * 0.07, r = 33.9 + R() * 1.5; PEOPLE.push({ id: i, fan: true, live: true, near: false, x: PADS[0][0] + Math.sin(a) * r, z: PADS[0][1] + Math.cos(a) * r, y: 1.5, turn: a + Math.PI + (R() - 0.5) * 0.5, step: R() * 6, seed: 400 + i, size: 0.96 + R() * 0.07, keen: 0.9 + R() * 0.25 }); }       // your fans on the edge of the first target!
  function step1(c) { const r = c.road, o = along(r, c.dir > 0 ? c.s : r.L - c.s), w = (r.kind < 6 ? r.W / 2 + 1.0 + (c.id % 4) * 0.22 : r.kind === 6 ? 0.5 + (c.id % 3) * 0.4 : 0.4) * c.side; return [o.x - o.dz * c.dir * w, o.z + o.dx * c.dir * w]; }
  function stroll(dt, p, reach) {
    for (const c of PEOPLE) {
      const far = Math.hypot(c.x - p.x, c.z - p.z); c.near = far < reach; if (!c.kind || (c.fan && c.pick < 9 && far > 250)) someone(c); if (c.fan) { c.step += dt * c.keen; continue; }
      if (!c.live) { c.kind = null; continue; } if (far > reach + 30) { c.live = false; continue; }
      c.s += c.v * dt; if (c.s > c.road.L) { if (!c.next) { c.dir = -c.dir; c.s = 0; } else { c.s = 0; c.road = c.next[0]; c.dir = c.next[1]; } c.next = choose(c, c.road, c.dir, true); }
      const [gx, gz] = step1(c), dx = gx - c.x, dz = gz - c.z, l = Math.hypot(dx, dz), go = Math.min(l, c.v * 1.25 * dt); if (l > 0.02) { const t = Math.atan2(dx, dz); let q = t - c.turn; q = Math.atan2(Math.sin(q), Math.cos(q)); c.turn += q * Math.min(1, dt * 5); c.x += dx / l * go; c.z += dz / l * go; } if (l > 9) c.s = Math.max(0, c.s - c.v * dt); c.step += go / ((c.kind ? c.kind.walk.far : 1.4) * c.size); c.y += ((c.road.deck ? 1.52 : 0) - c.y) * Math.min(1, dt * 5);
    }
  }

  // ---------- every frame ----------
  const half = TILE / 2; for (const t of tiles.values()) t.half = half;
  let first = true; const LIMIT = 900;
  function stream(p, all, houses) {
    let best = null, bd = 1e9; const see = 520 * near_;
    for (const t of tiles.values()) {
      const dist = Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z)) - half; if (t.built) { if (dist > see + 260 || p.y > LIMIT + 200) drop(t); else for (const m of t.built) m.visible = dist < see && p.y < 520; continue; }
      if (dist < see + 60 && p.y < LIMIT && t.roads.length) { if (all) { build(t); for (const h of herds) h.stale = true; } else if (dist < bd) { bd = dist; best = t; } }
    }
    if (best) { build(best); for (const h of herds) h.stale = true; }
    else for (const t of houses.values()) { if (t.mesh && !t.lists && p.y < LIMIT && Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z)) - 500 < 640 * near_) { chimneys(t); if (!all) break; } else if (t.lists && !t.mesh) t.lists = null; }
    if (all) { for (const h of herds) fill(h, p, h === pots ? houses.values() : tiles.values()); first = true; }
  }
  let turnOf = 0;
  const put = (mesh, i, x, y, z, turn, s) => { const a = Math.sin(turn) * s, b = Math.cos(turn) * s, to = mesh.instanceMatrix.array, o = i * 16; to[o] = b; to[o + 1] = 0; to[o + 2] = -a; to[o + 3] = 0; to[o + 4] = 0; to[o + 5] = s; to[o + 6] = 0; to[o + 7] = 0; to[o + 8] = a; to[o + 9] = 0; to[o + 10] = b; to[o + 11] = 0; to[o + 12] = x; to[o + 13] = y; to[o + 14] = z; to[o + 15] = 1; };
  function update(dt, p, state, houses) {
    // the things that stand still: check one kind every frame, and only if you moved
    if (SD.cam) { const e = SD.cam.matrixWorld.elements; eye.x = -e[8]; eye.y = -e[9]; eye.z = -e[10]; eye.on = true; }
    for (let i = 0; i < herds.length; i++) { const h = herds[turnOf = (turnOf + 1) % herds.length]; if (h.stale || Math.hypot(h.x - p.x, h.y - p.y, h.z - p.z) > 9 || h.ex * eye.x + h.ey * eye.y + h.ez * eye.z < 0.985) { if (p.y > h.levels[h.levels.length - 1].r + 60 && h.levels.every((l) => !l.m.visible)) { h.x = p.x; h.y = p.y; h.z = p.z; continue; } fill(h, p, h === pots ? houses.values() : tiles.values()); break; } }
    const on = p.y < 1100 * near_ && near_ > 0.5, reach = (near_ < 0.7 ? 380 : 620) + p.y * 0.35, ground = state === 'ground', me = ground && p.y < 4 ? p : null; let shades = 0;
    // cars
    const most = near_ > 0.9 ? MOST : MOST >> 1; for (let i = 0, tries = first ? MOST : 3; i < MOST && tries; i++) { const c = CARS[i]; if (on && !c.live && i < most) { spawn(c, p, first ? 25 : Math.min(330, reach * 0.6), reach, false); tries--; } else if (!on || i >= most) c.live = false; }
    const walkers = p.y < 260 && near_ > 0.7, wide = 210; for (let i = 0, tries = first ? FOLK : 4; i < FOLK && tries; i++) { const c = PEOPLE[i]; if (walkers && !c.live) { spawn(c, p, first ? 6 : p.y > 90 ? 20 : 110, wide, true); tries--; } else if (!walkers) c.live = false; }
    if (on || walkers) first = false; const h = Math.min(dt, 0.1); if (on) drive(h, p, reach, me);
    const landed = ground && Math.hypot(p.x - PADS[0][0], p.z - PADS[0][1]) < PADS[0][2] + 30; cheer += ((landed ? 1 : 0) - cheer) * Math.min(1, dt * 3); if (p.y < 320) stroll(h, p, walkers ? wide : 0);
    const dot = (x, z, turn, w, l, tall) => { if (shades >= 620) return; const a = Math.sin(turn), b = Math.cos(turn), o = shades++ * 16, to = shade.instanceMatrix.array; to[o] = b * w; to[o + 1] = 0; to[o + 2] = -a * w; to[o + 3] = 0; to[o + 4] = 0; to[o + 5] = 1; to[o + 6] = 0; to[o + 7] = 0; to[o + 8] = a * l; to[o + 9] = 0; to[o + 10] = b * l; to[o + 11] = 0; to[o + 12] = x + 0.13 * tall; to[o + 13] = 0.01; to[o + 14] = z - 0.36 * tall; to[o + 15] = 1; };
    for (const id of TYPES) for (const m of drivers[id]) m.count = 0;
    if (on) for (const c of CARS) if (c.live) { const far = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z), m = drivers[c.type][far < 60 ? 0 : far < 170 ? 1 : 2], i = m.count; if (i >= ROOM * 2) continue; m.count++; put(m, i, c.x, c.y, c.z, c.turn, 1); m.instanceColor.setXYZ(i, c.color.r, c.color.g, c.color.b); if (far < 420) { const w = SHAPES.cars[c.type]; dot(c.x, c.z, c.turn, w.W * 1.3, w.L * 1.14, w.style ? 2 : 1.3); } }
    for (const id of TYPES) for (const m of drivers[id]) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; m.instanceColor.updateRange.count = m.count * 3; m.instanceColor.needsUpdate = true; } }
    for (const k of folks_) for (const m of k.meshes) m.count = 0;
    if (p.y < 320) for (const c of PEOPLE) if (c.live && c.near && c.kind) {
      const far = Math.hypot(c.x - p.x, p.y - c.y, c.z - p.z), k = c.kind; let l = far < 17 ? 0 : far < 55 ? 1 : 2; if (k.meshes[l].count >= k.meshes[l].room) l++; const m = k.meshes[l]; if (!m || m.count >= m.room) continue;
      const i = m.count++, f = (q, t) => q.row + (t - Math.floor(t)) * q.n; put(m, i, c.x, c.y, c.z, c.turn, c.size); if (c.fan) m.who.setXYZW(i, f(k.idle, c.step / k.idle.secs), f(k.cheer, c.step / k.cheer.secs), cheer, c.seed); else m.who.setXYZW(i, f(k.walk, c.step), 0, 0, c.seed);
      if (l > 1) dot(c.x, c.z, 0.3, 0.75, 1.1, 1.3);
    }
    for (const k of folks_) for (const m of k.meshes) { m.visible = m.count > 0; if (m.flat) { m.flat.visible = m.visible; m.flat.count = m.count; } if (m.count) { m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; m.who.updateRange.count = m.count * 4; m.who.needsUpdate = true; } }
    shade.count = shades; shade.visible = shades > 0; if (shades) { shade.instanceMatrix.updateRange.count = shades * 16; shade.instanceMatrix.needsUpdate = true; }
  }
  // you can't walk through cars, lamps and chimneys (this only counts while you walk, never while you fly)
  function bump(p) {
    let out = null; const car = (x, z, turn, w, l) => { const dx = p.x - x, dz = p.z - z, s = Math.sin(turn), c = Math.cos(turn), a = dx * c - dz * s, b = dx * s + dz * c, oa = w + 0.5 - Math.abs(a), ob_ = l + 0.5 - Math.abs(b); if (oa <= 0 || ob_ <= 0) return; if (oa < ob_) { const q = Math.sign(a) || 1; out = { x: c * q, z: -s * q, push: oa }; } else { const q = Math.sign(b) || 1; out = { x: s * q, z: c * q, push: ob_ }; } };
    if (p.y < 1.55) {
      const t = tiles.get(Math.floor(p.x / TILE) * 1000 + Math.floor(p.z / TILE)); if (t && t.lists) for (const id of [...PARKED, 'lamp', 'signal', 'metro']) { const l = t.lists[id], m = l.m, c = SHAPES.cars[id]; for (let i = 0; i < l.n && !out; i++) { const x = m[i * 16 + 12], z = m[i * 16 + 14], dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > 14) continue; if (c) car(x, z, Math.atan2(m[i * 16 + 8], m[i * 16 + 10]), c.W / 2, c.L / 2); else { const q = Math.hypot(dx, dz) || 1; if (q < 0.6) out = { x: dx / q, z: dz / q, push: 0.6 - q }; } } }
      if (!out) for (const c of CARS) if (c.live && Math.abs(c.x - p.x) < 8 && Math.abs(c.z - p.z) < 8) car(c.x, c.z, c.turn, SHAPES.cars[c.type].W / 2, c.L / 2);
    }
    return out;
  }
  return { stream, update, bump, quality(k) { near_ = k; for (const h of herds) h.stale = true; }, get cars() { return CARS; }, get people() { return PEOPLE; }, roads, tiles, herds, shapes: SHAPES, deckRoad };
};
