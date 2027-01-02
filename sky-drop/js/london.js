// ============================================================
//  SKY DROP: LONDON (first version, with simple colors)
//  Every house has its real shape, from a real map. The map is in js/london-map.js.
//  The Gherkin stands in the middle, at 0,0. x = east, z = south.
//  London is only built when you choose a jump there, and only the part close to you.
// ============================================================
SD.buildLondon = function ({ map, U, add, mat, box, poly, target, addSolid }) {
  const DATA = SD.LONDON_MAP, UNIT = DATA.unit, P = SD.PLACES.filter((p) => p.map === 'london'), S = DATA.spots;
  const { FLOOR, around, under } = SD.HD;
  map.half = 1500; map.follow = true; map.fog = [1500, 5600];
  const SEE = 5700, SEE_LANES = 2300, SEE_TREES = 2100;          // how far away we draw things (meters)
  const PADS = P.filter((p) => !p.y).map((p) => [p.x, p.z, p.r]);
  const COLORS = { street: '#bdb8ae', park: '#9cc273', wood: '#6a9f50', square: '#d9cdb4', lawn: '#7fbf5a', water: '#4f8ea6', road: '#8f9096', big: '#85868d' };
  let near_ = 1; map.quality = (k) => { near_ = k; map.fog[1] = Math.max(4600, 5600 * k); };
  for (const p of P) target(p, p.x, p.z, p.y || 0, p.r, !!p.y);

  // ---------- how far is the edge of the map, and which way is back? ----------
  const [WE, EA, NO, SO] = DATA.edges;
  map.edge = (p) => { const [d, x, z] = [[p.x - WE, 1, 0], [EA - p.x, -1, 0], [p.z - NO, 0, 1], [SO - p.z, 0, -1]].sort((a, b) => a[0] - b[0])[0]; return { d, x, z }; };

  map.open = () => {
    const bytes = (text) => { const b = atob(text), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }, numbers = (text) => new Int16Array(bytes(text).buffer);
    const c = new THREE.Color(), rgb = (hex, k = 1) => { c.set(hex); return [c.r * 255 * k, c.g * 255 * k, c.b * 255 * k]; }, far2 = (x, z, p) => Math.hypot(x - p.x, z - p.z);

    // ---------- a pile of triangles that becomes one 3D object ----------
    const flatPoints = (r) => { const o = []; for (let q = 0; q < r.length; q += 2) o.push(new THREE.Vector2(r[q], r[q + 1])); return o; };
    function pile() {
      const pos = [], col = [], nor = [], put = (x, y, z, k, a, b, e) => { pos.push(x, y, z); col.push(k[0], k[1], k[2], 255); nor.push(a * 127, b * 127, e * 127, 0); };
      const tri = (A, B, C, k) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-6) return; x /= l; y /= l; z /= l; for (const p of [A, B, C]) put(p[0], p[1], p[2], k, x, y, z); };
      return {
        tri,
        wall(ax, az, bx, bz, y0, ya, yb, low, high) { let nx = bz - az, nz = ax - bx; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; put(ax, y0, az, low, nx, 0, nz); put(ax, ya, az, high, nx, 0, nz); put(bx, yb, bz, high, nx, 0, nz); put(ax, y0, az, low, nx, 0, nz); put(bx, yb, bz, high, nx, 0, nz); put(bx, y0, bz, low, nx, 0, nz); },
        // a flat piece. ys = the height of every corner (for slanted roofs)
        top(rings, y, k, ys, down) {
          const v = rings.map(flatPoints), all = v.flat(); let n = 0; for (const p of all) p.h = ys ? ys[n++] : y;
          for (const [a, b, e] of THREE.ShapeUtils.triangulateShape(v[0], v.slice(1))) { const A = all[a], B = all[b], E = all[e]; if (!A || !B || !E) continue; const up = (B.x - A.x) * (E.y - A.y) - (B.y - A.y) * (E.x - A.x) < 0; const t = (up !== !!down ? [A, B, E] : [A, E, B]).map((p) => [p.x, p.h, p.y]); tri(...t, k); }
        },
        line(d, i, n, w, k) {      // a street: a strip of w meters wide
          for (let q = 0; q < n - 1; q++) { const ax = d[i + q * 2] * UNIT, az = d[i + q * 2 + 1] * UNIT, bx = d[i + q * 2 + 2] * UNIT, bz = d[i + q * 2 + 3] * UNIT, l = Math.hypot(bx - ax, bz - az) || 1, x = (bx - ax) / l * w / 2, z = (bz - az) / l * w / 2, e = 0.6; for (const [u, o] of [[ax - x * e + z, az - z * e - x], [ax - x * e - z, az - z * e + x], [bx + x * e - z, bz + z * e + x], [ax - x * e + z, az - z * e - x], [bx + x * e - z, bz + z * e + x], [bx + x * e + z, bz + z * e - x]]) put(u, 0, o, k, 0, 1, 0); }
        },
        mesh(m, shadow) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true));
          const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = !!shadow; map.group.add(o); return o;
        },
        get size() { return pos.length; },
      };
    }

    // ---------- the ground, painted in layers: stone, parks, streets, water ----------
    const base = add(around(WE, EA, NO, SO), mat('#a8b98c'), 0, 0, 0); base.rotation.x = -Math.PI / 2; base.renderOrder = under(-21); Object.assign(base.material, FLOOR);
    const city = add(new THREE.PlaneGeometry(EA - WE, SO - NO, 20, 20), new THREE.MeshLambertMaterial({ color: COLORS.street, ...FLOOR }), (EA + WE) / 2, 0, (NO + SO) / 2); city.rotation.x = -Math.PI / 2; city.renderOrder = under(-20); city.receiveShadow = true;
    const layerMat = new THREE.MeshLambertMaterial({ vertexColors: true, ...FLOOR }), flat = Object.fromEntries(['park', 'wood', 'square', 'lawn', 'water'].map((k) => [k, numbers(DATA[k])]));
    const each = (d, f) => { for (let i = 0; i < d.length;) { const rings = []; let n = d[i++]; while (n--) { const k = d[i++], r = new Array(k * 2); for (let q = 0; q < k * 2; q++) r[q] = d[i++] * UNIT; rings.push(r); } f(rings); } };
    const waters = [];
    ['park', 'wood', 'square', 'lawn', 'water'].forEach((k, n) => {
      const pl = pile(), col = rgb(COLORS[k]);
      each(flat[k], (r) => { pl.top(r, 0, col); if (k === 'water') { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = 0; q < r[0].length; q += 2) { x0 = Math.min(x0, r[0][q]); x1 = Math.max(x1, r[0][q]); z0 = Math.min(z0, r[0][q + 1]); z1 = Math.max(z1, r[0][q + 1]); } waters.push({ r, x0, x1, z0, z1 }); } });
      pl.mesh(layerMat).renderOrder = under(k === 'water' ? -12 : -19 + n);
    });
    // is this spot water? We paint small squares of the map (1 km each) and look at the color
    const wetTiles = new Map(), WT = 1000, WN = 250;
    function wet(x, z) {
      const i = Math.floor(x / WT), j = Math.floor(z / WT), id = i * 1000 + j; let t = wetTiles.get(id);
      if (t === undefined) {
        const list = waters.filter((w) => w.x1 > i * WT && w.x0 < (i + 1) * WT && w.z1 > j * WT && w.z0 < (j + 1) * WT); t = null;
        if (list.length) {
          const k = document.createElement('canvas'); k.width = k.height = WN; const g = k.getContext('2d', { willReadFrequently: true }), s = WN / WT; g.fillStyle = '#fff';
          for (const w of list) { g.beginPath(); for (const r of w.r) { for (let q = 0; q < r.length; q += 2) g[q ? 'lineTo' : 'moveTo']((r[q] - i * WT) * s, (r[q + 1] - j * WT) * s); g.closePath(); } g.fill('evenodd'); }
          const px = g.getImageData(0, 0, WN, WN).data; t = new Uint8Array(WN * WN); for (let q = 0; q < t.length; q++) t[q] = px[q * 4 + 3] > 127 ? 1 : 0;
        }
        wetTiles.set(id, t);
      }
      return !!t && t[Math.min(WN - 1, Math.floor((z - j * WT) / WT * WN)) * WN + Math.min(WN - 1, Math.floor((x - i * WT) / WT * WN))] === 1;
    }

    // ---------- the houses and the streets, sorted into squares of 1 km ----------
    const TILE = 1000, tiles = new Map(), houses = numbers(DATA.houses), roads = { big: numbers(DATA.roads), small: numbers(DATA.lanes) };
    const tileAt = (x, z) => { const a = Math.floor(x / TILE), b = Math.floor(z / TILE), id = a * 1000 + b; let t = tiles.get(id); if (!t) tiles.set(id, t = { x: (a + 0.5) * TILE, z: (b + 0.5) * TILE, list: [], big: [], small: [], solid: false, mesh: null }); return t; };
    for (let i = 0; i < houses.length;) { const at = i, three = (houses[i] & 3) === 1 ? 3 : 2; tileAt(houses[i + 6] * UNIT, houses[i + 7] * UNIT).list.push(at); let n = houses[i + 4]; i += 5; while (n--) i += houses[i] * three + 1; }
    for (const k of ['big', 'small']) { const d = roads[k]; for (let i = 0; i < d.length;) { tileAt(d[i + 2] * UNIT, d[i + 3] * UNIT)[k].push(i); i += 2 + d[i + 1] * 2; } }
    const WALLS = ['#b58f70', '#a87c62', '#cbb594', '#ddd2bd', '#b9a48a', '#c6beb2', '#9d7059'], GLASS = ['#a5bccb', '#8eaabd', '#bccad2', '#96a9b4', '#7f9cb0'], ROOFS = ['#8b9299', '#7c858d', '#99958e', '#8f7466', '#a09c96'];
    const high = WALLS.map((h) => rgb(h)), low = WALLS.map((h) => rgb(h, 0.6)), shiny = GLASS.map((h) => rgb(h)), shinyLow = GLASS.map((h) => rgb(h, 0.62)), roof = ROOFS.map((h) => rgb(h)), aged = [rgb('#d6c7a4'), rgb('#d6c7a4', 0.65), rgb('#8d949a')], houseMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // read one house: kind 0 = flat roof, 1 = every corner has its own height, 2 = a point, 3 = a dome
    function house(i) {
      const kind = houses[i] & 3, h = { kind, old: houses[i] & 4, glass: houses[i] & 8, color: houses[i] >> 4, y1: houses[i + 1] / 10, y0: houses[i + 2] / 10, tip: houses[i + 3] / 10, rings: [], ys: kind === 1 ? [] : null, n: i }; let n = houses[i + 4]; i += 5;
      while (n--) { const k = houses[i++], r = []; for (let q = 0; q < k; q++) { r.push(houses[i++] * UNIT, houses[i++] * UNIT); if (kind === 1) h.ys.push(houses[i++] / 10); } h.rings.push(r); } return h;
    }
    const inTheWay = (r) => PADS.some(([x, z, s]) => { for (let k = 0; k < r.length; k += 2) if (Math.hypot(r[k] - x, r[k + 1] - z) < s + 6) return true; return false; });      // keep the targets free
    const middleOf = (r) => { let x = 0, z = 0; for (let q = 0; q < r.length; q += 2) { x += r[q]; z += r[q + 1]; } return [x / r.length * 2, z / r.length * 2]; }, shrink = (r, [x, z], k) => r.map((v, q) => (q % 2 ? z + (v - z) * k : x + (v - x) * k));
    const SHARD = { x: -433, z: 1104 };
    const makeSolid = (t) => {
      if (t.solid) return; t.solid = true;
      for (const at of t.list) {
        const h = house(at), r = h.rings[0]; if (inTheWay(r)) continue; const m = middleOf(r), give = (k, y0, y1) => addSolid(map, poly(k === 1 ? r : shrink(r, m, k), y0, y1, k === 1 ? h.rings.slice(1) : [])), y0 = h.y0 > 2 ? h.y0 : -1;
        if (h.kind > 1 && h.tip > 5) { give(1, y0, h.y1 - h.tip + 0.5); for (const f of [0.25, 0.5, 0.75]) give(h.kind === 2 ? 1 - f + 0.1 : Math.sqrt(1 - f * f), h.y1 - h.tip, h.y1 - h.tip * (1 - f)); }
        else if (h.kind === 1) { const top = h.ys.reduce((a, b) => a + b, 0) / h.ys.length, steep = Math.max(...h.ys) - Math.min(...h.ys); if (Math.hypot(m[0] - SHARD.x, m[1] - SHARD.z) < 42 && steep > 60) continue; give(1, y0, top); }
        else give(1, y0, h.y1 - h.tip / 2);
      }
    };
    function makeMesh(t) {
      const pl = pile(), walls = (r, y0, ys, a, b) => { for (let q = 0, n = r.length; q < n; q += 2) pl.wall(r[q], r[q + 1], r[(q + 2) % n], r[(q + 3) % n], y0, typeof ys === 'number' ? ys : ys[q / 2], typeof ys === 'number' ? ys : ys[(q / 2 + 1) % (n / 2)], a, b); };
      for (const at of t.list) {
        const h = house(at), r = h.rings[0]; if (inTheWay(r)) continue; const tall = h.glass, n = h.color, w = h.old ? aged[0] : (tall ? shiny : high)[n % (tall ? 5 : 7)], lo = h.y0 > 6 ? w : h.old ? aged[1] : (tall ? shinyLow : low)[n % (tall ? 5 : 7)], top = h.old ? aged[2] : tall ? shiny[(n + 2) % 5] : roof[n % 5];
        if (h.kind === 1) { let i = 0; for (const g of h.rings) { walls(g, h.y0, h.ys.slice(i, i + g.length / 2), lo, w); i += g.length / 2; } pl.top(h.rings, 0, top, h.ys); }
        else if (h.kind) {
          const m = middleOf(r), e = h.y1 - h.tip, steps = h.kind === 2 ? [[1, 0], [0, 1]] : [[1, 0], [0.92, 0.38], [0.71, 0.71], [0.38, 0.92], [0, 1]]; if (e > h.y0 + 0.1) walls(r, h.y0, e, lo, w);
          for (let s = 1; s < steps.length; s++) { const A = shrink(r, m, steps[s - 1][0]), B = shrink(r, m, steps[s][0]), ya = e + h.tip * steps[s - 1][1], yb = e + h.tip * steps[s][1]; for (let q = 0; q < r.length; q += 2) { const o = (q + 2) % r.length; pl.tri([A[q], ya, A[q + 1]], [B[q], yb, B[q + 1]], [A[o], ya, A[o + 1]], top); if (steps[s][0]) pl.tri([A[o], ya, A[o + 1]], [B[q], yb, B[q + 1]], [B[o], yb, B[o + 1]], top); } }
        } else { for (const g of h.rings) walls(g, h.y0, h.y1, lo, w); pl.top(h.rings, h.y1, top); }
        if (h.y0 > 2) pl.top(h.rings, h.y0, lo, null, true);
      }
      t.mesh = pl.mesh(houseMat, true); const k = pile(), col = rgb(COLORS.big); for (const i of t.big) k.line(roads.big, i + 2, roads.big[i + 1], roads.big[i] / 10, col); t.road = k.mesh(layerMat); t.road.renderOrder = under(-14);
    }
    const makeLanes = (t) => { const k = pile(), col = rgb(COLORS.road); for (const i of t.small) k.line(roads.small, i + 2, roads.small[i + 1], roads.small[i] / 10, col); t.lane = k.mesh(layerMat); t.lane.renderOrder = under(-15); };
    const lose = (t, ...names) => { for (const k of names) if (t[k]) { map.group.remove(t[k]); t[k].geometry.dispose(); t[k] = null; } };

    // ---------- trees, in squares of 500 m ----------
    const TT = DATA.treeTile, spots = bytes(DATA.trees), woods = []; { let at = 0; const h = DATA.treeHeads; for (let i = 0; i < h.length; i += 3) { woods.push({ i: h[i], j: h[i + 1], n: h[i + 2], at, x: (h[i] + 0.5) * TT, z: (h[i + 1] + 0.5) * TT, mesh: null }); at += h[i + 2]; } }
    const paint = (g, hex) => { c.set(hex); g = g.toNonIndexed(); const n = g.attributes.position.count, k = []; for (let i = 0; i < n; i++) k.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); g.computeVertexNormals(); return g; }, join = (list) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) o.setAttribute(k, new THREE.Float32BufferAttribute(list.flatMap((g) => Array.from(g.attributes[k].array)), 3)); return o; };
    const farTree = paint(new THREE.OctahedronGeometry(1, 0).scale(4, 4.6, 4).translate(0, 7.4, 0), '#ffffff'), nearTree = join([paint(new THREE.IcosahedronGeometry(1, 0).scale(3.6, 4.2, 3.6).translate(0, 7.4, 0), '#ffffff'), paint(new THREE.CylinderGeometry(0.3, 0.42, 4.4, 5, 1, true).translate(0, 2.2, 0), '#b98a5e')]);
    const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true }), GREENS = ['#5f8f45', '#6d9c4e', '#557f3f', '#7ba556'].map((h) => new THREE.Color(h)), ob = new THREE.Object3D();
    const treeSpot = (w, q) => { const a = spots[(w.at + q) * 2], b = spots[(w.at + q) * 2 + 1]; return { x: w.i * TT + a * 2 + 1, z: w.j * TT + b * 2 + 1, s: 0.7 + ((a * 7 + b * 13) % 10) * 0.055, a, b }; }, noTree = (x, z) => PADS.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + 7);
    function makeTrees(w) {
      const m = new THREE.InstancedMesh(farTree, treeMat, w.n); for (let q = 0; q < w.n; q++) { const t = treeSpot(w, q); ob.position.set(t.x, 0, t.z); ob.rotation.y = t.a + t.b; ob.scale.setScalar(noTree(t.x, t.z) ? 0 : t.s); ob.updateMatrix(); m.setMatrixAt(q, ob.matrix); m.setColorAt(q, GREENS[(t.a * 3 + t.b) % 4]); }
      m.computeBoundingSphere(); m.receiveShadow = true; map.group.add(m); w.mesh = m;
    }
    const woodAt = new Map(woods.map((w) => [w.i * 1000 + w.j, w]));
    map.tree = (p) => {            // is there a tree here? Then it catches you!
      if (p.y > 13) return null; const I = Math.floor(p.x / TT), J = Math.floor(p.z / TT);
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const w = woodAt.get(i * 1000 + j); if (!w || p.x < i * TT - 4 || p.x > (i + 1) * TT + 4 || p.z < j * TT - 4 || p.z > (j + 1) * TT + 4) continue; for (let q = 0; q < w.n; q++) { const t = treeSpot(w, q), d = Math.hypot(p.x - t.x, p.z - t.z); if (d < 3.1 * t.s && p.y < 11 * t.s && p.y > 3.4 * t.s && !noTree(t.x, t.z)) return { x: t.x, z: t.z, y: 0, hang: 7 * t.s, r: 3.1 * t.s, color: '#5f8f45', meshes: w.mesh ? [[w.mesh, q]] : [] }; } }
      return null;
    };

    // ---------- build what is close, hide or throw away what is far. "all" = do everything now ----------
    const done = { x: 1e9, z: 1e9 };
    map.stream = (p, all) => {
      let best = null, bd = 1e9;
      for (const t of tiles.values()) {
        const d = far2(t.x, t.z, p) - TILE * 0.7, see = d < SEE * near_, lanes = d < SEE_LANES * near_; if (t.mesh) { t.mesh.visible = t.road.visible = see; } if (t.lane) t.lane.visible = lanes; if (d > SEE + 1500) lose(t, 'mesh', 'road', 'lane');
        if ((see && !t.mesh) || (lanes && !t.lane)) { if (all) { if (!t.mesh) makeMesh(t); if (lanes && !t.lane) makeLanes(t); } else if (d < bd) { bd = d; best = t; } }
      }
      if (best) { if (!best.mesh) makeMesh(best); else makeLanes(best); }
      if (!all && Math.hypot(p.x - done.x, p.z - done.z) < 40) return; done.x = p.x; done.z = p.z; let made = 0;
      for (const w of woods) {
        const d = far2(w.x, w.z, p); if (d < SEE_TREES * near_) { if (!w.mesh) { if (!all && made > 5) { done.x = 1e9; continue; } made++; makeTrees(w); } w.mesh.visible = true; const close = d < 620; w.mesh.geometry = close ? nearTree : farTree; w.mesh.castShadow = close; }
        else if (w.mesh) { w.mesh.visible = false; if (d > SEE_TREES + 1500) { map.group.remove(w.mesh); w.mesh.dispose(); w.mesh = null; } }
      }
    };
    const solidAt = (x, z) => { const t = tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)); if (t && !t.solid) makeSolid(t); };
    map.floor = (x, z) => { solidAt(x - 90, z - 90); solidAt(x + 90, z - 90); solidAt(x - 90, z + 90); solidAt(x + 90, z + 90); return { y: 0, water: wet(x, z) }; };

    // ---------- the bridges ----------
    { const pl = pile(), deck = rgb('#9b9a98'), side = rgb('#c9c2b4'); each(numbers(DATA.bridges), (r) => { const g = r[0]; for (let q = 0; q < g.length; q += 2) pl.wall(g[q], g[q + 1], g[(q + 2) % g.length], g[(q + 3) % g.length], 0, 1.5, 1.5, side, side); pl.top(r, 1.5, deck); poly(g, -1, 1.5); }); pl.mesh(houseMat); }

    // ---------- THE GHERKIN! It gets wider, and then it closes at the top. Dark stripes turn around it ----------
    const SHAPE = [[0, 24.6], [20, 26.4], [40, 27.6], [62, 28.25], [80, 27.9], [100, 26.5], [120, 23.8], [140, 19.6], [155, 15.2], [165, 11.4], [173, 7.2], [178, 3.2], [180, 0]];
    const wide = (y) => { let i = 1; while (i < SHAPE.length - 1 && SHAPE[i][0] < y) i++; const [a, b] = [SHAPE[i - 1], SHAPE[i]], p = SHAPE[Math.max(0, i - 2)], q = SHAPE[Math.min(SHAPE.length - 1, i + 1)], t = U.clamp((y - a[0]) / (b[0] - a[0]), 0, 1), d = b[0] - a[0], m0 = (b[1] - p[1]) / Math.max(1, b[0] - p[0]) * d, m1 = (q[1] - a[1]) / Math.max(1, q[0] - a[0]) * d; return Math.max(0, (2 * t ** 3 - 3 * t * t + 1) * a[1] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[1] + (t ** 3 - t * t) * m1); };
    {
      const pl = pile(), N = 36, M = 45, bright = [rgb('#a9c9d4'), rgb('#98bccb')], dark = [rgb('#33505f'), rgb('#3d5b6a')], cap = rgb('#2b3c47'), at = (i, j) => { const y = 180 * j / M, a = (i + j / 2) / N * Math.PI * 2, r = wide(y); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const stripe = (k, e) => { const v = (((i + e + j / 2) / N * 6 - (j + 0.5) / M * 2.5) % 1 + 1) % 1; return j > M - 4 ? cap : (v < 0.36 ? dark : bright)[k]; }; pl.tri(at(i, j), at(i + 1, j), at(i, j + 1), stripe(0, 0.5)); pl.tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), stripe(1, 1)); }
      pl.mesh(houseMat, true); for (let j = 0; j < 12; j++) { const y = j * 15; addSolid(map, { kind: 'cyl', x: 0, z: 0, r: Math.max(wide(y), wide(y + 15)) * (j === 11 ? 0.5 : 0.98), y0: y - 1, y1: y + 15 - (j === 11 ? 2 : 0) }); }
      // the white steel net around the glass
      const ln = []; for (let k = 0; k < 18; k++) for (const s of [1, -1]) for (let j = 0; j < M - 2; j++) for (const q of [j, j + 1]) { const y = 180 * q / M, a = (k * 2 + s * q / 2) / N * Math.PI * 2, r = wide(y) + 0.12; ln.push(Math.sin(a) * r, y, Math.cos(a) * r); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ln, 3)); map.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#e9f1f4', transparent: true, opacity: 0.45 })));
    }
    for (let j = 0; j < 20; j++) { const r = 29 * (1 - j / 20) + 1.5; addSolid(map, { kind: 'cyl', x: SHARD.x, z: SHARD.z, r, y0: j * 15 - 1, y1: j * 15 + 15 }); }      // you can't fly through the Shard

    // ---------- Big Ben, St Paul's, Tower Bridge and the White Tower ----------
    const stone = new THREE.MeshLambertMaterial({ vertexColors: true });
    function model(m, x, z, turn, size = 1) {
      const pts = numbers(m.points), g = new THREE.BufferGeometry(), col = new Uint8Array(pts.length); let i = 0; for (const [k, n] of m.parts) { c.setRGB(...k); for (let q = 0; q < n; q++) { col[i++] = c.r * 255; col[i++] = c.g * 255; col[i++] = c.b * 255; } }
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pts, (v) => v * m.unit), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true)); g.computeVertexNormals(); const o = new THREE.Mesh(g, stone); o.castShadow = o.receiveShadow = true; o.position.set(x, 0, z); o.rotation.y = turn; o.scale.setScalar(size); map.group.add(o); return { x, z, turn, size };
    }
    const turned = (o, x, z) => [o.x + (x * Math.cos(o.turn) + z * Math.sin(o.turn)) * o.size, o.z + (-x * Math.sin(o.turn) + z * Math.cos(o.turn)) * o.size], slab = (o, x0, x1, z0, z1, y0, y1) => poly([...turned(o, x0, z0), ...turned(o, x1, z0), ...turned(o, x1, z1), ...turned(o, x0, z1)], y0 * o.size, y1 * o.size);
    const ben = model(DATA.models.ben, S.ben.x, S.ben.z, S.ben.turn); slab(ben, -7, 7, -7, 7, -1, 62); slab(ben, -5, 5, -5, 5, 62, 78); slab(ben, -2, 2, -2, 2, 78, 94);
    const pauls = model(DATA.models.pauls, S.pauls.x, S.pauls.z, S.pauls.turn); slab(pauls, -18, 18, -70, 70, -1, 30); slab(pauls, -46, 46, -14, 14, -1, 30); for (const [r, y] of [[21, 60], [17, 74], [11, 84], [3.5, 102]]) addSolid(map, { kind: 'cyl', x: turned(pauls, 0, S.pauls.dome)[0], z: turned(pauls, 0, S.pauls.dome)[1], r, y0: -1, y1: y });
    const white = model(DATA.models.white, S.white.x, S.white.z, S.white.turn); slab(white, -17, 17, -15, 15, -1, 27);
    const bridge = model(DATA.models.bridge, S.bridge.x, S.bridge.z, S.bridge.turn, S.bridge.size); map.bridge = bridge;
    for (const s of [-1, 1]) slab(bridge, s * S.bridge.tower - 8, s * S.bridge.tower + 8, -9, 9, -1, 52); slab(bridge, -S.bridge.tower, S.bridge.tower, -6, 6, 41, 45.5); slab(bridge, -135, 135, -8, 8, 6, 8.6);

    // ---------- the London Eye: a giant wheel that turns slowly ----------
    const EYE = { x: -2730.2, z: 1232.3, y: 69, r: 65, turn: Math.atan2(-16.6, 128) }, wheel = new THREE.Group(), white_ = mat('#f4f6f8'), steel = mat('#c9d2da'), pod = mat('#a9cfe0'), part = (g, m, x, y, z, home) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; home.add(o); return o; };
    {
      const all = new THREE.Group(); all.position.set(EYE.x, 0, EYE.z); all.rotation.y = EYE.turn; map.group.add(all); wheel.position.y = EYE.y; all.add(wheel);       // the wheel stands in the z-y plane
      for (const x of [-2.6, 2.6]) part(new THREE.TorusGeometry(59.5, 0.55, 6, 64).rotateY(Math.PI / 2), white_, x, 0, 0, wheel); part(new THREE.TorusGeometry(57, 0.4, 6, 64).rotateY(Math.PI / 2), white_, 0, 0, 0, wheel); part(new THREE.CylinderGeometry(1.9, 1.9, 24, 14).rotateZ(Math.PI / 2), white_, 4, 0, 0, wheel);
      const ln = []; for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2; ln.push(i % 2 ? 7 : -7, 0, 0, i % 2 ? 2.6 : -2.6, Math.cos(a) * 59.5, Math.sin(a) * 59.5); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ln, 3)); wheel.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#e6ecf1', transparent: true, opacity: 0.8 })));
      const egg = new THREE.SphereGeometry(1, 12, 8).scale(4, 2, 2), ring = new THREE.TorusGeometry(2.05, 0.14, 5, 14).rotateY(Math.PI / 2); EYE.pods = []; for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, o = new THREE.Group(); o.position.set(0, Math.cos(a) * EYE.r * 0.975, Math.sin(a) * EYE.r * 0.975); wheel.add(o); part(egg, pod, 0, 0, 0, o); part(ring, white_, -1.4, 0, 0, o); part(ring, white_, 1.4, 0, 0, o); EYE.pods.push(o); }
      const leg = (ax, ay, az, bx, by, bz, r, m) => { const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), o = part(new THREE.CylinderGeometry(r * 0.7, r, a.distanceTo(b), 10), m, 0, 0, 0, all); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); };
      for (const s of [-1, 1]) leg(34, 0, s * 20, 14, EYE.y, 0, 1.6, white_); for (const s of [-1, 1]) leg(62, 0, s * 7, 15, EYE.y, 0, 0.25, steel);
    }
    const eyeBump = (p) => { const dx = p.x - EYE.x, dz = p.z - EYE.z, s = Math.sin(EYE.turn), k = Math.cos(EYE.turn), side = dx * k - dz * s, along = dx * s + dz * k, r = Math.hypot(p.y + 1.2 - EYE.y, along); if (Math.abs(side) > 4.4 || r < 55 || r > 67) return null; const q = side < 0 ? -1 : 1; return { x: k * q, z: -s * q, push: 4.5 - Math.abs(side) }; };
    map.bump = eyeBump;
    map.live = (dt) => { wheel.rotation.x += dt * 0.026; for (const o of EYE.pods) o.rotation.x = -wheel.rotation.x; };

    const near = (p, x, z, r, y) => Math.hypot(p.x - x, p.z - z) < r && p.y > y, POINTS = SD.S.towerLanding;
    map.spot = (p) => (near(p, 0, 0, 30, 150) ? { title: 'On the Gherkin!', name: 'Landing on the Gherkin', points: POINTS } : near(p, S.ben.x, S.ben.z, 12, 55) ? { title: 'On Big Ben!', name: 'Landing on Big Ben', points: POINTS } : near(p, S.bridge.x, S.bridge.z, 60, 40) ? { title: 'On top of Tower Bridge!', name: 'Landing on Tower Bridge', points: POINTS } : near(p, SHARD.x, SHARD.z, 30, 200) ? { title: 'On the Shard!', name: 'Landing on the Shard', points: POINTS } : null);

    // ---------- the little map: the whole city on one picture, it moves with you ----------
    map.drawMap = (size) => {
      const R = 11500, X = (WE + EA) / 2, k = size / (map.half * 2), o = document.createElement('canvas'); o.width = o.height = Math.round(R * 2 * k); const g = o.getContext('2d'); g.fillStyle = COLORS.street; g.fillRect(0, 0, o.width, o.width); const sx = (v) => (v - X + R) * k, sz = (v) => (v + R) * k;
      const area = (l) => { g.fillStyle = COLORS[l]; each(flat[l], (r) => { g.beginPath(); for (const e of r) { for (let q = 0; q < e.length; q += 2) g[q ? 'lineTo' : 'moveTo'](sx(e[q]), sz(e[q + 1])); g.closePath(); } g.fill('evenodd'); }); };
      for (const l of ['park', 'wood', 'lawn']) area(l); g.fillStyle = '#9aa3ad'; for (const t of tiles.values()) for (const at of t.list) { const r = house(at).rings[0]; g.beginPath(); for (let q = 0; q < r.length; q += 2) g[q ? 'lineTo' : 'moveTo'](sx(r[q]), sz(r[q + 1])); g.fill(); } area('water');
      g.fillStyle = '#8f8d8a'; each(numbers(DATA.bridges), (r) => { g.beginPath(); for (let q = 0; q < r[0].length; q += 2) g[q ? 'lineTo' : 'moveTo'](sx(r[0][q]), sz(r[0][q + 1])); g.fill(); });
      o.at = (v, axis) => (axis ? sz(v) : sx(v)); g.fillStyle = '#1f6f5c'; g.beginPath(); g.arc(sx(0), sz(0), 45 * k, 0, 7); g.fill(); return o;
    };
  };
};
