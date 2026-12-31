import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { readFighters, makeFighter } from '../src/fighter.js';
import { Cape } from '../src/cape.js';
import { Holder, POSE, CLAW, strike } from '../src/poses.js';

const file = fs.readFileSync(new URL('../assets/fighters.bin', import.meta.url)), data = readFighters(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const material = new THREE.MeshBasicMaterial(), materials = new Proxy({ eyes: material }, { get: () => material });
const knight = () => { const f = makeFighter(data, 'knight', materials); return { f, hold: new Holder(f), cape: new Cape(f, material) }; };

// Plays a move while walking around, and returns how far the cape ever broke the rule.
function worst(clip, { speed = 0, attack = null, spin = 0, fps = 60 } = {}) {
  const { f, hold, cape } = knight(), dt = 1 / fps; let bad = 0; f.mixer.clipAction(f.clips[clip]).play();
  for (let t = 0; t < 5; t += dt) {
    f.root.rotation.y += spin * dt; f.root.position.x += Math.sin(f.root.rotation.y) * speed * dt; f.root.position.z += Math.cos(f.root.rotation.y) * speed * dt;
    f.animate(dt);
    const k = t % 1.4; hold.apply(attack ? (k < 0.6 ? POSE[attack][0] : k < 0.8 ? strike(attack, (k - 0.6) / 0.2) : POSE[attack][2]) : POSE.rest, f.root.rotation.y, 1, dt);
    cape.update(dt, 0, 1.5); if (t > 0.3) bad = Math.max(bad, cape.worst());
  }
  return bad;
}
test('the cape never goes in front of the legs when walking or running', () => { for (const [clip, speed] of [['Sword_Idle', 0], ['Idle_Loop', 0], ['Walk_Loop', 1.4], ['Walk_Loop', -1.2], ['Jog_Fwd_Loop', 3.4], ['Sprint_Loop', 6]]) { const w = worst(clip, { speed }); assert.ok(w < 0.015, `${clip} ${speed}: ${(w * 100).toFixed(1)} cm`); } });
test('the cape stays behind him in every attack', () => { for (const attack of ['left', 'right', 'up', 'jab']) for (const spin of [0, 2.5]) { const w = worst('Sword_Idle', { attack, spin, speed: 1.5 }); assert.ok(w < 0.02, `${attack} spin ${spin}: ${(w * 100).toFixed(1)} cm`); } });
test('it also holds on a slow computer', () => { const w = worst('Walk_Loop', { speed: 1.4, fps: 25 }); assert.ok(w < 0.02, `${w}`); });

test('every enemy stands with flat feet on the ground', () => {
  for (const kind of ['knight', 'soldier', 'ghoul', 'brute']) {
    const f = makeFighter(data, kind, materials, { weapon: null }), hold = new Holder(f, kind === 'ghoul' ? CLAW : POSE); f.mixer.clipAction(f.clips.Sword_Idle).play(); for (let i = 0; i < 40; i++) { f.animate(1 / 60); hold.apply(kind === 'ghoul' ? CLAW.rest : POSE.rest, 0, 1, 1 / 60, { plant: 1 }); }
    // The lowest point of each boot must be on the ground, front and back.
    for (const side of ['L', 'R']) {
      const foot = f.info.bones.findIndex(b => b.name === 'foot_' + side), toe = f.info.bones.findIndex(b => b.name === 'toe_' + side), v = new THREE.Vector3(), low = { [foot]: 9, [toe]: 9 };
      for (const m of f.meshes) { const g = m.geometry.attributes, idx = m.geometry.index.array; for (let k = 0; k < idx.length; k += 7) { const i = idx[k], b = g.skinIndex.getX(i); if (b === foot || b === toe) low[b] = Math.min(low[b], m.getVertexPosition(i, v).y); } }
      assert.ok(low[foot] > -0.03 && low[foot] < 0.03, `${kind} ${side} heel ${(low[foot] * 100).toFixed(1)} cm`); assert.ok(low[toe] > -0.03 && low[toe] < 0.03, `${kind} ${side} toe ${(low[toe] * 100).toFixed(1)} cm`);
    }
  }
});
test('both hands really hold the sword, in every attack', () => {
  const { f, hold } = knight(), tip = new THREE.Vector3(), hand = new THREE.Vector3(), q = new THREE.Quaternion(); f.mixer.clipAction(f.clips.Sword_Idle).play();
  for (const kind of ['left', 'right', 'up', 'jab']) for (let k = 0; k <= 1; k += 0.25) {
    for (let i = 0; i < 30; i++) { f.animate(1 / 60); hold.apply(strike(kind, k), 0, 1, 1 / 60, { plant: 1 }); }
    f.weapon.updateWorldMatrix(true, false); tip.set(0, hold.grip, 0).applyMatrix4(f.weapon.matrixWorld); hand.copy(f.palms.L.position).applyMatrix4(f.palms.L.hand.matrixWorld);
    assert.ok(hand.distanceTo(tip) < 0.09, `${kind} ${k}: left hand is ${(hand.distanceTo(tip) * 100).toFixed(1)} cm away from the handle`);
  }
});
test('holding a pose never twists his back more and more', () => {
  const { f, hold } = knight(), spine = f.find('spine_003'), at = []; f.mixer.clipAction(f.clips.Sword_Idle).play();
  for (let i = 0; i < 300; i++) { f.animate(1 / 60); hold.apply(POSE.right[0], 0, 1, 1 / 60); if (i % 100 === 99) at.push(spine.getWorldQuaternion(new THREE.Quaternion())); }
  assert.ok(at[0].angleTo(at[2]) < 0.15, `${at[0].angleTo(at[2])}`);
});
