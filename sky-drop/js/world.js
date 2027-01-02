// ============================================================
//  SKY DROP: THE WORLD
//  The island, the town, trees, rings, targets. Simple shapes for now!
// ============================================================
SD.U = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  // 0 below a, 1 above b, smooth in between
  smooth(a, b, v) { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); },
  // go from a to b smoothly, the same on fast and slow computers
  damp: (a, b, speed, dt) => b + (a - b) * Math.exp(-speed * dt),
};

SD.World = (function () {
  const U = SD.U, HALF = 3000, N = 200, CELL = HALF * 2 / N;
  const heights = new Float32Array((N + 1) * (N + 1));
  // Each map (the island, Paris...) has its own shapes, its own targets and its own things to crash into.
  const newMap = (id) => ({ id, group: new THREE.Group(), colliders: [], balloons: [], half: 3000, fog: [1800, 7500] });
  const maps = {}, targets = [];
  let M, cur;             // M = the map you are flying in, cur = the map we are building right now
  const LAVA = { x: 1450, z: -1350, r: 95, y: 285 };
  const ARCH = { x: -250, z: -350, R: 95, t: 14, y: 0 };
  let root, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------- the shape of the land ----------
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j;
    f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
    return U.lerp(U.lerp(hash(i, j), hash(i + 1, j), f), U.lerp(hash(i, j + 1), hash(i + 1, j + 1), f), g);
  }
  const canyonX = (z) => 1500 + 150 * Math.sin((z - 650) / 210);

  function land(x, z) {
    const n1 = noise(x / 620 + 5, z / 620 + 9), n2 = noise(x / 190 + 31, z / 190 + 2), n3 = noise(x / 80, z / 80);
    const far = Math.hypot(x, z) / 2450 + (n1 - 0.5) * 0.25;
    let h = -30 + U.smooth(1.02, 0.86, far) * (48 + n1 * 60 + n2 * 22);
    const near = (px, pz) => Math.hypot(x - px, z - pz);
    // Snow Peak
    let d = near(-1200, -1200);
    h += 620 * Math.pow(Math.max(0, 1 - d / 850), 1.35) + Math.max(0, 1 - d / 850) * (n2 * 120 + n3 * 40) * U.smooth(20, 160, d);
    // Boom Volcano, with a hole in the top
    d = near(LAVA.x, LAVA.z);
    const cone = 470 * Math.pow(Math.max(0, 1 - d / 640), 1.2);
    h += Math.min(cone, 340) ;
    if (d < 130) h = U.lerp(LAVA.y - 25, h, U.smooth(80, 130, d));
    // Blue Lake with a tiny island
    d = near(-1350, 500);
    h = U.lerp(-14, h, U.smooth(230, 360, d));
    h = Math.max(h, U.lerp(7, -14, U.smooth(45, 85, d)));
    // Red Canyon: a big flat rock with a wiggly path cut into it
    d = near(1500, 650);
    const rock = U.smooth(620, 520, d);
    h = U.lerp(h, 215 + n3 * 14, rock);
    if (z > -200 && z < 1500) h = U.lerp(h, 22, U.smooth(105, 55, Math.abs(x - canyonX(z))) * U.smooth(760, 640, Math.abs(z - 650)));
    // flat ground for the town, the arch and the canyon target
    h = U.lerp(14, h, U.smooth(420, 560, near(0, 1000)));
    h = U.lerp(38, h, U.smooth(130, 240, near(ARCH.x, ARCH.z)));
    h = U.lerp(22, h, U.smooth(60, 130, near(1500, -160)));
    // Treasure Island
    h = Math.max(h, U.lerp(16, -30, U.smooth(120, 300, near(2300, 2150))));
    return h;
  }

  // how high is the land here? (exactly the same as the triangles you see)
  function heightAt(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -30;
    const i = Math.floor(gx), j = Math.floor(gz), f = gx - i, g = gz - j, w = N + 1;
    const a = heights[j * w + i], b = heights[(j + 1) * w + i], c = heights[(j + 1) * w + i + 1], d = heights[j * w + i + 1];
    return f + g <= 1 ? a + (d - a) * f + (b - a) * g : c + (b - c) * (1 - f) + (d - c) * (1 - g);
  }

  const COL = { sand: '#f3dc92', grass: '#6cc24a', forest: '#4da13f', rock: '#94897f', snow: '#ffffff', red: '#cf6a43', redDark: '#b2532f', ash: '#5b5054', sea: '#d8c47e' };
  function colorAt(x, z, h, steep) {
    if (Math.hypot(x - LAVA.x, z - LAVA.z) < 420 && h > 90) return COL.ash;
    if (Math.hypot(x - 1500, z - 650) < 640 && (h > 120 || steep > 0.6)) return steep > 0.6 ? COL.redDark : COL.red;
    if (h < 0) return COL.sea;
    if (h < 9) return COL.sand;
    if (h > 430) return COL.snow;
    if (steep > 0.75 || h > 300) return COL.rock;
    return noise(x / 260 + 70, z / 260) > 0.55 ? COL.forest : COL.grass;
  }

  function makeLand() {
    const w = N + 1;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) heights[j * w + i] = land(i * CELL - HALF, j * CELL - HALF);
    const pos = [], col = [], c = new THREE.Color();
    const P = (i, j) => [i * CELL - HALF, heights[j * w + i], j * CELL - HALF];
    const tri = (a, b, d) => {
      const h = (a[1] + b[1] + d[1]) / 3;
      const steep = (Math.max(a[1], b[1], d[1]) - Math.min(a[1], b[1], d[1])) / CELL;
      c.set(colorAt((a[0] + b[0] + d[0]) / 3, (a[2] + b[2] + d[2]) / 3, h, steep));
      pos.push(...a, ...b, ...d);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = P(i, j), b = P(i, j + 1), cc = P(i + 1, j + 1), d = P(i + 1, j);
      if (a[1] < -28 && b[1] < -28 && cc[1] < -28 && d[1] < -28) continue; // deep under the sea
      tri(a, b, d); tri(b, cc, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    // from close by you see real grass, sand and stone. The steep sides of a mountain are painted from the side, so nothing gets stretched
    const m = new THREE.MeshLambertMaterial({ vertexColors: true }), own = { detail: SD.HD.detail() };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vUp = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot, vUp; uniform sampler2D detail; ${SD.HD.NOISE}
        vec3 look3(float size, vec3 w) { return texture2D(detail, vSpot.xz / size).rgb * w.y + texture2D(detail, vSpot.zy / size).rgb * w.x + texture2D(detail, vSpot.xy / size).rgb * w.z; }`).replace('#include <color_fragment>', `#include <color_fragment>
        float away = length(cameraPosition - vSpot), mid_ = 1.0 - smoothstep(250.0, 1100.0, away), close_ = 1.0 - smoothstep(30.0, 190.0, away); vec3 c0 = diffuseColor.rgb;
        if (mid_ > 0.0) diffuseColor.rgb *= mix(1.0, (0.80 + 0.40 * vnoise(vSpot.xz * 0.045)) * (0.86 + 0.28 * vnoise(vSpot.zx * 0.21 + vSpot.y * 0.1)), mid_ * 0.85);
        if (close_ > 0.0) {
          float lum = dot(c0, vec3(0.333)), green = smoothstep(0.05, 0.3, (c0.g - max(c0.r, c0.b)) / lum), sand = (1.0 - green) * smoothstep(0.25, 0.6, (c0.r - c0.b) / lum) * smoothstep(0.25, 0.45, lum), white_ = smoothstep(0.75, 0.95, c0.b);
          vec3 w = abs(vUp); w = pow(w, vec3(4.0)); w /= w.x + w.y + w.z; vec3 kind = vec3(green, sand, max(0.0, 1.0 - green - sand)); float t = dot(look3(2.6, w), kind) * 2.0, t2 = dot(look3(13.0, w.xyz), kind) * 2.0;
          diffuseColor.rgb *= mix(1.0, t * mix(1.0, t2, 0.7), close_ * mix(0.9, 0.3, white_));
        }`);
    };
    cur.group.add(new THREE.Mesh(g, m));
  }

  // ---------- little helpers to build things ----------
  const mat = (color) => new THREE.MeshLambertMaterial({ color });
  function add(geo, color, x, y, z) { const m = new THREE.Mesh(geo, typeof color === 'string' ? mat(color) : color); m.position.set(x, y, z); cur.group.add(m); return m; }
  // many copies of one shape, drawn all at once (fast!)
  function many(geo, list, vertexColors, paint) {
    const m = new THREE.InstancedMesh(geo, paint || new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: !!vertexColors }), list.length), o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach((e, i) => {
      o.position.set(e.x, e.y, e.z); o.scale.set(e.sx, e.sy, e.sz); o.updateMatrix();
      m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(e.color));
    });
    m.frustumCulled = false; cur.group.add(m); return m;
  }
  const solid = (c) => { cur.colliders.push(c); return c; };
  const box = (x, z, w, d, y0, y1) => solid({ kind: 'box', x, z, w: w / 2, d: d / 2, y0, y1 });
  const cyl = (x, z, r, y0, y1) => solid({ kind: 'cyl', x, z, r, y0, y1 });
  const poly = (pts, y0, y1, holes) => {     // any flat shape: pts = [x, z, x, z, ...]
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 1]); z1 = Math.max(z1, pts[i + 1]); }
    return solid({ kind: 'poly', pts, holes: holes && holes.length ? holes : null, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: (x1 - x0) / 2, d: (z1 - z0) / 2, y0, y1 });
  };

  // ---------- targets ----------
  let targetTex;
  function bullseyeTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.scale(4, 4);
    [['#ffffff', 128], ['#ff3b30', 112], ['#ffffff', 80], ['#ff3b30', 51], ['#ffd400', 20]].forEach(([col, r]) => { g.fillStyle = col; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
  }
  // The target is paint on the ground: it follows the ground, and nothing sticks up. Only the very top of the Eiffel Tower and the Gherkin get a thin plate, because there is no floor there.
  // only = you can only see it during its own jump. roof = { x, z, turn, w, d } = paint only on this roof
  let paintMat;
  function target(place, x, z, y, r, only, roof) {
    targetTex = targetTex || bullseyeTexture(); const plate = only && !roof, me = cur, tops = cur.colliders.filter((c) => c.y1 > y - 9 && c.y1 < y + 2 && Math.hypot(c.x - x, c.z - z) < 400);
    const high = plate ? () => y + 0.35 : cur.id !== 'island' ? () => y : (a, b) => { let h = heightAt(a, b); for (const c of tops) if (inside(c, a, b, 0)) h = Math.max(h, c.y1); return Math.abs(h - y) < 14 ? h : y; };
    if (!paintMat) { paintMat = (roof) => { const m = new THREE.MeshLambertMaterial({ map: targetTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }); m.onBeforeCompile = (s) => { s.uniforms.roof_ = { value: roof ? new THREE.Vector4(roof.x, roof.z, roof.w, roof.d) : new THREE.Vector4(0, 0, 1e6, 1e6) }; s.uniforms.turn_ = { value: roof ? roof.turn : 0 };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vG; uniform vec4 roof_; uniform float turn_; ${SD.HD.NOISE}`).replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 q = vG.xz - roof_.xy; q = vec2(q.x * cos(turn_) - q.y * sin(turn_), q.x * sin(turn_) + q.y * cos(turn_)); if (abs(q.x) > roof_.z || abs(q.y) > roof_.w) discard;      // (only on the roof)
          float near_ = 1.0 - smoothstep(30.0, 180.0, length(cameraPosition - vG)), worn = vnoise(vG.xz * 0.9) * 0.45 + vnoise(vG.xz * 5.0) * 0.3 + vnoise(vG.xz * 24.0) * 0.25; diffuseColor.rgb *= mix(0.94, 0.80 + 0.26 * worn, near_); diffuseColor.a *= mix(1.0, 0.97 - 0.75 * smoothstep(0.62, 0.80, worn), near_); }`); }; return m; }; }
    const p = [], uv = [], ix = [], RI = cur.id === 'island' ? 16 : 1, N = 72; for (let i = 0; i <= RI; i++) for (let k = 0; k <= N; k++) { const q = i / RI * r, a = k / N * Math.PI * 2, dx = Math.cos(a) * q, dz = Math.sin(a) * q; p.push(dx, high(x + dx, z + dz) - y + (cur.id === 'island' ? 0.12 : 0.03), dz); uv.push(0.5 + dx / r / 2, 0.5 - dz / r / 2); }
    for (let i = 0; i < RI; i++) for (let k = 0; k < N; k++) { const o = i * (N + 1) + k, w = o + N + 1; ix.push(o, o + 1, w, o + 1, w + 1, w); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, paintMat(roof)); m.position.set(x, y, z); m.renderOrder = 0.58; m.receiveShadow = true; cur.group.add(m); const show = [m];
    if (plate) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.35, 72), mat('#d8dade')); o.position.set(x, y + 0.17, z); cur.group.add(o); show.push(o); }
    const top3 = plate ? cyl(x, z, r, y - 0.5, y + 0.35) : { off: false };
    // a colored beam of light so you can find it from the sky
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, 600, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: place.color, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(x, y + 302, z); beam.renderOrder = 3; cur.group.add(beam);
    show.push(beam); const t = { place, x, z, y: high(x, z), high, r, map: cur.id, group: cur.group, only: only ? show : null, beam, solid: top3 };
    targets.push(t); return t;
  }

  // ---------- rings (the checkpoints) ----------
  // GOLD rings are for the free drop, PINK rings are for the parachute.
  // The path is worked out backwards: from the target up to the plane.
  const ringGeo = new THREE.TorusGeometry(15, 1.8, 8, 30);
  function makeTrail(t) {
    const p = t.place, a = p.from * Math.PI / 180, list = [];
    const away = { x: Math.sin(a), z: Math.cos(a) };           // from the target toward where you come from
    const spot = (s, up, side) => new THREE.Vector3(t.x + away.x * s + away.z * side, t.y + up, t.z + away.z * s - away.x * side);
    // PINK: 5 rings gliding down to the target
    const pink = (s) => {
      if (p.id === 'canyon') return new THREE.Vector3(canyonX(t.z + s), t.y + 16 + s * 0.5, t.z + s);     // follow the canyon
      if (p.id === 'arch') return spot(s, s < 190 ? 10 + s * 0.2 : 48 + (s - 190) * 0.5, 0);             // under the arch
      if (p.id === 'legs') return spot(s, 4 + s * 0.42, 0);                                              // low, between the legs
      return spot(s, 14 + s * 0.5, Math.sin(s / 520 * Math.PI) * p.wiggle);
    };
    const S1 = 460, last = pink(S1);
    // GOLD: 10 rings. The path wiggles, and it is steep in some parts (dive!) and flat in others (fly forward!)
    const y0 = last.y - t.y + 85, y1 = SD.S.jumpHeight - 90, n = 10, s0 = S1 + 75, len = (y1 - y0) * 0.5;
    const gold = (u) => {                                       // u = 0 at the bottom, 1 at the top
      const q = p.id === 'canyon' ? last.x - t.x : p.id === 'arch' || p.id === 'legs' ? 0 : Math.sin(S1 / 520 * Math.PI) * p.wiggle;
      const v = spot(s0 + len * (u + Math.sin(u * Math.PI * 4) * 0.035), y0 + (y1 - y0) * u, Math.sin(u * Math.PI * 2.5) * p.wiggle);
      v.x += p.id === 'canyon' ? q : away.z * q; if (p.id !== 'canyon') v.z -= away.x * q;
      return v;
    };
    const put = (pos, next, kind) => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: kind === 'gold' ? '#ffc400' : '#ff3ea5', transparent: true })); m.renderOrder = 3;     // (after the clouds, so you always see the rings)
      m.position.copy(pos); m.lookAt(next); m.visible = false; t.group.add(m);
      list.push({ pos, mesh: m, kind, size: kind === 'gold' || p.id === 'legs' ? 1 : 1.35, state: 'wait', pop: 0, dir: next.clone().sub(pos).normalize() });
    };
    for (let i = n - 1; i >= 0; i--) put(gold(i / (n - 1)), i ? gold((i - 0.5) / (n - 1)) : last, 'gold');
    for (let i = 4; i >= 0; i--) { const s = 80 + (S1 - 80) * i / 4; put(pink(s), pink(Math.max(10, s - 30)), 'pink'); }
    t.rings = list;
    // where the plane should be when you jump, and which way it flies
    const top = list[0].pos;
    t.exit = { x: top.x + away.x * 96, y: t.y + SD.S.jumpHeight, z: top.z + away.z * 96, yaw: Math.atan2(-away.x, -away.z) };
  }

  // the houses of Sunny Town: colored boxes, and this paints windows, doors and a flat roof on them
  function townPaint(color, half) {
    const m = new THREE.MeshLambertMaterial({ color }); m.customProgramCacheKey = () => 'town' + !!half;
    m.onBeforeCompile = (s) => {
      s.uniforms.half_ = { value: half || new THREE.Vector3() };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 half_; varying vec3 vAt, vHalf, vSide; varying float vHigh, vSeed;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 size_ = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vHalf = size_ * 0.5; vAt = position * size_; vHigh = (instanceMatrix * vec4(position, 1.0)).y - 14.0; vSeed = floor(instanceMatrix[3].x * 0.1 + instanceMatrix[3].z * 0.37);
        #else
          vHalf = half_; vAt = position; vHigh = (modelMatrix * vec4(position, 1.0)).y - 14.0; vSeed = 7.0;
        #endif
        vSide = normal;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt, vHalf, vSide; varying float vHigh, vSeed; ${SD.HD.NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wall = diffuseColor.rgb * (0.93 + 0.10 * vnoise(vAt.xz * 0.5 + vAt.y * 0.3));
        if (vSide.y > 0.5) {          // the roof: gravel, with a little wall around it
          vec2 e = vHalf.xz - abs(vAt.xz); float rim = min(e.x, e.y); diffuseColor.rgb = rim < 0.7 ? wall * 1.06 : mix(vec3(0.42, 0.40, 0.37), wall, 0.25) * (0.85 + 0.3 * vnoise(vAt.xz * 2.0)) * (0.72 + 0.28 * smoothstep(0.7, 2.2, rim));
        } else {
          bool a_ = abs(vSide.x) > 0.5; float u = a_ ? vAt.z : vAt.x, h = a_ ? vHalf.z : vHalf.x, n = max(1.0, floor(h * 2.0 / 3.6)), x = (u + h) / (h * 2.0) * n, i = floor(x), w = h * 2.0 / n, dx = (fract(x) - 0.5) * w, side = floor((a_ ? 3.5 : 0.5) + (a_ ? vSide.x : vSide.z)), sd = floor(vSeed + 0.5), high = vHalf.y - vAt.y;
          float f = floor(vHigh / 3.3), y = vHigh - f * 3.3, soft = fwidth(u) + fwidth(vHigh), px = max(0.02, soft * 0.7), fade = 1.0 - smoothstep(0.5, 2.6, soft), r = h21(vec2(i + sd * 3.0, f + side * 7.0)); bool low = f < 0.5, door = low && mod(i + sd, 4.0) < 1.5 && mod(i + sd, 4.0) > 0.5;
          vec2 c = door ? vec2(0.75, 1.2) : low ? vec2(1.25, 1.0) : vec2(0.68, 0.85), at = door ? vec2(0.0, 1.2) : vec2(0.0, low ? 1.55 : 1.75), q = abs(vec2(dx, y) - at) - c; float d = max(q.x, q.y), in_ = 1.0 - smoothstep(-px, px, d), frame = (1.0 - smoothstep(0.16 - px, 0.16 + px, d)), bar = door ? 0.0 : 1.0 - smoothstep(0.04, 0.04 + px, abs(dx));
          vec3 glass = mix(vec3(0.05, 0.08, 0.11), vec3(0.20, 0.30, 0.40), smoothstep(-0.9, 1.1, (y - at.y) + (r - 0.5) * 1.5)); if (r > 0.72 && !low) glass = mix(glass, vec3(0.75, 0.70, 0.60), step(0.25, abs(dx) - 0.10)); vec3 wood = mix(vec3(0.30, 0.14, 0.07), vec3(0.05, 0.20, 0.22), step(0.5, fract(sd * 0.37)));
          if (high < 2.2 || vHigh < 0.0) { in_ = 0.0; frame = 0.0; bar = 0.0; }
          vec3 k = mix(wall, vec3(0.92, 0.91, 0.87), frame); k = mix(k, door ? wood : mix(glass, vec3(0.9), bar), in_); k = mix(mix(wall, vec3(0.28, 0.32, 0.36), 0.22), k, fade);
          float band = smoothstep(0.16, 0.10, abs(vHigh - 3.3)) + smoothstep(0.45, 0.35, high); k = mix(k, vec3(0.90, 0.88, 0.83), clamp(band, 0.0, 1.0) * 0.8 * fade); k *= mix(0.72, 1.0, smoothstep(-0.2, 0.9, vHigh)); diffuseColor.rgb = k;
        }`);
    }; return m;
  }

  function makePlaces() {
    const P = Object.fromEntries(SD.PLACES.map((p) => [p.id, p]));
    // --- Sunny Town: colored boxes, one giant tower in the middle
    const paint = ['#ffd166', '#ef8a6b', '#7fc8f8', '#f7f1e3', '#b8a1ff', '#8fe3b0', '#ff9eb5'], houses = [];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const x = i * 88, z = 1000 + j * 88;
      if ((!i && !j) || Math.hypot(i, j) > 4.4 || rnd() < 0.12) continue;
      const w = 34 + rnd() * 16, d = 34 + rnd() * 16, h = 14 + rnd() * rnd() * 85 * (1.2 - Math.hypot(i, j) / 6);
      houses.push({ x, z, y: 14 + h / 2 - 2, sx: w, sy: h + 4, sz: d, color: paint[Math.floor(rnd() * paint.length)] });
      box(x, z, w, d, 0, 14 + h);
    }
    many(new THREE.BoxGeometry(1, 1, 1), houses, false, townPaint('#ffffff'));
    add(new THREE.BoxGeometry(74, 170, 74), townPaint('#5b7cfa', new THREE.Vector3(37, 85, 37)), 0, 97, 1000); box(0, 1000, 74, 74, 0, 182);
    add(new THREE.BoxGeometry(75, 4, 75), '#ffffff', 0, 120, 1000); add(new THREE.BoxGeometry(75, 4, 75), '#ffffff', 0, 70, 1000);
    target(P.town, 0, 1000, 183, 36);
    // --- Snow Peak
    target(P.peak, -1200, -1200, heightAt(-1200, -1200), 34);
    // --- Boom Volcano: lava you can bounce on
    add(new THREE.CylinderGeometry(LAVA.r + 25, LAVA.r + 25, 2, 24), new THREE.MeshBasicMaterial({ color: '#ff5a14' }), LAVA.x, LAVA.y, LAVA.z);
    target(P.volcano, 1450, -620, heightAt(1450, -620) + 1, 36);
    // --- Blue Lake
    target(P.lake, -1350, 500, heightAt(-1350, 500) + 0.5, 30);
    // --- Red Canyon
    target(P.canyon, 1500, -160, heightAt(1500, -160) + 0.5, 36);
    // --- Giant Arch
    ARCH.y = heightAt(ARCH.x, ARCH.z) - 4;
    add(new THREE.TorusGeometry(ARCH.R, ARCH.t, 8, 22, Math.PI), '#d98a4e', ARCH.x, ARCH.y, ARCH.z);
    target(P.arch, ARCH.x, ARCH.z + 190, heightAt(ARCH.x, ARCH.z + 190) + 1, 34);
    // --- Floating Island
    add(new THREE.CylinderGeometry(100, 90, 14, 14), '#6cc24a', 200, 493, -1900);
    add(new THREE.ConeGeometry(92, 130, 14), '#94897f', 200, 421, -1900).rotation.x = Math.PI;
    cyl(200, -1900, 98, 400, 500);
    target(P.sky, 200, -1900, 500.5, 32);
    // --- Treasure Island: a chest and a pirate ship
    target(P.pirate, 2300, 2150, heightAt(2300, 2150) + 0.5, 32);
    add(new THREE.BoxGeometry(14, 8, 9), '#8a5a2b', 2300, 21, 2090); add(new THREE.BoxGeometry(14.4, 3, 9.4), '#ffd400', 2300, 26, 2090); box(2300, 2090, 14, 9, 0, 27.5);
    add(new THREE.BoxGeometry(26, 14, 70), '#7a4a26', 2040, 5, 2300); add(new THREE.BoxGeometry(2.5, 60, 2.5), '#5a3519', 2040, 40, 2300);
    add(new THREE.BoxGeometry(34, 30, 1.5), '#ffffff', 2040, 48, 2302); box(2040, 2300, 26, 70, -10, 12);

  }

  function makeNature() {
    // trees: a cone on a stick
    const tops = [], sticks = [];
    for (let k = 0; k < 9000 && tops.length < 1500; k++) {
      const x = (rnd() * 2 - 1) * 2500, z = (rnd() * 2 - 1) * 2500, h = heightAt(x, z);
      if (h < 12 || h > 330 || noise(x / 260 + 70, z / 260) < 0.5) continue;
      if (Math.hypot(x, z - 1000) < 470 || Math.hypot(x - 1500, z - 650) < 680 || Math.hypot(x - LAVA.x, z - LAVA.z) < 460) continue;
      if (targets.some((t) => t.map === 'island' && Math.hypot(x - t.x, z - t.z) < 75) || Math.hypot(x - ARCH.x, z - ARCH.z) < 130) continue;
      const s = 0.8 + rnd() * 0.9;
      sticks.push({ x, y: h + 2 * s, z, sx: s, sy: s, sz: s, color: '#8a5a2b' });
      tops.push({ x, y: h + 11 * s, z, sx: s, sy: s, sz: s, color: rnd() < 0.5 ? '#2f8a3c' : '#3da24a' });
    }
    const wood = many(new THREE.CylinderGeometry(0.9, 1.1, 8, 5), sticks), green = many(new THREE.ConeGeometry(5.5, 16, 7), tops), near = new Map();
    // is there a tree here? Then it catches you
    tops.forEach((t, i) => { const k = key(Math.floor(t.x / SQ), Math.floor(t.z / SQ)); if (!near.has(k)) near.set(k, []); near.get(k).push(i); });
    cur.tree = (p) => {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of near.get(key(Math.floor(p.x / SQ) + a, Math.floor(p.z / SQ) + b)) || []) { const t = tops[i], s = t.sx, r = Math.min(4.6 * s, (t.y + 8 * s - p.y) / 16 * 5.5), d = Math.hypot(p.x - t.x, p.z - t.z); if (d < r && p.y > t.y - 8 * s) return { x: t.x, z: t.z, y: t.y - 11 * s, hang: 6.5, r: (19 * s - 6.5) / 16 * 5.5, out: 1.02, color: t.color, meshes: [[wood, i], [green, i]] }; }
      return null;
    };
    // (there were white balls here as clouds. Now we have real clouds: see sky.js. We still roll the same dice, so the rest of the island stays the same)
    for (let i = 0; i < 45; i++) {
      for (let k = 0; k < 3; k++) rnd();
      for (let k = 0; k < 20; k++) rnd();
    }
    // hot air balloons: bounce on them!
    [[-600, 620, 300, '#ff4f6d'], [700, 520, 300, '#5b7cfa'], [500, 700, -900, '#ffb703'], [-1700, 560, -300, '#8a5cff'], [-500, 480, 1500, '#00b894'], [1000, 640, 1500, '#ff7a1a']].forEach(([x, y, z, c]) => {
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(32, 16, 12), mat(c)); g.add(ball);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(32.4, 32.4, 9, 16, 1, true), mat('#ffffff')); g.add(band);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(9, 8, 9), mat('#8a5a2b')); basket.position.y = -48; g.add(basket);
      g.position.set(x, y, z); cur.group.add(g); cur.balloons.push({ x, y, z, r: 33, mesh: g, base: y, squash: 0 });
    });
  }

  function buildIsland() {
    makeLand(); makePlaces(); makeNature();
    cur.sea = add(new THREE.CircleGeometry(9000, 48), SD.HD.water('#0f5d74'), 0, 0, 0); cur.sea.rotation.x = -Math.PI / 2;
    Object.assign(cur, { floor: islandFloor, bump: archBump, lava: lavaAt, drawMap: drawIsland });
  }
  function init(s, renderer) {
    root = s;
    SD.HD.build(root, renderer);                        // the sun, the sky and the haze
    const build = (id, f) => { cur = maps[id] = newMap(id); cur.group.visible = false; root.add(cur.group); f(); sortColliders(cur); };
    build('island', buildIsland);
    build('paris', () => SD.buildParis({ map: cur, U, rnd, add, mat, box, poly, target, addSolid: (m, c) => { cur = m; addSolid(m, c); } }));
    build('london', () => SD.buildLondon({ map: cur, U, add, mat, box, poly, target, addSolid: (m, c) => { cur = m; addSolid(m, c); } }));       // (only the targets: the city itself is built when you go there)
    targets.sort((a, b) => SD.PLACES.indexOf(a.place) - SD.PLACES.indexOf(b.place));
    targets.forEach(makeTrail);
    use('island');
  }
  // go to another map
  function use(id) {
    M = maps[id]; if (M.open) { const open = M.open; M.open = null; cur = M; open(); sortColliders(M); }
    for (const k in maps) maps[k].group.visible = k === id;
    root.fog.near = M.fog[0]; root.fog.far = M.fog[1];
  }

  // ---------- questions the player asks the world ----------
  // A city has thousands of walls. We sort them into squares of 64 m, so we only check the ones close to you.
  const SQ = 64, key = (i, j) => i * 4096 + j;
  function sortColliders(m) {
    m.near = m.near || new Map(); for (const c of m.colliders) addSolid(m, c); m.colliders = [];
  }
  function addSolid(m, c) {
    if (c.sorted) return; c.sorted = true; m.near = m.near || new Map();
    const w = (c.r || c.w) + 1, d = (c.r || c.d) + 1;
    for (let i = Math.floor((c.x - w) / SQ); i <= Math.floor((c.x + w) / SQ); i++) for (let j = Math.floor((c.z - d) / SQ); j <= Math.floor((c.z + d) / SQ); j++) {
      const k = key(i, j); if (!m.near.has(k)) m.near.set(k, []); m.near.get(k).push(c);
    }
  }
  const NONE = [], close = (x, z) => M.near.get(key(Math.floor(x / SQ), Math.floor(z / SQ))) || NONE;
  // is this point inside a flat shape? and which wall is the closest?
  function inPoly(p, x, z) {
    let yes = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) yes = !yes;
    return yes;
  }
  function wall(p, x, z) {
    let best = { d: 1e9 };
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j], az = p[j + 1], ex = p[i] - ax, ez = p[i + 1] - az, l = ex * ex + ez * ez || 1, t = U.clamp(((x - ax) * ex + (z - az) * ez) / l, 0, 1), dx = x - ax - ex * t, dz = z - az - ez * t, d = Math.hypot(dx, dz);
      if (d < best.d) { const n = Math.sqrt(l); best = { d, x: ez / n, z: -ex / n }; }   // the direction that points away from the building
    }
    return best;
  }
  // a building can have a courtyard: a hole where you are outside again
  const inBlock = (c, x, z) => inPoly(c.pts, x, z) && !(c.holes && c.holes.some((h) => inPoly(h, x, z)));
  const blockWall = (c, x, z) => { let w = wall(c.pts, x, z); if (c.holes) for (const h of c.holes) { const q = wall(h, x, z); if (q.d < w.d) w = q; } return w; };
  const inside = (c, x, z, m) => {
    if (c.off) return false;
    if (c.kind === 'cyl') return Math.hypot(x - c.x, z - c.z) < c.r + m;
    if (Math.abs(x - c.x) >= c.w + m || Math.abs(z - c.z) >= c.d + m) return false;
    return c.kind === 'box' || inBlock(c, x, z) || (m > 0 && blockWall(c, x, z).d < m);
  };
  function islandFloor(x, z) {
    const y = heightAt(x, z);
    return y < -0.5 && Math.hypot(x - LAVA.x, z - LAVA.z) > 200 ? { y: -0.05, water: true } : { y, water: false };       // (half a meter deep: you can still stand there)
  }
  // the floor under you: the land, a roof, or the water. "fromY" = where your feet were
  function floorAt(x, z, fromY) {
    const f = M.floor(x, z);
    for (const c of close(x, z)) { if (c.y1 <= f.y) continue; if (c.top) { if (inside(c, x, z, 0)) { const y = c.top(x, z); if (y > f.y && fromY >= y - 1.6) { f.y = y; f.water = false; } } continue; } if (fromY >= c.y1 - 1.6 && inside(c, x, z, 0)) { f.y = c.y1; f.water = false; } }
    return f;
  }
  // did you bump into the side of something? gives back which way to push you out
  // is this spot inside a wall? (for the camera: it must never look at the inside of a house)
  const inWall = (x, y, z, m) => { for (const c of close(x, z)) if (y < c.y1 + m && y > c.y0 - m && inside(c, x, z, m) && (!c.top || y < c.top(x, z) + m)) return true; return false; };
  const solidIn = (m, x, y, z) => { for (const c of (m.near && m.near.get(key(Math.floor(x / SQ), Math.floor(z / SQ)))) || NONE) if (y < c.y1 && y > c.y0 && inside(c, x, z, 0) && (!c.top || y < c.top(x, z))) return c; return null; };      // the same for a map that is still loading
  const bump = (p) => wallAt(p) || (M.bump ? M.bump(p) : null);
  function wallAt(p) {
    for (const c of close(p.x, p.z)) {
      if (p.y >= c.y1 - 1.6 || p.y + 2.4 < c.y0 || !inside(c, p.x, p.z, 0.8)) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      if (c.top && inBlock(c, p.x, p.z)) {        // a roof with many heights: is it really higher than you here? Then push to the closest lower spot
        if (p.y >= c.top(p.x, p.z) - 1.6) continue; let best = null; for (let d = 1; d < 9 && !best; d += 1) for (let a = 0; a < 6.28; a += 0.785) { const x = Math.sin(a), z = Math.cos(a); if (c.top(p.x + x * d, p.z + z * d) - 1.6 <= p.y) { best = { x, z, push: d }; break; } }
        if (best) return best;
      }
      if (c.kind === 'cyl') { const l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l, push: c.r + 0.85 - l }; }
      if (c.kind === 'poly') { const w = blockWall(c, p.x, p.z); return { x: w.x, z: w.z, push: inBlock(c, p.x, p.z) ? w.d + 0.85 : Math.max(0, 0.85 - w.d), flat: !c.top && p.y + 2.2 < c.y1 }; }
      const ox = c.w + 0.85 - Math.abs(dx), oz = c.d + 0.85 - Math.abs(dz);
      return ox < oz ? { x: Math.sign(dx) || 1, z: 0, push: ox } : { x: 0, z: Math.sign(dz) || 1, push: oz };
    }
    return null;
  }
  function archBump(p) {
    const ax = p.x - ARCH.x, ay = p.y + 1.2 - ARCH.y, az = p.z - ARCH.z, l = Math.hypot(ax, ay);
    const q = l - ARCH.R, gap = Math.hypot(q, az);
    if (ay > 0 && gap < ARCH.t + 0.8) { const s = Math.abs(az) > Math.abs(q) ? { x: 0, z: Math.sign(az) || 1 } : { x: Math.sign(q * ax) || 1, z: 0 }; return { ...s, push: 1 }; }
    return null;
  }
  const lavaAt = (p) => Math.hypot(p.x - LAVA.x, p.z - LAVA.z) < LAVA.r + 20 && p.y < LAVA.y + 2;
  const balloonAt = (p) => M.balloons.find((b) => Math.hypot(p.x - b.x, p.y + 1.2 - b.y, p.z - b.z) < b.r + 1);

  // show only the rings of the jump you are doing
  const RING_COLORS = { gold: '#ffc400', pink: '#ff3ea5' };
  function showRings(t) {
    use(t.map);
    if (M.bare) M.bare(null); for (const o of targets) if (o.only) { for (const m of o.only) m.visible = o === t; o.solid.off = o !== t; }
    for (const o of targets) for (const r of o.rings) { r.state = 'wait'; r.pop = 0; r.mesh.visible = o === t; r.mesh.scale.setScalar(r.size); r.mesh.material.color.set(RING_COLORS[r.kind]); }
  }

  function update(dt, time, p, next) {
    if (M.stream) M.stream(p);
    if (M.live) M.live(dt, p);
    root.fog.near = M.fog[0]; root.fog.far = M.fog[1];
    if (M.sea) { M.sea.position.x = p.x; M.sea.position.z = p.z; }
    for (const t of targets) for (const r of t.rings) {
      if (!r.mesh.visible) continue;
      if (r.state === 'got') { r.pop += dt * 2.5; r.mesh.scale.setScalar(r.size + r.pop * 1.4); if (r.pop > 1) r.mesh.visible = false; }
      else if (r.state === 'miss') r.mesh.material.color.set('#8b98a5');
      else r.mesh.scale.setScalar(r.size * (r === next ? 1.06 + Math.sin(time * 7) * 0.06 : 1));   // the next ring pulses
    }
    // the light beams fade away when you get close, so they never hide the view
    for (const t of targets) if (t.map === M.id) t.beam.material.opacity = 0.35 * U.smooth(350, 1000, Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z));
    for (const b of M.balloons) {
      b.y = b.base + Math.sin(time * 0.6 + b.x) * 8; b.squash = Math.max(0, b.squash - dt * 2);
      b.mesh.position.y = b.y; b.mesh.scale.set(1 + b.squash * 0.25, 1 - b.squash * 0.35, 1 + b.squash * 0.25);
    }
  }

  // the little map in the corner
  function drawIsland(size) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    g.fillStyle = '#2b9fe0'; g.fillRect(0, 0, size, size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = (i / size * 2 - 1) * HALF, z = (j / size * 2 - 1) * HALF, h = heightAt(x, z);
      if (h < 0) continue;
      g.fillStyle = colorAt(x, z, h, Math.abs(heightAt(x + 20, z) - h) / 20); g.fillRect(i, j, 1, 1);
    }
    return c;
  }

  return {
    init, use, update, floorAt, bump, wallAt, inWall, inPoly, solidIn, balloonAt, showRings, targets, maps,
    lavaAt: (p) => !!M.lava && M.lava(p),
    landAt: (x, z) => M.floor(x, z).y,
    bare(at) { if (M.bare) M.bare(at); },          // no grass here: [x, z, how wide] (in the hole you made)
    nameOf(p, e) {                                 // what did you hit? (see js/jokes.js)
      const t = e.kind !== 'wall' && targets.find((o) => o.map === M.id && !o.solid.off && Math.hypot(p.x - o.x, p.z - o.z) < o.r && Math.abs(p.y - o.high(p.x, p.z)) < 3); if (t) return 'target'; const n = (M.nameOf ? M.nameOf(p, e) : e.kind === 'wall' ? 'house' : '') || 'ground'; return e.kind === 'head' && (n === 'ground' || n === 'grass') ? 'head' : n;
    },
    tree: (p) => (M.tree ? M.tree(p) : null), carAt: (p) => (M.carAt ? M.carAt(p) : null), wreck(c) { M.wreck(c); }, hit: (x, z, y, r) => (M.hit ? M.hit(x, z, y, r) : 0), fans(t) { const m = maps[t.map]; if (m.fans) m.fans(t); }, heal() { for (const m of Object.values(maps)) if (m.heal) m.heal(); },
    spot: (p) => (M.spot ? M.spot(p) : null),       // did you land somewhere special?
    get map() { return M; }, get balloons() { return M.balloons; },
    edge(p) { return M.edge ? M.edge(p) : null; },
    prepare(p) { if (M.stream) M.stream(p, true); },     // build everything around this point now
  };
})();
