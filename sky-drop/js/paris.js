// ============================================================
//  SKY DROP: PARIS
//  The whole real city! Every street, park, bridge and tree comes from a real map.
//  The map is in js/paris-map.js, the famous models are in js/landmarks.js.
//  Paris is huge, so we only build the neighbourhoods close to you, while you fly.
// ============================================================
SD.buildParis = function ({ map, U, rnd, add, mat, box, poly, target, addSolid }) {
  const DATA = SD.PARIS_MAP, P = Object.fromEntries(SD.PLACES.map((p) => [p.id, p])), UNIT = DATA.unit;
  map.half = 1500; map.follow = true; map.fog = [1500, 5600];
  const SEE = 5700, SEE_LAWNS = 3600, SEE_TREES = 2300;          // how far away we draw things (meters)
  const bytes = (text) => { const b = atob(text), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const numbers = (text) => new Int16Array(bytes(text).buffer);
  const c = new THREE.Color(), rgb = (hex, k = 1) => { c.set(hex); return [c.r * 255 * k, c.g * 255 * k, c.b * 255 * k]; };
  let near_ = 1;                                                  // smaller = draw less far (for slow computers)
  map.quality = (k) => { near_ = k; map.fog[1] = 5600 * k; map.fog[0] = 1500 * k; };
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
    const pos = [], col = [], nor = [];
    let tall = 0; const put = (x, y, z, k, a, b, e) => { pos.push(x, y, z); col.push(k[0], k[1], k[2], tall); nor.push(a * 127, b * 127, e * 127, 0); };
    return {
      height(h) { tall = Math.min(255, Math.round(h)); },            // the window painter wants to know how tall each wall is
      wall(ax, az, bx, bz, y0, y1, low, high) {
        let nx = bz - az, nz = ax - bx; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        put(ax, y0, az, low, nx, 0, nz); put(ax, y1, az, high, nx, 0, nz); put(bx, y1, bz, high, nx, 0, nz); put(ax, y0, az, low, nx, 0, nz); put(bx, y1, bz, high, nx, 0, nz); put(bx, y0, bz, low, nx, 0, nz);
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
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true));
        const o = new THREE.Mesh(g, m); map.group.add(o); return o;
      },
      get size() { return pos.length; },
    };
  }

  // ---------- the ground, painted in layers: street, stone, water, parks, woods, squares, lawns ----------
  const COLORS = { street: '#b3afa8', quay: '#a59c8a', water: '#3a9fd0', park: '#a5c777', wood: '#6fa552', square: '#e2d5b6', lawn: '#6cc24a' };
  const [WE, EA, SO, NO] = DATA.edges, Q = Math.SQRT1_2, base = add(new THREE.CircleGeometry(26000, 40), mat('#a9c284'), 0, 0, 0); base.rotation.x = -Math.PI / 2; base.renderOrder = -21;
  const city = add(new THREE.PlaneGeometry(EA - WE, NO - SO), new THREE.MeshLambertMaterial({ color: COLORS.street, depthTest: false, depthWrite: false }), (EA + WE + NO + SO) / 2 * Q, 0, (EA + WE - NO - SO) / 2 * Q); city.rotation.set(-Math.PI / 2, 0, -Math.PI / 4); city.renderOrder = -20;
  // how far is the edge of the map, and which way is back?
  map.edge = (p) => {
    const e = (p.x + p.z) * Q, n = (p.x - p.z) * Q, [d, a, b] = [[e - WE, 1, 0], [EA - e, -1, 0], [n - SO, 0, 1], [NO - n, 0, -1]].sort((q, r) => q[0] - r[0])[0];
    return { d, x: (a + b) * Q, z: (a - b) * Q };
  };
  // the ground is always behind everything, so each layer is simply painted over the one before
  const layerMat = new THREE.MeshLambertMaterial({ vertexColors: true, depthTest: false, depthWrite: false });
  const flat = Object.fromEntries(['quay', 'water', 'park', 'wood', 'square', 'lawn'].map((k) => [k, numbers(DATA[k])]));
  const each = (d, f) => { for (let i = 0; i < d.length;) { const [r, j] = readShape(d, i, UNIT); i = j; f(r); } };
  const waters = [];
  ['quay', 'park', 'wood', 'water'].forEach((k, n) => {
    const pl = pile(), col = rgb(COLORS[k]);
    each(flat[k], (r) => { pl.top(r, 0, col); if (k === 'water') { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < r[0].length; q += 2) { x0 = Math.min(x0, r[0][q]); x1 = Math.max(x1, r[0][q]); z0 = Math.min(z0, r[0][q + 1]); z1 = Math.max(z1, r[0][q + 1]); } waters.push({ r, x0, x1, z0, z1 }); } });
    pl.mesh(layerMat).renderOrder = -19 + n;
  });
  const LAWN = 1500, lawns = new Map();
  ['square', 'lawn'].forEach((k) => { const col = rgb(COLORS[k]); each(flat[k], (r) => { const i = Math.floor(r[0][0] / LAWN), j = Math.floor(r[0][1] / LAWN), id = i + ',' + j; if (!lawns.has(id)) lawns.set(id, { x: (i + 0.5) * LAWN, z: (j + 0.5) * LAWN, pl: pile() }); lawns.get(id).pl.top(r, 0, col); }); });
  for (const l of lawns.values()) { l.mesh = l.pl.mesh(layerMat); l.mesh.renderOrder = -10; l.pl = null; }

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
  // The window painter: a tiny program for the graphics card that draws windows, balconies, shops and
  // grey-blue roof edges on every wall. This way 40 000 blocks get windows without any extra shapes!
  const houseMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  houseMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying vec3 vSide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vSide = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying vec3 vSide;').replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vSide.y) < 0.5) {
        float high = vColor.a * 255.0, y = vSpot.y, along = dot(vSpot.xz, normalize(vec2(-vSide.z, vSide.x)));
        bool tower = high > 45.0, slate = high > 11.5 && !tower && y > high - 4.4;
        vec2 size = tower ? vec2(3.6, 3.4) : slate ? vec2(3.0, 4.4) : vec2(3.0, 3.1);
        vec2 g = vec2(along, slate ? y - high + 4.4 : y - 3.9) / size, w = fwidth(g) + 0.0001, f = fract(g);
        vec2 half_ = tower ? vec2(0.42, 0.36) : slate ? vec2(0.17, 0.26) : vec2(0.2, 0.33);
        vec2 e = smoothstep(half_ + w, half_ - w, abs(f - 0.5));
        float blur = clamp(max(w.x, w.y) * 1.6 - 0.25, 0.0, 1.0), pane = mix(e.x * e.y, half_.x * half_.y * 4.0, blur);
        vec3 paint = slate ? vec3(0.20, 0.25, 0.31) : diffuseColor.rgb, window_ = tower ? vec3(0.16, 0.26, 0.36) : slate ? vec3(0.62, 0.66, 0.68) : vec3(0.10, 0.13, 0.17);
        if (!slate && !tower && y < 3.6) { pane = mix(smoothstep(0.42 + w.x, 0.42 - w.x, abs(f.x - 0.5)) * step(0.4, y) * step(y, 3.0), 0.55, blur); window_ = vec3(0.13, 0.12, 0.12); }   // shops
        else if (!slate && !tower) paint *= 1.0 - 0.45 * (1.0 - blur) * smoothstep(0.10 + w.y, 0.10 - w.y, f.y);                                     // balconies
        diffuseColor.rgb = mix(paint, window_, pane * 0.85);
      }`);
  };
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
      const tall = h > 45, w = n % 5, k = n % 3, low = tall ? glass[1] : wallLow[w], high = tall ? glass[0] : wallHigh[w]; pl.height(h);
      for (const g of r) for (let q = 0; q < g.length; q += 2) {
        pl.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, h, low, high);
      }
      pl.top(r, h, tall ? glass[2] : h < 10.5 ? tiled[k] : roof[k]);        // small houses have orange tiles, big ones grey zinc
    });
    t.mesh = pl.mesh(houseMat);
  }

  // ---------- the trees: 155 000 of them, in squares of 500 m ----------
  const TT = DATA.treeTile, spots = bytes(DATA.trees), woods = []; { let at = 0; const h = DATA.treeHeads; for (let i = 0; i < h.length; i += 3) { woods.push({ i: h[i], j: h[i + 1], n: h[i + 2], at, x: (h[i] + 0.5) * TT, z: (h[i + 1] + 0.5) * TT, near: null, far: null }); at += h[i + 2]; } }
  const paintGeo = (g, hex) => { const n = g.attributes.position.count, k = []; c.set(hex); for (let i = 0; i < n; i++) k.push(c.r, c.g, c.b); g = g.toNonIndexed(); const m = []; for (let i = 0; i < g.attributes.position.count; i++) m.push(k[0], k[1], k[2]); g.setAttribute('color', new THREE.Float32BufferAttribute(m, 3)); g.computeVertexNormals(); return g; };
  const joinGeo = (list) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) o.setAttribute(k, new THREE.Float32BufferAttribute(list.flatMap((g) => Array.from(g.attributes[k].array)), 3)); return o; };
  const farTree = paintGeo(new THREE.OctahedronGeometry(1, 0).scale(4.6, 5, 4.6).translate(0, 8, 0), '#ffffff'), nearTree = joinGeo([paintGeo(new THREE.IcosahedronGeometry(1, 0).scale(4.4, 4.8, 4.4).translate(0, 8, 0), '#ffffff'), paintGeo(new THREE.CylinderGeometry(0.45, 0.6, 5, 4, 1, true).translate(0, 2.4, 0), '#c98a4a')]);
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true }), GREENS = ['#3f8f3f', '#4fa347', '#47993f'].map((h) => new THREE.Color(h)), ob = new THREE.Object3D();
  function makeTrees(w) {
    const m = new THREE.InstancedMesh(farTree, treeMat, w.n);
    for (let q = 0; q < w.n; q++) { const a = spots[(w.at + q) * 2], b = spots[(w.at + q) * 2 + 1], s = 0.7 + ((a * 7 + b * 13) % 10) * 0.055; ob.position.set(w.i * TT + a * 2 + 1, 0, w.j * TT + b * 2 + 1); ob.rotation.y = a + b; ob.scale.setScalar(s); ob.updateMatrix(); m.setMatrixAt(q, ob.matrix); m.setColorAt(q, GREENS[(a + b) % 3]); }
    m.computeBoundingSphere(); map.group.add(m); w.mesh = m;
  }

  // Build what is close, hide or throw away what is far. "all" = do everything now (while loading).
  const done = { x: 1e9, z: 1e9 };
  map.stream = (p, all) => {
    let work = all ? 1e9 : 1, best = null, bd = 1e9;
    for (const t of tiles.values()) {
      const d = far2(t.x, t.z, p) - TILE * 0.7;
      if (t.mesh) { t.mesh.visible = d < SEE * near_; if (d > SEE + 1500) { map.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = null; } }
      else if (d < SEE * near_) { if (all) makeMesh(t); else if (d < bd) { bd = d; best = t; } }
    }
    if (best && work-- > 0) makeMesh(best);
    if (!all && Math.hypot(p.x - done.x, p.z - done.z) < 40) return;
    done.x = p.x; done.z = p.z;
    for (const l of lawns.values()) l.mesh.visible = far2(l.x, l.z, p) < SEE_LAWNS * near_ + LAWN * 0.7;
    let made = 0;
    for (const w of woods) {
      const d = far2(w.x, w.z, p);
      if (d < SEE_TREES * near_) { if (!w.mesh) { if (!all && made > 5) { done.x = 1e9; continue; } made++; makeTrees(w); } w.mesh.visible = true; w.mesh.geometry = d < 750 ? nearTree : farTree; }
      else if (w.mesh) { w.mesh.visible = false; if (d > SEE_TREES + 1500) { map.group.remove(w.mesh); w.mesh.dispose(); w.mesh = null; } }
    }
  };
  const solidAt = (x, z) => { const t = tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)); if (t && !t.solid) makeSolid(t); };
  map.floor = (x, z) => { solidAt(x - 90, z - 90); solidAt(x + 90, z - 90); solidAt(x - 90, z + 90); solidAt(x + 90, z + 90); return { y: 0, water: wet(x, z) }; };

  // ---------- the famous models ----------
  function model(m, x, z, turn) {
    const pts = numbers(m.points), g = new THREE.BufferGeometry(), col = new Uint8Array(pts.length); let i = 0; for (const [k, n] of m.parts) { c.setRGB(...k); for (let q = 0; q < n; q++) { col[i++] = c.r * 255; col[i++] = c.g * 255; col[i++] = c.b * 255; } }
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pts, (v) => v * m.unit), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true)); g.computeVertexNormals();
    const o = new THREE.Mesh(g, buildingMat); o.position.set(x, 0, z); o.rotation.y = turn; map.group.add(o); return o;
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
  const decks = pile(), stone = rgb('#d8cdb6'), side = rgb('#a3977f');
  each(numbers(DATA.bridges), (r) => { const g = r[0]; for (let q = 0; q < g.length; q += 2) decks.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, 1.5, side, side); decks.top(r, 1.5, stone); poly(g, -1, 1.5); });
  decks.mesh(buildingMat);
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
