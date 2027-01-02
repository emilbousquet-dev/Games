// ============================================================
//  SKY DROP: PARIS
//  The whole real city! Every street, park, bridge and tree comes from a real map.
//  The map is in js/paris-map.js, the famous models are in js/landmarks.js, the photos in js/photos.
//  Paris is huge, so we only build the neighbourhoods close to you, while you fly.
// ============================================================
SD.buildParis = function ({ map, U, rnd, add, mat, box, poly, target, addSolid }) {
  const DATA = SD.PARIS_MAP, P = Object.fromEntries(SD.PLACES.map((p) => [p.id, p])), UNIT = DATA.unit;
  map.half = 1500; map.follow = true; map.fog = [1500, 5600];
  const SEE = 5700, SEE_TREES = 2300;          // how far away we draw things (meters)
  const bytes = (text) => { const b = atob(text), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const numbers = (text) => new Int16Array(bytes(text).buffer);
  const c = new THREE.Color(), rgb = (hex, k = 1) => { c.set(hex); return [c.r * 255 * k, c.g * 255 * k, c.b * 255 * k]; };
  let near_ = 1, streets = null;                                  // smaller = draw less far (for slow computers)
  map.quality = (k) => { near_ = k; streets.quality(k); map.fog[1] = Math.max(4600, 5600 * k); };
  const far2 = (ax, az, p) => Math.hypot(ax - p.x, az - p.z);

  // Shapes are stored as: how many rings, then for each ring: how many points, x, z, x, z...
  // The first ring is the outside. The other rings are holes, like courtyards.
  function readShape(d, i, unit) {
    const rings = []; let n = d[i++];
    while (n--) { const k = d[i++], r = new Array(k * 2); for (let q = 0; q < k * 2; q++) r[q] = d[i++] * unit; rings.push(r); }
    return [rings, i];
  }
  const skip = (d, i) => { let n = d[i++]; while (n--) i += d[i] * 2 + 1; return i; };
  // a pile of triangles that becomes one 3D object
  function pile() {
    const pos = [], col = [], nor = [], info = [], stuff = []; let made = -1;
    // u = how far along the wall, len = how long the wall is, tall = how high, id = which house (every house is a bit different)
    let tall = 0, id = 0, len = 0; const put = (x, y, z, k, a, b, e, u) => { if (made >= 0) stuff.push(made); pos.push(x, y, z); col.push(k[0], k[1], k[2], 255); nor.push(a * 127, b * 127, e * 127, 0); if (tall) info.push(Math.min(65535, (u || 0) * 20), len, tall, id); };
    return {
      kind(k) { made = k; },             // what is it made of? (see js/monuments.js)
      tri(A, B, C, k) { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-6) return; x /= l; y /= l; z /= l; for (const p of [A, B, C]) put(p[0], p[1], p[2], k, x, y, z); },
      // a wall that is not equally high everywhere
      wall2(ax, az, bx, bz, y0, ya, yb, low, high) { const w = [255, 255, 255], a = low || w, b = high || w; let nx = bz - az, nz = ax - bx; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; len = Math.min(65535, l * 20); put(ax, y0, az, a, nx, 0, nz, 0); put(ax, ya, az, b, nx, 0, nz, 0); put(bx, yb, bz, b, nx, 0, nz, l); put(ax, y0, az, a, nx, 0, nz, 0); put(bx, yb, bz, b, nx, 0, nz, l); put(bx, y0, bz, a, nx, 0, nz, l); },
      // a roof: flat (y is a number) or slanted (y is a list with the height of every corner). down = seen from below
      roof(rings, y, k, down) {
        const v = rings.map((r) => { const o = []; for (let q = 0; q < r.length; q += 2) o.push(new THREE.Vector2(r[q], r[q + 1])); return o; }), all = v.flat(); all.forEach((p, i) => { p.h = typeof y === 'number' ? y : y[i]; });
        for (const [a, b, e] of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) { const A = all[a], B = all[b], E = all[e]; if (!A || !B || !E) continue; const up = (B.x - A.x) * (E.y - A.y) - (B.y - A.y) * (E.x - A.x) < 0; this.tri(...(up !== !!down ? [A, B, E] : [A, E, B]).map((p) => [p.x, p.h, p.y]), k); }
      },
      house(h, n) { tall = Math.round(h * 100); id = n < 0 ? 999 - n : n > 499 && n < 600 ? n : n % 499; },
      wall(ax, az, bx, bz, y0, y1, low, high) {
        let nx = bz - az, nz = ax - bx; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; len = Math.min(65535, l * 20);
        put(ax, y0, az, low, nx, 0, nz, 0); put(ax, y1, az, high, nx, 0, nz, 0); put(bx, y1, bz, high, nx, 0, nz, l); put(ax, y0, az, low, nx, 0, nz, 0); put(bx, y1, bz, high, nx, 0, nz, l); put(bx, y0, bz, low, nx, 0, nz, l);
      },
      top(rings, y, k) {
        const v = rings.map((r) => { const o = []; for (let q = 0; q < r.length; q += 2) o.push(new THREE.Vector2(r[q], r[q + 1])); return o; }), all = v.flat();
        for (const [a, b, e] of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) {
          const A = all[a], B = all[b], E = all[e]; if (!A || !B || !E) continue;
          const up = (B.x - A.x) * (E.y - A.y) - (B.y - A.y) * (E.x - A.x) < 0;
          for (const p of up ? [A, B, E] : [A, E, B]) put(p.x, y, p.y, k, 0, 1, 0);
        }
      },
      mesh(m) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true)); if (info.length) g.setAttribute('info', new THREE.BufferAttribute(new Uint16Array(info), 4)); if (stuff.length) g.setAttribute('stuff', new THREE.BufferAttribute(new Uint8Array(stuff), 1));
        const o = new THREE.Mesh(g, m); o.receiveShadow = true; map.group.add(o); return o;
      },
      get size() { return pos.length; },
    };
  }

  // ---------- the ground, painted in layers: street, stone, water, parks, woods, squares, lawns ----------
  const COLORS = { street: '#b3afa8', quay: '#a59c8a', water: '#3a9fd0', park: '#a5c777', wood: '#6fa552', square: '#e2d5b6', lawn: '#6cc24a' };
  const [WE, EA, SO, NO] = DATA.edges, Q = Math.SQRT1_2, base = add(SD.HD.around(...DATA.edges), mat('#a9c284'), 0, 0, 0); base.rotation.x = -Math.PI / 2; base.renderOrder = SD.HD.under(-21); Object.assign(base.material, SD.HD.FLOOR);
  // Real photos, taken from a plane! One picture of the whole city, and sharp ones of every square kilometer close to you.
  const HD = SD.HD, { FLOOR, under } = HD, photos = { cityMap: { value: HD.blank(150, 146, 138) }, detail: HD.detail(), frame: { value: new THREE.Vector4(WE, EA, SO, NO) } };
  HD.get('city', 'js/photos/city.js', (im) => { if (im) photos.cityMap.value = HD.texture(im, true, 8); });
  // these lines of shader find the color of the photo at any place. "piece" is the sharp photo, if we have it
  const PHOTO = `uniform sampler2D cityMap, pieceMap; uniform vec4 frame, piece;
    uniform sampler2D greenMap;
    vec3 photoAt(vec2 p) {
      vec2 en = vec2(p.x + p.y, p.x - p.y) * 0.70710678, q = (p - piece.xy) / 1000.0; vec2 c = vec2((en.x - frame.x) / (frame.y - frame.x), (frame.w - en.y) / (frame.w - frame.z));
      vec3 far_ = texture2D(cityMap, c).rgb, near_ = texture2D(pieceMap, q).rgb; bool in_ = max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.5005;
      return in_ ? mix(far_, near_, piece.z) : far_;
    }
    // the lawns: in the photo they are brown, because too many people walked on them. Our grass is green!
    float lawnAt(vec2 p) { vec2 q = (p - piece.xy) / 1000.0; return max(abs(q.x - 0.5), abs(q.y - 0.5)) < 0.5005 ? texture2D(greenMap, clamp(q, 0.0005, 0.9995)).r * piece.z : 0.0; }
    vec3 mow(vec3 pic, float k) { float l = dot(pic, vec3(0.333)); return mix(pic, vec3(0.86, 1.20, 0.44) * mix(l, 0.125, 0.55), k * 0.8); }`;
  const groundMat = (own) => {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', ...FLOOR });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, photos, own); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot; uniform sampler2D detail; ${PHOTO}`).replace('#include <color_fragment>', `
        vec3 pic = photoAt(vSpot.xz); float away = length(cameraPosition - vSpot), close_ = 1.0 - smoothstep(25.0, 150.0, away);
        // Far outside the city the photo is not sharp: make the dark spots lighter
        { float l_ = dot(pic, vec3(0.333)), leafy = smoothstep(0.0, 0.07, (pic.g - max(pic.r, pic.b)) / (l_ + 0.05)), m_ = (1.0 - piece.z) * (1.0 - smoothstep(700.0, 2600.0, away)) * (1.0 - smoothstep(0.12, 0.34, l_)); pic = mix(pic, mix(vec3(0.27, 0.255, 0.225), vec3(0.15, 0.21, 0.075), leafy) * (0.72 + l_ * 1.9), m_ * 0.9); }
        // Cars, trucks and their shadows left dirty spots in the photo. So when you are close: a spot that is much darker or lighter than the ground around it gets the color of the ground around it
        if (piece.z > 0.01) { vec2 q_ = (vSpot.xz - piece.xy) / 1000.0; if (max(abs(q_.x - 0.5), abs(q_.y - 0.5)) < 0.5) { vec3 soft = textureLod(pieceMap, q_, 5.0).rgb * 0.45 + textureLod(pieceMap, q_, 6.3).rgb * 0.55; float ls = dot(soft, vec3(0.333)), l_ = dot(pic, vec3(0.333)), odd = smoothstep(0.11, 0.36, abs(l_ - ls) / (ls + 0.04)) * (1.0 - smoothstep(160.0, 700.0, away)) * piece.z; pic = mix(pic, soft * mix(1.0, clamp(l_ / (ls + 0.001), 0.8, 1.2), 0.5), odd * 0.94); } }
        // Shadows in the photo are blue and dark. Our sun makes its own shadows, so these get lighter
        { float l_ = dot(pic, vec3(0.333)), dim = smoothstep(0.10, 0.30, (pic.b - pic.r) / (l_ + 0.02)) * (1.0 - smoothstep(0.10, 0.26, l_)) * piece.z; pic = mix(pic, vec3(1.10, 1.0, 0.86) * (0.11 + l_ * 2.3), dim * 0.85); }
        // The photo was taken from above, so there are treetops and roofs in it where the ground should be. We paint stone or sand there, because the real trees and houses stand on top of it.
        vec3 zone = texture2D(greenMap, (vSpot.xz - piece.xy) / 1000.0).rgb * piece.z; float l0 = dot(pic, vec3(0.333)), leafy = smoothstep(0.0, 0.05, (pic.g - max(pic.r, pic.b)) / (l0 + 0.05)), leaf = max(0.86 * (1.0 - smoothstep(140.0, 420.0, away)), leafy * (1.0 - smoothstep(900.0, 2000.0, away))) * zone.g * (1.0 - zone.r);
        pic = mix(pic, mix(vec3(1.07, 1.0, 0.90) * mix(l0, 0.20, 0.74), vec3(1.20, 1.0, 0.74) * mix(l0, 0.27, 0.74), zone.b), leaf); pic = mow(pic, lawnAt(vSpot.xz));
        if (close_ > 0.0) {      // very close: add grass, gravel or asphalt, because a photo from a plane can't show those
          vec3 d1 = texture2D(detail, vSpot.xz / 2.6).rgb, d2 = texture2D(detail, vSpot.zx / 11.0 + 0.37).rgb; float lum = dot(pic, vec3(0.333)), green = smoothstep(0.02, 0.09, (pic.g - max(pic.r, pic.b)) / (lum + 0.05)), sand = (1.0 - green) * smoothstep(0.10, 0.30, (pic.r - pic.b) / (lum + 0.05));
          vec3 w = vec3(green, sand, max(0.0, 1.0 - green - sand)); float t = dot(d1, w) * 2.0, t2 = dot(d2, w) * 2.0; pic *= mix(1.0, t * mix(1.0, t2, 0.6), close_ * 0.85);
        }
        float lum2 = dot(pic, vec3(0.3, 0.5, 0.2)), dark_ = (1.0 - smoothstep(0.03, 0.17, lum2)) * (1.0 - smoothstep(200.0, 700.0, away));      // the photo has its own shadows: make them lighter, because we add real ones
        pic = mix(pic, mix(pic, vec3(1.08, 1.0, 0.88) * lum2, 0.55) * (0.105 / (lum2 + 0.045)), dark_); diffuseColor.rgb = pic;`);
    };
    return m;
  };
  const none = { greenMap: { value: HD.blank(0, 0, 0) }, pieceMap: { value: HD.blank(0, 0, 0) }, piece: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const city = add(new THREE.PlaneGeometry(EA - WE, NO - SO, 20, 20), groundMat(none), (EA + WE + NO + SO) / 2 * Q, 0, (EA + WE - NO - SO) / 2 * Q); city.rotation.set(-Math.PI / 2, 0, -Math.PI / 4); city.renderOrder = under(-20); city.receiveShadow = true;
  const pieces = new Map(), flatQuad = new THREE.PlaneGeometry(1000, 1000, 6, 6).rotateX(-Math.PI / 2); let busy = 0;
  for (const id of SD.PHOTOS || []) { const [i, j] = id.slice(1).split('_').map(Number); pieces.set(i * 1000 + j, { id, x: i * 1000 + 500, z: j * 1000 + 500, state: 'far', uni: { greenMap: { value: none.greenMap.value }, pieceMap: { value: none.pieceMap.value }, piece: { value: new THREE.Vector4(i * 1000, j * 1000, 0, 0) } } }); }
  function streamPhotos(p) {
    let best = null, bd = 2100 * near_;
    for (const q of pieces.values()) {
      const d = Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)) - 500 + p.y * 0.25; if (q.mesh) q.mesh.visible = d < 3000;
      if (q.state === 'far' && d < bd) { bd = d; best = q; } else if (q.state === 'here' && d > 3100) { q.state = 'far'; q.uni.piece.value.z = 0; q.uni.pieceMap.value.dispose(); q.uni.pieceMap.value = none.pieceMap.value; q.uni.greenMap.value = none.greenMap.value; dropGreen(Math.floor(q.x / 1000), Math.floor(q.z / 1000)); map.group.remove(q.mesh); q.mesh.material.dispose(); q.mesh = null; }
    }
    if (!best || busy > 2) return;
    best.state = 'loading'; busy++; HD.get(best.id, `js/photos/${best.id}.js`, (im) => { if (!im) { busy--; best.state = 'broken'; return; } HD.groundPic(best.id, (mask) => {
      busy--; const id = Math.floor(best.x / 1000) * 1000 + Math.floor(best.z / 1000); if (mask) masks.set(id, mask); dropGreen(Math.floor(best.x / 1000), Math.floor(best.z / 1000)); grassAt.x = 1e9;
      best.uni.greenMap.value = greenMap(Math.floor(best.x / 1000), Math.floor(best.z / 1000)).tex; best.state = 'here'; best.uni.pieceMap.value = HD.texture(im, true, 8); best.uni.pieceMap.value.wrapS = best.uni.pieceMap.value.wrapT = THREE.ClampToEdgeWrapping; best.uni.piece.value.z = 1; const m = best.mesh = new THREE.Mesh(flatQuad, groundMat(best.uni)); m.position.set(best.x, 0, best.z); m.renderOrder = under(-19); m.receiveShadow = true; map.group.add(m);
    }); });
  }
  // ---------- real grass, close to you ----------
  // Little blades grow where the map says "park" and the photo is green. Each blade takes its color from the photo.
  const TOUCH = matchMedia('(pointer: coarse)').matches, BLADES = TOUCH ? 6000 : 30000, REACH = TOUCH ? 12 : 24, tuft = new THREE.InstancedBufferGeometry(), root = new THREE.InstancedBufferAttribute(new Float32Array(BLADES * 3), 3), grassPiece = { greenMap: { value: none.greenMap.value }, pieceMap: { value: none.pieceMap.value }, piece: { value: new THREE.Vector4() } };
  {
    const pos = [], up = []; for (let i = 0; i < 6; i++) { const a = i * 2.4, x = Math.cos(a) * 0.085 * (i % 3), z = Math.sin(a) * 0.085 * (i % 3), w = 0.017, h = 0.75 + (i * 3 % 5) * 0.09, c = Math.cos(a * 1.7), s = Math.sin(a * 1.7), l = 0.05; pos.push(x - c * w, 0, z - s * w, x + c * w, 0, z + s * w, x + Math.cos(a) * l, h, z + Math.sin(a) * l); up.push(0, 0, 1); }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tuft.setAttribute('up_', new THREE.Float32BufferAttribute(up, 1)); root.setUsage(THREE.DynamicDrawUsage); tuft.setAttribute('root', root); tuft.instanceCount = 0;
  }
  const grass = new THREE.Mesh(tuft, new THREE.ShaderMaterial({ fog: false, side: THREE.DoubleSide, uniforms: { ...photos, ...grassPiece, time: HD.time, cloudy: HD.cloudy, eye: { value: new THREE.Vector3() } },
    vertexShader: `attribute float up_; attribute vec3 root; varying vec3 vK; uniform float time; uniform vec3 eye; ${PHOTO}
      void main() {
        vec3 pic = photoAt(root.xy), p = position; float lum = dot(pic, vec3(0.333)), lawn = step(1.0, root.z), rnd_ = root.z - lawn, green = max(lawn, smoothstep(0.03, 0.10, (pic.g - max(pic.r * 0.98, pic.b)) / (lum + 0.05))), away = distance(root.xy, eye.xz) / ${REACH.toFixed(1)}, size = green * (1.0 - smoothstep(0.6, 1.0, away)) * (0.6 + rnd_);
        p.xz *= 1.0 + away * 1.6; p.y *= 0.15 * size; p.xz += vec2(sin(time * 1.7 + root.x * 0.7), cos(time * 1.3 + root.y * 0.6)) * 0.02 * up_; if (size < 0.02) p = vec3(0.0);
        pic = mow(pic, lawn); vK = max(pic, vec3(0.075, 0.095, 0.035)) * mix(0.8, 2.0 + rnd_ * 0.7, up_) * vec3(1.0, 1.08, 0.74); gl_Position = projectionMatrix * viewMatrix * vec4(p.x + root.x, p.y, p.z + root.y, 1.0);
      }`,
    fragmentShader: 'varying vec3 vK; uniform float cloudy; void main() { gl_FragColor = vec4(vK * (1.0 - cloudy * 0.6), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); grass.frustumCulled = false; grass.visible = false; map.group.add(grass);
  const grassAt = { x: 1e9, z: 1e9 };
  // A small picture of every square kilometer: red = grass, green = stone, green + blue = sand (from js/ground-map.js, where a plane looked what grows there).
  // Then we paint all the roads and paths over it. So: no grass on the road! Far outside the city we only know the parks and lawns from the map.
  const greens = new Map(), masks = new Map(); let shapesIn = null;
  function greenMap(i, j) {
    const id = i * 1000 + j; if (greens.has(id)) return greens.get(id);
    if (!shapesIn) { shapesIn = new Map(); for (const l of ['park', 'wood', 'square', 'quay', 'lawn', 'water']) each(flat[l], (r) => { const f = r[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < f.length; q += 2) { x0 = Math.min(x0, f[q]); x1 = Math.max(x1, f[q]); z0 = Math.min(z0, f[q + 1]); z1 = Math.max(z1, f[q + 1]); } for (let a = Math.floor(x0 / 1000); a <= Math.floor(x1 / 1000); a++) for (let b = Math.floor(z0 / 1000); b <= Math.floor(z1 / 1000); b++) { const k = a * 1000 + b; if (!shapesIn.has(k)) shapesIn.set(k, []); shapesIn.get(k).push([l, r]); } }); }
    const c = document.createElement('canvas'), X = i * 1000, Z = j * 1000; c.width = c.height = 1000; const g = c.getContext('2d', { willReadFrequently: true }), all = []; g.fillStyle = '#000'; g.fillRect(0, 0, 1000, 1000); g.lineCap = g.lineJoin = 'round';
    for (let a = i * 2 - 1; a < i * 2 + 3; a++) for (let b = j * 2 - 1; b < j * 2 + 3; b++) { const t = streets.tiles.get(a * 1000 + b); if (t) for (const r of t.roads) if (r.x1 > X - 20 && r.x0 < X + 1020 && r.z1 > Z - 20 && r.z0 < Z + 1020) all.push(r); }
    const road = (r, w) => { g.lineWidth = w; g.beginPath(); for (let q = 0; q < r.n; q++) g[q ? 'lineTo' : 'moveTo'](r.p[q * 3] - X, r.p[q * 3 + 1] - Z); g.stroke(); };
    g.strokeStyle = '#0f0'; const mask = masks.get(id); if (mask) { g.drawImage(mask, 0, 0, 1000, 1000); g.globalCompositeOperation = 'lighten'; } for (const r of all) if (r.kind < 7) road(r, r.W + 18); g.globalCompositeOperation = 'source-over';
    if (!mask) for (const [l, r] of shapesIn.get(id) || []) { g.fillStyle = l === 'lawn' ? '#f00' : l === 'park' || l === 'wood' ? '#a00' : '#0f0'; g.beginPath(); for (const e of r) { for (let q = 0; q < e.length; q += 2) g[q ? 'lineTo' : 'moveTo'](e[q] - X, e[q + 1] - Z); g.closePath(); } g.fill('evenodd'); }
    for (const r of all) road(r, r.kind < 6 ? r.W + 5 : r.kind === 6 ? r.W + 1.5 : r.W + 1); railway.paint(g, X, Z);
    const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; const o = { g, tex, parts: new Map() }; greens.set(id, o); return o;
  }
  function dropGreen(i, j) { const o = greens.get(i * 1000 + j); if (o) { o.tex.dispose(); greens.delete(i * 1000 + j); } }
  // may grass grow on this meter? (we read the picture in parts of 125 x 125 meters)
  let bald = null; map.bare = (at) => { bald = at; grassAt.x = 1e9; };      // no grass on a painted target, and not in the hole you made
  const noGrass = (x, z) => { if (bald && Math.hypot(x - bald[0], z - bald[1]) < bald[2]) return true; for (const q of PADS) if (Math.hypot(x - q[0], z - q[1]) < q[2] + 0.2) return true; for (const q of LAND) if (!q.y && Math.hypot(x - q.x, z - q.z) < q.r + 0.2) return true; return false; };
  function grassHere(x, z) {
    const i = Math.floor(x / 1000), j = Math.floor(z / 1000); if (pieces.has(i * 1000 + j) && !masks.has(i * 1000 + j) && pieces.get(i * 1000 + j).state !== 'here') return 0; const o = greenMap(i, j), a = Math.floor(x - i * 1000), b = Math.floor(z - j * 1000), u = Math.floor(a / 125), v = Math.floor(b / 125), k = u * 8 + v; let t = o.parts.get(k); if (!t) { const px = o.g.getImageData(u * 125, v * 125, 125, 125).data; t = new Uint8Array(15625); for (let q = 0; q < 15625; q++) t[q] = px[q * 4] > 200 ? 2 : px[q * 4] > 120 ? 1 : 0; o.parts.set(k, t); }
    return t[(b - v * 125) * 125 + a - u * 125];      // 0 = no, 1 = where the photo is green, 2 = a lawn: grass everywhere
  }
  function growGrass(p) {
    grass.visible = p.y < 40 && near_ > 0.7 && tuft.instanceCount > 0; if (p.y > 40 || near_ <= 0.7) return; grass.material.uniforms.eye.value.set(p.x, 0, p.z); if (sow || Math.hypot(p.x - grassAt.x, p.z - grassAt.z) < 2.5) return; grassAt.x = p.x; grassAt.z = p.z;
    const q = pieces.get(Math.floor(p.x / 1000) * 1000 + Math.floor(p.z / 1000)), u = grass.material.uniforms; u.pieceMap = q ? q.uni.pieceMap : none.pieceMap; u.piece = q ? q.uni.piece : none.piece; u.greenMap = q ? q.uni.greenMap : none.greenMap;
    sow = { i: null, k: 0, x: p.x, z: p.z };
  }
  // The grass grows a few rows in every frame, so you never feel a hiccup. When all rows are ready, we show the new grass
  let sow = null; const draft = new Float32Array(BLADES * 3);
  function sowRows() {
    if (!sow) return; const step = REACH * 2 / Math.sqrt(BLADES * 1.27), n = Math.ceil(REACH / step), a = draft, I = Math.floor(sow.x / step), J = Math.floor(sow.z / step); let k = sow.k, i = sow.i === null ? -n : sow.i; const t0 = performance.now();
    for (; i <= n && performance.now() - t0 < 1.2; i++) for (let j = -n; j <= n; j++) { if (i * i + j * j > n * n || k >= BLADES) continue; const s = Math.sin((I + i) * 12.9898 + (J + j) * 78.233) * 43758.5453, r1 = s - Math.floor(s), r2 = r1 * 97.13 % 1, x = (I + i + r1) * step, z = (J + j + r2) * step; const how = grassHere(x, z); if (!how || noGrass(x, z)) continue; a[k * 3] = x; a[k * 3 + 1] = z; a[k * 3 + 2] = r1 * 13.7 % 1 * 0.8 + (how > 1 ? 1 : 0); k++; }
    sow.i = i; sow.k = k; if (i <= n) return; root.array.set(draft.subarray(0, k * 3)); tuft.instanceCount = k; root.updateRange.count = k * 3; root.needsUpdate = true; sow = null;
  }
  // how far is the edge of the map, and which way is back?
  map.edge = (p) => {
    const e = (p.x + p.z) * Q, n = (p.x - p.z) * Q, [d, a, b] = [[e - WE, 1, 0], [EA - e, -1, 0], [n - SO, 0, 1], [NO - n, 0, -1]].sort((q, r) => q[0] - r[0])[0];
    return { d, x: (a + b) * Q, z: (a - b) * Q };
  };
  const PADS = [[0, 330, 36], [0, 12, 26]], LAND = SD.PLACES.filter((p) => p.map === 'paris' && p.r);
  // a little pond under a painted target? Then there is no pond: you want to land there
  const onTarget = (f) => [...PADS, ...LAND.filter((t) => !t.y).map((t) => [t.x, t.z, t.r])].some(([x, z, r]) => { for (let q = 0; q < f.length; q += 2) if (Math.hypot(f[q] - x, f[q + 1] - z) < r + 2) return true; return false; });
  const flat = Object.fromEntries(['quay', 'water', 'park', 'wood', 'square', 'lawn'].map((k) => [k, numbers(DATA[k])]));
  const each = (d, f) => { for (let i = 0; i < d.length;) { const [r, j] = readShape(d, i, UNIT); i = j; f(r); } };
  const waters = [];
  {
    const pl = pile(), col = rgb(COLORS.water);
    each(flat.water, (r) => { if (onTarget(r[0])) return; pl.top(r, 0, col); { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < r[0].length; q += 2) { x0 = Math.min(x0, r[0][q]); x1 = Math.max(x1, r[0][q]); z0 = Math.min(z0, r[0][q + 1]); z1 = Math.max(z1, r[0][q + 1]); } waters.push({ r, x0, x1, z0, z1 }); } });
    pl.mesh(HD.water('#33483a', FLOOR)).renderOrder = under(-12);
  }
  // is this spot water? We paint small squares of the map (1 km each) and look at the color
  // (a square with the edge of the river in it looks at the real shape, so the edge is exact)
  const wetTiles = new Map(), WT = 1000, WN = 250, inside = (rings, x, z) => { let yes = false; for (const g of rings) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > z) !== (g[j + 1] > z) && x < (g[j] - g[i]) * (z - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) yes = !yes; return yes; };
  function wet(x, z) {
    const i = Math.floor(x / WT), j = Math.floor(z / WT), id = i * 1000 + j; let t = wetTiles.get(id);
    if (t === undefined) {
      const near = waters.filter((w) => w.x1 > i * WT && w.x0 < (i + 1) * WT && w.z1 > j * WT && w.z0 < (j + 1) * WT); t = null;
      if (near.length) {
        const k = document.createElement('canvas'); k.width = k.height = WN; const g = k.getContext('2d', { willReadFrequently: true }), s = WN / WT; g.fillStyle = '#fff';
        for (const w of near) { g.beginPath(); for (const r of w.r) { for (let q = 0; q < r.length; q += 2) g[q ? 'lineTo' : 'moveTo']((r[q] - i * WT) * s, (r[q + 1] - j * WT) * s); g.closePath(); } g.fill('evenodd'); }
        const px = g.getImageData(0, 0, WN, WN).data; t = new Uint8Array(WN * WN); for (let q = 0; q < t.length; q++) { const a = px[q * 4 + 3]; t[q] = a > 252 ? 1 : a > 2 ? 2 : 0; }
      }
      wetTiles.set(id, t);
    }
    if (!t) return false; const k = t[Math.min(WN - 1, Math.floor((z - j * WT) / WT * WN)) * WN + Math.min(WN - 1, Math.floor((x - i * WT) / WT * WN))];
    if (k < 2) return k === 1; for (const w of waters) if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && inside(w.r, x, z)) return true; return false;
  }

  // ---------- the buildings, sorted into neighbourhoods of 1 km ----------
  const TILE = 1000, tiles = new Map(), sources = [[numbers(DATA.near), 0.1, true], [numbers(DATA.mid), DATA.fine, false], [numbers(DATA.far), UNIT, false]];
  sources.forEach(([d, unit], s) => { for (let i = 0; i < d.length;) { const at = i, x = d[i + 3] * unit, z = d[i + 4] * unit, a = Math.floor(x / TILE), b = Math.floor(z / TILE), id = a * 1000 + b; i = skip(d, i + 1); if (s === 2 && Math.abs(x - 8432) < 3 && Math.abs(z + 1817) < 3) continue;      // (this is the Stade de France: js/monuments.js builds it)
    if (!tiles.has(id)) tiles.set(id, { x: (a + 0.5) * TILE, z: (b + 0.5) * TILE, list: [], solid: false, mesh: null }); tiles.get(id).list.push(s, at); } });
  const WALLS = ['#f1e6cf', '#e9dbbd', '#f6eedd', '#e3d3b4', '#efe0c6'], ROOFS = ['#8fa1b0', '#9badba', '#8698a8'];
  const wallHigh = WALLS.map((h) => rgb(h)), wallLow = WALLS.map((h) => rgb(h, 0.62)), roof = ROOFS.map((h) => rgb(h)), tiled = ['#c07a58', '#b86f50', '#c98a66'].map((h) => rgb(h)), glass = [rgb('#dfe7ec'), rgb('#8fa3b2'), rgb('#b9c6cf')];
  const buildingMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Every wall gets a super detailed picture of a real Paris building (js/photos/wall.js), cut to fit:
  // shops at the bottom, balconies on the 2nd and the top floor, little windows in the roof.
  const pics = { wallMap: { value: HD.blank(200, 185, 155) }, wallBump: { value: HD.blank(128, 128, 0) } };
  HD.get('wall', 'js/photos/wall.js', (im) => { if (im) pics.wallMap.value = HD.texture(im, true, 16); });
  HD.get('wallbump', 'js/photos/wallbump.js', (im) => { if (im) pics.wallBump.value = HD.texture(im, false, 8); });
  const paintHouse = (own) => (s) => {
    Object.assign(s.uniforms, pics, photos, own, { uSun: HD.uSun, uHaze: HD.uHaze, uSky: HD.uSky });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; varying vec4 vInfo; varying vec3 vSpot; varying vec3 vSide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vSide = normal; vInfo = info;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D wallMap, wallBump; varying vec4 vInfo; varying vec3 vSpot; varying vec3 vSide; ${HD.NOISE} ${HD.SKYFN} ${PHOTO} ${SD.Facade.GLSL}
      vec3 bumpN; float shiny = 0.0;`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 N0 = normalize(vSide); bumpN = N0;
      // (whole numbers: or the size of a wall is a tiny bit different in every pixel, and the windows flicker)
      float H = floor(vInfo.z + 0.5) / 100.0, big_ = H < 2.0 ? 1.0 : H < 45.0 ? 1.15 : 1.0, len = max(floor(vInfo.y + 0.5) / 20.0 / big_, 0.1), u = len - vInfo.x / 20.0 / big_, y = H < 45.0 ? vSpot.y / big_ : vSpot.y - 6.75, seed = floor(vInfo.w + 0.5);
      vec2 ux = vec2(dFdx(u), dFdx(y)), uy = vec2(dFdy(u), dFdy(y)); float pick = h21(vec2(seed, 3.7)), pick2 = h21(vec2(seed, 9.1));
      if (N0.y < 0.5) {
        vec3 T = vec3(N0.z, 0.0, -N0.x);
        if (seed < 999.5 && (H > 90.0 || seed > 499.5 || (H > 45.0 && pick < 0.5))) {                       // skyscrapers: glass
          vec2 g = vec2(u / 1.5, y / 3.5), w = fwidth(g) + 0.001, f = abs(fract(g) - 0.5); vec2 id = floor(g); float fade = clamp(1.0 - max(w.x, w.y) * 1.2, 0.0, 1.0);
          float line = max(smoothstep(0.45 - w.x, 0.45 + w.x, f.x), smoothstep(0.36 - w.y, 0.36 + w.y, f.y)); line = mix(0.3, line, fade);
          vec3 tint = mix(vec3(0.05, 0.09, 0.12), vec3(0.12, 0.12, 0.11), pick2); diffuseColor.rgb = mix(tint * (0.7 + 0.8 * h21(id + seed) * fade), mix(vec3(0.42, 0.45, 0.47), vec3(0.62, 0.6, 0.56), pick2), line);
          shiny = (1.0 - line) * 0.85; bumpN = normalize(N0 + T * (h21(id) - 0.5) * 0.05 * fade + vec3(0.0, (h21(id + 5.0) - 0.5) * 0.04 * fade, 0.0));
        } else if (seed > 999.5) {                                         // a famous building: stone columns, and tall windows with a round top. No shops!
          float wu = length(ux) * 0.7 + 0.01, wy = length(uy) * 0.7 + 0.01, n = max(1.0, floor((H - 4.6) / 8.0 + 0.5)), L = (H - 4.6) / n, bays = floor(len / 4.8 + 0.5), W = len / max(bays, 1.0), X = (fract(clamp(u / len, 0.0, 0.9999) * max(bays, 1.0)) - 0.5) * W;
          float ly = y - 2.2, row = clamp(floor(ly / L), 0.0, n - 1.0), up = L - 2.3; ly -= row * L;
          float d = max(ly < up ? abs(X) - 1.0 : length(vec2(X, ly - up)) - 1.0, 1.3 - ly), aa = max(wu, wy); if (bays < 0.5 || y < 2.2 || y > H - 2.4 || W < 3.4) d = 9.0;
          float win = 1.0 - smoothstep(-aa, aa, d), ring = (1.0 - smoothstep(0.26 - aa, 0.26 + aa, d)) * (1.0 - win), pil = bays < 0.5 ? 0.0 : smoothstep(W * 0.5 - 0.5 - wu, W * 0.5 - 0.5 + wu, abs(X)) * step(2.2, y) * step(y, H - 2.4);
          float ledge = max(smoothstep(H - 2.4 - wy, H - 2.4 + wy, y) * (1.0 - smoothstep(H - 1.7 - wy, H - 1.7 + wy, y)), y > 2.2 && y < H - 2.4 ? 1.0 - smoothstep(0.34 - wy, 0.34 + wy, ly) : 0.0), under = y > H - 3.3 && y < H - 2.4 ? (y - H + 3.3) / 0.9 : 0.0;
          float fine = 1.0 - smoothstep(0.08, 0.3, aa), rowS = floor(y / 0.55), joint = max(smoothstep(0.46, 0.49, abs(fract(y / 0.55) - 0.5)), smoothstep(0.475, 0.49, abs(fract(u / 1.3 + 0.5 * mod(rowS, 2.0)) - 0.5))) * fine * (1.0 - pil);
          float rail = y > H - 1.5 ? smoothstep(0.2, 0.3, abs(fract(u / 0.55) - 0.5)) * step(y, H - 0.35) * (1.0 - smoothstep(0.15, 0.4, aa)) : 0.0;
          vec3 stone_ = seed > 1000.5 ? vec3(0.70, 0.68, 0.62) : vec3(0.58, 0.50, 0.37); stone_ *= (0.84 + 0.14 * vnoise(vec2(u * 0.3, y * 0.15) + seed)) * (0.93 + 0.14 * vnoise(vec2(u, y) * 5.0)) * (1.0 - 0.28 * joint) * (1.0 + 0.10 * pil + 0.14 * ring + 0.16 * ledge) * (1.0 - 0.34 * under) * (1.0 - 0.45 * rail) * (0.86 + 0.14 * smoothstep(0.0, 5.0, y));
          float bar = max(1.0 - smoothstep(0.045, 0.045 + wu, abs(X)), 1.0 - smoothstep(0.04, 0.04 + wy, abs(fract(ly / 1.5) - 0.5) * 1.5)) * fine, shade = smoothstep(-0.4, 0.0, d);
          diffuseColor.rgb = mix(stone_, mix(vec3(0.045, 0.055, 0.065), vec3(0.34, 0.31, 0.26), bar) * (1.0 - 0.55 * shade), win); shiny = win * (1.0 - bar) * (1.0 - shade * 0.7) * 0.7;
          float edge = (1.0 - smoothstep(0.0, 0.12 + wu, abs(abs(X) - W * 0.5 + 0.5))) * fine * step(0.01, pil + 0.5) * (1.0 - win); bumpN = normalize(N0 - T * sign(X) * edge * 0.5 * step(0.5, bays) + vec3(0.0, (1.0 - smoothstep(0.0, 0.2, abs(ly - 0.34))) * 0.5 * fine * (1.0 - win), 0.0));
        } else {
          ${SD.Facade.PAINT}
        }
      } else {                                                             // the roof
        vec2 p = vSpot.xz; float close_ = 1.0 - smoothstep(20.0, 160.0, length(cameraPosition - vSpot)); diffuseColor.rgb = max(photoAt(p), vec3(0.055)) * 1.08;
        // the photo is not sharp from close by, and it has old shadows in it (black spots). So every roof gets its own zinc color there, with only a bit of the photo
        float flat_ = (1.0 - smoothstep(150.0, 900.0, length(cameraPosition - vSpot))) * 0.9, l_ = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); vec3 hue_ = min(diffuseColor.rgb / l_, vec3(1.5)), zinc = mix(vec3(0.90, 1.0, 1.14), vec3(1.06, 1.0, 0.92), pick2);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(hue_, zinc, 0.62) * ((0.22 + 0.17 * pick) * 0.8 + 0.2 * min(l_, 0.7)) * (0.9 + 0.2 * vnoise(p * 0.35 + seed)), flat_);
        if (close_ > 0.0) { float seam = 1.0 - smoothstep(0.03, 0.07 + fwidth(p.x) * 0.7, abs(fract((p.x * 0.8 + p.y * 0.6) / 0.7) - 0.5)); diffuseColor.rgb *= mix(1.0, (0.86 + 0.28 * vnoise(p * 5.0)) * (0.9 + 0.2 * vnoise(p * 19.0)) * (1.0 - seam * 0.22), close_); }
      }`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(bumpN, 0.0)).xyz);').replace('#include <opaque_fragment>', `
      if (shiny > 0.01) { vec3 v = normalize(vSpot - cameraPosition), r = reflect(v, bumpN); float f = 0.10 + 0.90 * pow(1.0 - max(dot(-v, bumpN), 0.0), 4.0); vec3 sky = r.y > 0.0 ? skyColor(r) : uHaze * 0.45; outgoingLight = mix(outgoingLight, sky, shiny * f) + vec3(1.0, 0.88, 0.66) * pow(max(dot(r, uSun), 0.0), 600.0) * shiny * 5.0; }
      #include <opaque_fragment>`);
  };
  const houseMat = (own) => { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = paintHouse(own); return m; };
  // Everything on a house is 15% bigger than in real life, and no house is lower than two floors.
  // (In a game the camera is behind you, so houses with the real size look too small.)
  const BIG = 1.15, tallOf = (h) => (h < 45 ? Math.max(h, 6.2) * BIG : h + 45 * (BIG - 1)), realOf = (h) => (h < 45 * BIG ? h / BIG : h - 45 * (BIG - 1));
  let rails = null, onRails = () => false;
  function shapesOf(t, f) {
    for (let q = 0; q < t.list.length; q += 2) {
      if (t.drop && t.drop.has(q >> 1)) continue;       // here is a station of the metro: js/rails.js
      const [d, unit, close] = sources[t.list[q]], at = t.list[q + 1], h = tallOf(d[at] / 10), [r] = readShape(d, at + 1, unit);
      if (close && PADS.some(([x, z, s]) => { for (let k = 0; k < r[0].length; k += 2) if (Math.hypot(r[0][k] - x, r[0][k + 1] - z) < s + 14) return true; return false; })) continue;   // keep the targets free
      f(r, h, close, q >> 1);
    }
  }
  const railway = SD.buildRails({ map, addSolid, poly, tiles, shapesOf, TILE, noTrees: (f) => { onRails = f; } });      // train tracks and the metro: js/rails.js
  const houseId = (r, n) => (n * 7 + Math.abs(Math.round(r[0][0]))) % 499;          // every house has its own number: js/facade.js makes its style from it
  const keepFree = (r) => LAND.some((p) => { if (p.y) return false; for (let k = 0; k < r.length; k += 2) if (Math.hypot(r[k] - p.x, r[k + 1] - p.z) < p.r + 1) return true; return false; });
  const monuments = SD.buildMonuments({ map, DATA, numbers, bytes, poly, addSolid, pile, rgb, tallOf, realOf, wallMat: (u) => houseMat(u), keepFree });      // the famous buildings: js/monuments.js
  const makeSolid = (t, id) => { if (t.solid) return; t.solid = true; if (monuments.tiles.has(id)) monuments.makeSolid(monuments.tiles.get(id)); shapesOf(t, (r, h) => addSolid(map, poly(r[0], 0, h, r.slice(1)))); };
  function makeMesh(t) {
    const pl = pile();
    shapesOf(t, (r, h, close, n) => {
      const tall = h > 52, w = n % 5, k = n % 3, low = tall ? glass[1] : wallLow[w], high = tall ? glass[0] : wallHigh[w]; pl.house(realOf(h), houseId(r, n));
      for (const g of r) for (let q = 0; q < g.length; q += 2) {
        pl.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, h, low, high);
      }
      pl.top(r, h, tall ? glass[2] : h < 12 ? tiled[k] : roof[k]);        // small houses have orange tiles, big ones grey zinc
    });
    const q = pieces.get(Math.floor(t.x / TILE) * 1000 + Math.floor(t.z / TILE)); t.mesh = pl.mesh(houseMat(q ? q.uni : none)); t.mesh.castShadow = true; const f = monuments.tiles.get(Math.floor(t.x / TILE) * 1000 + Math.floor(t.z / TILE)); if (f) { monuments.makeMesh(f, q ? q.uni : none); t.more = f; }
  }

  // ---------- the trees: 155 000 of them, in squares of 500 m ----------
  const TT = DATA.treeTile, spots = bytes(DATA.trees), woods = []; { let at = 0; const h = DATA.treeHeads; for (let i = 0; i < h.length; i += 3) { woods.push({ i: h[i], j: h[i + 1], n: h[i + 2], at, x: (h[i] + 0.5) * TT, z: (h[i + 1] + 0.5) * TT, near: null, far: null }); at += h[i + 2]; } }
  const paintGeo = (g, hex) => { const n = g.attributes.position.count, k = []; c.set(hex); for (let i = 0; i < n; i++) k.push(c.r, c.g, c.b); if (g.index) g = g.toNonIndexed(); const m = []; for (let i = 0; i < g.attributes.position.count; i++) m.push(k[0], k[1], k[2]); g.setAttribute('color', new THREE.Float32BufferAttribute(m, 3)); g.computeVertexNormals(); return g; };
  // a tree is a few round lumps of leaves. And no tree looks like the next one
  const ROUND = [[0, 9.3, 0, 2.5], [1.75, 7.5, 0.7, 2.0], [-1.6, 7.9, 1.2, 1.95], [-0.4, 7.2, -1.9, 2.0], [0.7, 10.7, -0.4, 1.55], [0.1, 6.6, 0.2, 1.9]], SHAPES_ = [
    [[0, 9.4, 0, 2.3], [2.0, 7.3, 0.7, 1.75], [-1.9, 7.8, 1.3, 1.7], [-0.5, 6.9, -2.2, 1.75], [0.8, 10.9, -0.5, 1.35], [0.3, 7.0, 2.1, 1.6], [1.6, 9.1, -1.4, 1.45], [-1.5, 9.7, -0.9, 1.4]],
    [[0.2, 11.0, 0, 1.45], [1.1, 9.4, 0.8, 1.5], [-1.1, 9.0, 0.6, 1.5], [0.2, 8.8, -1.3, 1.45], [1.5, 7.2, -0.5, 1.5], [-1.4, 6.7, -0.7, 1.45], [0.2, 6.6, 1.6, 1.5], [0, 7.8, 0, 1.6], [-0.5, 10.3, -0.4, 1.3]],
    [[0.4, 8.5, 0.3, 2.1], [2.7, 7.6, 0.3, 1.5], [-2.5, 7.2, 0.9, 1.6], [-1.0, 7.4, -2.5, 1.5], [1.5, 7.0, 2.3, 1.45], [1.3, 7.9, -1.9, 1.5], [-1.3, 9.2, 0.8, 1.5], [-0.9, 6.9, 2.4, 1.3], [0.6, 9.9, -0.7, 1.2]]];
  // a tree close to you is made of little pictures of branches. Far away it's just a round shape with spots.
  function leafyTree(cards, size, LUMPS = ROUND, wood = false) {
    const pos = [], nor = [], uv = [], col = []; let q = 9; const R = () => (q = q * 16807 % 2147483647) / 2147483647, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Euler();
    const put = (x, y, z, n, s, t, k) => { pos.push(x, y, z); nor.push(n.x, n.y, n.z); uv.push(s, t); col.push(k[0], k[1], k[2]); };
    for (let i = 0; i < cards; i++) {
      const L = LUMPS[i % LUMPS.length], m = Math.floor(i / LUMPS.length), each = Math.ceil(cards / LUMPS.length), h = 1 - 2 * (m + 0.5) / each, r = Math.sqrt(1 - h * h), g = i * 2.39996, n = new THREE.Vector3(Math.cos(g) * r, h, Math.sin(g) * r), k = L[3] * (0.72 + R() * 0.14), X = L[0] + n.x * k, Y = L[1] + n.y * k, Z = L[2] + n.z * k;
      e.set(Math.asin(-n.y) + (R() - 0.5) * 0.9, Math.atan2(n.x, n.z) + (R() - 0.5) * 0.9, R() * 6.28, 'YXZ'); a.set(1, 0, 0).applyEuler(e); b.set(0, 1, 0).applyEuler(e); const w = size * (0.85 + R() * 0.3), shade = (0.40 + 0.60 * Math.min(1, Math.max(0, (Y - 4.6) / 6.5 + n.y * 0.18))) * (0.84 + R() * 0.32), c3 = [shade, shade, shade];
      const at = (s, t) => { v.set(X, Y, Z).addScaledVector(a, s * w).addScaledVector(b, t * w); const o = new THREE.Vector3(v.x / 3.7, (v.y - 8) / 4 + 0.25, v.z / 3.7).normalize(); put(v.x, v.y, v.z, o, s * 0.5 + 0.5, t * 0.5 + 0.5, c3); };
      at(-1, -1); at(1, -1); at(1, 1); at(-1, -1); at(1, 1); at(-1, 1);
    }
    // the trunk and the big branches: brown oak bark (uv above 2 = bark, see leafMat)
    const limb = (pts, sides) => { for (let n = 1; n < pts.length; n++) { const [A, ra] = pts[n - 1], [B, rb] = pts[n], d = new THREE.Vector3().subVectors(B, A).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = new THREE.Vector3().crossVectors(d, u); const p = (i, O, r, h) => { const t = i / sides * 6.2832, m = new THREE.Vector3().addScaledVector(u, Math.cos(t)).addScaledVector(w, Math.sin(t)); put(O.x + m.x * r, O.y + m.y * r, O.z + m.z * r, m, 3 + i / sides, 3 + h, [1, 1, 1]); }; for (let i = 0; i < sides; i++) { p(i, A, ra, A.y); p(i + 1, B, rb, B.y); p(i, B, rb, B.y); p(i, A, ra, A.y); p(i + 1, A, ra, A.y); p(i + 1, B, rb, B.y); } } };
    const at3 = (x, y, z) => new THREE.Vector3(x, y, z); if (!wood) limb([[at3(0, 0, 0), 0.40], [at3(0, 6.6, 0), 0.2]], 5);
    else { limb([[at3(0, -0.1, 0), 0.62], [at3(0.02, 0.35, 0), 0.43], [at3(0.05, 2.2, 0.03), 0.35], [at3(0, 4.3, 0.06), 0.30], [at3(0.05, 6.6, 0), 0.2], [at3(0, 9.4, 0), 0.07]], 9); LUMPS.forEach(([x, y, z], i) => { if (Math.hypot(x, z) < 0.3) return; const y0 = 3.5 + (i % 4) * 0.7; limb([[at3(0, y0, 0), 0.17], [at3(x * 0.55, (y0 + y) / 2 - 0.2, z * 0.55), 0.11], [at3(x, y, z), 0.05]], 5); }); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
  }
  const nearTree = leafyTree(54, 1.5), midTree = leafyTree(18, 2.5), farTree = paintGeo(new THREE.OctahedronGeometry(1, 0).scale(4.3, 4.8, 4.3).translate(0, 7.8, 0), '#7d9455');
  { const p = farTree.attributes.position, n = farTree.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i) - 7, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  const heroes = SHAPES_.map((l) => leafyTree(190, 0.98, l, true));       // the trees right next to you: real branches, and a lot more leaves
  const leafMat = new THREE.MeshLambertMaterial({ map: HD.leafTexture(), alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide }), treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // light shines through leaves, and both sides of a leaf get the same light
  // and leaves between the camera and you are see-through, so a tree never hides you
  const youAt = { value: new THREE.Vector3(0, -1e4, 0) };
  leafMat.onBeforeCompile = (s) => { s.uniforms.youAt = youAt; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n uniform vec3 youAt; ${HD.NOISE}`).replace('#include <color_fragment>', `float bark_ = step(2.0, vMapUv.y);
    #include <color_fragment>
    if (bark_ > 0.5) { vec2 q = vec2(vMapUv.x * 9.0, (vMapUv.y - 3.0) * 1.1), r = vec2(vMapUv.x * 26.0, (vMapUv.y - 3.0) * 3.4); float crack = vnoise(q) * 0.55 + vnoise(r) * 0.45; diffuseColor = vec4(mix(vec3(0.085, 0.050, 0.028), vec3(0.30, 0.20, 0.125), smoothstep(0.28, 0.72, crack)) * (0.85 + 0.3 * vnoise(q * 0.35 + 7.0)), 1.0); }`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    { vec3 me = (viewMatrix * vec4(youAt, 1.0)).xyz, at = -vViewPosition; float far2 = dot(me, me); float lens_ = length(at); if (lens_ < 3.4 && lens_ < 1.4 + 2.0 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; if (far2 < 1600.0) { float t = clamp(dot(at, me) / max(far2, 0.01), 0.0, 1.0), d = length(at - me * t), n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (d < (far2 < 1.5 ? 0.35 : 1.25) + 0.6 * n) discard; } }`); };
  treeMat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (instanceMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot; ${HD.NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.35 + 0.9 * vnoise(vSpot.xz * 1.3 + vSpot.y);'); };
  const GREENS = ['#a9ab7e', '#8f9a6a', '#bdb486', '#9ca376', '#84926a'].map((h) => new THREE.Color(h)), ob = new THREE.Object3D();
  const gone = new Set(new Uint32Array(bytes(SD.STREET_MAP.noTrees).buffer));      // these trees would stand in the middle of a road
  const noTree = (q, x, z) => gone.has(q) || ((onRails(x, z) || (x > -52 && x < 14 && z > -670 && z < -370) || wet(x, z) || [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]].filter(([a, b]) => wet(x + a, z + b)).length > 3 || LAND.some((p) => !p.y && Math.hypot(p.x - x, p.z - z) < p.r + 7) || PADS.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + 4.5)) && !!gone.add(q));      // and no trees in the water, or where you land
  // every tree: where it stands, and how high it is (measured with a laser from a plane)
  function treeOf(w, q) { const o = (w.at + q) * 3, a = spots[o], b = spots[o + 1], k = U.clamp(spots[o + 2] / 5 / 12.2, 0.42, 1.8), s = Math.min(1.25, 0.45 + 0.55 * k); return { a, b, x: w.i * TT + a * 2 + 1, z: w.j * TT + b * 2 + 1, k, w: s * (0.9 + (a * 5 % 9) * 0.03), d: s * (0.9 + (b * 3 % 9) * 0.03) }; }
  function makeTrees(w) {
    const m = new THREE.InstancedMesh(farTree, treeMat, w.n);
    for (let q = 0; q < w.n; q++) { const t = treeOf(w, q); ob.position.set(t.x, 0, t.z); ob.rotation.y = t.a + t.b; ob.scale.set(t.w, t.k, t.d); if (noTree(w.at + q, t.x, t.z)) ob.scale.setScalar(0); ob.updateMatrix(); m.setMatrixAt(q, ob.matrix); m.setColorAt(q, GREENS[(t.a * 3 + t.b) % 5]); }
    m.computeBoundingSphere(); m.receiveShadow = true; map.group.add(m); w.mesh = m; w.level = -1;
  }

  // The trees right around you (70 m) are swapped for the beautiful ones
  const grove = heroes.map((g) => { const m = new THREE.InstancedMesh(g, leafMat, 60); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, GREENS[0]); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; map.group.add(m); return m; }), swapped = new Map(), zero = new THREE.Matrix4().makeScale(0, 0, 0), grovePos = { x: 1e9, z: 1e9 }, tintOf = new THREE.Color();
  function growGrove(p, state) {
    const r = p.y < 90 ? 62 * near_ : 0; if (state === 'tree' || state === 'splat' || (r ? Math.hypot(p.x - grovePos.x, p.z - grovePos.z) < 7 && grovePos.r === r : !swapped.size)) return; grovePos.x = p.x; grovePos.z = p.z; grovePos.r = r;
    const want = []; if (r) for (const w of woods) { if (!w.mesh || Math.abs(w.x - p.x) > TT / 2 + r || Math.abs(w.z - p.z) > TT / 2 + r) continue; for (let q = 0; q < w.n; q++) { const o = (w.at + q) * 3, dx = w.i * TT + spots[o] * 2 + 1 - p.x, dz = w.j * TT + spots[o + 1] * 2 + 1 - p.z, d = dx * dx + dz * dz; if (d < r * r && !gone.has(w.at + q)) want.push([d, w, q]); } } want.sort((a, b) => a[0] - b[0]); want.length = Math.min(want.length, 110);
    const now = new Set(want.map((e) => e[1].at + e[2])), dirty = new Set(); for (const [id, e] of swapped) if (!now.has(id)) { if (e.w.mesh && e.w.mesh === e.mesh) { e.mesh.setMatrixAt(e.q, e.old); dirty.add(e.mesh); } swapped.delete(id); } for (const m of grove) m.count = 0;
    for (const [, w, q] of want) { const t = treeOf(w, q), m = grove[(t.a * 7 + t.b * 3) % 3]; if (m.count >= 60) { const e = swapped.get(w.at + q); if (e) { e.mesh.setMatrixAt(q, e.old); dirty.add(e.mesh); swapped.delete(w.at + q); } continue; } let e = swapped.get(w.at + q); if (!e || e.mesh !== w.mesh) { e = { w, q, mesh: w.mesh, old: new THREE.Matrix4() }; w.mesh.getMatrixAt(q, e.old); w.mesh.setMatrixAt(q, zero); dirty.add(w.mesh); swapped.set(w.at + q, e); } e.at = [m, m.count]; m.setMatrixAt(m.count, e.old); w.mesh.getColorAt(q, tintOf); m.setColorAt(m.count++, tintOf); }
    for (const m of dirty) m.instanceMatrix.needsUpdate = true; for (const m of grove) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  const treesOf = (i, j) => { const o = [], w = woods.find((q) => q.i === i && q.j === j); if (w) for (let q = w.at; q < w.at + w.n; q++) { const x = w.i * TT + spots[q * 3] * 2 + 1, z = w.j * TT + spots[q * 3 + 1] * 2 + 1; if (!noTree(q, x, z)) o.push(x, z); } return o; };

  // ---------- life in the streets: js/streets.js ----------
  streets = SD.buildStreets({ map, detail: photos.detail, bytes, wallsOf: shapesOf, treesOf, ready: (x, z) => solidAt(x, z), touching: (x, h, z) => { solidAt(x, z); const c = SD.World.solidIn(map, x, 5, z); return c && Math.abs(c.y1 - h) < 7 ? c : null; } });
  SD.streets = streets; map.live = (dt, p) => { const y_ = SD.Player.pos; youAt.value.set(y_.x, y_.y + 1, y_.z); streets.update(dt, p, SD.Player.state, tiles); growGrass(p); sowRows(); growGrove(p, SD.Player.state); fronts.update(p, near_, false, dt); if (rails) rails.update(dt, p, near_, SD.Player.state); };

  // Build what is close, hide or throw away what is far. "all" = do everything now (while loading).
  const done = { x: 1e9, z: 1e9 };
  map.stream = (p, all) => {
    streamPhotos(p);
    let work = all ? 1e9 : 1, best = null, bd = 1e9;
    for (const t of tiles.values()) {
      const d = far2(t.x, t.z, p) - TILE * 0.7;
      if (t.mesh) { t.mesh.visible = d < SEE * near_; if (t.more) for (const m of t.more.meshes) m.visible = t.mesh.visible; if (d > SEE + 1500) { if (t.more) monuments.drop(t.more); t.more = null; map.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); t.mesh = null; } }
      else if (d < SEE * near_) { if (all) makeMesh(t); else if (d < bd) { bd = d; best = t; } }
    }
    if (best && work-- > 0) makeMesh(best); else streets.stream(p, all, tiles);
    if (all) fronts.update(p, near_, true);
    if (!all && Math.hypot(p.x - done.x, p.z - done.z) < 40) return;
    done.x = p.x; done.z = p.z;
    let made = 0;
    for (const w of woods) {
      const d = far2(w.x, w.z, p);
      if (d < SEE_TREES * near_) { if (!w.mesh) { if (!all && made > 5) { done.x = 1e9; continue; } made++; makeTrees(w); } w.mesh.visible = true; const level = d < 480 * near_ ? 0 : d < 1050 * near_ ? 1 : 2; if (level !== w.level) { w.level = level; w.mesh.geometry = [nearTree, midTree, farTree][level]; w.mesh.material = level < 2 ? leafMat : treeMat; w.mesh.castShadow = level < 2; } }
      else if (w.mesh) { w.mesh.visible = false; if (d > SEE_TREES + 1500) { map.group.remove(w.mesh); w.mesh.dispose(); w.mesh = null; } }
    }
  };
  // Is there a tree here? (y = how high you are) Then it catches you!
  const woodAt = new Map(woods.map((w) => [w.i * 1000 + w.j, w]));
  map.tree = (p) => {
    if (p.y > 24) return null; const I = Math.floor(p.x / TT), J = Math.floor(p.z / TT);
    for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) {
      const w = woodAt.get(i * 1000 + j); if (!w || p.x < i * TT - 4 || p.x > (i + 1) * TT + 4 || p.z < j * TT - 4 || p.z > (j + 1) * TT + 4) continue;
      for (let q = 0; q < w.n; q++) {
        const o = (w.at + q) * 3, dx = p.x - (i * TT + spots[o] * 2 + 1), dz = p.z - (j * TT + spots[o + 1] * 2 + 1); if (dx * dx + dz * dz > 20 || gone.has(w.at + q)) continue;
        const t = treeOf(w, q), k = t.k, r = 3.0 * t.w; if (Math.hypot(dx, dz) < r && p.y < 11.6 * k && p.y > 3.2 * k) return { x: p.x - dx, z: p.z - dz, y: 0, hang: Math.min(12, 7.6 * k), r, color: '#6f8a42', meshes: swapped.has(w.at + q) ? [swapped.get(w.at + q).at] : w.mesh ? [[w.mesh, q]] : [] };
      }
    }
    return null;
  };
  map.fans = (t) => streets.fans(t); map.carAt = (p) => streets.carAt(p); map.wreck = (c) => streets.wreck(c); map.hit = (...a) => streets.hit(...a); map.heal = () => streets.heal();
  const solidAt = (x, z) => { const id = Math.floor(x / TILE) * 1000 + Math.floor(z / TILE), t = tiles.get(id); if (t && !t.solid) makeSolid(t, id); };
  // balconies, shop covers and doors close to you: js/facade.js
  const fronts = map.fronts = SD.Facade.around(map, shapesOf, houseId, realOf, tiles, solidAt, pics);
  map.floor = (x, z) => { solidAt(x - 90, z - 90); solidAt(x + 90, z - 90); solidAt(x - 90, z + 90); solidAt(x + 90, z + 90); return { y: 0, water: wet(x, z) }; };

  // ---------- the famous models ----------
  // old stone: every block has its own color, with thin lines between them and dark stripes from the rain
  const stoneMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  stoneMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO, vON; ${HD.NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 n = normalize(vON); float lum = dot(diffuseColor.rgb, vec3(0.333)), old = smoothstep(0.16, 0.3, lum); vec2 q = abs(n.y) > 0.7 ? vO.xz : vec2(abs(n.x) > abs(n.z) ? vO.z : vO.x, vO.y);
      vec2 g = vec2(q.x / 1.25 + 0.5 * floor(q.y / 0.55), q.y / 0.55), w = fwidth(g) + 0.01, f = abs(fract(g) - 0.5); float seen = clamp(1.0 - max(w.x, w.y) * 1.4, 0.0, 1.0), joint = max(smoothstep(0.485 - w.x, 0.5, f.x), smoothstep(0.47 - w.y, 0.5, f.y)) * seen;
      float rain = vnoise(vec2(q.x * 0.9, vO.y * 0.055)) * 0.6 + vnoise(vec2(q.x * 3.1, vO.y * 0.12)) * 0.4, spots = vnoise(q * 0.45) * 0.5 + vnoise(q * 2.7) * 0.3 + vnoise(q * 11.0) * 0.2 * seen + 0.1 * (1.0 - seen);
      vec3 k = diffuseColor.rgb * (0.70 + 0.55 * spots) * mix(1.0, 0.86 + 0.28 * h21(floor(g)), seen) * (1.0 - 0.38 * joint) * mix(vec3(1.0), vec3(0.62, 0.60, 0.60), smoothstep(0.45, 0.8, rain) * 0.75 * step(abs(n.y), 0.7));
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.36 * vnoise(vO.xy * 0.7 + vO.z)), k, old);`);
  };
  function model(m, x, z, turn) {
    const pts = numbers(m.points), g = new THREE.BufferGeometry(), col = new Uint8Array(pts.length); let i = 0; for (const [k, n] of m.parts) { c.setRGB(...k); for (let q = 0; q < n; q++) { col[i++] = c.r * 255; col[i++] = c.g * 255; col[i++] = c.b * 255; } }
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pts, (v) => v * m.unit), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true)); g.computeVertexNormals();
    const o = new THREE.Mesh(g, stoneMat); o.castShadow = o.receiveShadow = true; o.position.set(x, 0, z); o.rotation.y = turn; map.group.add(o); return o;
  }
  model(SD.LANDMARKS.eiffel, 0, 0, 0);
  // the tower's shape, so you can't fly through the metal: how far the legs reach at each height (outside and inside)
  const OUT = [[0, 62.5], [10, 57], [20, 52], [30, 47], [40, 42.6], [50, 37.6], [66, 31.3], [80, 26.7], [95, 22.7], [110, 19.2], [126, 16.2], [140, 13.8], [170, 10.5], [200, 8.5], [240, 6.8], [276, 6], [290, 3.8], [330, 0.5]];
  const IN = [[0, 44], [10, 40.4], [20, 36.9], [30, 32.2], [40, 28], [57, 24], [80, 18.2], [110, 12.1], [126, 8], [140, 0], [330, 0]];
  const read = (t, y) => { let i = 1; while (i < t.length - 1 && t[i][0] < y) i++; const [a, b] = [t[i - 1], t[i]]; return U.lerp(a[1], b[1], U.clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); };
  const towerBump = (p) => {
    const y = p.y + 1, ax = Math.abs(p.x), az = Math.abs(p.z); if (y > 330 || ax > 64 || az > 64) return null;
    const o = read(OUT, y) + 0.8, n = read(IN, y) - 0.8; if (ax >= o || az >= o || (n > 0 && (ax <= n || az <= n))) return null;
    const ways = [{ x: Math.sign(p.x) || 1, z: 0, push: o - ax }, { x: 0, z: Math.sign(p.z) || 1, push: o - az }];
    if (n > 0) ways.push({ x: -Math.sign(p.x), z: 0, push: ax - n }, { x: 0, z: -Math.sign(p.z), push: az - n });
    const w = ways.sort((q, r) => q.push - r.push)[0]; w.push += 0.02; return w;
  };
  map.bump = (p) => towerBump(p) || (rails && rails.bump(p)) || (SD.Player.state === 'ground' ? streets.bump(p) : null);
  const floor = (w, hole, y0, y1) => { const e = (w - hole) / 2, m = (w + hole) / 4; for (const s of [-1, 1]) { box(s * m, 0, e, w, y0, y1); box(0, s * m, hole, e, y0, y1); } };
  floor(70, 26, 54, 60); floor(40, 11, 112, 118); box(0, 0, 17, 17, 273, 279);                   // the three platforms (the first two have a hole in the middle!)
  map.spot = (p) => (Math.abs(p.x) < 36 && Math.abs(p.z) < 36 && p.y > 50 ? { title: 'On the Eiffel Tower!', name: 'Landing on the Eiffel Tower', points: SD.S.towerLanding } : Math.abs(p.x - 1230) < 24 && Math.abs(p.z + 1175) < 24 && p.y > 40 ? { title: 'On the Arc de Triomphe!', name: 'Landing on the Arc de Triomphe', points: SD.S.towerLanding } : null);

  const turned = (o, x, z) => [o.x + x * Math.cos(o.turn) + z * Math.sin(o.turn), o.z - x * Math.sin(o.turn) + z * Math.cos(o.turn)];
  // what is here? (for the warning after a crash)
  const NAMES = [[0, 0, 105, 'tower'], [1230, -1174.6, 34, 'arch'], [2345.9, 1937.3, 34, 'pyramid'], [2445.2, 3293.9, 75, 'church'], [1718.4, 3626.4, 62, 'dome'], [671, 1197.4, 48, 'dome'], [2992.1, 862.7, 85, 'opera'], [4731.1, 294.4, 55, 'church'], [3167, 2835, 95, 'museum'], [2260, 1985, 210, 'museum'], [2480, 2160, 130, 'museum'], ...monuments.spots];
  map.nameOf = (p, e) => {
    { const n = rails && (e.kind === 'wall' || p.y > 3) ? rails.nameOf(p) : ''; if (n) return n; }
    for (const [x, z, r, n] of NAMES) if (Math.hypot(p.x - x, p.z - z) < r && (e.kind === 'wall' || p.y > 5)) return n;
    if (e.kind !== 'wall' && p.y < 1.9) { if (map.rise(p.x, p.z) > 0.03) return 'bridge'; if (grassHere(p.x, p.z) > 0) return 'grass'; return ''; }
    if (wet(p.x, p.z)) return 'boat'; if (e.kind !== 'wall') return 'roof'; return p.y > 48 || map.tallAt(p.x, p.z) > 52 ? 'skyscraper' : 'house';
  };
  map.tallAt = (x, z) => { let h = 0; const t = tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)); if (t) shapesOf(t, (r, y) => { if (y < h) return; const g = r[0]; for (let q = 0; q < g.length; q += 2) { const ax = g[q], az = g[q + 1], ex = g[(q + 2) % g.length] - ax, ez = g[(q + 3) % g.length] - az, l = ex * ex + ez * ez || 1, k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)); if (Math.hypot(x - ax - ex * k, z - az - ez * k) < 2.5) { h = y; break; } } }); return h; };
  const slab = (o, x0, x1, z0, z1, y0, y1) => poly([...turned(o, x0, z0), ...turned(o, x1, z0), ...turned(o, x1, z1), ...turned(o, x0, z1)], y0, y1);
  // the Arc de Triomphe: two legs and a roof
  const ARC = { x: 1230, z: -1174.6, turn: 0.344 }; model(SD.LANDMARKS.arc, ARC.x, ARC.z, ARC.turn); slab(ARC, -23, -7.3, -12, 12, 0, 49); slab(ARC, 7.3, 23, -12, 12, 0, 49); slab(ARC, -23, 23, -12, 12, 29.5, 49.5);
  // Notre-Dame: the long roof and two towers
  const [nx, nz] = DATA.places['Cathédrale Notre-Dame de Paris'], ND = { x: nx, z: nz, turn: 0.348 - Math.PI }; model(SD.LANDMARKS.notredame, ND.x, ND.z, ND.turn); slab(ND, -19, 19, -58, 41, 0, 31); slab(ND, -21, -7, 41, 61, 0, 65); slab(ND, 7, 21, 41, 61, 0, 65); slab(ND, -7, 7, 41, 61, 0, 42);
  // the Opéra: a golden crown on its green dome. And the glass pyramid of the Louvre, exactly as straight as the palace
  const at = (n) => DATA.places[n], [lx, lz] = at('Pyramide du Louvre'), TURN = 0.42;
  const pyramid = add(new THREE.ConeGeometry(26, 21.6, 4), new THREE.MeshLambertMaterial({ color: '#bfe6f5', transparent: true, opacity: 0.8 }), lx, 10.8, lz); pyramid.rotation.y = TURN + Math.PI / 4; for (let i = 0; i < 9; i++) { const w = 18.3 * (1 - i / 9); slab({ x: lx, z: lz, turn: TURN }, -w, w, -w, w, i * 2.4, (i + 1) * 2.4); }      // (you can't fly through it: it is a hidden stair)

  // ---------- on the river: the real bridges, and boats ----------
  const stone = rgb('#d8cdb6'), side = rgb('#a3977f'), decks = new Map();
  // A bridge is 1.5 m high. Where a street goes onto it, the floor goes up slowly: a real slope! gate = the line across the street where that slope begins
  const HIGH = 1.5, SLOPE = 18, spans = [], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  each(numbers(DATA.bridges), (r) => { const s = { r, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, gates: [] }; for (let q = 0; q < r[0].length; q += 2) { s.x0 = Math.min(s.x0, r[0][q]); s.x1 = Math.max(s.x1, r[0][q]); s.z0 = Math.min(s.z0, r[0][q + 1]); s.z1 = Math.max(s.z1, r[0][q + 1]); } spans.push(s); });
  const spanAt = (x, z) => { for (const s of spans) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && inside(s.r, x, z)) return s; return null; };
  const gap = (s, x, z) => { let d = 1e9; for (const g of s.gates) { const t = clamp((x - g.x) * g.ux + (z - g.z) * g.uz, -g.w, g.w); d = Math.min(d, Math.hypot(x - g.x - g.ux * t, z - g.z - g.uz * t)); } return d; }, high = (s, x, z) => HIGH * Math.min(1, gap(s, x, z) / SLOPE);
  // how high is the bridge here? (0 = no bridge). Just next to it we use the bridge of the point cx, cz
  map.rise = (x, z, cx, cz) => { const s = spanAt(x, z) || (cx === undefined ? null : spanAt(cx, cz)); return s ? high(s, x, z) : 0; };
  map.deckAt = (x, z) => { const s = spanAt(x, z); return s ? high(s, x, z) : wet(x, z) ? -1 : 0; };      // how high is the ground for a lamp here? (-1 = it would stand in the water)
  for (const r of streets.roads) {
    if (r.kind > 6) continue; const w = r.W / 2 + 3, p = r.p;
    for (const s of spans) {
      if (r.x1 + w < s.x0 || r.x0 - w > s.x1 || r.z1 + w < s.z0 || r.z0 - w > s.z1) continue;
      for (let q = 3; q < r.n * 3; q += 3) {
        const ax = p[q - 3], az = p[q - 2], l = Math.hypot(p[q] - ax, p[q + 1] - az); if (l < 0.01) continue; const dx = (p[q] - ax) / l, dz = (p[q + 1] - az) / l;
        for (let k = 0; k <= l && !r.up; k += 2) for (const o of [0, w - 1, 1 - w]) if (inside(s.r, ax + dx * k - dz * o, az + dz * k + dx * o)) r.up = true;
        for (const g of s.r) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) {
          const ex = g[i] - g[j], ez = g[i + 1] - g[j + 1], m = Math.hypot(ex, ez) || 1, det = dx * ez - dz * ex; if (Math.abs(det) < 1e-6) continue;
          const k = ((g[j] - ax) * ez - (g[j + 1] - az) * ex) / det, t = ((g[j] - ax) * dz - (g[j + 1] - az) * dx) / det; if (k < 0 || k > l || t < 0 || t > 1) continue;
          const x = ax + dx * k, z = az + dz * k, out = inside(s.r, x + dx * 0.3, z + dz * 0.3) ? -1 : 1, ox = x + dx * out * 2, oz = z + dz * out * 2; if (wet(ox, oz) || spanAt(ox, oz)) continue;
          const sine = Math.abs(det) / m, slant = sine < 0.5; s.gates.push({ x, z, ux: slant ? -dz : ex / m, uz: slant ? dx : ez / m, w: slant ? w : w / sine }); r.up = true;
        }
      }
    }
  }
  // cut a big triangle into small ones where the floor is a slope
  const fine_ = (s, A, B, C, f) => { let best = 0, at_ = 0; [[A, B], [B, C], [C, A]].forEach(([a, b], i) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l > 3.5 && l > best && gap(s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < SLOPE + l / 2 + 1) { best = l; at_ = i; } }); if (!best) return f(A, B, C); const [P_, Q_, R_] = at_ === 0 ? [A, B, C] : at_ === 1 ? [B, C, A] : [C, A, B], M_ = [(P_[0] + Q_[0]) / 2, (P_[1] + Q_[1]) / 2]; fine_(s, P_, M_, R_, f); fine_(s, M_, Q_, R_, f); };
  const floorOf = (s, d, up) => { const v = s.r.map((r) => { const o = []; for (let q = 0; q < r.length; q += 2) o.push(new THREE.Vector2(r[q], r[q + 1])); return o; }), all = v.flat(), P3 = (a) => [a[0], high(s, a[0], a[1]) + up, a[1]]; for (const t of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) { const [A, B, C] = t.map((i) => [all[i].x, all[i].y]), flip = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0; fine_(s, A, flip ? C : B, flip ? B : C, (a, b, c) => d.tri(P3(a), P3(b), P3(c), stone)); } };
  // cut a line into short pieces near a slope: f(x, z, x, z, where it starts)
  const pieces_ = (s, ax, az, bx, bz, f) => { const l = Math.hypot(bx - ax, bz - az), n = gap(s, (ax + bx) / 2, (az + bz) / 2) < SLOPE + l / 2 + 1 ? Math.ceil(l / 3) : 1; for (let i = 0; i < n; i++) f(ax + (bx - ax) * i / n, az + (bz - az) * i / n, ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n, l * i / n); };
  const floors = pile();
  for (const s of spans) {
    const g = s.r[0], id = Math.floor((s.x0 + s.x1) / 2 / TILE) * 1000 + Math.floor((s.z0 + s.z1) / 2 / TILE); if (!decks.has(id)) decks.set(id, pile()); const d = decks.get(id);
    d.house(HIGH, 5); for (let q = 0; q < g.length; q += 2) pieces_(s, g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], (ax, az, bx, bz) => { const ya = high(s, ax, az), yb = high(s, bx, bz); if (ya + yb > 0.02) d.wall2(ax, az, bx, bz, 0, ya, yb, side, side); });
    floorOf(s, d, 0); floorOf(s, floors, 0.005); poly(g, -1, HIGH).top = (x, z) => high(s, x, z);
  }
  for (const [id, d] of decks) d.mesh(houseMat(pieces.has(id) ? pieces.get(id).uni : none));
  { const o = floors.mesh(streets.deckRoad), n = o.geometry.attributes.position.count, w = new Uint8Array(n * 2); for (let i = 0; i < n; i++) w[i * 2] = 22; o.geometry.setAttribute('way', new THREE.BufferAttribute(new Uint8Array(n * 4), 4)); o.geometry.setAttribute('what', new THREE.BufferAttribute(w, 2)); o.renderOrder = 0.5; }      // stone floor on every bridge
  // train tracks, the metro on its iron bridges, and trains: js/rails.js
  { const street = (x, z, m) => { const t = streets.tiles.get(Math.floor(x / 500) * 1000 + Math.floor(z / 500)); if (t) for (const r of t.roads) { if (r.kind > 5) continue; const w = r.W / 2 + m; if (x < r.x0 - w || x > r.x1 + w || z < r.z0 - w || z > r.z1 + w) continue; const p = r.p; for (let q = 3; q < r.n * 3; q += 3) { const ax = p[q - 3], az = p[q - 2], ex = p[q] - ax, ez = p[q + 1] - az, k = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(x - ax - ex * k, z - az - ez * k) < w) return true; } } return false; };
    rails = map.rails = railway.build({ crossed: street, free: (x, z) => !street(x, z, 0.7) }); const was = onRails; onRails = (x, z) => was(x, z) || street(x, z, 0.3); }
  // stone railings
  {
    const d = new Int16Array(bytes(SD.STREET_MAP.rails).buffer), k = SD.STREET_MAP.unit, pos = [], nor = [], uv = [];
    for (let i = 0; i < d.length; i += 4) {
      const AX = d[i] * k, AZ = d[i + 1] * k, BX = d[i + 2] * k, BZ = d[i + 3] * k, L = Math.hypot(BX - AX, BZ - AZ) || 1, nx = (BZ - AZ) / L, nz = (AX - BX) / L, T = 0.17, W = 0.24, mx = (AX + BX) / 2, mz = (AZ + BZ) / 2, span = spanAt(mx + nx, mz + nz) || spanAt(mx - nx, mz - nz); if (!span) continue;
      const quad = (n, ...c) => { for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(...c[q].slice(0, 3)); nor.push(...n); uv.push(c[q][3], c[q][4]); } };
      pieces_(span, AX, AZ, BX, BZ, (ax, az, bx, bz, u) => {
        const v = u + Math.hypot(bx - ax, bz - az), ha = high(span, ax, az), hb = high(span, bx, bz), a0 = ha - 0.05, a1 = ha + 1, b0 = hb - 0.05, b1 = hb + 1;
        quad([nx, 0, nz], [ax + nx * T, a0, az + nz * T, u, 0], [ax + nx * T, a1, az + nz * T, u, 1], [bx + nx * T, b1, bz + nz * T, v, 1], [bx + nx * T, b0, bz + nz * T, v, 0]); quad([-nx, 0, -nz], [bx - nx * T, b0, bz - nz * T, v, 0], [bx - nx * T, b1, bz - nz * T, v, 1], [ax - nx * T, a1, az - nz * T, u, 1], [ax - nx * T, a0, az - nz * T, u, 0]);
        quad([0, 1, 0], [ax + nx * W, a1, az + nz * W, u, 0.95], [ax - nx * W, a1, az - nz * W, u, 0.95], [bx - nx * W, b1, bz - nz * W, v, 0.95], [bx + nx * W, b1, bz + nz * W, v, 0.95]);
      });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.MeshLambertMaterial({ color: '#cfc4ae', side: THREE.DoubleSide }); m.defines = { USE_UV: '' };
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HD.NOISE}`).replace('#include <color_fragment>', `
      float f = abs(fract(vUv.x / 0.34) - 0.5), post = step(abs(fract(vUv.x / 4.08) - 0.5), 0.06), belly = 0.20 + 0.16 * sin(clamp((vUv.y - 0.18) / 0.62, 0.0, 1.0) * 3.1416), blur_ = smoothstep(0.25, 0.6, fwidth(vUv.x) / 0.34);
      if (vUv.y > 0.18 && vUv.y < 0.80 && post < 0.5) { if (blur_ < 0.5 && f > belly) discard; diffuseColor.rgb *= mix(1.0 - f * 1.2, 0.72, blur_); } diffuseColor.rgb *= 0.82 + 0.3 * vnoise(vUv * vec2(1.3, 6.0));`); };
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; map.group.add(o);
  }
  // boats: long glass ones for visitors, and old barges where people live
  [['tourBoat', 4.4, 22, 3.5], ['barge', 3.4, 20, 2.75]].forEach(([name, w, l, h], kind) => {
    const list = DATA.boats.filter((_, i) => (i % 5 === 1 || i % 5 === 3) === (kind === 1)), m = new THREE.InstancedMesh(streets.shapes.props[name][0], streets.shapes.propMat, list.length);
    list.forEach(([x, z, turn], i) => { ob.position.set(x, 0, z); ob.rotation.y = turn; ob.scale.setScalar(1); ob.updateMatrix(); m.setMatrixAt(i, ob.matrix); slab({ x, z, turn }, -w, w, -l, l, -1, h); });
    m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; map.group.add(m);
  });

  // ---------- where you land ----------
  target(P.champ, ...PADS[0].slice(0, 2), 0, PADS[0][2]);
  target(P.legs, ...PADS[1].slice(0, 2), 0, PADS[1][2]);
  target(P.top, 0, 0, 332, 26, true);
  for (const p of LAND) target(p, p.x, p.z, p.id === 'arc' ? 49.5 : p.y || 0, p.r, !!p.y, p.id === 'arc' ? { ...ARC, w: 22.4, d: 11.4 } : null);

  // ---------- the little map: the whole city on one picture, it moves with you ----------
  map.drawMap = (size) => {
    const R = 12500, X = 1944, Z = 1944, k = size / (map.half * 2), o = document.createElement('canvas'); o.width = o.height = Math.round(R * 2 * k); const g = o.getContext('2d');
    g.fillStyle = COLORS.street; g.fillRect(0, 0, o.width, o.width);
    const draw = (d, i, unit) => { let n = d[i++]; g.beginPath(); while (n--) { const m = d[i++]; for (let q = 0; q < m; q++, i += 2) g[q ? 'lineTo' : 'moveTo']((d[i] * unit - X + R) * k, (d[i + 1] * unit - Z + R) * k); g.closePath(); } g.fill('evenodd'); return i; };
    for (const l of ['park', 'wood', 'lawn', 'water']) { g.fillStyle = COLORS[l]; const d = flat[l]; for (let i = 0; i < d.length;) i = draw(d, i, UNIT); }
    g.fillStyle = '#8b98a6'; for (const [d, unit] of sources) for (let i = 0; i < d.length;) i = draw(d, i + 1, unit);
    g.fillStyle = '#75665a'; monuments.shapes((rings) => { g.beginPath(); for (const e of rings) { for (let q = 0; q < e.length; q += 2) g[q ? 'lineTo' : 'moveTo']((e[q] - X + R) * k, (e[q + 1] - Z + R) * k); g.closePath(); } g.fill('evenodd'); });
    o.at = (v, axis) => (v - (axis ? Z : X) + R) * k; g.fillStyle = '#7a3f22'; g.fillRect(o.at(-62, 0), o.at(-62, 1), 124 * k, 124 * k); return o;
  };
  map.stream({ x: 0, y: 0, z: 0 }, true);
};
