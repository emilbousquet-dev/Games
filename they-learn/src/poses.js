// Sword poses for enemies. Numbers are metres from the chest: right, up, forward (as the enemy feels it).
import { Vector3, Quaternion, Matrix4 } from 'three';
import { solveArm, setWorld } from './ik.js';

const P = (hand, blade, twist = 0, lean = 0) => ({ hand, blade, twist, lean });
export const POSE = {
  rest: P([0.3, -0.36, 0.3], [-0.2, 0.55, 0.8]),
  // Every attack: pull back, middle of the hit, end of the hit.
  right: [P([0.6, 0.12, -0.12], [0.35, 0.72, -0.6], -0.75, -0.08), P([0.22, -0.02, 0.56], [0.25, 0.02, 1], 0.05, 0.16), P([-0.36, -0.22, 0.3], [-0.95, -0.12, 0.3], 0.75, 0.12)],
  left: [P([-0.3, 0.14, 0.24], [-0.6, 0.6, -0.5], 0.8, -0.05), P([0.1, 0, 0.56], [-0.25, 0.02, 1], 0, 0.16), P([0.62, -0.16, 0.2], [0.95, -0.1, 0.3], -0.6, 0.1)],
  up: [P([0.16, 0.58, -0.02], [0.05, 0.62, -0.78], -0.25, -0.2), P([0.1, 0.18, 0.54], [0, 0.35, 0.94], 0.05, 0.16), P([0.05, -0.42, 0.44], [0, -0.55, 0.83], 0.15, 0.42)],
  jab: [P([0.36, -0.1, -0.16], [-0.1, 0.06, 1], -0.6, -0.05), P([0.14, 0, 0.42], [-0.02, 0.03, 1], 0.1, 0.14), P([0.06, 0.03, 0.62], [0, 0.02, 1], 0.4, 0.26)],
  // Guards, named after the swing they stop. 'left' stops a blade travelling to the player's left.
  guard: { left: P([-0.3, -0.2, 0.42], [-0.08, 0.98, 0.18], 0.25), right: P([0.36, -0.2, 0.4], [0.08, 0.98, 0.18], -0.25), up: P([0.3, -0.35, 0.42], [-0.92, 0.05, 0.38], 0), down: P([0.32, 0.26, 0.4], [-0.96, 0.1, 0.25], 0, -0.05), jab: P([0.1, -0.3, 0.44], [-0.45, 0.86, 0.24], 0.05) },
};
const mixPose = (a, b, t) => P(a.hand.map((v, i) => v + (b.hand[i] - v) * t), a.blade.map((v, i) => v + (b.blade[i] - v) * t), a.twist + (b.twist - a.twist) * t, a.lean + (b.lean - a.lean) * t);
export const mix = mixPose;
// k from 0 to 1 plays the hit: it starts slow, then whips through.
export function strike(kind, k) { const p = POSE[kind], e = k * k * (3 - 2 * k); return e < 0.5 ? mixPose(p[0], p[1], e * 2) : mixPose(p[1], p[2], e * 2 - 1); }

const up = new Vector3(0, 1, 0), fwd = new Vector3(), rgt = new Vector3(), chest = new Vector3(), grip = new Vector3(), Y = new Vector3(), X = new Vector3(), Z = new Vector3(), pole = new Vector3(), wrist = new Vector3();
const q = new Quaternion(), h = new Quaternion(), m = new Matrix4();
export class Holder {
  constructor(fighter, size = 1) {
    this.f = fighter; this.size = size; this.arm = { upper: fighter.find('upper_arm_R'), fore: fighter.find('forearm_R'), hand: fighter.find('hand_R') };
    this.spine = ['spine_001', 'spine_002', 'spine_003'].map(fighter.find); this.pose = POSE.rest; this.edge = new Vector3(1, 0, 0);
    this.off = fighter.sword.position.clone(); this.back = fighter.sword.quaternion.clone().invert(); this.last = new Vector3();
  }
  // Call after the animation has moved the body.
  apply(pose, yaw, weight, dt) {
    this.pose = mixPose(this.pose, pose, 1 - Math.exp(-28 * dt)); const p = this.pose; if (weight < 0.01) return;
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); rgt.set(-fwd.z, 0, fwd.x);
    for (const b of this.spine) { q.setFromAxisAngle(up, p.twist / 3 * weight).premultiply(h.setFromAxisAngle(rgt, -p.lean / 3 * weight)); setWorld(b, q.multiply(b.getWorldQuaternion(h))); }
    chest.setFromMatrixPosition(this.spine[2].matrixWorld).addScaledVector(up, 0.17 * this.size);
    grip.copy(chest).addScaledVector(rgt, p.hand[0] * this.size).addScaledVector(up, p.hand[1] * this.size).addScaledVector(fwd, p.hand[2] * this.size);
    Y.set(0, 0, 0).addScaledVector(rgt, p.blade[0]).addScaledVector(up, p.blade[1]).addScaledVector(fwd, p.blade[2]).normalize();
    // The sharp edge leads the movement.
    X.subVectors(grip, this.last); this.last.copy(grip); if (X.length() > 1.5 * dt) this.edge.lerp(X.normalize(), 1 - Math.exp(-14 * dt));
    X.copy(this.edge).addScaledVector(Y, -this.edge.dot(Y)); if (X.lengthSq() < 0.01) X.copy(rgt).addScaledVector(Y, -rgt.dot(Y)); X.normalize(); Z.crossVectors(X, Y);
    // Pick the way of holding it that twists the wrist less.
    const fore = pole.setFromMatrixPosition(this.arm.fore.matrixWorld).sub(grip).negate(); if (fore.dot(X) < 0) { X.negate(); Z.negate(); }
    h.setFromRotationMatrix(m.makeBasis(X, Y, Z)).multiply(this.back);
    wrist.copy(this.off).multiplyScalar(this.size).applyQuaternion(h).negate().add(grip);
    pole.copy(up).multiplyScalar(-0.9).addScaledVector(rgt, 0.75).addScaledVector(fwd, -0.25);
    solveArm(this.arm, wrist, h, pole, weight);
  }
}
