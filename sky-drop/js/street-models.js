// ============================================================
//  SKY DROP: THINGS IN THE STREET
//  The shapes of the cars, buses, people, lamps, benches, traffic lights, chimneys and boats.
//  The shapes are simple, but small programs on the graphics card paint the windows,
//  doors, lights and wheels on the cars, so they stay sharp even when you stand next to them.
// ============================================================
SD.StreetModels = function () {
  const HD = SD.HD, V = (n, f) => new THREE.BufferAttribute(new Float32Array(n), f);
  // a basket of triangles. "extra" = 4 numbers for every corner that tell the painter what it is
  function basket() {
    const pos = [], nor = [], ext = [], idx = [];
    const o = {
      point(x, y, z, a, b, c, e) { pos.push(x, y, z); nor.push(a, b, c); ext.push(e[0], e[1], e[2], e[3]); return pos.length / 3 - 1; },
      tri(a, b, c) { idx.push(a, b, c); },
      // a tube through some rings [x, y, z, radius x, radius z]: arms, legs, lamp posts...
      tube(rings, seg, e, caps = 3) {
        const all = rings.map(([x, y, z, rx, rz], q) => { const u = rings[Math.max(0, q - 1)], w = rings[Math.min(rings.length - 1, q + 1)], dy = w[1] - u[1] || 1e-3, up = -(w[3] - u[3]) / dy; const row = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), l = Math.hypot(1, up); row.push(o.point(x + c * rx, y, z + s * (rz === undefined ? rx : rz), c / l, (dy > 0 ? up : -up) / l, s / l, e)); } return row; });
        const rise = rings[rings.length - 1][1] > rings[0][1];
        for (let q = 0; q + 1 < all.length; q++) for (let i = 0; i < seg; i++) { const a = all[q][i], b = all[q][i + 1], c = all[q + 1][i], d = all[q + 1][i + 1]; if (rise) { o.tri(a, c, b); o.tri(b, c, d); } else { o.tri(a, b, c); o.tri(b, d, c); } }
        const lid = (r, y) => { const [x, h, z, rx, rz] = r, m = o.point(x, h, z, 0, y, 0, e); const ring = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2; ring.push(o.point(x + Math.cos(t) * rx, h, z + Math.sin(t) * (rz === undefined ? rx : rz), 0, y, 0, e)); } for (let i = 0; i < seg; i++) y > 0 ? o.tri(m, ring[i + 1], ring[i]) : o.tri(m, ring[i], ring[i + 1]); };
        const [lo, hi] = rise ? [rings[0], rings[rings.length - 1]] : [rings[rings.length - 1], rings[0]]; if (caps & 1) lid(lo, -1); if (caps & 2) lid(hi, 1);
      },
      box(x0, x1, y0, y1, z0, z1, e) {
        const f = (n, ...c) => { const p = c.map((q) => o.point(...q, ...n, e)); o.tri(p[0], p[1], p[2]); o.tri(p[0], p[2], p[3]); };
        f([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); f([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
        f([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
      },
      geometry(name = 'extra', colored) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
        g.setAttribute(colored ? 'color' : name, colored ? new THREE.Float32BufferAttribute(ext.filter((_, i) => i % 4 < 3), 3) : new THREE.Float32BufferAttribute(ext, 4)); return g;
      },
      get size() { return idx.length / 3; },
    };
    return o;
  }

  // ---------- cars ----------
  // "top" is the line you see when you look at a car from the side: [how far from the middle, how high]
  const CARS = {
    hatch: { L: 4.06, W: 1.78, belt: 0.95, base: 0.2, wheel: 0.315, axle: [1.27, -1.25], win: [-1.62, 1.2], seam: [1.02, 0.05, -0.86], screen: [[-1.86, -1.42], [0.28, 1.08]], style: 0,
      top: [[-2.03, 0.55], [-2.0, 0.92], [-1.86, 1.03], [-1.42, 1.41], [-0.75, 1.48], [-0.2, 1.485], [0.28, 1.44], [1.08, 0.99], [1.6, 0.88], [1.9, 0.76], [2.0, 0.62], [2.03, 0.42]] },
    suv: { L: 4.45, W: 1.88, belt: 1.08, base: 0.26, wheel: 0.36, axle: [1.36, -1.32], win: [-1.85, 1.25], seam: [1.06, 0.06, -0.94], screen: [[-2.06, -1.72], [0.36, 1.12]], style: 0,
      top: [[-2.22, 0.62], [-2.2, 1.04], [-2.06, 1.16], [-1.72, 1.58], [-1.0, 1.67], [-0.2, 1.68], [0.36, 1.63], [1.12, 1.13], [1.75, 1.03], [2.08, 0.9], [2.2, 0.7], [2.22, 0.48]] },
    sedan: { L: 4.72, W: 1.84, belt: 0.94, base: 0.19, wheel: 0.33, axle: [1.46, -1.4], win: [-1.5, 1.3], seam: [1.1, 0.08, -0.88], screen: [[-1.82, -1.02], [0.3, 1.2]], style: 0,
      top: [[-2.36, 0.55], [-2.33, 0.93], [-2.2, 1.0], [-1.82, 1.03], [-1.02, 1.4], [-0.5, 1.45], [0.3, 1.42], [1.2, 0.97], [1.85, 0.86], [2.2, 0.73], [2.33, 0.6], [2.36, 0.42]] },
    van: { L: 5.4, W: 2.02, belt: 1.28, base: 0.26, wheel: 0.34, axle: [1.75, -1.6], win: [0.72, 1.95], seam: [1.72, 0.66, -0.75], screen: [[9, 9.1], [1.28, 2.0]], style: 1,
      top: [[-2.7, 0.6], [-2.68, 2.2], [-2.55, 2.34], [-1, 2.38], [0.9, 2.37], [1.28, 2.22], [2.0, 1.3], [2.45, 1.08], [2.64, 0.8], [2.7, 0.46]] },
    bus: { L: 12, W: 2.55, belt: 1.2, base: 0.3, wheel: 0.48, axle: [3.3, -3.0], win: [-5.4, 5.85], seam: [4.9, 0.4, -4.2], screen: [[9, 9.1], [19, 19.1]], style: 2,
      top: [[-6, 2.7], [-5.92, 2.95], [-5.6, 3.05], [-2, 3.07], [2, 3.07], [5.5, 3.05], [5.88, 2.9], [6, 2.6]] },
  };
  const mix = (a, b, t) => a + (b - a) * t;
  function carShape(c, level) {       // level 0 = close to you, 1 = a bit further, 2 = far away
    const b = basket(), zs = []; for (let i = 0; i + 1 < c.top.length; i++) { const [z0] = c.top[i], [z1] = c.top[i + 1], n = level ? 1 : Math.max(1, Math.ceil((z1 - z0) / 0.4)); for (let k = 0; k < n; k++) zs.push(mix(z0, z1, k / n)); } zs.push(c.top[c.top.length - 1][0]);
    const use = level < 2 ? zs : [zs[0], ...c.top.slice(1, -1).map((t) => t[0]).filter((z, i, a) => i % 2 === 0 || i === a.length - 1), zs[zs.length - 1]];
    const topAt = (z) => { let i = 1; while (i < c.top.length - 1 && c.top[i][0] < z) i++; const [a, d] = [c.top[i - 1], c.top[i]]; return mix(a[1], d[1], Math.min(1, Math.max(0, (z - a[0]) / (d[0] - a[0])))); };
    const row = (z) => {
      const T = topAt(z), B = Math.min(c.belt, T - 0.02), h = Math.max(0, T - B), boxy = c.style ? 0.07 : 0.3, w = c.W / 2 * (1 - (c.style === 2 ? 0.04 : 0.15) * Math.pow(Math.abs(z) / (c.L / 2), c.style === 2 ? 24 : 7)), cab = Math.min(1, h / 0.25), r = w * 0.955 - h * boxy;
      const P = level === 2 ? [[w * 0.97, c.base], [w, mix(c.base, B, 0.55)], [w * 0.95, B], [mix(w * 0.7, r - 0.06, cab), T], [0, T + 0.02]]
        : [[w * 0.86, c.base], [w * 0.98, c.base + 0.08], [w, mix(c.base, B, 0.35)], [w * 1.0, mix(c.base, B, 0.72)], [w * 0.985, B - 0.04], [w * 0.955, B], [mix(w * 0.9, w * 0.955 - h * boxy * 0.45, cab), B + h * 0.5], [mix(w * 0.8, r, cab), T - 0.07 * cab], [mix(w * 0.55, r - 0.11, cab), T - 0.005], [0, T + 0.025]];
      const scr = c.screen.some(([p, q]) => z > p - 0.001 && z < q + 0.001) ? 1 : 0, all = [...P.map(([x, y]) => [x, Math.min(y, T + 0.03)]), ...P.slice(0, -1).reverse().map(([x, y]) => [-x, Math.min(y, T + 0.03)])];
      return { z, all, e: [0, B, T, scr] };
    };
    const rows = use.map(row), at = rows.map((r) => r.all.map(([x, y]) => b.point(x, y, r.z, 0, 0, 0, r.e)));
    for (let i = 0; i + 1 < at.length; i++) for (let k = 0; k + 1 < at[0].length; k++) { const a = at[i][k], d = at[i][k + 1], e = at[i + 1][k], f = at[i + 1][k + 1]; b.tri(a, d, e); b.tri(d, f, e); }
    const g0 = b.geometry(); g0.computeVertexNormals(); const n0 = g0.attributes.normal;
    // the flat nose and tail
    for (const [r, s] of [[rows[0], -1], [rows[rows.length - 1], 1]]) { const m = b.point(0, mix(r.e[2], c.base, 0.5), r.z, 0, 0, s, r.e), p = r.all.map(([x, y]) => b.point(x, y, r.z, 0, 0, s, r.e)); for (let k = 0; k < p.length; k++) { const q = p[(k + 1) % p.length]; s > 0 ? b.tri(m, p[k], q) : b.tri(m, q, p[k]); } }
    if (level < 2) for (const z of c.axle) for (const s of [-1, 1]) {
      const n = level ? 9 : 18, x1 = s * (c.W / 2 + 0.005), x0 = s * (c.W / 2 - 0.2), e = [1, 0, 0, 0], rim = [], ring = [], back = [], mid = b.point(x1 - s * 0.03, c.wheel, z, s, 0, 0, e);
      for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, u = Math.cos(t), v = Math.sin(t); ring.push(b.point(x1, c.wheel + u * c.wheel, z + v * c.wheel, s, 0, 0, e)); rim.push(b.point(x1, c.wheel + u * c.wheel, z + v * c.wheel, 0, u, v, e)); back.push(b.point(x0, c.wheel + u * c.wheel, z + v * c.wheel, 0, u, v, e)); }
      for (let i = 0; i < n; i++) if (s > 0) { b.tri(mid, ring[i], ring[i + 1]); b.tri(rim[i], back[i], back[i + 1]); b.tri(rim[i], back[i + 1], rim[i + 1]); } else { b.tri(mid, ring[i + 1], ring[i]); b.tri(rim[i], back[i + 1], back[i]); b.tri(rim[i], rim[i + 1], back[i + 1]); }
    }
    if (c.taxi && level < 2) b.box(-0.32, 0.32, topAt(-0.1), topAt(-0.1) + 0.16, -0.18, 0.0, [3, 0, 0, 0]);
    const g = b.geometry(), n = g.attributes.normal; for (let i = 0; i < n0.count; i++) n.setXYZ(i, n0.getX(i), n0.getY(i), n0.getZ(i));
    return g;
  }
  // the number plates: French ones, like AB-123-CD, but the letters and numbers are random for every car
  const plates = (() => { const c = document.createElement('canvas'); c.width = 1184; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1184, 64); g.fillStyle = '#000'; g.font = 'bold 60px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...'0123456789ABCDEFGHJKLMNPQRSTVWXYZ-'].forEach((k, i) => { g.save(); g.translate(i * 32 + 16, 35); g.scale(0.74, 1); g.fillText(k, 0, 0); g.restore(); }); const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.anisotropy = 4; return { value: t }; })();
  // the painter: it looks where a pixel is on the car, and decides: window? door? light? wheel?
  function carPaint(c) {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uSun: HD.uSun, uHaze: HD.uHaze, uSky: HD.uSky, dim: { value: new THREE.Vector4(c.L / 2, c.W / 2, c.axle[0], c.axle[1]) }, seam: { value: new THREE.Vector4(...c.seam, c.style) }, win: { value: new THREE.Vector4(...c.win, c.wheel, c.base) }, belt: { value: c.belt }, plateMap: plates });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 extra; varying vec4 vE; varying vec3 vC, vCN, vSpot; varying float vPlate;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlate = 0.0;\n#ifdef USE_INSTANCING_COLOR\nvPlate = floor(fract(sin(dot(instanceColor, vec3(917.1, 4211.7, 3331.3))) * 437.585) * 8191.0);\n#endif\nvE = extra; vC = position; vCN = normal; vSpot = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vE; varying vec3 vC, vCN, vSpot; varying float vPlate; uniform sampler2D plateMap; uniform vec4 dim, seam, win; uniform float belt; float shiny = 0.0, clear_ = 0.0; ${HD.NOISE} ${HD.SKYFN}
        float on(float d) { return clamp(0.5 + d / max(fwidth(d), 1e-4), 0.0, 1.0); }                // 1 inside, 0 outside, with a soft edge
        float slab(float v, float a, float b) { return on(v - a) * on(b - v); }`).replace('#include <color_fragment>', `#include <color_fragment>
        vec3 p = vC, n0 = normalize(vCN), paint = diffuseColor.rgb, k = paint; float ax = abs(p.x), side = smoothstep(0.55, 0.7, abs(n0.x)), ends = smoothstep(0.5, 0.65, abs(n0.z)), R = win.z, L = dim.x, W = dim.y; clear_ = 1.0;
        float px = max(fwidth(p.z), fwidth(p.y)), wf = length(vec2(p.z - dim.z, p.y - R)), wr = length(vec2(p.z - dim.w, p.y - R)), wd = min(wf, wr);
        if (vE.x > 2.5) { k = vec3(0.9, 1.0, 0.85) * 1.4; clear_ = 0.0; }
        else if (vE.x > 0.5) {                                                                         // wheels
          vec2 q = wf < wr ? vec2(p.z - dim.z, p.y - R) : vec2(p.z - dim.w, p.y - R); float a = atan(q.y, q.x), r = wd / R, spoke = smoothstep(0.35, 0.55, abs(fract(a / 6.2832 * 5.0) - 0.5) * 2.0 * (0.6 + r));
          k = mix(mix(vec3(0.27), vec3(0.04), spoke * step(0.2, r)), vec3(0.018), smoothstep(0.66, 0.70, r)); clear_ = r < 0.68 ? 0.4 : 0.0;
        } else {
          float B = vE.y, T = vE.z, cab = T - B, glass = 0.0, st = seam.w, light = 0.0; vec3 lamp = vec3(0.0);
          float pillar = 1.0 - slab(p.z, seam.y - 0.05, seam.y + 0.05) * step(st, 0.5) - slab(p.z, seam.z - 0.04, seam.z + 0.04) * step(st, 0.5);
          if (st > 1.5) { pillar = 1.0 - slab(abs(fract(p.z / 1.52) - 0.5), 0.455, 0.6); glass = side * slab(p.y, 1.2, 2.55) * slab(p.z, win.x, win.y) * pillar; glass = max(glass, ends * step(0.0, p.z) * slab(p.y, 1.05, 2.72) * on(W * 0.93 - ax)); glass = max(glass, ends * step(p.z, 0.0) * slab(p.y, 1.75, 2.6) * on(W * 0.8 - ax));
            vec3 mint = vec3(0.16, 0.52, 0.47); k = mix(vec3(0.72, 0.74, 0.73), mint, max(on(p.y - 2.62), on(0.95 - p.y) * on(0.5 + p.z * 0.25 + (p.y - 0.6)))); float sign_ = ends * step(0.0, p.z) * slab(p.y, 2.76, 2.96) * on(0.95 - ax); k = mix(k, vec3(1.0, 0.62, 0.12) * step(0.4, fract(p.x * 4.0)), sign_);
          } else {
            glass = side * on(p.y - B - 0.05) * on(T - 0.10 - p.y) * slab(p.z, win.x, win.y) * pillar * step(0.12, cab);
            glass = max(glass, (1.0 - side) * vE.w * on(W * 0.80 - ax) * on(p.y - B - 0.045) * on((st > 0.5 ? 2.2 : 9.0) - p.y));
          }
          float line = 0.0; for (int i = 0; i < 3; i++) line = max(line, slab(p.z, seam[i] - 0.009, seam[i] + 0.009)); line = max(line, slab(p.y, win.w + 0.16, win.w + 0.175) * slab(p.z, seam.z, seam.x)); line *= side * on(B + 0.03 - p.y) * on(p.y - win.w - 0.16) * clamp(0.03 / px, 0.0, 1.0);
          k *= 1.0 - line * 0.75; float grip = side * slab(p.y, B - 0.17, B - 0.135) * (slab(p.z, seam.y + 0.08, seam.y + 0.25) + slab(p.z, seam.z + 0.08, seam.z + 0.25)); k *= 1.0 - grip * 0.5;
          float low = st > 1.5 ? 0.8 : belt - 0.37, white = step(L - 0.48, p.z) * slab(p.y, low + (W - ax) * 0.06, low + 0.17 - (W - ax) * 0.10) * on(ax - W * 0.50) * (1.0 - glass), red = step(p.z, -L + 0.22) * slab(p.y, belt - 0.25, belt - 0.04) * on(ax - W * 0.58);
          if (st > 0.5) red = step(p.z, -L + 0.12) * slab(p.y, 0.8, 1.35) * on(ax - W + 0.2);
          k = mix(k, mix(vec3(0.10, 0.11, 0.12), vec3(0.95, 0.97, 1.0), smoothstep(0.075, 0.05, abs(fract(ax / 0.19) - 0.5) * 0.19)), white); k = mix(k, vec3(0.42, 0.012, 0.015), red);
          float mouth = step(L - 0.3, p.z) * step(st, 1.5) * max(slab(p.y, low + 0.03, low + 0.12) * on(W * 0.46 - ax), slab(p.y, win.w + 0.09, win.w + 0.19) * on(W * 0.74 - ax)); k = mix(k, vec3(0.55), step(L - 0.3, p.z) * step(st, 1.5) * on(0.05 - length(vec2(p.x, p.y - low - 0.075)))); k = mix(k, vec3(0.02) + 0.03 * step(0.5, fract(p.y * 18.0)), mouth);
          float py = p.z > 0.0 ? win.w + 0.2 : (st > 0.5 ? 0.75 : belt - 0.40), plate = ends * slab(p.y, py, py + 0.11) * on(0.26 - ax); float id_ = floor(vPlate + 0.5), u_ = (p.x * sign(p.z) + 0.205) / 0.41 * 9.0, c_ = clamp(floor(u_), 0.0, 8.0), h_ = h21(vec2(id_ * 0.37 + c_ * 7.3, c_ * 3.1 + 1.7)), ch_ = c_ == 2.0 || c_ == 6.0 ? 33.0 : c_ > 2.5 && c_ < 5.5 ? floor(h_ * 9.999) : 10.0 + floor(h_ * 22.999), gx_ = fwidth(p.x) / 0.41 * 9.0 * 32.0 / 1184.0;
          vec3 ink_ = ax < 0.205 ? textureGrad(plateMap, vec2((ch_ + 0.06 + 0.88 * fract(u_)) * 32.0 / 1184.0, (p.y - py - 0.008) / 0.094), vec2(gx_, 0.0), vec2(0.0, fwidth(p.y) / 0.094)).rgb : vec3(1.0); k = mix(k, mix(vec3(0.85) * ink_, vec3(0.03, 0.10, 0.45), step(0.215, ax)), plate);
          k = mix(k, vec3(0.03), on(win.w + 0.09 - p.y));
          float arch = on(R * 1.17 - wd) * step(W * 0.7, ax); k = mix(k, vec3(0.012), arch); float rr = wd / R; k = mix(k, vec3(0.30), arch * smoothstep(0.68, 0.62, rr) * step(0.1, px * 8.0));     // (far away the wheels are only painted)
          k = mix(k, vec3(0.018, 0.024, 0.03), glass); shiny = glass; clear_ = (1.0 - arch) * (1.0 - mouth);
        }
        diffuseColor.rgb = k;`).replace('#include <opaque_fragment>', `
        { vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz), v = normalize(vSpot - cameraPosition), r = reflect(v, wn); float f = pow(1.0 - max(dot(-v, wn), 0.0), 5.0), s = clear_ * mix(0.05 + 0.75 * f, 0.10 + 0.9 * f, shiny); vec3 sky = mix(uHaze * 0.22, skyColor(r), smoothstep(-0.05, 0.12, r.y));
          outgoingLight = mix(outgoingLight, sky, s) + vec3(1.0, 0.9, 0.72) * pow(max(dot(r, uSun), 0.0), 380.0) * clear_ * 3.5; }
        #include <opaque_fragment>`);
    };
    return m;
  }
  CARS.taxi = { ...CARS.sedan, taxi: true };
  const PAINTS = [['#e8e9ea', 24], ['#c9ccd0', 13], ['#8d9298', 15], ['#4b4f55', 14], ['#15171a', 16], ['#23365c', 7], ['#3c6fa8', 3], ['#a3171c', 4], ['#5b1a20', 1], ['#b9ac93', 2], ['#2f4a3a', 1]], sum = PAINTS.reduce((a, p) => a + p[1], 0);
  let cars_ = 0; const own = (c) => { const q = ++cars_ * 0.618034 % 1; c.r += q * 0.006; c.g += (q * 7 % 1) * 0.006; c.b += (q * 13 % 1) * 0.006; return c; };       // no two cars have exactly the same color: that is how every car gets its own number plate
  const paintColor = (r) => { let q = r * sum; for (const [h, w] of PAINTS) { q -= w; if (q < 0) return own(new THREE.Color(h)); } return own(new THREE.Color('#ffffff')); };
  const cars = {}; for (const [id, c] of Object.entries(CARS)) cars[id] = { ...c, H: Math.max(...c.top.map((t) => t[1])), shapes: [0, 1, 2].map((l) => carShape(c, l)), paint: carPaint(c) };

  // ---------- people ----------
  // ---------- lamps, benches, traffic lights, metro signs, chimneys ----------
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b, 0]; }, IRON = lin('#26332d'), GLOW = lin('#f4ead0'), WOOD = lin('#3f6b4a'), GREY = lin('#6d7275');
  const props = {}, thing = (name, ...makers) => { props[name] = makers.map((f) => { const b = basket(); f(b); return b.geometry('', true); }); };
  thing('lamp', (b) => {          // the green iron lamps of Paris, with a glass lantern on top
    b.tube([[0, 0, 0, 0.24], [0, 0.12, 0, 0.24], [0, 0.16, 0, 0.17], [0, 0.7, 0, 0.15], [0, 0.78, 0, 0.19], [0, 0.86, 0, 0.1], [0, 1.6, 0, 0.075], [0, 1.66, 0, 0.1], [0, 1.72, 0, 0.065], [0, 3.6, 0, 0.045], [0, 3.66, 0, 0.09], [0, 3.72, 0, 0.05], [0, 3.95, 0, 0.13]], 10, IRON, 2);
    b.box(-0.36, 0.36, 3.42, 3.46, -0.022, 0.022, IRON); b.tube([[0, 3.95, 0, 0.15], [0, 4.6, 0, 0.27]], 6, GLOW, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, c = Math.cos(a), s = Math.sin(a); b.tube([[c * 0.155, 3.95, s * 0.155, 0.014], [c * 0.275, 4.6, s * 0.275, 0.014]], 4, IRON, 0); }
    b.tube([[0, 4.6, 0, 0.31], [0, 4.64, 0, 0.31], [0, 4.84, 0, 0.13], [0, 4.9, 0, 0.13], [0, 4.98, 0, 0.05], [0, 5.12, 0, 0.01]], 6, IRON, 1);
  }, (b) => { b.tube([[0, 0, 0, 0.2], [0, 0.8, 0, 0.14], [0, 0.9, 0, 0.07], [0, 3.95, 0, 0.055]], 4, IRON, 0); b.tube([[0, 3.95, 0, 0.15], [0, 4.6, 0, 0.27]], 4, GLOW, 0); b.tube([[0, 4.6, 0, 0.31], [0, 5.0, 0, 0.02]], 4, IRON, 1); });
  thing('bench', (b) => {        // the green double bench you see in every Paris park
    for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) b.box(-1.1, 1.1, 0.42, 0.455, s * (0.1 + i * 0.1) - 0.04, s * (0.1 + i * 0.1) + 0.04, WOOD); for (const y of [0.62, 0.76]) b.box(-1.1, 1.1, y, y + 0.1, s * 0.03 - 0.014, s * 0.03 + 0.014, WOOD); }
    for (const x of [-0.95, 0, 0.95]) { b.box(x - 0.025, x + 0.025, 0.38, 0.42, -0.44, 0.44, IRON); b.box(x - 0.03, x + 0.03, 0, 0.88, -0.03, 0.03, IRON); for (const s of [-1, 1]) b.box(x - 0.025, x + 0.025, 0, 0.4, s * 0.36 - 0.025, s * 0.36 + 0.025, IRON); }
  });
  thing('signal', (b) => {       // a French traffic light: a big one on top, and a small one for the first car
    b.tube([[0, 0, 0, 0.09], [0, 0.5, 0, 0.08], [0, 0.52, 0, 0.055], [0, 3.2, 0, 0.05]], 8, GREY); b.box(-0.17, 0.17, 2.35, 3.3, 0.05, 0.27, lin('#17191b')); b.box(-0.09, 0.09, 1.35, 1.8, 0.05, 0.16, lin('#17191b'));
    [['#2c0807', 3.08], ['#2e1e06', 2.82], ['#07281a', 2.56]].forEach(([h, y], i) => { const k = lin(h); const m = b.point(0, y, 0.285, 0, 0, 1, k), r = []; for (let q = 0; q <= 10; q++) r.push(b.point(Math.sin(q / 10 * 6.283) * 0.1, y + Math.cos(q / 10 * 6.283) * 0.1, 0.285, 0, 0, 1, k)); for (let q = 0; q < 10; q++) b.tri(m, r[q + 1], r[q]); b.tube([[0, y + 0.1, 0.34, 0.13, 0.08], [0, y + 0.115, 0.32, 0.13, 0.08]], 8, lin('#17191b')); });
  });
  // the light for people: red man on top, green man below, and a button. And a short post without car lights
  thing('man', (b) => { b.box(-0.17, 0.17, 2.06, 2.72, 0.05, 0.21, lin('#17191b')); b.box(-0.2, 0.2, 2.72, 2.75, 0.05, 0.3, lin('#17191b')); b.box(-0.16, 0.16, 2.375, 2.4, 0.2, 0.24, lin('#17191b')); b.box(-0.075, 0.075, 0.98, 1.24, 0.05, 0.13, lin('#e0b21c')); b.tube([[0, 1.1, 0.125, 0.03], [0, 1.101, 0.15, 0.03]], 8, lin('#c8d0d4'), 2); });
  thing('pole', (b) => { b.tube([[0, 0, 0, 0.085], [0, 0.5, 0, 0.075], [0, 0.52, 0, 0.055], [0, 2.85, 0, 0.05], [0, 2.9, 0, 0.01]], 8, GREY); });
  thing('chimney', (b) => {      // orange pots on a brick wall: the roofs of Paris are full of them
    b.box(-0.28, 0.28, -0.6, 1.5, -1.5, 1.5, lin('#a08a72')); b.box(-0.34, 0.34, 1.5, 1.62, -1.56, 1.56, lin('#c2b8a6')); const pot = lin('#a9552f'); for (let i = 0; i < 6; i++) { const z = -1.2 + i * 0.48, h = 2.12 + (i * 7 % 3) * 0.12; b.tube([[0, 1.62, z, 0.15], [0, h - 0.1, z, 0.12], [0, h - 0.08, z, 0.15], [0, h, z, 0.145]], 7, pot, 2); }
  }, (b) => { b.box(-0.28, 0.28, -0.6, 1.6, -1.5, 1.5, lin('#a08a72')); b.box(-0.13, 0.13, 1.6, 2.15, -1.3, 1.3, lin('#a9552f')); });
  // More chimneys. Every roof gets other ones, and they all get their own size and color (js/streets.js)
  const POT = lin('#a9552f'), DARK = lin('#4b4a48'), CREAM = lin('#d8cdb6'), BRICK = lin('#8d4a34'), ZINC = lin('#9aa3a8'), pot = (b, x, y, z, h, r, k, n = 7) => b.tube([[x, y, z, r], [x, y + h - 0.1, z, r * 0.8], [x, y + h - 0.08, z, r], [x, y + h, z, r * 0.95]], n, k, 2);
  const stack = (b, w, l, h, k, top = k) => { b.box(-w, w, -0.6, h, -l, l, k); b.box(-w - 0.06, w + 0.06, h, h + 0.12, -l - 0.06, l + 0.06, top); };
  thing('chimneyB', (b) => { stack(b, 0.25, 0.8, 2.1, CREAM, lin('#b9b2a2')); [-0.5, 0, 0.5].forEach((z, i) => pot(b, 0, 2.22, z, [0.5, 0.85, 0.6][i], 0.14, i === 1 ? DARK : POT)); }, (b) => { b.box(-0.25, 0.25, -0.6, 2.2, -0.8, 0.8, CREAM); b.box(-0.11, 0.11, 2.2, 2.8, -0.6, 0.6, POT); });      // plaster, three pots
  thing('chimneyC', (b) => { stack(b, 0.34, 0.5, 3.0, BRICK, CREAM); pot(b, 0, 3.12, -0.24, 0.7, 0.16, POT); pot(b, 0, 3.12, 0.24, 0.45, 0.16, POT); b.tube([[0.3, 2.2, 0.56, 0.02], [0.3, 5.0, 0.56, 0.015]], 4, DARK); for (let i = 0; i < 5; i++) b.box(0.29, 0.31, 4.0 + i * 0.2, 4.02 + i * 0.2, 0.56 - 0.5 + i * 0.06, 0.56 + 0.5 - i * 0.06, DARK); }, (b) => { b.box(-0.34, 0.34, -0.6, 3.1, -0.5, 0.5, BRICK); b.box(-0.13, 0.13, 3.1, 3.7, -0.38, 0.38, POT); });      // high and red, with an antenna
  thing('chimneyD', (b) => { stack(b, 0.3, 2.4, 1.15, lin('#b7a68b'), lin('#8f8a80')); for (let i = 0; i < 11; i++) pot(b, i % 2 ? 0.1 : -0.1, 1.27, -2.1 + i * 0.42, 0.38 + (i * 5 % 4) * 0.13, 0.12, i % 4 === 2 ? DARK : i % 3 ? POT : lin('#c07a4c'), 6); }, (b) => { b.box(-0.3, 0.3, -0.6, 1.25, -2.4, 2.4, lin('#b7a68b')); b.box(-0.16, 0.16, 1.25, 1.8, -2.2, 2.2, POT); });      // low and very long
  thing('chimneyE', (b) => { stack(b, 0.42, 0.95, 1.5, ZINC, lin('#7d868b')); for (const [x, z, h] of [[-0.15, -0.55, 0.9], [0.15, 0, 1.3], [-0.1, 0.55, 0.8]]) { b.tube([[x, 1.62, z, 0.11], [x, 1.62 + h, z, 0.11]], 8, lin('#b6bdc0')); b.tube([[x, 1.68 + h, z, 0.2], [x, 1.84 + h, z, 0.03]], 8, lin('#8b9498'), 2); } }, (b) => { b.box(-0.42, 0.42, -0.6, 1.6, -0.95, 0.95, ZINC); b.box(-0.12, 0.12, 1.6, 2.7, -0.6, 0.6, lin('#a6adb0')); });      // metal pipes with little hats
  thing('chimneyF', (b) => { stack(b, 0.3, 1.1, 1.75, BRICK, lin('#c2b8a6')); for (const z of [-0.95, -0.32, 0.32, 0.95]) b.box(-0.22, 0.22, 1.87, 2.2, z - 0.07, z + 0.07, BRICK); b.box(-0.42, 0.42, 2.2, 2.28, -1.2, 1.2, ZINC); }, (b) => { b.box(-0.3, 0.3, -0.6, 2.2, -1.1, 1.1, BRICK); b.box(-0.42, 0.42, 2.2, 2.28, -1.2, 1.2, ZINC); });      // brick with a little roof
  thing('party', (b) => { b.box(-0.2, 0.2, -0.5, 0.66, 0, 1, lin('#b09a7c')); b.box(-0.29, 0.29, 0.66, 0.78, 0, 1, lin('#77604e')); });
  thing('skylight', (b) => { b.box(-0.6, 0.6, -0.1, 0.16, -0.9, 0.9, lin('#6f777c')); b.box(-0.5, 0.5, 0.16, 0.18, -0.8, 0.8, lin('#1d2a36')); });      // a window in the roof      // the wall between two houses. It gets longer with the house
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true, color: '#ffffff' });
  {   // the metro sign has words on it
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#1d3b2c'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#c8281e'; g.fillRect(8, 14, 240, 76); g.fillStyle = '#fff'; g.font = 'bold 58px sans-serif'; g.textAlign = 'center'; g.fillText('METRO', 128, 73, 226); g.fillStyle = '#f4ead0'; g.fillRect(0, 118, 128, 10);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const b = basket(), dark = [0.25, 0.03, 0, 0];
    b.tube([[0, 0, 0, 0.28], [0, 0.2, 0, 0.26], [0, 0.9, 0, 0.15], [0, 1.0, 0, 0.18], [0, 1.1, 0, 0.09], [0, 4.1, 0, 0.06]], 8, dark); b.tube([[0, 4.08, 0, 0.1], [0, 4.2, 0, 0.2], [0, 4.35, 0, 0.24], [0, 4.5, 0, 0.2], [0, 4.62, 0, 0.05]], 10, [0.25, 0.03, 0, 0]); b.box(-0.95, 0.95, 3.0, 3.75, -0.085, 0.085, dark);
    for (const s of [1, -1]) { const p = [[-0.95, 3.0, 0, 0.12], [0.95, 3.0, 1, 0.12], [0.95, 3.75, 1, 1], [-0.95, 3.75, 0, 1]].map(([x, y, u, v]) => b.point(x * s, y, s * 0.09, 0, 0, s, [u, v, 0, 0])); b.tri(p[0], p[1], p[2]); b.tri(p[0], p[2], p[3]); }
    const g2 = b.geometry(), e = g2.attributes.extra, uv = V(e.count * 2, 2); for (let i = 0; i < e.count; i++) uv.setXY(i, e.getX(i), e.getY(i)); g2.setAttribute('uv', uv); g2.deleteAttribute('extra'); props.metro = [g2]; props.metroMat = new THREE.MeshLambertMaterial({ map: t });
  }

  // ---------- boats ----------
  // the long glass boats for visitors, and the old barges where people live
  function hull(b, half, len, low, high, color) {
    const N = 14, rows = []; for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, z = t * len / 2, w = half * (1 - Math.pow(Math.max(0, t), 3.2) * 0.96) * (1 - Math.pow(Math.max(0, -t), 9) * 0.35), y = high + Math.pow(Math.max(0, t), 3) * 0.7; rows.push([[-w * 0.95, low, z], [-w, y, z], [w, y, z], [w * 0.95, low, z]]); }
    for (let i = 0; i < N; i++) for (const [q, r, n] of [[0, 1, -1], [3, 2, 1]]) { const p = [rows[i][q], rows[i + 1][q], rows[i + 1][r], rows[i][r]].map((v) => b.point(...v, n, 0, 0.0, color)); if (n > 0) { b.tri(p[0], p[2], p[1]); b.tri(p[0], p[3], p[2]); } else { b.tri(p[0], p[1], p[2]); b.tri(p[0], p[2], p[3]); } }
    { const p = [rows[0][3], rows[0][0], rows[0][1], rows[0][2]].map((v) => b.point(...v, 0, 0, -1, color)); b.tri(p[0], p[1], p[2]); b.tri(p[0], p[2], p[3]); }
    return rows;
  }
  function deck(b, rows, down, color) { for (let i = 0; i + 1 < rows.length; i++) { const p = [rows[i][1], rows[i + 1][1], rows[i + 1][2], rows[i][2]].map(([x, y, z]) => b.point(x * 0.97, y - down, z, 0, 1, 0, color)); b.tri(p[0], p[1], p[2]); b.tri(p[0], p[2], p[3]); } }
  thing('tourBoat', (b) => {
    const r = hull(b, 4.4, 44, 0.02, 1.5, lin('#eef0f0')); deck(b, r, 0.35, lin('#8a8f92')); b.box(-4.42, 4.42, 0.75, 0.95, -21, 10, lin('#c8322a'));
    const glass = lin('#31454f'), white = lin('#f3f4f3'); b.box(-3.7, 3.7, 1.2, 3.3, -17, 12.3, glass); for (let z = -17; z <= 12.6; z += 1.84) { b.box(-3.76, 3.76, 1.2, 3.36, z - 0.06, z + 0.06, white); } b.box(-3.9, 3.9, 3.3, 3.45, -17.4, 13, white);
    for (let z = -15.5; z < 8; z += 1.15) for (const x of [-2.9, -1.0, 1.0, 2.9]) { b.box(x - 0.75, x + 0.75, 3.45, 3.9, z - 0.2, z + 0.2, lin('#e07a1e')); b.box(x - 0.75, x + 0.75, 3.9, 4.3, z - 0.24, z - 0.16, lin('#e07a1e')); }
    for (const s of [-1, 1]) b.box(s * 3.84 - 0.03, s * 3.84 + 0.03, 4.35, 4.42, -17.3, 9, white); for (let z = -17.3; z <= 9; z += 2.6) for (const s of [-1, 1]) b.box(s * 3.84 - 0.03, s * 3.84 + 0.03, 3.45, 4.4, z - 0.03, z + 0.03, white);
    b.box(-1.9, 1.9, 3.45, 5.5, 9.6, 12.2, white); b.box(-1.95, 1.95, 4.3, 5.2, 9.7, 12.26, glass); b.box(-2.1, 2.1, 5.5, 5.62, 9.3, 12.6, white);
  });
  thing('barge', (b) => {
    const r = hull(b, 3.4, 40, 0.02, 1.7, lin('#1b2127')); deck(b, r, 0.12, lin('#8b6a48')); b.box(-3.42, 3.42, 1.5, 1.68, -20, 10, lin('#b8452f'));
    const wall = lin('#e6dfcd'), glass = lin('#26363f'); b.box(-2.5, 2.5, 1.5, 2.7, -8, 12, wall); b.box(-2.6, 2.6, 2.7, 2.8, -8.2, 12.2, lin('#5b7a5c')); for (let z = -6.8; z < 11.5; z += 2.1) for (const s of [-1, 1]) b.box(s * 2.5 - 0.03, s * 2.5 + 0.03, 1.85, 2.4, z, z + 1.1, glass);
    b.box(-1.9, 1.9, 1.5, 4.0, -15.5, -11, wall); b.box(-1.95, 1.95, 2.8, 3.6, -15.3, -10.95, glass); b.box(-2.2, 2.2, 4.0, 4.12, -15.9, -10.6, lin('#7a2f22')); for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * 1.6, z = -4 + i * 1.7; b.box(x - 0.3, x + 0.3, 2.8, 3.1, z - 0.3, z + 0.3, lin('#8a4a2c')); b.tube([[x, 3.1, z, 0.34], [x, 3.45, z, 0.42], [x, 3.75, z, 0.2]], 6, lin('#4d7337')); }
  });
  return { cars, paintColor, own, props, propMat };
};
