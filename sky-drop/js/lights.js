// ============================================================
//  SKY DROP: TRAFFIC LIGHTS, LIKE IN PARIS
//  Every crossroads with lights has a clock: green, 3 seconds orange, red, and then the other street gets green.
//  While the cars have red, the little green man lets the people cross. And you can press the button!
//  There is nothing to remember for a crossroads: the color comes from the time. So it costs (almost) nothing.
// ============================================================
SD.buildLights = function ({ map, tiles, corners, along, TILE, signals, node, cut }) {
  const now = { t: 0 }, near = new Map(), key = (x, z) => Math.floor(x / 32) * 100000 + Math.floor(z / 32);
  for (let i = 0; i < signals.length; i += 2) { const k = key(signals[i], signals[i + 1]); if (!near.has(k)) near.set(k, []); near.get(k).push(signals[i], signals[i + 1]); }
  const hasLight = (x, z) => { const I = Math.floor(x / 32), J = Math.floor(z / 32); for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const l = near.get(i * 100000 + j); if (l) for (let q = 0; q < l.length; q += 2) if (Math.hypot(l[q] - x, l[q + 1] - z) < 27) return true; } return false; };
  const endOf = (r, k) => { const o = along(r, r.b === k ? r.L : 0); return [o.x, o.z]; };
  // the plan of a crossroads: which streets get green together, and for how long?
  function plan(j) {
    if (!j) return null; if (j.plan !== undefined) return j.plan; j.plan = null; if (!j.ks.some((k) => hasLight(...endOf(corners.get(k)[0], k)))) return null;
    const ks = new Set(j.ks), ways = []; for (const k of j.ks) for (const r of corners.get(k)) { if (!r.cars || r.kind < 1 || (ks.has(r.a) && ks.has(r.b) && r.L <= 13)) continue; for (const dir of [1, -1]) { if ((dir > 0 ? r.b : r.a) !== k) continue; const o = along(r, dir > 0 ? Math.max(0, r.L - 7) : Math.min(r.L, 7)); ways.push({ r, dir, k, comes: dir > 0 ? r.go : r.back, a: Math.atan2(o.dx * dir, o.dz * dir), g: 0 }); } }
    if (ways.filter((w) => w.comes).length < 2) return null; const big = ways.reduce((a, b) => (b.r.W > a.r.W ? b : a)), wide = [5, 5]; let two = false;
    for (const w of ways) { w.g = Math.abs(Math.cos(w.a - big.a)) > 0.72 ? 0 : 1; wide[w.g] = Math.max(wide[w.g], w.r.W); if (w.g && w.comes) two = true; }
    const time = (w, least) => Math.min(24, Math.max(least, w / 1.25 + 4)), g0 = time(wide[1], 12), g1 = two ? time(wide[0], 9) : Math.min(20, wide[0] / 1.25 + 3);      // (long enough to walk over the other street)
    const way = new Map(); for (const w of ways) way.set(w.r.id * 2 + (w.dir > 0 ? 1 : 0), w);
    return (j.plan = { way, g0, g1, two, T: g0 + g1 + 10, off: (j.ks[0] % 977) / 977 * (g0 + g1 + 10) });
  }
  // the light of one street: the color, and how many seconds until it changes (or until green, when it's red)
  const out = { color: 'green', left: 0, since: 0 };
  function look(p, g) {
    const t = (now.t + p.off) % p.T, from = g ? p.g0 + 5 : 0, green = g ? p.g1 : p.g0, s = (t - from + p.T) % p.T; if (g && !p.two) { out.color = 'red'; out.since = 99; out.left = 99; return out; }
    if (s < green) { out.color = 'green'; out.left = green - s; out.since = s; } else if (s < green + 3) { out.color = 'orange'; out.left = green + 3 - s; out.since = s - green; } else { out.color = 'red'; out.left = p.T - s; out.since = s - green - 3; } return out;
  }
  const wayOf = (r, dir) => { const n = node(dir > 0 ? r.b : r.a), p = n && plan(n.jam); return p ? [p, p.way.get(r.id * 2 + (dir > 0 ? 1 : 0))] : null; };
  // must this car stop? (orange: only if it still can)
  function red(g, room, v) { const p = plan(g.jam); if (!p) return false; const w = p.way.get(g.key >> 2); if (!w) return false; const l = look(p, w.g); if (l.color === 'green') return room > 10 && l.left < room / Math.max(3, v); return l.color === 'red' ? true : room > v * v / 11; }
  // the light for people at a zebra: null = there is no light here
  function zebra(e) { if (e.lit === undefined) { const r = e.road, last = e.s > r.L / 2, w = (last ? r.L - e.s : e.s) < 24 ? wayOf(r, last ? 1 : -1) : null; e.lit = w && w[1] ? { p: w[0], g: w[1].g, W: r.W } : null; } return e.lit; }
  function walk(e) { const l = zebra(e); if (!l) return null; const s = look(l.p, l.g); return s.color === 'red' && s.since > 0.8 && s.left > l.W / 1.25 + 1; }
  // somebody presses the button: the cars get orange soon
  function press(post) { const l = look(post.p, post.g); if (l.color === 'green' && l.left > 1.5) { post.p.off += l.left - 1.5; return 'soon'; } return l.color === 'red' ? (l.since > 0.8 && l.left > post.W / 1.25 + 1 ? 'go' : 'wait') : 'soon'; }

  // ---------- where do the lights stand? On the sidewalk, right next to the zebra ----------
  // gives back every post of this square: [what, x, z, which way it looks]
  function posts(t, free) {
    const all = []; for (const r of t.roads) { if (!r.cars || r.kind < 1 || r.kind > 5 || r.deck) continue; for (const dir of [1, -1]) {
      const a = wayOf(r, dir); if (!a || !a[1]) continue; const [p, w] = a; let e = null; for (const z of r.zebras || []) { const d = dir > 0 ? r.L - z.s : z.s; if (d < 24 && d <= r.L * 0.5 && (!e || d < e.d)) e = { z, d }; }
      const back = e ? e.d + 2.3 : cut(dir > 0 ? r.b : r.a, r) + 0.2; if (back > r.L - 1) continue; const o = along(r, dir > 0 ? r.L - back : back), dx = o.dx * dir, dz = o.dz * dir, ox = o.x, oz = o.z; if (!w.comes && !e) continue;
      for (const side of [1, -1]) { let x = 0, z = 0, ok = false; for (const m of [0.45, 0.8, 1.3]) { const q = (r.W / 2 + m) * side; x = ox - dz * q; z = oz + dx * q; if ((ok = free(x, z))) break; } if (!ok) continue; const car = w.comes && (side > 0 || (!(r.go && r.back) && r.W > 7.5)); if (!car && !e) continue; all.push({ x, z, y: 0, car, man: !!e, turn: Math.atan2(-dx, -dz), to: Math.atan2(dz * side, -dx * side), p, g: w.g, W: r.W, e: e && e.z }); }
    } }
    return all;
  }

  // ---------- the lamps that are on ----------
  const GLOW = { red: new THREE.Color(1, 0.03, 0.015), orange: new THREE.Color(1, 0.33, 0.01), green: new THREE.Color(0.02, 0.9, 0.30) }, AT = { red: [3.08, 1.72], orange: [2.82, 1.58], green: [2.56, 1.44] };
  const many = 420, glow = new THREE.InstancedMesh(new THREE.CircleGeometry(0.105, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), many); glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(many * 3), 3);
  const man = (go) => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#060708'; g.fillRect(0, 0, 64, 64); g.strokeStyle = g.fillStyle = go ? '#38ffa0' : '#ff3a26'; g.lineCap = 'round'; g.lineWidth = 7; const l = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }; g.beginPath(); g.arc(go ? 34 : 32, 11, 6, 0, 7); g.fill(); if (go) { l(33, 22, 31, 38); l(31, 38, 41, 47, 42, 58); l(31, 38, 25, 48, 16, 56); l(33, 23, 44, 31); l(33, 23, 21, 30); } else { g.fillRect(25, 19, 14, 22); l(28, 40, 28, 58); l(36, 40, 36, 58); l(22, 23, 22, 38); l(42, 23, 42, 38); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false }); return new THREE.InstancedMesh(new THREE.PlaneGeometry(0.27, 0.27), m, 300); };
  const men = [man(false), man(true)]; for (const m of [glow, ...men]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); map.group.add(m); }
  const set = (m, x, y, z, turn, s, f) => { if (m.count >= m.instanceMatrix.count) return -1; const a = Math.sin(turn), b = Math.cos(turn), i = m.count++, to = m.instanceMatrix.array; to.set([b * s, 0, -a * s, 0, 0, s, 0, 0, a, 0, b, 0, x + a * f, y, z + b * f, 1], i * 16); return i; };
  let tick = 0;
  function update(dt, p, far) {
    now.t += dt; if (tick++ % 5) return; for (const m of [glow, ...men]) m.count = 0;
    if (p.y < far) for (const t of tiles.values()) { if (!t.posts || Math.abs(t.x - p.x) > far + TILE / 2 || Math.abs(t.z - p.z) > far + TILE / 2) continue; for (const q of t.posts) { const d = Math.hypot(q.x - p.x, p.y, q.z - p.z); if (d > far) continue; const l = look(q.p, q.g);
      if (q.car) { const s = Math.max(1, d / 55), i = set(glow, q.x, q.y + AT[l.color][0], q.z, q.turn, s, 0.3); if (i >= 0) glow.setColorAt(i, GLOW[l.color]); if (d < 45) { const k = set(glow, q.x, q.y + AT[l.color][1], q.z, q.turn, 0.42, 0.175); if (k >= 0) glow.setColorAt(k, GLOW[l.color]); } }
      if (q.man && d < 90) { const go = l.color === 'red' && l.since > 0.8 && l.left > q.W / 1.25 + 1; set(men[go ? 1 : 0], q.x, q.y + (go ? 2.23 : 2.55), q.z, q.to, 1, 0.215); } } }
    for (const m of [glow, ...men]) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  }
  // is there a button next to me?
  function button(x, z) { const t = tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)); let best = null, bd = 2.3; if (t && t.posts) for (const q of t.posts) { if (!q.man) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } } return best; }
  return { plan, look, red, zebra, walk, press, posts, update, button, now };
};
