// Loads every body, armour and weapon, and puts copies of them in the world.
import * as THREE from 'three';

const TYPES = { Float32Array, Int8Array, Uint8Array, Uint16Array, Uint32Array, Int16Array };

export function readFighters(buffer) {
  const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), start = 4 + n;
  const get = a => new TYPES[a.type](buffer.slice(start + a.offset, start + a.offset + a.length * TYPES[a.type].BYTES_PER_ELEMENT));
  // The three detail levels share the same points, only the triangles are different.
  const shape = p => {
    const at = { position: new THREE.BufferAttribute(get(p.position), 3), normal: new THREE.BufferAttribute(get(p.normal), 3, true), uv: new THREE.BufferAttribute(get(p.uv), 2), wear: new THREE.BufferAttribute(get(p.wear), 4, true) };
    if (p.skinIndex) { at.skinIndex = new THREE.BufferAttribute(get(p.skinIndex), 4); at.skinWeight = new THREE.BufferAttribute(get(p.skinWeight), 4, true); }
    return { material: p.material, lods: p.lods.map(l => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(get(l), 1)); return g; }) };
  };
  const turns = {}; for (const [name, tracks] of Object.entries(head.clips)) turns[name] = tracks.map(t => new THREE.QuaternionKeyframeTrack(`${t.bone}.quaternion`, get(t.times), Float32Array.from(get(t.values), v => v / 32767)));
  const kinds = {}, weapons = {};
  for (const [name, k] of Object.entries(head.kinds)) {
    const clips = {}; for (const c in turns) clips[c] = new THREE.AnimationClip(c, -1, k.hips[c] ? [...turns[c], new THREE.VectorKeyframeTrack('hips.position', get(k.hips[c].times), get(k.hips[c].values))] : turns[c]);
    kinds[name] = { ...k, meshes: k.meshes.map(shape), clips };
  }
  for (const [name, w] of Object.entries(head.weapons)) weapons[name] = { ...w, meshes: w.meshes.map(shape) };
  return { kinds, weapons };
}

export function makeWeapon(data, name, materials, level = 0) {
  const g = new THREE.Group(), w = data.weapons[name]; Object.assign(g.userData, { tip: w.tip, from: w.from, grip: w.grip });
  for (const p of w.meshes) { const m = new THREE.Mesh(p.lods[level], materials[p.material]); m.userData.lods = p.lods; m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

let glowTexture;
export function glow() {
  if (glowTexture) return glowTexture;
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const r = Math.hypot(i % n - 31.5, (i / n | 0) - 31.5) / 32, v = 255 * Math.max(0, 1 - r) ** 2.6; d.set([v, v, v, 255], i * 4); }
  glowTexture = new THREE.DataTexture(d, n, n); glowTexture.magFilter = THREE.LinearFilter; glowTexture.needsUpdate = true; return glowTexture;
}

export function makeFighter(data, kind, materials, { weapon = 'sword', size = 1 } = {}) {
  const info = data.kinds[kind], root = new THREE.Group(), bones = info.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; o.position.fromArray(b.pos); o.quaternion.fromArray(b.quat); return o; });
  info.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  root.add(bones[0]); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), byName = Object.fromEntries(bones.map(b => [b.name, b])), find = n => byName[n], at = n => find(n).getWorldPosition(new THREE.Vector3()), meshes = [];
  for (const p of info.meshes) {
    const m = new THREE.SkinnedMesh(p.lods[0], materials[p.material]); m.userData.lods = p.lods; m.castShadow = m.receiveShadow = p.material !== 'eyes' && p.material !== 'dark'; m.frustumCulled = false;
    root.add(m); m.bind(skeleton, new THREE.Matrix4()); meshes.push(m);
  }
  // Where a weapon sits in each palm.
  const palms = {};
  for (const [s, k] of [['R', 1], ['L', -1]]) {
    const hand = find('hand_' + s), y = at('f_index_01_' + s).sub(at('f_pinky_01_' + s)).normalize(), x = at('f_middle_01_' + s).sub(at('hand_' + s)); x.addScaledVector(y, -x.dot(y)).normalize();
    const place = new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)).setPosition(at('f_middle_01_' + s).addScaledVector(x, -0.012).add(new THREE.Vector3(0, -0.034, 0))), o = { hand, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
    place.premultiply(hand.matrixWorld.clone().invert()).decompose(o.position, o.quaternion, new THREE.Vector3()); palms[s] = o;
  }
  // How each arm is built: the elbow always folds toward the thumb side when the wrist is relaxed.
  const arms = {};
  for (const s of ['R', 'L']) {
    const [clav, upper, fore, hand] = ['shoulder_', 'upper_arm_', 'forearm_', 'hand_'].map(n => find(n + s)), [a, b, c] = [upper, fore, hand].map(o => o.getWorldPosition(new THREE.Vector3())), frame = d => { const f = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, f, new THREE.Vector3().crossVectors(d, f))).invert(); }, wq = o => o.getWorldQuaternion(new THREE.Quaternion()), palm = palms[s].quaternion.clone().invert();
    arms[s] = { clav, upper, fore, hand, l1: a.distanceTo(b), l2: b.distanceTo(c), ku: frame(b.clone().sub(a).normalize()).multiply(wq(upper)), kf: frame(c.clone().sub(b).normalize()).multiply(wq(fore)), palm, offset: palms[s].position.clone().applyQuaternion(palm) };
  }
  let held = null; if (weapon) { held = makeWeapon(data, weapon, materials); held.position.copy(palms.R.position); held.quaternion.copy(palms.R.quaternion); palms.R.hand.add(held); }
  // Fingers closed around a handle, borrowed from the sword animation. The left hand is the mirror of the right one.
  const fist = {}, probe = info.clips.Sword_Idle; for (const t of probe.tracks) { const b = t.name.split('.')[0]; if (/^(thumb|f_).*_R$/.test(b)) fist[b] = new THREE.Quaternion().fromArray(t.values, 0).normalize(); }
  for (const b of Object.keys(fist)) { const l = b.replace(/_R$/, '_L'), rest = n => new THREE.Quaternion().fromArray(info.bones.find(q => q.name === n).quat), d = rest(b).invert().multiply(fist[b]); fist[l] = rest(l).multiply(new THREE.Quaternion(d.x, -d.y, -d.z, d.w)); }
  const open = Object.fromEntries(Object.keys(fist).map(b => [b, find(b).quaternion.clone()])), grab = (side, k = 1) => { for (const b in fist) if (b.endsWith(side)) find(b).quaternion.slerpQuaternions(open[b], fist[b], k); };
  // Glowing eyes. They shine brighter as a strong enemy learns how you fight.
  const head = find('head'), neck = find('neck'), lights = [], inside = head ? head.matrixWorld.clone().invert() : null;
  for (const e of info.eyes || []) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: materials.eyes.color.clone().multiplyScalar(0.3), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.position.fromArray(e).add(new THREE.Vector3(0, 0, 0.03)).applyMatrix4(inside); head.add(s); lights.push(s); }
  const setGlow = k => { for (const s of lights) { s.scale.set(0.07 + 0.13 * k, 0.045 + 0.09 * k, 1); s.material.opacity = 0.35 + 0.5 * k; } }; setGlow(0.15);
  let now = 0; const all = () => held ? [...meshes, ...held.children] : meshes;
  const detail = level => { if (level === now) return; now = level; for (const m of all()) m.geometry = m.userData.lods[level]; };
  // Turns the head toward a point, as far as a neck can go.
  const ahead = b => new THREE.Vector3(0, 0, 1).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()), faces = [[neck, ahead(neck), 0.45], [head, ahead(head), 1]];
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const lookAt = (point, amount = 1) => {
    for (const [bone, dir, share] of faces) {
      bone.updateWorldMatrix(true, false); bone.getWorldQuaternion(q1); v1.copy(dir).applyQuaternion(q1); v2.copy(point).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
      q2.setFromUnitVectors(v1, v2); const angle = 2 * Math.acos(Math.min(1, Math.abs(q2.w))); q3.identity().slerp(q2, share * amount * Math.min(1, 0.85 / Math.max(angle, 1e-3)));
      bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(q3).multiply(q1)); bone.updateMatrixWorld(true);
    }
  };
  // Arm and back poses are added on top of the animation. They must be taken off again every frame,
  // or the back keeps twisting a bit more each time.
  const mixer = new THREE.AnimationMixer(root), keep = bones.map(b => b.quaternion.clone());
  const animate = dt => { bones.forEach((b, i) => b.quaternion.copy(keep[i])); mixer.update(dt); bones.forEach((b, i) => keep[i].copy(b.quaternion)); root.updateMatrixWorld(true); };
  root.scale.setScalar(size); root.updateMatrixWorld(true);
  return { root, bones, skeleton, weapon: held, palms, arms, grab, animate, find, setGlow, lookAt, detail, lights, mixer, clips: info.clips, info, size, meshes };
}
