// What you see of yourself: two armoured arms holding the sword exactly where the mouse puts it.
import * as THREE from 'three';
import { makeFighter } from './fighter.js';
import { solveArm } from './ik.js';

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), grip = new THREE.Vector3(), edge = new THREE.Vector3(), wrist = new THREE.Vector3(), pole = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), camQ = new THREE.Quaternion(), m = new THREE.Matrix4(), base = new THREE.Vector3(), spin = new THREE.Quaternion(), AXIS = new THREE.Vector3(0, 1, 0);
export class View {
  constructor(data, materials, camera, weapon = 'sword') {
    const f = this.f = makeFighter(data, 'arms', materials, { weapon }), b = f.find; this.camera = camera; camera.add(f.root); f.root.rotation.y = Math.PI; for (const x of [...f.meshes, ...(f.weapon?.children || [])]) { x.castShadow = false; x.frustumCulled = false; }
    this.arm = Object.fromEntries(['R', 'L'].map(s => [s, { upper: b('upper_arm_' + s), fore: b('forearm_' + s), hand: b('hand_' + s) }])); this.back = { R: f.palms.R.quaternion.clone().invert(), L: f.palms.L.quaternion.clone().invert() };
    f.root.updateMatrixWorld(true); const l = new THREE.Vector3().setFromMatrixPosition(this.arm.L.upper.matrixWorld), r = new THREE.Vector3().setFromMatrixPosition(this.arm.R.upper.matrixWorld); camera.updateMatrixWorld(true); m.copy(camera.matrixWorld).invert(); this.mid = l.add(r).multiplyScalar(0.5).applyMatrix4(m); // middle of the shoulders
    this.bob = new THREE.Vector3(); this.turn = 0; this.finger = { R: new THREE.Vector3(0, 0, -1), L: new THREE.Vector3(0, 0, -1) }; this.reach = f.weapon ? f.weapon.userData.tip - 0.14 : 0.87; this.first = true;
  }
  hand(side, point, along, dt) {
    const a = this.arm[side], s = side === 'R' ? 1 : -1; X.setFromMatrixPosition(a.fore.matrixWorld).sub(point).negate().normalize(); // fingers go around the handle in the way that is easiest for the wrist
    this.finger[side].lerp(X, this.first ? 1 : 1 - Math.exp(-18 * dt)); Y.copy(along); X.copy(this.finger[side]).addScaledVector(Y, -this.finger[side].dot(Y)); if (X.lengthSq() < 0.01) X.set(0, 0, -1).applyQuaternion(camQ).addScaledVector(Y, 0.2); X.normalize(); Z.crossVectors(X, Y);
    q.setFromRotationMatrix(m.makeBasis(X, Y, Z)); const palm = X.clone(); q.multiply(this.back[side]); wrist.copy(this.f.palms[side].position).applyQuaternion(q).negate().add(point); pole.set(0.7 * s, -1, 0.25).applyQuaternion(camQ); solveArm(a, wrist, q.clone(), pole, 1); this.f.grab(side); return palm;
  }
  // Call after the camera and the sword have moved.
  update(dt, sword) {
    const c = this.camera, f = this.f; c.updateMatrixWorld(true); c.getWorldQuaternion(camQ);
    // The shoulders lean into the swing, so the arms are always long enough.
    d.copy(sword.hand).add(this.bob); base.set(0, -0.3, 0.06); X.copy(d).sub(base); const far = X.length(), L = 0.42; if (far > L) base.addScaledVector(X, (far - L) / far); this.turn += (-sword.ax * 0.45 - this.turn) * (1 - Math.exp(-14 * dt));
    f.root.rotation.y = Math.PI + this.turn; X.copy(this.mid).applyAxisAngle(AXIS, this.turn); f.root.position.copy(base).sub(X); f.root.updateMatrixWorld(true);
    grip.copy(d).applyMatrix4(c.matrixWorld); const along = Z.copy(sword.dir).transformDirection(c.matrixWorld).clone();
    const palm = this.hand('R', grip, along, dt);
    // Turn the sharp edge toward the movement.
    const cx = Math.cos(sword.ax), sx = Math.sin(sword.ax), cy = Math.cos(sword.ay), sy = Math.sin(sword.ay), u = Math.cos(sword.roll), n = Math.sin(sword.roll); edge.set(cx * cy * u - sx * sy * n, cy * n, sx * cy * u + cx * sy * n).transformDirection(c.matrixWorld); edge.addScaledVector(along, -edge.dot(along));
    if (f.weapon) { let a = edge.lengthSq() > 0.02 ? Math.atan2(-edge.dot(Z.crossVectors(palm, along)), edge.dot(palm)) : 0; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; this.edge = this.first ? a : this.edge + Math.atan2(Math.sin(2 * (a - this.edge)), Math.cos(2 * (a - this.edge))) / 2 * (1 - Math.exp(-25 * dt)); f.weapon.quaternion.copy(f.palms.R.quaternion).multiply(spin.setFromAxisAngle(AXIS, this.edge)); }
    if (f.weapon) this.hand('L', grip.addScaledVector(along, f.weapon.userData.grip), along, dt);
    this.first = false; f.root.updateMatrixWorld(true);
  }
}
