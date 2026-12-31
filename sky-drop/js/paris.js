// ============================================================
//  SKY DROP: PARIS
//  The real streets around the Eiffel Tower. Every block here is where it is in real life!
//  The map comes from js/paris-map.js, the tower from js/landmarks.js.
// ============================================================
SD.buildParis = function ({ map, U, rnd, add, many, mat, box, cyl, poly, target }) {
  const DATA = SD.PARIS_MAP, SIZE = DATA.size, P = Object.fromEntries(SD.PLACES.map((p) => [p.id, p]));
  map.half = 1500; map.fog = [1300, 5200];
  const numbers = (text) => { const b = atob(text), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Int16Array(a.buffer); };

  // ---------- paint the ground: streets, parks, lawns and the river ----------
  const flat = {}; for (const k of ['water', 'park', 'lawn', 'square']) flat[k] = numbers(DATA[k]);
  function paint(size, half, colors) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: size === 1600 }), k = size / (half * 2), at = (v) => (v / 10 + half) * k;
    g.fillStyle = colors.street; g.fillRect(0, 0, size, size);
    for (const name of ['park', 'square', 'lawn', 'water']) {
      const d = flat[name]; g.fillStyle = colors[name]; g.beginPath();
      for (let i = 0; i < d.length;) {
        const n = d[i++]; if (!n) { g.fill('evenodd'); if (name === 'water' && colors.edge) { g.strokeStyle = colors.edge; g.lineWidth = 7 * k; g.stroke(); } g.beginPath(); continue; }
        for (let q = 0; q < n; q++, i += 2) q ? g.lineTo(at(d[i]), at(d[i + 1])) : g.moveTo(at(d[i]), at(d[i + 1]));
        g.closePath();
      }
    }
    return c;
  }
  const COLORS = { street: '#b3afa8', park: '#a5c777', square: '#e6d8b8', lawn: '#6cc24a', water: '#3a9fd0', edge: '#a89f8c' };
  const picture = (size, half) => { const t = new THREE.CanvasTexture(paint(size, half, COLORS)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(0.5 / half, 0.5 / half); t.offset.set(0.5, 0.5); return new THREE.MeshLambertMaterial({ map: t }); };
  // a sharp picture close to the tower, and a bigger one around it with a hole in the middle
  const square = (h) => [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new THREE.Vector2(x, y)), NEAR = 800;
  const ground = (outer, hole, m) => { const s = new THREE.Shape(square(outer)); if (hole) s.holes.push(new THREE.Path(square(hole).reverse())); add(new THREE.ShapeGeometry(s), m, 0, 0, 0).rotation.x = -Math.PI / 2; };
  ground(NEAR, 0, picture(2048, NEAR)); ground(SIZE, NEAR, picture(2048, SIZE)); ground(12000, SIZE, mat(COLORS.street));

  // what is on the ground? 0 = street, 1 = park with trees, 2 = lawn, 3 = water
  const G = 1600, px = paint(G, SIZE, { street: '#000000', park: '#505050', square: '#000000', lawn: '#a0a0a0', water: '#f0f0f0' }).getContext('2d').getImageData(0, 0, G, G).data, kinds = new Uint8Array(G * G);
  for (let i = 0; i < kinds.length; i++) { const v = px[i * 4]; kinds[i] = v > 200 ? 3 : v > 140 && v < 175 ? 2 : v > 65 && v < 95 ? 1 : 0; }
  const kind = (x, z) => { const i = Math.floor((x / SIZE + 1) * G / 2), j = Math.floor((z / SIZE + 1) * G / 2); return i < 0 || j < 0 || i >= G || j >= G ? 0 : kinds[j * G + i]; };
  const wet = (x, z) => kind(x, z) === 3;
  map.floor = (x, z) => ({ y: 0, water: wet(x, z) });

  // ---------- the buildings ----------
  const PADS = [[0, 330, 36], [0, 12, 26]], b = numbers(DATA.buildings), pos = [], col = [], blocks = [], c = new THREE.Color();
  const WALLS = ['#f1e6cf', '#e9dbbd', '#f6eedd', '#e3d3b4', '#efe0c6'], ROOFS = ['#8fa1b0', '#9badba', '#8698a8'], shade = (hex) => { c.set(hex); return [c.r * 255, c.g * 255, c.b * 255]; };
  for (let i = 0, n = 0; i < b.length; n++) {
    const count = b[i++], h = b[i++] / 10, pts = []; for (let q = 0; q < count * 2; q++) pts.push(b[i++] / 10);
    if (PADS.some(([x, z, r]) => { for (let q = 0; q < pts.length; q += 2) if (Math.hypot(pts[q] - x, pts[q + 1] - z) < r + 14) return true; return false; })) continue;   // keep the targets free
    poly(pts, 0, h); blocks.push(pts);
    const tall = h > 45, w = shade(tall ? '#dfe7ec' : WALLS[n % 5]), r = shade(tall ? '#b9c6cf' : ROOFS[n % 3]);
    const put = (x, y, z, k) => { pos.push(x, y, z); col.push(...k); };
    for (let q = 0; q < pts.length; q += 2) {
      const ax = pts[q], az = pts[q + 1], bx = pts[(q + 2) % pts.length], bz = pts[(q + 3) % pts.length];
      put(ax, 0, az, w); put(ax, h, az, w); put(bx, h, bz, w); put(ax, 0, az, w); put(bx, h, bz, w); put(bx, 0, bz, w);
    }
    const v = []; for (let q = 0; q < pts.length; q += 2) v.push(new THREE.Vector2(pts[q], pts[q + 1]));
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) {
      const [A, B, C] = t.map((k) => v[k]), up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) < 0;
      for (const p of up ? [A, B, C] : [A, C, B]) put(p.x, h, p.y, r);
    }
  }
  const mesh = (points, colors) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(points instanceof Float32Array ? points : new Float32Array(points), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(colors), 3, true)); g.computeVertexNormals();
    return add(g, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0);
  };
  mesh(pos, col);

  // further away we don't have the real map, so we fill the city with simple blocks
  const boxes = [];
  for (let x = -3100; x < 3100; x += 108) for (let z = -3100; z < 3100; z += 92) {
    const east = (x + z) * Math.SQRT1_2, north = (x - z) * Math.SQRT1_2;
    if (Math.hypot(x, z) > 3150 || (Math.abs(east) < 1530 && Math.abs(north) < 1270) || Math.hypot(x - 1230, z + 1178) < 190) continue;
    if ([[0, 0], [50, 42], [-50, 42], [50, -42], [-50, -42]].some(([a, d]) => kind(x + a, z + d))) continue;
    const h = 15 + rnd() * 9; boxes.push({ x, y: h / 2, z, sx: 78 + rnd() * 14, sy: h, sz: 64 + rnd() * 14, color: ['#ffffff', '#f4efe6', '#e9e6e0'][Math.floor(rnd() * 3)] });
    box(x, z, boxes[boxes.length - 1].sx, boxes[boxes.length - 1].sz, 0, h);
  }
  const unit = new THREE.BoxGeometry(1, 1, 1), uc = []; for (let i = 0; i < 24; i++) { c.set(i >= 8 && i < 12 ? '#93a5b3' : '#efe2c8'); uc.push(c.r, c.g, c.b); }
  unit.setAttribute('color', new THREE.Float32BufferAttribute(uc, 3)); many(unit, boxes, true);

  // ---------- the famous models ----------
  function model(m, x, z, turn) {
    const colors = []; for (const [k, n] of m.parts) { c.setRGB(...k); for (let i = 0; i < n; i++) colors.push(c.r * 255, c.g * 255, c.b * 255); }
    const o = mesh(Float32Array.from(numbers(m.points), (v) => v * m.unit), colors); o.position.set(x, 0, z); o.rotation.y = turn; return o;
  }
  model(SD.LANDMARKS.eiffel, 0, 0, 0);
  // the tower's shape, so you can't fly through the metal: how far the legs reach at each height (outside and inside)
  const OUT = [[0, 62.5], [10, 57], [20, 52], [30, 47], [40, 42.6], [50, 37.6], [66, 31.3], [80, 26.7], [95, 22.7], [110, 19.2], [126, 16.2], [140, 13.8], [170, 10.5], [200, 8.5], [240, 6.8], [276, 6], [290, 3.8], [330, 0.5]];
  const IN = [[0, 44], [10, 40.4], [20, 36.9], [30, 32.2], [40, 28], [57, 24], [80, 18.2], [110, 12.1], [126, 8], [140, 0], [330, 0]];
  const read = (t, y) => { let i = 1; while (i < t.length - 1 && t[i][0] < y) i++; const [a, b2] = [t[i - 1], t[i]]; return U.lerp(a[1], b2[1], U.clamp((y - a[0]) / (b2[0] - a[0]), 0, 1)); };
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

  // the Arc de Triomphe: two legs and a roof
  const ARC = { x: 1230, z: -1178, turn: 0.296 }, turned = (o, x, z) => [o.x + x * Math.cos(o.turn) + z * Math.sin(o.turn), o.z - x * Math.sin(o.turn) + z * Math.cos(o.turn)];
  const slab = (o, x0, x1, z0, z1, y0, y1) => poly([...turned(o, x0, z0), ...turned(o, x1, z0), ...turned(o, x1, z1), ...turned(o, x0, z1)], y0, y1);
  model(SD.LANDMARKS.arc, ARC.x, ARC.z, ARC.turn); slab(ARC, -23, -7.3, -12, 12, 0, 49); slab(ARC, 7.3, 23, -12, 12, 0, 49); slab(ARC, -23, 23, -12, 12, 29.5, 49.5);

  // ---------- on the river: bridges and boats ----------
  // look in every direction and find the shortest way across the water
  function across(x, z, gap) {
    let best = { len: 1e9 };
    for (let a = 0; a < Math.PI; a += 0.05) {
      const reach = (s) => { let last = 0; for (let d = 0; d < 330 && d - last < gap; d += 3) if (wet(x + Math.sin(a) * d * s, z + Math.cos(a) * d * s)) last = d; return last; };
      const f = reach(1), k = reach(-1); if (f + k < best.len) best = { len: f + k, turn: a, x: x + Math.sin(a) * (f - k) / 2, z: z + Math.cos(a) * (f - k) / 2 };
    }
    return best;
  }
  for (const [x, z, w] of [[-6, -270, 35], [453, -235, 12], [787, -42, 40], [-571, -150, 25], [1390, 20, 36]]) {     // Iéna, Debilly, Alma, Bir-Hakeim, Invalides
    const o = across(x, z, 45); if (o.len > 320 || o.len < 30) continue;
    const len = o.len + 26, m = add(new THREE.BoxGeometry(w, 1.6, len), '#d8cdb6', o.x, 0.7, o.z); m.rotation.y = o.turn; slab(o, -w / 2, w / 2, -len / 2, len / 2, -1, 1.5);
    for (const s of [-1, 1]) { const [rx, rz] = turned(o, s * (w / 2 - 0.4), 0); add(new THREE.BoxGeometry(0.8, 2.6, len), '#b7ab92', rx, 1.3, rz).rotation.y = o.turn; }
  }
  for (const [x, z, k] of [[-190, -262, '#ffffff'], [190, -268, '#ff5a4f'], [330, -262, '#ffffff'], [620, -160, '#2b6cb0']]) {
    const o = across(x, z, 6); if (!(o.len > 40 && o.len < 320)) continue;
    const s = { x: o.x, z: o.z, turn: o.turn + Math.PI / 2 };
    add(new THREE.BoxGeometry(11, 4, 52), k, s.x, 1.4, s.z).rotation.y = s.turn; add(new THREE.BoxGeometry(8.5, 3, 40), '#a9d8ee', s.x, 4.6, s.z).rotation.y = s.turn; slab(s, -5.5, 5.5, -26, 26, -1, 6.1);
  }

  // ---------- trees in the parks ----------
  const tops = [], sticks = [], hidden = (x, z) => map.colliders.some((q) => Math.abs(x - q.x) < q.w + 4 && Math.abs(z - q.z) < q.d + 4);
  for (let i = 0; i < 26000 && tops.length < 1300; i++) {
    const r = Math.sqrt(rnd()) * 1500, a = rnd() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (kind(x, z) !== 1 || (Math.abs(x) < 85 && Math.abs(z) < 85) || hidden(x, z)) continue;
    const s = 0.8 + rnd() * 0.5; sticks.push({ x, y: 2.4 * s, z, sx: s, sy: s, sz: s, color: '#7a5533' }); tops.push({ x, y: 8 * s, z, sx: s * 4.4, sy: s * 4.8, sz: s * 4.4, color: rnd() < 0.5 ? '#3f8f3f' : '#4fa347' });
  }
  many(new THREE.CylinderGeometry(0.45, 0.6, 5, 5), sticks); many(new THREE.IcosahedronGeometry(1, 0), tops);

  // ---------- where you land ----------
  target(P.champ, ...PADS[0].slice(0, 2), 0, PADS[0][2]);
  target(P.legs, ...PADS[1].slice(0, 2), 0, PADS[1][2]);
  target(P.top, 0, 0, 332, 26, true);

  map.drawMap = (size) => {
    const o = paint(size, map.half, { ...COLORS, edge: null }), g = o.getContext('2d'), k = size / (map.half * 2), at = (v) => (v + map.half) * k;
    g.fillStyle = '#8b98a6'; for (const p of blocks) { g.beginPath(); for (let q = 0; q < p.length; q += 2) g.lineTo(at(p[q]), at(p[q + 1])); g.fill(); }
    g.fillStyle = '#7a3f22'; g.fillRect(at(-62), at(-62), 124 * k, 124 * k); return o;
  };
};
