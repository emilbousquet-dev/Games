// ============================================================
//  SKY DROP: CRASH EFFECTS
//  Dust, flying stones, cracks in the ground, dizzy stars, a big splash with bubbles,
//  cars that get flat (with flying glass, a wheel that rolls away and smoke), and leaves when a tree catches you.
//  And you leave a hole in the shape of your body: in the ground, in a wall or in the roof of a car!
//  (How your body moves in a crash is in player.js)
// ============================================================
SD.Crash = (function () {
  const U = SD.U, R = Math.random, MAX = 260;
  let puffs, data, tint, spin, stones, cracks, stars, rings = [], bits = [], rocks = [], t = 0, on = false, now = null, glug = 0;
  let seats, loose, parts = [], branch, wheel, roll = null, wrecks = {}, wreck = null, puffT = 0, shaking = null;
  const ob = new THREE.Object3D(), v = new THREE.Vector3();

  // cracks: lines that go out from the middle and split
  function crackPicture() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), k = g.createRadialGradient(256, 256, 0, 256, 256, 120); k.addColorStop(0, 'rgba(20,16,12,.85)'); k.addColorStop(0.5, 'rgba(30,25,20,.45)'); k.addColorStop(1, 'rgba(30,25,20,0)'); g.fillStyle = k; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(14,11,9,.9)'; g.lineCap = 'round'; let seed = 7; const S = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const line = (x, y, a, w, n) => { for (let i = 0; i < n; i++) { const b = a + (S() - 0.5) * 1.1, l = 10 + S() * 16, X = x + Math.cos(b) * l, Y = y + Math.sin(b) * l; g.lineWidth = w * (1 - i / n) + 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); x = X; y = Y; if (S() < 0.16 && n - i > 3) line(x, y, a + (S() < 0.5 ? 0.8 : -0.8), w * 0.6, Math.floor((n - i) * 0.6)); } };
    for (let i = 0; i < 11; i++) line(256, 256, i / 11 * 6.283 + S() * 0.35, 7, 9 + Math.floor(S() * 5)); const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; return tex;
  }
  // foam: a soft ring with little holes in it
  function foamPicture() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); for (let i = 0; i < 2600; i++) { const a = R() * 6.283, w = (R() + R() + R()) / 3 - 0.5, r = 98 + w * 62, s = 1 + R() * 4.5; g.fillStyle = `rgba(255,255,255,${0.10 + R() * 0.30})`; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, s, 0, 7); g.fill(); } return new THREE.CanvasTexture(c);
  }
  function build(scene) {
    const foam = foamPicture();
    // soft round clouds and water drops: flat squares that always look at you
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.setAttribute('position', q.attributes.position); g.setIndex(q.index);
    data = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); spin = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); for (const a of [data, tint, spin]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a', data); g.setAttribute('b', tint); g.setAttribute('c', spin); g.instanceCount = 1;
    puffs = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { low: { value: 0 } },       // low = where the ground is: dust fades out there, so you never see a straight edge
      vertexShader: 'uniform float low; attribute vec4 a, b; attribute vec2 c; varying vec2 q; varying vec4 k; varying float drop, high; void main() { q = position.xy; k = b; drop = c.y; vec2 p = mat2(cos(c.x), sin(c.x), -sin(c.x), cos(c.x)) * position.xy * a.w; vec4 m = viewMatrix * vec4(a.xyz, 1.0); m.xy += p; high = (a.y + dot(p, viewMatrix[1].xy) - low) / max(0.15, a.w * 0.75); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 q; varying vec4 k; varying float drop, high; ${SD.HD.NOISE}
        void main() { float d = length(q); if (d > 1.0) discard; float n = vnoise(q * 2.3 + k.a * 3.0 + drop * 9.0) * 0.6 + vnoise(q * 5.1) * 0.4, soft = smoothstep(0.0, 0.75, (1.0 - d) * (0.55 + n * 0.9)), hard = smoothstep(1.0, 0.65, d) * (0.55 + 0.45 * smoothstep(0.2, 0.9, length(q - vec2(-0.25, 0.3)))); bool w = drop > 0.5; gl_FragColor = vec4(k.rgb * (w ? 1.0 : 0.72 + 0.4 * n + 0.18 * q.y), k.a * (w ? hard : soft * smoothstep(0.02, 1.0, high)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })); puffs.frustumCulled = false; puffs.renderOrder = 3.5; puffs.visible = false; scene.add(puffs);
    stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: '#8d8272' }), 30); stones.frustumCulled = false; stones.visible = false; stones.castShadow = false; scene.add(stones);
    cracks = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: crackPicture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); cracks.renderOrder = 0.3; cracks.visible = false; scene.add(cracks);
    // stars that turn around your head
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + Math.PI / 2, r = i % 2 ? 0.45 : 1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    stars = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: '#ffd21f', toneMapped: false }), 5); stars.frustumCulled = false; stars.visible = false; scene.add(stars);
    // white rings of foam on the water
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: foam, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.renderOrder = 0.3; m.visible = false; scene.add(m); rings.push(m); }
  }

  // ---------- the hole: it has the shape of your body ----------
  // First we paint you and the inside of the hole, then an invisible lid. The ground is painted later, and it can't paint over the lid: so you look into the ground.
  const N_ = 72, SIZE = 2.88, CELL = SIZE / N_, field = new Float32Array((N_ + 1) * (N_ + 1)), holeMap = new THREE.DataTexture(new Uint8Array((N_ + 1) * (N_ + 1)), N_ + 1, N_ + 1, THREE.RedFormat), holeIn = { holeMap: { value: holeMap }, holeAt: { value: new THREE.Vector4() }, holeLow: { value: 0 } }; holeMap.magFilter = holeMap.minFilter = THREE.LinearFilter; holeMap.unpackAlignment = 1;
  let hole, lid, holeTint;
  function buildHole(scene) {
    holeTint = { top: { value: new THREE.Color('#77736a') }, deep: { value: new THREE.Color('#5a4630') }, far: { value: 1 } };
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { topK: holeTint.top, deepK: holeTint.deep, farK: holeTint.far }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vH; uniform vec3 topK, deepK; uniform float farK; ${SD.HD.NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\n float q = -vH.z, n_ = vnoise(vH.xy * 9.0 + q * 7.0) * 0.6 + vnoise(vH.xy * 31.0 + q * 23.0) * 0.4; diffuseColor.rgb = mix(topK, deepK, smoothstep(0.05, 0.11, q + n_ * 0.05)) * (0.55 + 0.8 * n_) * (1.0 - 0.72 * smoothstep(0.0, farK, q));`); };
    hole = new THREE.Mesh(new THREE.BufferGeometry(), m); lid = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 }));
    hole.renderOrder = -2.5; lid.renderOrder = -2; for (const o of [hole, lid]) { o.frustumCulled = false; o.visible = false; o.matrixAutoUpdate = false; scene.add(o); }
  }
  const sdf = (u, v) => { const a = U.clamp((u + SIZE / 2) / CELL, 0, N_ - 0.001), b = U.clamp((v + SIZE / 2) / CELL, 0, N_ - 0.001), i = Math.floor(a), j = Math.floor(b), f = a - i, e = b - j, k = j * (N_ + 1) + i; return (field[k] * (1 - f) + field[k + 1] * f) * (1 - e) + (field[k + N_ + 1] * (1 - f) + field[k + N_ + 2] * f) * e; };
  // measure for every spot how far it is from your body. lines = the outline (null = a round hole), A, B = the directions on the surface
  function shapeOf(lines, at, A, B, rough) {
    const S = (lines || []).map((l) => [(l[0] - at.x) * A.x + (l[1] - at.y) * A.y + (l[2] - at.z) * A.z, (l[0] - at.x) * B.x + (l[1] - at.y) * B.y + (l[2] - at.z) * B.z, l[3], (l[4] - at.x) * A.x + (l[5] - at.y) * A.y + (l[6] - at.z) * A.z, (l[4] - at.x) * B.x + (l[5] - at.y) * B.y + (l[6] - at.z) * B.z, l[7]]), px = holeMap.image.data, w = R() * 9;
    for (let j = 0; j <= N_; j++) for (let i = 0; i <= N_; i++) {
      const u = i * CELL - SIZE / 2, v_ = j * CELL - SIZE / 2; let d = lines ? 9 : Math.hypot(u, v_) - 0.33; for (const [a, b, r, c, e, s] of S) { const ex = c - a, ey = e - b, k = U.clamp(((u - a) * ex + (v_ - b) * ey) / (ex * ex + ey * ey || 1), 0, 1); d = Math.min(d, Math.hypot(u - a - ex * k, v_ - b - ey * k) - r - (s - r) * k); }
      d += -0.015 + (Math.sin(u * 23 + w) * Math.sin(v_ * 19 + w * 2) + Math.sin(u * 47 + v_ * 31)) * rough; if (!i || !j || i === N_ || j === N_) d = Math.max(d, 0.05); const q = j * (N_ + 1) + i; field[q] = d; px[q] = U.clamp(Math.round(128 + d * 250), 0, 255);
    }
    holeMap.needsUpdate = true;
  }
  function dig(at, A, B, N, deep, top, low) {       // build the walls and the floor of the hole, and the lid
    const wallP = [], lidP = [], e = SIZE / 2; for (let j = 0; j < N_; j++) for (let i = 0; i < N_; i++) {
      const k = j * (N_ + 1) + i, c = [[i, j, field[k]], [i + 1, j, field[k + 1]], [i + 1, j + 1, field[k + N_ + 2]], [i, j + 1, field[k + N_ + 1]]], p = [], cut = []; if (c.every((q) => q[2] >= 0)) continue;
      for (let q = 0; q < 4; q++) { const a = c[q], b = c[(q + 1) % 4]; if (a[2] < 0) p.push([a[0] * CELL - e, a[1] * CELL - e]); if ((a[2] < 0) !== (b[2] < 0)) { const t_ = a[2] / (a[2] - b[2]), x = [(a[0] + (b[0] - a[0]) * t_) * CELL - e, (a[1] + (b[1] - a[1]) * t_) * CELL - e]; p.push(x); cut.push(x); } }
      for (let q = 2; q < p.length; q++) lidP.push(...p[0], 0, ...p[q - 1], 0, ...p[q], 0); for (let q = 0; q + 1 < cut.length; q += 2) { const [a, b] = [cut[q], cut[q + 1]]; wallP.push(...a, 0.03, ...b, 0.03, ...b, -deep, ...a, 0.03, ...b, -deep, ...a, -deep); }
    }
    wallP.push(-e, -e, -deep, e, -e, -deep, e, e, -deep, -e, -e, -deep, e, e, -deep, -e, e, -deep);
    for (const [o, p] of [[hole, wallP], [lid, lidP]]) { o.geometry.dispose(); o.geometry = new THREE.BufferGeometry(); o.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.geometry.computeVertexNormals(); o.visible = true; }
    holeTint.top.value.set(top); holeTint.deep.value.set(low); holeTint.far.value = deep * 1.15; hole.matrix.makeBasis(A, B, N).setPosition(at); lid.matrix.makeBasis(A, B, N).setPosition(v.copy(at).addScaledVector(N, 0.035)); hole.matrixWorldNeedsUpdate = lid.matrixWorldNeedsUpdate = true;
  }
  function slope(x, y, z) { const f = (a, b) => SD.World.floorAt(x + a, z + b, y + 1).y, e = 0.6, n = new THREE.Vector3(f(-e, 0) - f(e, 0), e * 2, f(0, -e) - f(0, e)); if (Math.hypot(n.x, n.z) > 2.2) n.set(0, 1, 0); return n.normalize(); }
  function holeInGround(p, y, head) {
    const N = slope(p.x, y, p.z), A = new THREE.Vector3(1, 0, 0).addScaledVector(N, -N.x).normalize(), B = new THREE.Vector3().crossVectors(N, A), at = new THREE.Vector3(p.x, y, p.z), what = SD.World.nameOf(p, { kind: 'belly' }), soil = what === 'grass';
    SD.World.bare([p.x, p.z, 1.35]); shapeOf(head ? null : SD.Player.outline(false), at, A, B, head ? 0.022 : 0.007); dig(at, A, B, N, head ? 1.3 : 0.44, soil ? '#5c6a34' : what === 'roof' ? '#8b959c' : '#77736a', soil || what !== 'roof' ? '#5f4a33' : '#6b4a3a');
  }
  function holeInWall(p, w) {
    const N = new THREE.Vector3(w.x, 0, w.z), B = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3().crossVectors(B, N), at = new THREE.Vector3(p.x - w.x * 0.24, p.y + 1.1, p.z - w.z * 0.24); shapeOf(SD.Player.outline(true), at, A, B, 0.009); dig(at, A, B, N, 0.5, '#cbbd9c', '#8a5a42');
  }

  // ---------- a flat car ----------
  // We take the normal car and push its roof down where you hit it. The painter still looks at the old shape, so the doors and windows stay in the right place.
  function buildWrecks(scene, shapes) {
    buildHole(scene); seats = new THREE.Group(); const dark_ = new THREE.MeshLambertMaterial({ color: '#34353b' }), cloth = new THREE.MeshLambertMaterial({ color: '#55504a' }); seats.parts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), i ? cloth : dark_); seats.add(m); return m; }); seats.visible = false; scene.add(seats);
    for (const [id, c] of Object.entries(shapes.cars)) {
      const g = c.shapes[0].clone(), n = g.attributes.position.count, m = c.paint.clone(); g.setAttribute('bent', new THREE.BufferAttribute(new Float32Array(g.attributes.position.array), 3)); g.setAttribute('bentN', new THREE.BufferAttribute(new Float32Array(g.attributes.normal.array), 3));
      m.side = THREE.DoubleSide; m.onBeforeCompile = (s) => { c.paint.onBeforeCompile(s); Object.assign(s.uniforms, holeIn); s.vertexShader = s.vertexShader.replace('attribute vec4 extra;', 'attribute vec4 extra; attribute vec3 bent, bentN;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = bentN;').replace('vE = extra;', 'transformed = bent; vE = extra;').replace('instanceMatrix * vec4(position, 1.0)', 'instanceMatrix * vec4(bent, 1.0)');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D holeMap; uniform vec4 holeAt; uniform float holeLow;').replace('diffuseColor.rgb = k;', 'vec2 o_ = p.xz - holeAt.xy; o_ = vec2(o_.x * holeAt.w + o_.y * holeAt.z, o_.x * holeAt.z - o_.y * holeAt.w); float gap_ = p.y > holeLow ? (texture2D(holeMap, (o_ / 2.88 + 0.5) * 0.9863013698630136 + 0.00684931506849315).r * 255.0 - 128.0) / 250.0 + (vnoise(p.xz * 26.0) - 0.5) * 0.05 : 1.0; if (gap_ < 0.0) discard; if (!gl_FrontFacing) { k *= 0.16; shiny = 0.0; } k = mix(k, vec3(0.62, 0.64, 0.66), (1.0 - smoothstep(0.012, 0.03, gap_)) * 0.9); float dirt_ = vnoise(p.zy * 3.0 + p.x * 2.0), crack_ = smoothstep(0.06, 0.0, abs(vnoise(p.zy * 7.0 + p.xx * 5.0) - 0.5)); k = mix(k, vec3(0.5, 0.55, 0.58), crack_ * step(0.55, shiny) * 0.45) * (0.55 + 0.5 * dirt_); shiny *= 0.25; clear_ *= 0.45; diffuseColor.rgb = k;'); };
      const o = new THREE.InstancedMesh(g, m, 1); o.setMatrixAt(0, new THREE.Matrix4()); o.setColorAt(0, new THREE.Color('#ffffff')); o.visible = false; o.frustumCulled = false; o.receiveShadow = true; scene.add(o); wrecks[id] = { o, g, n, c };
    }
    // everything that flies around: glass, pieces of metal, leaves
    loose = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff' }), 150); loose.setColorAt(0, new THREE.Color('#ffffff')); loose.frustumCulled = false; loose.visible = false; scene.add(loose);
    wheel = new THREE.Group(); const tire = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.095, 10, 26), new THREE.MeshLambertMaterial({ color: '#17181a' })), hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.09, 20).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#a9adb2' })), bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.11), new THREE.MeshLambertMaterial({ color: '#55595e' })); wheel.add(tire, hub, bar); wheel.visible = false; scene.add(wheel);
    branch = new THREE.Group(); const bark = new THREE.MeshLambertMaterial({ color: '#5d4a38' }), leafy = new THREE.MeshLambertMaterial({ color: '#5f7d38', side: THREE.DoubleSide }); branch.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 1, 9).translate(0, 0.5, 0).rotateX(Math.PI / 2), bark)); branch.twigs = [0, 1, 2, 3].map((i) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 0.9, 6).translate(0, 0.45, 0).rotateX(Math.PI / 2 - 0.5), bark); q.rotation.y = (i % 2 ? 1 : -1) * 0.8; for (let k = 0; k < 9; k++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.11, 5), leafy); l.scale.y = 0.6; l.position.set((R() - 0.5) * 0.35, 0.16 + k * 0.045 + (R() - 0.5) * 0.15, 0.25 + k * 0.07); l.rotation.set(R() * 6, R() * 6, R() * 6); q.add(l); } branch.add(q); return q; }); branch.visible = false; scene.add(branch);
  }
  const tintOf = (q) => q.c || (q.c = new THREE.Color(q.color));
  const noise3 = (x, y, z) => { const s = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719) * 43758.5453; return s - Math.floor(s) - 0.5; }, step_ = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
  function crush(hit, low) {
    const w = wrecks[hit.type], { o, g, n, c } = w, p = g.attributes.position, e = g.attributes.extra, N = g.attributes.normal, B = g.attributes.bent, M = g.attributes.bentN, ix = hit.ix, iz = hit.iz, side = ix > 0 ? 1 : -1, Ct = Math.cos(hit.turn), St = Math.sin(hit.turn), axle = Math.abs(c.axle[0] - iz) < Math.abs(c.axle[1] - iz) ? c.axle[0] : c.axle[1];
    for (let i = 0; i < n; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (e.getX(i) === 1) { if (Math.sign(x) === side && Math.abs(z - axle) < c.wheel + 0.01) B.setXYZ(i, x - side * 0.3, c.wheel, axle); else B.setXYZ(i, x + Math.sign(x) * (0.10 + (y - c.wheel) * -0.35), y * 0.94, z); continue; }       // (one wheel is gone: it rolls away)
      const d = Math.hypot((z - iz) / 1.2, (x - ix) / 0.95), k = 1 - step_(0.55, 1.75, d), h = Math.max(0, y - low) / Math.max(0.1, c.H - low), r = noise3(x, y, z), q = noise3(z, x, y), far = Math.min(1, Math.abs(z - iz) / 2.4);
      const ox = x - ix, oz = z - iz, gap_ = sdf(ox * Ct + oz * St, ox * St - oz * Ct), lip = y > low + 0.1 ? Math.max(0, 0.34 - gap_) * 0.55 : 0, Y = y > low ? low + (y - low) * (1 - k * 0.42) * (1 - 0.10 * (1 - k)) - Math.min(lip, 0.2) : y; x += Math.sign(x) * k * 0.20 * (0.5 + Math.min(1, y)) + r * 0.09 * (0.35 + k); z += q * 0.11 * (0.35 + k); B.setXYZ(i, x, Y + noise3(y, z, x) * 0.10 * (0.3 + k) * (y > 0.35 ? 1 : 0) + far * far * 0.10 * (y > 0.3 ? 1 : 0.4) - 0.05 * k, z);
    }
    holeIn.holeAt.value.set(ix, iz, St, Ct); holeIn.holeLow.value = low + 0.05;
    // the inside: a dark floor and seats
    { const W = c.W - 0.34, L = c.L - 1.9, M_ = seats.parts, set = (m, x, y0, y1, z, w_, l) => { m.position.set(x, (y0 + y1) / 2, z); m.scale.set(w_, y1 - y0, l); }; set(M_[0], 0, 0.22, 0.27, 0, W, L); const top = Math.max(0.42, low - 0.06); let q = 1; for (const z of [0.25, -0.75]) for (const s of [1, -1]) { set(M_[q++], s * W * 0.24, 0.27, top, z, W * 0.40, 0.48); set(M_[q++], s * W * 0.24, 0.27, top + 0.42, z - 0.32, W * 0.40, 0.14); } seats.position.set(hit.x, hit.y, hit.z); seats.rotation.y = hit.turn; seats.visible = true; }
    B.needsUpdate = true; const shape = new THREE.BufferGeometry(); shape.setAttribute('position', B); shape.setIndex(g.index); shape.computeVertexNormals(); M.array.set(shape.attributes.normal.array); for (let i = 0; i < n; i++) if (e.getX(i) === 1) M.setXYZ(i, N.getX(i), N.getY(i), N.getZ(i)); M.needsUpdate = true;
    o.setColorAt(0, hit.color); o.instanceColor.needsUpdate = true; o.position.set(hit.x, hit.y, hit.z); o.rotation.y = hit.turn; o.scale.set(1, 1, 1); o.visible = true; wreck = { ...w, hit, low, spot: new THREE.Vector3() };
    const s = Math.sin(hit.turn), k = Math.cos(hit.turn), at = (x, z) => [hit.x + x * k + z * s, hit.z - x * s + z * k], top = hit.y + low + 0.3; wreck.at = at;
    const [wx, wz] = at(side * (c.W / 2 + 0.2), axle), a = hit.turn + side * Math.PI / 2 + (R() - 0.5) * 0.7; roll = { x: wx, y: hit.y + 0.33, z: wz, a, v: 6.5, vy: 3.2, spin: 0, lean: 0, floor: hit.y, t: 0 }; wheel.visible = true;
    for (let i = 0; i < 70; i++) { const q = R() * 6.283, v_ = 1.5 + R() * 6; parts.push({ kind: 'glass', x: hit.x + (R() - 0.5), y: top + R() * 0.5, z: hit.z + (R() - 0.5), vx: Math.cos(q) * v_, vy: 2 + R() * 5.5, vz: Math.sin(q) * v_, sx: 0.02 + R() * 0.05, sy: 0.006, sz: 0.02 + R() * 0.05, g: 15, drag: 0.4, floor: hit.y, color: R() < 0.5 ? '#bfe3ea' : '#eaf7fa' }); }
    for (let i = 0; i < 12; i++) { const q = R() * 6.283, v_ = 2 + R() * 5; parts.push({ kind: 'metal', x: hit.x, y: top, z: hit.z, vx: Math.cos(q) * v_, vy: 3 + R() * 5, vz: Math.sin(q) * v_, sx: 0.12 + R() * 0.32, sy: 0.018, sz: 0.08 + R() * 0.2, g: 16, drag: 0.2, floor: hit.y, color: i % 3 ? '#' + hit.color.getHexString() : '#2a2c30' }); }
    for (let i = 0; i < 40; i++) { const q = R() * 6.283, v_ = 3 + R() * 7; bit({ x: hit.x, y: top, z: hit.z, vx: Math.cos(q) * v_, vy: 1 + R() * 6, vz: Math.sin(q) * v_, size: 0.018 + R() * 0.02, grow: 0.3, end: 0.35 + R() * 0.5, k: 1, r: 1, gr: 0.72, b: 0.25, drag: 0.6, g: 12, water: 1, floor: hit.y }); }       // sparks
    dust(hit.x, hit.y, hit.z, 34, 6, 1.4, 0.8);
  }
  // ---------- a tree catches you: leaves fly everywhere, and the tree shakes ----------
  function treeHit(e, p) {
    reset(); on = true; t = 0; now = { kind: 'tree', x: p.x, y: e.tree.y, z: p.z, wet: false, wave: 0, leaf: e.tree.color }; const many = e.chute ? 34 : 90, k = new THREE.Color(e.tree.color), h = {}; k.getHSL(h);
    for (let i = 0; i < many; i++) { const a = R() * 6.283, v_ = (e.chute ? 1.5 : 3.5) * R(); parts.push({ kind: 'leaf', x: p.x + (R() - 0.5) * 2, y: p.y + (R() - 0.2) * 3, z: p.z + (R() - 0.5) * 2, vx: Math.cos(a) * v_, vy: 1 + R() * (e.chute ? 2 : 5), vz: Math.sin(a) * v_, sx: 0.07 + R() * 0.09, sy: 0.006, sz: 0.05 + R() * 0.06, g: 3.2, drag: 2.3, floor: e.tree.y, wave: R() * 6, color: '#' + k.setHSL(h.h + (R() - 0.5) * 0.05, h.s, h.l * (0.7 + R() * 0.7)).getHexString() }); }
    const q = e.hang, len = Math.hypot(q.x - e.tree.x, q.z - e.tree.z) + 0.9, y0 = q.hang - 1.1; branch.position.set(e.tree.x, y0, e.tree.z); branch.lookAt(q.x + q.ox * 0.9, q.hang + 0.18, q.z + q.oz * 0.9); branch.children[0].scale.z = len; branch.twigs.forEach((w, i) => w.position.set(0, 0, len * (0.66 + i * 0.1))); branch.visible = true;
    shaking = { t: 0, hard: e.chute ? 0.5 : 1, a: Math.atan2(p.x - e.tree.x, p.z - e.tree.z), x: e.tree.x, y: e.tree.y, z: e.tree.z, all: e.tree.meshes.map(([m, i]) => { const old = new THREE.Matrix4(); m.getMatrixAt(i, old); return { m, i, old }; }) };
  }
  const mS = new THREE.Matrix4(), mT = new THREE.Matrix4(), ax = new THREE.Vector3();
  function shakeTree(dt) {
    const s = shaking; if (!s) return; s.t += dt; const over = s.t > 4, a = over ? 0 : (Math.sin(s.t * 9) * 0.085 + 0.05) * s.hard * Math.exp(-s.t * 1.25); mS.makeRotationAxis(ax.set(Math.cos(s.a), 0, -Math.sin(s.a)), a); mT.makeTranslation(s.x, s.y, s.z).multiply(mS).multiply(mS.makeTranslation(-s.x, -s.y, -s.z));
    for (const q of s.all) { if (!q.m.parent) continue; q.m.setMatrixAt(q.i, over ? q.old : mS.multiplyMatrices(mT, q.old)); q.m.instanceMatrix.updateRange.offset = q.i * 16; q.m.instanceMatrix.updateRange.count = 16; q.m.instanceMatrix.needsUpdate = true; } if (over) shaking = null;
  }
  // you fall out of the tree: the branch breaks, and more leaves come down
  function snap(p) {
    branch.visible = false; const c = now ? new THREE.Color(now.leaf) : new THREE.Color('#6f8a42'), h = {}; c.getHSL(h);
    for (let i = 0; i < 46 && parts.length < 148; i++) { const wood = i < 9, a = R() * 6.283, v_ = R() * 2.4; parts.push({ kind: 'leaf', x: p.x + (R() - 0.5) * 1.6, y: p.y + R() * 2, z: p.z + (R() - 0.5) * 1.6, vx: Math.cos(a) * v_, vy: R() * 2, vz: Math.sin(a) * v_, sx: wood ? 0.3 + R() * 0.5 : 0.07 + R() * 0.09, sy: wood ? 0.03 : 0.006, sz: wood ? 0.03 : 0.05 + R() * 0.06, g: wood ? 13 : 3.2, drag: wood ? 0.3 : 2.3, floor: now ? now.y : 0, wave: R() * 6, color: wood ? '#5f4630' : '#' + c.setHSL(h.h + (R() - 0.5) * 0.05, h.s, h.l * (0.7 + R() * 0.7)).getHexString() }); }
  }
  function oof(e, p) { if (!now) return; now.x = p.x; now.y = e.floor; now.z = p.z; if (e.water) splash(p.x, e.floor, p.z, 0.6); else dust(p.x, e.floor, p.z, 22, 3.2, 0.8, 0.5); now.down = t; now.kind = 'oof'; }
  function stillTree() { if (!shaking) return; shaking.t = 99; shakeTree(0); }

  const bit = (o) => { if (bits.length < MAX) bits.push({ t: 0, drag: 3, g: 0, spin: R() * 6.3, turn: (R() - 0.5) * 1.5, grow: 1, water: 0, ...o }); };
  function dust(x, y, z, n, out, up, big) { for (let i = 0; i < n; i++) { const a = R() * 6.283, s = out * (0.35 + R()), c = 0.55 + R() * 0.16; bit({ x: x + Math.cos(a) * 0.3, y: y + 0.1 + R() * 0.3, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * s, vy: up * R(), vz: Math.sin(a) * s, size: big * (0.35 + R() * 0.5), grow: 2.6, end: 1.1 + R() * 1.7, k: 0.5, r: c, gr: c * 0.93, b: c * 0.82, drag: 3.4, g: -0.25 }); } }
  function throwStones(x, y, z, n, p) { for (let i = 0; i < n && rocks.length < 30; i++) { const a = R() * 6.283, s = p * (0.4 + R()); rocks.push({ x, y: y + 0.1, z, vx: Math.cos(a) * s, vy: p * (0.7 + R() * 1.3), vz: Math.sin(a) * s, size: 0.025 + R() * R() * 0.11, rx: R() * 6, ry: R() * 6, w: (R() - 0.5) * 20, floor: y }); } }
  function splash(x, y, z, p) {
    for (let i = 0; i < 190; i++) { const a = R() * 6.283, mid = i % 3 === 0, s = mid ? R() * 1.6 : 2.2 + R() * 4.2; bit({ x: x + Math.cos(a) * 0.4, y: y + 0.1, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * s * p, vy: (mid ? 6 + R() * 7 : 4 + R() * 5) * p, vz: Math.sin(a) * s * p, size: 0.022 + R() * R() * 0.085, grow: 0.8, end: 2.4, k: 0.9, r: 0.86, gr: 0.94, b: 1, drag: 0.35, g: 12, water: 1, floor: y }); }
    for (let i = 0; i < 36; i++) { const a = R() * 6.283, s = 1.5 + R() * 3; bit({ x, y: y + 0.3, z, vx: Math.cos(a) * s * p, vy: (2 + R() * 6) * p, vz: Math.sin(a) * s * p, size: 0.4 + R() * 0.5, grow: 2.2, end: 0.7 + R() * 0.8, k: 0.5, r: 0.9, gr: 0.95, b: 1, drag: 1.6, g: 5, floor: y }); }
    now.wet = true; now.wave = 0;
  }
  function crackAt(x, y, z, size) {       // lie flat on the ground, also on a hill
    const f = (a, b) => SD.World.floorAt(x + a, z + b, y + 1).y, e = 0.6, n = v.set(f(-e, 0) - f(e, 0), e * 2, f(0, -e) - f(0, e)); if (Math.hypot(n.x, n.z) > 2.2) n.set(0, 1, 0); n.normalize();
    cracks.position.set(x, y, z).addScaledVector(n, 0.035); cracks.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); cracks.rotateZ(R() * 6); cracks.scale.setScalar(size); cracks.visible = true;
  }

  function start(e, p) {
    reset(); on = true; t = 0; now = { kind: e.kind, x: p.x, y: e.floor, z: p.z, wet: false, wave: 0 };
    if (e.kind === 'water') splash(p.x, e.floor, p.z, 1);
    else if (e.kind === 'car') { const at = new THREE.Vector3(p.x, p.y, p.z), q = SD.Player.pos; shapeOf(e.head ? null : SD.Player.outline(false), at, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), 0.004); crush(e.car, SD.Player.crash.low); now.y = e.floor; }
    else if (e.kind === 'wall') { dust(p.x, p.y + 1, p.z, 26, 2.6, 1.5, 0.6); const w = SD.Player.crash.wall; if (w && w.flat) { holeInWall(p, w); throwStones(p.x + w.x * 0.3, p.y + 1, p.z + w.z * 0.3, 22, 2.4); } }
    else { holeInGround(p, e.floor, e.kind === 'head'); crackAt(p.x, e.floor, p.z, e.kind === 'head' ? 4.2 : 3.4); dust(p.x, e.floor, p.z, e.kind === 'head' ? 54 : 44, e.kind === 'head' ? 6 : 8, e.kind === 'head' ? 3.5 : 1.6, e.kind === 'head' ? 1 : 0.85); throwStones(p.x, e.floor, p.z, e.kind === 'head' ? 30 : 14, e.kind === 'head' ? 3.4 : 2.2); }
  }
  // after a wall: you fall down and hit the street (or the water)
  function thud(e, p) { now.x = p.x; now.y = e.floor; now.z = p.z; if (e.water) splash(p.x, e.floor, p.z, 0.8); else { crackAt(p.x, e.floor, p.z, 3); dust(p.x, e.floor, p.z, 30, 5, 1.2, 0.7); throwStones(p.x, e.floor, p.z, 8, 1.8); } now.down = t; }
  function reset() { stillTree(); on = false; now = null; bits = []; rocks = []; parts = []; roll = null; if (wreck) wreck.o.visible = false; wreck = null; SD.World.bare(null); for (const m of [hole, lid, seats, puffs, stones, cracks, stars, loose, wheel, branch, ...rings]) if (m) m.visible = false; }

  function update(dt, cam) {
    if (!on) return; t += dt; const P = SD.Player;
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.end || (b.water && b.y < b.floor)) { bits.splice(i, 1); continue; } const k = Math.exp(-b.drag * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * (b.water ? 1 : k) - b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (!b.water && b.y < now.y + 0.05) b.y = now.y + 0.05; b.spin += b.turn * dt; }
    shakeTree(dt);
    // the flat car: it bounces a bit, and smoke (and a little fire) comes out of the front
    if (wreck) {
      const q = Math.exp(-t * 5) * Math.sin(t * 26) * 0.10; wreck.o.scale.y = 1 + q; if ((puffT -= dt) < 0) { puffT = 0.065; const c = wreck.c, [x, z] = wreck.at((R() - 0.5) * 0.8, c.L / 2 - 0.75), y = wreck.hit.y + Math.min(1, c.belt), d = 0.10 + R() * 0.12; bit({ x, y, z, vx: 0.35 + (R() - 0.5) * 0.3, vy: 1.3 + R() * 0.8, vz: (R() - 0.5) * 0.4, size: 0.22 + R() * 0.16, grow: 4.2, end: 1.7 + R() * 0.9, k: 0.55 * Math.min(1, t * 1.5), r: d, gr: d, b: d * 1.05, drag: 0.25, g: -0.25 });
        if (t > 0.5) bit({ x: x + (R() - 0.5) * 0.3, y: y - 0.05, z: z + (R() - 0.5) * 0.3, vx: 0, vy: 0.9 + R() * 0.8, vz: 0, size: 0.13 + R() * 0.11, grow: 0.25, end: 0.35 + R() * 0.25, k: 0.9, r: 1, gr: 0.42 + R() * 0.3, b: 0.06, drag: 0.5, g: -0.8 }); }
    }
    if (roll) {
      const q = roll; q.t += dt; q.v *= Math.exp(-0.75 * dt); q.vy -= 14 * dt; q.y += q.vy * dt; if (q.y < q.floor + 0.33) { q.y = q.floor + 0.33; q.vy = Math.abs(q.vy) > 1 ? -q.vy * 0.45 : 0; } const fall = step_(1.9, 2.7, q.t); q.lean = fall * Math.PI / 2; q.a += dt * (0.25 + fall * 2.2) * (q.t < 2.7 ? 1 : 0); const go = q.v * (1 - fall) * dt, x = q.x + Math.sin(q.a) * go, z = q.z + Math.cos(q.a) * go; if (SD.World.inWall(x, q.y, z, 0.35)) { q.a += Math.PI; q.v *= 0.5; } else { q.x = x; q.z = z; } q.spin += go / 0.33;
      wheel.position.set(q.x, q.y - 0.27 * fall, q.z); wheel.rotation.order = 'YXZ'; wheel.rotation.set(0, q.a + Math.PI / 2, -q.spin); wheel.rotateOnWorldAxis(ax.set(Math.sin(q.a), 0, Math.cos(q.a)), q.lean);
    }
    for (const q of parts) { if (q.still) continue; if (q.r === undefined) { q.r = R() * 6; q.s = R() * 6; q.w = (R() - 0.5) * (q.kind === 'leaf' ? 7 : 24); } const k = Math.exp(-q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt; q.r += q.w * dt; q.s += q.w * 0.6 * dt; const f = q.kind === 'leaf' ? Math.sin(t * 5 + q.wave) * 0.9 : 0; q.x += (q.vx + f) * dt; q.y += q.vy * dt; q.z += (q.vz + f * 0.6) * dt; if (q.y < q.floor + 0.02) { q.y = q.floor + 0.02; if (q.kind === 'leaf' || Math.abs(q.vy) < 1.2) { q.still = true; q.r = 0; q.s = 0; } q.vy *= -0.3; q.vx *= 0.5; q.vz *= 0.5; } }
    loose.visible = parts.length > 0; if (loose.visible) { loose.count = Math.min(150, parts.length); for (let i = 0; i < loose.count; i++) { const q = parts[i]; ob.position.set(q.x, q.y, q.z); ob.rotation.set(q.r || 0, i * 1.7, q.s || 0); ob.scale.set(q.sx, q.sy, q.sz); ob.updateMatrix(); loose.setMatrixAt(i, ob.matrix); loose.setColorAt(i, tintOf(q)); } loose.instanceMatrix.needsUpdate = loose.instanceColor.needsUpdate = true; }
    // sinking: bubbles come up
    if (now.wet && t > 1.2 && P.state === 'splat' && (glug -= dt) < 0) { glug = 0.05 + R() * 0.1; const a = R() * 6.3, d = R() * 0.55, s = 0.03 + R() * 0.07; bit({ x: now.x + Math.cos(a) * d, y: now.y + 0.02, z: now.z + Math.sin(a) * d, vx: 0, vy: 0.05, vz: 0, size: s, end: 0.35 + R() * 0.5, k: 0.85, r: 0.9, gr: 0.96, b: 1, water: 1, floor: -1e9 }); }
    // far ones first, so the see-through clouds look right
    const c = cam.position; for (const b of bits) b.d = (b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (b.z - c.z) ** 2; bits.sort((a, b) => b.d - a.d);
    bits.forEach((b, i) => { const q = b.t / b.end; data.setXYZW(i, b.x, b.y, b.z, b.size * (1 + (b.grow - 1) * (1 - (1 - q) ** 2))); tint.setXYZW(i, b.r, b.gr, b.b, b.k * (b.water ? 1 : Math.min(1, b.t * 14) * (1 - q) ** 1.3)); spin.setXY(i, b.spin, b.water); });
    puffs.material.uniforms.low.value = now.y; puffs.visible = bits.length > 0; puffs.geometry.instanceCount = Math.max(1, bits.length); data.needsUpdate = tint.needsUpdate = spin.needsUpdate = true;
    for (const r of rocks) { if (r.still) continue; r.vy -= 16 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.rx += r.w * dt; r.ry += r.w * 0.7 * dt; if (r.y < r.floor + r.size * 0.5) { r.y = r.floor + r.size * 0.5; if (Math.abs(r.vy) < 1.3) r.still = true; r.vy *= -0.35; r.vx *= 0.55; r.vz *= 0.55; r.w *= 0.5; } }
    stones.visible = rocks.length > 0; stones.count = rocks.length; rocks.forEach((r, i) => { ob.position.set(r.x, r.y, r.z); ob.rotation.set(r.rx, r.ry, 0); ob.scale.setScalar(r.size); ob.updateMatrix(); stones.setMatrixAt(i, ob.matrix); }); stones.instanceMatrix.needsUpdate = true;
    // dizzy!
    const from = now.kind === 'head' ? 1.9 : now.kind === 'belly' ? 0.75 : (now.kind === 'wall' || now.kind === 'oof') && !now.wet && now.down ? now.down + (now.kind === 'oof' ? 0.2 : 0.5) : 1e9, s = U.smooth(from, from + 0.3, t); stars.visible = s > 0.01 && (P.state === 'splat' || (now.kind === 'oof' && P.state === 'tree'));
    if (stars.visible) { const h = P.head(v); for (let i = 0; i < 5; i++) { const a = t * 3.6 + i / 5 * 6.283; ob.position.set(h.x + Math.cos(a) * 0.42, h.y + 0.38 + Math.sin(a * 2 + 1) * 0.05, h.z + Math.sin(a) * 0.42); ob.rotation.set(0, t * 4 + i, 0); ob.scale.setScalar(0.10 * s); ob.updateMatrix(); stars.setMatrixAt(i, ob.matrix); } stars.instanceMatrix.needsUpdate = true; }
    if (now.wet) { now.wave += dt; rings.forEach((m, i) => { const q = now.wave - i * 0.35, k = q / 2.6; m.visible = q > 0 && k < 1; if (m.visible) { m.position.set(now.x, now.y + 0.04, now.z); m.scale.setScalar(0.5 + Math.sqrt(k) * (6.5 - i)); m.rotation.z = i * 2; m.material.opacity = 0.8 * (1 - k) ** 1.4; } }); }
  }
  return { build, buildWrecks, start, thud, treeHit, snap, oof, update, reset, get on() { return on; } };
})();
