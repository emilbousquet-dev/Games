// Loads the armoured fighter and puts copies of him in the world.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth } from './textures.js';

const TYPES = { Float32Array, Int8Array, Uint8Array, Uint32Array, Int16Array };

export function readFighter(buffer) {
  const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), start = 4 + n;
  const get = a => new TYPES[a.type](buffer.slice(start + a.offset, start + a.offset + a.length * TYPES[a.type].BYTES_PER_ELEMENT));
  const shape = p => {
    const g = new THREE.BufferGeometry(), pos = get(p.position), wear = get(p.wear), color = new Float32Array(pos.length), metal = /steel|gold|blade/.test(p.material);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(get(p.normal), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(get(p.uv), 2));
    // Edges are rubbed shiny, and the legs are muddy.
    for (let i = 0; i < wear.length; i++) {
      const w = wear[i] / 255, shine = metal ? 0.78 + 0.85 * w * w : 1 - 0.45 * w, mud = p.material === 'blade' ? 0 : smooth(0.55, 0.05, pos[i * 3 + 1]) * 0.6;
      color.set([shine * (1 - mud * 0.55), shine * (1 - mud * 0.68), shine * (1 - mud * 0.82)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(get(p.skinIndex), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(get(p.skinWeight), 4, true));
    g.setIndex(new THREE.BufferAttribute(get(p.index), 1));
    return { name: p.name, material: p.material, geometry: g };
  };
  const clips = {};
  for (const [name, tracks] of Object.entries(head.clips)) {
    clips[name] = new THREE.AnimationClip(name, -1, tracks.map(t => t.path === 'rotation'
      ? new THREE.QuaternionKeyframeTrack(`${t.bone}.quaternion`, get(t.times), Float32Array.from(get(t.values), v => v / 32767))
      : new THREE.VectorKeyframeTrack(`${t.bone}.position`, get(t.times), get(t.values))));
  }
  return { bones: head.bones, armor: head.armor.map(shape), armorLow: head.armorLow.map(shape), cache: new Map(), cape: head.cape, sword: head.sword.map(shape), clips };
}

export function makeSword(data, materials) {
  const g = new THREE.Group();
  for (const p of data.sword) { const m = new THREE.Mesh(p.geometry, materials[p.material]); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}

let glowTexture;
function glow() {
  if (glowTexture) return glowTexture;
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const r = Math.hypot(i % n - 31.5, (i / n | 0) - 31.5) / 32, v = 255 * Math.max(0, 1 - r) ** 2.6; d.set([v, v, v, 255], i * 4); }
  glowTexture = new THREE.DataTexture(d, n, n); glowTexture.magFilter = THREE.LinearFilter; glowTexture.needsUpdate = true; return glowTexture;
}

// Parts with the same material become one drawing, which is much faster.
function dressed(data, set, parts) {
  const key = set + (parts ? parts.join() : ''); if (data.cache.has(key)) return data.cache.get(key);
  const by = {}; for (const p of data[set]) if (!parts || parts.includes(p.name)) (by[p.material] ||= []).push(p.geometry);
  const list = Object.entries(by).map(([material, g]) => ({ material, geometry: g.length > 1 ? mergeGeometries(g) : g[0] }));
  data.cache.set(key, list); return list;
}

export function makeFighter(data, materials, { parts = null, eyes: hasEyes = true } = {}) {
  const root = new THREE.Group(), bones = data.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; o.position.fromArray(b.pos); o.quaternion.fromArray(b.quat); return o; });
  data.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  root.add(bones[0]); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), find = n => bones.find(b => b.name === n), at = n => find(n).getWorldPosition(new THREE.Vector3());
  const near = [], far = [];
  for (const [set, list] of [['armor', near], ['armorLow', far]]) for (const p of dressed(data, set, parts)) {
    const m = new THREE.SkinnedMesh(p.geometry, materials[p.material]);
    list.push(m); m.visible = list === near; m.castShadow = m.receiveShadow = p.material !== 'eyes' && p.material !== 'dark'; m.frustumCulled = false;
    root.add(m); m.bind(skeleton, new THREE.Matrix4());
  }
  // The sword sits across the palm of the right hand.
  const hand = find('hand_R'), sword = makeSword(data, materials), y = at('f_index_01_R').sub(at('f_pinky_01_R')).normalize(), x = at('f_middle_01_R').sub(at('hand_R'));
  x.addScaledVector(y, -x.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y), palm = new THREE.Vector3(0, -1, 0);
  const place = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at('f_middle_01_R').addScaledVector(x, -0.012).addScaledVector(palm, 0.034));
  place.premultiply(hand.matrixWorld.clone().invert()).decompose(sword.position, sword.quaternion, sword.scale);
  hand.add(sword);
  // Glowing eyes. They shine brighter as a strong enemy learns how you fight.
  const head = find('head'), neck = find('neck'), lights = [], eyes = data.armor.find(p => p.name === 'eyes').geometry.attributes.position, inside = head.matrixWorld.clone().invert();
  const detail = on => { for (const m of near) m.visible = on; for (const m of far) m.visible = !on; };
  for (const side of hasEyes ? [-1, 1] : []) {
    const c = new THREE.Vector3(); let k = 0;
    for (let i = 0; i < eyes.count; i++) if (Math.sign(eyes.getX(i)) === side) { c.add(new THREE.Vector3().fromBufferAttribute(eyes, i)); k++; }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: materials.eyes.color.clone().multiplyScalar(0.3), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.copy(c.divideScalar(k)).add(new THREE.Vector3(0, 0, 0.03)).applyMatrix4(inside); head.add(s); lights.push(s);
  }
  const setGlow = k => { for (const s of lights) { s.scale.set(0.07 + 0.13 * k, 0.045 + 0.09 * k, 1); s.material.opacity = 0.35 + 0.5 * k; } };
  setGlow(0.15);
  // Turns the head toward a point, as far as a neck can go.
  const ahead = b => new THREE.Vector3(0, 0, 1).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()), faces = [[neck, ahead(neck), 0.45], [head, ahead(head), 1]];
  const lookAt = (point, amount = 1) => {
    for (const [bone, dir, share] of faces) {
      bone.updateWorldMatrix(true, false);
      const world = bone.getWorldQuaternion(new THREE.Quaternion()), now = dir.clone().applyQuaternion(world), want = point.clone().sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(now, want), angle = 2 * Math.acos(Math.min(1, Math.abs(turn.w)));
      turn.copy(new THREE.Quaternion().slerp(turn, share * amount * Math.min(1, 0.85 / Math.max(angle, 1e-3))));
      bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn).multiply(world));
    }
  };
  // Arm and back poses are added on top of the animation. They must be taken off again every frame,
  // or the back keeps twisting a bit more each time.
  const mixer = new THREE.AnimationMixer(root), keep = bones.map(b => b.quaternion.clone());
  const animate = dt => { bones.forEach((b, i) => b.quaternion.copy(keep[i])); mixer.update(dt); bones.forEach((b, i) => keep[i].copy(b.quaternion)); root.updateMatrixWorld(true); };
  return { root, bones, skeleton, sword, animate, find, setGlow, lookAt, detail, lights, mixer, clips: data.clips };
}
