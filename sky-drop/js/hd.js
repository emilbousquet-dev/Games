// ============================================================
//  SKY DROP: HD
//  Everything that makes the world look real: the sun and its shadows, the sky with clouds,
//  haze far away, shiny water, detailed walls and leafy trees.
//  Most of this file is "shaders": tiny programs that run on the graphics card, once for every pixel!
// ============================================================
SD.HD = (function () {
  // the sun stands in the south, like on a summer day in Paris (and like in the photos)
  const SUN = new THREE.Vector3(-0.27, 0.72, 0.78).normalize(), HAZE = '#b4cbe0', SKY = '#2f6fc0';
  const time = { value: 0 }, uSun = { value: SUN }, uHaze = { value: new THREE.Color(HAZE) }, uSky = { value: new THREE.Color(SKY) };
  // small functions that all our shaders share
  const NOISE = `
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }`;
  const SKYFN = `
    uniform vec3 uSun, uHaze, uSky;
    vec3 skyColor(vec3 d) {      // what you see if you look in direction d
      float up = max(d.y, 0.0), s = max(dot(d, uSun), 0.0); vec3 c = mix(uHaze, uSky, 1.0 - exp(-up * 3.6)); c = mix(c, uSky * 0.62, smoothstep(0.35, 1.0, up));
      return c + vec3(1.0, 0.86, 0.62) * (pow(s, 7.0) * 0.16 + pow(s, 90.0) * 0.35);
    }`;
  // haze: soft and natural, instead of a wall of fog
  THREE.ShaderChunk.fog_fragment = `
    #ifdef USE_FOG
      float hazy = vFogDepth / fogFar * 1.5, fogFactor = 1.0 - exp(-hazy * hazy * hazy * hazy - vFogDepth * 0.00004);
      vec3 far_ = mix(pow((fogColor + 0.055) / 1.055, vec3(2.4)), fogColor / 12.92, step(fogColor, vec3(0.04045)));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, far_, fogFactor);
    #endif`;
  // haze has to come before the "film" colors, so the far city fades exactly into the sky
  const fixOrder = (name) => { const s = THREE.ShaderLib[name]; s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', '#include <fog_fragment>\n#include <tonemapping_fragment>'); };
  ['lambert', 'basic', 'standard', 'physical'].forEach(fixOrder);

  // ---------- the sky ----------
  let dome, light, warm, quality = 0;
  function build(scene, renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
      uniforms: { uSun, uHaze, uSky, time }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 50.0, 1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vDir; uniform float time; ${NOISE} ${SKYFN}
        void main() {
          vec3 d = normalize(vDir), c = skyColor(d); float s = max(dot(d, uSun), 0.0);
          if (d.y > 0.015) {                       // thin clouds of ice, very high up (the fluffy clouds are in sky.js)
            vec2 p = d.xz / (d.y + 0.09) * 1.15 + time * 0.004; float n = fbm(p + fbm(p * 1.7) * 0.55), k = smoothstep(0.5, 0.95, n) * 0.62, lit = fbm(p + uSun.xz * 0.16 + fbm(p * 1.7) * 0.55);
            vec3 cloud = mix(vec3(1.32, 1.28, 1.22), vec3(0.62, 0.68, 0.78), smoothstep(0.42, 0.95, lit)) + vec3(1.0, 0.85, 0.6) * pow(s, 12.0) * 0.5;
            c = mix(c, cloud, k * 0.92 * smoothstep(0.015, 0.16, d.y));
          }
          c += vec3(1.0, 0.9, 0.7) * smoothstep(0.99955, 0.9998, dot(d, uSun)) * 14.0;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    // a small picture of the whole sky, so shiny things (helmet, goggles, plane) can mirror it
    { const W = 128, H = 64, px = new Uint16Array(W * H * 4), h = THREE.DataUtils.toHalfFloat, d = new THREE.Vector3(), c = new THREE.Color(), low = new THREE.Color(0.26, 0.25, 0.22), hz = uHaze.value, sk = uSky.value, deep = sk.clone().multiplyScalar(0.62), step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = ((i + 0.5) / W - 0.5) * Math.PI * 2, b = ((j + 0.5) / H - 0.5) * Math.PI; d.set(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)); const up = Math.max(d.y, 0), s = Math.max(0, d.dot(SUN)), g = Math.pow(s, 7) * 0.16 + Math.pow(s, 90) * 0.35 + (s > 0.9985 ? 30 : 0); c.copy(hz).lerp(sk, 1 - Math.exp(-up * 3.6)).lerp(deep, step(0.35, 1, up)).lerp(low, step(0, -0.08, d.y)); px.set([h(c.r + g), h(c.g + g * 0.88), h(c.b + g * 0.66), h(1)], (j * W + i) * 4); }
      const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; const p = new THREE.PMREMGenerator(renderer); api.env = p.fromEquirectangular(t).texture; p.dispose(); t.dispose(); }
    dome.frustumCulled = false; dome.renderOrder = 0.05;      // first everything that stands up, then the sky, then the ground: so we never paint sky or ground that is hidden behind a house
    scene.add(dome); scene.background = null; scene.fog = new THREE.Fog(HAZE, 1500, 5600);
    // the light: a warm strong sun, and soft blue light from the sky
    warm = new THREE.HemisphereLight('#bcd6f5', '#8f8672', 1.6); scene.add(warm);
    light = new THREE.DirectionalLight('#ffeed4', 4.1); light.castShadow = true; light.shadow.mapSize.set(SMALL ? 2048 : 4096, SMALL ? 2048 : 4096); light.shadow.bias = -0.0004; scene.add(light, light.target);
  }
  // The shadows follow you: high up they cover a big part of the city, close to the ground they are very sharp.
  const last = { x: 1e9, z: 1e9, r: 0, t: 0 };
  function update(renderer, dt, pos, high, moving) {
    time.value += dt; if (quality > 2) { return; }
    const R = Math.min(1500, Math.max(130, 90 + high * 1.5)), steps = Math.pow(1.35, Math.round(Math.log(R) / Math.log(1.35))); last.t += dt;
    const go = Math.hypot(pos.x - last.x, pos.z - last.z); if (steps === last.r && go < steps * (quality ? 0.14 : 0.07) && !(moving && last.t > 0.5)) return;
    last.r = steps; last.t = 0; last.x = pos.x; last.z = pos.z;
    const c = light.shadow.camera, y = 0; light.target.position.set(pos.x, y, pos.z); light.position.copy(light.target.position).addScaledVector(SUN, 1900);
    c.left = c.bottom = -steps; c.right = c.top = steps; c.near = 200; c.far = 3600; c.updateProjectionMatrix(); light.shadow.normalBias = steps / 2048 * 1.4; light.shadow.radius = 1.6; renderer.shadowMap.needsUpdate = true;
  }
  // for slow computers: smaller shadows, then no shadows
  function setQuality(q, renderer) { quality = q; if (!light) return; const n = q < 1 && !SMALL ? 4096 : 2048; if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; } light.shadow.mapSize.set(n, n); light.castShadow = q < 3; last.r = 0; renderer.shadowMap.needsUpdate = true; }

  // ---------- water: little waves, the sky in it, and the sun glittering ----------
  function water(deep, extra) {
    return new THREE.ShaderMaterial(Object.assign({ fog: true, uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uSun, uHaze, uSky, time, deep: { value: new THREE.Color(deep) } }),
      vertexShader: 'varying vec3 vP; \n#include <fog_pars_vertex>\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `varying vec3 vP; uniform float time; uniform vec3 deep; ${NOISE} ${SKYFN}
        #include <fog_pars_fragment>
        vec2 wave(vec2 p, float t) { float e = 0.35; float a = vnoise(p + t), b = vnoise(p + vec2(e, 0) + t), c = vnoise(p + vec2(0, e) + t); return vec2(a - b, a - c) / e; }
        void main() {
          vec3 v = cameraPosition - vP; float dist = length(v); v /= dist; vec2 p = vP.xz;
          vec2 n = wave(p * 0.55, time * 0.9) * 0.10 / (1.0 + dist * 0.004) + wave(p * 0.13 + 7.0, time * 0.35) * 0.10 / (1.0 + dist * 0.0012) + wave(p * 0.021, -time * 0.06) * 0.05;
          vec3 N = normalize(vec3(n.x, 1.0, n.y)); float f = 0.03 + 0.97 * pow(1.0 - max(dot(N, v), 0.0), 5.0); vec3 r = reflect(-v, N); r.y = abs(r.y);
          vec3 body = deep * (0.75 + 0.5 * vnoise(p * 0.012)) * 1.5; float g = pow(max(dot(r, uSun), 0.0), mix(420.0, 90.0, clamp(dist / 1500.0, 0.0, 1.0)));
          gl_FragColor = vec4(mix(body, skyColor(r), f) + vec3(1.0, 0.9, 0.7) * g * 2.2, 1.0);
          #include <fog_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }, extra));
  }

  // ---------- pictures ----------
  // The pictures are saved inside .js files, so the game also works when you just double-click index.html
  const waiting = {}, loaded = {}, SMALL = matchMedia('(pointer: coarse)').matches;      // phones and tablets get smaller pictures
  function photo(id, data) { const b = atob(data), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); createImageBitmap(new Blob([a], { type: data.startsWith('UklG') ? 'image/webp' : 'image/jpeg' }), { imageOrientation: 'none' }).then((im) => (SMALL && im.width > 1100 ? createImageBitmap(im, { resizeWidth: id === 'city' ? 2550 : 1024, resizeHeight: id === 'city' ? 2040 : Math.round(1024 * im.height / im.width), resizeQuality: 'high' }) : im)).then((im) => { const f = waiting[id]; delete waiting[id]; if (f) f(im); else loaded[id] = im; }); }
  function get(id, file, f) { if (loaded[id]) { const im = loaded[id]; delete loaded[id]; f(im); return; } waiting[id] = f; if (!file) return; const s = document.createElement('script'); s.src = file; s.onload = () => s.remove(); s.onerror = () => { s.remove(); delete waiting[id]; f(null); }; document.head.append(s); }
  const blank = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
  function texture(im, color, sharp) { const t = new THREE.Texture(im); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharp || 8; if (color) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }

  // ---------- leaves: a picture of a small branch, drawn with 900 little leaves ----------
  function leafTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); let s = 5; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
    g.fillStyle = 'rgba(70,100,40,0.004)'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) { const a = R() * 6.28, r = Math.pow(R(), 0.62) * 232, l = 30 + (i / 900) * 32 + R() * 14; g.save(); g.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); g.rotate(R() * 6.28); g.fillStyle = `hsl(${70 + R() * 30},${26 + R() * 20}%,${l * 0.94}%)`; g.beginPath(); g.ellipse(0, 0, 15, 7.5, 0, 0, 7); g.fill(); g.strokeStyle = `hsla(80,30%,${l - 16}%,.7)`; g.lineWidth = 1; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.stroke(); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  // real grass (red), sand (green) and stone (blue) from very close by, for the ground of Paris and of the island
  let detail_; const detail = () => { if (!detail_) { detail_ = { value: blank(128, 128, 128) }; get('detail', 'js/photos/detail.js', (im) => { if (im) detail_.value = texture(im, false, 8); }); } return detail_; };
  // where the real grass is: a small picture for every square kilometer, all in one file (js/ground-map.js)
  let groundData = null, groundAsk = []; const ground = (d) => { groundData = d; const l = groundAsk; groundAsk = []; for (const f of l) f(); };
  function groundPic(id, f) { const go = () => { const t = groundData && groundData[id]; if (!t) return f(null); const b = atob(t), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); createImageBitmap(new Blob([a], { type: 'image/webp' }), { imageOrientation: 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(f, () => f(null)); }; if (groundData !== null) return go(); groundAsk.push(go); if (groundAsk.length > 1) return; const s = document.createElement('script'); s.src = 'js/ground-map.js'; s.onload = () => s.remove(); s.onerror = () => { s.remove(); ground(false); }; document.head.append(s); }
  // The layers of the ground lie flat on top of each other, and we paint them last. FLOOR = push them a tiny bit down, so things that stand on them always win. around = the plain land around the city, with a hole where the city is
  const FLOOR = { depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 2 }, around = (...sides) => new THREE.RingGeometry(Math.min(...sides.map(Math.abs)) * 0.96, 26000, 48, 8), under = (n) => 0.1 + (n + 21) * 0.001;
  const api = { FLOOR, around, under, ground, groundPic, detail, SUN, HAZE, NOISE, SKYFN, uSun, uHaze, uSky, time, build, update, setQuality, water, photo, get, blank, texture, leafTexture, env: null, cloudy: { value: 0 } };      // cloudy = are you in the shadow of a cloud? (0 to 1)
  return api;
})();
