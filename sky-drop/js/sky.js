// ============================================================
//  SKY DROP: CLOUDS AND SUNSHINE
//  Every cloud is built from 15 to 45 "puffs": pictures of fluffy cloud that always look at you.
//  The pictures know how they look with light from the left, right, top and bottom,
//  so the sun can light them from every side. Clouds also make shadows on the city.
//  At the end of this file: the lens flare, the spots of light you see when a camera looks at the sun.
// ============================================================
SD.Sky = (function () {
  const HD = SD.HD, U = SD.U, SUN = HD.SUN, SIDE = 16000, BASE = 1000, MANY = 330, ROW = 512, f2 = (v) => v.toFixed(5);
  let seed = 4242; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const at = new Float32Array([0, 0, 0, BASE + 90]), blank = HD.blank(0, 0, 0); let shadowMap = blank;       // at = how far the wind moved the clouds (x, z), how dark their shadow is, how high they are

  // ---------- shadows of the clouds: added to the sunlight of every material ----------
  const holder = { isTexture: true, clone() { return shadowMap; } };
  for (const n of ['lambert', 'standard', 'physical']) { THREE.ShaderLib[n].uniforms.cloudMap = { value: holder }; THREE.ShaderLib[n].uniforms.cloudAt = { value: at }; }
  const CH = THREE.ShaderChunk; CH.lights_pars_begin = 'uniform sampler2D cloudMap; uniform vec4 cloudAt;\n' + CH.lights_pars_begin;
  CH.lights_fragment_begin = CH.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
    { vec3 spot_ = (vec4(-vViewPosition - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz; vec2 q_ = (spot_.xz + vec2(${f2(SUN.x / SUN.y)}, ${f2(SUN.z / SUN.y)}) * (cloudAt.w - spot_.y) - cloudAt.xy) / ${SIDE}.0;
      directLight.color *= 1.0 - cloudAt.z * smoothstep(0.06, 0.7, texture2D(cloudMap, q_).r) * (1.0 - smoothstep(cloudAt.w - 120.0, cloudAt.w, spot_.y)); }`);

  // ---------- building the clouds ----------
  const clouds = [], P = [];            // P: all puffs, 3 x 4 numbers each
  function cloud(x, z, r, tall, off) {
    const c = { x, z, r, tall, off: !!off, from: P.length / 12, base: BASE + R() * 70, sun: [] }, n = Math.round(12 + r / 11), my = [], turn = R() * 6.3, long = 0.72 + R() * 0.28;
    const lumps = Array.from({ length: 2 + Math.round(r / 120) }, () => ({ a: R() * 6.3, d: Math.pow(R(), 0.7) * 0.6, h: 0.45 + R() * 0.55 })); lumps[0].d *= 0.3; lumps[0].h = 1;
    for (let i = 0; i < n; i++) {
      const edge = i > n * 0.72, l = lumps[i % lumps.length], a = R() * 6.3, d = edge ? 0.75 + R() * 0.3 : Math.sqrt(R()) * 0.42; let px = edge ? Math.cos(a) * d : Math.cos(l.a) * l.d + Math.cos(a) * d, pz = edge ? Math.sin(a) * d : Math.sin(l.a) * l.d + Math.sin(a) * d; pz *= long; const q = Math.min(1, Math.hypot(px, pz)), up = edge ? 0.05 : l.h * Math.pow(1 - q * q * 0.9, 0.8) * (0.25 + 0.75 * R());
      const size = r * (edge ? 0.24 + R() * 0.16 : 0.46 - 0.2 * up + R() * 0.12), y = c.base + size * 0.34 + up * tall; my.push({ x: (px * Math.cos(turn) - pz * Math.sin(turn)) * r, z: (px * Math.sin(turn) + pz * Math.cos(turn)) * r, y, size, up: U.clamp((y - c.base) / (tall + size * 0.3), 0, 1), tile: edge ? 6 + Math.floor(R() * 2) : Math.floor(R() * 6), angle: (R() - 0.5) * (edge ? 2.4 : 0.9), flip: R() < 0.5 ? -1 : 1 });
    }
    // how much sunlight gets through the other puffs to this one?
    for (const p of my) { let deep = 0; for (const o of my) { if (o === p) continue; const dx = o.x - p.x, dy = o.y - p.y, dz = o.z - p.z, t = dx * SUN.x + dy * SUN.y + dz * SUN.z; if (t <= 0) continue; const w = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) / (o.size * 0.95); if (w < 1) deep += (1 - w) * U.smooth(0, o.size * 0.7, t); } p.lit = 0.22 + 0.78 * Math.exp(-deep * 0.62); P.push(p.x, p.y, p.z, p.size, p.tile, p.angle, p.lit, p.up, x, z, p.flip, c.base); }
    c.n = my.length; clouds.push(c); return c;
  }
  for (let i = 0, k = 0; k < 9000 && i < MANY; k++) { const r = 120 + 350 * Math.pow(R(), 2.1), x = R() * SIDE, z = R() * SIDE, gap = (o) => { let dx = Math.abs(o.x - x), dz = Math.abs(o.z - z); dx = Math.min(dx, SIDE - dx); dz = Math.min(dz, SIDE - dz); return Math.hypot(dx, dz) - o.r - r; }; if (clouds.some((o) => gap(o) < 30)) continue; cloud(x, z, r, r * (0.55 + R() * 0.45)); i++; }
  const through = cloud(0, 0, 150, 130);          // this one is special: you can fly through it
  const total = P.length / 12, data = new Float32Array(ROW * 3 * 4 * Math.ceil(total / ROW)); data.set(P); const table = new THREE.DataTexture(data, ROW * 3, Math.ceil(total / ROW), THREE.RGBAFormat, THREE.FloatType); table.needsUpdate = true;

  // the clouds seen from the sun, as a small picture: this is the shadow on the ground
  const N = 512, sc = document.createElement('canvas'); sc.width = sc.height = N; const sg = sc.getContext('2d', { willReadFrequently: true }), dot = document.createElement('canvas'); dot.width = dot.height = 32; { const g = dot.getContext('2d'), k = g.createRadialGradient(16, 16, 2, 16, 16, 16); k.addColorStop(0, 'rgba(255,255,255,.6)'); k.addColorStop(0.55, 'rgba(255,255,255,.45)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 32, 32); }
  shadowMap = new THREE.CanvasTexture(sc); shadowMap.flipY = false; shadowMap.wrapS = shadowMap.wrapT = THREE.RepeatWrapping; let dark = new Uint8Array(N * N);
  function drawShadows() {
    sg.fillStyle = '#000'; sg.fillRect(0, 0, N, N); const k = N / SIDE;
    for (const c of clouds) if (!c.off) for (let i = c.from; i < c.from + c.n; i++) { const o = i * 12, h = at[3] - data[o + 1], x = (data[o + 8] + data[o] + SUN.x / SUN.y * h) * k, z = (data[o + 9] + data[o + 2] + SUN.z / SUN.y * h) * k, r = data[o + 3] * k * 1.05; for (const ax of [-N, 0, N]) for (const az of [-N, 0, N]) { const X = ((x % N) + N) % N + ax, Z = ((z % N) + N) % N + az; if (X > -r && X < N + r && Z > -r && Z < N + r) sg.drawImage(dot, X - r, Z - r, r * 2, r * 2); } }
    shadowMap.needsUpdate = true; const px = sg.getImageData(0, 0, N, N).data; for (let i = 0; i < N * N; i++) dark[i] = px[i * 4];
  }
  // is this spot in the shadow of a cloud? 0 = sunny, 1 = dark
  function shadeAt(x, y, z) { const q = (v) => ((Math.floor(v / SIDE * N) % N) + N) % N, i = q(x + SUN.x / SUN.y * (at[3] - y) - at[0]), j = q(z + SUN.z / SUN.y * (at[3] - y) - at[1]); return y > at[3] ? 0 : U.smooth(0.06, 0.7, dark[j * N + i] / 255); }

  // ---------- drawing them ----------
  const geo = new THREE.InstancedBufferGeometry(), order = new THREE.InstancedBufferAttribute(new Float32Array(total), 1); order.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('which', order); geo.instanceCount = 0;
  const uni = { puffs: { value: table }, pic: { value: blank }, at: { value: at }, big: { value: 1 }, camUp: { value: new THREE.Vector3(0, 1, 0) }, far: { value: 7900 }, uSun: HD.uSun, uHaze: HD.uHaze, uSky: HD.uSky };
  const puffMat = new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform sampler2D puffs; uniform vec4 at; uniform float big; uniform vec3 camUp, uSun; attribute float which; varying vec2 vU; varying vec3 vL, vW; varying vec4 vI;
      void main() {
        int i = int(which + 0.5); ivec2 k = ivec2((i % ${ROW}) * 3, i / ${ROW}); vec4 a = texelFetch(puffs, k, 0), b = texelFetch(puffs, k + ivec2(1, 0), 0), c = texelFetch(puffs, k + ivec2(2, 0), 0);
        vec2 mid = mod(c.xy + at.xy - cameraPosition.xz + ${SIDE / 2}.0, ${SIDE}.0) - ${SIDE / 2}.0 + cameraPosition.xz; vec3 o = vec3(mid.x + a.x, a.y, mid.y + a.z), v = normalize(cameraPosition - o);
        vec3 r = normalize(cross(normalize(mix(vec3(0.0, 1.0, 0.0), camUp, smoothstep(0.55, 0.95, abs(v.y)))), v)), u = cross(v, r); float cs = cos(b.y), sn = sin(b.y); vec3 r2 = (r * cs + u * sn) * c.z, u2 = u * cs - r * sn;
        vec3 w = o + (r2 * position.x + u2 * position.y) * a.w * big * 1.22; vW = w; vL = vec3(dot(uSun, r2), dot(uSun, u2), dot(uSun, v)); vI = vec4(b.z, b.w, c.w, length(cameraPosition - o));
        vU = (vec2(mod(b.x, 4.0), floor(b.x / 4.0)) + vec2(0.5 + position.x * 0.494, 0.5 - position.y * 0.494)) * 0.25; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `uniform sampler2D pic; uniform float far; varying vec2 vU; varying vec3 vL, vW; varying vec4 vI; ${HD.SKYFN}
      void main() {
        vec3 A = texture2D(pic, vU).rgb, B = texture2D(pic, vU + vec2(0.0, 0.5)).rgb; vec3 d = vW - cameraPosition; float dist = length(d); d /= dist;
        float a = A.b * smoothstep(26.0, 92.0, dist) * (1.0 - smoothstep(far * 0.72, far, dist)) * smoothstep(vI.z - 12.0, vI.z + 45.0, vW.y + (A.b - 0.5) * 30.0); if (a < 0.004) discard;
        vec3 q = vL * vL; float s = max(dot(d, uSun), 0.0), six = (vL.x > 0.0 ? A.r : A.g) * q.x + (vL.y > 0.0 ? B.r : B.g) * q.y + (vL.z > 0.0 ? 0.55 + 0.45 * B.r : mix(0.95, 0.30, A.b)) * q.z;
        vec3 c = vec3(1.0, 0.93, 0.83) * 1.62 * six * vI.x + mix(vec3(0.24, 0.28, 0.35), vec3(0.47, 0.56, 0.70), vI.y * 0.75 + 0.25 * B.r) * (0.62 + 0.38 * B.r);
        c += vec3(1.0, 0.9, 0.72) * (pow(s, 9.0) * 0.55 + pow(s, 60.0) * 1.3) * (1.0 - A.b * 0.85) * vI.x;                    // the edge lights up when the sun is behind the cloud
        float h = dist / far; c = mix(c, skyColor(d), 1.0 - exp(-h * h * 1.9)); gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const puffs = new THREE.Mesh(geo, puffMat); puffs.frustumCulled = false; puffs.renderOrder = 1;
  // inside a cloud everything turns white (but never you, and never the rings)
  const white = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { how: { value: 0 }, near_: { value: 9 } }, transparent: true, depthWrite: false, vertexShader: 'uniform float near_; void main() { gl_Position = vec4(position.xy, (projectionMatrix[2][2] * -near_ + projectionMatrix[3][2]) / near_, 1.0); }', fragmentShader: 'uniform float how; void main() { gl_FragColor = vec4(0.87, 0.90, 0.94, how); }' })); white.frustumCulled = false; white.renderOrder = 2; white.visible = false;

  // ---------- the lens flare ----------
  // one flare for the sun, one small one for the sun that glitters on the water
  const FL = [];   // kind, place on the line from the sun through the middle of the picture (0 = sun, 1 = middle, 2 = other side), size, color
  const fl = (kind, t, size, r, g, b, w = 0) => FL.push([kind, t, size, r, g, b, w]);
  fl(0, 0, 3.2, 0.24, 0.19, 0.12); fl(0, 0, 1.5, 0.46, 0.37, 0.25); fl(0, 0, 0.42, 0.9, 0.8, 0.6); fl(1, 0, 0.85, 0.75, 0.68, 0.52); fl(4, 0, 1.7, 0.16, 0.2, 0.34); fl(3, 0, 0.62, 0.10, 0.10, 0.10);
  for (const [t, s, r, g, b] of [[0.42, 0.045, 0.30, 0.20, 0.08], [0.62, 0.10, 0.07, 0.13, 0.05], [0.74, 0.030, 0.30, 0.26, 0.16], [0.92, 0.17, 0.045, 0.07, 0.11], [1.12, 0.060, 0.16, 0.07, 0.15], [1.28, 0.24, 0.035, 0.07, 0.06], [1.42, 0.050, 0.10, 0.22, 0.26], [1.66, 0.13, 0.12, 0.06, 0.03], [1.95, 0.36, 0.04, 0.045, 0.08]]) fl(2, t, s, r, g, b); fl(3, 1.8, 0.55, 0.09, 0.09, 0.09);
  fl(0, 0, 0.5, 0.42, 0.37, 0.28, 1); fl(1, 0, 0.42, 0.7, 0.65, 0.5, 1); fl(2, 0.8, 0.05, 0.10, 0.09, 0.05, 1); fl(2, 1.35, 0.11, 0.03, 0.06, 0.06, 1);
  const fgeo = new THREE.InstancedBufferGeometry(); fgeo.setAttribute('position', geo.attributes.position); fgeo.setIndex(geo.index); fgeo.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(FL.flatMap((f) => [f[0], f[1], f[2], f[6]])), 4)); fgeo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(FL.flatMap((f) => f.slice(3, 6))), 3)); fgeo.instanceCount = FL.length;
  const fu = { sun: { value: new THREE.Vector4(0, 0, 0, 0) }, sea: { value: new THREE.Vector3(0, 0, 0) }, wide: { value: 1.6 } };
  const flare = new THREE.Mesh(fgeo, new THREE.ShaderMaterial({ uniforms: fu, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
    vertexShader: `attribute vec4 a; attribute vec3 tint; uniform vec4 sun; uniform vec3 sea; uniform float wide; varying vec2 q; varying vec3 c; varying float kind;
      void main() { vec2 s = a.w > 0.5 ? sea.xy : sun.xy; float p = a.w > 0.5 ? sea.z : a.x > 1.5 && a.x < 2.5 || a.y > 0.1 ? sun.w : sun.z; q = position.xy; c = tint * p; kind = a.x; vec2 at = s * (1.0 - a.y); gl_Position = p < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at + position.xy * a.z * vec2(1.0 / wide, 1.0), 0.0, 1.0); }`,
    fragmentShader: `varying vec2 q; varying vec3 c; varying float kind;
      void main() {
        float r = length(q), k = 0.0; vec3 t = c; if (r > 1.0 && kind < 3.5) discard; float end = 1.0 - r;
        if (kind < 0.5) k = end * end * end;                                                    // a soft glow
        else if (kind < 1.5) { float g = atan(q.y, q.x); k = (pow(abs(cos(g * 3.0 + 0.35)), 90.0) + 0.5 * pow(abs(cos(g * 3.0 + 1.4)), 160.0) + 0.16 * pow(abs(cos(g * 11.0)), 12.0)) * end * end * end; }      // a star with thin rays
        else if (kind < 2.5) { float h = max(abs(q.x), max(abs(dot(q, vec2(0.5, 0.866))), abs(dot(q, vec2(-0.5, 0.866))))) * 1.12; k = smoothstep(1.0, 0.95, h) * (0.45 + 0.55 * smoothstep(0.45, 1.0, h)); t *= mix(vec3(1.0), vec3(1.25, 1.0, 0.8), h); }     // the shape of the hole in the camera: six corners
        else if (kind < 3.5) { float h = (r - 0.84) / 0.13; k = exp(-h * h * 3.0) * smoothstep(1.0, 0.94, r); t *= 0.5 + 0.9 * cos(6.283 * (h * 0.33 + vec3(0.0, 0.33, 0.67) - 0.17)); }        // a piece of rainbow
        else k = exp(-abs(q.y) * 75.0) * pow(max(0.0, 1.0 - abs(q.x)), 3.0);
        gl_FragColor = vec4(max(t, 0.0) * k, 1.0);
      }` })); flare.frustumCulled = false; flare.renderOrder = 20;
  // Can you see the sun, or is there a building in front of it? We draw 9 invisible dots on the sun and ask the graphics card how many are not hidden.
  const eyes = [], qs = { on: false, seen: 1, want: 1 };
  function makeEyes(gl) {
    const m = new THREE.ShaderMaterial({ uniforms: { uSun: HD.uSun }, transparent: true, depthWrite: false, colorWrite: false, vertexShader: 'uniform vec3 uSun; void main() { vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * uSun * 100.0, 1.0); vec2 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xy; gl_Position = vec4(p.xy / p.w + o + position.xy * 0.004, 0.99999, 1.0); if (p.w < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
    for (let i = 0; i < 9; i++) { const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); e.position.set((i % 3 - 1) * 0.014, (Math.floor(i / 3) - 1) * 0.022, 0); e.frustumCulled = false; e.renderOrder = 6; e.q = gl.createQuery(); e.ask = false; e.yes = 1; e.onBeforeRender = () => { if (e.ask) return; gl.beginQuery(gl.ANY_SAMPLES_PASSED, e.q); e.now = true; }; e.onAfterRender = () => { if (e.now) { gl.endQuery(gl.ANY_SAMPLES_PASSED); e.now = false; e.ask = true; } }; e.visible = false; eyes.push(e); }
  }

  let gl = null, quality = 1, scene = null;
  function build(s, renderer) {
    scene = s; drawShadows(); gl = renderer.getContext(); s.add(puffs, white, flare); if (gl.beginQuery) { makeEyes(gl); eyes.forEach((e) => s.add(e)); }
    HD.get('puffs', 'js/photos/puffs.js', (im) => { if (!im) return; const t = HD.texture(im, false, 4); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; uni.pic.value = t; puffs.ready = true; });
  }
  // a new jump: the wind starts again, and no cloud hides the way down. Only one cloud is next to the rings, to fly through!
  function reset(t) {
    at[0] = at[1] = 0; at[2] = 0.74; const way = [t.exit, ...t.rings.map((r) => r.pos)].filter((p) => p.y > BASE - 250);
    for (const c of clouds) { if (c === through) continue; c.off = way.some((p) => { const dx = ((c.x - p.x + SIDE / 2) % SIDE + SIDE) % SIDE - SIDE / 2, dz = ((c.z - p.z + SIDE / 2) % SIDE + SIDE) % SIDE - SIDE / 2; return Math.hypot(dx, dz) < c.r * 1.25 + 120; }); }
    let best = way[0]; for (const p of way) if (Math.abs(p.y - BASE - 120) < Math.abs(best.y - BASE - 120)) best = p; const side = t.exit.yaw + Math.PI / 2; through.off = way.length < 2; through.x = best.x + Math.sin(side) * 85; through.z = best.z + Math.cos(side) * 85;
    for (let i = through.from; i < through.from + through.n; i++) { data[i * 12 + 8] = through.x; data[i * 12 + 9] = through.z; } table.needsUpdate = true; drawShadows();
  }

  const dist = new Float32Array(total), bins = new Uint32Array(1025), fwd = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector4(); let inside = 0, clear = 1, blocked = 0, shady = 0, shade = 0, look = 0, sea = 0;
  function update(renderer, cam, dt, map, near) {
    at[0] += dt * 2.2; at[1] += dt * 1.2; cam.updateMatrixWorld(); const c = cam.position, FAR = uni.far.value, e = cam.matrixWorld.elements; fwd.set(-e[8], -e[9], -e[10]); uni.camUp.value.set(e[4], e[5], e[6]); uni.big.value = 1 + (1 - quality) * 0.35;
    // which puffs can you see? Sort them: the far ones first. Also: are you in a cloud? Is there a cloud in front of the sun?
    bins.fill(0); let n = 0, deep = 0, wet = 0; const cone = Math.cos(Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, cam.aspect)) + 0.05));
    for (const k of clouds) {
      if (k.off) continue; const wrap = (v) => ((v + SIDE / 2) % SIDE + SIDE) % SIDE - SIDE / 2, mx = wrap(k.x + at[0] - c.x), mz = wrap(k.z + at[1] - c.z), my = k.base + k.tall / 2 - c.y, d = Math.hypot(mx, my, mz), big = k.r * 1.7 + k.tall / 2; if (d > FAR + big) { for (let i = k.from; i < k.from + k.n; i++) dist[i] = -1; continue; }
      const along = mx * SUN.x + my * SUN.y + mz * SUN.z, sunny = along > -big && d * d - along * along < big * big, close = d < big;
      for (let i = k.from; i < k.from + k.n; i++) {
        const o = i * 12, x = mx + data[o], y = data[o + 1] - c.y, z = mz + data[o + 2], r = data[o + 3], q = Math.sqrt(x * x + y * y + z * z); dist[i] = -1;
        if (sunny) { const t = x * SUN.x + y * SUN.y + z * SUN.z, w = (q * q - t * t) / (r * r * 0.8); if (w < 1 && t > -r * 0.5) deep += (1 - w) * 1.5; } if (close && q < r) wet = Math.max(wet, 1 - q / r);
        if (q > FAR || q < 26 || (quality < 1 && i % 20 >= quality * 20) || (q < 240 && inside > 0.35 && i % 5 > 5.5 - inside * 4)) continue;      // (in a cloud you see almost nothing, so we draw less: that's faster) const f = x * fwd.x + y * fwd.y + z * fwd.z; if (q > r * 1.8 && f < q * cone - r * 1.8) continue; dist[i] = q; bins[1023 - Math.min(1023, Math.floor(Math.sqrt(q / FAR) * 1023)) + 1]++; n++;
      }
    }
    for (let i = 1; i <= 1024; i++) bins[i] += bins[i - 1]; const a = order.array; for (const k of clouds) if (!k.off) for (let i = k.from; i < k.from + k.n; i++) if (dist[i] >= 0) a[bins[1023 - Math.min(1023, Math.floor(Math.sqrt(dist[i] / FAR) * 1023))]++] = i;
    geo.instanceCount = n; order.updateRange.count = n; order.needsUpdate = true; puffs.visible = !!puffs.ready && n > 0;
    inside = U.damp(inside, puffs.ready ? U.smooth(0.12, 0.62, wet) : 0, 7, dt); white.visible = inside > 0.01; white.material.uniforms.how.value = inside * 0.82; white.material.uniforms.near_.value = near;

    // the sun: where is it in the picture, and how bright?
    v4.set(SUN.x, SUN.y, SUN.z, 0).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); const front = v4.w > 0.12, sx = v4.x / v4.w, sy = v4.y / v4.w, out = Math.max(Math.abs(sx), Math.abs(sy)), seen = front && out < 0.97;
    let yes = 0; for (const q of eyes) { q.visible = seen && quality > 0.5; if (q.ask && gl.getQueryParameter(q.q, gl.QUERY_RESULT_AVAILABLE)) { q.yes = gl.getQueryParameter(q.q, gl.QUERY_RESULT) ? 1 : 0; q.ask = false; } yes += q.yes; }
    if ((look -= dt) < 0) { look = 0.12; const ray = (p) => { if (p.y < 320) for (let i = 1; i < 15; i++) { v3.copy(p).addScaledVector(SUN, 1 + i * i * 1.3); if (SD.World.bump(v3)) return 1; } return 0; }; blocked = ray(c); shady = ray(SD.Player.pos); } shade = U.damp(shade, shady, 9, dt);
    const free = (seen && eyes.length && quality > 0.5 ? yes / eyes.length : 1 - blocked) * Math.exp(-deep * 1.5) * (1 - inside * 0.8); clear = U.damp(clear, free, 11, dt);
    fu.sun.value.set(sx, sy, front ? clear * (1 - U.smooth(1.5, 2.6, out)) : 0, front ? clear * (1 - U.smooth(1.9, 3.6, out)) * (0.55 + 0.45 * U.smooth(2.2, 0.9, out)) : 0); fu.wide.value = cam.aspect;
    HD.cloudy.value = U.damp(HD.cloudy.value, shadeAt(c.x, 0, c.z), 5, dt);
    // the sun in the water: look at the spot where the mirror picture of the sun would be
    let glit = 0; const h = c.y; v4.set(SUN.x, -SUN.y, SUN.z, 0).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); const gx = v4.x / v4.w, gy = v4.y / v4.w, gin = Math.max(Math.abs(gx), Math.abs(gy));
    if (v4.w > 0.1 && gin < 1.2 && h > 6) { let w = 0; for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = h / SUN.y; if (map.floor(c.x + SUN.x * k + i * h * 0.03, c.z + SUN.z * k + j * h * 0.03).water) w++; } glit = w / 5 * (1 - U.smooth(0.9, 1.2, gin)) * (1 - shadeAt(c.x, 0, c.z)) * clear; }
    sea = U.damp(sea, glit, 8, dt); fu.sea.value.set(gx, gy, v4.w > 0.1 ? sea * (0.55 + 0.1 * Math.sin(HD.time.value * 9) + 0.08 * Math.sin(HD.time.value * 23)) : 0);
  }
  return { build, reset, update, shadeAt, setQuality(k) { quality = k; }, clouds, puffs, flare, through, at, get inside() { return inside; }, get shade() { return shade; }, get clear() { return clear; } };
})();
