// ============================================================
//  SKY DROP: THE FRONT OF THE HOUSES
//  A long block is cut into separate houses. Every house gets its own style (old stone, plaster, brick, modern),
//  color, shutters, shops and a front door. Close to you the balconies, ledges and shop covers are real 3D.
//  The graphics card and this file use the same little sums with whole numbers, so the 3D parts always fit on the picture.
//  (The sums for the graphics card are in GLSL below. Change one? Then change the other too!)
// ============================================================
SD.Facade = (function () {
  const im = (a, b) => a - b * Math.floor((a + 0.25) / b);
  // everything about one wall. L20 = how long (in 1/20 meter), H = how high, seed = which house. All sizes come back in real meters, and u goes from the END of the wall to the start
  function read(L20, H, seed) {
    const big_ = H < 2 ? 1 : H < 45 ? 1.15 : 1, len = Math.max(L20 / 20 / big_, 0.1), N = L20 > 483.5 && H > 5 ? Math.floor((L20 + 167.25) / 334) : 1, each = len / N, big = H > 11.5 && H <= 45, out = [];
    for (let li = 0; li < N; li++) {
      const S = im(seed * 7 + li * 11 + im(L20, 97) * 5, 32), C = im(seed * 3 + li * 5 + im(L20, 31), 8), fh = 2.95 + im(S * 5, 8) * 0.07, modern = big && S >= 29, mansard = big && !modern && S !== 20 && S !== 21, roofAt = mansard ? H - 4.4 : H, y0 = big ? 3.9 : 0, n = Math.max(1, Math.floor((roofAt - y0) / fh + 0.5));
      const bays = H < 2.6 ? 0 : Math.floor(each / 3 + 0.4), W = each / Math.max(1, bays), door = bays ? im(S + C, bays) : -1, shops = big && im(S + seed, 5) < 3, at = li * each, q = { li, S, C, n, roofAt, y0, bays, W, at, each, modern, mansard, big, door, doorU: at + (door + 0.5) * W, covers: [], long: [], rails: [], up: (roofAt - y0) / n };
      if (shops) for (let b = 0; b < bays; b++) if (b !== door) { const col = im(S + b * 2 + C, 3); if (col !== 1) q.covers.push({ u: at + (b + 0.5) * W, w: W * 2.5 / 3, k: awning(col, im(S * 3 + b * 7 + C, 6)) }); }
      for (let i = 0; i < n; i++) { const row = rowOf(S, i, n, big), y = y0 + i * q.up; if (modern) { if (S === 30) q.long.push({ y, style: 1 }); } else if (row === 1 || row === 3) q.long.push({ y, style: 0 }); else if (big || i > 0) q.rails.push(y); }
      out.push(q);
    }
    return { big_, len, lots: out };
  }
  const lots = (l) => { const L20 = Math.min(65535, Math.floor(l * 20)); return L20 > 483.5 ? Math.floor((L20 + 167.25) / 334) : 1; };
  const rowOf = (S, i, n, big) => (!big ? 2 : S < 16 ? (i < 0.5 ? 0 : i > n - 1.5 ? 3 : i < 1.5 && S < 12 ? 1 : im(S + i * 3, 2) < 0.5 ? 0 : 2) : im(S + i, 2) < 0.5 ? 0 : 2);
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, COVER = [lin('#a03a3a'), null, lin('#3a5278')], SWIZ = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [1, 0, 2], [0, 2, 1], [2, 1, 0]], awning = (col, k) => SWIZ[k].map((c) => COVER[col][c]);

  const GLSL = `
    float im(float a, float b) { return a - b * floor((a + 0.25) / b); }
    const vec3 PLAS[8] = vec3[8](vec3(0.80, 0.72, 0.56), vec3(0.84, 0.82, 0.77), vec3(0.78, 0.60, 0.42), vec3(0.80, 0.69, 0.44), vec3(0.74, 0.56, 0.47), vec3(0.62, 0.62, 0.60), vec3(0.86, 0.79, 0.64), vec3(0.60, 0.65, 0.67));
    const vec3 STON[8] = vec3[8](vec3(1.06, 1.0, 0.90), vec3(0.96, 0.96, 0.96), vec3(1.12, 1.02, 0.86), vec3(0.86, 0.84, 0.80), vec3(1.14, 1.10, 1.02), vec3(1.00, 0.90, 0.76), vec3(0.92, 0.93, 0.95), vec3(1.04, 0.95, 0.82));
    const vec3 SHUT[6] = vec3[6](vec3(1.0), vec3(1.7, 1.55, 1.5), vec3(0.28, 0.52, 0.36), vec3(0.75, 0.42, 0.26), vec3(0.30, 0.45, 0.78), vec3(0.32, 0.30, 0.30));
    vec3 swiz(vec3 c, float k) { return k < 0.5 ? c : k < 1.5 ? c.gbr : k < 2.5 ? c.brg : k < 3.5 ? c.grb : k < 4.5 ? c.rbg : c.bgr; }`;
  // the picture of a normal house (this is a piece of the shader in js/paris.js)
  const PAINT = `
          float L20 = floor(vInfo.y + 0.5), N = L20 > 483.5 && H > 5.0 ? floor((L20 + 167.25) / 334.0) : 1.0, each_ = len / N, li = clamp(floor(u / each_), 0.0, N - 1.0), lu = clamp(u - li * each_, 0.0, each_ * 0.9999);
          float S = im(seed * 7.0 + li * 11.0 + im(L20, 97.0) * 5.0, 32.0), C = im(seed * 3.0 + li * 5.0 + im(L20, 31.0), 8.0), fh = 2.95 + im(S * 5.0, 8.0) * 0.07, away_ = length(cameraPosition - vSpot);
          bool big = H > 11.5 && H <= 45.0, modern = big && S > 28.5, mansard = big && !modern && abs(S - 20.5) > 0.9, plain = S > 15.5 && S < 21.5, brick = S > 21.5 && S < 25.5;
          float roofAt = mansard ? H - 4.4 : H, ay, sy = 1.0, floor_ = 0.0, row = 2.0, bays = H < 2.6 ? 0.0 : floor(each_ / 3.0 + 0.4), bx = lu / each_ * max(bays, 1.0), b = floor(bx), door_ = im(S + C, max(bays, 1.0)), y0 = big ? 3.9 : 0.0, n = max(1.0, floor((roofAt - y0) / fh + 0.5)), q = clamp((y - y0) / (roofAt - y0), 0.0, 0.9999) * n, i = floor(q), fy = fract(q), col = -1.0; bool shop_ = false, new_ = false;
          if (mansard && y > roofAt) { ay = 16.3 + min(y - roofAt, 4.38); floor_ = 40.0; }
          else if (big && y < 3.9) { if (b == door_) { ay = y; col = 3.0; } else if (im(S + seed, 5.0) < 2.5) { ay = y; col = im(S + b * 2.0 + C, 3.0); shop_ = true; } else { ay = 3.9 + clamp(y / 3.9, 0.004, 0.996) * 3.1; sy = 3.1 / 3.9; } }
          else if (!big && i < 0.5 && b == door_ && bays > 0.5) { ay = fy * 3.86; sy = 3.86 * n / (roofAt - y0); col = 3.0; }
          else { sy = n * 3.1 / (roofAt - y0); floor_ = i + 1.0; new_ = modern;
            row = !big ? 2.0 : S < 15.5 ? (i < 0.5 ? 0.0 : i > n - 1.5 ? 3.0 : i < 1.5 && S < 11.5 ? 1.0 : im(S + i * 3.0, 2.0) < 0.5 ? 0.0 : 2.0) : im(S + i, 2.0) < 0.5 ? 0.0 : 2.0;
            float f_ = fy; if (away_ < (row == 1.0 || row == 3.0 ? 150.0 : 78.0) && f_ < 0.37 && (big || i > 0.5)) { f_ = 0.74 - f_; }       // close to you the railing is real 3D, so we don't paint it
            ay = 3.9 + (row + clamp(f_, 0.004, 0.996)) * 3.1; if (plain && C < 4.5) col = row == 0.0 ? 1.0 : 2.0; }
          float ax, sx = 1.0; if (bays < 0.5) ax = 0.05 + mod(u, 0.5) * 0.3; else { sx = bays * 3.0 / each_; if (col < -0.5) { col = floor(4.0 * h21(vec2(b + seed * 1.7 + li * 3.1, floor_ * 3.3))); if (brick && ((row == 0.0 && col == 1.0) || (row == 2.0 && col == 2.0))) col = 3.0; } ax = (col + clamp(fract(bx), 0.004, 0.996)) * 3.0; }
          vec2 uv = vec2(ax / 12.0, 1.0 - ay / 20.7), gx = vec2(ux.x * sx / 12.0, -ux.y * sy / 20.7), gy = vec2(uy.x * sx / 12.0, -uy.y * sy / 20.7);
          vec3 pic = textureGrad(wallMap, uv, gx, gy).rgb, nb = textureGrad(wallBump, uv, gx, gy).rgb; bool top = ay > 16.3; float lum_ = dot(pic, vec3(0.333)), stone_ = top ? 0.0 : smoothstep(0.10, 0.30, (pic.r - pic.b) / (lum_ + 0.02)) * smoothstep(0.13, 0.24, lum_), blue_ = top ? 0.0 : smoothstep(-0.02, 0.05, (pic.b - pic.r) / (lum_ + 0.02)) * smoothstep(0.18, 0.28, lum_);
          float fine_ = 1.0 - smoothstep(0.02, 0.09, max(length(ux), length(uy)));
          if (top) pic *= (im(S, 3.0) < 0.5 ? vec3(1.35, 1.36, 1.36) : im(S, 3.0) < 1.5 ? vec3(0.78, 0.80, 0.86) : vec3(1.0)) * (0.92 + 0.16 * pick);
          else {
            if (shop_ || col == 3.0 && ay < 3.9) pic = mix(swiz(pic, im(S * 3.0 + b * 7.0 + C, 6.0)) * (col == 3.0 ? 1.25 : 1.1), pic, max(stone_, step(0.0, -1.0))); 
            pic = mix(pic, pic * SHUT[int(im(S + C * 2.0, 6.0) + 0.5)], blue_ * (shop_ ? 0.0 : 1.0));
            if (plain || (!big && im(seed, 3.0) < 1.5)) pic = mix(pic, PLAS[int(C + 0.5)] * (0.62 + 0.72 * lum_) * (0.94 + 0.12 * vnoise(vec2(u, y) * 3.0)), stone_ * 0.93);
            else if (brick || (!big && im(seed, 3.0) > 1.5)) { float rw = floor(y / 0.08); vec2 g = vec2(u / 0.24 + 0.5 * im(rw, 2.0), y / 0.08), w_ = fwidth(g) + 0.01, f = abs(fract(g) - 0.5); float mort = max(smoothstep(0.44 - w_.x, 0.47, f.x), smoothstep(0.38 - w_.y, 0.43, f.y)); mort = mix(0.22, mort, clamp(1.0 - w_.y * 1.4, 0.0, 1.0)); vec3 br = (C < 3.5 ? vec3(0.42, 0.185, 0.115) : C < 5.5 ? vec3(0.50, 0.33, 0.19) : vec3(0.33, 0.15, 0.11)) * (0.78 + 0.44 * mix(0.5, h21(vec2(floor(g.x), rw) + S), clamp(1.0 - w_.y * 1.4, 0.0, 1.0))); float frame_ = smoothstep(0.52, 0.60, lum_); pic = mix(pic, mix(br, vec3(0.50, 0.46, 0.40), mort * 0.75) * (0.7 + 0.6 * lum_), stone_ * (1.0 - frame_)); }
            else pic *= mix(vec3(1.0), STON[int(C + 0.5)], stone_);
          }
          float dirt = 0.86 + 0.14 * vnoise(vec2(u * 0.35 + seed + li * 7.0, y * 0.12)) + 0.10 * smoothstep(0.0, 9.0, y) - 0.05; diffuseColor.rgb = pic * (H > 45.0 ? vec3(1.0, 1.03, 1.08) * (0.8 + 0.3 * pick2) : vec3(1.0)) * (0.92 + 0.14 * pick2) * dirt * 1.22;
          vec2 b2 = nb.rg * 2.0 - 1.0; float glass = smoothstep(0.35, 0.75, nb.b); shiny = glass * 0.75; bumpN = normalize(T * b2.x + vec3(0.0, b2.y, 0.0) + N0 * sqrt(max(0.05, 1.0 - dot(b2, b2))));
          if (glass > 0.3) bumpN = normalize(N0 + T * (h21(vec2(floor(u), floor_)) - 0.5) * 0.05);
          if (new_) {       // a modern house: concrete or tiles, wide windows, and colored panels
            float X = (fract(bx) - 0.5) * each_ / max(bays, 1.0), W_ = each_ / max(bays, 1.0), ww = W_ * 0.5 - 0.28, aa = length(ux) * 0.7 + 0.008, ab = length(uy) * 0.7 + 0.008, Y = fy * (roofAt - y0) / n, hi = (roofAt - y0) / n, lo_ = S > 29.5 && S < 30.5 ? 0.12 : 0.95; bool any_ = bays > 0.5;
            float win = any_ ? smoothstep(ww + aa, ww - aa, abs(X)) * smoothstep(lo_ - ab, lo_ + ab, Y) * smoothstep(hi - 0.42 + ab, hi - 0.42 - ab, Y) : 0.0, bar = max(1.0 - smoothstep(0.035, 0.035 + aa, abs(abs(X) - ww * 0.33)), max(1.0 - smoothstep(0.05, 0.05 + aa, abs(abs(X) - ww + 0.03)), 1.0 - smoothstep(0.05, 0.05 + ab, min(abs(Y - lo_ - 0.03), abs(Y - hi + 0.45)))));
            vec3 wallK = mix(PLAS[int(C + 0.5)], vec3(0.72, 0.71, 0.68), 0.55) * (0.88 + 0.16 * vnoise(vec2(u, y) * 1.7)), pan = C < 2.5 ? vec3(0.13, 0.24, 0.36) : C < 4.5 ? vec3(0.48, 0.20, 0.10) : C < 5.5 ? vec3(0.20, 0.33, 0.22) : vec3(0.55, 0.54, 0.50); float panel = any_ && lo_ > 0.5 ? smoothstep(ww + aa, ww - aa, abs(X)) * smoothstep(0.12 - ab, 0.12 + ab, Y) * step(Y, lo_) : 0.0, seam = 1.0 - smoothstep(0.012, 0.012 + ab, abs(Y - 0.02)); wallK = mix(wallK, pan, panel) * (1.0 - 0.3 * seam * fine_);
            float cur = h21(vec2(b + seed, i + li * 5.0)), cl = cur < 0.45 ? smoothstep(ww * (0.3 + cur), ww * (0.3 + cur) + 0.03, abs(X)) : 0.0; diffuseColor.rgb = mix(wallK, mix(mix(vec3(0.045, 0.055, 0.065), vec3(0.55, 0.53, 0.48), cl * 0.8), vec3(0.62), bar * fine_), win) * dirt; shiny = win * (1.0 - bar) * (1.0 - cl * 0.6) * 0.8; bumpN = N0;
          }
          if (N > 1.5) { float edge_ = min(lu, each_ - lu), w_ = length(ux) * 0.6 + 0.004, side_ = lu - 0.20; diffuseColor.rgb *= 1.0 - 0.55 * (1.0 - smoothstep(0.02, 0.03 + w_, edge_)) * (1.0 - smoothstep(0.1, 0.5, w_)); if (li > 0.5 && y < roofAt) { float p_ = (1.0 - smoothstep(0.055, 0.055 + w_, abs(side_))) * (1.0 - smoothstep(0.05, 0.25, w_)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.27, 0.28) * (0.75 + 0.5 * smoothstep(0.05, -0.05, side_)), p_); shiny *= 1.0 - p_; } }      // where two houses meet: a line, and the pipe for the rain`;

  // ---------- the 3D parts close to you ----------
  let mat3 = null;
  function material() {
    if (mat3) return mat3; const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); g.clearRect(0, 0, 512, 512);
    // the old iron railing (1 meter wide, and it repeats)
    g.fillStyle = g.strokeStyle = '#fff'; const X = 512; g.fillRect(0, 2, X, 16); g.fillRect(0, 50, X, 9); g.fillRect(0, 196, X, 12); g.lineWidth = 8; for (let i = 0; i < 8; i++) { const x = (i + 0.5) * X / 8; g.fillRect(x - 5, 52, 10, 150); g.beginPath(); g.arc(x, 34, 12, 0, 7); g.stroke(); g.beginPath(); g.arc(x + (i % 2 ? 0 : 0), 158, 18, 0, 7); g.stroke(); if (i % 2) { g.beginPath(); g.arc(x, 104, 20, 0.6, 5.7); g.stroke(); } }
    g.fillRect(0, 222, X, 14); for (let i = 0; i < 9; i++) g.fillRect((i + 0.5) * X / 9 - 6, 232, 12, 126); g.fillRect(0, 352, X, 10);      // a simple new one
    g.fillRect(0, 380, X, 60); for (let i = 0; i < 4; i++) { g.fillStyle = '#f4f1e8'; g.fillRect(i * 128, 380, 64, 60); } g.fillStyle = '#fff'; g.fillRect(0, 456, X, 56);
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; mat3 = new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4 });
    mat3.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '{ vec2 d_ = fwidth(vMapUv) * 512.0; diffuseColor.a *= 1.0 + max(0.0, log2(max(d_.x, d_.y))) * 0.32; }\n#include <alphatest_fragment>'); };      // (far away the thin bars would disappear)
    return mat3;
  }
  const IRON = [0.030, 0.034, 0.036], STONE = [0.56, 0.48, 0.35], LIGHT = [0.55, 0.55, 0.53], RAIL = [[1 - 2 / 512, 1 - 208 / 512], [1 - 222 / 512, 1 - 362 / 512]], PLAINV = 1 - 484 / 512;
  // walls = [ax, az, bx, bz, H, seed ...], free(x, z) = is there air here? Gives back one mesh with everything that sticks out, one with the small window railings, and the doors
  function build(walls, free) {
    const far = { p: [], n: [], k: [], t: [], i: [] }, close_ = { p: [], n: [], k: [], t: [], i: [] }, doors = [], spots = [];
    for (let w = 0; w < walls.length; w += 6) {
      const ax = walls[w], az = walls[w + 1], bx = walls[w + 2], bz = walls[w + 3], H = walls[w + 4], seed = walls[w + 5], l = Math.hypot(bx - ax, bz - az), L20 = Math.min(65535, Math.floor(l * 20)); if (L20 < 50 || H < 2.6) continue; const dx = (bx - ax) / l, dz = (bz - az) / l, nx = dz, nz = -dx, f = read(L20, H, seed), G = f.big_;
      const P = (u, y, o) => [bx - dx * u * G + nx * o, y * G, bz - dz * u * G + nz * o];      // u = from the end of the wall, o = how far it sticks out
      const quad = (to, a, b, c, d, n, k, uv) => { const s = to.p.length / 3; to.p.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { to.n.push(...n); to.k.push(...k); } to.t.push(...(uv || [0, PLAINV, 0, PLAINV, 0, PLAINV, 0, PLAINV])); to.i.push(s, s + 1, s + 2, s, s + 2, s + 3); };
      const F = [nx, 0, nz], L = [dx, 0, dz], R = [-dx, 0, -dz], U = [0, 1, 0], D = [0, -1, 0];
      const slab = (to, u0, u1, y0, y1, o, k, ends = true) => { quad(to, P(u0, y0, o), P(u1, y0, o), P(u1, y1, o), P(u0, y1, o), F, k); quad(to, P(u0, y1, 0), P(u0, y1, o), P(u1, y1, o), P(u1, y1, 0), U, k); quad(to, P(u0, y0, 0), P(u0, y0, o), P(u1, y0, o), P(u1, y0, 0), D, k.map((v) => v * 0.8)); if (ends) { quad(to, P(u0, y0, 0), P(u0, y0, o), P(u0, y1, o), P(u0, y1, 0), L, k); quad(to, P(u1, y0, 0), P(u1, y0, o), P(u1, y1, o), P(u1, y1, 0), R, k); } };
      const rail = (to, u0, u1, y, o, h, style, k = IRON) => { const [v1, v0] = RAIL[style], w_ = (u1 - u0); quad(to, P(u0, y, o), P(u1, y, o), P(u1, y + h, o), P(u0, y + h, o), F, k, [0, v0, w_, v0, w_, v1, 0, v1]); for (const [u, n] of [[u0, L], [u1, R]]) quad(to, P(u, y, 0), P(u, y, o), P(u, y + h, o), P(u, y + h, 0), n, k, [0, v0, o, v0, o, v1, 0, v1]); };
      for (const q of f.lots) {
        const open = [0.2, 0.5, 0.8].every((t) => { const p = P(q.at + q.each * t, 0, 1.3); return free(p[0], p[2]); }); if (!open) continue; const u0 = q.at + 0.05, u1 = q.at + q.each - 0.05, tint = q.S < 16 || q.S > 25 ? STONE : LIGHT;
        if (q.bays) { const p = P(q.doorU, 0, 0); doors.push({ x: p[0], z: p[2], nx, nz, leaf: q.W * 0.28 * 12 / 3 * (396 / 572) * G, high: (q.big ? 1 : q.up / 3.86) * 4.0 * (1 - 212 / 680) * G, big: q.big, S: q.S, C: q.C, b: q.door }); }
        if (q.each < 2.6) continue;
        if (q.mansard) { slab(far, q.at, q.at + q.each, q.roofAt - 0.34, q.roofAt + 0.02, 0.34, tint); slab(far, q.at, q.at + q.each, q.roofAt - 0.55, q.roofAt - 0.34, 0.18, tint, false); } if (q.big) slab(far, q.at, q.at + q.each, 3.78, 3.98, 0.16, tint);
        for (const b of q.long) { const o = b.style ? 1.05 : 0.72; slab(far, u0, u1, b.y - 0.06, b.y + 0.10, o, tint); rail(far, u0 + 0.04, u1 - 0.04, b.y + 0.10, o - 0.05, 0.95, b.style, b.style ? [0.10, 0.11, 0.12] : IRON); for (let c = 0; c < q.bays; c++) spots.push([...P(q.at + (c + 0.5) * q.W, b.y + 0.10, o * 0.52), nx, nz]); if (!b.style) for (let c = 0; c <= q.bays; c++) { const u = Math.min(u1 - 0.12, Math.max(u0 + 0.12, q.at + c * q.W)); slab(close_, u - 0.10, u + 0.10, b.y - 0.42, b.y - 0.06, 0.40, tint); } }
        for (const y of q.rails) for (let c = 0; c < q.bays; c++) { const u = q.at + (c + 0.5) * q.W, h = q.W * 0.215; slab(close_, u - h - 0.06, u + h + 0.06, y + 0.10, y + 0.19, 0.26, tint); rail(close_, u - h, u + h, y + 0.19, 0.22, 0.86, 0); }
        for (const c of q.covers) { const a = c.u - c.w / 2, e = c.u + c.w / 2, y1 = 2.92, y0 = 2.42, o = 1.15, uv = [0, 1 - 436 / 512, c.w, 1 - 436 / 512, c.w, 1 - 384 / 512, 0, 1 - 384 / 512], dk = c.k.map((v) => v * 0.9 + 0.02), nn = [nx * 0.4, 0.92, nz * 0.4]; quad(far, P(a, y0, o), P(e, y0, o), P(e, y1, 0.02), P(a, y1, 0.02), nn, dk, uv); quad(far, P(a, y0 - 0.22, o), P(e, y0 - 0.22, o), P(e, y0, o), P(a, y0, o), F, dk, uv); for (const [u, n] of [[a, L], [e, R]]) quad(far, P(u, y0 - 0.22, o), P(u, y0, o), P(u, y1, 0.02), P(u, y0 + 0.1, 0.02), n, dk); }
      }
    }
    const mesh = (o) => { if (!o.p.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.k, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.t, 2)); g.setIndex(o.i); const m = new THREE.Mesh(g, material()); m.receiveShadow = true; m.castShadow = true; return m; };
    return { far: mesh(far), close: mesh(close_), doors, spots };
  }

  // ---------- doors that open ----------
  // The closed door is only a picture on the wall. When somebody goes in, we put a dark hallway on top of it, with two real doors that swing open.
  function doorsOpen(map, pics) {
    const pool = []; const hall = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 96; const g = c.getContext('2d'), a = g.createLinearGradient(0, 0, 0, 96); a.addColorStop(0, '#2a2018'); a.addColorStop(0.6, '#4a3826'); a.addColorStop(1, '#1d150e'); g.fillStyle = '#0d0a08'; g.fillRect(0, 0, 64, 96); g.fillStyle = a; g.fillRect(14, 16, 36, 62); g.fillStyle = '#f6d9a0'; g.beginPath(); g.arc(32, 24, 3.5, 0, 7); g.fill(); g.fillStyle = '#6d5138'; for (let i = 0; i < 5; i++) g.fillRect(20 + i * 2, 72 - i * 6, 24 - i * 4, 3); g.fillStyle = '#3a2c20'; g.beginPath(); g.moveTo(0, 96); g.lineTo(14, 78); g.lineTo(50, 78); g.lineTo(64, 96); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t }); })();
    const make = () => { const g = new THREE.Group(), u = { kDoor: { value: 0 } }, m = new THREE.MeshLambertMaterial({ map: pics.wallMap.value, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float kDoor;\nvec3 swiz(vec3 c, float k) { return k < 0.5 ? c : k < 1.5 ? c.gbr : k < 2.5 ? c.brg : k < 3.5 ? c.grb : k < 4.5 ? c.rbg : c.bgr; }').replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 p = diffuseColor.rgb; float l = dot(p, vec3(0.333)), b = smoothstep(0.10, 0.30, (p.r - p.b) / (l + 0.02)) * smoothstep(0.13, 0.24, l); diffuseColor.rgb = mix(swiz(p, kDoor) * 1.25, p, b) * 1.1; }'); };
      const leaf = (s) => { const q = new THREE.BoxGeometry(0.5, 1, 0.03), uv = q.attributes.uv, x0 = 0.72 + 0.28 * (s > 0 ? 119 : 319) / 572, x1 = 0.72 + 0.28 * (s > 0 ? 314 : 515) / 572, v1 = 4.0 / 20.7 * (1 - 212 / 680); for (let i = 0; i < uv.count; i++) { const side = i >= 20 ? 1 - uv.getX(i) : uv.getX(i), edge = i < 16; uv.setXY(i, edge ? x0 + 0.004 : x0 + (x1 - x0) * side, 1 - (edge ? v1 * 0.5 : 0.001 + (v1 - 0.001) * uv.getY(i))); } q.translate(0.25 * s, 0.5, 0); const o = new THREE.Mesh(q, m), h = new THREE.Group(); h.position.x = -0.5 * s; h.add(o); o.castShadow = true; g.add(h); return h; };
      const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), hall); back.position.z = 0.02; g.add(back); const o = { g, u, m, a: leaf(1), b: leaf(-1), door: null, open: 0 }; o.a.position.z = o.b.position.z = 0.035; g.visible = false; map.group.add(g); pool.push(o); return o; };
    return (dt, p, cells) => {
      for (const c of cells.values()) if (Math.abs(c.x - p.x) < 130 && Math.abs(c.z - p.z) < 130) for (const d of c.doors) if (d.used && !d.swing) { const o = pool.find((e) => !e.door) || (pool.length < 14 ? make() : null); if (!o) break; o.door = d; d.swing = o; o.open = 0; if (o.m.map !== pics.wallMap.value) o.m.map = pics.wallMap.value; o.u.kDoor.value = im(d.S * 3 + d.b * 7 + d.C, 6); o.g.position.set(d.x, 0, d.z); o.g.rotation.y = Math.atan2(d.nx, d.nz); o.g.scale.set(d.leaf, d.high, 1); o.g.visible = true; }
      for (const o of pool) if (o.door) { const d = o.door; o.open = Math.min(1, Math.max(0, o.open + (d.used ? dt * 1.9 : -dt * 1.5))); const e = o.open * o.open * (3 - 2 * o.open) * 1.75; o.a.rotation.y = -e; o.b.rotation.y = e; if (!d.used && o.open === 0) { o.g.visible = false; d.swing = null; o.door = null; } }
    };
  }

  // ---------- only around you: the city is cut into squares of 64 m ----------
  const CELL = 64;
  function around(map, shapesOf, houseId, realOf, tiles, solidAt, pics) {
    const cells = new Map(), lists = new Map(); let n = 0;
    function wallsIn(t, id) {          // every wall of this square kilometer, sorted into the small squares
      const m = new Map(); shapesOf(t, (r, h, close, q) => { const H = Math.round(realOf(h) * 100) / 100, seed = houseId(r, q) % 499; if (H > 90 || H < 2.6) return; for (const g of r) for (let k = 0; k < g.length; k += 2) { const ax = g[k], az = g[k + 1], bx = g[(k + 2) % g.length], bz = g[(k + 3) % g.length], c = Math.floor((ax + bx) / 2 / CELL) * 100000 + Math.floor((az + bz) / 2 / CELL); if (!m.has(c)) m.set(c, []); m.get(c).push(ax, az, bx, bz, H, seed); } }); lists.set(id, m); return m;
    }
    const swing = doorsOpen(map, pics); const drop = (c) => { for (const o of [c.far, c.close]) if (o) { map.group.remove(o); o.geometry.dispose(); } };
    function update(p, near_, all, dt) {
      swing(dt || 0, p, cells);
      const R = 150 * near_, low = p.y < 240, I = Math.floor(p.x / CELL), J = Math.floor(p.z / CELL), K = Math.ceil(R / CELL); let best = null, bd = 1e9;
      for (const [id, c] of cells) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (!low || d > R + 110) { drop(c); cells.delete(id); continue; } if (c.far) c.far.visible = d < R + 45; if (c.close) c.close.visible = d < 105 && p.y < 90; }
      if (low) for (let i = -K; i <= K; i++) for (let j = -K; j <= K; j++) { const a = I + i, b = J + j, id = a * 100000 + b, x = (a + 0.5) * CELL, z = (b + 0.5) * CELL, d = Math.hypot(x - p.x, z - p.z); if (d > R + 30 || cells.has(id)) continue; if (all) make(id, x, z); else if (d < bd) { bd = d; best = [id, x, z]; } }
      if (best) make(...best); return !!best;
    }
    function make(id, x, z) {
      const c = { x, z, far: null, close: null, doors: [], spots: [] }; cells.set(id, c); const walls = [];
      for (const ox of [-1, 1]) for (const oz of [-1, 1]) { const T = Math.floor((x + ox * 90) / 1000) * 1000 + Math.floor((z + oz * 90) / 1000), t = tiles.get(T); if (!t || c['t' + T]) continue; c['t' + T] = true; const w = (lists.get(T) || wallsIn(t, T)).get(id); if (w) walls.push(...w); solidAt(x + ox * 90, z + oz * 90); }
      if (!walls.length) return; const o = build(walls, (a, b) => !SD.World.solidIn(map, a, 5, b)); Object.assign(c, o); for (const m of [o.far, o.close]) if (m) map.group.add(m); n++;
    }
    return { update, cells, get made() { return n; }, doorsNear(x, z, r) { const o = []; for (const c of cells.values()) if (Math.hypot(c.x - x, c.z - z) < r + 46) for (const d of c.doors) if (Math.hypot(d.x - x, d.z - z) < r) o.push(d); return o; },
      spotNear(x, z, r, R) { const l = []; for (const c of cells.values()) if (c.spots.length && Math.hypot(c.x - x, c.z - z) < r + 20) l.push(c); const c = l[Math.floor(R() * l.length)]; if (!c) return null; const s = c.spots[Math.floor(R() * c.spots.length)]; return Math.hypot(s[0] - x, s[2] - z) < r ? s : null; } };
  }
  return { read, lots, GLSL, PAINT, build, around, im };
})();
