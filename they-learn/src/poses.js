// How enemies hold and swing their weapons. Numbers are metres from the chest: right, up, forward (as the enemy feels it).
import { Vector3, Quaternion, Matrix4 } from 'three';
import { solveArm, setWorld } from './ik.js';

// hand = right hand, blade = where the weapon points, twist and lean = the back, drop and shift = the hips go down and forward.
const P = (hand, blade, twist = 0, lean = 0, drop = 0, shift = 0, left = null) => ({ hand, blade, twist, lean, drop, shift, left });
const LEFT_REST = [-0.27, -0.3, 0.26];
// Every attack: pull back, middle of the hit, end of the hit.
export const POSE = {
  rest: P([0.1, -0.43, 0.3], [-0.1, 0.66, 0.74], -0.12, 0.04, 0.04),
  carry: P([0.24, -0.42, 0.14], [0.12, 0.93, 0.3], -0.05, 0.02),
  right: [P([0.33, 0.1, -0.02], [0.5, 0.62, -0.6], -0.8, -0.04, 0.05, -0.12), P([0.14, -0.06, 0.5], [0.4, 0.0, 0.92], 0.05, 0.14, 0.1, 0.1), P([-0.27, -0.24, 0.28], [-0.93, -0.16, 0.32], 0.8, 0.12, 0.12, 0.16)],
  left: [P([-0.15, 0.1, 0.12], [-0.62, 0.62, -0.48], 0.85, -0.02, 0.05, -0.12), P([0.02, -0.06, 0.5], [-0.4, 0.0, 0.92], 0.0, 0.14, 0.1, 0.1), P([0.42, -0.16, 0.2], [0.94, -0.12, 0.3], -0.7, 0.1, 0.12, 0.16)],
  up: [P([0.05, 0.46, 0.02], [0.05, 0.5, -0.86], -0.2, -0.2, 0.0, -0.12), P([0.04, 0.24, 0.45], [0, 0.42, 0.9], 0, 0.12, 0.07, 0.1), P([0.02, -0.4, 0.42], [0, -0.42, 0.9], 0.12, 0.4, 0.2, 0.22)],
  jab: [P([0.24, -0.16, -0.08], [-0.14, 0.1, 0.98], -0.65, -0.03, 0.08, -0.16), P([0.12, -0.04, 0.34], [-0.03, 0.05, 1], -0.05, 0.12, 0.09, 0.08), P([0.04, 0.01, 0.58], [0, 0.03, 1], 0.42, 0.24, 0.14, 0.28)],
  // Guards, named after the swing they stop. 'left' stops a blade travelling to the player's left.
  guard: { left: P([-0.2, -0.26, 0.38], [-0.12, 0.97, 0.2], 0.3, 0, 0.08), right: P([0.32, -0.26, 0.36], [0.12, 0.97, 0.2], -0.3, 0, 0.08), up: P([0.22, -0.4, 0.4], [-0.9, 0.12, 0.42], 0, 0.06, 0.12), down: P([0.24, 0.2, 0.38], [-0.93, 0.18, 0.3], 0, -0.04, 0.05), jab: P([0.08, -0.32, 0.42], [-0.5, 0.84, 0.2], 0.08, 0, 0.08) },
  stagger: P([0.42, -0.2, 0.08], [0.8, 0.3, 0.5], -0.35, -0.3, 0.02, -0.2, [-0.42, -0.08, 0.12]),
};
// Claw poses: both hands, and where the fingers point.
const C = (right, rf, left, lf, twist, lean, drop, shift) => ({ hand: right, blade: rf, left, leftBlade: lf, twist, lean, drop, shift });
export const CLAW = {
  rest: C([0.25, -0.28, 0.3], [-0.1, -0.35, 0.93], [-0.27, -0.33, 0.24], [0.1, -0.4, 0.9], 0.1, 0.34, 0.1, 0),
  right: [C([0.5, 0.2, -0.05], [0.2, 0.8, 0.5], [-0.2, -0.2, 0.3], [0, 0, 1], -0.85, 0.05, 0.1, -0.12), C([0.22, 0.02, 0.52], [-0.3, 0, 0.95], [-0.3, -0.25, 0.1], [0, -0.3, 1], 0, 0.3, 0.14, 0.15), C([-0.28, -0.25, 0.34], [-0.9, -0.3, 0.3], [-0.42, -0.25, -0.1], [0, -0.6, 0.6], 0.8, 0.34, 0.16, 0.2)],
  left: [C([0.2, -0.2, 0.3], [0, 0, 1], [-0.5, 0.2, -0.05], [-0.2, 0.8, 0.5], 0.85, 0.05, 0.1, -0.12), C([0.3, -0.25, 0.1], [0, -0.3, 1], [-0.22, 0.02, 0.52], [0.3, 0, 0.95], 0, 0.3, 0.14, 0.15), C([0.42, -0.25, -0.1], [0, -0.6, 0.6], [0.28, -0.25, 0.34], [0.9, -0.3, 0.3], -0.8, 0.34, 0.16, 0.2)],
  up: [C([0.3, 0.42, 0.05], [0, 1, 0.1], [-0.3, 0.42, 0.05], [0, 1, 0.1], 0, -0.25, 0.2, -0.15), C([0.2, 0.24, 0.5], [0, 0.3, 0.95], [-0.2, 0.24, 0.5], [0, 0.3, 0.95], 0, 0.25, 0.05, 0.2), C([0.14, -0.3, 0.48], [0, -0.7, 0.7], [-0.14, -0.3, 0.48], [0, -0.7, 0.7], 0, 0.55, 0.22, 0.25)],
  stagger: C([0.45, 0, 0.1], [0.4, 0.5, 0.6], [-0.45, 0, 0.1], [-0.4, 0.5, 0.6], -0.3, -0.35, 0, -0.2),
}; CLAW.jab = CLAW.up; CLAW.guard = null; CLAW.carry = CLAW.rest;

const vec = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), num = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => { const o = P(vec(a.hand, b.hand, t), vec(a.blade, b.blade, t), num(a.twist, b.twist, t), num(a.lean, b.lean, t), num(a.drop, b.drop, t), num(a.shift, b.shift, t), vec(a.left || LEFT_REST, b.left || LEFT_REST, t)); if (a.leftBlade || b.leftBlade) o.leftBlade = vec(a.leftBlade || [0, 0, 1], b.leftBlade || [0, 0, 1], t); return o; };
// k from 0 to 1 plays the hit: it starts slow, whips through the middle in one smooth curve, and slows down at the end.
export function strike(kind, k, set = POSE) {
  const [a, b, c] = set[kind], e = k * k * (3 - 2 * k), x = (1 - 2 * e) * (1 - e), y = 4 * e * (1 - e), z = e * (2 * e - 1), at = f => { const q = f(a), r = f(b), s = f(c); return Array.isArray(q) ? q.map((v, i) => v * x + r[i] * y + s[i] * z) : q * x + r * y + s * z; };
  const o = P(at(p => p.hand), at(p => p.blade), at(p => p.twist), at(p => p.lean), at(p => p.drop), at(p => p.shift), at(p => p.left || LEFT_REST)); if (a.leftBlade) o.leftBlade = at(p => p.leftBlade); return o;
}

const UP = new Vector3(0, 1, 0), fwd = new Vector3(), rgt = new Vector3(), chest = new Vector3(), grip = new Vector3(), Y = new Vector3(), X = new Vector3(), Z = new Vector3(), pole = new Vector3(), wrist = new Vector3(), second = new Vector3(), v = new Vector3();
const q = new Quaternion(), h = new Quaternion(), g = new Quaternion(), m = new Matrix4();
export class Holder {
  constructor(fighter, set = POSE) {
    const f = this.f = fighter, b = f.find; this.size = f.size; this.set = set; this.pose = set.rest; this.claws = set === CLAW;
    this.arm = { R: { upper: b('upper_arm_R'), fore: b('forearm_R'), hand: b('hand_R') }, L: { upper: b('upper_arm_L'), fore: b('forearm_L'), hand: b('hand_L') } };
    this.spine = ['spine_001', 'spine_002', 'spine_003'].map(b); this.hips = b('hips');
    this.legs = ['L', 'R'].map(s => ({ parts: { upper: b('thigh_' + s), fore: b('shin_' + s), hand: b('foot_' + s) }, side: s === 'L' ? -1 : 1, spot: new Vector3(), from: new Vector3(), to: new Vector3(), turn: new Quaternion(), t: 1 }));
    this.edge = new Vector3(1, 0, 0); this.last = new Vector3(); this.plant = 0; this.grip = f.weapon ? f.weapon.userData.grip : 0; this.twoHands = f.weapon ? 1 : 0;
    this.back = { R: f.palms.R.quaternion.clone().invert(), L: f.palms.L.quaternion.clone().invert() };
  }
  // Puts one hand around a point. along = the direction of the handle, first = where the fingers go around it.
  hand(side, point, along, first, out, weight) {
    const a = this.arm[side], sgn = side === 'R' ? 1 : -1; Y.copy(along); X.copy(first).addScaledVector(Y, -first.dot(Y)); if (X.lengthSq() < 0.01) X.copy(fwd).addScaledVector(Y, -fwd.dot(Y)); X.normalize(); Z.crossVectors(X, Y);
    h.setFromRotationMatrix(m.makeBasis(X, Y, Z)).multiply(this.back[side]);
    wrist.copy(this.f.palms[side].position).multiplyScalar(this.size).applyQuaternion(h).negate().add(point);
    pole.copy(UP).multiplyScalar(-0.9).addScaledVector(rgt, 0.75 * sgn).addScaledVector(fwd, -0.3); solveArm(a, wrist, h, pole, weight);
  }
  // Call after the animation has moved the body. plant = 1 keeps the feet on the ground while the body swings.
  apply(pose, yaw, weight, dt, { speed = 26, plant = 0, two = this.twoHands } = {}) {
    this.pose = mix(this.pose, pose, 1 - Math.exp(-speed * dt)); const p = this.pose, S = this.size; if (weight < 0.01) { this.plant = 0; return; }
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); rgt.set(-fwd.z, 0, fwd.x);
    this.feet(dt, plant); const w = weight;
    // The hips carry the weight: down, forward, and turning with the swing.
    this.hips.getWorldPosition(v).addScaledVector(UP, -p.drop * S * w).addScaledVector(fwd, p.shift * S * w); this.hips.parent.worldToLocal(v); this.hips.position.copy(v); this.hips.updateMatrixWorld(true);
    setWorld(this.hips, q.setFromAxisAngle(UP, p.twist * 0.3 * w).multiply(this.hips.getWorldQuaternion(h))); this.standOn();
    for (const b of this.spine) { q.setFromAxisAngle(UP, p.twist * 0.7 / 3 * w).premultiply(h.setFromAxisAngle(rgt, -p.lean / 3 * w)); setWorld(b, q.multiply(b.getWorldQuaternion(h))); }
    chest.setFromMatrixPosition(this.spine[2].matrixWorld).addScaledVector(UP, 0.17 * S);
    const spot = (o, a) => o.copy(chest).addScaledVector(rgt, a[0] * S).addScaledVector(UP, a[1] * S).addScaledVector(fwd, a[2] * S), way = (o, a) => o.set(0, 0, 0).addScaledVector(rgt, a[0]).addScaledVector(UP, a[1]).addScaledVector(fwd, a[2]).normalize();
    if (this.claws) {
      for (const [side, a, b] of [['R', p.hand, p.blade], ['L', p.left, p.leftBlade]]) { spot(grip, a); const f = way(new Vector3(), b), across = new Vector3().copy(rgt).multiplyScalar(side === 'R' ? -1 : 1).addScaledVector(UP, 0.35); across.addScaledVector(f, -across.dot(f)).normalize(); this.hand(side, grip, across, f, null, w); }
      return;
    }
    spot(grip, p.hand); const blade = way(new Vector3(), p.blade);
    // The sharp edge leads the movement.
    X.subVectors(grip, this.last); this.last.copy(grip); if (X.length() > 1.5 * dt) this.edge.lerp(X.normalize(), 1 - Math.exp(-14 * dt));
    const edge = X.copy(this.edge).clone(); edge.addScaledVector(blade, -edge.dot(blade)); if (edge.lengthSq() < 0.01) edge.copy(rgt); 
    v.setFromMatrixPosition(this.arm.R.fore.matrixWorld).sub(grip).negate(); if (v.dot(edge) < 0) edge.negate(); // hold it the way that twists the wrist less
    this.hand('R', grip, blade, edge, null, w);
    second.copy(grip).addScaledVector(blade, this.grip * S);
    if (two > 0.01) { v.setFromMatrixPosition(this.arm.L.fore.matrixWorld).sub(second).negate(); this.hand('L', second, blade, v.clone(), null, w * two); this.f.grab('L'); }
    if (two < 0.99) { spot(second, p.left || LEFT_REST); this.hand('L', second, way(new Vector3(), [0.5, 0.7, 0.5]), v.copy(fwd).addScaledVector(rgt, 0.5).clone(), null, w * (1 - two) * 0.85); }
    this.f.grab('R');
  }
  // Each foot stays where it is until the body has moved too far, then it takes a step.
  feet(dt, plant) {
    const start = plant && !this.plant; this.plant = plant;
    for (const l of this.legs) {
      l.anim = (l.anim || new Vector3()).setFromMatrixPosition(l.parts.hand.matrixWorld); l.parts.hand.getWorldQuaternion(g); if (!l.quat) l.quat = new Quaternion(); 
      if (!plant || start) { l.spot.copy(l.anim); l.quat.copy(g); l.t = 1; continue; }
      const other = this.legs.find(o => o !== l);
      if (l.t >= 1 && other.t >= 1 && Math.hypot(l.anim.x - l.spot.x, l.anim.z - l.spot.z) > 0.2 * this.size) { l.t = 0; l.from.copy(l.spot); }
      if (l.t < 1) { l.t = Math.min(1, l.t + dt / 0.17); const e = l.t * l.t * (3 - 2 * l.t); l.spot.lerpVectors(l.from, l.anim, e); l.spot.y = l.anim.y + Math.sin(l.t * Math.PI) * 0.09 * this.size; l.quat.slerp(g, e); } else l.spot.y = l.anim.y;
    }
  }
  standOn() { for (const l of this.legs) { pole.copy(fwd).addScaledVector(rgt, l.side * 0.25); solveArm(l.parts, l.spot, l.quat, pole, 1); } }
}
