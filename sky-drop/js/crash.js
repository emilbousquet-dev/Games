// ============================================================
//  SKY DROP: CRASH EFFECTS
//  Dust, flying stones, cracks in the ground, dizzy stars, and a big splash with bubbles.
//  (How your body moves in a crash is in player.js)
// ============================================================
SD.Crash = (function () {
  const U = SD.U, R = Math.random, MAX = 260;
  let puffs, data, tint, spin, stones, cracks, stars, rings = [], bits = [], rocks = [], t = 0, on = false, now = null, glug = 0;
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
    else if (e.kind === 'wall') dust(p.x, p.y + 1, p.z, 16, 2.2, 1.5, 0.5);
    else { crackAt(p.x, e.floor, p.z, e.kind === 'head' ? 4.2 : 3.4); dust(p.x, e.floor, p.z, e.kind === 'head' ? 54 : 44, e.kind === 'head' ? 6 : 8, e.kind === 'head' ? 3.5 : 1.6, e.kind === 'head' ? 1 : 0.85); throwStones(p.x, e.floor, p.z, e.kind === 'head' ? 30 : 14, e.kind === 'head' ? 3.4 : 2.2); }
  }
  // after a wall: you fall down and hit the street (or the water)
  function thud(e, p) { now.x = p.x; now.y = e.floor; now.z = p.z; if (e.water) splash(p.x, e.floor, p.z, 0.8); else { crackAt(p.x, e.floor, p.z, 3); dust(p.x, e.floor, p.z, 30, 5, 1.2, 0.7); throwStones(p.x, e.floor, p.z, 8, 1.8); } now.down = t; }
  function reset() { on = false; now = null; bits = []; rocks = []; for (const m of [puffs, stones, cracks, stars, ...rings]) if (m) m.visible = false; }

  function update(dt, cam) {
    if (!on) return; t += dt; const P = SD.Player;
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.end || (b.water && b.y < b.floor)) { bits.splice(i, 1); continue; } const k = Math.exp(-b.drag * dt); b.vx *= k; b.vz *= k; b.vy = b.vy * (b.water ? 1 : k) - b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (!b.water && b.y < now.y + 0.05) b.y = now.y + 0.05; b.spin += b.turn * dt; }
    // sinking: bubbles come up
    if (now.wet && t > 1.2 && P.state === 'splat' && (glug -= dt) < 0) { glug = 0.05 + R() * 0.1; const a = R() * 6.3, d = R() * 0.55, s = 0.03 + R() * 0.07; bit({ x: now.x + Math.cos(a) * d, y: now.y + 0.02, z: now.z + Math.sin(a) * d, vx: 0, vy: 0.05, vz: 0, size: s, end: 0.35 + R() * 0.5, k: 0.85, r: 0.9, gr: 0.96, b: 1, water: 1, floor: -1e9 }); }
    // far ones first, so the see-through clouds look right
    const c = cam.position; for (const b of bits) b.d = (b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (b.z - c.z) ** 2; bits.sort((a, b) => b.d - a.d);
    bits.forEach((b, i) => { const q = b.t / b.end; data.setXYZW(i, b.x, b.y, b.z, b.size * (1 + (b.grow - 1) * (1 - (1 - q) ** 2))); tint.setXYZW(i, b.r, b.gr, b.b, b.k * (b.water ? 1 : Math.min(1, b.t * 14) * (1 - q) ** 1.3)); spin.setXY(i, b.spin, b.water); });
    puffs.material.uniforms.low.value = now.y; puffs.visible = bits.length > 0; puffs.geometry.instanceCount = Math.max(1, bits.length); data.needsUpdate = tint.needsUpdate = spin.needsUpdate = true;
    for (const r of rocks) { if (r.still) continue; r.vy -= 16 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.rx += r.w * dt; r.ry += r.w * 0.7 * dt; if (r.y < r.floor + r.size * 0.5) { r.y = r.floor + r.size * 0.5; if (Math.abs(r.vy) < 1.3) r.still = true; r.vy *= -0.35; r.vx *= 0.55; r.vz *= 0.55; r.w *= 0.5; } }
    stones.visible = rocks.length > 0; stones.count = rocks.length; rocks.forEach((r, i) => { ob.position.set(r.x, r.y, r.z); ob.rotation.set(r.rx, r.ry, 0); ob.scale.setScalar(r.size); ob.updateMatrix(); stones.setMatrixAt(i, ob.matrix); }); stones.instanceMatrix.needsUpdate = true;
    // dizzy!
    const from = now.kind === 'head' ? 1.9 : now.kind === 'belly' ? 0.75 : now.kind === 'wall' && !now.wet && now.down ? now.down + 0.5 : 1e9, s = U.smooth(from, from + 0.3, t); stars.visible = s > 0.01 && P.state === 'splat';
    if (stars.visible) { const h = P.head(v); for (let i = 0; i < 5; i++) { const a = t * 3.6 + i / 5 * 6.283; ob.position.set(h.x + Math.cos(a) * 0.42, h.y + 0.38 + Math.sin(a * 2 + 1) * 0.05, h.z + Math.sin(a) * 0.42); ob.rotation.set(0, t * 4 + i, 0); ob.scale.setScalar(0.10 * s); ob.updateMatrix(); stars.setMatrixAt(i, ob.matrix); } stars.instanceMatrix.needsUpdate = true; }
    if (now.wet) { now.wave += dt; rings.forEach((m, i) => { const q = now.wave - i * 0.35, k = q / 2.6; m.visible = q > 0 && k < 1; if (m.visible) { m.position.set(now.x, now.y + 0.04, now.z); m.scale.setScalar(0.5 + Math.sqrt(k) * (6.5 - i)); m.rotation.z = i * 2; m.material.opacity = 0.8 * (1 - k) ** 1.4; } }); }
  }
  return { build, start, thud, update, reset, get on() { return on; } };
})();
