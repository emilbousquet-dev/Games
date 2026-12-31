// ============================================================
//  SKY DROP: THE SKYDIVER
//  states: plane -> drop -> chute -> ground   (or splat!)
// ============================================================
SD.Player = (function () {
  const U = SD.U, S = SD.S, W = () => SD.World;
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  const plane = { pos: new THREE.Vector3(), yaw: 0, turn: 0 };
  let state = 'plane', yaw = 0, turn = 0, dive = 0, open = 0, timer = 0, water = false, run = 0, topSpeed = 0, dropTime = 0, trailT = 0;
  let rig, body, canopy, shadow, marker, planeMesh, prop, parts = {};
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const fwd = () => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

  // ---------- models ----------
  // cloth has a very fine pattern, helmets and glass are shiny
  const cloth = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const v = 205 + ((x + y) % 4 < 2 ? 26 : 0) + Math.random() * 22; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); return t; })();
  const suit = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, map: cloth }), gloss = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r || 0.25, metalness: 0.05 });
  function build(scene) {
    rig = new THREE.Group(); rig.rotation.order = 'YZX'; scene.add(rig);
    body = new THREE.Group(); rig.add(body);
    const put = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); (parent || body).add(o); return o; };
    const box = (w, h, d, c, x, y, z, parent) => put(new THREE.BoxGeometry(w, h, d), typeof c === 'string' ? mat(c) : c, x, y, z, parent);
    const pill = (r, len, m, x, y, z, parent, sx, sz) => { const o = put(new THREE.CapsuleGeometry(r, len, 8, 20), m, x, y, z, parent); o.scale.set(sx || 1, 1, sz || 1); return o; };
    // a box with round edges
    const soft = (w, h, d, m, x, y, z, parent, r = 0.09) => { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, 1.571); s.absarc(-a, b, r, 1.571, 3.142); s.absarc(-a, -b, r, 3.142, 4.712); s.absarc(a, -b, r, 4.712, 6.283); const g = new THREE.ExtrudeGeometry(s, { depth: d - r, bevelSize: r * 0.5, bevelThickness: r * 0.5, bevelSegments: 4, curveSegments: 6 }); g.translate(0, 0, -(d - r) / 2); return put(g, m, x, y, z, parent); };
    const orange = suit('#ff6a10'), navy = suit('#1f2c4a'), black = suit('#20242c'), white = gloss('#f4f5f7'), strap = suit('#14181f');
    // body: chest, belly, shoulders, collar and the colored stripes of the suit
    pill(0.33, 0.42, orange, 0, 0.2, 0, body, 1.16, 0.74); pill(0.29, 0.16, navy, 0, -0.16, 0, body, 1.18, 0.78); for (const q of [-1, 1]) { put(new THREE.SphereGeometry(0.17, 16, 12), orange, q * 0.4, 0.5, 0); const st = soft(0.075, 0.95, 0.05, strap, q * 0.19, 0.24, 0.25, body, 0.02); st.rotation.x = -0.05; }
    soft(0.5, 0.07, 0.05, strap, 0, 0.36, 0.28, body, 0.02); soft(0.12, 0.1, 0.05, gloss('#c8ced6', 0.3), 0, 0.36, 0.31, body, 0.02); put(new THREE.CylinderGeometry(0.15, 0.19, 0.16, 18), black, 0, 0.68, 0);
    // backpack with the parachute inside
    soft(0.58, 0.82, 0.28, black, 0, 0.2, -0.36); soft(0.48, 0.32, 0.12, navy, 0, 0.36, -0.52); soft(0.48, 0.26, 0.1, suit('#ff3ea5'), 0, 0.0, -0.51); put(new THREE.SphereGeometry(0.05, 10, 8), gloss('#e23b2e'), 0.33, -0.14, -0.34);
    // helmet with a shiny visor
    const head = put(new THREE.SphereGeometry(0.34, 32, 24), white, 0, 0.98, 0); head.scale.set(0.96, 1.06, 1.08); const visor = put(new THREE.SphereGeometry(0.345, 32, 16, Math.PI / 2 - 1.05, 2.1, 1.12, 0.78), new THREE.MeshStandardMaterial({ color: '#16243c', roughness: 0.06, metalness: 0.65 }), 0, 0.98, 0.012); visor.scale.set(0.98, 1.06, 1.1);
    const band = put(new THREE.TorusGeometry(0.335, 0.022, 8, 40), gloss('#ff6a10'), 0, 1.06, 0); band.rotation.x = Math.PI / 2; band.scale.set(0.95, 1.06, 1); box(0.09, 0.08, 0.13, black, 0, 1.37, 0.05);
    const limb = (x, y, len, m, tip, r, foot) => {
      const g = new THREE.Group(); g.position.set(x, y, 0); body.add(g); pill(r, len * 0.36, m, 0, -len * 0.24, 0, g); pill(r * 0.86, len * 0.38, m, 0, -len * 0.7, 0, g); put(new THREE.SphereGeometry(r * 0.98, 14, 10), black, 0, -len * 0.48, 0.015, g);
      const cuff = put(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.07, 16), black, 0, -len * 0.9, 0, g); cuff.scale.z = 1; if (foot) { soft(0.2, 0.17, 0.42, tip, 0, -len - 0.02, 0.09, g, 0.06); soft(0.21, 0.05, 0.44, black, 0, -len - 0.12, 0.09, g, 0.02); } else { const h = put(new THREE.SphereGeometry(0.115, 14, 10), tip, 0, -len, 0.01, g); h.scale.set(0.85, 1.2, 0.7); pill(0.035, 0.07, tip, x > 0 ? -0.09 : 0.09, -len + 0.03, 0.03, g); }
      return g;
    };
    parts = { aL: limb(0.46, 0.54, 0.8, orange, black, 0.125), aR: limb(-0.46, 0.54, 0.8, orange, black, 0.125), lL: limb(0.19, -0.3, 0.92, navy, white, 0.155, true), lR: limb(-0.19, -0.3, 0.92, navy, white, 0.155, true) };
    body.scale.setScalar(1.15);

    // the parachute: 9 cells full of air, sewn together, and thin strings
    canopy = new THREE.Group(); rig.add(canopy);
    const strings = [], CELLS = 9, SUB = 6, CH = 12, vp = [], vc = [], vi = [], pink = new THREE.Color('#ff2f9e'), snow = new THREE.Color('#f7f5f2');
    const wingAt = (s, t, up) => { const a = (s * CELLS - CELLS / 2) * 0.26, bulge = Math.abs(Math.sin(s * CELLS * Math.PI)), thick = 0.62 * (1.35 * Math.sqrt(t + 0.02) - 0.75 * t - 0.55 * t * t) + 0.06, r = 5.6 + (up ? thick * 0.62 + bulge * 0.16 : -thick * 0.2 - bulge * 0.06); return [Math.sin(a) * (r + 0.8), 2.2 + Math.cos(a) * r, 1.9 - t * 3.8 * (1 - 0.1 * Math.abs(s * 2 - 1) ** 3)]; };
    for (const up of [true, false]) { const base = vp.length / 3, n = CELLS * SUB; for (let i = 0; i <= n; i++) for (let j = 0; j <= CH; j++) { vp.push(...wingAt(i / n, j / CH, up)); } for (let i = 0; i < n; i++) for (let j = 0; j < CH; j++) { const a = base + i * (CH + 1) + j, b = a + CH + 1; if (up) vi.push(a, b, a + 1, b, b + 1, a + 1); else vi.push(a, a + 1, b, b, a + 1, b + 1); } }
    let wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); wg.setIndex(vi); wg.computeVertexNormals(); wg = wg.toNonIndexed();
    for (let i = 0; i < wg.attributes.position.count; i++) { const tri = Math.floor(i / 6) % (CELLS * SUB * CH), cell = Math.floor(tri / (SUB * CH)), row = tri % CH, k = cell % 2 || row === 1 || row === 2 ? snow : pink; vc.push(k.r, k.g, k.b); } wg.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
    canopy.add(new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, emissive: '#331018', emissiveIntensity: 0.25 })));
    for (let i = 0; i <= CELLS; i++) for (const t of [0.06, 0.36, 0.66, 0.95]) { const q = wingAt(i / CELLS, t, false), sx = Math.sign(q[0]) * 0.36; strings.push(...q, sx + q[0] * 0.05, 1.9, 0, sx + q[0] * 0.05, 1.9, 0, sx, 0.8, 0); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    canopy.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#e8ebf0', transparent: true, opacity: 0.75 })));

    // a round shadow, and a circle that shows where your parachute will land
    shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    marker = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.8, 28), new THREE.MeshBasicMaterial({ color: '#ff3ea5', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
    marker.rotation.x = -Math.PI / 2; scene.add(marker);

    planeMesh = new THREE.Group(); scene.add(planeMesh);
    // the plane: a round body, wings with round edges, windows, wheels and a propeller
    const cream = gloss('#f3f4f6', 0.35), yellow = gloss('#ffc21a', 0.35), red = gloss('#e5352b', 0.35), glassy = new THREE.MeshStandardMaterial({ color: '#1c2f45', roughness: 0.08, metalness: 0.5 }), rubber = suit('#1a1c20');
    const hull = put(new THREE.LatheGeometry([[0, 7.6], [0.5, 7.45], [0.95, 6.9], [1.25, 5.8], [1.5, 4], [1.55, 1], [1.5, -1.5], [1.2, -4], [0.75, -6.2], [0.35, -7.4], [0, -7.6]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 36), cream, 0, 0, 0, planeMesh); hull.rotation.x = Math.PI / 2; hull.scale.x = 0.95;
    const wing = (w, d, h, m, x, y, z) => { const s = new THREE.Shape(); s.moveTo(d * 0.5, 0); s.bezierCurveTo(d * 0.5, h, d * 0.2, h * 1.25, -d * 0.05, h * 0.9); s.lineTo(-d * 0.5, 0); s.bezierCurveTo(-d * 0.1, -h * 0.35, d * 0.35, -h * 0.5, d * 0.5, 0); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelSize: 0.05, bevelThickness: 0.12, bevelSegments: 3, curveSegments: 14 }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); return put(g, m, x, y, z, planeMesh); };
    wing(22, 3.3, 0.34, yellow, 0, 1.45, 1); for (const q of [-1, 1]) { wing(1.6, 3.32, 0.36, red, q * 10.1, 1.46, 1); const bar = put(new THREE.CylinderGeometry(0.07, 0.07, 5.2, 8), cream, q * 3.3, 0.4, 1, planeMesh); bar.rotation.z = q * -1.12; const wheel = put(new THREE.TorusGeometry(0.42, 0.2, 10, 20), rubber, q * 1.5, -2.2, 2, planeMesh); wheel.rotation.y = Math.PI / 2; const leg = put(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 8), cream, q * 1.15, -1.6, 2, planeMesh); leg.rotation.z = q * 0.6; for (let i = 0; i < 4; i++) { const g = put(new THREE.CircleGeometry(0.36, 20), glassy, q * 1.49, 0.45, 3.2 - i * 1.25, planeMesh); g.rotation.y = q * Math.PI / 2; } const line = soft(0.04, 0.3, 11, red, q * 1.45, -0.25, 0.2, planeMesh, 0.015); line.rotation.y = q * 0.03; }
    wing(8, 1.9, 0.2, yellow, 0, 0.5, -6.4); const fin = wing(3, 2.1, 0.18, red, 0, 1.9, -6.5); fin.rotation.z = Math.PI / 2; const front = put(new THREE.SphereGeometry(1, 28, 16, 0, 6.3, 0, 1.6), glassy, 0, 0.75, 4.5, planeMesh); front.scale.set(1.1, 1.05, 1.7);
    put(new THREE.SphereGeometry(0.42, 18, 12), red, 0, 0, 7.5, planeMesh).scale.z = 1.5; prop = new THREE.Group(); prop.position.set(0, 0, 7.85); planeMesh.add(prop); soft(0.28, 5, 0.07, rubber, 0, 0, 0, prop, 0.05); const blur_ = put(new THREE.CircleGeometry(2.5, 40), new THREE.MeshBasicMaterial({ color: '#dfe6ee', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0.02, prop); blur_.renderOrder = 3;
  }

  // ---------- changing phase ----------
  function enterPlane(t) {
    state = 'plane'; open = 0; dive = 0; turn = 0; topSpeed = 0; dropTime = 0;
    const e = t.exit, back = 260;
    plane.yaw = yaw = e.yaw; plane.turn = 0;
    plane.pos.set(e.x - Math.sin(yaw) * back, e.y, e.z - Math.cos(yaw) * back);
    pos.copy(plane.pos); vel.set(0, 0, 0);
  }
  function startDrop(vx, vy, vz) { state = 'drop'; vel.set(vx, vy, vz); dive = 0; }
  function jump() {
    const f = fwd(); pos.y += 1; topSpeed = 0; dropTime = 0;
    startDrop(f.x * S.planeSpeed * 0.55, 7, f.z * S.planeSpeed * 0.55);
    SD.emit('jump');
  }
  function openChute() { state = 'chute'; open = 0; SD.emit('open', { high: pos.y - W().floorAt(pos.x, pos.z, pos.y).y }); }
  function splat(why) { state = 'splat'; timer = 0; vel.set(0, 0, 0); SD.emit('splat', { water, why }); }
  function touchDown() {
    const down = -vel.y, wasChute = state === 'chute';
    state = 'ground'; vel.set(0, 0, 0); open = 0;
    if (wasChute) SD.emit('land', { down, water });
  }

  // ---------- moving ----------
  const near = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));
  // speed up at most "pull" per second, and arrive softly
  const fallTo = (v, to, pull, dt) => { const d = to - v; return v + U.clamp(d * 1.6, -pull, pull * 1.7) * dt; };

  function stepPlane(dt, inp) {
    // close to the edge of the map the pilot turns back by himself
    const e = SD.World.edge(plane.pos), out = e && e.d < 4600 ? Math.sin(plane.yaw) * e.x + Math.cos(plane.yaw) * e.z < 0.5 : false;
    if (out) inp = { ...inp, x: Math.sin(plane.yaw) * e.z - Math.cos(plane.yaw) * e.x > 0 ? 1 : -1 };
    plane.turn = near(plane.turn, inp.x, 3, dt); plane.yaw -= plane.turn * 0.6 * dt; yaw = plane.yaw;
    const f = fwd(); plane.pos.x += f.x * S.planeSpeed * dt; plane.pos.z += f.z * S.planeSpeed * dt;
    pos.copy(plane.pos); pos.y += 1.6; pos.x += f.x * 1; pos.z += f.z * 1;
    if (inp.main) jump();
  }

  function stepDrop(dt, inp) {
    dropTime += dt;
    dive = near(dive, inp.dive ? 1 : 0, 5, dt);
    const m = inp.y > 0 ? S.track : S.brake, k = Math.abs(inp.y);
    let down = U.lerp(S.drop.down, m.down, k), forward = U.lerp(S.drop.forward, m.forward, k);
    down = U.lerp(down, S.dive.down, dive); forward = U.lerp(forward, S.dive.forward + forward * 0.3, dive);
    turn = near(turn, inp.x, 7, dt); yaw -= turn * S.dropTurn * dt;
    const f = fwd(), side = inp.x * 9;                        // turning also slides you sideways, so it feels quick
    vel.x = near(vel.x, f.x * forward - f.z * side, S.dropGrip, dt);
    vel.z = near(vel.z, f.z * forward + f.x * side, S.dropGrip, dt);
    vel.y = fallTo(vel.y, -down, S.dropPull, dt);
    if (inp.main) openChute();
  }

  function stepChute(dt, inp) {
    open = Math.min(1, open + dt / S.chuteOpenTime);
    const m = inp.y > 0 ? S.chuteFast : S.chuteBrake, k = Math.abs(inp.y);
    turn = near(turn, inp.x, 3, dt); yaw -= turn * S.chuteTurn * dt * open;
    const speed = Math.hypot(vel.x, vel.z);
    let down = U.lerp(S.chute.down, m.down, k) + Math.abs(turn) * 3.5;
    const forward = U.lerp(S.chute.forward, m.forward, k) + Math.abs(turn) * 3;
    if (inp.y < 0) down -= k * Math.max(0, speed - 11) * 0.42;   // the FLARE: brake while you are fast and you float
    const f = fwd(), grip = 0.4 + open * 1.1, air = 0.5 + open * 2.2;
    vel.x = near(vel.x, f.x * forward, grip, dt); vel.z = near(vel.z, f.z * forward, grip, dt);
    vel.y = near(vel.y, -down, air, dt);
  }

  function stepGround(dt, inp) {
    yaw -= inp.x * 2.7 * dt; turn = near(turn, inp.x, 6, dt);
    const f = fwd(), sp = inp.y * S.runSpeed * (water ? 0.5 : 1) * (inp.y < 0 ? 0.6 : 1);
    vel.x = near(vel.x, f.x * sp, 9, dt); vel.z = near(vel.z, f.z * sp, 9, dt);
    vel.y -= 26 * dt;
    const fl = W().floorAt(pos.x, pos.z, pos.y);
    if (pos.y <= fl.y + 0.05 && inp.main) { vel.y = S.jumpPower; SD.emit('hop'); }
    run += Math.hypot(vel.x, vel.z) * dt;
  }

  function step(dt, inp) {
    if (state === 'plane') { stepPlane(dt, inp); return; }
    // the plane flies away
    plane.pos.x += Math.sin(plane.yaw) * S.planeSpeed * dt; plane.pos.z += Math.cos(plane.yaw) * S.planeSpeed * dt;
    if (state === 'splat') { timer += dt; return; }
    if (state === 'drop') stepDrop(dt, inp); else if (state === 'chute') stepChute(dt, inp); else stepGround(dt, inp);

    const oldY = pos.y;
    pos.addScaledVector(vel, dt);
    // near the edge of the map a wind stops you, softly, so you never see the end of the world
    const e = SD.World.edge(pos);
    if (e && e.d < 3000) { const away = -(vel.x * e.x + vel.z * e.z), k = U.clamp((3000 - e.d) / 600, 0, 1.2); if (away > 0) { pos.x += e.x * away * k * dt; pos.z += e.z * away * k * dt; } }
    const speed = vel.length(); if (state === 'drop') topSpeed = Math.max(topSpeed, speed);

    if (W().lavaAt(pos)) { pos.y = Math.max(pos.y, 287); startDrop(vel.x * 0.5, S.volcanoPower, vel.z * 0.5); open = 0; SD.emit('volcano'); return; }
    const b = W().balloonAt(pos);
    if (b) {
      const n = new THREE.Vector3(pos.x - b.x, pos.y + 1.2 - b.y, pos.z - b.z).normalize();
      pos.set(b.x, b.y - 1.2, b.z).addScaledVector(n, b.r + 1.5); b.squash = 1;
      if (state === 'chute') vel.addScaledVector(n, 14); else startDrop(n.x * 30, S.balloonPower, n.z * 30);
      SD.emit('bounce'); return;
    }
    const hit = W().bump(pos);
    if (hit) {
      if (state === 'drop' && speed > 24) return splat('wall');
      pos.x += hit.x * hit.push; pos.z += hit.z * hit.push;
      const into = vel.x * hit.x + vel.z * hit.z;
      if (into < 0) { const back = state === 'chute' ? 1.5 : 1; vel.x -= hit.x * into * back; vel.z -= hit.z * into * back; }
    }
    const fl = W().floorAt(pos.x, pos.z, Math.max(oldY, pos.y));
    if (state === 'ground') {
      // walking downhill keeps your feet on the ground, but running off a cliff doesn't
      if (pos.y <= fl.y || (vel.y < 0 && oldY - fl.y < 0.9 && pos.y - fl.y < 0.9)) { pos.y = fl.y; vel.y = 0; water = fl.water; }
      else if (pos.y - fl.y > 9) startDrop(vel.x, vel.y, vel.z);
    } else if (pos.y <= fl.y) {
      pos.y = fl.y; water = fl.water;
      if (state === 'drop' ? speed > 24 : (-vel.y > 24)) splat('ground'); else touchDown();
    }
  }

  // ---------- the look: poses and leaning ----------
  const pose = { lean: 0, roll: 0, arm: 0, armF: 0, leg: 0, swing: 0 };
  function draw(dt, time, inp) {
    const sp = vel.length(), d = (k, to, r) => { pose[k] = near(pose[k], to, r, dt); };
    let sy = 1;
    if (state === 'drop') {
      const flap = Math.sin(time * 38) * 0.05 * U.clamp(sp / 60, 0, 1.4);   // the wind shakes your arms
      d('lean', Math.PI / 2 + (inp.y > 0 ? inp.y * 0.35 : inp.y * 0.4) * (1 - dive) + dive * 1.15, 7);
      d('roll', turn * 0.75, 9); d('arm', U.lerp(inp.y > 0 ? 0.75 : 2.0, 0.12, dive) + flap, 9); d('armF', 0, 9); d('leg', U.lerp(0.5, 0.06, dive) - flap, 9); d('swing', 0, 9);
    } else if (state === 'chute') {
      d('lean', 0.05, 4); d('roll', turn * 0.62, 4); d('arm', 2.7 - Math.max(0, -inp.y) * 1.3, 8); d('armF', 0, 8); d('leg', 0.12, 5);
      d('swing', U.clamp((-vel.y - 6) * 0.03, -0.25, 0.35) - (1 - open) * 0.5, 4);
    } else if (state === 'splat') { pose.lean = Math.PI / 2; pose.roll = 0; pose.arm = 1.9; pose.leg = 0.7; pose.swing = 0; sy = 0.22; }
    else {
      d('lean', state === 'ground' ? Math.hypot(vel.x, vel.z) * 0.014 : 0, 9); d('roll', 0, 9); d('swing', 0, 9);
      d('arm', state === 'plane' ? 1.5 + Math.sin(time * 3) * 0.1 : water ? 1.6 : 0.12, 9); d('leg', state === 'plane' ? 0.35 : 0.04, 9);
    }
    const stride = state === 'ground' && Math.hypot(vel.x, vel.z) > 0.6 ? Math.sin(run * 0.85) * 0.9 : 0;
    parts.aL.rotation.set(-stride, 0, pose.arm); parts.aR.rotation.set(stride, 0, -pose.arm);
    parts.lL.rotation.set(stride, 0, pose.leg); parts.lR.rotation.set(-stride, 0, -pose.leg);
    rig.position.set(pos.x, pos.y + (state === 'splat' ? 0.3 : 1.5) - (water && state === 'ground' ? 1.1 : 0), pos.z);
    rig.rotation.set(pose.swing, yaw, pose.roll); rig.scale.set(sy < 1 ? 1.25 : 1, sy, sy < 1 ? 1.25 : 1);
    body.rotation.x = pose.lean;
    canopy.visible = state === 'chute';
    if (canopy.visible) { const o = 1 - Math.pow(1 - open, 3), pop = 1 + Math.sin(open * Math.PI) * 0.18; canopy.scale.set((0.1 + o * 0.9) * pop, 0.4 + o * 0.6, 0.15 + o * 0.85); }

    planeMesh.position.copy(plane.pos); planeMesh.position.y -= 0; planeMesh.rotation.set(0, plane.yaw, plane.turn * 0.4); prop.rotation.z = time * 40;
    planeMesh.visible = state === 'plane' || planeMesh.position.distanceTo(pos) < 1500;
    if (state === 'plane') rig.rotation.z = plane.turn * 0.4;

    const fl = W().floorAt(pos.x, pos.z, pos.y), high = pos.y - fl.y;
    shadow.visible = state !== 'plane' && high < 500; shadow.position.set(pos.x, fl.y + 0.15, pos.z); shadow.scale.setScalar(1 + Math.min(high, 300) * 0.03);
    marker.visible = state === 'chute' && open === 1;
    if (marker.visible && (trailT -= dt) < 0) {
      trailT = 0.05;                                         // walk along your path until it touches something
      const f = fwd(), dn = Math.max(1.5, -vel.y), sp2 = Math.hypot(vel.x, vel.z); let x = pos.x, y = pos.y, z = pos.z, s = 0, g = fl;
      while (s++ < 160) { x += f.x * sp2 * 0.5; z += f.z * sp2 * 0.5; y -= dn * 0.5; g = W().floorAt(x, z, y + dn * 0.5); if (y <= g.y) break; }
      marker.position.set(x, g.y + 0.5, z); marker.scale.setScalar(1 + Math.min(high, 300) * 0.012);
    }
  }

  return {
    build, step, draw, enterPlane, pos, vel, plane,
    get state() { return state; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get turn() { return turn; }, get dive() { return dive; }, get open() { return open; },
    get timer() { return timer; }, get water() { return water; }, get topSpeed() { return topSpeed; }, get dropTime() { return dropTime; },
  };
})();
