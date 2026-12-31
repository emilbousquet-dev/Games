// What you see of yourself: two armoured arms holding the sword exactly where the mouse puts it.
import * as THREE from 'three';
import { makeFighter } from './fighter.js';
import { Arm } from './ik.js';

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), grip = new THREE.Vector3(), edge = new THREE.Vector3(), d = new THREE.Vector3(), camQ = new THREE.Quaternion(), m = new THREE.Matrix4(), base = new THREE.Vector3(), spin = new THREE.Quaternion(), AXIS = new THREE.Vector3(0, 1, 0), TILT = new THREE.Vector3(0, 0, 1);
export class View {
  constructor(data, materials, camera, weapon = 'sword') {
    const f = this.f = makeFighter(data, 'arms', materials, { weapon }), b = f.find; this.camera = camera; camera.add(f.root); f.root.rotation.y = Math.PI; for (const x of [...f.meshes, ...(f.weapon?.children || [])]) { x.castShadow = false; x.frustumCulled = false; }
    this.arm = { R: new Arm(f, 'R'), L: new Arm(f, 'L') };
    f.root.updateMatrixWorld(true); const l = new THREE.Vector3().setFromMatrixPosition(this.arm.L.upper.matrixWorld), r = new THREE.Vector3().setFromMatrixPosition(this.arm.R.upper.matrixWorld); camera.updateMatrixWorld(true); m.copy(camera.matrixWorld).invert(); this.mid = l.add(r).multiplyScalar(0.5).applyMatrix4(m); // middle of the shoulders
    this.bob = new THREE.Vector3(); this.turn = 0; this.edge = 0; this.reach = f.weapon ? f.weapon.userData.tip - 0.14 : 0.87; this.first = true;
  }
  // Call after the camera and the sword have moved.
  update(dt, sword) {
    const c = this.camera, f = this.f; c.updateMatrixWorld(true); c.getWorldQuaternion(camQ);
    // The shoulders lean into the swing, so the arms are always long enough.
    d.copy(sword.hand).add(this.bob); base.set(0, -0.3, 0.1); X.copy(d).sub(base); const far = X.length(), L = 0.52; if (far > L) { base.addScaledVector(X, (far - L) / far); base.y -= (far - L) * 0.5; } // the shoulders stay low and behind the eyes this.turn += (-sword.ax * 0.45 - this.turn) * (1 - Math.exp(-14 * dt));
    f.root.rotation.y = Math.PI + this.turn; X.copy(this.mid).applyAxisAngle(AXIS, this.turn); f.root.position.copy(base).sub(X); f.root.updateMatrixWorld(true);
    grip.copy(d).applyMatrix4(c.matrixWorld); const along = Z.copy(sword.dir).transformDirection(c.matrixWorld).clone();
    const facing = spin.setFromAxisAngle(AXIS, Math.PI).premultiply(camQ).clone(); // a camera looks along -z, a body along +z
    // The sharp edge turns toward the movement, as far as a wrist can.
    const cx = Math.cos(sword.ax), sx = Math.sin(sword.ax), cy = Math.cos(sword.ay), sy = Math.sin(sword.ay), u = Math.cos(sword.roll), n = Math.sin(sword.roll); edge.set(cx * cy * u - sx * sy * n, cy * n, sx * cy * u + cx * sy * n).transformDirection(c.matrixWorld); edge.addScaledVector(along, -edge.dot(along)); const ok = edge.lengthSq() > 0.02; edge.normalize();
    const R = this.arm.R.hold(grip, along, facing, dt, { edge: ok ? edge : null, lead: 0.35, quick: 26 }); let a = ok ? Math.atan2(-edge.dot(Z.crossVectors(R.fingers, along)), edge.dot(R.fingers)) : 0; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; a = Math.max(-0.7, Math.min(0.7, a)); this.edge = this.first ? a : this.edge + (a - this.edge) * (1 - Math.exp(-20 * dt)); f.grab('R');
    if (f.weapon) { f.weapon.quaternion.copy(f.palms.R.quaternion).multiply(spin.setFromAxisAngle(TILT, -R.tilt)).multiply(spin.setFromAxisAngle(AXIS, this.edge)); this.arm.L.hold(grip.addScaledVector(along, f.weapon.userData.grip), along, facing, dt, { quick: 26 }); f.grab('L'); }
    this.first = false; f.root.updateMatrixWorld(true);
  }
}
