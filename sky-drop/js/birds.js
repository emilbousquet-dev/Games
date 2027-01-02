// ============================================================
//  SKY DROP: BIRDS
//  Geese fly past in a big V, seagulls sail in circles over the water,
//  and pigeons look for crumbs on the ground... until you come too close!
//  The wings have two parts (like your arm: upper arm and lower arm) and flap on the graphics card.
// ============================================================
SD.Birds = (function () {
  const U = SD.U, HD = SD.HD; let seed = 99; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, C = (h) => new THREE.Color(h);

  // ---------- one bird: a round body made of rings, two wings, a tail, two little legs ----------
  function shape(b) {
    const pos = [], col = [], part = [], ix = [], put = (x, y, z, c, p) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); part.push(p); return pos.length / 3 - 1; }, S = 9;
    b.body.forEach(([z, y, rx, ry, top, low], i) => { const a = C(top), d = C(low || top); for (let k = 0; k < S; k++) { const g = k / S * Math.PI * 2, s = Math.sin(g); put(Math.cos(g) * rx, y + s * ry, z, a.clone().lerp(d, U.smooth(0.15, -0.5, s)), 0); } if (i) for (let k = 0; k < S; k++) { const q = (i - 1) * S + k, r = (i - 1) * S + (k + 1) % S; ix.push(q, q + S, r, r, q + S, r + S); } });
    for (const s of [1, -1]) {                     // wings: rows from the body to the tip. [how far out, front edge, back edge, height, colors from front to back]
      let old = null; for (const [x, f, e, y, ...c] of b.wing) { const row = c.map((h, i) => { const t = i / (c.length - 1); return put(x * s, y + Math.sin(t * Math.PI) * 0.018 * b.span, f + (e - f) * t, C(h), 1); }); if (old) for (let i = 0; i < row.length - 1; i++) ix.push(old[i], row[i], old[i + 1], old[i + 1], row[i], row[i + 1]); old = row; }
      const [lx, lz, lh] = b.leg, leg = C(b.legColor), q = [put(lx * s - 0.006, -lh[0], lz, leg, -1), put(lx * s + 0.006, -lh[0], lz, leg, -1), put(lx * s + 0.006, -lh[1], lz + 0.01, leg, -1), put(lx * s - 0.006, -lh[1], lz + 0.01, leg, -1), put(lx * s, -lh[1], lz + 0.05, leg, -1)]; ix.push(q[0], q[1], q[2], q[0], q[2], q[3], q[3], q[2], q[4]);
    }
    const t = b.tail, m = put(0, t.y, t.z0, C(t.c[0]), 0), fan = []; for (let i = 0; i <= 6; i++) { const a = (i / 6 - 0.5) * t.wide; fan.push(put(Math.sin(a) * t.long * 0.75, t.y, t.z0 - Math.cos(a) * t.long * 0.75, C(t.c[1]), 0), put(Math.sin(a) * t.long, t.y - 0.004, t.z0 - Math.cos(a) * t.long, C(t.c[2]), 0)); } for (let i = 0; i < 6; i++) { const k = i * 2; ix.push(m, fan[k], fan[k + 2], fan[k], fan[k + 1], fan[k + 2], fan[k + 2], fan[k + 1], fan[k + 3]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  const KINDS = {
    goose: { span: 0.85, joint: 0.36, leg: [0.05, -0.05, [0.07, 0.12]], legColor: '#2a2622',
      body: [[0.66, 0.085, 0.002, 0.002, '#171513'], [0.60, 0.085, 0.018, 0.014, '#171513'], [0.56, 0.09, 0.03, 0.032, '#1b1917', '#e8e4dc'], [0.50, 0.088, 0.034, 0.036, '#1b1917', '#e8e4dc'], [0.44, 0.075, 0.026, 0.028, '#1b1917'], [0.32, 0.045, 0.027, 0.030, '#1b1917'], [0.23, 0.02, 0.05, 0.052, '#5c4d3d', '#b9ab95'], [0.10, 0, 0.098, 0.09, '#6e5c49', '#cdbfa9'], [-0.08, 0, 0.105, 0.092, '#66543f', '#c9bda9'], [-0.24, 0.012, 0.07, 0.056, '#4b3d2f', '#efece6'], [-0.34, 0.02, 0.02, 0.012, '#1b1917', '#f4f2ee']],
      wing: [[0.07, 0.15, -0.13, 0.04, '#8b7863', '#77654f', '#4a3c2f'], [0.22, 0.19, -0.13, 0.045, '#8f7c67', '#77654f', '#3a2f26'], [0.36, 0.21, -0.11, 0.045, '#8d7a65', '#6b5a47', '#2a231d'], [0.55, 0.15, -0.11, 0.04, '#77654f', '#3b3028', '#1c1815'], [0.72, 0.04, -0.13, 0.035, '#54473a', '#231d19', '#171412'], [0.85, -0.09, -0.16, 0.03, '#2b241e', '#171412', '#171412']], tail: { y: 0.02, z0: -0.30, long: 0.15, wide: 1.1, c: ['#1b1917', '#171513', '#12100f'] } },
    gull: { span: 0.66, joint: 0.25, leg: [0.03, -0.03, [0.05, 0.09]], legColor: '#d9a13a',
      body: [[0.31, 0.022, 0.002, 0.002, '#d63a22'], [0.26, 0.026, 0.010, 0.012, '#ecb91f'], [0.245, 0.03, 0.024, 0.026, '#f4f5f6'], [0.20, 0.032, 0.036, 0.037, '#f6f7f8'], [0.13, 0.018, 0.042, 0.043, '#f4f5f6'], [0.05, 0, 0.060, 0.056, '#c9d0d8', '#ffffff'], [-0.07, 0, 0.060, 0.050, '#aeb7c1', '#ffffff'], [-0.18, 0.008, 0.034, 0.026, '#f0f2f4', '#ffffff'], [-0.25, 0.01, 0.012, 0.007, '#ffffff']],
      wing: [[0.04, 0.085, -0.075, 0.03, '#b9c2cc', '#a7b1bc', '#f4f6f8'], [0.15, 0.115, -0.065, 0.032, '#bac3cd', '#a5afba', '#f4f6f8'], [0.25, 0.135, -0.045, 0.032, '#bcc5ce', '#a5afba', '#eef1f4'], [0.42, 0.085, -0.055, 0.028, '#b4bdc7', '#a0aab5', '#d9dee4'], [0.56, 0.015, -0.070, 0.024, '#7b828a', '#2c2e32', '#1b1c1f'], [0.66, -0.065, -0.095, 0.02, '#1b1c1f', '#141517', '#141517']], tail: { y: 0.01, z0: -0.21, long: 0.11, wide: 1.0, c: ['#ffffff', '#ffffff', '#f2f4f6'] } },
    pigeon: { span: 0.34, joint: 0.13, leg: [0.022, -0.005, [0.035, 0.085]], legColor: '#c2503f',
      body: [[0.172, 0.062, 0.001, 0.001, '#3a3a3e'], [0.150, 0.066, 0.006, 0.006, '#54545a'], [0.145, 0.072, 0.017, 0.018, '#4c5665'], [0.118, 0.078, 0.021, 0.021, '#4a5463'], [0.095, 0.058, 0.021, 0.024, '#3f6b5e', '#5d4a72'], [0.068, 0.026, 0.036, 0.038, '#4a6f6a', '#6b5780'], [0.020, 0.0, 0.052, 0.048, '#8d97a5', '#78828f'], [-0.045, 0.0, 0.048, 0.042, '#9aa4b1', '#808a97'], [-0.100, 0.006, 0.026, 0.020, '#a9b2bd', '#8b95a1'], [-0.130, 0.008, 0.012, 0.007, '#7d8794']],
      wing: [[0.035, 0.050, -0.065, 0.022, '#a3adb9', '#9aa4b0', '#30343b', '#8f99a5', '#353940'], [0.085, 0.066, -0.060, 0.024, '#a5afbb', '#9aa4b0', '#30343b', '#8f99a5', '#353940'], [0.130, 0.074, -0.050, 0.024, '#a3adb9', '#98a2ae', '#868f9b', '#7a838f', '#4a5058'], [0.220, 0.045, -0.050, 0.020, '#8d97a3', '#7f8994', '#6b747f', '#565e68', '#3c4148'], [0.300, -0.005, -0.055, 0.017, '#666f7a', '#565e68', '#484f58', '#3c4148', '#30343a'], [0.340, -0.050, -0.066, 0.015, '#3c4148', '#363a41', '#30343a', '#30343a', '#30343a']], tail: { y: 0.008, z0: -0.105, long: 0.115, wide: 0.75, c: ['#97a1ad', '#87919d', '#2c3036'] } },
  };
  // fly = [where in the flap, how big is the flap, wings up or down while sailing, folded (1 = sitting on the ground)]
  const FLAP = (b) => `if (part > 0.5) { float sd = sign(position.x), x = abs(position.x), root = ${b.wing[0][0].toFixed(3)}, j = ${b.joint.toFixed(3)}, a1 = sin(fly.x) * fly.y * 0.85 + fly.z, a2 = sin(fly.x - 1.05) * fly.y * 0.95 - fly.z * 0.9 - 0.06, i = min(x, j) - root, o = max(0.0, x - j);
      vec3 w = vec3(root + cos(a1) * i + cos(a1 + a2) * o, position.y + sin(a1) * i + sin(a1 + a2) * o, position.z - o * max(0.0, -cos(fly.x)) * fly.y * 0.25);
      vec3 rest = vec3(root * (1.10 - x / ${b.span.toFixed(3)} * 0.75), 0.032 * ${(b.span / 0.34).toFixed(2)} - (position.z - ${b.wing[2][1].toFixed(3)}) * -0.20 - x * 0.06, 0.03 - x * 0.55 + position.z * 0.35); transformed = mix(w, rest, fly.w); transformed.x *= sd; }
    else if (part < -0.5) transformed.y *= mix(0.45, 1.0, fly.w);`;
  const flocks = [], meshes = {};
  function build(scene) {
    for (const [id, n] of [['goose', 30], ['gull', 20], ['pigeon', 60]]) {
      const b = KINDS[id], g = shape(b), fly = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); fly.setUsage(THREE.DynamicDrawUsage); g.setAttribute('fly', fly);
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fly; attribute float part;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = part > 0.5 ? normalize(vec3(-sign(position.x) * sin(sin(fly.x) * fly.y * 0.6 + fly.z), 1.0, normal.z * 0.4)) : normal;').replace('#include <begin_vertex>', 'vec3 transformed = position;\n' + FLAP(b)); }; mat.customProgramCacheKey = () => 'bird' + id;
      const m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.fly = fly; m.receiveShadow = id === 'pigeon'; scene.add(m); meshes[id] = m;
      if (id === 'pigeon') {       // little shadows on the ground
        const s = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { uSun: HD.uSun, cloudy: HD.cloudy }, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, side: THREE.DoubleSide, vertexShader: `attribute vec4 fly; attribute float part; uniform vec3 uSun; varying float k; void main() { vec3 transformed = position;\n${FLAP(b)}\nvec4 w = instanceMatrix * vec4(transformed, 1.0); float y = floor_; float h = max(0.0, w.y - y); w.xz -= uSun.xz / uSun.y * h; w.y = y + 0.02; k = 1.0 - smoothstep(2.0, 12.0, h); gl_Position = projectionMatrix * viewMatrix * w; }`.replace('attribute float part;', 'attribute float part, floor_;'), fragmentShader: 'uniform float cloudy; varying float k; void main() { gl_FragColor = vec4(0.01, 0.015, 0.03, (0.5 * k) * (1.0 - 0.75 * cloudy)); }' }), n);
        s.instanceMatrix = m.instanceMatrix; s.frustumCulled = false; s.count = 0; s.renderOrder = 0.6; const fl = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('floor_', fl); m.low = fl; m.flat = s; scene.add(s);
      }
    }
  }

  // ---------- where do they live? ----------
  const floorAt = (x, z, y) => SD.World.floorAt(x, z, y), dry = (x, z, y) => { const f = floorAt(x, z, y + 1); if (f.water || Math.abs(f.y - y) > 1.2) return false; for (const [i, j] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) { const g = floorAt(x + i, z + j, y + 1); if (g.water || Math.abs(g.y - f.y) > 0.9) return false; } return !SD.World.bump(new THREE.Vector3(x, f.y + 0.1, z)); };
  // Birds never fly into a building. hit = is there a wall here? over = the lowest free height here (1e9 = no way)
  const hit = (x, y, z, m) => SD.World.inWall(x, y, z, m), over = (x, z, y, most) => { for (let h = y; h < y + most; h += 3) if (!hit(x, h, z, 2)) return h; return 1e9; };
  const free = (x, z, y, rs, hs) => { for (const q of rs) for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; for (const h of hs) if (hit(x + Math.cos(a) * q, y + h, z + Math.sin(a) * q, 4)) return false; } return true; };
  const lift = (x, z, y, rs, hs) => { for (let i = 0; i < 90; i++, y += 6) if (free(x, z, y, rs, hs)) return y; return y; };
  // the pigeons look around first: how much room is there, and how high do they have to be to fly a round over the roofs?
  function scout(f) {
    f.room = 30; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; for (let d = 4; d < f.room; d += 2.5) if (hit(f.x + Math.cos(a) * d, f.y + 4, f.z + Math.sin(a) * d, 1) || hit(f.x + Math.cos(a) * d, f.y + 11, f.z + Math.sin(a) * d, 1)) { f.room = d; break; } }
    let best = null; for (const k of [1, 0.7, 0.45]) { let top = f.y + 9; for (let i = 0; i < 20 && top < 1e8; i++) for (const q of [15, 20, 25]) { const a = i / 20 * 6.2832; top = Math.max(top, over(f.x + Math.cos(a) * q * k, f.z + Math.sin(a) * q * k, top, 45)); } const cost = top + (1 - k) * 14; if (!best || cost < best.cost) best = { k, top, cost }; }
    f.k = best.k; f.high = best.top > 1e8 ? f.y + 9 : best.top; f.tight = best.top > 1e8; f.up = Math.max(2.5, Math.min(9, f.room - 3));
  }
  function home(f, x, z, y, near, far, yaw, wide) {      // find a free spot on the ground
    for (let i = 0; i < 30; i++) { const a = yaw + (R() - 0.5) * wide, d = near + R() * (far - near), hx = x + Math.sin(a) * d, hz = z + Math.cos(a) * d; if (!dry(hx, hz, y)) continue; f.x = hx; f.z = hz; f.y = floorAt(hx, hz, y + 1).y; f.state = 'sit'; f.time = 0; scout(f); if (f.room < (i < 20 ? 9 : 6)) continue; f.wide = Math.min(3.6, f.room - 2.5); for (const b of f.list) sit(f, b); return true; } return false;
  }
  function sit(f, b) { const a = R() * 6.3, d = Math.sqrt(R()) * f.wide; b.hx = f.x + Math.cos(a) * d; b.hz = f.z + Math.sin(a) * d; b.x = b.hx; b.z = b.hz; b.y = f.y; b.yaw = R() * 6.3; b.fold = 1; b.wait = R() * 2; b.go = 0; b.up = false; b.vx = b.vy = b.vz = 0; b.pitch = b.roll = 0; }
  const group = (kind, n, more) => { const f = { kind, list: Array.from({ length: n }, (_, i) => ({ i, s: R(), t: R() * 6.3, size: 0.94 + R() * 0.12 })), on: false, ...more }; flocks.push(f); return f; };
  const vees = [group('goose', 15, { type: 'v' }), group('goose', 11, { type: 'v' })], gulls = [group('gull', 9, { type: 'sail' }), group('gull', 7, { type: 'sail' })], pigeons = [0, 1, 2, 3].map((i) => group('pigeon', 12 + (i % 2) * 3, { type: 'crumbs', state: 'sit' }));
  function reset(t) {
    const e = t.exit, fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), sx = -fz, sz = fx, map = SD.World.map;
    // One V flies in front of the plane, the same way as you. The other one makes a big circle next to the rings.
    // (Birds always fly in the direction of their beak: a goose can't fly sideways!)
    const P = SD.Player.plane.pos, go = Math.hypot(e.x - P.x, e.z - P.z) || 300; Object.assign(vees[0], { on: true, R: 0, x: e.x - fx * (go - 105) + sx * 34, y: e.y - 13, z: e.z - fz * (go - 105) + sz * 34, yaw: e.yaw, v: 55 });
    const r = t.rings[Math.min(6, t.rings.length - 1)].pos; Object.assign(vees[1], { on: true, R: 130, cx: r.x + sx * 175, y: r.y - 12, cz: r.z + sz * 175, a: Math.atan2(-sz, -sx) - 1.1, x: r.x, z: r.z, yaw: 0, v: 17 }); vees[1].y = lift(vees[1].cx, vees[1].cz, vees[1].y, [113, 130, 147], [-5, 5]);
    // seagulls over the water, close to where you land
    const wet = []; for (let i = 0; i < 90; i++) { const a = i * 2.4, d = 60 + i * 9, x = t.x - fx * 120 + Math.cos(a) * d, z = t.z - fz * 120 + Math.sin(a) * d; if (map.floor(x, z).water) wet.push([x, z]); } gulls.forEach((g, i) => { const w = wet[i * 5] || wet[0]; g.on = true; g.x = w ? w[0] : t.x + (i ? 90 : -70); g.z = w ? w[1] : t.z + (i ? -60 : 80); g.y = lift(g.x, g.z, Math.max(0, map.floor(g.x, g.z).y) + 26 + i * 22, [12, 24, 36, 49], [-8, 5, 19]); });
    pigeons.forEach((f, i) => { f.on = home(f, t.x, t.z, t.y, t.r + 6, t.r + (i < 2 ? 14 : 45), e.yaw + Math.PI * (i < 2 ? 1 : i / 2), i < 2 ? 1.6 : 3) || home(f, t.x, t.z, t.y, t.r + 4, t.r + 90, 0, 6.3); });
  }

  const ob = new THREE.Object3D(); ob.rotation.order = 'YXZ'; let meal = 0;
  function put(kind, b, x, y, z, yaw, pitch, roll, size, phase, amp, hold, fold, low) { const m = meshes[kind], i = m.count; if (i >= m.fly.count) return; m.count++; ob.position.set(x, y, z); ob.rotation.set(pitch, yaw, roll); ob.scale.setScalar(size); ob.updateMatrix(); m.setMatrixAt(i, ob.matrix); m.fly.setXYZW(i, phase, amp, hold, fold); if (m.low) m.low.setX(i, low); }
  const turnTo = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + U.clamp(d, -k, k); };
  function update(dt, time, p, state, speed) {
    for (const id in meshes) meshes[id].count = 0;
    for (const f of flocks) {
      if (!f.on) continue; const far = Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z);
      if (f.type === 'v') {
        if (f.R) { f.a += f.v / f.R * dt; f.x = f.cx + Math.cos(f.a) * f.R; f.z = f.cz + Math.sin(f.a) * f.R; } else { f.v = U.damp(f.v, state === 'plane' ? 55 : 22, 0.8, dt); f.x += Math.sin(f.yaw) * f.v * dt; f.z += Math.cos(f.yaw) * f.v * dt; } if (far > 1600) continue;
        for (const b of f.list) {
          const row = Math.ceil(b.i / 2), s = b.i % 2 ? 1 : -1, back = row * 2.5 + Math.sin(time * 0.5 + b.t) * 0.35, side = s * row * 2.3 + Math.sin(time * 0.37 + b.t * 2) * 0.3, ph = time * 15 - row * 0.7 + b.s * 0.9, y = f.y + Math.sin(time * 0.6 + b.t) * 0.35 - Math.cos(ph) * 0.05; let x, z, yaw = f.yaw, lean = Math.sin(time * 0.8 + b.t) * 0.06;
          if (f.R) { const a = f.a - back / f.R; x = f.cx + Math.cos(a) * (f.R + side); z = f.cz + Math.sin(a) * (f.R + side); yaw = Math.atan2(-Math.sin(a), Math.cos(a)); lean += 0.2; }      // on the circle every bird looks where it goes
          else { const cs = Math.cos(yaw), sn = Math.sin(yaw); x = f.x - sn * back + cs * side; z = f.z - cs * back - sn * side; }
          put('goose', b, x, y, z, yaw, -0.03, lean, 1.55 * b.size, ph, 0.62, 0.10, 0, 0);
        }
      } else if (f.type === 'sail') {
        if (far > 900) continue;
        for (const b of f.list) { const r = 14 + b.s * 34, v = 8.5 + b.s * 2, w = b.i % 3 ? 1 : -1, a = b.t + time * v / r * w, flap = U.smooth(0.25, 0.7, Math.sin(time * 0.55 + b.t * 3)), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r * 0.8, y = f.y + Math.sin(time * 0.23 + b.t) * 8 + b.s * 10; put('gull', b, x, y, z, Math.atan2(-Math.sin(a) * w, Math.cos(a) * w * 0.8), -0.04 - Math.cos(time * 0.23 + b.t) * 0.12, w * 0.38, 1.3 * b.size, time * 10 + b.t, 0.05 + flap * 0.55, 0.13, 0, 0); }
      } else crumbs(f, dt, time, p, state, speed, far);
    }
    for (const id in meshes) { const m = meshes[id]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.fly.needsUpdate = m.visible; if (m.flat) { m.flat.count = m.count; m.flat.visible = m.visible; m.low.needsUpdate = true; } }
  }
  function crumbs(f, dt, time, p, state, speed, far) {
    const walking = state === 'ground'; f.time += dt;
    if (walking && far > 170 && Math.abs(p.y - f.y) < 60) { home(f, p.x, p.z, p.y, 40, 85, Math.atan2(p.x - f.x, p.z - f.z), 2.4); return; }      // you went for a walk: find a new place in front of you
    if (far > 260) return; const close = Math.hypot(p.x - f.x, p.z - f.z), scary = state !== 'plane' && close < 9 + Math.min(14, speed * 0.55) && p.y - f.y < 16;
    if (f.state === 'sit' && scary) { f.state = 'fly'; f.time = 0; f.turn = R() < 0.5 ? 1 : -1; SD.Sound.wings(U.clamp(1.1 - far / 40, 0.15, 1)); for (const b of f.list) { b.wait = R() * 0.35; b.up = false; b.air = 0; } }
    if (f.state === 'fly' && f.time > 11 && close > 24) { f.state = 'land'; f.time = 0; } if (f.state === 'land') { if (close < 12) { f.state = 'fly'; f.time = 4; } else if (f.list.every((b) => !b.up)) f.state = 'sit'; }
    for (const b of f.list) {
      let amp = 0, peck = 0;
      if (!b.up && f.state === 'fly' && (b.wait -= dt) < 0) { b.up = true; const a = Math.atan2(b.x - p.x, b.z - p.z) + (R() - 0.5) * 1.5; b.vx = Math.sin(a) * 4; b.vz = Math.cos(a) * 4; b.vy = 4 + R() * 2; }
      if (b.up) {
        b.air += dt; let tx, ty, tz; const home_ = f.state === 'land'; const low = b.y < f.high - 1.5, slow = low && f.high > f.y + 10; let fast = 11; if (home_) { tx = b.hx; tz = b.hz; const d = Math.hypot(tx - b.x, tz - b.z); ty = f.y + Math.min(14, d * 0.45); if (d > f.up + 1 && f.high > f.y + 10) ty = Math.max(ty, f.high); if (d < 0.7 && b.y < f.y + 0.5) { b.up = false; b.x = b.hx; b.z = b.hz; b.y = f.y; b.pitch = b.roll = 0; b.wait = R() * 2; b.go = 0; } }
        else { const a = f.time * (slow || f.tight ? 1.5 : 0.75) * f.turn + b.s * (slow ? 6 : 1.6), r = slow || f.tight ? f.up * (0.5 + b.s * 0.5) : (15 + b.s * 9) * f.k; tx = f.x + Math.cos(a) * r; tz = f.z + Math.sin(a) * r; ty = slow ? f.high + 5 : f.high + 1 + b.s * 7 + Math.sin(a * 2); if (slow || f.tight) fast = 7; }      // between houses: first up in a small circle, then over the roofs
        if (b.up) {
          const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz) + 0.01, v = home_ ? Math.min(10, 1.6 + d * 0.9) : fast, k = Math.min(1, dt * (home_ ? 3.2 : fast < 9 ? 4.5 : 2)), ox = b.x, oz = b.z; b.vx += (dx / d * v - b.vx) * k; b.vy += (dy / d * v - b.vy) * k; b.vz += (dz / d * v - b.vz) * k; b.x += b.vx * dt; b.y = Math.max(f.y, b.y + b.vy * dt); b.z += b.vz * dt;
          const q = 0.35; if (hit(b.x + b.vx * q, b.y + b.vy * q, b.z + b.vz * q, 0.5)) { b.vy += 30 * dt; b.vx += (f.x - b.x) * 1.5 * dt; b.vz += (f.z - b.z) * 1.5 * dt; } if (hit(b.x, b.y, b.z, 0.3)) { b.x = ox; b.z = oz; b.vx *= -0.3; b.vz *= -0.3; b.vy = Math.max(b.vy, 3); }
          const yaw = Math.atan2(b.vx, b.vz), was = b.yaw; b.yaw = turnTo(b.yaw, yaw, dt * 7); b.roll = U.damp(b.roll, U.clamp((was - b.yaw) / Math.max(dt, 0.004) * 0.28, -0.9, 0.9), 6, dt); b.pitch = U.damp(b.pitch, -Math.atan2(b.vy, Math.hypot(b.vx, b.vz)) * 0.7 - (home_ && d < 4 ? 0.5 : 0), 8, dt); amp = b.air < 1.6 || b.vy > 0.8 || home_ ? 1.05 : 0.25 + 0.7 * U.smooth(-0.3, 0.4, Math.sin(time * 2.1 + b.t)); b.fold = Math.max(0, b.fold - dt * 8);
        }
      }
      if (!b.up) {        // walk a bit, pick up a crumb, look around
        b.fold = Math.min(1, b.fold + dt * 6); if ((b.go -= dt) < 0) { b.go = 0.6 + R() * 2.2; b.job = R() < 0.5 ? 'peck' : R() < 0.6 ? 'walk' : 'look'; if (b.job === 'walk') b.to = Math.hypot(b.x - f.x, b.z - f.z) > f.wide - 0.2 ? Math.atan2(f.x - b.x, f.z - b.z) : b.yaw + (R() - 0.5) * 2.5; }
        if (b.job === 'walk') { b.yaw = turnTo(b.yaw, b.to, dt * 4); b.x += Math.sin(b.yaw) * 0.55 * dt; b.z += Math.cos(b.yaw) * 0.55 * dt; b.hx = b.x; b.hz = b.z; peck = Math.sin(time * 16 + b.t) * 0.05; } else if (b.job === 'peck') peck = 0.75 * Math.pow(Math.max(0, Math.sin(time * 5 + b.t)), 2);
      }
      put('pigeon', b, b.x, b.y + 0.088 * 1.15 * b.fold, b.z, b.yaw, b.pitch + peck, b.roll, 1.15 * b.size, time * 42 + b.t * 5, amp * (1 - b.fold), 0.12 * (1 - b.fold), b.fold, f.y);
    }
  }
  return { build, reset, update, flocks, pigeons, vees, gulls, meshes };
})();
