// ============================================================
//  SKY DROP: REAL PEOPLE
//  The people are 3D scans with photos on them, and they move like real people:
//  somebody walked, ran and cheered with little sensors on, and the computer saved every move.
//  A person has 22 bones. When the bones turn, the skin and the clothes follow ("skinning").
//  The pictures and shapes are in js/people/. They are made by tools/make-people.js and tools/make-people.py.
// ============================================================
SD.People = (function () {
  const HD = SD.HD, TOUCH = matchMedia('(pointer: coarse)').matches, B = 22, kinds = {}, MOVES = {};
  const bytes = (s) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const BONES = ['hips', 'spine', 'belly', 'chest', 'neck', 'head', 'shoulderL', 'armL', 'elbowL', 'handL', 'shoulderR', 'armR', 'elbowR', 'handR', 'legL', 'kneeL', 'footL', 'toesL', 'legR', 'kneeR', 'footR', 'toesR'];
  const UP = [-1, 0, 1, 2, 3, 4, 4, 6, 7, 8, 4, 10, 11, 12, 1, 14, 15, 16, 1, 18, 19, 20];        // which bone is every bone attached to?

  // ---------- the moves: for every picture of the movie, how is every bone turned? ----------
  function moves(list) {
    for (const k in list) {
      const m = list[k], q = new Int16Array(bytes(m.q).buffer), p = new Int16Array(bytes(m.p).buffer), turn = [], at = []; let n = m.n;
      for (let i = 0; i < n; i++) { at.push(new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).multiplyScalar(1 / 5000)); turn.push(Array.from({ length: B }, (_, b) => { const o = (i * B + b) * 4; return new THREE.Quaternion(q[o], q[o + 1], q[o + 2], q[o + 3]).normalize(); })); }
      if (!m.far) { const K = Math.round(n * 0.14); for (let i = 0; i < K; i++) { const a = n - K + i, t = (i + 0.5) / K, s = t * t * (3 - 2 * t); at[i].lerpVectors(at[a], at[i], s); turn[i].forEach((v, b) => v.slerpQuaternions(turn[a][b], v.clone(), s)); } n -= K; }     // melt the end into the start, so it can repeat forever
      MOVES[k] = { n, secs: m.secs * n / m.n, far: m.far, at, turn };
    }
  }

  // ---------- one person: shape, bones and picture ----------
  function unpack(d) {
    const g = (type, name, size, norm) => new THREE.BufferAttribute(new type(bytes(d[name]).buffer), size, norm), f = new Float32Array(bytes(d.bind).buffer), P = [], Q = [];
    for (let b = 0; b < B; b++) { P.push(new THREE.Vector3(f[b * 7], f[b * 7 + 1], f[b * 7 + 2])); Q.push(new THREE.Quaternion(f[b * 7 + 3], f[b * 7 + 4], f[b * 7 + 5], f[b * 7 + 6]).invert()); }
    const pos = new Int16Array(bytes(d.pos).buffer), v = new Float32Array(pos.length); for (let i = 0; i < v.length; i++) v[i] = pos[i] / 10000;
    return { P, Q, tall: d.tall, girl: d.girl, lods: d.lods.map((s) => new THREE.BufferAttribute(new Uint16Array(bytes(s).buffer), 1)), at: { position: new THREE.BufferAttribute(v, 3), normal: g(Int8Array, 'nor', 4, true), uv: g(Uint16Array, 'uv', 2, true), bone: g(Uint8Array, 'bone', 4), wt: g(Uint8Array, 'wt', 4, true) } };
  }
  // Where does every bone go? Start at the hips and walk along the bones. "turn" = how much each bone turned since the picture was made.
  const at = Array.from({ length: B }, () => new THREE.Vector3()), v1 = new THREE.Vector3(), m4 = new THREE.Matrix4();
  function bonesTo(out, o, who, hips, turn) {
    for (let b = 0; b < B; b++) {
      if (b) at[b].copy(who.P[b]).sub(who.P[UP[b]]).applyQuaternion(turn[UP[b]]).add(at[UP[b]]); else at[0].copy(hips);
      m4.makeRotationFromQuaternion(turn[b]); const e = m4.elements; v1.copy(who.P[b]).applyQuaternion(turn[b]); const q = o + b * 12;
      out[q] = e[0]; out[q + 1] = e[4]; out[q + 2] = e[8]; out[q + 3] = at[b].x - v1.x; out[q + 4] = e[1]; out[q + 5] = e[5]; out[q + 6] = e[9]; out[q + 7] = at[b].y - v1.y; out[q + 8] = e[2]; out[q + 9] = e[6]; out[q + 10] = e[10]; out[q + 11] = at[b].z - v1.z;
    }
  }
  const table = (data, rows) => { const t = new THREE.DataTexture(data, B * 3, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  // all the moves of one person, written in a picture that the graphics card can read
  function film(who, names) {
    const rows = names.reduce((s, k) => s + MOVES[k].n + 1, 0), data = new Float32Array(rows * B * 12), clips = {}, q = Array.from({ length: B }, () => new THREE.Quaternion()), hips = new THREE.Vector3(); let row = 0;
    for (const k of names) { const m = MOVES[k]; clips[k] = { row, n: m.n, secs: m.secs, far: m.far * who.P[0].y / 0.9 }; for (let i = 0; i <= m.n; i++) { const f = i % m.n; for (let b = 0; b < B; b++) q[b].copy(m.turn[f][b]).multiply(who.Q[b]); hips.copy(m.at[f]).multiplyScalar(who.P[0].y / 0.9); bonesTo(data, row++ * B * 12, who, hips, q); } }
    return { tex: table(data, rows), clips };
  }
  const SKIN = (row) => `
    uniform highp sampler2D film; attribute vec4 bone, wt;
    mat4 skinAt(float r) { mat4 m = mat4(0.0); for (int i = 0; i < 4; i++) { float w = wt[i]; if (w <= 0.0) continue; int b = int(bone[i] + 0.5) * 3, y = int(r); float k = fract(r);
      vec4 a = texelFetch(film, ivec2(b, y), 0), c = texelFetch(film, ivec2(b + 1, y), 0), d = texelFetch(film, ivec2(b + 2, y), 0); if (k > 0.001) { a = mix(a, texelFetch(film, ivec2(b, y + 1), 0), k); c = mix(c, texelFetch(film, ivec2(b + 1, y + 1), 0), k); d = mix(d, texelFetch(film, ivec2(b + 2, y + 1), 0), k); }
      m += w * mat4(a.x, c.x, d.x, 0.0, a.y, c.y, d.y, 0.0, a.z, c.z, d.z, 0.0, a.w, c.w, d.w, 1.0); } return m; }
    mat4 skin_;`;
  function skinned(s, tex, start) {
    s.uniforms.film = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN() + (start.head || '')).replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(mat3(${start.now}) * normal);`).replace('#include <begin_vertex>', `vec3 transformed = (${start.now} * vec4(position, 1.0)).xyz; ${start.more || ''}`).replace('void main() {', `void main() { ${start.first}`);
  }

  // ---------- the people in the streets ----------
  // "who" = [row in the film, row in the second film, how much of the second one, a number that picks the color of the clothes]
  const blank = HD.blank(120, 110, 100);
  function crowd(name, d) {
    const who = unpack(d), s = who.girl ? 'f' : 'm', n = Object.keys(kinds).length, f = film(who, [`${s}_walk${n % 3 + 1}`, `${s}_idle`, `${s}_cheer${n % 2 + 1}`]), names = Object.keys(f.clips);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: blank, alphaTest: 0.4 });
    mat.onBeforeCompile = (q) => {
      skinned(q, f.tex, { head: 'attribute vec4 who; varying vec2 vWho;', first: 'skin_ = skinAt(who.x); if (who.z > 0.01) skin_ = skin_ * (1.0 - who.z) + skinAt(who.y) * who.z; vWho = vec2(who.w, position.y);', now: 'skin_' });
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWho;').replace('#include <map_fragment>', `
        vec4 pic = texture2D(map, vMapUv); vec3 k = pic.rgb / max(pic.a, 0.05); bool body = vMapUv.x < 0.6667;
        if (body && pic.a > 0.9) {      // clothes: some people wear the same shirt in another color
          float a = fract(vWho.x * 0.618) * 6.283, l = dot(k, vec3(0.3, 0.59, 0.11)), c = cos(a), t = (1.0 - c) / 3.0, s_ = sin(a) * 0.57735; vec3 o = vec3(dot(k, vec3(c + t, t - s_, t + s_)), dot(k, vec3(t + s_, c + t, t - s_)), dot(k, vec3(t - s_, t + s_, c + t)));
          k = mix(k, clamp(mix(vec3(l), o, 0.85), 0.0, 1.0), step(3.0, mod(vWho.x, 5.0)) * smoothstep(0.50, 0.53, vWho.y / ${who.tall.toFixed(2)})) * (0.82 + 0.3 * fract(vWho.x * 0.377)); }
        diffuseColor = vec4(k, body ? 1.0 : pic.a);`);
    };
    // the shadow: the same person, pressed flat on the ground along the sunlight
    const shade = new THREE.ShaderMaterial({ uniforms: { uSun: HD.uSun, cloudy: HD.cloudy }, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, side: THREE.DoubleSide, vertexShader: '#include <common>\nuniform vec3 uSun;\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\nvec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.0); float y = instanceMatrix[3].y; w.xz -= uSun.xz / uSun.y * max(0.0, w.y - y); w.y = y + 0.03; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'uniform float cloudy; void main() { gl_FragColor = vec4(0.01, 0.015, 0.03, (0.5) * (1.0 - 0.75 * cloudy)); }' }); skinned(shade, f.tex, { head: 'attribute vec4 who;', first: 'skin_ = skinAt(who.x); if (who.z > 0.01) skin_ = skin_ * (1.0 - who.z) + skinAt(who.y) * who.z;', now: 'skin_' });
    kinds[name] = { name, who, girl: who.girl, kid: who.tall < 1.6, walk: f.clips[names[0]], idle: f.clips[names[1]], cheer: f.clips[names[2]], mat, shade, meshes: [] };
    return kinds[name];
  }
  function add(name, d, pic) { const k = crowd(name, d); HD.get('p_' + name, '', (im) => { if (im) { const t = HD.texture(im, true, 4); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; k.mat.map = t; k.ready = true; } }); HD.photo('p_' + name, pic); }
  // three meshes for every person: close, a bit further, far away
  function meshes(k, room, group) {
    k.meshes = k.who.lods.map((idx, l) => { const n = l ? room : 24, g = new THREE.BufferGeometry(); g.setIndex(idx); for (const a in k.who.at) g.setAttribute(a, k.who.at[a]); const w = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); w.setUsage(THREE.DynamicDrawUsage); g.setAttribute('who', w); const m = new THREE.InstancedMesh(g, k.mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.who = w; m.room = n; m.count = 0; m.visible = false; m.frustumCulled = false; m.receiveShadow = true; group.add(m); if (l < 2) { const f = m.flat = new THREE.InstancedMesh(g, k.shade, n); f.instanceMatrix = m.instanceMatrix; f.frustumCulled = false; f.visible = false; f.renderOrder = 0.6; group.add(f); } return m; });
  }
  const NAMES = ['Male_Adult_06', 'Female_Adult_01', 'Female_Child_01', 'Male_Adult_12', 'Female_Adult_12', 'Male_Child_01', 'Business_Male_03', 'Female_Adult_17', 'Male_Adult_04', 'Female_Adult_06', 'Male_Adult_13', 'Female_Adult_05', 'Male_Child_02', 'Business_Female_02', 'Male_Adult_17', 'Female_Adult_14', 'Female_Child_02', 'Male_Adult_02', 'Female_Adult_07', 'Male_Adult_05', 'Female_Adult_15'];
  // load them one by one, so the game never has to wait
  function load(each) {
    const list = TOUCH ? NAMES.slice(0, 9) : NAMES.slice(); const next = () => { const n = list.shift(); if (!n) return; const s = document.createElement('script'); s.src = `js/people/${n}.js`; s.onload = () => { s.remove(); if (kinds[n]) each(kinds[n]); setTimeout(next, 60); }; s.onerror = () => { s.remove(); setTimeout(next, 60); }; document.head.append(s); };
    next();
  }
  return { moves, add, load, meshes, unpack, bonesTo, table, skinned, kinds, MOVES, BONES, UP, B };
})();
