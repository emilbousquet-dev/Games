// Turns the free 3D people of Microsoft Rocketbox into small files for the game (you don't need this to play).
// Usage: node make-people.js <web address of the files> <output folder>
// The web address must serve: /three/ (the three.js package), /mo/ (the meshoptimizer package) and /rb/ (Rocketbox's Assets folder).
// After this, make-people.py adds the pictures.
const { chromium } = require('playwright'), fs = require('fs');
const WHO = { Female_Adult_01: 'f', Female_Adult_05: 'f', Female_Adult_06: 'f', Female_Adult_07: 'f', Female_Adult_12: 'f', Female_Adult_14: 'f', Female_Adult_15: 'f', Female_Adult_17: 'f', Male_Adult_02: 'm', Male_Adult_04: 'm', Male_Adult_05: 'm', Male_Adult_06: 'm', Male_Adult_12: 'm', Male_Adult_13: 'm', Male_Adult_17: 'm', Female_Child_01: 'f', Female_Child_02: 'f', Male_Child_01: 'm', Male_Child_02: 'm', Business_Female_02: 'f', Business_Male_03: 'm', Gardener_Male_01: 'm' };
// name: [file, first second, seconds, pictures per second, does it repeat by itself?]
const MOVES = { m_walk1: ['xy/m_walk_neutral'], m_walk2: ['xy/m_walk_neutral_01'], m_walk3: ['xy/m_walk_stroll_01'], f_walk1: ['xy/f_walk_neutral'], f_walk2: ['xy/f_walk_neutral_01'], f_walk3: ['xy/f_walk_stroll_01'], m_run: ['xy/m_run_neutral'],
  m_cheer1: ['static/m_cheer_01', 2, 6, 15], m_cheer2: ['static/m_cheer_03', 2, 6, 15], f_cheer1: ['static/f_cheer_01', 2, 6, 15], f_cheer2: ['static/f_cheer_02', 2, 6, 15], m_idle: ['static/m_idle_neutral_01', 1, 5, 8], f_idle: ['static/f_idle_neutral_01', 1, 5, 8] };
(async () => {
  const [, , web, out] = process.argv, b = await chromium.launch(), pg = await b.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message)); pg.on('console', (m) => m.type() === 'log' && console.log(m.text()));
  await pg.goto(web + '/people.html'); await pg.waitForFunction(() => window.ok);
  await pg.evaluate(async () => {
    const V = T.Vector3, Q = T.Quaternion; window.KEEP = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'];
    const short = (n) => n.replace(/^Bip\d\d_?/, ''); window.b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const pose = (root) => { root.updateMatrixWorld(true); const o = {}; root.traverse((x) => { if (x.isBone) { const p = new V(), q = new Q(), s = new V(); x.matrixWorld.decompose(p, q, s); o[short(x.name)] = { p: p.multiplyScalar(0.01), q, up: x.parent && x.parent.isBone ? short(x.parent.name) : null }; } }); return o; };
    window.move = async (file, from, secs, fps) => {
      const o = await load(`/rb/Animations/all_animations_max_motextr_${file}.max.fbx`), clip = o.animations[0], mix = new T.AnimationMixer(o); mix.clipAction(clip).play(); const loop = !secs, keys = clip.tracks[0].times.length, n = loop ? keys - 1 : Math.round(secs * fps), at = (t) => { mix.setTime(Math.min(t, clip.duration - 1e-4)); return pose(o); };
      const list = []; for (let i = 0; i < n; i++) list.push(at(loop ? i / n * clip.duration : from + i / fps)); const a = at(0).Pelvis.p, z = at(clip.duration).Pelvis.p, go = loop ? new V(z.x - a.x, 0, z.z - a.z) : new V();
      const q = new Int16Array(n * KEEP.length * 4), p = new Int16Array(n * 3), mid = new V(); list.forEach((f, i) => { f.Pelvis.p.addScaledVector(go, -i / n); mid.add(f.Pelvis.p); }); mid.multiplyScalar(1 / n);
      list.forEach((f, i) => { KEEP.forEach((k, j) => q.set(f[k].q.toArray().map((v) => Math.round(v * 32767)), (i * KEEP.length + j) * 4)); p.set([f.Pelvis.p.x - mid.x, f.Pelvis.p.y, f.Pelvis.p.z - mid.z].map((v) => Math.round(v * 5000)), i * 3); });
      console.log(file, 'pictures', n, 'seconds', (loop ? clip.duration : secs).toFixed(2), 'goes', go.toArray().map((v) => v.toFixed(2)).join(',')); return { n, secs: loop ? clip.duration : secs, far: Math.hypot(go.x, go.z), q: b64(q), p: b64(p), hand: list[0] };
    };
    window.person = async (file, hand) => {
      const o = await load('/rb/Avatars/' + file), P = pose(o); let m; o.traverse((x) => { if (x.isSkinnedMesh) m = x; }); const g = m.geometry, bones = m.skeleton.bones.map((x) => short(x.name)), N = g.attributes.position.count;
      // relax the fingers: bend them like in the walking movement
      const D = {}; for (const k in P) { D[k] = { p: P[k].p.clone(), d: new Q() }; } const go = (k) => { if (!/Finger/.test(k) || D[k].done || !hand[k]) return; const up = P[k].up; go(up); const h = k[0] + '_Hand', q = P[h].q.clone().multiply(hand[h].q.clone().invert()).multiply(hand[k].q); D[k].d = q.multiply(P[k].q.clone().invert()); D[k].p = P[k].p.clone().sub(P[up].p).applyQuaternion(D[up].d).add(D[up].p); D[k].done = true; }; Object.keys(P).forEach(go);
      const to = (k) => { while (!KEEP.includes(k)) k = P[k] && P[k].up ? P[k].up : 'Pelvis'; return KEEP.indexOf(k); }, mats = [].concat(m.material).map((x) => (/opacity/.test(x.name) ? 2 : /head/.test(x.name) ? 1 : 0)), part = new Uint8Array(N); for (const r of g.groups.length ? g.groups : [{ start: 0, count: N, materialIndex: 0 }]) part.fill(mats[r.materialIndex], r.start, r.start + r.count);
      const v = new V(), n = new V(), a = new V(), sum = new V(), ns = new V(), nm = new T.Matrix3().getNormalMatrix(m.bindMatrix), map = new Map(), pos = [], nor = [], uv = [], bo = [], wt = [], pt = [], idx = []; let out = 0;
      for (let i = 0; i < N; i++) {
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m.bindMatrix).multiplyScalar(0.01); n.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize(); sum.set(0, 0, 0); ns.set(0, 0, 0); const w = new Float32Array(KEEP.length);
        for (let k = 0; k < 4; k++) { const wi = g.attributes.skinWeight.getComponent(i, k); if (!wi) continue; const name = bones[g.attributes.skinIndex.getComponent(i, k)]; w[to(name)] += wi; a.copy(v).sub(P[name].p).applyQuaternion(D[name].d).add(D[name].p); sum.addScaledVector(a, wi); ns.addScaledVector(a.copy(n).applyQuaternion(D[name].d), wi); }
        const total = w.reduce((x, y) => x + y, 0) || 1; sum.multiplyScalar(1 / total); ns.normalize(); const best = [...w.keys()].sort((x, y) => w[y] - w[x]).slice(0, 4), q = best.map((k) => Math.round(w[k] / total * 255)); q[0] += 255 - q.reduce((x, y) => x + y, 0);
        let U = g.attributes.uv.getX(i), W = 1 - g.attributes.uv.getY(i); if (U < -0.001 || U > 1.001 || W < -0.001 || W > 1.001) { out++; U -= Math.floor(U); W -= Math.floor(W); } U = Math.min(1, Math.max(0, U)); W = Math.min(1, Math.max(0, W));
        const d = [...sum.toArray().map((x) => Math.round(x * 10000)), ...ns.toArray().map((x) => Math.round(x * 127)), Math.round(U * 65535), Math.round(W * 65535), part[i]], key = d.join() + best.join() + q.join(); let j = map.get(key); if (j === undefined) { j = pt.length; map.set(key, j); pos.push(d[0], d[1], d[2]); nor.push(d[3], d[4], d[5], 0); uv.push(d[6], d[7]); pt.push(part[i]); bo.push(...best); wt.push(...q); } idx.push(j);
      }
      const F = new Float32Array(pos.map((x) => x / 10000)), I = new Uint32Array(idx), at = new Float32Array(pt.length * 5); for (let i = 0; i < pt.length; i++) { at[i * 5] = nor[i * 4] / 127; at[i * 5 + 1] = nor[i * 4 + 1] / 127; at[i * 5 + 2] = nor[i * 4 + 2] / 127; at[i * 5 + 3] = uv[i * 2] / 65535; at[i * 5 + 4] = uv[i * 2 + 1] / 65535; }
      const less = (tri, err, w) => M.simplifyWithAttributes(I, F, 3, at, 5, [w, w, w, w * 2, w * 2], null, tri * 3, err, ['Permissive'])[0], L = [I, less(2200, 0.05, 0.5), less(650, 0.5, 0.3)];
      const bind = new Float32Array(KEEP.length * 7); KEEP.forEach((k, j) => bind.set([...P[k].p.toArray(), ...P[k].q.toArray()], j * 7)); let top = 0; for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i]);
      console.log(file.split('/')[1], 'points', pt.length, 'triangles', L.map((x) => x.length / 3).join(' / '), 'tall', (top / 10000).toFixed(2), 'pictures outside', out);
      // the order of the points: first the ones the simple copies need
      return { n: pt.length, tall: top / 10000, pos: b64(new Int16Array(pos)), nor: b64(new Int8Array(nor)), uv: b64(new Uint16Array(uv)), part: b64(new Uint8Array(pt)), bone: b64(new Uint8Array(bo)), wt: b64(new Uint8Array(wt)), lods: L.map((x) => b64(new Uint16Array(x))), bind: b64(bind) };
    };
  });
  const moves = {}; let hand; for (const k in MOVES) { moves[k] = await pg.evaluate(async (a) => { const r = await move(...a); if (!window.hand) window.hand = r.hand; delete r.hand; return r; }, MOVES[k]); }
  fs.writeFileSync(out + '/moves.json', JSON.stringify(moves));
  for (const w in WHO) { const dir = /Adult/.test(w) ? 'Adults' : /Child/.test(w) ? 'Children' : 'Professions'; const r = await pg.evaluate((f) => person(f, window.hand), `${dir}/${w}/Export/${w}.fbx`); r.girl = WHO[w] === 'f'; fs.writeFileSync(`${out}/${w}.json`, JSON.stringify(r)); }
  await b.close();
})();
