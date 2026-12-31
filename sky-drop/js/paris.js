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
  let near_ = 1;                                                  // smaller = draw less far (for slow computers)
  map.quality = (k) => { near_ = k; map.fog[1] = Math.max(4600, 5600 * k); };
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
    const pos = [], col = [], nor = [], info = [];
    // u = how far along the wall, len = how long the wall is, tall = how high, id = which house (every house is a bit different)
    let tall = 0, id = 0, len = 0; const put = (x, y, z, k, a, b, e, u) => { pos.push(x, y, z); col.push(k[0], k[1], k[2], 255); nor.push(a * 127, b * 127, e * 127, 0); if (tall) info.push(Math.min(65535, (u || 0) * 20), len, tall, id); };
    return {
      house(h, n) { tall = Math.round(h * 100); id = n % 997; },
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
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true)); if (info.length) g.setAttribute('info', new THREE.BufferAttribute(new Uint16Array(info), 4));
        const o = new THREE.Mesh(g, m); o.receiveShadow = true; map.group.add(o); return o;
      },
      get size() { return pos.length; },
    };
  }

  // ---------- the ground, painted in layers: street, stone, water, parks, woods, squares, lawns ----------
  const COLORS = { street: '#b3afa8', quay: '#a59c8a', water: '#3a9fd0', park: '#a5c777', wood: '#6fa552', square: '#e2d5b6', lawn: '#6cc24a' };
  const [WE, EA, SO, NO] = DATA.edges, Q = Math.SQRT1_2, base = add(new THREE.CircleGeometry(26000, 40), mat('#a9c284'), 0, 0, 0); base.rotation.x = -Math.PI / 2; base.renderOrder = -21;
  // Real photos, taken from a plane! One picture of the whole city, and sharp ones of every square kilometer close to you.
  const HD = SD.HD, photos = { cityMap: { value: HD.blank(150, 146, 138) }, detail: { value: HD.blank(128, 128, 128) }, frame: { value: new THREE.Vector4(WE, EA, SO, NO) } };
  HD.get('city', 'js/photos/city.js', (im) => { if (im) photos.cityMap.value = HD.texture(im, true, 8); });
  HD.get('detail', 'js/photos/detail.js', (im) => { if (im) photos.detail.value = HD.texture(im, false, 8); });
  // these lines of shader find the color of the photo at any place. "piece" is the sharp photo, if we have it
  const PHOTO = `uniform sampler2D cityMap, pieceMap; uniform vec4 frame, piece;
    vec3 photoAt(vec2 p) {
      vec2 en = vec2(p.x + p.y, p.x - p.y) * 0.70710678, q = (p - piece.xy) / 1000.0; vec2 c = vec2((en.x - frame.x) / (frame.y - frame.x), (frame.w - en.y) / (frame.w - frame.z));
      vec3 far_ = texture2D(cityMap, c).rgb, near_ = texture2D(pieceMap, q).rgb; bool in_ = q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0;
      return in_ ? mix(far_, near_, piece.z) : far_;
    }`;
  const groundMat = (own) => {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', depthTest: false, depthWrite: false });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, photos, own); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot; uniform sampler2D detail; ${PHOTO}`).replace('#include <color_fragment>', `
        vec3 pic = photoAt(vSpot.xz); float away = length(cameraPosition - vSpot), close_ = 1.0 - smoothstep(25.0, 150.0, away);
        if (close_ > 0.0) {      // very close: add grass, gravel or asphalt, because a photo from a plane can't show those
          vec3 d1 = texture2D(detail, vSpot.xz / 2.6).rgb, d2 = texture2D(detail, vSpot.zx / 11.0 + 0.37).rgb; float lum = dot(pic, vec3(0.333)), green = smoothstep(0.02, 0.09, (pic.g - max(pic.r, pic.b)) / (lum + 0.05)), sand = (1.0 - green) * smoothstep(0.10, 0.30, (pic.r - pic.b) / (lum + 0.05));
          vec3 w = vec3(green, sand, max(0.0, 1.0 - green - sand)); float t = dot(d1, w) * 2.0, t2 = dot(d2, w) * 2.0; pic *= mix(1.0, t * mix(1.0, t2, 0.6), close_ * 0.85);
        }
        diffuseColor.rgb = pic;`);
    };
    return m;
  };
  const none = { pieceMap: { value: HD.blank(0, 0, 0) }, piece: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const city = add(new THREE.PlaneGeometry(EA - WE, NO - SO), groundMat(none), (EA + WE + NO + SO) / 2 * Q, 0, (EA + WE - NO - SO) / 2 * Q); city.rotation.set(-Math.PI / 2, 0, -Math.PI / 4); city.renderOrder = -20; city.receiveShadow = true;
  const pieces = new Map(), flatQuad = new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2); let busy = 0;
  for (const id of SD.PHOTOS || []) { const [i, j] = id.slice(1).split('_').map(Number); pieces.set(i * 1000 + j, { id, x: i * 1000 + 500, z: j * 1000 + 500, state: 'far', uni: { pieceMap: { value: none.pieceMap.value }, piece: { value: new THREE.Vector4(i * 1000, j * 1000, 0, 0) } } }); }
  function streamPhotos(p) {
    let best = null, bd = 2100 * near_;
    for (const q of pieces.values()) {
      const d = Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)) - 500 + p.y * 0.25; if (q.mesh) q.mesh.visible = d < 3000;
      if (q.state === 'far' && d < bd) { bd = d; best = q; } else if (q.state === 'here' && d > 3100) { q.state = 'far'; q.uni.piece.value.z = 0; q.uni.pieceMap.value.dispose(); q.uni.pieceMap.value = none.pieceMap.value; map.group.remove(q.mesh); q.mesh.material.dispose(); q.mesh = null; }
    }
    if (!best || busy > 2) return;
    best.state = 'loading'; busy++; HD.get(best.id, `js/photos/${best.id}.js`, (im) => {
      busy--; if (!im) { best.state = 'broken'; return; }
      best.state = 'here'; best.uni.pieceMap.value = HD.texture(im, true, 8); best.uni.pieceMap.value.wrapS = best.uni.pieceMap.value.wrapT = THREE.ClampToEdgeWrapping; best.uni.piece.value.z = 1; const m = best.mesh = new THREE.Mesh(flatQuad, groundMat(best.uni)); m.position.set(best.x, 0, best.z); m.renderOrder = -19; m.receiveShadow = true; map.group.add(m);
    });
  }
  // how far is the edge of the map, and which way is back?
  map.edge = (p) => {
    const e = (p.x + p.z) * Q, n = (p.x - p.z) * Q, [d, a, b] = [[e - WE, 1, 0], [EA - e, -1, 0], [n - SO, 0, 1], [NO - n, 0, -1]].sort((q, r) => q[0] - r[0])[0];
    return { d, x: (a + b) * Q, z: (a - b) * Q };
  };
  const flat = Object.fromEntries(['quay', 'water', 'park', 'wood', 'square', 'lawn'].map((k) => [k, numbers(DATA[k])]));
  const each = (d, f) => { for (let i = 0; i < d.length;) { const [r, j] = readShape(d, i, UNIT); i = j; f(r); } };
  const waters = [];
  {
    const pl = pile(), col = rgb(COLORS.water);
    each(flat.water, (r) => { pl.top(r, 0, col); { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < r[0].length; q += 2) { x0 = Math.min(x0, r[0][q]); x1 = Math.max(x1, r[0][q]); z0 = Math.min(z0, r[0][q + 1]); z1 = Math.max(z1, r[0][q + 1]); } waters.push({ r, x0, x1, z0, z1 }); } });
    pl.mesh(HD.water('#33483a', { depthTest: false, depthWrite: false })).renderOrder = -12;
  }
  // is this spot water? We paint small squares of the map (1 km each) and look at the color
  const wetTiles = new Map(), WT = 1000, WN = 250;
  function wet(x, z) {
    const i = Math.floor(x / WT), j = Math.floor(z / WT), id = i * 1000 + j; let t = wetTiles.get(id);
    if (t === undefined) {
      const near = waters.filter((w) => w.x1 > i * WT && w.x0 < (i + 1) * WT && w.z1 > j * WT && w.z0 < (j + 1) * WT); t = null;
      if (near.length) {
        const k = document.createElement('canvas'); k.width = k.height = WN; const g = k.getContext('2d', { willReadFrequently: true }), s = WN / WT; g.fillStyle = '#fff';
        for (const w of near) { g.beginPath(); for (const r of w.r) { for (let q = 0; q < r.length; q += 2) g[q ? 'lineTo' : 'moveTo']((r[q] - i * WT) * s, (r[q + 1] - j * WT) * s); g.closePath(); } g.fill('evenodd'); }
        const px = g.getImageData(0, 0, WN, WN).data; t = new Uint8Array(WN * WN); for (let q = 0; q < t.length; q++) t[q] = px[q * 4 + 3] > 127 ? 1 : 0;
      }
      wetTiles.set(id, t);
    }
    return !!t && t[Math.min(WN - 1, Math.floor((z - j * WT) / WT * WN)) * WN + Math.min(WN - 1, Math.floor((x - i * WT) / WT * WN))] === 1;
  }

  // ---------- the buildings, sorted into neighbourhoods of 1 km ----------
  const PADS = [[0, 330, 36], [0, 12, 26]], TILE = 1000, tiles = new Map(), sources = [[numbers(DATA.near), 0.1, true], [numbers(DATA.far), UNIT, false]];
  sources.forEach(([d, unit], s) => { for (let i = 0; i < d.length;) { const at = i, x = d[i + 3] * unit, z = d[i + 4] * unit, a = Math.floor(x / TILE), b = Math.floor(z / TILE), id = a * 1000 + b; if (!tiles.has(id)) tiles.set(id, { x: (a + 0.5) * TILE, z: (b + 0.5) * TILE, list: [], solid: false, mesh: null }); tiles.get(id).list.push(s, at); i = skip(d, i + 1); } });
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
      uniform sampler2D wallMap, wallBump; varying vec4 vInfo; varying vec3 vSpot; varying vec3 vSide; ${HD.NOISE} ${HD.SKYFN} ${PHOTO}
      vec3 bumpN; float shiny = 0.0;`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 N0 = normalize(vSide); bumpN = N0;
      float len = max(vInfo.y / 20.0, 0.1), u = len - vInfo.x / 20.0, y = vSpot.y, H = vInfo.z / 100.0, seed = floor(vInfo.w + 0.5);
      vec2 ux = vec2(dFdx(u), dFdx(y)), uy = vec2(dFdy(u), dFdy(y)); float pick = h21(vec2(seed, 3.7)), pick2 = h21(vec2(seed, 9.1));
      if (N0.y < 0.5) {
        vec3 T = vec3(N0.z, 0.0, -N0.x);
        if (H > 90.0 || (H > 45.0 && pick < 0.5)) {                       // skyscrapers: glass
          vec2 g = vec2(u / 1.5, y / 3.5), w = fwidth(g) + 0.001, f = abs(fract(g) - 0.5); vec2 id = floor(g); float fade = clamp(1.0 - max(w.x, w.y) * 1.2, 0.0, 1.0);
          float line = max(smoothstep(0.45 - w.x, 0.45 + w.x, f.x), smoothstep(0.36 - w.y, 0.36 + w.y, f.y)); line = mix(0.3, line, fade);
          vec3 tint = mix(vec3(0.05, 0.09, 0.12), vec3(0.12, 0.12, 0.11), pick2); diffuseColor.rgb = mix(tint * (0.7 + 0.8 * h21(id + seed) * fade), mix(vec3(0.42, 0.45, 0.47), vec3(0.62, 0.6, 0.56), pick2), line);
          shiny = (1.0 - line) * 0.85; bumpN = normalize(N0 + T * (h21(id) - 0.5) * 0.05 * fade + vec3(0.0, (h21(id + 5.0) - 0.5) * 0.04 * fade, 0.0));
        } else {
          bool big = H > 11.5 && H <= 45.0; float roofAt = big ? H - 4.4 : H, ay, sy = 1.0, floor_ = 0.0;
          if (big && y > roofAt) { ay = 16.3 + min(y - roofAt, 4.38); floor_ = 40.0; }
          else if (big && y < 3.9) ay = y;
          else { float y0 = big ? 3.9 : 0.0, n = max(1.0, floor((roofAt - y0) / 3.1 + 0.5)), q = clamp((y - y0) / (roofAt - y0), 0.0, 0.9999) * n, i = floor(q); sy = n * 3.1 / (roofAt - y0); floor_ = i + 1.0;
            float row = !big ? 2.0 : i < 0.5 ? 0.0 : i > n - 1.5 ? 3.0 : i < 1.5 ? 1.0 : (h21(vec2(seed, i)) < 0.5 ? 0.0 : 2.0); ay = 3.9 + (row + clamp(fract(q), 0.004, 0.996)) * 3.1; }
          float bays = H < 2.6 ? 0.0 : floor(len / 3.0 + 0.4), ax, sx = 1.0;
          if (bays < 0.5) ax = 0.05 + mod(u, 0.5) * 0.3; else { float bx = clamp(u / len, 0.0, 0.9999) * bays, b = floor(bx); sx = bays * 3.0 / len; ax = (floor(4.0 * h21(vec2(b + seed * 1.7, floor_ * 3.3))) + clamp(fract(bx), 0.004, 0.996)) * 3.0; }
          vec2 uv = vec2(ax / 12.0, 1.0 - ay / 20.7), gx = vec2(ux.x * sx / 12.0, -ux.y * sy / 20.7), gy = vec2(uy.x * sx / 12.0, -uy.y * sy / 20.7);
          vec3 pic = textureGrad(wallMap, uv, gx, gy).rgb, nb = textureGrad(wallBump, uv, gx, gy).rgb; bool top = ay > 16.3;
          vec3 tone = top ? vec3(0.9 + 0.2 * pick) : big ? mix(vec3(1.06, 1.0, 0.9), vec3(0.93, 0.95, 0.97), pick) * (0.8 + 0.32 * pick2) : mix(vec3(1.18, 1.14, 1.08), vec3(1.1, 0.94, 0.8), pick) * (0.85 + 0.25 * pick2);
          if (H > 45.0) tone = vec3(1.0, 1.03, 1.08) * (0.8 + 0.3 * pick2);
          float dirt = 0.86 + 0.14 * vnoise(vec2(u * 0.35 + seed, y * 0.12)) + 0.10 * smoothstep(0.0, 9.0, y) - 0.05; diffuseColor.rgb = pic * tone * dirt * 1.25;
          vec2 b2 = nb.rg * 2.0 - 1.0; float glass = smoothstep(0.35, 0.75, nb.b); shiny = glass * 0.75; bumpN = normalize(T * b2.x + vec3(0.0, b2.y, 0.0) + N0 * sqrt(max(0.05, 1.0 - dot(b2, b2))));
          if (glass > 0.3) bumpN = normalize(N0 + T * (h21(vec2(floor(u), floor_)) - 0.5) * 0.05);
        }
      } else {                                                             // the roof
        vec2 p = vSpot.xz; float close_ = 1.0 - smoothstep(20.0, 160.0, length(cameraPosition - vSpot)); diffuseColor.rgb = max(photoAt(p), vec3(0.055)) * 1.08;
        if (close_ > 0.0) { float seam = 1.0 - smoothstep(0.03, 0.07 + fwidth(p.x) * 0.7, abs(fract((p.x * 0.8 + p.y * 0.6) / 0.7) - 0.5)); diffuseColor.rgb *= mix(1.0, (0.86 + 0.28 * vnoise(p * 5.0)) * (0.9 + 0.2 * vnoise(p * 19.0)) * (1.0 - seam * 0.22), close_); }
      }`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(bumpN, 0.0)).xyz);').replace('#include <opaque_fragment>', `
      if (shiny > 0.01) { vec3 v = normalize(vSpot - cameraPosition), r = reflect(v, bumpN); float f = 0.10 + 0.90 * pow(1.0 - max(dot(-v, bumpN), 0.0), 4.0); vec3 sky = r.y > 0.0 ? skyColor(r) : uHaze * 0.45; outgoingLight = mix(outgoingLight, sky, shiny * f) + vec3(1.0, 0.88, 0.66) * pow(max(dot(r, uSun), 0.0), 600.0) * shiny * 5.0; }
      #include <opaque_fragment>`);
  };
  const houseMat = (own) => { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = paintHouse(own); return m; };
  function shapesOf(t, f) {
    for (let q = 0; q < t.list.length; q += 2) {
      const [d, unit, close] = sources[t.list[q]], at = t.list[q + 1], h = d[at] / 10, [r] = readShape(d, at + 1, unit);
      if (close && PADS.some(([x, z, s]) => { for (let k = 0; k < r[0].length; k += 2) if (Math.hypot(r[0][k] - x, r[0][k + 1] - z) < s + 14) return true; return false; })) continue;   // keep the targets free
      f(r, h, close, q >> 1);
    }
  }
  const makeSolid = (t) => { if (t.solid) return; t.solid = true; shapesOf(t, (r, h) => addSolid(map, poly(r[0], 0, h, r.slice(1)))); };
  function makeMesh(t) {
    const pl = pile();
    shapesOf(t, (r, h, close, n) => {
      const tall = h > 45, w = n % 5, k = n % 3, low = tall ? glass[1] : wallLow[w], high = tall ? glass[0] : wallHigh[w]; pl.house(h, n * 7 + Math.abs(Math.round(r[0][0])));
      for (const g of r) for (let q = 0; q < g.length; q += 2) {
        pl.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, h, low, high);
      }
      pl.top(r, h, tall ? glass[2] : h < 10.5 ? tiled[k] : roof[k]);        // small houses have orange tiles, big ones grey zinc
    });
    const q = pieces.get(Math.floor(t.x / TILE) * 1000 + Math.floor(t.z / TILE)); t.mesh = pl.mesh(houseMat(q ? q.uni : none)); t.mesh.castShadow = true;
  }

  // ---------- the trees: 155 000 of them, in squares of 500 m ----------
  const TT = DATA.treeTile, spots = bytes(DATA.trees), woods = []; { let at = 0; const h = DATA.treeHeads; for (let i = 0; i < h.length; i += 3) { woods.push({ i: h[i], j: h[i + 1], n: h[i + 2], at, x: (h[i] + 0.5) * TT, z: (h[i + 1] + 0.5) * TT, near: null, far: null }); at += h[i + 2]; } }
  const paintGeo = (g, hex) => { const n = g.attributes.position.count, k = []; c.set(hex); for (let i = 0; i < n; i++) k.push(c.r, c.g, c.b); if (g.index) g = g.toNonIndexed(); const m = []; for (let i = 0; i < g.attributes.position.count; i++) m.push(k[0], k[1], k[2]); g.setAttribute('color', new THREE.Float32BufferAttribute(m, 3)); g.computeVertexNormals(); return g; };
  // a tree close to you is made of little pictures of branches. Far away it's just a round shape with spots.
  function leafyTree(cards, size) {
    const pos = [], nor = [], uv = [], col = []; let q = 9; const R = () => (q = q * 16807 % 2147483647) / 2147483647, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Euler();
    const put = (x, y, z, n, s, t, k) => { pos.push(x, y, z); nor.push(n.x, n.y, n.z); uv.push(s, t); col.push(k[0], k[1], k[2]); };
    for (let i = 0; i < cards; i++) {
      const h = 1 - 2 * (i + 0.5) / cards, r = Math.sqrt(1 - h * h), g = i * 2.39996, n = new THREE.Vector3(Math.cos(g) * r, h, Math.sin(g) * r), k = 0.72 + R() * 0.12, X = n.x * 3.7 * k, Y = 8 + n.y * 4.0 * k, Z = n.z * 3.7 * k;
      e.set(Math.asin(-n.y) + (R() - 0.5) * 0.9, Math.atan2(n.x, n.z) + (R() - 0.5) * 0.9, R() * 6.28, 'YXZ'); a.set(1, 0, 0).applyEuler(e); b.set(0, 1, 0).applyEuler(e); const w = size * (0.85 + R() * 0.3), shade = (0.42 + 0.58 * (n.y * 0.5 + 0.5)) * (0.86 + R() * 0.28), c3 = [shade, shade, shade];
      const at = (s, t) => { v.set(X, Y, Z).addScaledVector(a, s * w).addScaledVector(b, t * w); const o = new THREE.Vector3(v.x / 3.7, (v.y - 8) / 4 + 0.25, v.z / 3.7).normalize(); put(v.x, v.y, v.z, o, s * 0.5 + 0.5, t * 0.5 + 0.5, c3); };
      at(-1, -1); at(1, -1); at(1, 1); at(-1, -1); at(1, 1); at(-1, 1);
    }
    const bark = [0.2, 0.13, 0.09]; for (let i = 0; i < 5; i++) { const A = i / 5 * 6.283, B = (i + 1) / 5 * 6.283, p = (t, y, r) => put(Math.cos(t) * r, y, Math.sin(t) * r, new THREE.Vector3(Math.cos(t), 0.2, Math.sin(t)), 0.5, 0.5, bark); p(A, 0, 0.42); p(A, 6.5, 0.25); p(B, 6.5, 0.25); p(A, 0, 0.42); p(B, 6.5, 0.25); p(B, 0, 0.42); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
  }
  const nearTree = leafyTree(46, 1.75), midTree = leafyTree(12, 3.1), farTree = paintGeo(new THREE.OctahedronGeometry(1, 0).scale(4.3, 4.8, 4.3).translate(0, 7.8, 0), '#7d9455');
  { const p = farTree.attributes.position, n = farTree.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i) - 7, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  const leafMat = new THREE.MeshLambertMaterial({ map: HD.leafTexture(), alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide }), treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // light shines through leaves, and both sides of a leaf get the same light
  leafMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };
  treeMat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (instanceMatrix * vec4(position, 1.0)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSpot; ${HD.NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.35 + 0.9 * vnoise(vSpot.xz * 1.3 + vSpot.y);'); };
  const GREENS = ['#a3b578', '#8a9f62', '#b9bf85', '#97aa70', '#7f955f'].map((h) => new THREE.Color(h)), ob = new THREE.Object3D();
  function makeTrees(w) {
    const m = new THREE.InstancedMesh(farTree, treeMat, w.n);
    for (let q = 0; q < w.n; q++) { const a = spots[(w.at + q) * 2], b = spots[(w.at + q) * 2 + 1], s = 0.7 + ((a * 7 + b * 13) % 10) * 0.055; ob.position.set(w.i * TT + a * 2 + 1, 0, w.j * TT + b * 2 + 1); ob.rotation.y = a + b; ob.scale.set(s * (0.86 + (a * 5 % 9) * 0.045), s * (0.88 + (b * 7 % 11) * 0.035), s * (0.86 + (b * 3 % 9) * 0.045)); ob.updateMatrix(); m.setMatrixAt(q, ob.matrix); m.setColorAt(q, GREENS[(a * 3 + b) % 5]); }
    m.computeBoundingSphere(); m.receiveShadow = true; map.group.add(m); w.mesh = m; w.level = -1;
  }

  // Build what is close, hide or throw away what is far. "all" = do everything now (while loading).
  const done = { x: 1e9, z: 1e9 };
  map.stream = (p, all) => {
    streamPhotos(p);
    let work = all ? 1e9 : 1, best = null, bd = 1e9;
    for (const t of tiles.values()) {
      const d = far2(t.x, t.z, p) - TILE * 0.7;
      if (t.mesh) { t.mesh.visible = d < SEE * near_; if (d > SEE + 1500) { map.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); t.mesh = null; } }
      else if (d < SEE * near_) { if (all) makeMesh(t); else if (d < bd) { bd = d; best = t; } }
    }
    if (best && work-- > 0) makeMesh(best);
    if (!all && Math.hypot(p.x - done.x, p.z - done.z) < 40) return;
    done.x = p.x; done.z = p.z;
    let made = 0;
    for (const w of woods) {
      const d = far2(w.x, w.z, p);
      if (d < SEE_TREES * near_) { if (!w.mesh) { if (!all && made > 5) { done.x = 1e9; continue; } made++; makeTrees(w); } w.mesh.visible = true; const level = d < 480 ? 0 : d < 1050 ? 1 : 2; if (level !== w.level) { w.level = level; w.mesh.geometry = [nearTree, midTree, farTree][level]; w.mesh.material = level < 2 ? leafMat : treeMat; w.mesh.castShadow = level < 2; } }
      else if (w.mesh) { w.mesh.visible = false; if (d > SEE_TREES + 1500) { map.group.remove(w.mesh); w.mesh.dispose(); w.mesh = null; } }
    }
  };
  const solidAt = (x, z) => { const t = tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)); if (t && !t.solid) makeSolid(t); };
  map.floor = (x, z) => { solidAt(x - 90, z - 90); solidAt(x + 90, z - 90); solidAt(x - 90, z + 90); solidAt(x + 90, z + 90); return { y: 0, water: wet(x, z) }; };

  // ---------- the famous models ----------
  function model(m, x, z, turn) {
    const pts = numbers(m.points), g = new THREE.BufferGeometry(), col = new Uint8Array(pts.length); let i = 0; for (const [k, n] of m.parts) { c.setRGB(...k); for (let q = 0; q < n; q++) { col[i++] = c.r * 255; col[i++] = c.g * 255; col[i++] = c.b * 255; } }
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pts, (v) => v * m.unit), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true)); g.computeVertexNormals();
    const o = new THREE.Mesh(g, buildingMat); o.castShadow = o.receiveShadow = true; o.position.set(x, 0, z); o.rotation.y = turn; map.group.add(o); return o;
  }
  model(SD.LANDMARKS.eiffel, 0, 0, 0);
  // the tower's shape, so you can't fly through the metal: how far the legs reach at each height (outside and inside)
  const OUT = [[0, 62.5], [10, 57], [20, 52], [30, 47], [40, 42.6], [50, 37.6], [66, 31.3], [80, 26.7], [95, 22.7], [110, 19.2], [126, 16.2], [140, 13.8], [170, 10.5], [200, 8.5], [240, 6.8], [276, 6], [290, 3.8], [330, 0.5]];
  const IN = [[0, 44], [10, 40.4], [20, 36.9], [30, 32.2], [40, 28], [57, 24], [80, 18.2], [110, 12.1], [126, 8], [140, 0], [330, 0]];
  const read = (t, y) => { let i = 1; while (i < t.length - 1 && t[i][0] < y) i++; const [a, b] = [t[i - 1], t[i]]; return U.lerp(a[1], b[1], U.clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); };
  map.bump = (p) => {
    const y = p.y + 1, ax = Math.abs(p.x), az = Math.abs(p.z); if (y > 330 || ax > 64 || az > 64) return null;
    const o = read(OUT, y) + 0.8, n = read(IN, y) - 0.8; if (ax >= o || az >= o || (n > 0 && (ax <= n || az <= n))) return null;
    const ways = [{ x: Math.sign(p.x) || 1, z: 0, push: o - ax }, { x: 0, z: Math.sign(p.z) || 1, push: o - az }];
    if (n > 0) ways.push({ x: -Math.sign(p.x), z: 0, push: ax - n }, { x: 0, z: -Math.sign(p.z), push: az - n });
    const w = ways.sort((q, r) => q.push - r.push)[0]; w.push += 0.02; return w;
  };
  const floor = (w, hole, y0, y1) => { const e = (w - hole) / 2, m = (w + hole) / 4; for (const s of [-1, 1]) { box(s * m, 0, e, w, y0, y1); box(0, s * m, hole, e, y0, y1); } };
  floor(70, 26, 54, 60); floor(40, 11, 112, 118); box(0, 0, 17, 17, 273, 279);                   // the three platforms (the first two have a hole in the middle!)
  map.spot = (p) => (Math.abs(p.x) < 36 && Math.abs(p.z) < 36 && p.y > 50 ? { title: 'On the Eiffel Tower!', name: 'Landing on the Eiffel Tower', points: SD.S.towerLanding } : null);

  const turned = (o, x, z) => [o.x + x * Math.cos(o.turn) + z * Math.sin(o.turn), o.z - x * Math.sin(o.turn) + z * Math.cos(o.turn)];
  const slab = (o, x0, x1, z0, z1, y0, y1) => poly([...turned(o, x0, z0), ...turned(o, x1, z0), ...turned(o, x1, z1), ...turned(o, x0, z1)], y0, y1);
  // the Arc de Triomphe: two legs and a roof
  const ARC = { x: 1230, z: -1175, turn: 0.296 }; model(SD.LANDMARKS.arc, ARC.x, ARC.z, ARC.turn); slab(ARC, -23, -7.3, -12, 12, 0, 49); slab(ARC, 7.3, 23, -12, 12, 0, 49); slab(ARC, -23, 23, -12, 12, 29.5, 49.5);
  // Notre-Dame: the long roof and two towers
  const [nx, nz] = DATA.places['Cathédrale Notre-Dame de Paris'], ND = { x: nx, z: nz, turn: Math.atan2(-0.309, -0.951) }; model(SD.LANDMARKS.notredame, ND.x, ND.z, ND.turn); slab(ND, -19, 19, -58, 41, 0, 31); slab(ND, -21, -7, 41, 61, 0, 65); slab(ND, 7, 21, 41, 61, 0, 65); slab(ND, -7, 7, 41, 61, 0, 42);
  // domes, and the glass pyramid of the Louvre
  const dome = (x, z, y, r, wall, top, drum) => {
    add(new THREE.CylinderGeometry(r, r, drum, 16), wall, x, y + drum / 2, z); add(new THREE.SphereGeometry(r * 1.04, 16, 8, 0, 7, 0, Math.PI / 2).scale(1, 1.25, 1), top, x, y + drum, z);
    add(new THREE.CylinderGeometry(r * 0.16, r * 0.2, r * 0.5, 8), wall, x, y + drum + r * 1.5, z); add(new THREE.ConeGeometry(r * 0.17, r * 0.8, 8), top, x, y + drum + r * 2.1, z);
    addSolid(map, { kind: 'cyl', x, z, r, y0: 0, y1: y + drum + r });
  };
  const at = (n) => DATA.places[n], [sx, sz] = at('Basilique du Sacré-Cœur'), [ix, iz] = at('Église du Dôme'), [px, pz] = at('Panthéon'), [lx, lz] = at('Pyramide du Louvre');
  dome(sx, sz, 27, 11, '#fbf7ee', '#fffdf6', 18); for (const [a, b] of [[17, 0], [-17, 0], [0, 17], [0, -17]]) dome(sx + a, sz + b, 27, 5, '#fbf7ee', '#fffdf6', 7);
  dome(ix, iz, 27, 13.5, '#efe3c8', '#e8b93a', 24); dome(px, pz, 25, 12, '#ece2cc', '#aebbc4', 22);
  const pyramid = add(new THREE.ConeGeometry(25, 21.6, 4), new THREE.MeshLambertMaterial({ color: '#bfe6f5', transparent: true, opacity: 0.8 }), lx, 10.8, lz); pyramid.rotation.y = 0.2 + Math.PI / 4;

  // ---------- on the river: the real bridges, and boats ----------
  const stone = rgb('#d8cdb6'), side = rgb('#a3977f'), decks = new Map();
  each(numbers(DATA.bridges), (r) => {
    const g = r[0]; let x = 0, z = 0; for (let q = 0; q < g.length; q += 2) { x += g[q]; z += g[q + 1]; } const id = Math.floor(x / g.length * 2 / TILE) * 1000 + Math.floor(z / g.length * 2 / TILE); if (!decks.has(id)) decks.set(id, pile()); const d = decks.get(id);
    d.house(1.5, 5); for (let q = 0; q < g.length; q += 2) d.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, 1.5, side, side); d.top(r, 1.5, stone); poly(g, -1, 1.5);
  });
  for (const [id, d] of decks) d.mesh(houseMat(pieces.has(id) ? pieces.get(id).uni : none));
  DATA.boats.forEach(([x, z, turn], i) => {
    const s = { x, z, turn }; add(new THREE.BoxGeometry(9, 4, 44), ['#ffffff', '#ff5a4f', '#ffffff', '#2b6cb0', '#f2b200'][i % 5], x, 1.4, z).rotation.y = turn; add(new THREE.BoxGeometry(7, 3, 32), '#a9d8ee', x, 4.6, z).rotation.y = turn; slab(s, -4.5, 4.5, -22, 22, -1, 6.1);
  });

  // ---------- where you land ----------
  target(P.champ, ...PADS[0].slice(0, 2), 0, PADS[0][2]);
  target(P.legs, ...PADS[1].slice(0, 2), 0, PADS[1][2]);
  target(P.top, 0, 0, 332, 26, true);

  // ---------- the little map: the whole city on one picture, it moves with you ----------
  map.drawMap = (size) => {
    const R = 12500, X = 1944, Z = 1944, k = size / (map.half * 2), o = document.createElement('canvas'); o.width = o.height = Math.round(R * 2 * k); const g = o.getContext('2d');
    g.fillStyle = COLORS.street; g.fillRect(0, 0, o.width, o.width);
    const draw = (d, i, unit) => { let n = d[i++]; g.beginPath(); while (n--) { const m = d[i++]; for (let q = 0; q < m; q++, i += 2) g[q ? 'lineTo' : 'moveTo']((d[i] * unit - X + R) * k, (d[i + 1] * unit - Z + R) * k); g.closePath(); } g.fill('evenodd'); return i; };
    for (const l of ['park', 'wood', 'lawn', 'water']) { g.fillStyle = COLORS[l]; const d = flat[l]; for (let i = 0; i < d.length;) i = draw(d, i, UNIT); }
    g.fillStyle = '#8b98a6'; for (const [d, unit] of sources) for (let i = 0; i < d.length;) i = draw(d, i + 1, unit);
    o.at = (v, axis) => (v - (axis ? Z : X) + R) * k; g.fillStyle = '#7a3f22'; g.fillRect(o.at(-62, 0), o.at(-62, 1), 124 * k, 124 * k); return o;
  };
  map.stream({ x: 0, y: 0, z: 0 }, true);
};
