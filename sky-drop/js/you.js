// ============================================================
//  SKY DROP: YOU!
//  The body of the skydiver, the helmet, the goggles and the backpack with the parachute.
//  A pose is a list of directions: "upper arm points there, lower arm points there".
//  The computer turns the bones, and slowly moves from one pose to the next one.
// ============================================================
SD.buildYou = function () {
  const PP = SD.People, D = SD.YOU, HD = SD.HD, B = PP.B, V = (x, y, z) => new THREE.Vector3(x, y, z), who = { ...PP.unpack({ ...D.body, bind: D.bind, tall: D.tall }) }, P = who.P, N = PP.BONES, id = Object.fromEntries(N.map((n, i) => [n, i]));
  const group = new THREE.Group(), film = new Float32Array(B * 12), tex = PP.table(film, 1), wind = { value: 0 }, gear = [], todo = [];
  // ---------- body and head ----------
  // front = for your arms in first person: always drawn in front of everything else
  const FRONT = '#include <project_vertex>\ngl_Position.z = gl_Position.z * 0.02 - gl_Position.w * 0.98;', look = (pic, bump, rough, film_ = tex, front = false) => {
    const m = new THREE.MeshStandardMaterial({ map: HD.blank(40, 45, 60), normalMap: HD.blank(128, 128, 200), side: THREE.FrontSide, envMap: HD.env, envMapIntensity: 0.45 }); m.normalScale.set(1, -1);
    if (!front) { HD.get(pic, '', (im) => { if (im) { m.map = HD.texture(im, true, 8); } }); HD.get(bump, '', (im) => { if (im) { m.normalMap = HD.texture(im, false, 8); } }); } m.customProgramCacheKey = () => 'you' + rough + front;
    m.onBeforeCompile = (s) => {
      if (front === true) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', FRONT);
      s.uniforms.wind = wind; s.uniforms.time = HD.time; PP.skinned(s, film_, { head: 'uniform float wind, time;', first: 'skin_ = skinAt(0.0);', now: 'skin_', more: rough ? 'transformed += objectNormal * wind * (sin(position.y * 46.0 + time * 61.0) * sin(position.x * 52.0 - time * 47.0) * 0.5 + 0.5) * 0.011 * step(0.12, position.y);' : '' });     // the suit flutters in the wind
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale;')).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;').replace('#include <metalnessmap_fragment>', rough ? 'float metalnessFactor = smoothstep(0.48, 0.36, roughnessFactor) * 0.85;' : 'float metalnessFactor = 0.0;');
    };
    return m;
  };
  const suit = look('you_body', 'you_bump', true), skin = look('you_head', 'you_headbump', false); let bodyAt = null, headGeo = null;
  for (const [d, m] of [[D.body, suit], [D.head, skin]]) { const u = PP.unpack({ ...d, bind: D.bind }), g = new THREE.BufferGeometry(); g.setIndex(u.lods[0]); for (const a in u.at) g.setAttribute(a, u.at[a]); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; group.add(o); if (d === D.head) { who.head = u.at; headGeo = g; } else bodyAt = { at: u.at, ix: u.lods[0], geo: g }; }

  // ---------- gear: things that are fixed to one bone ----------
  const fix = (bone) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; gear.push([g, id[bone]]); group.add(g); return g; }, put = (to, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; to.add(m); return m; };
  const gloss = (c, r, metal, more) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: metal || 0, envMap: HD.env || null, envMapIntensity: 0.8, ...more }), rubber = gloss('#15171a', 0.6), canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; return t; };
  // a sheet that is bent into a shape: f(u, v) gives the spot
  const sheet = (n, m, f) => { const p = [], uv = [], ix = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { p.push(...f(i / n, j / m)); uv.push(i / n, j / m); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  {   // how big is the head?
    const a = who.head.position, bo = who.head.bone, lo = V(9, 9, 9), hi = V(-9, -9, -9), v = V(0, 0, 0), chin = P[id.head].y + 0.03; for (let i = 0; i < a.count; i++) if (bo.getX(i) === id.head) { v.fromBufferAttribute(a, i); if (v.y > chin + 0.06) { lo.min(v); hi.max(v); } }
    const c = V(0, hi.y - 0.118, (lo.z + hi.z) / 2 - 0.006), rx = (hi.x - lo.x) / 2 + 0.012, ry = 0.118 + 0.02, rz = (hi.z - lo.z) / 2 + 0.016, g = fix('head'); who.eye = { c, rx, rz };
    // helmet: open at the face. "low" = how far down the shell goes, in every direction
    const low = (f) => { const q = Math.abs(f); return 0.30 - 1.02 * smooth(0.86, 1.26, q) + 0.16 * smooth(1.9, 2.9, q); }, at = (f, t, out) => { const k = Math.cos(t), sq = 1 + 0.05 * Math.sin(2 * f) ** 2; return [c.x + Math.sin(f) * k * (rx + out) * sq, c.y + Math.sin(t) * (ry + out), c.z + Math.cos(f) * k * (rz + out) * sq]; };
    const paint = canvas(1024, 512, (x, w, h) => { x.fillStyle = '#f3f4f6'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4570a'; x.beginPath(); for (const s of [0, 1]) { x.rect(s * w - 74, 0, 148, h); } x.rect(w / 2 - 74, 0, 148, h); x.fill(); x.fillStyle = '#1b2540'; for (const q of [0, w / 2, w]) { x.fillRect(q - 92, 0, 10, h); x.fillRect(q + 82, 0, 10, h); } x.fillStyle = '#1b2540'; x.font = 'italic 900 34px sans-serif'; x.textAlign = 'center'; for (const q of [w * 0.20, w * 0.80]) x.fillText('SKY DROP', q, h * 0.66); x.fillStyle = '#22262d'; x.fillRect(0, h - 26, w, 26); });
    paint.flipY = false; put(g, sheet(96, 26, (u, v) => { const f = (u * 2 - 1) * Math.PI; return at(f, Math.PI / 2 - v * (Math.PI / 2 - low(f)), 0.010); }), gloss('#ffffff', 0.22, 0, { map: paint, side: THREE.DoubleSide }));
    const rim = []; for (let i = 0; i < 120; i++) { const f = (i / 120 * 2 - 1) * Math.PI; rim.push(V(...at(f, low(f), 0.005))); } put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 180, 0.0075, 8, true), rubber);
    for (const s of [-1, 1]) { const q = [V(...at(s * 1.5, low(1.5), 0)), V(s * 0.071, c.y - 0.112, c.z + 0.030), V(s * 0.048, c.y - 0.138, c.z + 0.050), V(0, c.y - 0.149, c.z + 0.064)]; put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 24, 0.0038, 6), rubber); }       // the strap under your chin
    // goggles: a shiny orange lens in a black frame, and a strap around the helmet
    const ey = c.y - 0.012, W = 1.12, edge = (f, v) => { const t = Math.pow(Math.min(1, Math.abs(f) / W), 6), up = 0.040 * (1 - 0.45 * t), dn = -0.040 * (1 - 0.45 * t) + 0.020 * Math.exp(-((f / 0.24) ** 2)); return dn + (up - dn) * v; }, lens = (f, v, out) => { const y = edge(f, v), b = 1 - 1.2 * (y * y) / 0.01 * 0.10; return [c.x + Math.sin(f) * (rx + 0.004 + out) * b, ey + y, c.z + Math.cos(f) * (rz + 0.010 + out) * b]; };
    put(g, sheet(40, 10, (u, v) => lens((u * 2 - 1) * W, v, 0.012)), new THREE.MeshStandardMaterial({ color: '#ff8a2a', roughness: 0.06, metalness: 0.92, envMap: HD.env || null, envMapIntensity: 1.5, side: THREE.DoubleSide }));
    const ring = []; for (let i = 0; i <= 40; i++) ring.push(V(...lens((i / 20 - 1) * W, 1, 0.010))); for (let i = 1; i < 6; i++) ring.push(V(...lens(W, 1 - i / 6, 0.010))); for (let i = 40; i >= 0; i--) ring.push(V(...lens((i / 20 - 1) * W, 0, 0.010))); for (let i = 1; i < 6; i++) ring.push(V(...lens(-W, i / 6, 0.010))); put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 220, 0.0062, 8, true), rubber);
    for (const v of [0, 1]) put(g, sheet(40, 1, (u, k) => lens((u * 2 - 1) * W, v, k ? 0.010 : -0.014)), gloss('#15171a', 0.8, 0, { side: THREE.DoubleSide })); put(g, sheet(60, 2, (u, v) => { const f = W - 0.05 + u * (Math.PI * 2 - 2 * W + 0.1), q = at(f, 0, 0.0135), t = (v - 0.5) * 0.030; return [q[0], ey + 0.006 * Math.sin(u * Math.PI) + t, q[2]]; }), gloss('#1b2540', 0.75, 0, { side: THREE.DoubleSide }));
  }
  {   // the backpack: your parachute is folded inside
    const g = fix('chest'), y0 = 0.985, y1 = 1.50, c = (v) => { const e = Math.pow(Math.abs(v * 2 - 1), 5), fat = 1 - 0.16 * Math.exp(-(((v - 0.60) / 0.022) ** 2)) - 0.10 * Math.exp(-(((v - 0.14) / 0.018) ** 2)); return { w: 0.150 * (1 - 0.30 * e) * (0.94 + 0.08 * v), d: 0.083 * (1 - 0.55 * e) * fat * (1.08 - 0.22 * v) }; };
    const skin = canvas(1024, 1024, (x, w, h) => { x.fillStyle = '#1a1d23'; x.fillRect(0, 0, w, h); const box = (a, b, c_, d, col, r = 26) => { x.fillStyle = col; x.beginPath(); x.roundRect(a * w, b * h, c_ * w, d * h, r); x.fill(); x.lineWidth = 7; x.strokeStyle = '#e9ebee'; x.stroke(); x.setLineDash([9, 7]); x.lineWidth = 2.5; x.strokeStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.roundRect(a * w + 15, b * h + 15, c_ * w - 30, d * h - 30, r - 10); x.stroke(); x.setLineDash([]); };      // u = around the pack (0.25 = the back), v = from the bottom to the top
      box(0.09, 0.05, 0.32, 0.33, '#f4570a'); box(0.09, 0.44, 0.32, 0.50, '#f0338f'); box(0.155, 0.50, 0.19, 0.27, '#1b2540'); x.fillStyle = '#fff'; x.font = 'italic 900 64px sans-serif'; x.textAlign = 'center'; x.fillText('SKY', 0.25 * w, 0.62 * h); x.fillText('DROP', 0.25 * w, 0.70 * h); x.fillStyle = '#c9ced6'; x.beginPath(); x.arc(0.25 * w, 0.40 * h, 12, 0, 7); x.fill(); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},.05)`; x.fillRect(Math.random() * w, Math.random() * h, 3, 1.5); } });
    skin.flipY = false; const pw = (a) => Math.sign(a) * Math.pow(Math.abs(a), 0.55), far = [0]; for (let i = 1; i <= 720; i++) { const q = (j) => { const a = (j / 720 - 0.5) * Math.PI * 2; return [pw(Math.sin(a)) * 0.15, pw(Math.cos(a)) * 0.083]; }, [x0, z0] = q(i - 1), [x1, z1] = q(i); far.push(far[i - 1] + Math.hypot(x1 - x0, z1 - z0)); }
    const turn = (u) => { const w = (((u + 0.25) % 1)) * far[720]; let i = 1; while (i < 720 && far[i] < w) i++; return ((i - (far[i] - w) / (far[i] - far[i - 1] || 1)) / 720 - 0.5) * Math.PI * 2; };       // the same step size everywhere, so the letters don't get stretched
    put(g, sheet(64, 72, (u, v_) => { const v = 1 - v_, k = c(v), a = turn(u), s = v < 0.02 || v > 0.98 ? 0.0001 + 0.999 * smooth(0, 0.02, Math.min(v, 1 - v)) : 1; return [-pw(Math.sin(a)) * k.w * s, y0 + (y1 - y0) * v, -0.158 + 0.028 * smooth(0.55, 1, v) - 0.012 * smooth(0.4, 0, v) - pw(Math.cos(a)) * k.d * s]; }), gloss('#ffffff', 0.78, 0, { map: skin, side: THREE.DoubleSide, envMapIntensity: 0.25 }));
    put(g, new THREE.SphereGeometry(0.019, 16, 12), gloss('#ffc21a', 0.35)).position.set(-0.13, 1.0, -0.20);           // the little ball you pull to open it
  }

  // ---------- poses ----------
  const rest = N.map((_, i) => { const c = PP.UP.indexOf(i); return c < 0 ? null : P[c].clone().sub(P[i]).normalize(); }); rest[id.legL] = P[id.kneeL].clone().sub(P[id.legL]).normalize(); rest[id.legR] = P[id.kneeR].clone().sub(P[id.legR]).normalize(); rest[id.handL] = rest[id.elbowL]; rest[id.handR] = rest[id.elbowR];
  const quats = () => Array.from({ length: B }, () => new THREE.Quaternion()), goal = quats(), now = quats(), other = quats(), e = new THREE.Euler(), a1 = V(0, 0, 0), a2 = V(0, 0, 0), q1 = new THREE.Quaternion(), hips = P[0].clone();
  // body = [bend of the back, tilt, twist], head = [nod, tilt, turn]; arms and legs are directions: [out to the side, up, forward]
  function aim(out, p, lean = 0) {
    const b = p.body || [0, 0, 0], h = p.head || [0, 0, 0]; out[0].identity(); ['spine', 'belly', 'chest'].forEach((n, i) => out[id[n]].setFromEuler(e.set(b[0] * (i + 1) / 3, b[2] * (i + 1) / 3, b[1] * (i + 1) / 3))); q1.setFromEuler(e.set(h[0] * 0.45, h[2] * 0.45, h[1] * 0.45)); out[id.neck].copy(out[id.chest]).multiply(q1); q1.setFromEuler(e.set(h[0] * 0.55, h[2] * 0.55, h[1] * 0.55)); out[id.head].copy(out[id.neck]).multiply(q1);
    for (const s of [1, -1]) {
      const S = s > 0 ? 'L' : 'R', set = (bone, d, pull) => { const i = id[bone + S]; a1.copy(rest[i]); a2.set(d[0] * s, d[1] + lean * s * pull, d[2]).normalize(); out[i].setFromUnitVectors(a1, a2); };
      // the shoulder goes up when the arm goes up
      q1.setFromEuler(e.set(0, 0, s * Math.max(0, p.arm[1] + 0.1) * 0.55)); out[id['shoulder' + S]].copy(out[id.chest]).multiply(q1); set('arm', p.arm, 0.5); set('elbow', p.elbow, 0.3); out[id['hand' + S]].copy(out[id['elbow' + S]]); if (p.hand) set('hand', p.hand, 0);
      set('leg', p.leg, 0); set('knee', p.knee, 0); if (p.foot) set('foot', p.foot, 0); else out[id['foot' + S]].copy(out[id['knee' + S]]); out[id['toes' + S]].copy(out[id['foot' + S]]);
    }
  }
  const mixPose = (a, b, t) => { const o = {}; for (const k in a) o[k] = a[k].map((v, i) => v + (((b[k] || a[k])[i]) - v) * t); return o; };
  const POSES = {
    arch: { body: [-0.42, 0, 0], head: [-0.62, 0, 0], arm: [0.93, 0.20, -0.34], elbow: [0.16, 0.95, -0.10], hand: [0.10, 0.97, 0.16], leg: [0.26, -0.92, -0.20], knee: [0.14, -0.62, -0.78], foot: [0.10, -0.93, -0.38] },       // the belly-to-earth position of real skydivers
    track: { body: [0.16, 0, 0], head: [-0.50, 0, 0], arm: [0.50, -0.84, -0.18], elbow: [0.34, -0.93, 0.06], hand: [0.25, -0.95, 0.15], leg: [0.15, -0.985, 0.03], knee: [0.10, -0.99, -0.08], foot: [0.06, -0.98, 0.10] },
    brake: { body: [-0.50, 0, 0], head: [-0.66, 0, 0], arm: [0.96, 0.30, 0.10], elbow: [0.62, 0.75, 0.28], hand: [0.5, 0.8, 0.35], leg: [0.36, -0.90, 0.16], knee: [0.22, -0.80, -0.56], foot: [0.12, -0.95, -0.25] },
    dive: { body: [0.05, 0, 0], head: [-0.30, 0, 0], arm: [0.24, -0.96, -0.12], elbow: [0.10, -0.99, 0.04], hand: [0.05, -0.99, 0.08], leg: [0.03, -0.999, 0.02], knee: [0.01, -0.995, -0.08], foot: [0.0, -0.99, 0.12] },
    chute: { body: [0.06, 0, 0], head: [0.10, 0, 0], arm: [0.56, 0.72, 0.34], elbow: [-0.16, 0.96, 0.16], hand: [-0.05, 0.98, 0.12], leg: [0.17, -0.74, 0.62], knee: [0.08, -0.97, -0.20], foot: [0.12, -0.72, 0.60] },           // sitting in your harness, hands in the loops
    pull: { body: [0.10, 0, 0], head: [0.20, 0, 0], arm: [0.62, -0.60, 0.44], elbow: [0.02, 0.35, 0.92], hand: [0.0, 0.1, 0.98], leg: [0.17, -0.62, 0.76], knee: [0.08, -0.92, 0.34], foot: [0.12, -0.45, 0.85] },
    door: { body: [0.16, 0, 0], head: [0.10, 0, 0.1], arm: [0.80, 0.10, 0.34], elbow: [0.66, 0.66, 0.10], hand: [0.3, 0.9, -0.2], leg: [0.20, -0.95, 0.22], knee: [0.12, -0.96, -0.16], foot: [0.16, -0.50, 0.85] },        // in the open door: you hold the edge with both hands
    surf: { body: [0.22, 0, 0], head: [-0.10, 0, 0], arm: [0.92, -0.28, 0.05], elbow: [0.80, 0.02, 0.50], hand: [0.8, -0.05, 0.55], leg: [0.30, -0.85, 0.42], knee: [0.10, -0.93, -0.36], foot: [0.20, -0.55, 0.80] },        // on top of the plane
    smack: { body: [-0.55, 0, 0], head: [-0.75, 0, 0.1], arm: [0.80, 0.42, -0.62], elbow: [0.50, 0.50, -0.72], leg: [0.34, -0.80, -0.52], knee: [0.24, -0.50, -0.84], foot: [0.1, -0.6, -0.8] },      // the moment your tummy hits the ground: arms and legs still fly up
    kickA: { body: [0.10, 0.05, 0], head: [0.10, 0, 0], arm: [0.86, 0.46, 0.20], elbow: [0.72, 0.66, 0.25], leg: [0.30, -0.90, 0.38], knee: [0.16, -0.72, -0.62], foot: [0.1, -0.95, 0.2] },        // stuck in the ground with your head
    kickB: { body: [0.02, -0.05, 0], head: [0.10, 0, 0], arm: [0.90, 0.40, 0.05], elbow: [0.78, 0.62, 0.10], leg: [0.42, -0.90, -0.20], knee: [0.34, -0.90, -0.28], foot: [0.1, -0.95, 0.2] },
    limp: { body: [0.06, 0.06, 0.05], head: [0.18, 0.12, 0.45], arm: [0.93, 0.28, -0.20], elbow: [0.66, 0.70, -0.12], leg: [0.40, -0.91, 0.05], knee: [0.24, -0.95, -0.16], foot: [0.55, -0.80, 0.25] },
    fold: { body: [0.10, 0.05, 0], head: [0.5, 0, 0.3], arm: [0.60, 0.30, 0.30], elbow: [0.50, 0.50, 0.50], leg: [0.34, -0.72, 0.60], knee: [0.26, 0.10, 0.95], foot: [0.2, 0.3, 0.9] },        // in the car: your legs fall down over the edge of the roof
    towel: { body: [0.55, 0, 0.05], head: [0.25, 0, 0.1], arm: [0.36, 0.42, 0.83], elbow: [0.16, 0.20, 0.97], hand: [0.05, 0.1, 0.99], leg: [0.20, -0.66, 0.72], knee: [0.12, -0.30, 0.95], foot: [0.1, -0.75, 0.65] },        // over a branch: arms and legs hang down
    sink: { body: [-0.10, 0, 0], head: [0.30, 0, 0.2], arm: [0.80, 0.50, 0.34], elbow: [0.45, 0.80, 0.40], leg: [0.26, -0.95, 0.16], knee: [0.14, -0.92, -0.35], foot: [0.1, -0.9, 0.3] },
    flat: { body: [0, 0, 0], head: [0.05, 0, 0.9], arm: [0.90, 0.42, 0.02], elbow: [0.60, 0.80, 0.03], leg: [0.34, -0.94, 0.02], knee: [0.30, -0.95, 0.02], foot: [0.25, -0.95, 0.05] },
    swim: { body: [0.1, 0, 0], head: [-0.2, 0, 0], arm: [0.90, 0.05, 0.42], elbow: [0.70, 0.15, 0.70], leg: [0.12, -0.98, 0.15], knee: [0.08, -0.97, -0.22], foot: [0.1, -0.7, 0.6] },
  };
  // a recorded movement: t = where we are in the movie (it repeats). Needs the bones as they were in the scan.
  function play(out, name, t) { const m = PP.MOVES[name]; if (!m) { aim(out, POSES.swim); return 0; } const f = (t % m.n + m.n) % m.n, i = Math.floor(f), j = (i + 1) % m.n, k = f - i; for (let b = 0; b < B; b++) out[b].slerpQuaternions(m.turn[i][b], m.turn[j][b], k).multiply(who.Q[b]); return (m.at[i].y + (m.at[j].y - m.at[i].y) * k) * P[0].y / 0.9; }
  let sink = 0;
  // want = { pose: [[name, how much], ...] } or { run: meters, speed }
  function update(dt, want) {
    let y = P[0].y; if (want.run !== undefined) { const k = smooth(0.3, 2.2, want.speed), w = smooth(3, 6.5, want.speed), n = (q) => (PP.MOVES[q] ? PP.MOVES[q].n : 1); y = play(goal, 'm_idle', want.time * 8); if (k > 0) { const u = play(other, w > 0.5 ? 'm_run' : 'm_walk1', want.run / (w > 0.5 ? 3.9 : 1.75) * n(w > 0.5 ? 'm_run' : 'm_walk1')); goal.forEach((q, b) => q.slerp(other[b], k)); y += (u - y) * k; } }
    else { let p = null, sum = 0; for (const [n, k] of want.pose) { if (k <= 0) continue; sum += k; p = p ? mixPose(p, POSES[n], k / sum) : mixPose(POSES[n], POSES[n], 0); } if (want.shake) { const t = want.time, s = want.shake; p.arm[1] += Math.sin(t * 41) * 0.035 * s; p.elbow[2] += Math.sin(t * 53 + 1) * 0.06 * s; p.knee[0] += Math.sin(t * 47 + 2) * 0.05 * s; p.hand && (p.hand[2] += Math.sin(t * 67) * 0.10 * s); } aim(goal, p, want.lean || 0); }
    const r = 1 - Math.exp(-(want.rate || 9) * dt); for (let b = 0; b < B; b++) now[b].slerp(goal[b], want.snap ? 1 : r); sink += ((y - P[0].y) - sink) * (want.snap ? 1 : Math.min(1, r * 2)); hips.set(0, sink, 0); wind.value = want.shake ? Math.min(1, want.shake) : wind.value * 0.9;
    PP.bonesTo(film, 0, who, hips, now); tex.needsUpdate = true; hold(want.hold > 0.5); for (const [g, b] of gear) { const o = b * 12; g.matrix.set(film[o], film[o + 1], film[o + 2], film[o + 3], film[o + 4], film[o + 5], film[o + 6], film[o + 7], film[o + 8], film[o + 9], film[o + 10], film[o + 11], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; }
  }
  // ---------- your real shadow: the same body, pressed flat on the ground along the sunlight ----------
  // Close to the ground it lies exactly where the sun puts it. High up it is right under you and bigger, so you can always see it.
  const floor = { value: 0 }, dark = { value: 0 }, mid = { value: new THREE.Vector4() }, hill = { value: new THREE.Vector4() }, flats = [];      // mid = where you are + how close to the ground, hill = how steep the ground is + how much bigger
  const flatMat = (skin) => { const m = new THREE.ShaderMaterial({ uniforms: { floor, dark, mid, hill, uSun: HD.uSun, cloudy: HD.cloudy }, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, vertexShader: `#include <common>\nuniform float floor; uniform vec3 uSun; uniform vec4 mid, hill;\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\nvec4 w = modelMatrix * vec4(transformed, 1.0); vec2 sun = uSun.xz / uSun.y, to = mid.xz - sun * (mid.y - floor), off = w.xz - sun * max(0.0, w.y - floor) - to; off *= hill.z; w.xz = mid.xz - sun * (mid.y - floor) * mid.w + off; w.y = floor + 0.03 + hill.w + dot(off, hill.xy); gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: 'uniform float cloudy; uniform float dark; void main() { gl_FragColor = vec4(0.01, 0.015, 0.03, (dark) * (1.0 - 0.75 * cloudy)); }' }); if (skin) PP.skinned(m, tex, { first: 'skin_ = skinAt(0.0);', now: 'skin_' }); return m; }, plain = flatMat(false), bendy = flatMat(true);
  function flat(mesh, skin) { const o = new THREE.Mesh(mesh.geometry, skin ? bendy : plain); o.frustumCulled = false; o.renderOrder = 0.6; mesh.add(o); flats.push(o); }
  group.traverse((o) => o.isMesh && flats.indexOf(o) < 0 && todo.push(o)); todo.forEach((o) => flat(o, o.parent === group));
  for (const o of todo) o.layers.set(1);          // layer 1 = your whole body: the camera doesn't show it when you look through your own eyes (your shadow stays)
  // when you sink into the water, the part under the water is cut off
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6), mats = new Set(); for (const o of todo) mats.add(o.material); for (const m of mats) m.clippingPlanes = [cut]; const clip = (y) => { cut.constant = y === null ? 1e6 : -y; };
  // where are your eyes? (out = how far in front of your head)
  const eye = (v, out = 0.02) => { const c = who.eye.c, o = id.head * 12, x = c.x, y = c.y - 0.01, z = c.z + who.eye.rz + out; return v.set(film[o] * x + film[o + 1] * y + film[o + 2] * z + film[o + 3], film[o + 4] * x + film[o + 5] * y + film[o + 6] * z + film[o + 7], film[o + 8] * x + film[o + 9] * y + film[o + 10] * z + film[o + 11]).applyMatrix4(group.matrixWorld); };
  // ---------- first person: only your arms and gloves, in front of the camera ----------
  let grip_ = () => {}; const arms = new THREE.Group(); arms.matrixAutoUpdate = false; arms.visible = false; const film2 = new Float32Array(B * 12), tex2 = PP.table(film2, 1), sleeve = look('', '', true, tex2, true), goalA = quats(), nowA = quats(), still = V(0, P[0].y, 0), loops = [], loops2 = [], KNUCKLE = 0.966, ROLL = 0.0172, BAR = 0.628, sway = { x: 0, y: 0, yaw: 0, pitch: 0, on: false };
  {   // cut the arms out of the body: every triangle that hangs on the bones of an arm
    const { at, ix } = bodyAt, mine = ['armL', 'armR', 'elbowL', 'elbowR', 'handL', 'handR'].map((n) => id[n]), n = at.position.count, ok = new Uint8Array(n), src = ix.array || ix, tri = []; for (let i = 0; i < n; i++) { let w = 0, all = 0; for (let k = 0; k < 4; k++) { const q = at.wt.array[i * 4 + k]; all += q; if (mine.includes(Math.round(at.bone.array[i * 4 + k]))) w += q; } ok[i] = w > all * 0.6 ? 1 : 0; }
    for (let i = 0; i < src.length; i += 3) if (ok[src[i]] && ok[src[i + 1]] && ok[src[i + 2]]) tri.push(src[i], src[i + 1], src[i + 2]); const g = new THREE.BufferGeometry(); g.setIndex(tri); for (const a in at) g.setAttribute(a, at[a]); const m = new THREE.Mesh(g, sleeve); m.frustumCulled = false; m.receiveShadow = true; arms.add(m);
    // a hand that holds something: the same glove, but the four fingers are rolled around a bar, and the thumb lies over them. All points of the glove that are past the knuckles go onto a circle
    const from = at.position.array, nf = at.normal.array, P_ = new Float32Array(from), N_ = new nf.constructor(nf), cx = new Map();
    for (const i of new Set(tri)) { const y = from[i * 3 + 1], k = Math.round((KNUCKLE - y) / 0.006); if (y > KNUCKLE + 0.003 || (y > 0.945 && Math.abs(from[i * 3]) < 0.624 && from[i * 3 + 2] > 0.11)) continue; if (!cx.has(k)) cx.set(k, [1e9, -1e9]); const c = cx.get(k), x = Math.abs(from[i * 3]); c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); }
    const mid_ = (t) => { const c = cx.get(Math.round(t / 0.006)) || [0.63, 0.655]; return c[1] - 0.0095; };      // (the middle of a finger: a bit below the back of it)
    for (const i of new Set(tri)) {
      const o = i * 3, side = Math.sign(from[o]), x = Math.abs(from[o]), y = from[o + 1], z = from[o + 2]; if (x < 0.55 || y > 1.0) continue;
      if (y > 0.945 && x < 0.624 && z > 0.11) { const q = Math.min(1, (1.0 - y) / 0.05); P_[o] = side * (x - 0.013 * q); P_[o + 1] = y + 0.006 * q; P_[o + 2] = z - 0.034 * q * q; continue; }      // the thumb
      if (y > KNUCKLE) continue; const t = KNUCKLE - y, a = Math.min(4.3, t / ROLL), off = x - mid_(t), c = Math.cos(a), n = Math.sin(a), nx = nf[o] * side, ny = nf[o + 1];
      P_[o] = side * (BAR + (ROLL + off) * c); P_[o + 1] = KNUCKLE - (ROLL + off) * n; P_[o + 2] = z + (0.1 - z) * 0.10 * Math.min(1, t / 0.05); N_[o] = side * (nx * c + ny * n); N_[o + 1] = -nx * n + ny * c;
    }
    const open_ = [at.position, at.normal], shut = [new THREE.BufferAttribute(P_, 3, at.position.normalized), new THREE.BufferAttribute(N_, at.normal.itemSize, at.normal.normalized)]; const held = new Map();
    grip_ = (on, q = g) => { if (on === !!held.get(q)) return; held.set(q, on); q.setAttribute('position', (on ? shut : open_)[0]); q.setAttribute('normal', (on ? shut : open_)[1]); };
    // the handles of the parachute: a bar in your fist, and two straps that come together above it, where the rope begins
    const front = (m_) => { m_.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', FRONT); }; m_.customProgramCacheKey = () => 'front'; return m_; }, yellow = front(gloss('#ffc21a', 0.5)), rope = front(gloss('#e9e6dc', 0.8)), yellow2 = gloss('#ffc21a', 0.5), rope2 = gloss('#e9e6dc', 0.8);
    for (const s of ['L', 'R']) {
      const e_ = s === 'L' ? 1 : -1, pts = [[0.168, 0], [0.171, 0.012], [0.160, 0.030], [0.128, 0.062], [0.108, 0.080], [0.1, 0.084], [0.092, 0.080], [0.072, 0.062], [0.040, 0.030], [0.029, 0.012], [0.032, 0]].map(([z, up_]) => V(e_ * (BAR + up_ * 0.05), KNUCKLE - up_, z));
      const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...pts, V(e_ * BAR, KNUCKLE, 0.07), V(e_ * BAR, KNUCKLE, 0.13)], true, 'catmullrom', 0.35), 64, 0.0068, 8, true), yellow), r = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 6), rope);
      o.matrixAutoUpdate = r.matrixAutoUpdate = false; o.frustumCulled = r.frustumCulled = false; arms.add(o, r); loops.push([o, r, id['hand' + s], e_]);
      // and the same handle for when you see yourself from outside (a bit thicker, so you can see it from far)
      const o2 = new THREE.Mesh(new THREE.TubeGeometry(o.geometry.parameters.path, 64, 0.0095, 8, true), yellow2), r2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), rope2); for (const q of [o2, r2]) { q.matrixAutoUpdate = false; q.frustumCulled = false; q.visible = false; q.castShadow = true; q.layers.set(1); group.add(q); } loops2.push([o2, r2, id['hand' + s], e_]);
    }
  }
  const EYES = {                    // [out to the side, up, forward]
    fall: { arm: [0.40, -0.02, 0.92], elbow: [0.10, 0.46, 0.88], hand: [-0.16, 0.58, 0.80] }, far: { arm: [0.80, -0.50, 0.34], elbow: [0.62, -0.66, 0.42], hand: [0.50, -0.70, 0.50] }, slow: { arm: [0.50, 0.04, 0.86], elbow: [0.14, 0.72, 0.68], hand: [-0.02, 0.95, 0.30] }, fast: { arm: [0.36, -0.62, -0.70], elbow: [0.20, -0.66, -0.72], hand: [0.14, -0.66, -0.74] },      // head first: your arms lie back along your body, so you don't see them
    chute: { arm: [0.30, 0.10, 0.95], elbow: [-0.02, 0.66, 0.75], hand: [-0.10, 0.96, 0.26] }, pull: { arm: [0.28, -0.26, 0.92], elbow: [0.00, 0.30, 0.95], hand: [-0.06, 0.72, 0.68] }, plane: { arm: [0.50, -0.16, 0.85], elbow: [0.26, 0.24, 0.94], hand: [0.14, 0.14, 0.98] },
    stand: { arm: [0.30, -0.36, 0.88], elbow: [-0.10, 0.34, 0.93], hand: [-0.16, 0.16, 0.97] }, run: { arm: [0.28, -0.36, 0.89], elbow: [-0.12, 0.50, 0.86], hand: [-0.18, 0.48, 0.86] }, swim: { arm: [0.36, -0.06, 0.93], elbow: [-0.04, 0.24, 0.97], hand: [0.05, 0.05, 1] },
  };
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), h1 = V(0, 0, 0), h2 = V(0, 0, 0), up = V(0, 1, 0), one = V(1, 1, 1);
  // want = { pose: [[name, how much], ...], lean (one arm up, the other down), shake, rate, bob, hold }
  function eyesArms(dt, cam, want) {
    arms.visible = !!want; if (!want) { sway.on = false; return; } sleeve.map = suit.map; sleeve.normalMap = suit.normalMap;
    let p = null, sum = 0; for (const [n, k] of want.pose) { if (k <= 0) continue; sum += k; p = p ? mixPose(p, EYES[n], k / sum) : mixPose(EYES[n], EYES[n], 0); } p = { body: [0, 0, 0], head: [0, 0, 0], leg: [0, -1, 0], knee: [0, -1, 0], ...p }; const t = want.time, s = want.shake || 0; p.arm[1] += Math.sin(t * 37) * 0.012 * s; p.elbow[0] += Math.sin(t * 43 + 1) * 0.018 * s; p.hand[1] += Math.sin(t * 61) * 0.05 * s;
    aim(goalA, p, want.lean || 0); const r = sway.on ? 1 - Math.exp(-(want.rate || 9) * dt) : 1; for (let b = 0; b < B; b++) nowA[b].slerp(goalA[b], r); PP.bonesTo(film2, 0, who, still, nowA); tex2.needsUpdate = true;
    // the arms come a little bit later than your head when you look around: that feels real
    cam.updateMatrixWorld(); const e_ = cam.matrixWorld.elements, yaw = Math.atan2(-e_[8], -e_[10]), pitch = Math.asin(Math.max(-1, Math.min(1, e_[9]))); let dy = yaw - sway.yaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2; if (!sway.on) { dy = 0; sway.pitch = pitch; sway.x = sway.y = 0; sway.on = true; } const c = (v, m) => Math.max(-m, Math.min(m, v)), k = Math.exp(-9 * dt); sway.x = c(sway.x * k + dy * 0.45, 0.22); sway.y = c(sway.y * k + (pitch - sway.pitch) * 0.45, 0.22); sway.yaw = yaw; sway.pitch = pitch;
    // they always look equally big, also when the camera sees very wide (at high speed). Times 2.5 and 2.5 times as far looks the same, but never cuts the sleeves
    const wide = Math.tan(cam.fov * Math.PI / 360) / Math.tan(31 * Math.PI / 180), slim = Math.min(1, Math.max(0.5, cam.aspect / 1.45)), E = who.eye.c, big = 2.5; arms.matrix.copy(cam.matrixWorld).multiply(m1.makeScale(big * wide * slim, big * wide, big)).multiply(m1.makeRotationFromEuler(e.set(-sway.y, Math.PI - sway.x, 0))).multiply(m1.makeTranslation(0, -E.y + (want.bob || 0), -(E.z - 0.03))); arms.matrixWorldNeedsUpdate = true;
    grip_((want.hold || 0) > 0.5);
    for (const [o, rope, b, L] of loops) {
      o.visible = rope.visible = (want.hold || 0) > 0.5; if (!o.visible) continue; const f = b * 12, F = film2; o.matrix.set(F[f], F[f + 1], F[f + 2], F[f + 3], F[f + 4], F[f + 5], F[f + 6], F[f + 7], F[f + 8], F[f + 9], F[f + 10], F[f + 11], 0, 0, 0, 1);      // the handle moves with your hand
      h1.set(L * (BAR + 0.004), KNUCKLE - 0.084, 0.1).applyMatrix4(o.matrix); h2.set(L * 0.22, P[id.head].y + 3, -0.1).sub(h1); const len = h2.length(); q1.setFromUnitVectors(up, h2.normalize()); rope.matrix.compose(h1.addScaledVector(h2, len / 2), q1, one).multiply(m2.makeScale(1, len, 1)); o.matrixWorldNeedsUpdate = rope.matrixWorldNeedsUpdate = true;
    }
  }
  const shadow = (y, k, at, near = 1, big = 1, sx = 0, sz = 0) => { floor.value = y; dark.value = 0.55 * k; if (at) mid.value.set(at.x, at.y, at.z, near); hill.value.set(sx, sz, big, (big - 1) * 0.3); for (const o of flats) o.visible = k > 0.01; };
  // the outline of your body in a pose, as thick lines: [x, y, z, how thick, x, y, z, how thick] (for the hole you leave behind)
  function outline(name, big) {
    const q = quats(), f = new Float32Array(B * 12), o = []; aim(q, POSES[name]); PP.bonesTo(f, 0, who, V(0, 0, 0), q); group.updateWorldMatrix(true, false);
    const at = (n, x = 0, y = 0, z = 0) => { const b = id[n], i = b * 12; x += P[b].x; y += P[b].y; z += P[b].z; return V(f[i] * x + f[i + 1] * y + f[i + 2] * z + f[i + 3], f[i + 4] * x + f[i + 5] * y + f[i + 6] * z + f[i + 7], f[i + 8] * x + f[i + 9] * y + f[i + 10] * z + f[i + 11]).applyMatrix4(group.matrixWorld); };
    const line = (a, r, b, s) => o.push([a.x, a.y, a.z, r * big, b.x, b.y, b.z, s * big]), top = at('head', 0, 0.10, 0.02);
    line(top, 0.15, at('head', 0, 0.04, 0.02), 0.14); line(at('chest'), 0.17, at('spine'), 0.16); line(at('shoulderL'), 0.13, at('shoulderR'), 0.13); line(at('legL'), 0.11, at('legR'), 0.11); line(at('chest'), 0.12, at('neck'), 0.10);
    for (const s of ['L', 'R']) { line(at('shoulder' + s), 0.12, at('arm' + s), 0.10); line(at('arm' + s), 0.095, at('elbow' + s), 0.075); line(at('elbow' + s), 0.075, at('hand' + s), 0.06); line(at('hand' + s), 0.065, at('hand' + s, 0, -0.14, 0), 0.06); line(at('leg' + s), 0.115, at('knee' + s), 0.085); line(at('knee' + s), 0.085, at('foot' + s), 0.07); line(at('foot' + s), 0.075, at('toes' + s, 0, 0, 0.05), 0.065); }
    return o;
  }
  // seen from outside: your fists hold the handles, and a rope goes from each handle up to the parachute
  function hold(on) {
    grip_(on, bodyAt.geo); for (const [o, r, b, L] of loops2) {
      o.visible = r.visible = on; if (!on) continue; const f = b * 12, F = film; o.matrix.set(F[f], F[f + 1], F[f + 2], F[f + 3], F[f + 4], F[f + 5], F[f + 6], F[f + 7], F[f + 8], F[f + 9], F[f + 10], F[f + 11], 0, 0, 0, 1);
      h1.set(L * (BAR + 0.004), KNUCKLE - 0.084, 0.1).applyMatrix4(o.matrix); h2.set(L * 0.315, P[id.head].y + 0.98, -0.09).sub(h1); const len = h2.length(); q1.setFromUnitVectors(up, h2.normalize()); r.matrix.compose(h1.addScaledVector(h2, len / 2), q1, one).multiply(m2.makeScale(1, len, 1)); o.matrixWorldNeedsUpdate = r.matrixWorldNeedsUpdate = true;
    }
  }
  // somebody else with the same body, but another color (the pilot). No backpack, only the helmet and the goggles
  function twin() {
    const f = new Float32Array(B * 12), tx = PP.table(f, 1), g = new THREE.Group(), q = quats(), mine = [], none = V(0, 0, 0); q.forEach((a) => a.identity());
    const shirt = look('', '', true, tx, 1), face = look('', '', false, tx, 1); shirt.color.set('#7f9cc4'); for (const [geo, m] of [[bodyAt.geo, shirt], [headGeo, face]]) { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; g.add(o); }
    for (const [o, b] of gear) if (b === id.head) { const c = new THREE.Group(); c.matrixAutoUpdate = false; for (const k of o.children) { const m = new THREE.Mesh(k.geometry, k.material); m.position.copy(k.position); m.quaternion.copy(k.quaternion); m.scale.copy(k.scale); c.add(m); } g.add(c); mine.push([c, b]); }
    return { group: g, pose(p) { if (shirt.map !== suit.map) { shirt.map = suit.map; shirt.normalMap = suit.normalMap; } if (face.map !== skin.map) { face.map = skin.map; face.normalMap = skin.normalMap; } aim(q, p); PP.bonesTo(f, 0, who, none, q); tx.needsUpdate = true; for (const [o, b] of mine) { const k = b * 12; o.matrix.set(f[k], f[k + 1], f[k + 2], f[k + 3], f[k + 4], f[k + 5], f[k + 6], f[k + 7], f[k + 8], f[k + 9], f[k + 10], f[k + 11], 0, 0, 0, 1); o.matrixWorldNeedsUpdate = true; } } };
  }
  const first = (on) => { for (const o of todo) o.renderOrder = on ? -3 : 0; };      // in a hole you are painted before the ground (see js/crash.js)
  return { twin, outline, first, group, arms, eyesArms, update, clip, eye, shadow, flat, hipsUp: P[0].y, POSES, EYES, bones: id, film };
};
