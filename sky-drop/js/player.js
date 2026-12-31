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

  // ---------- models: just boxes and balls ----------
  function build(scene) {
    rig = new THREE.Group(); rig.rotation.order = 'YZX'; scene.add(rig);
    body = new THREE.Group(); rig.add(body);
    const box = (w, h, d, c, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); (parent || body).add(m); return m; };
    box(0.8, 1.0, 0.45, '#ff6a00', 0, 0.15, 0);                 // body
    box(0.62, 0.8, 0.32, '#22314f', 0, 0.2, -0.36);              // backpack
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), mat('#ffffff')); head.position.y = 0.98; body.add(head);
    box(0.52, 0.2, 0.2, '#1b2a45', 0, 1.0, 0.26);                // goggles
    const limb = (x, y, len, c, tip) => { const g = new THREE.Group(); g.position.set(x, y, 0); body.add(g); box(0.24, len, 0.26, c, 0, -len / 2, 0, g); box(0.27, 0.2, 0.34, tip, 0, -len, 0.04, g); return g; };
    parts = { aL: limb(0.5, 0.58, 0.8, '#ff6a00', '#22314f'), aR: limb(-0.5, 0.58, 0.8, '#ff6a00', '#22314f'), lL: limb(0.22, -0.32, 0.9, '#22314f', '#ffffff'), lR: limb(-0.22, -0.32, 0.9, '#22314f', '#ffffff') };
    body.scale.setScalar(1.15);

    // the parachute: 9 colored pieces in a curve, and strings
    canopy = new THREE.Group(); rig.add(canopy);
    const strings = [];
    for (let i = 0; i < 9; i++) {
      const a = (i - 4) * 0.26, x = Math.sin(a) * 6.4, y = 2.2 + Math.cos(a) * 5.6;
      const m = box(1.75, 0.4, 3.6, i % 2 ? '#ffffff' : '#ff3ea5', x, y, 0, canopy); m.rotation.z = -a;
      if (i % 2 === 0) for (const z of [-1.4, 1.4]) strings.push(x, y, z, Math.sign(x) * 0.4, 0.8, 0);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    canopy.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#33415c' })));

    // a round shadow, and a circle that shows where your parachute will land
    shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    marker = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.8, 28), new THREE.MeshBasicMaterial({ color: '#ff3ea5', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
    marker.rotation.x = -Math.PI / 2; scene.add(marker);

    planeMesh = new THREE.Group(); scene.add(planeMesh);
    const pb = (w, h, d, c, x, y, z) => box(w, h, d, c, x, y, z, planeMesh);
    pb(3, 2.8, 14, '#ffffff', 0, 0, 0); pb(3.05, 0.7, 14.05, '#ff3b30', 0, 0, 0); pb(22, 0.4, 3.2, '#ffc400', 0, 1.3, 1);
    pb(8, 0.3, 2, '#ffc400', 0, 0.8, -6.3); pb(0.35, 3.2, 2.2, '#ff3b30', 0, 2.4, -6.3); pb(2.2, 1, 1.6, '#2b3a55', 0, 1.6, 5);
    prop = pb(0.3, 5, 0.2, '#2b3a55', 0, 0, 7.2);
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
