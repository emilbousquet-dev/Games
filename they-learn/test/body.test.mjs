import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { readFighter, makeFighter } from '../src/fighter.js';
import { Cape } from '../src/cape.js';
import { Holder, POSE, strike } from '../src/poses.js';

const file = fs.readFileSync(new URL('../assets/fighter.bin', import.meta.url)), data = readFighter(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const material = new THREE.MeshBasicMaterial(), materials = new Proxy({ eyes: material }, { get: () => material });
const knight = () => { const f = makeFighter(data, materials); return { f, hold: new Holder(f), cape: new Cape(f, data, material) }; };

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

test('his feet are flat on the ground', () => {
  const part = data.armor.filter(p => /^foot/.test(p.name)); assert.equal(part.length, 2);
  for (const p of part) { const a = p.geometry.attributes.position; let toe = 9, heel = 9, front = -9, rear = 9; for (let i = 0; i < a.count; i++) { front = Math.max(front, a.getZ(i)); rear = Math.min(rear, a.getZ(i)); } for (let i = 0; i < a.count; i++) { const z = (a.getZ(i) - rear) / (front - rear); if (z > 0.6) toe = Math.min(toe, a.getY(i)); if (z < 0.3) heel = Math.min(heel, a.getY(i)); } assert.ok(Math.abs(toe - heel) < 0.03, `${p.name} heel ${heel.toFixed(3)} toe ${toe.toFixed(3)}`); }
});
test('the armour plates over the belly never open a gap', () => {
  const chest = data.armor.find(p => p.name === 'chest'); assert.ok(chest); const skins = new Set(), g = chest.geometry.attributes; for (let i = 0; i < g.skinIndex.count; i++) skins.add([g.skinIndex.getX(i), g.skinWeight.getX(i).toFixed(2)].join()); assert.ok(skins.size >= 4, 'plates follow different parts of the back');
});

test('holding a pose never twists his back more and more', () => {
  const { f, hold } = knight(), spine = f.find('spine_003'), at = []; f.mixer.clipAction(f.clips.Sword_Idle).play();
  for (let i = 0; i < 300; i++) { f.animate(1 / 60); hold.apply(POSE.right[0], 0, 1, 1 / 60); if (i % 100 === 99) at.push(spine.getWorldQuaternion(new THREE.Quaternion())); }
  assert.ok(at[0].angleTo(at[2]) < 0.15, `${at[0].angleTo(at[2])}`);
});
