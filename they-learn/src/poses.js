// How enemies hold and swing their weapons. Numbers are metres from the chest: right, up, forward (as the enemy feels it).
import { Vector3, Quaternion } from 'three';
import { solveArm, setWorld, Arm } from './ik.js';

// hand = right hand, blade = where the weapon points, twist and lean = the back, drop and shift = the hips go down and forward,
// left = the free hand, slide = how far apart two hands are on a long handle.
const LEFT_REST = [-0.06, -0.36, 0.33], P = (hand, blade, twist = 0, lean = 0, drop = 0, shift = 0, left = LEFT_REST, slide = null) => ({ hand, blade, twist, lean, drop, shift, left, slide });
// Every attack: pull back, middle of the hit, end of the hit. Hands stay close to the body with bent elbows, and only go out in the hit itself.
// Guards are named after the swing they stop. 'left' stops a blade travelling to the player's left.
export const POSE = { // a long sword in two hands
  rest: P([0.05, -0.4, 0.3], [0.06, 0.64, 0.76], 0.15, 0.05, 0.06),
  carry: P([0.14, -0.42, 0.23], [0.18, 0.76, 0.63], -0.04, 0.03, 0.02),
  right: [P([0.26, -0.09, 0.17], [0.12, 0.91, -0.4], -0.51, -0.03, 0.06, -0.12), P([0.06, -0.25, 0.46], [0.26, 0.45, 0.85], 0.42, 0.14, 0.1, 0.1), P([-0.19, -0.45, 0.29], [-0.84, 0.19, 0.51], 0.99, 0.12, 0.12, 0.16)],
  left: [P([-0.07, -0.07, 0.23], [-0.2, 0.89, -0.42], 0.74, -0.02, 0.06, -0.12), P([0.02, -0.25, 0.49], [-0.31, 0.5, 0.81], 0.45, 0.14, 0.1, 0.1), P([0.29, -0.41, 0.23], [0.78, 0.1, 0.62], -0.25, 0.1, 0.12, 0.16)],
  up: [P([0.08, 0.19, 0.22], [-0.05, 0.67, -0.74], -0.04, -0.16, 0, -0.12), P([0.05, -0.08, 0.47], [-0.02, 0.76, 0.65], 0.4, 0.12, 0.07, 0.1), P([0.02, -0.47, 0.34], [-0.04, 0.02, 1], 0.47, 0.36, 0.2, 0.2)],
  jab: [P([0.16, -0.3, 0.09], [0.09, 0.4, 0.91], -0.39, -0.02, 0.09, -0.16), P([0.12, -0.3, 0.29], [0.03, 0.37, 0.93], 0.21, 0.12, 0.1, 0.08), P([0.05, -0.2, 0.51], [-0.02, 0.36, 0.93], 0.64, 0.2, 0.14, 0.28)],
  guard: { left: P([-0.07, -0.31, 0.32], [-0.14, 0.94, 0.32], 0.39, 0, 0.08), right: P([0.24, -0.32, 0.29], [0.16, 0.93, 0.34], -0.28, 0, 0.08), up: P([0.05, -0.45, 0.31], [-0.49, 0.14, 0.86], 0.04, 0.08, 0.13), down: P([0.13, 0.11, 0.36], [-0.84, 0.48, 0.25], -0.06, -0.04, 0.06), jab: P([0.06, -0.32, 0.35], [-0.24, 0.86, 0.45], 0.13, 0, 0.08) },
  stagger: P([0.2, -0.31, 0.17], [0.42, 0.72, 0.56], -0.28, -0.26, 0.02, -0.2),
};
const L1 = [-0.05, -0.3, 0.34], L2 = [-0.24, -0.46, 0.12];
export const AXE = { // one hand on the axe, the other one ready in front of the body
  rest: P([0.2, -0.36, 0.27], [-0.06, 0.81, 0.59], -0.19, 0.06, 0.05), carry: P([0.26, -0.61, 0.07], [-0.03, -0.18, 0.98], 0.05, 0.03, 0, 0, [-0.26, -0.6, 0.05]),
  right: [P([0.31, 0.03, 0.06], [0.19, 0.8, -0.57], -0.73, -0.03, 0.05, -0.12, L1), P([0.11, -0.18, 0.46], [0.45, 0.42, 0.79], 0.3, 0.14, 0.1, 0.1, L1), P([-0.17, -0.45, 0.24], [-0.84, 0, 0.54], 0.86, 0.14, 0.12, 0.16, L2)],
  left: [P([-0.1, -0.1, 0.24], [-0.4, 0.8, -0.44], 0.75, -0.02, 0.05, -0.12, L2), P([0.09, -0.22, 0.47], [-0.42, 0.53, 0.73], 0.3, 0.14, 0.1, 0.1, L2), P([0.35, -0.32, 0.21], [0.82, 0.15, 0.55], -0.59, 0.1, 0.12, 0.16, L1)],
  up: [P([0.2, 0.15, 0.04], [0, 0.74, -0.67], -0.3, -0.16, 0, -0.12, L1), P([0.13, -0.07, 0.48], [0.04, 0.77, 0.64], 0.27, 0.12, 0.07, 0.1, L1), P([0.07, -0.49, 0.31], [0.01, -0.2, 0.98], 0.52, 0.36, 0.2, 0.2, L2)],
  guard: { left: P([-0.1, -0.28, 0.37], [-0.25, 0.93, 0.27], 0.35, 0, 0.08), right: P([0.25, -0.27, 0.27], [0.1, 0.94, 0.31], -0.31, 0, 0.08), up: P([0.18, -0.46, 0.27], [-0.74, 0.12, 0.66], -0.02, 0.08, 0.13), down: P([0.24, 0.07, 0.34], [-0.61, 0.71, 0.34], -0.07, -0.04, 0.06), jab: P([0.08, -0.31, 0.34], [-0.35, 0.89, 0.3], 0.07, 0, 0.08) },
  stagger: P([0.34, -0.35, 0.13], [0.25, 0.46, 0.85], -0.23, -0.26, 0.02, -0.2, [-0.33, -0.3, 0.14]),
}; AXE.jab = AXE.up;
const H = (hand, blade, twist, lean, drop, shift, slide = 0.14) => P(hand, blade, twist, lean, drop, shift, LEFT_REST, slide);
export const MAUL = { // both hands wide apart on the long handle; they slide together in the hit, like someone chopping wood
  rest: H([0.2, -0.49, 0.14], [-0.38, 0.62, 0.68], -0.13, 0.06, 0.05, 0, 0.35), carry: H([0.19, -0.51, 0.12], [-0.48, 0.64, 0.59], -0.05, 0.04, 0.02, 0, 0.37),
  right: [H([0.2, -0.16, 0.25], [-0.04, 0.97, -0.25], -0.47, -0.03, 0.06, -0.12, 0.12), H([0.07, -0.3, 0.38], [0.17, 0.6, 0.78], 0.06, 0.16, 0.1, 0.12, 0.12), H([-0.05, -0.48, 0.2], [-0.8, 0.28, 0.54], 0.75, 0.14, 0.14, 0.18, 0.19)],
  left: [H([-0.03, -0.13, 0.26], [-0.2, 0.84, -0.5], 0.71, -0.02, 0.06, -0.12, 0.15), H([0.07, -0.28, 0.41], [-0.39, 0.47, 0.79], -0.04, 0.16, 0.1, 0.12, 0.12), H([0.22, -0.4, 0.16], [0.69, 0.18, 0.7], -0.63, 0.12, 0.14, 0.18, 0.12)],
  up: [H([0.13, 0.07, 0.21], [-0.24, 0.65, -0.72], 0, -0.18, 0, -0.14, 0.12), H([0.11, -0.17, 0.44], [-0.1, 0.83, 0.55], -0.09, 0.14, 0.08, 0.12, 0.12), H([0.05, -0.48, 0.26], [-0.08, 0.14, 0.99], 0, 0.42, 0.24, 0.24, 0.12)],
  guard: { left: H([0.01, -0.47, 0.23], [-0.28, 0.91, 0.31], 0.22, 0, 0.08, 0, 0.32), right: H([0.24, -0.51, 0.24], [0.01, 0.9, 0.45], -0.36, 0, 0.08, 0, 0.31), up: H([0.24, -0.47, 0.26], [-0.84, 0.19, 0.52], -0.03, 0.1, 0.13, 0, 0.39), down: H([0.24, 0.04, 0.25], [-0.96, 0.26, 0.06], 0.03, -0.05, 0.05, 0, 0.31), jab: H([0.14, -0.51, 0.26], [-0.33, 0.82, 0.46], 0.03, 0, 0.08, 0, 0.35) },
  stagger: H([0.21, -0.42, 0.14], [-0.12, 0.78, 0.61], -0.29, -0.24, 0.02, -0.2, 0.27),
}; MAUL.jab = MAUL.up;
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
export const mix = (a, b, t) => { const o = P(vec(a.hand, b.hand, t), vec(a.blade, b.blade, t), num(a.twist, b.twist, t), num(a.lean, b.lean, t), num(a.drop, b.drop, t), num(a.shift, b.shift, t), vec(a.left, b.left, t), b.slide == null ? a.slide : num(a.slide ?? b.slide, b.slide, t)); if (a.leftBlade || b.leftBlade) o.leftBlade = vec(a.leftBlade || [0, 0, 1], b.leftBlade || [0, 0, 1], t); return o; };
// k from 0 to 1 plays the hit: it starts slow, whips through the middle in one smooth curve, and slows down at the end.
export function strike(kind, k, set = POSE) {
  const [a, b, c] = set[kind], e = k * k * (3 - 2 * k), x = (1 - 2 * e) * (1 - e), y = 4 * e * (1 - e), z = e * (2 * e - 1), at = f => { const q = f(a), r = f(b), s = f(c); return Array.isArray(q) ? q.map((v, i) => v * x + r[i] * y + s[i] * z) : q * x + r * y + s * z; };
  const o = P(at(p => p.hand), at(p => p.blade), at(p => p.twist), at(p => p.lean), at(p => p.drop), at(p => p.shift), at(p => p.left), a.slide == null ? null : at(p => p.slide)); if (a.leftBlade) o.leftBlade = at(p => p.leftBlade); return o;
}

const UP = new Vector3(0, 1, 0), fwd = new Vector3(), rgt = new Vector3(), chest = new Vector3(), grip = new Vector3(), X = new Vector3(), Z = new Vector3(), pole = new Vector3(), second = new Vector3(), v = new Vector3();
const q = new Quaternion(), h = new Quaternion(), g = new Quaternion();
export class Holder {
  constructor(fighter, set = POSE) {
    const f = this.f = fighter, b = f.find; this.size = f.size; this.set = set; this.pose = set.rest; this.claws = set === CLAW;
    this.arm = { R: new Arm(f, 'R'), L: new Arm(f, 'L') };
    this.spine = ['spine_001', 'spine_002', 'spine_003'].map(b); this.hips = b('hips');
    this.legs = ['L', 'R'].map(s => ({ parts: { upper: b('thigh_' + s), fore: b('shin_' + s), hand: b('foot_' + s) }, side: s === 'L' ? -1 : 1, spot: new Vector3(), from: new Vector3(), to: new Vector3(), turn: new Quaternion(), t: 1 }));
    this.edge = new Vector3(1, 0, 0); this.last = new Vector3(); this.sharp = 0; this.spin = 0; this.plant = 0; this.grip = f.weapon ? f.weapon.userData.grip : 0; this.twoHands = f.weapon ? 1 : 0; this.oneEdge = set === AXE;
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
    const { R, L } = this.arm; g.setFromAxisAngle(UP, yaw); const turn = g.clone();
    if (this.claws) {
      for (const [a, at, to] of [[R, p.hand, p.blade], [L, p.left, p.leftBlade]]) { spot(grip, at); const f = way(new Vector3(), to), thumb = new Vector3().copy(rgt).multiplyScalar(-a.sgn).addScaledVector(UP, 0.35); a.free(grip, turn, { weight: w, chest, aim: f, thumb, dt }); }
      return;
    }
    spot(grip, p.hand); const blade = way(new Vector3(), p.blade), apart = (p.slide ?? this.grip) * S;
    // Nobody has rubber arms: when a hand can't reach the handle, the weapon comes closer.
    for (let n = 0; n < 4; n++) for (const [a, d] of two > 0.5 ? [[R, 0], [L, apart]] : [[R, 0]]) { a.upper.updateWorldMatrix(true, false); v.copy(grip).addScaledVector(blade, d); X.setFromMatrixPosition(a.upper.matrixWorld).sub(v); const far = X.length(), most = ((a.l1 + a.l2) * 0.95 + 0.06) * S; if (far > most) grip.addScaledVector(X, (far - most) / far); }
    // The sharp edge leads the movement.
    v.copy(grip).addScaledVector(blade, 0.6 * S); X.subVectors(v, this.last); this.last.copy(v); const fast = X.length() / Math.max(dt, 1e-4); if (fast > 1.2 && fast < 60) this.edge.lerp(X.normalize(), 1 - Math.exp(-20 * dt)); this.sharp += (Math.min(1, Math.max(0, (fast - 1.5) / 3)) - this.sharp) * (1 - Math.exp(-14 * dt));
    const edge = this.edge.clone().addScaledVector(blade, -this.edge.dot(blade)); if (edge.lengthSq() < 0.02) edge.copy(fwd).addScaledVector(blade, -fwd.dot(blade)); edge.normalize();
    const quick = 6 + 16 * this.sharp; R.hold(grip, blade, turn, dt, { weight: w, chest, edge, lead: 0.5 * this.sharp, oneEdge: this.oneEdge, quick });
    let a = Math.atan2(-edge.dot(Z.crossVectors(R.fingers, blade)), edge.dot(R.fingers)); if (!this.oneEdge) { if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; } a = Math.max(-0.6, Math.min(0.6, a)) * this.sharp; this.spin += (a - this.spin) * (1 - Math.exp(-20 * dt));
    if (this.f.weapon) this.f.weapon.quaternion.copy(this.f.palms.R.quaternion).multiply(q.setFromAxisAngle(v.set(0, 0, 1), -R.tilt)).multiply(q.setFromAxisAngle(UP, this.spin));
    if (two > 0.5) { L.hold(second.copy(grip).addScaledVector(blade, apart), blade, turn, dt, { weight: w, chest, quick }); this.f.grab('L'); }
    else { L.free(spot(second, p.left), turn, { weight: w * 0.92, chest, dt }); this.f.grab('L', 0.55); }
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
