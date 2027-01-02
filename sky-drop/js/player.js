// ============================================================
//  SKY DROP: THE SKYDIVER
//  states: plane -> drop -> chute -> ground   (or splat! or tree: a tree caught you)
// ============================================================
SD.Player = (function () {
  const U = SD.U, S = SD.S, W = () => SD.World;
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  const plane = { pos: new THREE.Vector3(), yaw: 0, turn: 0 };
  let state = 'plane', yaw = 0, turn = 0, dive = 0, open = 0, timer = 0, water = false, run = 0, topSpeed = 0, dropTime = 0, trailT = 0;
  let rig, body, you, canopy, marker, planeMesh, craft, trip = null, drift = 0; const BIG = 1;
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
    const black = suit('#20242c');
    you = SD.buildYou(); body.add(you.group); scene.add(you.arms); body.scale.setScalar(BIG);

    // the parachute: 9 cells full of air, sewn together, and thin strings
    canopy = new THREE.Group(); rig.add(canopy);
    const strings = [], CELLS = 9, SUB = 6, CH = 12, vp = [], vc = [], vi = [], pink = new THREE.Color('#ff2f9e'), snow = new THREE.Color('#f7f5f2');
    const wingAt = (s, t, up) => { const a = (s * CELLS - CELLS / 2) * 0.26, bulge = Math.abs(Math.sin(s * CELLS * Math.PI)), thick = 0.62 * (1.35 * Math.sqrt(t + 0.02) - 0.75 * t - 0.55 * t * t) + 0.06, r = 5.6 + (up ? thick * 0.62 + bulge * 0.16 : -thick * 0.2 - bulge * 0.06); return [Math.sin(a) * (r + 0.8), 2.2 + Math.cos(a) * r, 1.9 - t * 3.8 * (1 - 0.1 * Math.abs(s * 2 - 1) ** 3)]; };
    for (const up of [true, false]) { const base = vp.length / 3, n = CELLS * SUB; for (let i = 0; i <= n; i++) for (let j = 0; j <= CH; j++) { vp.push(...wingAt(i / n, j / CH, up)); } for (let i = 0; i < n; i++) for (let j = 0; j < CH; j++) { const a = base + i * (CH + 1) + j, b = a + CH + 1; if (up) vi.push(a, b, a + 1, b, b + 1, a + 1); else vi.push(a, a + 1, b, b, a + 1, b + 1); } }
    let wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); wg.setIndex(vi); wg.computeVertexNormals(); wg = wg.toNonIndexed();
    for (let i = 0; i < wg.attributes.position.count; i++) { const tri = Math.floor(i / 6) % (CELLS * SUB * CH), cell = Math.floor(tri / (SUB * CH)), row = tri % CH, k = cell % 2 || row === 1 || row === 2 ? snow : pink; vc.push(k.r, k.g, k.b); } wg.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3));
    const silk = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62 });      // thin cloth: sunlight shines through it, so the inside glows
    silk.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * 0.19 * max(0.0, 0.25 - dot(normal, directionalLights[0].direction));'); };
    canopy.add(new THREE.Mesh(wg, silk));
    for (let i = 0; i <= CELLS; i++) for (const t of [0.06, 0.36, 0.66, 0.95]) { const q = wingAt(i / CELLS, t, false), sx = Math.sign(q[0]) * 0.30; strings.push(...q, sx + q[0] * 0.012, 1.36, t < 0.5 ? 0.07 : -0.07); }
    // the four strong straps between your shoulders and the strings
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const from = new THREE.Vector3(a * 0.135, 0.575, b * 0.035 - 0.02), to = new THREE.Vector3(a * 0.30, 1.37, b * 0.07), o = put(new THREE.BoxGeometry(0.042, from.distanceTo(to), 0.008), black, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, canopy); o.rotation.z = -a * Math.atan2(0.165, 0.795); o.rotation.x = b * 0.04; }
    you.flat(canopy.children[0]);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3));
    canopy.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#e8ebf0', transparent: true, opacity: 0.75 })));

    // a circle that shows where your parachute will land
    marker = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.8, 28), new THREE.MeshBasicMaterial({ color: '#ff3ea5', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
    marker.rotation.x = -Math.PI / 2; scene.add(marker);

    craft = SD.buildPlane(you.twin); planeMesh = craft.group; scene.add(planeMesh);      // the plane: js/plane.js
  }

  // ---------- changing phase ----------
  function enterPlane(t) {
    state = 'plane'; climb = false; water = false; open = 0; dive = 0; turn = 0; topSpeed = 0; dropTime = 0;
    const e = t.exit, back = 310; trip = t; drift = 0;
    plane.yaw = yaw = e.yaw; plane.turn = 0;
    plane.pos.set(e.x - Math.sin(yaw) * back, e.y, e.z - Math.cos(yaw) * back);
    pos.copy(plane.pos); vel.set(0, 0, 0);
  }
  function startDrop(vx, vy, vz) { state = 'drop'; vel.set(vx, vy, vz); dive = 0; }
  function jump() {
    // out of the door at the left side, and you fall right away
    const f = fwd(), out = 4; topSpeed = 0; dropTime = 0; drift = 1; pose.face = 1.35;
    startDrop(f.x * S.planeSpeed * 0.5 + f.z * out, -5, f.z * S.planeSpeed * 0.5 - f.x * out);
    SD.emit('jump');
  }
  function openChute() { state = 'chute'; open = 0; SD.emit('open', { high: pos.y - W().floorAt(pos.x, pos.z, pos.y).y }); }
  // ---------- crashing ----------
  // head = you dive into the ground like a dart, belly = you fall flat on your tummy, water = splash and you sink, wall = bonk, and you slide down, car = you go through the roof
  const crash = { kind: '', end: 0, hole: 0, floor: 0, vx: 0, vz: 0, vy: 0, down: 0, wall: null, low: 0 };
  function splat(why, wall, car) {
    if (wall) { const k = wall.push - 0.85 + 0.24; pos.x += wall.x * k; pos.z += wall.z * k; }          // flat against the wall
    if (why === 'wall') water = false; const head = dive > 0.5 && state === 'drop', slide = Math.min(3.2, Math.hypot(vel.x, vel.z) * 0.08), f = fwd(); crash.kind = car ? 'car' : why === 'wall' ? 'wall' : water ? 'water' : head ? 'head' : 'belly'; crash.head = head; crash.end = { wall: 4, water: 4.2, head: 3.6, belly: 3.2, car: 4.6 }[crash.kind];
    crash.vx = f.x * slide; crash.vz = f.z * slide; crash.vy = 0; crash.down = 0; crash.wall = wall; crash.floor = W().floorAt(pos.x, pos.z, pos.y + 0.5).y; if (crash.kind === 'head' || crash.kind === 'water') crash.vx = crash.vz = 0; if (wall) yaw = Math.atan2(-wall.x, -wall.z);
    if (car) {          // you end up in the middle of the car, as long as the car
      const s = Math.sin(car.turn), k = Math.cos(car.turn), dx = pos.x - car.x, dz = pos.z - car.z, a = U.clamp(dx * k - dz * s, -car.W / 2 + 0.62, car.W / 2 - 0.62), b = U.clamp(dx * s + dz * k, -car.L / 2 + 1.5, car.L / 2 - 1.5); car.ix = a; car.iz = b;
      pos.set(car.x + a * k + b * s, car.y, car.z - a * s + b * k); crash.floor = car.y; crash.low = Math.max(0.5, car.H - 1.25); crash.vx = crash.vz = 0; water = false; if (!head) yaw = Math.cos(yaw - car.turn) > 0 ? car.turn : car.turn + Math.PI;
    }
    crash.hole = { head: 1, belly: 0.36 }[crash.kind] || 0; if (crash.hole) crash.vx = crash.vz = 0;       // you make a hole in the ground, so you don't slide
    you.first(crash.hole > 0 || !!car || (wall && wall.flat));
    state = 'splat'; timer = 0; vel.set(0, 0, 0); SD.emit('splat', { car, water, why, kind: crash.kind, head, floor: crash.floor });
  }
  function stepCrash(dt) {
    timer += dt; const c = crash;
    if (c.kind === 'wall' && !c.down && timer > 0.35) {        // fall down along the wall
      c.vy -= 22 * dt; pos.y += c.vy * dt; if (c.wall) { pos.x += c.wall.x * 0.8 * dt; pos.z += c.wall.z * 0.8 * dt; } const g = W().floorAt(pos.x, pos.z, pos.y + 1); if (pos.y <= g.y) { pos.y = c.floor = g.y; water = g.water; c.down = timer; c.end = timer + (water ? 3 : 2.3); SD.emit('thud', { water, floor: g.y }); }
    }
    if (c.vx || c.vz) { const x = pos.x, z = pos.z, k = Math.exp(-3.2 * dt); pos.x += c.vx * dt; pos.z += c.vz * dt; c.vx *= k; c.vz *= k; if (W().bump(pos) || Math.abs(W().floorAt(pos.x, pos.z, pos.y + 0.5).y - c.floor) > 0.6) { pos.x = x; pos.z = z; c.vx = c.vz = 0; } else pos.y = c.floor = W().floorAt(pos.x, pos.z, pos.y + 0.5).y; }
  }
  // ---------- a tree breaks your fall: you crash through the branches, fall out at the side, OOF! And then you get up. Alive! ----------
  let climb = false;             // climbing down from a tree is always safe, also from a very tall one
  const tree = { x: 0, z: 0, hang: 0, ox: 0, oz: 0, chute: false, hit: null, out: 0, down: 0, floor: 0 };
  function catchMe(t) {
    const dx = pos.x - t.x, dz = pos.z - t.z, l = Math.hypot(dx, dz), out = t.r * (t.out || 1.36); let a = l > 0.3 ? Math.atan2(dx, dz) : yaw + Math.PI;
    const free = (q) => [[out, t.hang + 0.5], [out, 1], [out + 2.2, 1], [out + 2.2, t.hang]].every(([d, y]) => !W().inWall(t.x + Math.sin(q) * d, t.y + y, t.z + Math.cos(q) * d, 0.7)); for (let i = 1; i < 14 && !free(a); i++) a += i * 0.45 * (i % 2 ? 1 : -1);        // is there a house on this side? Then take another side of the tree
    Object.assign(tree, { hang: t.y + t.hang, ox: Math.sin(a), oz: Math.cos(a), x: t.x + Math.sin(a) * out, z: t.z + Math.cos(a) * out, chute: state === 'chute', hit: t, out: 0, down: 0, floor: t.y });
    SD.emit('tree', { tree: t, speed: vel.length(), chute: tree.chute, hang: tree }); vel.y = Math.max(vel.y, -58); vel.x = U.clamp(vel.x, -14, 14); vel.z = U.clamp(vel.z, -14, 14); state = 'tree'; timer = 0; yaw = tree.chute ? a : a + Math.PI / 2; water = false; open = tree.chute ? Math.max(open, 0.6) : 0;
  }
  const IN_TREE = 0.55, LIE = 1.5;          // how long the branches hold you, and how long you lie on the ground
  function stepTree(dt, inp) {
    timer += dt; const pull = (k, to, f, c) => { vel[k] += ((to - pos[k]) * f - vel[k] * c) * dt; pos[k] += vel[k] * dt; };
    if (!tree.out) {                     // in the branches
      pull('x', tree.x, 46, 11); pull('z', tree.z, 46, 11); pull('y', tree.hang, 80, 11); const low = tree.hit.y + 2.2; if (pos.y < low) { pos.y = low; vel.y = Math.abs(vel.y) * 0.3; }
      if (timer > IN_TREE) { tree.out = timer; vel.set(tree.ox * 2.2, 1.2, tree.oz * 2.2); SD.emit('snap', {}); }
    } else if (!tree.down) {             // falling out
      vel.y -= 17 * dt; const x = pos.x, z = pos.z; pos.x += vel.x * dt; pos.z += vel.z * dt; if (W().inWall(pos.x, pos.y + 0.8, pos.z, 0.5)) { pos.x = x; pos.z = z; } pos.y += vel.y * dt;
      const f = W().floorAt(pos.x, pos.z, pos.y + 1); if (pos.y <= f.y) { pos.y = tree.floor = f.y; water = f.water; vel.set(0, 0, 0); tree.down = timer; SD.emit('oof', { floor: f.y, water }); }
    } else if (timer > tree.down + LIE || (timer > tree.down + 0.5 && (inp.main || Math.hypot(inp.x, inp.y) > 0.5))) { state = 'ground'; open = 0; vel.set(0, 0, 0); SD.emit('land', { down: 0, water: false, tree: true, chute: tree.chute }); }        // and up again!
  }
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
    // you can't steer: only the pilot flies the plane!
    plane.turn = near(plane.turn, out ? inp.x : 0, 3, dt); plane.yaw -= plane.turn * 0.6 * dt; yaw = plane.yaw;
    const f = fwd(); plane.pos.x += f.x * S.planeSpeed * dt; plane.pos.z += f.z * S.planeSpeed * dt;
    const z = -1.46, x = 0.74; pos.set(plane.pos.x + f.x * z + f.z * x, plane.pos.y + craft.FLOOR, plane.pos.z + f.z * z - f.x * x);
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
    // Did you jump when the game said "Jump!"? Then you fall right through the first ring. (Want to go somewhere else? Just turn)
    if (drift > 0 && trip) { const r = trip.rings[0].pos, h = pos.y - r.y; if (Math.abs(inp.x) > 0.35) drift -= dt * 3; if (h < 2 || W().map.id !== trip.map) drift = 0; else { const g = S.dropPull * 0.93, t = (vel.y + Math.sqrt(vel.y * vel.y + 2 * g * h)) / g, x = (r.x - pos.x) / t, z = (r.z - pos.z) / t; if (Math.hypot(x, z) > 82) drift = 0; else if (drift > 0) { vel.x = near(vel.x, x, 9, dt); vel.z = near(vel.z, z, 9, dt); } } }
    if (inp.main && dropTime > 0.35) openChute();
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
    if (inp.cam !== undefined) {           // you walk where the camera looks: forward is always away from you
      const go = Math.min(1, Math.hypot(inp.x, inp.y)), a = inp.cam - Math.atan2(inp.x, inp.y), sp = go * S.runSpeed * (water ? 0.5 : 1) * (inp.eyes && inp.y < -0.3 ? 0.6 : 1), to = inp.eyes ? inp.cam : go > 0.05 ? a : yaw; let d = (to - yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      yaw += d * (inp.eyes ? 1 : 1 - Math.exp(-13 * dt)); turn = near(turn, 0, 6, dt); vel.x = near(vel.x, Math.sin(a) * sp, 9, dt); vel.z = near(vel.z, Math.cos(a) * sp, 9, dt); fall(dt, inp); return;
    }
    yaw -= inp.x * 2.7 * dt; turn = near(turn, inp.x, 6, dt);
    const f = fwd(), sp = inp.y * S.runSpeed * (water ? 0.5 : 1) * (inp.y < 0 ? 0.6 : 1);
    vel.x = near(vel.x, f.x * sp, 9, dt); vel.z = near(vel.z, f.z * sp, 9, dt);
    fall(dt, inp);
  }
  function fall(dt, inp) {
    vel.y -= 26 * dt;
    const fl = W().floorAt(pos.x, pos.z, pos.y);
    if (pos.y <= fl.y + 0.05 && inp.main) { vel.y = S.jumpPower; SD.emit('hop'); }
    run += Math.hypot(vel.x, vel.z) * dt;
  }

  function step(dt, inp) {
    if (state === 'plane') { stepPlane(dt, inp); return; }
    // the plane flies away
    plane.pos.x += Math.sin(plane.yaw) * S.planeSpeed * dt; plane.pos.z += Math.cos(plane.yaw) * S.planeSpeed * dt;
    if (state === 'splat') { stepCrash(dt); return; }
    if (state === 'tree') { stepTree(dt, inp); return; }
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
    if (state === 'drop' || state === 'chute') {
      const t = W().tree(pos); if (t) { catchMe(t); return; }
      const c = state === 'drop' && speed > 24 && W().carAt(pos); if (c) { const q = SD.streets.shapes.cars[c.type]; return splat('car', null, { ...c, L: q.L, W: q.W, H: q.H }); }
    }
    const hit = W().bump(pos);
    if (hit) {
      if (state === 'drop' && speed > 24) return splat('wall', hit);
      pos.x += hit.x * hit.push; pos.z += hit.z * hit.push;
      const into = vel.x * hit.x + vel.z * hit.z;
      if (into < 0) { const back = state === 'chute' ? 1.5 : 1; vel.x -= hit.x * into * back; vel.z -= hit.z * into * back; }
    }
    const fl = W().floorAt(pos.x, pos.z, Math.max(oldY, pos.y));
    if (state === 'ground') {
      // walking downhill keeps your feet on the ground, but running off a cliff doesn't
      if (pos.y <= fl.y || (vel.y < 0 && oldY - fl.y < 0.9 && pos.y - fl.y < 0.9)) { pos.y = fl.y; vel.y = 0; water = fl.water; climb = false; }
      else if (climb) vel.y = Math.max(vel.y, -6.5); else if (pos.y - fl.y > 9) startDrop(vel.x, vel.y, vel.z);
    } else if (pos.y <= fl.y) {
      pos.y = fl.y; water = fl.water;
      if (state === 'drop' ? speed > 24 : (-vel.y > 24)) { const c = !water && W().carAt(pos); if (c) { const q = SD.streets.shapes.cars[c.type]; splat('car', null, { ...c, L: q.L, W: q.W, H: q.H }); } else splat('ground'); } else touchDown();
    }
  }

  // what does your body do in a crash? (timer = seconds since you hit something)
  function crashPose() {
    const c = crash, t = timer, ease = (a, b) => U.smooth(a, b, t), lie = 0.15; pose.swing = 0; let p = [['limp', 1]], rate = 14;
    if (c.kind === 'head') {                     // stuck with your head in the ground. Your legs kick a bit, and then they go limp. You stay like that!
      const limp = ease(1.3, 2.2), kick = Math.sin(t * 15) * Math.exp(-t * 0.7); pose.lean = Math.PI + Math.sin(t * 24) * 0.16 * Math.exp(-t * 3.2) - limp * 0.10; pose.roll = Math.sin(t * 19) * 0.10 * Math.exp(-t * 2.5) + limp * 0.05; pose.up = 0.60; p = limp > 0.4 ? [['fold', 1]] : [['kickA', 0.5 + kick * 0.5], ['kickB', 0.5 - kick * 0.5]]; rate = limp > 0.4 ? 4 : 20;
    } else if (c.kind === 'car') {               // you went through the roof
      const u = Math.sin(Math.min(1, t / 0.3) * Math.PI) * 0.16; if (c.head) { const limp = ease(1.5, 2.3), kick = Math.sin(t * 15) * Math.exp(-t * 0.6); pose.lean = Math.PI + Math.sin(t * 24) * 0.12 * Math.exp(-t * 3.2) - limp * 0.16; pose.roll = Math.sin(t * 19) * 0.08 * Math.exp(-t * 2.5); pose.up = c.low + 0.62 - limp * 0.10 + u * 0.5; p = limp > 0.5 ? [['fold', 1]] : [['kickA', 0.5 + kick * 0.5], ['kickB', 0.5 - kick * 0.5]]; rate = limp > 0.5 ? 5 : 20; }
      else { pose.lean = Math.PI / 2; pose.roll = near(pose.roll, 0, 12, 0.016); pose.up = c.low + 0.20 + u; p = t < 0.12 ? [['smack', 1]] : [['flat', 0.45], ['limp', 0.55]]; rate = t < 0.12 ? 40 : 11; }
    } else if (c.kind === 'water') {             // you float for a moment, and then you sink
      const s = ease(1.1, 4.2); pose.lean = Math.PI / 2 - s * 0.75; pose.roll = Math.sin(t * 1.3) * 0.12 + s * 0.4; pose.up = t < 0.3 ? -0.35 * Math.sin(t / 0.3 * Math.PI) : 0.02 + Math.sin(t * 2.6) * 0.05 - s * 2.1; p = t < 0.12 ? [['smack', 1]] : [['flat', 1 - s], ['sink', s + 0.001]]; rate = t < 0.12 ? 30 : 5;
    } else if (c.kind === 'wall' && !c.down) { pose.lean = 0.06 - Math.min(1.5, Math.max(0, t - 0.35) * 1.6); pose.roll = Math.max(0, t - 0.35) * 0.7; pose.up = you.hipsUp; p = t < 0.35 ? [['flat', 1]] : [['sink', 1]]; rate = t < 0.35 ? 40 : 7; }
    else if (c.kind === 'belly') {               // flat on your tummy: you are pressed into the ground, and there you stay
      pose.lean = Math.PI / 2; pose.roll = near(pose.roll, 0, 30, 0.016); pose.up = lie - c.hole * U.smooth(0, 0.07, t) + Math.sin(Math.min(1, Math.max(0, t - 0.07) / 0.25) * Math.PI) * 0.05; p = t < 0.06 ? [['smack', 1]] : [['flat', 1]]; rate = t < 0.06 ? 40 : 26;
    } else {                                     // on your back, after a wall: one big bounce and a small one
      const u = t - (c.kind === 'wall' ? c.down : 0), b = u < 0.42 ? Math.sin(u / 0.42 * Math.PI) * 0.42 : u < 0.66 ? Math.sin((u - 0.42) / 0.24 * Math.PI) * 0.10 : 0, sign = c.kind === 'wall' ? -1 : 1; if (c.kind === 'wall' && water) { pose.up = 0.02 - U.smooth(0.6, 3, u) * 2; pose.lean = -Math.PI / 2; } else { pose.lean = sign * Math.PI / 2 + Math.sin(Math.min(1, u / 0.42) * Math.PI) * 0.14; pose.roll = near(pose.roll, 0, 12, 0.016) + (u < 0.42 ? Math.sin(u / 0.42 * Math.PI) * 0.02 : 0); pose.up = lie + b; }
      p = u < 0.10 ? [[sign > 0 ? 'smack' : 'limp', 1]] : [[sign > 0 ? 'flat' : 'limp', 1]]; rate = u < 0.10 ? 40 : 11;
    }
    return { pose: p, rate };
  }

  // ---------- the look: poses and leaning (the poses themselves are in you.js) ----------
  const pose = { lean: 0, roll: 0, swing: 0, up: 1.3, w: 0, s: 0, face: 0 }; let was_ = '';
  function draw(dt, time, inp) {
    const sp = vel.length(), d = (k, to, r) => { pose[k] = near(pose[k], to, r, dt); }, hips = you.hipsUp * BIG;
    let want; d('w', Math.max(0, inp.y), 8); d('s', Math.max(0, -inp.y), 8);
    if (state === 'drop') {
      d('lean', Math.PI / 2 + (pose.w * 0.35 - pose.s * 0.4) * (1 - dive) + dive * 1.15, 7); d('roll', turn * 0.75, 9); d('swing', 0, 9); d('up', 1.3, 6);
      want = { pose: [['arch', (1 - dive) * (1 - pose.w) * (1 - pose.s) + 0.001], ['track', pose.w * (1 - dive)], ['brake', pose.s * (1 - dive)], ['dive', dive]], lean: turn * 0.55 * (1 - dive), shake: U.clamp(sp / 70, 0, 1.3), rate: 8 };
    } else if (state === 'chute') {
      d('lean', 0.05, 4); d('roll', turn * 0.62, 4); d('swing', U.clamp((-vel.y - 6) * 0.03, -0.25, 0.35) - (1 - open) * 0.5, 4); d('up', 1.3, 6);
      want = { pose: [['chute', 1 - pose.s * 0.9], ['pull', pose.s * 0.9]], lean: turn * 0.5, shake: 0.22, rate: 6, hold: open > 0.25 ? 1 : 0 };
    } else if (state === 'tree') {               // bent over a branch, then you tumble down, and then you lie on your back
      const u = tree.down ? timer - tree.down : 0, v = tree.out && !tree.down ? timer - tree.out : 0;
      if (!tree.out) { d('lean', 0.55, 9); d('roll', Math.sin(timer * 17) * 0.25 * Math.exp(-timer * 3), 14); d('swing', 0, 8); d('up', 0.9, 9); want = { pose: [['towel', 1]], lean: Math.sin(timer * 9) * 0.2, shake: 1.2, rate: 14 }; }
      else if (!tree.down) { pose.lean -= 2.6 * dt; d('roll', 0.35, 4); d('up', 0.8, 8); want = { pose: [['kickA', 0.5 + Math.sin(timer * 15) * 0.5], ['kickB', 0.5 - Math.sin(timer * 15) * 0.5]], lean: Math.sin(timer * 11) * 0.5, shake: 0.6, rate: 18 }; }
      else { const up_ = U.smooth(LIE - 0.55, LIE, u), b = u < 0.3 ? Math.sin(u / 0.3 * Math.PI) * 0.16 : 0; pose.lean = U.lerp(-Math.PI / 2, 0, up_); d('roll', 0, 20); pose.up = U.lerp(0.15 + b, hips, up_); want = up_ > 0.3 ? { run, speed: 0, rate: 9 } : { pose: [['limp', 1]], lean: Math.sin(u * 7) * 0.15, rate: 16 }; }
    } else if (state === 'splat') want = crashPose();
    else {
      const v = Math.hypot(vel.x, vel.z), wet = water && state === 'ground'; d('roll', 0, 9); d('swing', 0, 9); d('up', wet ? hips - 1.0 : hips, 12);
      d('lean', state === 'plane' ? 0 : wet ? 0.5 : v * 0.014, 9); want = state === 'plane' ? { pose: [['door', 1]], lean: Math.sin(time * 1.7) * 0.03, shake: 0.35, rate: 8 } : wet ? { pose: [['swim', 1]], lean: Math.sin(time * 5) * 0.3, rate: 6 } : { run, speed: v, rate: 14 };
    }
    you.update(dt, { ...want, time, snap: was_ === '' }); was_ = state; you.clip(state === 'splat' ? crash.floor - crash.hole + (water ? 0.03 : -0.02) : null); if (state !== 'splat') you.first(false);
    rig.position.set(pos.x, pos.y + pose.up, pos.z); if (state === 'drop') d('face', 0, 3.2); else if (state !== 'plane') pose.face = 0; rig.rotation.set(pose.swing, yaw + pose.face, pose.roll); body.rotation.x = pose.lean;
    canopy.visible = state === 'chute' || (state === 'tree' && tree.chute && timer < IN_TREE + 0.5);
    if (canopy.visible && state === 'tree') { const k = U.smooth(0, 1.2, timer); const g_ = 1 - U.smooth(IN_TREE, IN_TREE + 0.5, timer); canopy.scale.set(U.lerp(1, 0.72, k) * g_ + 0.01, U.lerp(1, 0.62, k) * g_ + 0.01, U.lerp(1, 0.95, k) * g_ + 0.01); canopy.position.z = -2.1 * k; }        // the cloth folds up, and you fall out
    else if (canopy.visible) { canopy.position.z = 0; const o = 1 - Math.pow(1 - open, 3), pop = 1 + Math.sin(open * Math.PI) * 0.18; canopy.scale.set((0.1 + o * 0.9) * pop, 0.4 + o * 0.6, 0.15 + o * 0.85); }

    planeMesh.position.copy(plane.pos); planeMesh.rotation.set(0, plane.yaw, plane.turn * 0.4);
    planeMesh.visible = state === 'plane' || planeMesh.position.distanceTo(pos) < 1500; if (planeMesh.visible) craft.update(dt, time, state === 'plane' && plane.talk, state === 'plane' && plane.go);
    if (state === 'plane') rig.rotation.z = plane.turn * 0.4;

    const fl = W().floorAt(pos.x, pos.z, pos.y), high = pos.y - fl.y;
    castShadow(high, fl.y);
    marker.visible = state === 'chute' && open === 1;
    if (marker.visible && (trailT -= dt) < 0) {
      trailT = 0.05;                                         // walk along your path until it touches something
      const f = fwd(), dn = Math.max(1.5, -vel.y), sp2 = Math.hypot(vel.x, vel.z); let x = pos.x, y = pos.y, z = pos.z, s = 0, g = fl;
      while (s++ < 160) { x += f.x * sp2 * 0.5; z += f.z * sp2 * 0.5; y -= dn * 0.5; g = W().floorAt(x, z, y + dn * 0.5); if (y <= g.y) break; }
      marker.position.set(x, g.y + 0.5, z); marker.scale.setScalar(1 + Math.min(high, 300) * 0.012);
    }
  }

  // your shadow has your real shape, from 500 meters high until you stand on it
  function castShadow(high, y) {
    if (state === 'plane' || high > 520 || (state === 'splat' && water)) return you.shadow(y, 0);
    const near_ = 1 - U.smooth(12, 60, high), big = 1 + Math.min(high, 400) * 0.028 * (1 - near_), sun = SD.HD.SUN, at = rig.position; let x = pos.x, z = pos.z, sx = 0, sz = 0;
    for (let i = 0; i < 2 && high > 0.5; i++) { x = at.x - sun.x / sun.y * (at.y - y) * near_; z = at.z - sun.z / sun.y * (at.y - y) * near_; y = W().floorAt(x, z, pos.y).y; }      // what is the sun pointing at: the street, or a roof?
    const e = 0.5 + big * 0.5, up = (a, b) => W().floorAt(x + a, z + b, y + 1.2).y, dx = (up(e, 0) - up(-e, 0)) / e / 2, dz = (up(0, e) - up(0, -e)) / e / 2; if (Math.hypot(dx, dz) < 1.3) { sx = dx; sz = dz; }        // on a hill your shadow lies on the hill
    you.shadow(y, U.lerp(0.85, 1 - SD.Sky.shade * 0.85, near_) * (1 - U.smooth(340, 520, high)), at, near_, big, sx, sz);       // (no shadow when you stand in the shade of a house)
  }

  // where are your eyes?
  function eye(v) { if (state === 'ground' || state === 'plane') return v.set(pos.x + Math.sin(yaw) * 0.12, pos.y + (water && state === 'ground' ? 0.55 : 1.62) + (state === 'ground' ? Math.abs(Math.sin(run * 1.6)) * 0.04 : 0), pos.z + Math.cos(yaw) * 0.12); rig.updateMatrixWorld(true); return you.eye(v); }
  // first person: what do your arms do?
  function arms(dt, time, cam, on) {
    if (!on || state === 'splat') return you.eyesArms(dt, cam, null); const v = Math.hypot(vel.x, vel.z), wet = water && state === 'ground', go = U.smooth(0.5, 5, v), w = pose.w, s = pose.s;
    if (state === 'drop') return you.eyesArms(dt, cam, { time, pose: [['fall', (1 - dive) * (1 - w) * (1 - s) + 0.001], ['far', w * (1 - dive)], ['slow', s * (1 - dive)], ['fast', dive]], lean: turn * 0.45 * (1 - dive * 0.6), shake: U.clamp(vel.length() / 60, 0, 1.6), rate: 8 });
    if (state === 'chute') return you.eyesArms(dt, cam, { time, pose: [['chute', 1 - s * 0.9], ['pull', s * 0.9]], lean: turn * 0.7, shake: 0.2, rate: 7, hold: open > 0.25 ? 1 : 0 });
    if (state === 'plane') return you.eyesArms(dt, cam, { time, pose: [['plane', 1]], lean: Math.sin(time * 1.7) * 0.16 + plane.turn * 0.4, shake: 0.5, rate: 6 });
    if (wet) return you.eyesArms(dt, cam, { time, pose: [['swim', 1]], lean: Math.sin(time * 4) * (0.15 + go * 0.5), rate: 8, bob: Math.sin(time * 2) * 0.02 });
    return you.eyesArms(dt, cam, { time, pose: [['stand', 1 - go], ['run', go + 0.001]], lean: Math.sin(run * 1.6) * 0.42 * go, rate: 16, bob: Math.abs(Math.sin(run * 1.6)) * 0.02 * go + Math.sin(time * 1.5) * 0.004 + (vel.y > 1 ? 0.03 : 0) });
  }
  // the outline of your body where you hit something: on the ground (your tummy down), or on a wall (standing)
  function outline(onWall) { const a = rig.rotation.clone(), b = body.rotation.x; rig.position.set(pos.x, pos.y + (onWall ? you.hipsUp : 0.15), pos.z); rig.rotation.set(0, yaw, 0); body.rotation.x = onWall ? 0.06 : Math.PI / 2; rig.updateMatrixWorld(true); const o = you.outline('flat', BIG); rig.rotation.copy(a); body.rotation.x = b; return o; }
  const head = (v) => { rig.updateMatrixWorld(true); return you.eye(v, -0.1); };
  return {
    build, step, draw, enterPlane, eye, head, outline, arms, crash, tree, show(k) { rig.visible = k; }, face(a) { pose.face = a; }, pos, vel, plane,
    get you() { return you; }, get state() { return state; }, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get turn() { return turn; }, get dive() { return dive; }, get open() { return open; },
    get timer() { return timer; }, get water() { return water; }, get topSpeed() { return topSpeed; }, get dropTime() { return dropTime; },
  };
})();
