// ============================================================
//  SKY DROP: CARS THAT DRIVE AND PEOPLE THAT WALK
//  Every car has its own path: a smooth line that is always longer than the car can see.
//   - it follows the car in front and never drives into it
//   - at a crossroads it has to ask first. Two cars may only go together if their paths don't touch
//   - it stops for people on a zebra crossing, and for you!
//  People stay on the sidewalk, keep right, walk around lamps and trees, and only cross the street on a zebra.
// ============================================================
SD.buildTraffic = function ({ map, roads, tiles, corners, along, TILE, SHAPES, PADS, R }) {
  const PHONE = matchMedia('(pointer: coarse)').matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), cellOf = (x, z, n) => (Math.floor(x / n) + 40000) * 80000 + Math.floor(z / n) + 40000;
  const SPEED = [17, 11.5, 10.5, 9.5, 7.5, 4.5, 3], LIKELY = [0.8, 1, 0.8, 0.6, 0.28, 0.05], BRAKE = 3.2;

  // Big avenues are often two one-way roads next to each other, and on the map they overlap a bit. How much room is there on the left and on the right?
  function room(r) {
    const out = [r.W / 2, r.W / 2]; if (r.L < 8) return out;
    for (const f of [0.2, 0.5, 0.8]) {
      const o = along(r, r.L * f), x = o.x, z = o.z, dx = o.dx, dz = o.dz, I = Math.floor(x / TILE), J = Math.floor(z / TILE);
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const t = tiles.get(i * 1000 + j); if (t) for (const q of t.roads) { if (q === r || q.two || q.kind < 1 || q.kind > 5 || x < q.x0 - 20 || x > q.x1 + 20 || z < q.z0 - 20 || z > q.z1 + 20) continue; const p = q.p; for (let n = 3; n < q.n * 3; n += 3) { const ux = p[n] - p[n - 3], uz = p[n + 1] - p[n - 2], l = Math.hypot(ux, uz) || 1, k = ((x - p[n - 3]) * ux + (z - p[n - 2]) * uz) / l / l; if (k < 0 || k > 1 || Math.abs(ux * dx + uz * dz) / l < 0.9) continue; const s = (p[n - 3] + ux * k - x) * -dz + (p[n - 2] + uz * k - z) * dx, D = Math.abs(s), e = s > 0 ? 1 : 0; if (D > 1 && D < (r.W + q.W) / 2) out[e] = Math.min(out[e], Math.max(1.2, D * r.W / (r.W + q.W))); } } }
    }
    return out;
  }
  // ---------- the lanes of a street ----------
  // A lane is a number: how many meters to the right of the middle it is. Parked cars need 2.1 meters, so the lanes are next to them.
  function lanes(r) {
    if (r.lane) return r.lane; const h = r.W / 2, side = r.two ? null : room(r), lo = Math.max(-h + (r.park > 1 ? 2.1 : 0), side ? -side[0] : -99), hi = Math.min(h - (r.park ? 2.1 : 0), side ? side[1] : 99), w = Math.max(1, hi - lo), mid = (lo + hi) / 2, go = [], back = [];
    if (r.two) { const n = w / 2 > 5.8 ? 2 : 1; for (let i = 0; i < n; i++) { go.push(mid + w / 2 * (i + 0.5) / n); back.push(-(mid - w / 2 * (i + 0.5) / n)); } }
    else { const n = clamp(Math.floor(w / 3.05), 1, 4); for (let i = 0; i < n; i++) { go.push(lo + w * (i + 0.5) / n); back.push(-hi + w * (i + 0.5) / n); } }
    return (r.lane = { go, back, mid, w });          // from left to right, as the driver sees it
  }
  // Some streets are too narrow for two cars that meet, and some go nowhere. Cars don't take those, so they never get stuck.
  {
    const outs = new Map(), ins = new Map(), push = (m, k, e) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(e); }, todo = [];
    for (const r of roads) { if (r.two && lanes(r).w < 4.3) r.go = r.back = false; for (const d of [1, -1]) if (d > 0 ? r.go : r.back) { push(outs, d > 0 ? r.a : r.b, [r, d]); push(ins, d > 0 ? r.b : r.a, [r, d]); } }
    const alive = ([r, d]) => (d > 0 ? r.go : r.back), stuck = (e) => !(outs.get(e[1] > 0 ? e[0].b : e[0].a) || []).some((o) => o[0] !== e[0] && alive(o));
    for (const l of ins.values()) todo.push(...l);
    while (todo.length) { const e = todo.pop(); if (!alive(e) || !stuck(e)) continue; if (e[1] > 0) e[0].go = false; else e[0].back = false; for (const q of ins.get(e[1] > 0 ? e[0].a : e[0].b) || []) if (alive(q)) todo.push(q); }
    for (const r of roads) { const two = r.go && r.back; if (two !== r.two && (r.go || r.back)) { r.was2 = r.two; } r.cars = r.go || r.back; }
  }

  // ---------- crossroads ----------
  // Crossroads that are very close together count as one, so a car never stops in the middle of it.
  const nodes = new Map();
  function node(k) {
    let n = nodes.get(k); if (n) return n; const l = corners.get(k).filter((r) => r.cars), wide = (r) => r.W / 2; nodes.set(k, n = { roads: l, wide, jam: null, all: corners.get(k) }); if (l.length < 3) return n;
    const jam = { inside: [], wait: [] }, todo = [k]; let count = 0; n.jam = jam;
    while (todo.length && count++ < 10) { const a = todo.pop(); for (const r of corners.get(a)) { if (!r.cars || r.L > 13) continue; const b = r.a === a ? r.b : r.a; if (nodes.has(b) && nodes.get(b).jam) continue; const m = corners.get(b).filter((q) => q.cars); if (m.length < 3) continue; nodes.set(b, { roads: m, wide, jam, all: corners.get(b) }); todo.push(b); } }
    return n;
  }
  // how many meters before the crossroads does the turn start?
  const cut = (k, r) => { const n = node(k); let w = 0; for (const q of n.roads) if (q !== r) w = Math.max(w, q.W / 2); return Math.min(r.L * 0.42, n.roads.length < 3 ? 3 : clamp(w + 2, 4, 14)); };

  // ---------- the path of a car ----------
  const TYPES = ['hatch', 'suv', 'sedan', 'van', 'taxi', 'bus'], CARS = [], MOST = PHONE ? 110 : 210;
  for (let i = 0; i < MOST; i++) { const q = R(), type = q < 0.36 ? 'hatch' : q < 0.56 ? 'suv' : q < 0.68 ? 'sedan' : q < 0.8 ? 'van' : q < 0.95 ? 'taxi' : 'bus'; CARS.push({ id: i, type, L: SHAPES.cars[type].L, W: SHAPES.cars[type].W, live: false, x: 0, y: 0, z: 0, turn: 0, v: 0, wait: 0, keen: 0.85 + R() * 0.3, color: type === 'taxi' ? new THREE.Color(['#141518', '#50555b', '#dfe0e0'][i % 3]) : SHAPES.paintColor(R()) }); }
  const last = (a) => a[a.length - 1];
  function point(c, x, z) { const n = c.px.length; if (n) { const l = Math.hypot(x - c.px[n - 1], z - c.pz[n - 1]); if (l < 0.05) return; c.pd.push(c.pd[n - 1] + l); } else c.pd.push(0); c.px.push(x); c.pz.push(z); }
  // the lane as a line, from s0 to s1 (meters along the street, in the direction of the car)
  const P0 = { x: 0, z: 0, dx: 0, dz: 1 };
  function lanePoint(r, dir, off, s) { const q = along(r, dir > 0 ? s : r.L - s); P0.dx = q.dx * dir; P0.dz = q.dz * dir; P0.x = q.x - P0.dz * off; P0.z = q.z + P0.dx * off; return P0; }
  function addLane(c, r, dir, off, s0, s1) {
    let q = lanePoint(r, dir, off, s0); point(c, q.x, q.z); const p = r.p, n = r.n;
    for (let j = 1; j < n - 1; j++) {           // the bends: shift the corner points to the side
      const i = (dir > 0 ? j : n - 1 - j) * 3, s = dir > 0 ? p[i + 2] : r.L - p[i + 2]; if (s <= s0 + 0.3 || s >= s1 - 0.3) continue; const a = i - 3 * dir, b = i + 3 * dir; let ax = p[i] - p[a], az = p[i + 1] - p[a + 1], bx = p[b] - p[i], bz = p[b + 1] - p[i + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb;
      let nx = -(az + bz), nz = ax + bx; const l = Math.hypot(nx, nz) || 1, k = off * Math.min(1.5, 2 / l) / l; point(c, p[i] + nx * k, p[i + 1] + nz * k); const bend = Math.acos(clamp(ax * bx + az * bz, -1, 1)); if (bend > 0.3) c.slow.push([last(c.pd) - 2, last(c.pd) + 2, Math.max(3.2, 9.5 - bend * 6)]);
    }
    q = lanePoint(r, dir, off, s1); point(c, q.x, q.z);
  }
  // put the zebras of this street on the path. half = only the ones at the start or only the ones at the end
  function addZebras(c, r, from, test) { for (const e of r.zebras || []) { if (!test(e)) continue; let best = 9, at = 0; for (let i = from; i < c.px.length; i++) { if (!i) continue; const ax = c.px[i - 1], az = c.pz[i - 1], ux = c.px[i] - ax, uz = c.pz[i] - az, l2 = ux * ux + uz * uz || 1, t = clamp(((e.x - ax) * ux + (e.z - az) * uz) / l2, 0, 1), d = Math.hypot(e.x - ax - ux * t, e.z - az - uz * t); if (d < best) { best = d; at = c.pd[i - 1] + Math.sqrt(l2) * t; } } if (best < 8.5) c.zebras.push({ at, e }); } c.zebras.sort((a, b) => a.at - b.at); }
  // at a crossroads: pick a street you may drive into. Going straight is the most likely
  function choose(c, road, dir) {
    const k = dir > 0 ? road.b : road.a, o = along(road, dir > 0 ? road.L : 0), ux = o.dx * dir, uz = o.dz * dir; let best = null, score = -1e9;
    for (const r of corners.get(k)) for (const e of [1, -1]) {
      if ((e > 0 ? r.a : r.b) !== k || r === road || !(e > 0 ? r.go : r.back)) continue; const q = along(r, e > 0 ? 0 : r.L), t = (q.dx * ux + q.dz * uz) * e; let v = (t < -0.8 ? -7 : t * 1.5) + R() * 1.6 - r.kind * 0.14; if (c.type === 'bus' && r.kind > 3) v -= 6; if (road.W > 20 && r.W <= 20) v += 2.1;       // (a big roundabout: don't drive round and round)
      if (v > score) { score = v; best = [r, e]; }
    }
    return best;
  }
  // look at the new part of the path: the sharper the bend, the slower the car
  function bends(c, from) {
    const dir = (i) => Math.atan2(c.px[i + 1] - c.px[i], c.pz[i + 1] - c.pz[i]); let mine = null;
    for (let i = Math.max(1, from - 1); i < c.px.length - 1; i++) {
      let a = i, b = i; while (a > 1 && c.pd[i] - c.pd[a] < 2.2) a--; while (b < c.px.length - 2 && c.pd[b] - c.pd[i] < 2.2) b++; let t = dir(b) - dir(a - 1); t = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); if (t < 0.12) continue;
      const v = Math.max(2.6, Math.sqrt(4.2 * Math.max(3, Math.min(9, c.pd[b] - c.pd[a - 1])) / t)); if (v > 15) continue; if (mine && c.pd[i] - mine[1] < 2.5) { mine[1] = c.pd[i] + 1; mine[2] = Math.min(mine[2], v); } else c.slow.push(mine = [c.pd[i] - 1.5, c.pd[i] + 1, v]);
    }
  }
  function extend(c) {           // add the next street to the path
    const t = c.tail, nx = choose(c, t.road, t.dir); if (!nx) return false; const [r, dir] = nx, k = t.dir > 0 ? t.road.b : t.road.a, n = node(k), from = c.px.length, d0 = last(c.pd);
    const a = { ...lanePoint(t.road, t.dir, t.off, t.to) }, l = lanes(r)[dir > 0 ? 'go' : 'back'], out = along(r, dir > 0 ? 0 : r.L), ox = out.dx * dir, oz = out.dz * dir, cross = a.dx * oz - a.dz * ox, dot = a.dx * ox + a.dz * oz;       // cross > 0: turning right
    const was = lanes(t.road)[t.dir > 0 ? 'go' : 'back'], i = l.length < 2 ? 0 : dot > 0.5 ? Math.round(clamp((was.length > 1 ? t.lane / (was.length - 1) : c.id % 2), 0, 1) * (l.length - 1)) : cross > 0 ? l.length - 1 : 0, off = l[i], s0 = cut(k, r), s1 = r.L - cut(dir > 0 ? r.b : r.a, r), b = lanePoint(r, dir, off, s0);
    // a smooth curve from the end of the old lane to the start of the new lane
    const far = Math.hypot(b.x - a.x, b.z - a.z), h = far * (dot < -0.3 ? 0.6 : 0.39), bend = Math.acos(clamp(a.dx * b.dx + a.dz * b.dz, -1, 1)), m = bend < 0.08 && far < 9 ? 1 : 7;
    for (let q = 1; q <= m; q++) { const e = q / m, f = 1 - e, k0 = f * f * f, k1 = 3 * f * f * e, k2 = 3 * f * e * e, k3 = e * e * e; point(c, a.x * k0 + (a.x + a.dx * h) * k1 + (b.x - b.dx * h) * k2 + b.x * k3, a.z * k0 + (a.z + a.dz * h) * k1 + (b.z - b.dz * h) * k2 + b.z * k3); }
    const d1 = last(c.pd); if (bend > 0.2) { const big = far / (2 * Math.sin(Math.min(bend, 3) / 2)); c.slow.push([d0, d1, Math.max(2.6, Math.sqrt(2.6 * big))]); }
    const old = t.road, oldTo = t.to; addZebras(c, old, from, (e) => (t.dir > 0 ? e.s : old.L - e.s) > oldTo);
    if (n.jam) {         // the stop line: in front of the zebra, if there is one
      let stop = d0 - 0.4; for (const z of c.zebras) if (z.e.road === old && z.at < d1 && z.at > d0 - 9) { stop = Math.min(stop, z.at - 2.9); break; } const g = last(c.gates);
      if (g && g.jam === n.jam && !g.ok) g.out = d1 + 0.5; else if (g && g.jam === n.jam) { g.out = d1 + 0.5; } else c.gates.push({ jam: n.jam, at: stop, out: d1 + 0.5, ok: false, key: (old.id * 2 + (t.dir > 0 ? 1 : 0)) * 4 + t.lane, rank: old.W > 20 ? 2 : old.kind < 3 ? 1 : 0, time: 0 });
    }
    addLane(c, r, dir, off, s0, Math.max(s0 + 0.1, s1)); c.slow.push([d0, last(c.pd), SPEED[r.kind] * c.keen]); c.decks.push([d0, last(c.pd), r.up]); addZebras(c, r, from, (e) => (dir > 0 ? e.s : r.L - e.s) <= Math.max(s0 + 0.1, s1));
    bends(c, from); c.tail = { road: r, dir, lane: i, off, to: Math.max(s0 + 0.1, s1) }; return true;
  }
  // where is the path, d meters from its start?
  const at = { x: 0, z: 0 };
  function where(c, d) { const a = c.pd; let i = c.i; while (i > 1 && a[i - 1] > d) i--; while (i < a.length - 1 && a[i] < d) i++; const t = (d - a[i - 1]) / (a[i] - a[i - 1]); at.x = c.px[i - 1] + (c.px[i] - c.px[i - 1]) * t; at.z = c.pz[i - 1] + (c.pz[i] - c.pz[i - 1]) * t; return i; }
  function place(c) { const q = c.L * 0.3; c.i = where(c, c.d - q); const bx = at.x, bz = at.z; where(c, c.d + q); c.turn = Math.atan2(at.x - bx, at.z - bz); c.x = (at.x + bx) / 2; c.z = (at.z + bz) / 2; c.sin = Math.sin(c.turn); c.cos = Math.cos(c.turn); }
  function forget(c) { c.live = false; for (const g of c.gates || []) leave(c, g); }
  function tidy(c) {             // throw away the part of the path that is behind the car (but keep 7 meters, to drive back)
    const d = c.d - c.L - 7; if (c.i > 24) { let n = 0; while (n < c.px.length - 2 && c.pd[n + 1] < d) n++; c.px.splice(0, n); c.pz.splice(0, n); c.pd.splice(0, n); c.i = Math.max(1, c.i - n); } while (c.slow.length && c.slow[0][1] < d) c.slow.shift(); while (c.decks.length > 1 && c.decks[0][1] < d) c.decks.shift(); while (c.zebras.length && c.zebras[0].at < d) c.zebras.shift();
  }
  function spawnCar(c, p, min, max) {
    for (let tries = 0; tries < 12; tries++) {
      const a = R() * 6.2832, q = min + (max - min) * R(), t = tiles.get(Math.floor((p.x + Math.sin(a) * q) / TILE) * 1000 + Math.floor((p.z + Math.cos(a) * q) / TILE)); if (!t || !t.roads.length) continue;
      const r = t.roads[Math.floor(R() * t.roads.length)]; if (!r.cars || R() > LIKELY[r.kind] * Math.min(1, r.L / 40) || (c.type === 'bus' && r.kind > 3)) continue;
      const dir = r.go && r.back ? (R() < 0.5 ? 1 : -1) : r.go ? 1 : -1, s0 = cut(dir > 0 ? r.a : r.b, r), s1 = r.L - cut(dir > 0 ? r.b : r.a, r); if (s1 - s0 < c.L * 1.5 + 3) continue;
      const s = s0 + c.L / 2 + R() * (s1 - s0 - c.L * 1.5 - 3), ls = lanes(r)[dir > 0 ? 'go' : 'back'], i = c.id % ls.length, o = lanePoint(r, dir, ls[i], s + c.L / 2), l = Math.hypot(o.x - p.x, o.z - p.z); if (l < min || l > max || (min > 60 && seen(o.x, o.z, 330))) continue;
      if (CARS.some((e) => e.live && Math.abs(e.x - o.x) < 14 && Math.abs(e.z - o.z) < 14)) continue;
      c.px = []; c.pz = []; c.pd = []; c.slow = []; c.zebras = []; c.gates = []; c.decks = []; c.i = 1; c.tail = { road: r, dir, lane: i, off: ls[i], to: s1 }; addLane(c, r, dir, ls[i], s, s1); c.slow.push([0, last(c.pd), SPEED[r.kind] * c.keen]); c.decks.push([0, last(c.pd), r.up]); addZebras(c, r, 0, (e) => (dir > 0 ? e.s : r.L - e.s) <= s1); c.d = c.L / 2; c.v = SPEED[r.kind] * 0.6; c.wait = 0; c.block = c.lead = null; c.back = c.hold = c.backT = 0; c.y = r.up ? map.rise(o.x, o.z) : 0; c.tip = 0;
      let ok = true; while (ok && last(c.pd) < 75) ok = extend(c); if (!ok || (c.gates[0] && c.gates[0].at < c.L + 2)) continue; place(c); c.live = true; return true;
    }
    return false;
  }
  // can the camera see this spot? (new cars and people must not appear in front of your eyes)
  const eye = { x: 0, z: 0, fx: 0, fz: 0, on: false }; const seen = (x, z, far) => { const dx = x - eye.x, dz = z - eye.z, l = Math.hypot(dx, dz); return eye.on && l < far && dx * eye.fx + dz * eye.fz > l * 0.45; };

  // ---------- who may go first? ----------
  // the line a car will drive over the crossroads, one point every 1.5 meters
  function line(c, g) { if (g.line && g.lineOut === g.out) return g.line; const o = [], i = c.i; for (let d = g.at; d <= g.out + 0.1; d += 1.5) { where(c, d); o.push(at.x, at.z, d); } c.i = i; g.line = o; g.lineOut = g.out; return o; }
  function touch(c, g, o, h) {
    if (g.key === h.key) return false; const a = line(c, g), b = line(o, h), w = (c.W + o.W) / 2 + 0.45, w2 = w * w, back = o.d - o.L / 2 - 1.5;       // (the part that the other car already drove doesn't count, and if it is still far away I'm gone before it comes)
    for (let i = 0; i < a.length; i += 3) for (let j = 0; j < b.length; j += 3) { if (b[j + 2] < back || b[j + 2] - o.d > 12 + 11 * Math.sqrt((a[i + 2] - g.at + c.L + 3) * 0.8)) continue; const dx = a[i] - b[j], dz = a[i + 1] - b[j + 1]; if (dx * dx + dz * dz < w2) return true; } return false;
  }
  // At a crossroads it works like traffic lights: one street has "green", and the whole line of cars there may follow each other.
  // Is the line empty, or was it green long enough? Then the street that waits longest gets green.
  function green(j, now, near) {
    const k = j.green, of = (h) => h.key >> 2;
    if (k) {
      let more = false, others = false; for (const [o, h] of j.wait) if (o.live && !h.full) { if (of(h) === k.id) more = true; else if (o.v < 1) others = true; }
      if (!more) for (const o of near) { const h = o.gates.find((e) => !e.ok); if (h && h.jam === j && of(h) === k.id && !h.full && h.at - o.d - o.L / 2 < 9) { more = true; break; } }
      if (more && !(others && (k.go ? now - k.go > 5 + k.rank * 2 : now - k.t > 12))) return k; j.green = null;
    }
    let best = null, score = -1e9; for (const [o, h] of j.wait) { if (!o.live || h.full) continue; const v = now - h.time + h.rank * 2 + (o.v < 1 ? 2 : 0) - (k && of(h) === k.id ? 50 : 0); if (v > score) { score = v; best = h; } }
    return (j.green = best && { id: of(best), t: now, go: 0, rank: best.rank });
  }
  function ask(c, g, near, now) {
    const j = g.jam; if (!g.time) { g.time = now; j.wait.push([c, g]); }
    if (g.next > now) return false; g.next = now + 0.12 + R() * 0.06; g.full = true;
    // is there room behind the crossroads? Never stop in the middle
    for (const z of c.zebras) if (z.at > g.at + 4 && z.at < g.out + c.L + 1 && z.e.busy > 0) return false;
    for (const o of near) {
      if (o.v > 2) continue; if (ahead(c, o.x, o.z, o.W / 2 + 0.6, g.out - 3, g.out + c.L + o.L / 2 + 2) >= 0) return false;
      if (o.v < 0.5) for (const h of [-0.36, 0.36]) if (ahead(c, o.x + o.sin * o.L * h, o.z + o.cos * o.L * h, o.W / 2 + 0.1, g.at + 0.5, g.out) >= 0) return false;
    }
    g.full = false;
    const mine = (o) => { for (let q = o, i = 0; q && i < 6; i++) { q = q.lead; if (q === c) return true; } return false; };       // is that car waiting behind me? Then it can't go first
    for (const [o, h] of j.inside) if (o !== c && touch(c, g, o, h) && !mine(o)) return false;
    const k = green(j, now, near);
    if (k && k.id !== g.key >> 2) for (const o of near) { const h = o.gates.find((e) => !e.ok); if (h && h.jam === j && h.key >> 2 === k.id && !h.full && h.at - o.d - o.L / 2 < 30 && touch(c, g, o, h)) return false; }       // they have green, and I would drive in their way
    if (k && k.id === g.key >> 2 && !k.go) k.go = now;       // the first car of the line goes: now the others have a few seconds to follow
    g.ok = true; j.inside.push([c, g]); const i = j.wait.findIndex((e) => e[0] === c && e[1] === g); if (i >= 0) j.wait.splice(i, 1); return true;
  }
  function leave(c, g) { for (const l of [g.jam.inside, g.jam.wait]) { const i = l.findIndex((e) => e[0] === c && e[1] === g); if (i >= 0) l.splice(i, 1); } }
  // is this spot on the path of the car, between a and b? gives back how far (or -1)
  function ahead(c, x, z, wide, a, b) {
    let i = c.i; while (i < c.pd.length - 1 && c.pd[i] < a) i++; const w = wide + c.W / 2;
    for (; i < c.pd.length && c.pd[i - 1] < b; i++) { const ax = c.px[i - 1], az = c.pz[i - 1], ux = c.px[i] - ax, uz = c.pz[i] - az, l2 = ux * ux + uz * uz, t = clamp(((x - ax) * ux + (z - az) * uz) / l2, 0, 1), dx = x - ax - ux * t, dz = z - az - uz * t; if (dx * dx + dz * dz < w * w) { const d = c.pd[i - 1] + Math.sqrt(l2) * t; if (d >= a && d <= b) return d; } }
    return -1;
  }

  // ---------- cars never touch ----------
  // Two cars are two boxes. Is there a line between them? Then they don't touch. (m = how many meters must stay free)
  const apart = (a, b, m) => {
    const dx = b.x - a.x, dz = b.z - a.z, k = Math.abs(a.sin * b.sin + a.cos * b.cos), q = Math.abs(a.sin * b.cos - a.cos * b.sin), al = a.L / 2, aw = a.W / 2, bl = b.L / 2, bw = b.W / 2;
    return Math.abs(dx * a.sin + dz * a.cos) > al + bl * k + bw * q + m || Math.abs(dx * a.cos - dz * a.sin) > aw + bl * q + bw * k + m || Math.abs(dx * b.sin + dz * b.cos) > bl + al * k + aw * q + m || Math.abs(dx * b.cos - dz * b.sin) > bw + al * q + aw * k + m;
  };
  const close2 = (a, b, far) => { const dx = a.x - b.x, dz = a.z - b.z, l = (a.L + b.L) / 2 + 1 + far; return dx * dx + dz * dz < l * l && Math.abs(a.y - b.y) < 1.3; };
  const GAP = 0.5, clash = (c, l, m) => { for (const o of l) if (close2(c, o, 0) && !apart(c, o, m)) return o; return null; };
  // Drive this far (or back), but only if the new spot is free. Gives back the car that is in the way.
  function roll(c, go, near) {
    const d = c.d, was = clash(c, near, GAP * 0.5), far = was ? Math.hypot(was.x - c.x, was.z - c.z) : 0; c.d += go; place(c); const o = clash(c, near, GAP * 0.5);
    if (!o || (o === was && Math.hypot(o.x - c.x, o.z - c.z) > far)) return null; c.d = d; place(c); return o;
  }
  function roomBehind(c) { const d = c.d, l = CARS.filter((o) => o !== c && o.live && Math.abs(o.x - c.x) < 24 && Math.abs(o.z - c.z) < 24); let m = 0; while (m < 5.5 && c.d - 0.5 - c.L * 0.35 > c.pd[0]) { c.d -= 0.5; place(c); if (clash(c, l, GAP)) break; m += 0.5; } c.d = d; place(c); return m; }
  // my own box, some meters further on my path: is another car there? Gives back how far I can drive
  const me2 = { x: 0, y: 0, z: 0, L: 0, W: 0, sin: 0, cos: 1 };
  function freeWay(c, o, far) {
    if (!close2(c, o, far)) return far; const q = c.L * 0.3; me2.L = c.L; me2.W = c.W; me2.y = c.y;
    for (let s = 0.6; s < far; s += 0.6) { where(c, c.d + s - q); const bx = at.x, bz = at.z; where(c, c.d + s + q); const dx = at.x - bx, dz = at.z - bz, l = Math.hypot(dx, dz) || 1; me2.x = (at.x + bx) / 2; me2.z = (at.z + bz) / 2; me2.sin = dx / l; me2.cos = dz / l; if (!apart(me2, o, GAP)) return s - 0.6; } return far;
  }

  // ---------- driving ----------
  const grid = new Map(); let clock = 0;
  function drive(dt, p, reach, me) {
    clock += dt; grid.clear(); const live = []; for (const c of CARS) if (c.live) { if (Math.hypot(c.x - p.x, c.z - p.z) > reach + 120) { forget(c); continue; } live.push(c); const k = cellOf(c.x, c.z, 40); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c); }
    const onRoad = PEOPLE.filter((q) => q.live && ((q.zebra && q.go_) || (q.down && !q.fan)));
    for (const c of live) {
      if (c.wreck) { c.v = 0; continue; }
      while (last(c.pd) < c.d + 70) if (!extend(c)) { forget(c); break; } if (!c.live) continue;
      const near = []; { const I = Math.floor(c.x / 40), J = Math.floor(c.z / 40); for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const l = grid.get((i + 40000) * 80000 + j + 40000); if (l) for (const o of l) if (o !== c) near.push(o); } }
      // I blocked somebody: drive back a little, and wait until the other car is gone
      if (c.back > 0) { const go = Math.min(c.back, dt * 1.7); c.back -= go; c.v = 0; if (roll(c, -go, near) || c.d - c.L * 0.35 < c.pd[0]) c.back = 0; c.hold = clock + 2.2; continue; }
      if (clock < c.hold) { c.v = 0; continue; }
      const nose = c.d + c.L / 2, look = Math.min(48, 7 + c.v * 0.7 + c.v * c.v / (2 * BRAKE)); let want = 30, stop = 1e9, who = null, first = 1e9;
      for (const [a, b, v] of c.slow) { if (b < c.d || a > nose + look) continue; want = Math.min(want, a <= nose ? v : Math.sqrt(v * v + 2 * BRAKE * (a - nose))); }
      // other cars on my path
      for (const o of near) {
        const dx = o.x - c.x, dz = o.z - c.z, f = dx * c.sin + dz * c.cos; if (f < (o.sin * c.sin + o.cos * c.cos > 0.5 ? 0 : -3) || dx * dx + dz * dz > (look + o.L) * (look + o.L)) continue;      // (two cars side by side: the one in front goes first)
        if (c.v < 1 && o.v < 1 && dx * dx + dz * dz < 7 && !seen(c.x, c.z, 300)) { c.wait = 99; break; }       // inside another car? Then start again somewhere else, when nobody looks
        if (c.pass === o.id && clock < c.passT) continue;
        const n = o.L > 7 ? 3 : 1, e = o.L * 0.5 - o.W / 2; for (let q = -n; q <= n; q++) { const h = e * q / n, d = ahead(c, o.x + o.sin * h, o.z + o.cos * h, o.W / 2 + 0.12, c.d + 0.6, nose + look); if (d < 0) continue; first = Math.min(first, d); const room = d - o.W / 2 - 1.3 - nose, same = Math.max(0, o.v * (o.sin * c.sin + o.cos * c.cos)), v = Math.sqrt(Math.max(0, same * same + 2 * BRAKE * room)); if (room <= 0.05) { who = o; if (same < 0.5) stop = Math.min(stop, nose); want = Math.min(want, same * (room < -0.4 ? 0.5 : 0.8)); } else if (v < want) { want = v; who = o; } if (same < 0.5 && d - o.W / 2 - 1.3 < stop) { stop = d - o.W / 2 - 1.3; who = o; } }
      }
      // and is my whole car free, also in the bends? (the others could be next to me, or come from the side)
      { const far = Math.min(14, 1.5 + c.v * c.v / (2 * BRAKE) + c.v * 0.35); for (const o of near) { if (o.v > 1 && o.sin * c.sin + o.cos * c.cos > 0.8 && (o.x - c.x) * c.sin + (o.z - c.z) * c.cos < o.L / 2) continue; const d = freeWay(c, o, far); if (d < far && nose + d < stop) { stop = nose + d; who = o; } } }
      for (const q of onRoad) if (Math.abs(q.x - c.x) < 30 && Math.abs(q.z - c.z) < 30) { const d = ahead(c, q.x, q.z, 0.7, c.d + 0.5, nose + look); if (d >= 0) stop = Math.min(stop, d - 1.6); }
      if (me) { const d = ahead(c, me.x, me.z, 0.7, c.d + 0.5, nose + look); if (d >= 0) stop = Math.min(stop, d - 2.2); }         // cars always stop for you!
      // zebras: stop when somebody walks there, or wants to
      for (const z of c.zebras) { const line = z.at - 2.5; if (z.e.busy > 0 && line > nose - 0.6 && line - nose > c.v * c.v / 11 - 0.6) { stop = Math.min(stop, line); break; } }
      // crossroads: ask, and wait at the line until it's your turn
      for (let i = 0; i < c.gates.length; i++) { const g = c.gates[i]; if (g.out < c.d - c.L / 2) { leave(c, g); c.gates.splice(i--, 1); continue; } if (g.ok) continue; if (g.at - nose > look + 4) break; if (i && !c.gates[i - 1].ok) break; if (first < g.at + 1 || !ask(c, g, near, clock)) { stop = Math.min(stop, Math.max(nose, g.at)); break; } }
      const room = stop - nose; if (stop < 1e8) want = Math.min(want, room < 0.15 ? 0 : Math.sqrt(2 * BRAKE * room));
      c.v = Math.max(0, c.v + clamp(want - c.v, -8.5 * dt, 2.5 * dt)); let go = c.v * dt; if (stop < 1e8 && go > Math.max(0, room)) { go = Math.max(0, room); c.v = Math.min(c.v, 1); if (room <= 0.01) c.v = 0; }
      if (c.v < 0.25) c.wait += dt; else c.wait = Math.max(0, c.wait - dt * 2); c.block = c.v < 0.25 ? who : null; c.lead = who; if (!c.placed) { place(c); c.placed = true; } if (go > 0) { const o = roll(c, go, near); if (o) { c.v = 0; c.wait += dt; c.block = c.lead = who = o; } }
      // we wait for each other in a circle? Then the one with the most room behind it drives back
      if (c.wait > 1.6 && c.block && clock > (c.backT || 0)) { const ring = [c]; let q = c.block; while (q && ring.length < 8 && !ring.includes(q)) { ring.push(q); q = q.block; } if (q === c) { let best = null, most = 0.8; for (const e of ring) { if (e.wreck || e.back > 0) { best = null; break; } const m = roomBehind(e); if (m > most) { most = m; best = e; } } if (best) { best.back = Math.min(most, 5); best.hold = 0; } for (const e of ring) e.backT = clock + 4; } }
      if (c.wait > 9 && who && who.wait > 5 && who.sin * c.sin + who.cos * c.cos < 0.6 && clock > (c.passT || 0) + 3) { c.pass = who.id; c.passT = clock + 4; }       // two cars wait for each other: squeeze past
      if (c.wait > 1.5 && who && who.lead === c && who.v < 0.3 && clock > (c.passT || 0) + 3 && (c.x - who.x) * (c.sin + who.sin) + (c.z - who.z) * (c.cos + who.cos) > 0) { c.pass = who.id; c.passT = clock + 4; }       // two lanes become one, and both wait: the one in front goes
      if (c.wait > 24) { const g = c.gates.find((e) => !e.ok); if (g && g.at - nose < 1) { leave(c, g); g.ok = true; g.jam.inside.push([c, g]); } }       // waited much too long at a crossroads: go! (it still stops for cars and people in front of it)
      // totally stuck for a long time? Start again somewhere else, but only when nobody looks
      if (c.wait > 16 && !(me && Math.hypot(me.x - c.x, me.z - c.z) < 12) && (c.wait > 60 || !seen(c.x, c.z, 260))) { forget(c); continue; }
      let up = 0, tip = 0; for (const [a, b, k] of c.decks) if (k && c.d > a - 2 && c.d < b + c.L + 2) { const q = c.L * 0.33, f = map.rise(c.x + c.sin * q, c.z + c.cos * q), e = map.rise(c.x - c.sin * q, c.z - c.cos * q); up = (f + e) / 2; tip = (f - e) / q / 2; break; } const soft = Math.min(1, dt * 11); c.y += (up - c.y) * soft; c.tip += (tip - c.tip) * soft; tidy(c);      // on a bridge: as high as the floor under its wheels, and a bit tilted on the slope
    }
  }

  // ---------- people ----------
  // side: 1 = the sidewalk on the right side of the street, as they walk. Everybody keeps right, so people who meet don't bump.
  const PEOPLE = [], FOLK = PHONE ? 80 : 170, FANS = 64, folks = [], solid = new Map(); let cheer = 0;
  SD.People.load((k) => { SD.People.meshes(k, 40, map.group); folks.push(k); });          // 21 different real people (see people.js)
  const loaded = () => folks.filter((k) => k.ready).length > (PHONE ? 7 : 15);        // (nobody walks around before we can see them, or cars would wait for invisible people)
  const someone = (c) => { const l = folks.filter((k) => k.ready); c.kind = l.length > (PHONE ? 7 : 15) ? l[Math.floor(R() * l.length)] : null; c.pick = l.length; };
  for (let i = 0; i < FOLK; i++) PEOPLE.push({ id: i, live: false, near: false, road: null, s: 0, dir: 1, side: 1, speed: 1.1 + R() * 0.45, v: 0, x: 0, z: 0, y: 0, turn: 0, step: R() * 6, still: 0, seed: 1 + i, size: 0.95 + R() * 0.06, zebra: null, go_: false, tick: i });
  for (let i = 0; i < FANS; i++) { const a = i / FANS * 6.2832 + (R() - 0.5) * 0.03, r = 33.9 + (i % 2) * 1.1 + R() * 0.3; PEOPLE.push({ id: FOLK + i, fan: true, live: true, near: false, x: PADS[0][0] + Math.sin(a) * r, z: PADS[0][1] + Math.cos(a) * r, y: 1.5, turn: a + Math.PI + (R() - 0.5) * 0.5, step: R() * 6, seed: 400 + i, size: 0.95 + R() * 0.06, keen: 0.9 + R() * 0.25 }); }       // your fans on the edge of the first target!
  const inset = (r, start) => { const k = start ? 'inA' : 'inB'; if (r[k] === undefined) { let w = 0; for (const q of corners.get(start ? r.a : r.b)) if (q !== r && q.kind < 6) w = Math.max(w, q.W / 2 + 1.5); r[k] = w; } return r[k]; };       // where does the sidewalk end, because another road is there?
  const walkable = (r) => r.kind > 0 && (r.kind < 6 ? r.L > 11 : r.L - inset(r, true) - inset(r, false) > 2), beside = (r, side) => (r.kind < 6 ? r.W / 2 + (side > 0 ? 1.5 : 0.9) : r.kind === 6 ? (side > 0 ? Math.min(1.3, r.W * 0.3) : 0.45) : 0.35);
  // is there a sidewalk on this side? (1 = right, seen from the start of the street). Not if another road is there
  function free(r, side) {
    const k = side > 0 ? 'freeR' : 'freeL'; if (r[k] !== undefined) return r[k]; if (r.kind > 5) return (r[k] = true); const pts = [0.5, 0.2, 0.35, 0.65, 0.8].map((q) => { const o = along(r, r.L * q), w = (r.W / 2 + 1.2) * side; return [o.x - o.dz * w, o.z + o.dx * w]; }), I = Math.floor(pts[0][0] / TILE), J = Math.floor(pts[0][1] / TILE); let bad = 0;
    for (const [x, z] of pts) { let hit = false; for (let i = I - 1; i <= I + 1 && !hit; i++) for (let j = J - 1; j <= J + 1 && !hit; j++) { const t = tiles.get(i * 1000 + j); if (t) for (const q of t.roads) { if (q === r || q.kind > 5 || x < q.x0 - q.W / 2 || x > q.x1 + q.W / 2 || z < q.z0 - q.W / 2 || z > q.z1 + q.W / 2) continue; const p = q.p; for (let n = 3; n < q.n * 3 && !hit; n += 3) { const ux = p[n] - p[n - 3], uz = p[n + 1] - p[n - 2], l2 = ux * ux + uz * uz || 1, e = clamp(((x - p[n - 3]) * ux + (z - p[n - 2]) * uz) / l2, 0, 1); if (Math.hypot(x - p[n - 3] - ux * e, z - p[n - 2] - uz * e) < q.W / 2 + 0.2) hit = true; } if (hit) break; } } if (hit) bad++; } return (r[k] = bad < 1);
  }
  // the corner: which street is next to this one, if you stay on the sidewalk? And where is the corner?
  function corner(c) {
    const r = c.road, k = c.dir > 0 ? r.b : r.a, e = along(r, c.dir > 0 ? r.L : 0), ix = e.dx * c.dir, iz = e.dz * c.dir, nx = e.x, nz = e.z; let best = null, turn = 9;
    for (const q of corners.get(k)) for (const d of [1, -1]) { if ((d > 0 ? q.a : q.b) !== k || (q === r && d === -c.dir) || q.kind === 0) continue; const o = along(q, d > 0 ? 0 : q.L), ox = o.dx * d, oz = o.dz * d; let a = Math.atan2(-(ix * oz - iz * ox) * -1, ix * ox + iz * oz) * -c.side; if (a <= -3.1415) a += 6.2832; if (a < turn) { turn = a; best = [q, d, ox, oz]; } }       // the sharpest turn to my own side
    if (!best || !walkable(best[0]) || !free(best[0], best[1] * c.side)) return null; const [q, d, ox, oz] = best, w1 = beside(r, c.side) * c.side, w2 = beside(q, c.side) * c.side, ax = nx - iz * w1, az = nz + ix * w1, bx = nx - oz * w2, bz = nz + ox * w2, cr = ix * oz - iz * ox; let t1 = 0, t2 = 0, x = (ax + bx) / 2, z = (az + bz) / 2;
    if (Math.abs(cr) > 0.3) { t1 = ((bx - ax) * oz - (bz - az) * ox) / cr; t2 = ((bx - ax) * iz - (bz - az) * ix) / cr; if (Math.abs(t1) < 16 && Math.abs(t2) < 16) { x = ax + ix * t1; z = az + iz * t1; } else t1 = t2 = 0; } return { road: q, dir: d, x, z, end: r.L + Math.min(0, t1), start: clamp(t2, 0, q.L * 0.9) };
  }
  function begin(c, r, dir, s) { c.road = r; c.dir = dir; c.s = s; c.next = null; c.turnAt = null; c.zs = null; for (const e of r.zebras || []) { const q = dir > 0 ? e.s : r.L - e.s; if (q > s + 0.5 && R() < 0.5 && free(r, -c.side * dir) && (c.zs === null || q < c.zs.s)) c.zs = { s: q, e }; } }
  // look 2 meters ahead: is there a tree, a lamp or a wall on my line? Then choose a line next to it. (shift = how far away from my normal line, + is away from the road)
  const LINES = [0, 0.45, -0.4, 0.9, -0.75, 1.4, 1.9, -1.1];
  function look(c) {
    const r = c.road, low = r.kind < 6 ? 0.42 - (beside(r, c.side) - r.W / 2) : -1.6, things = []; for (const d of [0.5, 1.3, 2.1]) {
      const o = along(r, clamp(c.dir > 0 ? c.s + d : r.L - c.s - d, 0, r.L)), tx = o.dx * c.dir, tz = o.dz * c.dir, ox = -tz * c.side, oz = tx * c.side, w = beside(r, c.side), x = o.x + ox * w, z = o.z + oz * w, I = Math.floor(x / 2), J = Math.floor(z / 2);
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const l = solid.get((i + 40000) * 80000 + j + 40000); if (l) for (let q = 0; q < l.length; q += 3) { const a = l[q] - x, b = l[q + 1] - z; if (Math.abs(a * tx + b * tz) < 0.75) things.push(a * ox + b * oz, l[q + 2] + 0.36); } }
      if (d === 1.3) { c.probe = [x, z, ox, oz]; }
    }
    const give = clock2 < (c.give || 0) ? 0.45 * c.side : 0, ok = (v) => { if (v < low) return false; for (let q = 0; q < things.length; q += 2) if (Math.abs(things[q] - v) < things[q + 1]) return false; if (!r.deck) { const [x, z, ox, oz] = c.probe; if (inWall(x + ox * v, z + oz * v)) return false; } return true; };
    if (c.line && !give && (things.length || (c.tick & 31)) && ok(c.line)) return; for (const v of LINES) if (ok(v + give)) { c.line = v + give; return; } c.line = 0;
  }
  function spot(c, s) { const r = c.road, o = along(r, clamp(c.dir > 0 ? s : r.L - s, 0, r.L)), w = (beside(r, c.side) + (c.shift || 0)) * c.side; at.x = o.x - o.dz * c.dir * w; at.z = o.z + o.dx * c.dir * w; return at; }
  const tiny = (r) => r.L - inset(r, true) - inset(r, false) < 12;       // walking up and down a very short path looks silly
  const inWall = (x, z) => { const q = SD.World.wallAt({ x, y: 0.1, z }); return q && q.push > 0.5 ? q : null; };
  function spawnWalker(c, p, min, max) {
    for (let tries = 0; tries < 10; tries++) {
      const a = R() * 6.2832, q = min + (max - min) * R(), t = tiles.get(Math.floor((p.x + Math.sin(a) * q) / TILE) * 1000 + Math.floor((p.z + Math.cos(a) * q) / TILE)); if (!t || !t.roads.length) continue; const r = t.roads[Math.floor(R() * t.roads.length)]; if (!walkable(r) || tiny(r)) continue;
      const dir = R() < 0.5 ? 1 : -1; c.side = R() < 0.5 ? 1 : -1; if (!free(r, c.side * dir)) c.side = -c.side; if (!free(r, c.side * dir)) continue; const i0 = inset(r, dir > 0), i1 = inset(r, dir < 0); begin(c, r, dir, i0 + R() * Math.max(0.1, r.L - i0 - i1)); const g = spot(c, c.s), x = g.x, z = g.z, l = Math.hypot(x - p.x, z - p.z); if (l < min || l > max || (min > 20 && seen(x, z, 150)) || (!r.deck && inWall(x, z)) || PEOPLE.some((o) => o.live && Math.abs(o.x - x) < 1.4 && Math.abs(o.z - z) < 1.4)) continue;
      c.x = x; c.z = z; const o = along(r, c.dir > 0 ? c.s : r.L - c.s); c.turn = Math.atan2(o.dx * c.dir, o.dz * c.dir); c.y = r.up ? map.rise(x, z) : 0; c.zebra = null; c.go_ = false; c.v = c.speed; c.still = 0; c.live = true; return true;
    }
    return false;
  }
  function gone(c) { c.live = false; c.kind = null; c.down = null; if (c.zebra) { if (c.asked) c.zebra.busy--; c.zebra = null; c.go_ = false; } }
  // is it safe to step on the zebra? Wait until the cars stand still, or are far away
  function safe(e) { for (const c of CARS) { if (!c.live) continue; const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz); if (d > 45) continue; const f = dx * c.sin + dz * c.cos, side = Math.abs(dx * c.cos - dz * c.sin); if (Math.abs(f) < c.L / 2 + (c.v > 0.2 ? 2.2 : c.wait > 3 ? 0.4 : 1.2) && side < e.W / 2 + 1) return false; if (f > 0 && side < e.W / 2 + 3 && c.v > 1 && f - c.L / 2 - 2 < c.v * 1.1 + c.v * c.v / 7) return false; } return true; }
  const crowd = new Map(); let clock2 = 0;
  // somebody falls out of the sky, on top of these people
  function hit(x, z, y, size) {
    let n = 0; for (const c of PEOPLE) { if (!c.live || !c.kind || c.down || Math.abs(c.y - y) > 2.6) continue; const dx = c.x - x, dz = c.z - z; if (Math.hypot(dx, dz) > size) continue; n++; c.down = { t: 0, a: Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : c.turn + Math.PI }; c.v = 0; if (c.zebra) { if (c.asked) c.zebra.busy--; c.zebra = null; c.go_ = false; c.asked = false; } } return n;
  }
  function stroll(dt, p, reach, me) {
    clock2 += dt; crowd.clear(); for (const c of PEOPLE) { c.near = Math.hypot(c.x - p.x, c.z - p.z) < reach; if (c.live && c.near) { const k = cellOf(c.x, c.z, 2); let l = crowd.get(k); if (!l) crowd.set(k, l = []); l.push(c); } }
    for (const c of PEOPLE) {
      const far = Math.hypot(c.x - p.x, c.z - p.z); if (c.down) c.down.t += dt; if (c.fan) { if (!c.live) continue; if (!c.kind || (c.pick < 9 && far > 250)) someone(c); if (!c.down) c.step += dt * c.keen; continue; } if (!c.live) { c.kind = null; continue; } if (!c.kind) someone(c); if (far > reach + 30) { gone(c); continue; } if (c.down) { c.v = 0; c.still = 1; continue; }
      // where do I want to go?
      const r = c.road; let gx, gz, fast = c.speed, kerb = false;
      if (c.zebra) {          // on my way to the other side
        const e = c.zebra; if (e.busy > 0 && clock - e.from > 7) e.rest = clock + 6;         // (many people already crossed: now it's the turn of the cars)
        const out = c.side * (e.road.W / 2 + 0.55), L = c.side * 0.7, side = c.go_ ? -out : out; gx = e.x - c.zd.z * side + c.zd.x * L; gz = e.z + c.zd.x * side + c.zd.z * L; const l = Math.hypot(gx - c.x, gz - c.z);
        if (!c.go_) { kerb = l < 0.5; if (!c.asked && clock > (e.rest || 0)) { c.asked = true; if (e.busy++ === 0) e.from = clock; } if (kerb) { fast = 0; c.look -= dt; if (c.look < 0 && c.asked) { c.look = 0.25; if (safe(e)) c.go_ = true; } } } else { fast = Math.max(1.35, c.speed); if (l < 0.5) { e.busy--; c.zebra = null; c.go_ = false; c.side = -c.side; const s = c.dir > 0 ? e.s : r.L - e.s; begin(c, r, c.dir, s); c.zs = null; } }
      } else {
        if (c.zs && c.s > c.zs.s - 0.6) { const e = c.zs.e, o = along(r, e.s); c.zs = null; c.zebra = e; c.asked = false; c.go_ = false; c.look = 0.2 + R() * 0.4; c.zd = { x: o.dx * c.dir, z: o.dz * c.dir }; gx = c.x; gz = c.z; fast = 0; }
        else {
          if ((c.tick & 3) === 0) look(c); c.shift = (c.shift || 0) + clamp((c.line || 0) - (c.shift || 0), -1.1 * dt, 1.1 * dt);
          if (!c.next) c.next = corner(c) || { back: true, end: r.L - Math.max(0.5, inset(r, c.dir < 0)) };
          if (c.turnAt) { gx = c.turnAt.x; gz = c.turnAt.z; if (Math.hypot(gx - c.x, gz - c.z) < 0.7) { const n = c.turnAt; begin(c, n.road, n.dir, n.start); } }
          else if (c.s >= c.next.end - 0.3) { if (c.next.back) { if (tiny(r) && !seen(c.x, c.z, 70)) { gone(c); continue; } c.side = -c.side; begin(c, r, -c.dir, r.L - c.s); const g = spot(c, c.s + 1); gx = g.x; gz = g.z; } else { c.turnAt = c.next; gx = c.next.x; gz = c.next.z; } }
          else { const g = spot(c, Math.min(c.s + 1.1, Math.max(c.next.end, 0.1))); gx = g.x; gz = g.z; }
        }
      }
      let dx = gx - c.x, dz = gz - c.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let sx = 0, sz = 0, slow = 1; const fx = Math.sin(c.turn), fz = Math.cos(c.turn), rx = -fz, rz = fx;
      // other people: walk around them, or a bit slower behind them
      const through = clock2 < (c.through || 0), I = Math.floor(c.x / 2), J = Math.floor(c.z / 2), dodge = (x, z, size, vx, vz, hard) => {
        const ax = x - c.x, az = z - c.z, d = Math.hypot(ax, az) || 0.01, f = ax * fx + az * fz, w = ax * rx + az * rz; if (d < size) { const k = (size - d) * hard / d; sx -= ax * k; sz -= az * k; } if (f < 0 || f > 1.9 || Math.abs(w) > size + 0.12 || kerb) return;
        if (vx * fx + vz * fz > 0.3) slow = Math.min(slow, clamp((f - size) / 0.8, 0, 1) * 0.5 + 0.5 * clamp((vx * fx + vz * fz) / c.speed, 0, 1)); else { if (vx * fx + vz * fz < -0.3) c.give = clock2 + 1.1; const q = (w > 0.02 ? -1 : 1) * (1 - f / 2) * dt * 1.5; sx += rx * q; sz += rz * q; if (f < size + 0.15) slow = Math.min(slow, 0.35); }
      };
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const k = (i + 40000) * 80000 + j + 40000, l2 = crowd.get(k); if (l2) for (const o of l2) if (o !== c && Math.abs(o.y - c.y) < 1) dodge(o.x, o.z, 0.62, o.fan ? 0 : Math.sin(o.turn) * o.v, o.fan ? 0 : Math.cos(o.turn) * o.v, through ? 0.15 : 0.5); const s = solid.get(k); if (s && !through) for (let q = 0; q < s.length; q += 3) dodge(s[q], s[q + 1], s[q + 2] + 0.28, 0, 0, 1); }
      if (me && Math.abs(me.y - c.y) < 1.5) dodge(me.x, me.z, 0.75, 0, 0, 1);
      if (!c.road.deck && !c.zebra && (c.tick & 7) === 0) { const w = inWall(c.x, c.z); if (w) { sx += w.x * (w.push - 0.5); sz += w.z * (w.push - 0.5); } }
      c.v += (fast * slow - c.v) * Math.min(1, dt * 6); const go = Math.min(l, c.v * dt), ox = c.x, oz = c.z; { const q = Math.hypot(sx, sz), m = 1.9 * dt / Math.max(q, 1.9 * dt); c.x += dx * go + sx * m; c.z += dz * go + sz * m; const h = Math.min(1, dt * 5); c.mx = (c.mx || 0) + ((c.x - ox) / dt - (c.mx || 0)) * h; c.mz = (c.mz || 0) + ((c.z - oz) / dt - (c.mz || 0)) * h; }
      if (!c.zebra && !c.turnAt) { const o = along(r, clamp(c.dir > 0 ? c.s : r.L - c.s, 0, r.L)), f = ((c.x - o.x) * o.dx + (c.z - o.z) * o.dz) * c.dir; c.s += Math.max(l < 0.8 ? c.v * dt : 0, Math.min(f, c.speed * 1.6 * dt)); }      // (my place along the street)
      c.tick++; const moved = Math.hypot(c.x - ox, c.z - oz); c.stuck = (kerb || moved > 0.3 * dt) ? Math.max(0, (c.stuck || 0) - dt) : (c.stuck || 0) + dt; if (c.stuck > 1.2) { c.stuck = 0; if (clock2 < (c.through || 0) + 3 && !c.zebra) { if (!seen(c.x, c.z, 70)) { gone(c); continue; } c.turnAt = null; c.side = -c.side; begin(c, r, -c.dir, clamp(r.L - c.s, 0, r.L)); c.through = clock2 + 1.6; } else c.through = clock2 + 1.6; }       // (really stuck? Then squeeze past. Still stuck? Turn around)
      const face = kerb && c.zebra ? Math.atan2(c.zebra.x - c.x, c.zebra.z - c.z) : Math.hypot(c.mx, c.mz) > 0.25 ? Math.atan2(c.mx, c.mz) : c.turn; let q = face - c.turn; q = Math.atan2(Math.sin(q), Math.cos(q)); c.turn += clamp(q * Math.min(1, dt * 6), -4 * dt, 4 * dt);
      c.still += ((c.v < 0.25 ? 1 : 0) - c.still) * Math.min(1, dt * 7); c.step += Math.min(moved, c.v * dt * 1.5) / ((c.kind ? c.kind.walk.far : 1.4) * c.size); c.idle = (c.idle || c.id) + dt; c.y += ((c.road.up ? map.rise(c.x, c.z) : 0) - c.y) * Math.min(1, dt * 9);
    }
  }

  // ---------- drawing ----------
  const ROOM = 90, drivers = {};
  for (const id of TYPES) { const c = SHAPES.cars[id]; drivers[id] = [0, 1, 2].map((l) => { const m = new THREE.InstancedMesh(c.shapes[l], c.paint, ROOM * 2); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 6), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; map.group.add(m); return m; }); }
  // soft dark spots under everything that moves
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; void main() { vec2 q = max(abs(v) - 0.55, 0.0) / 0.45; gl_FragColor = vec4(0.02, 0.025, 0.04, 0.62 * (1.0 - smoothstep(0.0, 1.0, length(q)))); }' }), 620);
  shade.frustumCulled = false; shade.renderOrder = -10; shade.count = 0; map.group.add(shade);
  const lean = (m, i, c) => { const l = Math.hypot(1, c.tip), s = c.tip / l, k = 1 / l, to = m.instanceMatrix.array, o = i * 16; to[o + 4] = -c.sin * s; to[o + 5] = k; to[o + 6] = -c.cos * s; to[o + 8] = c.sin * k; to[o + 9] = s; to[o + 10] = c.cos * k; };      // a car on a slope
  const put = (mesh, i, x, y, z, turn, s) => { const a = Math.sin(turn) * s, b = Math.cos(turn) * s, to = mesh.instanceMatrix.array, o = i * 16; to[o] = b; to[o + 1] = 0; to[o + 2] = -a; to[o + 3] = 0; to[o + 4] = 0; to[o + 5] = s; to[o + 6] = 0; to[o + 7] = 0; to[o + 8] = a; to[o + 9] = 0; to[o + 10] = b; to[o + 11] = 0; to[o + 12] = x; to[o + 13] = y; to[o + 14] = z; to[o + 15] = 1; };
  // somebody who fell over: the same person, but turned until they lie on the ground
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), ax_ = new THREE.Vector3();
  function putDown(mesh, i, c) { const t = Math.min(1, c.down.t / 0.38), a = t * t * Math.PI / 2 - (t < 1 ? 0 : Math.sin(Math.min(1, (c.down.t - 0.38) / 0.3) * Math.PI) * 0.12); mA.makeRotationAxis(ax_.set(Math.cos(c.down.a), 0, -Math.sin(c.down.a)), a); mB.makeRotationY(c.turn).scale(ax_.set(c.size, c.size, c.size)); mA.multiply(mB).setPosition(c.x, c.y + 0.13 * t, c.z); mA.toArray(mesh.instanceMatrix.array, i * 16); }
  function draw(p, carsOn) {
    let shades = 0; const dot = (x, z, turn, w, l, tall) => { if (shades >= 620) return; const a = Math.sin(turn), b = Math.cos(turn), o = shades++ * 16, to = shade.instanceMatrix.array; to[o] = b * w; to[o + 1] = 0; to[o + 2] = -a * w; to[o + 3] = 0; to[o + 4] = 0; to[o + 5] = 1; to[o + 6] = 0; to[o + 7] = 0; to[o + 8] = a * l; to[o + 9] = 0; to[o + 10] = b * l; to[o + 11] = 0; to[o + 12] = x + 0.13 * tall; to[o + 13] = 0.01; to[o + 14] = z - 0.36 * tall; to[o + 15] = 1; };
    for (const id of TYPES) for (const m of drivers[id]) m.count = 0;
    if (carsOn) for (const c of CARS) if (c.live && !c.wreck) { const far = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z), m = drivers[c.type][far < 60 ? 0 : far < 170 ? 1 : 2], i = m.count; if (i >= ROOM * 2) continue; m.count++; put(m, i, c.x, c.y, c.z, c.turn, 1); if (c.tip) lean(m, i, c); m.instanceColor.setXYZ(i, c.color.r, c.color.g, c.color.b); if (far < 420 && c.y < 0.06) { const w = SHAPES.cars[c.type]; dot(c.x, c.z, c.turn, w.W * 1.3, w.L * 1.14, w.style ? 2 : 1.3); } }
    for (const id of TYPES) for (const m of drivers[id]) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; m.instanceColor.updateRange.count = m.count * 3; m.instanceColor.needsUpdate = true; } }
    for (const k of folks) for (const m of k.meshes) m.count = 0;
    if (p.y < 320) for (const c of PEOPLE) if (c.live && c.near && c.kind) {
      const far = Math.hypot(c.x - p.x, p.y - c.y, c.z - p.z), k = c.kind; let l = far < 17 ? 0 : far < 55 ? 1 : 2; if (k.meshes[l].count >= k.meshes[l].room) l++; const m = k.meshes[l]; if (!m || m.count >= m.room) continue;
      const i = m.count++, f = (q, t) => q.row + (t - Math.floor(t)) * q.n; if (c.down) putDown(m, i, c); else put(m, i, c.x, c.y, c.z, c.turn, c.size); if (c.fan && !c.down) m.who.setXYZW(i, f(k.idle, c.step / k.idle.secs), f(k.cheer, c.step / k.cheer.secs), cheer, c.seed); else m.who.setXYZW(i, f(k.walk, c.step), f(k.idle, (c.idle || 0) / k.idle.secs), c.down ? 1 : c.still, c.seed);
      if (l > 1 && c.y < 0.06) dot(c.x, c.z, 0.3, 0.75, 1.1, 1.3);
    }
    for (const k of folks) for (const m of k.meshes) { m.visible = m.count > 0; if (m.flat) { m.flat.visible = m.visible; m.flat.count = m.count; } if (m.count) { m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; m.who.updateRange.count = m.count * 4; m.who.needsUpdate = true; } }
    shade.count = shades; shade.visible = shades > 0; if (shades) { shade.instanceMatrix.updateRange.count = shades * 16; shade.instanceMatrix.needsUpdate = true; }
  }

  // ---------- every frame ----------
  let first = true;
  function update(dt, p, state, near_) {
    if (SD.cam) { const e = SD.cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; eye.x = e[12]; eye.z = e[14]; eye.fx = -e[8] / l; eye.fz = -e[10] / l; eye.on = l > 0.3 && p.y < 120 && !first; }
    const on = p.y < 1100 * near_ && near_ > 0.5, reach = (near_ < 0.7 ? 380 : 620) + p.y * 0.35, ground = state === 'ground', me = (ground || state === 'splat') && p.y < 4 ? p : null, most = near_ > 0.9 ? MOST : MOST >> 1, walkers = p.y < 260 && near_ > 0.7 && loaded(), wide = 210;
    for (let i = 0, tries = first ? MOST : 2; i < MOST && tries; i++) { const c = CARS[i]; if (on && !c.live && i < most) { spawnCar(c, p, first || p.y > 150 ? 25 : Math.min(200, reach * 0.4), reach); tries--; } else if (c.live && (!on || i >= most)) forget(c); }
    for (let i = 0, tries = first ? FOLK : 3; i < FOLK && tries; i++) { const c = PEOPLE[i]; if (walkers && !c.live) { spawnWalker(c, p, first ? 6 : p.y > 90 ? 20 : 45, wide); tries--; } else if (c.live && !walkers) gone(c); }
    if (on || walkers) first = false; let left = Math.min(dt, 0.1);
    if (on || p.y < 320) for (; left > 0.0001; left -= 0.034) { const h = Math.min(left, 0.034); if (on) drive(h, p, reach, me); if (p.y < 320) stroll(h, p, walkers ? wide : 0, me); }
    const landed = ground && Math.hypot(p.x - party[0], p.z - party[1]) < party[2] + 30; cheer += ((landed ? 1 : 0) - cheer) * Math.min(1, dt * 3); draw(p, on);
  }
  // you can't walk through cars and people
  function bump(p, car) {
    let out = null; if (p.y < 2) for (const c of CARS) if (c.live && Math.abs(c.x - p.x) < 8 && Math.abs(c.z - p.z) < 8 && Math.abs(c.y - p.y) < 1.5) out = car(c.x, c.z, c.turn, c.W / 2, c.L / 2) || out;
    if (!out) for (const c of PEOPLE) if (c.live && c.near && c.kind) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < 0.55 && Math.abs(c.y - p.y) < 1.6) { out = { x: dx / (d || 1), z: dz / (d || 1), push: (0.55 - d) * 0.5 }; break; } } return out;
  }
  // which car is right under you?
  function carAt(p) { for (const c of CARS) { if (!c.live || c.wreck) continue; const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 49 || p.y > c.y + SHAPES.cars[c.type].H + 0.3 || p.y < c.y - 1) continue; const a = Math.abs(dx * c.cos - dz * c.sin), b = Math.abs(dx * c.sin + dz * c.cos); if (a < c.W / 2 + 0.3 && b < c.L / 2 + 0.3) return { car: c, type: c.type, x: c.x, y: c.y, z: c.z, turn: c.turn, color: c.color }; } return null; }
  // this car is broken now. It never drives again (until your next jump)
  function wreck(c) { c.wreck = true; c.v = 0; for (const g of c.gates) leave(c, g); c.gates = []; }
  function heal() { for (const c of CARS) if (c.wreck) { c.wreck = false; if (c.live) forget(c); } for (const c of PEOPLE) if (c.down) { if (c.fan) c.down = null; else gone(c); } }
  // your fans wait on the edge of the target where you want to land
  let party = PADS[0];
  function fans(t) {
    const to = t ? [t.x, t.z, t.r, t.y] : [PADS[0][0], PADS[0][1], 36, 1.5]; if (party[0] === to[0] && party[1] === to[1] && party.length > 3) return; party = to; const n = Math.round(FANS * to[2] / PADS[0][2]);
    for (let i = 0; i < FANS; i++) { const c = PEOPLE[FOLK + i], a = i / n * 6.2832 + (R() - 0.5) * 0.03, r = to[2] - 2.5 + (i % 2) * 1.1 + R() * 0.3; c.live = i < n; c.x = to[0] + Math.sin(a) * r; c.z = to[1] + Math.cos(a) * r; c.y = to[3]; c.turn = a + Math.PI + (R() - 0.5) * 0.5; }
  }
  // things that stand on the sidewalk: [x, z, how big]. People walk around them
  const addSolid = (x, z, size) => { const k = cellOf(x, z, 2); let l = solid.get(k); if (!l) solid.set(k, l = []); l.push(x, z, size); }, dropSolid = (x, z) => solid.delete(cellOf(x, z, 2));
  return { update, bump, hit, carAt, wreck, heal, fans, lanes, addSolid, dropSolid, cars: CARS, people: PEOPLE, node, restart() { for (const c of CARS) if (c.live) forget(c); for (let i = 0; i < FOLK; i++) if (PEOPLE[i].live) gone(PEOPLE[i]); first = true; } };
};
