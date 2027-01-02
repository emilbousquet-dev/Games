// ============================================================
//  SKY DROP: THE PEOPLE IN THE STREETS
//  Everybody is going somewhere. They follow the sidewalk, and at the end of it they pick a new one,
//  cross the street at a zebra (when the little man is green), or go into a house through the front door.
//  Forbidden for everybody: the road, the big targets, walls and water.
// ============================================================
SD.buildWalkers = function ({ map, tiles, corners, along, TILE, R, PEOPLE, CARS, PADS, solid, cellOf, seen, someone, lights, ready, talk }) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), LAND = [...PADS, ...SD.PLACES.filter((p) => p.map === 'paris' && p.r && !p.y).map((p) => [p.x, p.z, p.r + 1])];
  const onPad = (x, z, m) => { for (const p of LAND) { const dx = x - p[0], dz = z - p[1], r = p[2] + m; if (dx * dx + dz * dz < r * r) return p; } return null; };
  // ---------- is this a good place for feet? ----------
  // the streets with cars around here, in squares of 64 m
  const SQ = 64, cells = new Map();
  function roadsAt(x, z) {
    const I = Math.floor(x / SQ), J = Math.floor(z / SQ), id = I * 100000 + J; let l = cells.get(id); if (l) return l; cells.set(id, l = []); const x0 = I * SQ, z0 = J * SQ, a = Math.floor(x / TILE), b = Math.floor(z / TILE);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = tiles.get(i * 1000 + j); if (t) for (const r of t.roads) { const m = r.W / 2 + 2; if (r.kind < 6 && r.x0 - m < x0 + SQ && r.x1 + m > x0 && r.z0 - m < z0 + SQ && r.z1 + m > z0) l.push(r); } } return l;
  }
  const far2 = (r, x, z) => { const p = r.p; let best = 1e9; for (let n = 3; n < r.n * 3; n += 3) { const ux = p[n] - p[n - 3], uz = p[n + 1] - p[n - 2], l2 = ux * ux + uz * uz || 1, k = clamp(((x - p[n - 3]) * ux + (z - p[n - 2]) * uz) / l2, 0, 1), dx = x - p[n - 3] - ux * k, dz = z - p[n - 2] - uz * k, d = dx * dx + dz * dz; if (d < best) best = d; } return best; };
  function onRoad(x, z, m) { const up = map.rise(x, z) > 1.5; for (const r of roadsAt(x, z)) { if (up ? !r.deck && !r.up : r.deck) continue; const w = r.W / 2 + m; if (x < r.x0 - w || x > r.x1 + w || z < r.z0 - w || z > r.z1 + w) continue; if (far2(r, x, z) < w * w) return r; } return null; }
  function good(x, z, m = 0.3) { if (onPad(x, z, 1.4) || onRoad(x, z, m)) return false; const h = map.deckAt(x, z); if (h < 0) return false; if (h > 0.4) return true; ready(x, z); return !SD.World.inWall(x, 0.2, z, 0.42); }
  const way = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.8); for (let i = 1; i < n; i++) if (!good(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, 0.05)) return false; return true; };

  // ---------- the sidewalk of a street ----------
  // side: 1 = right, -1 = left (seen from the start of the street). Every 2.5 meters: how far from the middle can you walk? (NaN = you can't)
  function laneOf(r, side) {
    const k = side > 0 ? 'footR' : 'footL'; if (r[k]) return r[k]; const n = Math.max(2, Math.ceil(r.L / 2.5) + 1), off = new Float32Array(n).fill(NaN), step = r.L / (n - 1), h = r.W / 2, L = { off, n, step, r, side };
    const c = r.kind < 6 ? [h + 1.4, h + 0.9, h + 1.9, h + 2.5, h + 0.55] : r.kind === 6 ? [Math.min(1.3, r.W * 0.3), 0.4, 0, -0.6] : [0.5, 0.1, 0.9, -0.3]; let was = c[0];
    for (let i = 0; i < n; i++) { const o = along(r, i * step), x = o.x, z = o.z, dx = o.dx, dz = o.dz; let best = 9; for (const w of c) { const d = Math.abs(w - was) + Math.abs(w - c[0]) * 0.4; if (d < best && good(x - dz * w * side, z + dx * w * side)) { best = d; off[i] = w; } } if (best < 9) was = off[i]; }
    return (r[k] = L);
  }
  const at = { x: 0, z: 0, dx: 0, dz: 1 };
  function spot(L, s, shift) { const q = clamp(s / L.step, 0, L.n - 1), i = Math.min(L.n - 2, Math.floor(q)), a = L.off[i], b = L.off[i + 1], w = (a !== a ? b : b !== b ? a : a + (b - a) * (q - i)) + (shift || 0), o = along(L.r, clamp(s, 0, L.r.L)); at.dx = o.dx; at.dz = o.dz; at.x = o.x - o.dz * w * L.side; at.z = o.z + o.dx * w * L.side; return at; }
  // how far can I go on this sidewalk?
  function run(L, i, d) { while (i + d >= 0 && i + d < L.n && Math.abs(L.off[i + d] - L.off[i]) < 1.3) i += d; return i; }

  // ---------- where can I go from here? ----------
  function roadsOf(k) { const out = new Set(), ks = new Set([k]), todo = [[k, 0]]; while (todo.length) { const [a, n] = todo.pop(); for (const r of corners.get(a)) { out.add(r); if (r.L < 16 && n < 2) { const b = r.a === a ? r.b : r.a; if (!ks.has(b)) { ks.add(b); todo.push([b, n + 1]); } } } } return [out, ks]; }
  const sides = (e) => { const w = e.W / 2 + 0.75, c = Math.cos(e.a), s = Math.sin(e.a); return [[e.x - c * w, e.z + s * w, 1], [e.x + c * w, e.z - s * w, -1]]; };      // the two ends of a zebra (1 = on the right side of the street)
  function options(c, k) {
    const [list, ks] = roadsOf(k), all = [], fx = Math.sin(c.turn), fz = Math.cos(c.turn), x = c.x, z = c.z;
    for (const r of list) { if (r.kind < 1 || r.L < 3) continue;
      for (const e of r.zebras || []) { if (e === c.last) continue; const q = sides(e); for (const i of [0, 1]) { const [a, b] = q[i], [a2, b2] = q[1 - i], d = Math.hypot(a - x, b - z); if (d > 24 || !good(a, b, 0.1) || !good(a2, b2, 0.1) || !way(x, z, a, b)) continue; all.push({ v: 0.55 + Math.max(0, ((a2 - a) * fx + (b2 - b) * fz) / e.W) * 1.3, e, from: q[i], to: q[1 - i] }); } }
      for (const end of [0, 1]) { if (!ks.has(end ? r.b : r.a)) continue; for (const side of [1, -1]) { if (r === c.road && side === c.side && (end ? 1 : -1) === c.dir) continue; const L = laneOf(r, side), d = end ? -1 : 1; let i = end ? L.n - 1 : 0, m = 0; while (m < 9 && i >= 0 && i < L.n && L.off[i] !== L.off[i]) { i += d; m++; } if (i < 0 || i >= L.n || L.off[i] !== L.off[i]) continue; const j = run(L, i, d); if (Math.abs(j - i) * L.step < 5) continue; const o = spot(L, i * L.step), bx = o.x, bz = o.z, l = Math.hypot(bx - x, bz - z); if (l > 26 || !way(x, z, bx, bz)) continue;
        const t = (o.dx * fx + o.dz * fz) * d; all.push({ v: (t < -0.8 ? 0.06 : 0.5 + Math.max(0, 1 + t) * 0.8) * (r.kind === 7 ? 0.8 : 1), L, i, d, x: bx, z: bz }); } } }
    return all;
  }
  const pick = (l) => { let s = 0; for (const o of l) s += o.v; s *= R(); for (const o of l) if ((s -= o.v) <= 0) return o; return l[l.length - 1]; };
  // start walking on a sidewalk, and decide what to do on the way
  function begin(c, L, i, d) {
    c.mode = 'walk'; c.road = L.r; c.L = L; c.side = L.side; c.dir = d; c.s = i * L.step; c.end = run(L, i, d) * L.step; c.pts = null; c.goal = null; c.zebra = null; c.go_ = false; c.keep = L.side * d > 0 ? 0.2 : -0.15; const len = Math.abs(c.end - c.s), q = R();
    if (q < 0.28 && len > 12) for (const e of L.r.zebras || []) { const f = (e.s - c.s) * d; if (f < 3 || f > len - 1 || e === c.last) continue; const w = sides(e), a = w[L.side > 0 ? 0 : 1], b = w[L.side > 0 ? 1 : 0]; if (good(a[0], a[1], 0.1) && good(b[0], b[1], 0.1)) { c.goal = { s: e.s - 0.6 * d, e, from: a, to: b }; break; } }
    else if (q < 0.62) toDoor(c, 8, len);
  }
  // is there a front door on my way?
  function toDoor(c, min, max) { const f = map.fronts, o = spot(c.L, clamp(c.s + c.dir * Math.min(30, max / 2), 0, c.road.L)), l = f ? f.doorsNear(o.x, o.z, Math.min(34, max)) : []; if (!l.length) return false; for (let n = 0; n < 5; n++) { const e = l[Math.floor(R() * l.length)]; if (e.used) continue; const x = e.x + e.nx * 1.3, z = e.z + e.nz * 1.3; let best = 7, s = 0; for (let q = min; q < max; q += 2) { const g = spot(c.L, c.s + c.dir * q), h = Math.hypot(g.x - x, g.z - z); if (h < best) { best = h; s = c.s + c.dir * q; } } if (best > 6.9) continue; const g = spot(c.L, s); if (!good(x, z, 0.1) || !way(g.x, g.z, x, z)) continue; c.goal = { s, door: e }; return true; } return false; }
  // the end of the sidewalk: what now?
  function decide(c) {
    const g = c.goal; if (g && !g.done) { g.done = true; if (g.e) return cross(c, g.e, g.from, g.to); return enter(c, g.door); }
    const all = options(c, c.dir > 0 ? c.road.b : c.road.a); if (all.length) { const o = pick(all); if (o.v > 0.1) { if (o.e) return cross(c, o.e, o.from, o.to); c.mode = 'go'; c.pts = [o.x, o.z]; c.then = o; return; } }
    // nothing? Then maybe I live here
    const l = map.fronts ? map.fronts.doorsNear(c.x, c.z, 22).filter((d) => !d.used) : []; for (let n = 0; n < 4 && l.length; n++) { const d = l[Math.floor(R() * l.length)]; if (good(d.x + d.nx * 1.3, d.z + d.nz * 1.3, 0.1) && way(c.x, c.z, d.x + d.nx * 1.3, d.z + d.nz * 1.3)) return enter(c, d); }
    c.mode = 'idle'; c.wait = 7 + R() * 14; c.face = c.turn + (R() - 0.5) * 2.4;
  }
  function cross(c, e, from, to) { c.mode = 'cross'; c.zebra = e; c.from = from; c.to = to; c.go_ = c.asked = false; c.look = 0.2 + R() * 0.5; const w = (R() - 0.5) * 2.2, s = Math.sin(e.a) * w, k = Math.cos(e.a) * w; c.px = from[0] + s; c.pz = from[1] + k; c.qx = to[0] + s; c.qz = to[1] + k; if (!good(c.px, c.pz, 0.1)) { c.px = from[0]; c.pz = from[1]; } if (!good(c.qx, c.qz, 0.1)) { c.qx = to[0]; c.qz = to[1]; } }
  function enter(c, d) { c.mode = 'door'; c.door = d; c.part = 0; c.time = 0; }
  // I stand somewhere (I just crossed a street, or came out of a house): which sidewalk is here?
  function join(c, r0, side0) {
    const all = []; for (const r of r0 ? [r0] : [...roadsAt(c.x, c.z), ...pathsAt(c.x, c.z)]) { if (r.kind < 1 || r.L < 3 || far2(r, c.x, c.z) > 225) continue; for (const side of [1, -1]) { if (side0 && side !== side0) continue; const L = laneOf(r, side); let best = 12, i = -1; for (let q = 0; q < L.n; q++) { if (L.off[q] !== L.off[q]) continue; const o = spot(L, q * L.step), d = Math.hypot(o.x - c.x, o.z - c.z); if (d < best) { best = d; i = q; } } if (i < 0) continue; const o = spot(L, i * L.step), x = o.x, z = o.z, t = o.dx * Math.sin(c.turn) + o.dz * Math.cos(c.turn); if (!way(c.x, c.z, x, z)) continue; for (const d of [1, -1]) { const len = Math.abs(run(L, i, d) - i) * L.step; if (len > 4) all.push({ v: (0.3 + Math.max(0, 1 + t * d)) * (len > 12 ? 1 : 0.4) / (2 + best), L, i, d, x, z }); } } }
    if (!all.length) return r0 ? join(c) : false; const o = pick(all); c.mode = 'go'; c.pts = [o.x, o.z]; c.then = o; return true;
  }
  function pathsAt(x, z) { const o = [], a = Math.floor(x / TILE), b = Math.floor(z / TILE); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = tiles.get(i * 1000 + j); if (t) for (const r of t.roads) if (r.kind > 5 && x > r.x0 - 12 && x < r.x1 + 12 && z > r.z0 - 12 && z < r.z1 + 12) o.push(r); } return o; }

  // ---------- new people ----------
  function fresh(c, x, z, turn) { c.x = x; c.z = z; c.turn = turn; c.y = map.rise(x, z); c.zebra = null; c.go_ = false; c.v = c.speed; c.mx = Math.sin(turn); c.mz = Math.cos(turn); c.still = c.shift = c.line = c.stuck = 0; c.last = null; c.live = true; }
  function spawn(c, p, min, max) {
    // somebody comes out of a house
    if (map.fronts && p.y < 40 && R() < 0.5) { const l = map.fronts.doorsNear(p.x, p.z, 90); for (let n = 0; n < 3 && l.length; n++) { const d = l[Math.floor(R() * l.length)], x = d.x + d.nx * 1.6, z = d.z + d.nz * 1.6; if (d.used || Math.hypot(x - p.x, z - p.z) < 9 || !good(x, z, 0.1)) continue; fresh(c, d.x - d.nx * 0.7, d.z - d.nz * 0.7, Math.atan2(d.nx, d.nz)); c.mode = 'out'; c.door = d; c.time = 0; c.part = 0; c.v = 0; d.used = c; return true; } }
    for (let tries = 0; tries < 6; tries++) {
      const a = R() * 6.2832, q = min + (max - min) * Math.sqrt(R()), t = tiles.get(Math.floor((p.x + Math.sin(a) * q) / TILE) * 1000 + Math.floor((p.z + Math.cos(a) * q) / TILE)); if (!t || !t.roads.length) continue; const r = t.roads[Math.floor(R() * t.roads.length)]; if (r.kind < 1 || r.L < 8) continue;
      const u = R() * r.L, o = along(r, u), l0 = Math.hypot(o.x - p.x, o.z - p.z); if (l0 < min || l0 > max) continue; const L = laneOf(r, R() < 0.5 ? 1 : -1), i = Math.round(u / L.step); if (L.off[i] !== L.off[i]) continue; const d = R() < 0.5 ? 1 : -1; if (Math.abs(run(L, i, d) - i) * L.step < 5) continue; const g = spot(L, i * L.step), x = g.x, z = g.z, tx = g.dx * d, tz = g.dz * d;
      if ((min > 20 && seen(x, z, 150)) || PEOPLE.some((e) => e.live && Math.abs(e.x - x) < 1.4 && Math.abs(e.z - z) < 1.4)) continue; fresh(c, x, z, Math.atan2(tx, tz)); begin(c, L, i, d); return true;
    }
    return false;
  }
  function gone(c) { c.live = false; c.kind = null; c.down = null; if (c.zebra) { if (c.asked) c.zebra.busy--; c.zebra = null; c.go_ = c.asked = false; } if (c.door && c.door.used === c) c.door.used = null; c.door = null; c.mode = ''; }
  // is it safe to step on the zebra? Wait until the cars stand still, or are far away
  function safe(e) { for (const c of CARS) { if (!c.live) continue; const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz); if (d > 45) continue; const f = dx * c.sin + dz * c.cos, side = Math.abs(dx * c.cos - dz * c.sin); if (Math.abs(f) < c.L / 2 + (c.v > 0.2 ? 2.2 : c.wait > 3 ? 0.4 : 1.2) && side < e.W / 2 + 1) return false; if (f > 0 && side < e.W / 2 + 3 && c.v > 1 && f - c.L / 2 - 2 < c.v * 1.1 + c.v * c.v / 7) return false; } return true; }

  // ---------- walking ----------
  const crowd = new Map(), LINES = [0, 0.45, -0.4, 0.9, -0.75, 1.4, 1.9, -1.1, 2.4]; let clock = 0;
  // look 2 meters ahead: is there a tree, a lamp or a wall on my line? Then choose a line next to it (+ = away from the street)
  function look(c) {
    const things = []; let X = 0, Z = 0, OX = 0, OZ = 0; for (const d of [0.5, 1.3, 2.1]) { const o = spot(c.L, c.s + c.dir * d), x = o.x, z = o.z, tx = o.dx, tz = o.dz, ox = -tz * c.side, oz = tx * c.side, I = Math.floor(x / 2), J = Math.floor(z / 2); for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const l = solid.get((i + 40000) * 80000 + j + 40000); if (l) for (let q = 0; q < l.length; q += 3) { const a = l[q] - x, b = l[q + 1] - z; if (Math.abs(a * tx + b * tz) < 0.75) things.push(a * ox + b * oz, l[q + 2] + 0.36); } } if (d === 1.3) { X = x; Z = z; OX = ox; OZ = oz; } }
    const ok = (v) => { for (let q = 0; q < things.length; q += 2) if (Math.abs(things[q] - v) < things[q + 1]) return false; return Math.abs(v) < 0.3 || good(X + OX * v, Z + OZ * v, 0.12); };
    const give = clock < (c.give || 0) ? 0.5 : 0; if (c.line && !give && things.length && ok(c.line)) return; for (const v of LINES) if (ok(v + c.keep + give)) { c.line = v + c.keep + give; return; } c.line = 0;
  }
  function stroll(dt, p, reach, me, time) {
    clock += dt; crowd.clear(); for (const c of PEOPLE) { c.near = Math.hypot(c.x - p.x, c.z - p.z) < reach; if (c.live && c.near && !c.perch) { const k = cellOf(c.x, c.z, 2); let l = crowd.get(k); if (!l) crowd.set(k, l = []); l.push(c); } }
    for (const c of PEOPLE) {
      const far = Math.hypot(c.x - p.x, c.z - p.z); if (c.down) c.down.t += dt; if (c.fan) { if (!c.live) continue; if (!c.kind || (c.pick < 9 && far > 250)) someone(c); if (!c.down) c.step += dt * c.keen; continue; } if (!c.live) { c.kind = null; continue; } if (!c.kind) someone(c); if (far > reach + 30) { gone(c); continue; } if (c.down) { c.v = 0; c.still = 1; continue; }
      let gx = c.x, gz = c.z, fast = c.speed, kerb = false, face = null, free = false;
      if (c.mode === 'walk') {
        const left = (c.end - c.s) * c.dir, goal = c.goal && !c.goal.done ? (c.goal.s - c.s) * c.dir : 1e9; if (left < 0.35 || goal < 0.35) { decide(c); if (c.mode === 'walk') { c.mode = 'idle'; c.wait = 3; c.face = c.turn; } fast = c.mode === 'idle' ? 0 : fast; }
        else { if ((c.tick & 3) === 0) look(c); c.shift = (c.shift || 0) + clamp((c.line || 0) - (c.shift || 0), -1.1 * dt, 1.1 * dt); const o = spot(c.L, c.s + c.dir * Math.min(1.1, left), c.shift * Math.min(1, left / 1.5)); gx = o.x; gz = o.z; }
      }
      if (c.mode === 'go') { gx = c.pts[0]; gz = c.pts[1]; if (Math.hypot(gx - c.x, gz - c.z) < 0.6) { const o = c.then; c.shift = 0; begin(c, o.L, o.i, o.d); } }
      else if (c.mode === 'cross') {
        const e = c.zebra, lit = lights.walk(e); if (lit === null && e.busy > 0 && time - e.from > 7) e.rest = time + 6;         // (no light here, and many people already crossed: now it's the turn of the cars)
        gx = c.go_ ? c.qx : c.px; gz = c.go_ ? c.qz : c.pz; const l = Math.hypot(gx - c.x, gz - c.z);
        if (!c.go_) { kerb = l < 0.45; if (lit === null && !c.asked && time > (e.rest || 0) && l < 3) { c.asked = true; if (e.busy++ === 0) e.from = time; } if (kerb) { fast = 0; face = Math.atan2(c.qx - c.x, c.qz - c.z); c.look -= dt; if (c.look < 0 && (lit || (lit === null && c.asked))) { c.look = 0.2; if (safe(e)) { c.go_ = true; if (!c.asked) { c.asked = true; if (e.busy++ === 0) e.from = time; } } } } }
        else { fast = Math.max(1.35, c.speed); if (l < 0.45) { e.busy--; c.zebra = null; c.go_ = c.asked = false; c.last = e; c.shift = 0; if (!join(c, e.road, c.to[2]) && !join(c)) { c.mode = 'idle'; c.wait = 4; c.face = c.turn; c.road = e.road; c.side = c.to[2]; c.dir = 1; c.L = laneOf(e.road, c.side); } } }
      } else if (c.mode === 'door') {            // open the door, and go in
        const d = c.door; c.time += dt; if (d.used && d.used !== c) { c.mode = 'idle'; c.wait = 2; c.face = c.turn; } else if (c.part === 0) { gx = d.x + d.nx * 1.3; gz = d.z + d.nz * 1.3; if (Math.hypot(gx - c.x, gz - c.z) < 0.4) { c.part = 1; c.time = 0; d.used = c; } } else if (c.part === 1) { fast = 0; face = Math.atan2(-d.nx, -d.nz); if (c.time > 0.75) c.part = 2; } else { free = true; gx = d.x - d.nx * 0.9; gz = d.z - d.nz * 0.9; if ((c.x - d.x) * d.nx + (c.z - d.z) * d.nz < -0.45) { gone(c); continue; } }
      } else if (c.mode === 'out') {             // come out of the house
        const d = c.door; c.time += dt; free = true; if (c.time < 0.7) fast = 0; else { gx = d.x + d.nx * 1.5; gz = d.z + d.nz * 1.5; if (Math.hypot(gx - c.x, gz - c.z) < 0.4) { d.used = null; c.door = null; if (!join(c)) enter(c, d); } }
      } else if (c.mode === 'idle') { fast = 0; face = c.face; c.wait -= dt; if (c.wait < 0) { if (!seen(c.x, c.z, 90)) { gone(c); continue; } c.turn = face; const all = options(c, c.dir > 0 ? c.road.b : c.road.a), o = all.length ? pick(all) : null; if (o && o.e) cross(c, o.e, o.from, o.to); else if (o) { c.mode = 'go'; c.pts = [o.x, o.z]; c.then = o; } else if (!join(c)) c.wait = 8; } }
      let dx = gx - c.x, dz = gz - c.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let sx = 0, sz = 0, slow = 1; const fx = Math.sin(c.turn), fz = Math.cos(c.turn), rx = -fz, rz = fx;
      // other people: walk around them, or a bit slower behind them
      const through = clock < (c.through || 0) || free, I = Math.floor(c.x / 2), J = Math.floor(c.z / 2), dodge = (x, z, size, vx, vz, hard) => {
        const ax = x - c.x, az = z - c.z, d = Math.hypot(ax, az) || 0.01, f = ax * fx + az * fz, w = ax * rx + az * rz; if (d < size) { const k = (size - d) * hard / d; sx -= ax * k; sz -= az * k; } if (f < 0 || f > 1.9 || Math.abs(w) > size + 0.12 || kerb) return;
        if (vx * fx + vz * fz > 0.3) slow = Math.min(slow, clamp((f - size) / 0.8, 0, 1) * 0.5 + 0.5 * clamp((vx * fx + vz * fz) / c.speed, 0, 1)); else { if (vx * fx + vz * fz < -0.3) c.give = clock + 1.1; const q = (w > 0.02 ? -1 : 1) * (1 - f / 2) * dt * 1.5; sx += rx * q; sz += rz * q; if (f < size + 0.15) slow = Math.min(slow, 0.35); }
      };
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const k = (i + 40000) * 80000 + j + 40000, l2 = crowd.get(k); if (l2) for (const o of l2) if (o !== c && Math.abs(o.y - c.y) < 1) dodge(o.x, o.z, 0.62, o.fan ? 0 : Math.sin(o.turn) * o.v, o.fan ? 0 : Math.cos(o.turn) * o.v, through ? 0.15 : 0.5); const s = solid.get(k); if (s && !through) for (let q = 0; q < s.length; q += 3) dodge(s[q], s[q + 1], s[q + 2] + 0.28, 0, 0, 1); }
      if (me && Math.abs(me.y - c.y) < 1.5) { const ax = me.x - c.x, az = me.z - c.z, f = ax * fx + az * fz; if (f > 0 && f < 1.5 && Math.abs(ax * rx + az * rz) < 0.75 && fast > 0) talk(c, 'excuse'); dodge(me.x, me.z, 0.75, 0, 0, 1); }
      if (fast === 0) { sx *= 0.3; sz *= 0.3; }
      c.v += (fast * slow - c.v) * Math.min(1, dt * 6); const go = Math.min(l, c.v * dt), ox = c.x, oz = c.z; { const q = Math.hypot(sx, sz), m = 1.9 * dt / Math.max(q, 1.9 * dt); let nx = c.x + dx * go + sx * m, nz = c.z + dz * go + sz * m;
        // never step on the road, on a target or through a wall, also not when somebody is in the way
        if (!free && !(c.zebra && c.go_) && q > 0.0001 && !good(nx, nz, 0)) { nx = c.x + dx * go; nz = c.z + dz * go; } c.x = nx; c.z = nz; const h = Math.min(1, dt * 5); c.mx = (c.mx || 0) + ((c.x - ox) / dt - (c.mx || 0)) * h; c.mz = (c.mz || 0) + ((c.z - oz) / dt - (c.mz || 0)) * h; }
      if (c.mode === 'walk') { const o = along(c.road, clamp(c.s, 0, c.road.L)), f = ((c.x - o.x) * o.dx + (c.z - o.z) * o.dz) * c.dir; c.s += c.dir * Math.max(l < 0.8 ? c.v * dt : 0, Math.min(f, c.speed * 1.6 * dt)); }      // (my place along the street)
      c.tick++; const moved = Math.hypot(c.x - ox, c.z - oz); c.stuck = (fast === 0 || moved > 0.3 * dt) ? Math.max(0, (c.stuck || 0) - dt) : (c.stuck || 0) + dt; if (c.stuck > 1.2) { c.stuck = 0; if (clock < (c.through || 0) + 3 && !c.zebra) { if (!seen(c.x, c.z, 70)) { gone(c); continue; } c.mode = 'idle'; c.wait = 2 + R() * 3; c.face = c.turn; } c.through = clock + 1.6; }       // (really stuck? Then squeeze past)
      const to = face !== null ? face : Math.hypot(c.mx, c.mz) > 0.25 ? Math.atan2(c.mx, c.mz) : c.turn; let q = to - c.turn; q = Math.atan2(Math.sin(q), Math.cos(q)); c.turn += clamp(q * Math.min(1, dt * 6), -4 * dt, 4 * dt);
      c.still += ((c.v < 0.25 ? 1 : 0) - c.still) * Math.min(1, dt * 7); c.step += Math.min(moved, c.v * dt * 1.5) / ((c.kind ? c.kind.walk.far : 1.4) * c.size); c.idle = (c.idle || c.id) + dt; c.y += (map.rise(c.x, c.z) - c.y) * Math.min(1, dt * 9);
    }
  }
  return { stroll, spawn, gone, good, onRoad, onPad, laneOf };
};
