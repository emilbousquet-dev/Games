// Bends an arm so the hand reaches a point: this puts the sword exactly where we want it.
import { Vector3, Quaternion, Matrix4 } from 'three';

const S = new Vector3(), E = new Vector3(), W = new Vector3(), dir = new Vector3(), side = new Vector3(), goal = new Vector3(), a = new Vector3(), b = new Vector3();
const world = new Quaternion(), parent = new Quaternion(), turn = new Quaternion();

export function setWorld(bone, quat, weight = 1) {
  bone.parent.getWorldQuaternion(parent).invert();
  bone.quaternion.slerp(parent.multiply(quat), weight); bone.updateMatrixWorld(true);
}
function aim(bone, from, to, weight) {
  turn.setFromUnitVectors(from.normalize(), to.normalize());
  setWorld(bone, turn.multiply(bone.getWorldQuaternion(world)), weight);
}

export function solveArm({ upper, fore, hand }, wrist, handQuat, pole, weight = 1) {
  upper.updateWorldMatrix(true, true);
  S.setFromMatrixPosition(upper.matrixWorld); E.setFromMatrixPosition(fore.matrixWorld); W.setFromMatrixPosition(hand.matrixWorld);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(W);
  dir.subVectors(wrist, S); const d = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.01, dir.length())); dir.normalize();
  goal.copy(S).addScaledVector(dir, d);
  side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const c = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  a.subVectors(E, S); b.copy(dir).multiplyScalar(c * l1).addScaledVector(side, Math.sqrt(1 - c * c) * l1);
  aim(upper, a, b, weight);
  E.setFromMatrixPosition(fore.matrixWorld); W.setFromMatrixPosition(hand.matrixWorld);
  aim(fore, a.subVectors(W, E), b.subVectors(goal, E), weight);
  setWorld(hand, handQuat, weight);
}

// A real arm. The elbow bends only one way, the forearm turns a little, and the wrist stays nearly straight.
// Every frame it looks for the most comfortable way to hold the handle, starting from how it held it before.
const G = new Vector3(), Y = new Vector3(), px = new Vector3(), py = new Vector3(), pz = new Vector3(), D = new Vector3(), sd = new Vector3(), du = new Vector3(), df = new Vector3(), N = new Vector3(), F = new Vector3(), fu = new Vector3(), pole = new Vector3(), out = new Vector3(), up = new Vector3(), fw = new Vector3(), mid = new Vector3(), t1 = new Vector3(), t2 = new Vector3(), lead = new Vector3();
const M = new Matrix4(), Q = new Quaternion(), T = new Quaternion(), body = new Quaternion(), back = new Quaternion(), LIMIT = { twist: 1.35, bend: 0.7, side: 0.42 };
const over = (x, lim) => { const k = Math.abs(x) / lim; return k * k * 0.35 + (k > 1 ? (k - 1) * 6 : 0); };
export class Arm {
  constructor(f, side) { Object.assign(this, f.arms[side]); this.sgn = side === 'R' ? 1 : -1; this.size = f.size; this.X = new Vector3(0, 0, 1); this.s = new Vector3(0, -1, 0); this.tilt = 0.25; this.goal = { X: new Vector3(0, 0, 1), s: new Vector3(0, -1, 0), tilt: 0.25 }; this.fresh = true; this.turn = 0; this.wrist = [0, 0, 0]; this.bend = 0; this.scan = 0; }
  // How uncomfortable is this way of holding? X = where the fingers go, tilt = how the handle lies in the hand, s = where the elbow points.
  test(X, tilt, s) {
    const c = Math.cos(tilt), n = Math.sin(tilt), o = this.offset, l1 = this.l1 * this.size, l2 = this.l2 * this.size;
    px.copy(X).multiplyScalar(c).addScaledVector(Y, n); py.copy(Y).multiplyScalar(c).addScaledVector(X, -n); pz.crossVectors(px, py);
    D.copy(G).addScaledVector(px, -o.x * this.size).addScaledVector(py, -o.y * this.size).addScaledVector(pz, -o.z * this.size).sub(S);
    return this.elbow(s, l1, l2) + this.comfort() + ((tilt - 0.25) / 0.4) ** 2 * 0.12 + (this.lead ? this.lead * (1 - (this.oneEdge ? X.dot(lead) : Math.abs(X.dot(lead)))) : 0);
  }
  // D goes from the shoulder to the wrist. Finds the elbow, and the price of putting it there.
  elbow(s, l1, l2) {
    const far = D.length() || 1e-4, x = far / (l1 + l2), d = Math.min((l1 + l2) * (this.soft && x > 0.78 ? 0.78 + 0.15 * (1 - Math.exp((0.78 - x) / 0.15)) : this.most), Math.max(Math.abs(l1 - l2) + 0.05, far)); D.multiplyScalar(1 / far);
    sd.copy(s).addScaledVector(D, -s.dot(D)); if (sd.lengthSq() < 1e-6) sd.set(D.y, -D.x, 0.01); sd.normalize();
    const c = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), h = Math.sqrt(1 - c * c); du.copy(D).multiplyScalar(c).addScaledVector(sd, h); df.copy(D).multiplyScalar(d).addScaledVector(du, -l1).normalize();
    N.crossVectors(sd, D).normalize(); F.crossVectors(N, df); this.bend = Math.acos(Math.min(1, Math.max(-1, du.dot(df)))); this.far = far / (l1 + l2);
    t1.copy(pole).addScaledVector(D, -pole.dot(D)); let cost = 1.5 * (t1.length() - sd.dot(t1)) + Math.max(0, this.far - 0.96) * 30;
    if (this.chest) { t2.copy(S).addScaledVector(du, l1).sub(mid); const side = t2.dot(out), front = t2.dot(fw); if (front < 0.16 * this.size) cost += Math.max(0, 0.2 * this.size - side) * 9; } // elbows can't go through the chest
    return cost;
  }
  comfort() {
    M.set(px.dot(df), py.dot(df), pz.dot(df), 0, px.dot(F), py.dot(F), pz.dot(F), 0, px.dot(N), py.dot(N), pz.dot(N), 0, 0, 0, 0, 1); Q.setFromRotationMatrix(M); if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w);
    const k = Math.hypot(Q.x, Q.w) || 1e-6, w = this.wrist; w[0] = 2 * Math.atan2(Q.x, Q.w); T.set(-Q.x / k, 0, 0, Q.w / k).multiply(Q); w[1] = 2 * Math.atan2(T.y, T.w); w[2] = 2 * Math.atan2(T.z, T.w);
    return over(w[0], LIMIT.twist) + over(w[1], LIMIT.bend) + over(w[2] + 0.1, LIMIT.side);
  }
  ready(bodyQuat, point, chest) {
    body.copy(bodyQuat); back.copy(body).invert(); up.set(0, 1, 0).applyQuaternion(body); fw.set(0, 0, 1).applyQuaternion(body); out.set(-this.sgn, 0, 0).applyQuaternion(body); G.copy(point); this.chest = !!chest; this.upper.updateWorldMatrix(true, true); S.setFromMatrixPosition(this.upper.matrixWorld);
    if (chest) { // the shoulder goes up and forward with the arm
      mid.copy(chest); t1.subVectors(G, S).divideScalar((this.l1 + this.l2) * this.size); const e = Math.min(0.5, Math.max(-0.04, (t1.dot(up) + 0.35) * 0.36)), p = Math.min(0.36, Math.max(-0.22, t1.dot(fw) * 0.3 - t1.dot(out) * 0.24 - 0.06));
      Q.setFromAxisAngle(t2.crossVectors(out, up), e).premultiply(T.setFromAxisAngle(t1.crossVectors(out, fw), p)); setWorld(this.clav, Q.multiply(this.clav.getWorldQuaternion(world)), this.weight); S.setFromMatrixPosition(this.upper.matrixWorld);
    }
    pole.copy(up).multiplyScalar(-1).addScaledVector(out, 0.5).addScaledVector(fw, -0.12);
  }
  // Holds a handle at a point. along = where the blade goes.
  hold(point, along, bodyQuat, dt, { weight = 1, chest = null, edge = null, lead: k = 0, oneEdge = false, quick = 7 } = {}) {
    this.weight = weight; this.most = 0.985; this.soft = false; this.ready(bodyQuat, point, chest); Y.copy(along); if (edge) lead.copy(edge); this.lead = edge ? k : 0; this.oneEdge = oneEdge; const g = this.goal, flat = (v, q) => { a.copy(v).applyQuaternion(q); return a; };
    const X = new Vector3(), s = new Vector3(), bX = new Vector3(), bs = new Vector3(), across = v => { v.addScaledVector(Y, -v.dot(Y)); if (v.lengthSq() < 1e-4) v.copy(fw).addScaledVector(Y, -fw.dot(Y)).addScaledVector(out, 0.02); return v.normalize(); };
    let best = 1e9, tilt = g.tilt; const attempt = (x, t, e, margin = 1) => { const c = this.test(x, t, e); if (c < best * margin - 0.002) { best = c; bX.copy(x); bs.copy(e); tilt = t; } };
    if (this.fresh) { for (let i = 0; i < 24; i++) for (let j = -3; j <= 3; j++) for (const t of [0.1, 0.35, 0.58]) { across(X.copy(fw)).applyAxisAngle(Y, i / 24 * Math.PI * 2); s.copy(pole).normalize().applyAxisAngle(t1.subVectors(G, S).normalize().clone(), j * 0.3); attempt(X, t, s); } }
    else {
      bX.copy(g.X).applyQuaternion(body); across(bX); bs.copy(g.s).applyQuaternion(body).normalize(); best = this.test(bX, tilt, bs);
      // The natural grip: fingers follow the forearm, and the elbow hangs down or away from the blade. Much better than now? Then change to it.
      for (let n = 0; n < 3; n++) { s.copy(pole).normalize(); if (n === 1) s.lerp(t1.copy(Y).negate(), 0.5).normalize(); if (n === 2) s.copy(bs); this.test(X.copy(bX), 0.4, s); X.copy(df).addScaledVector(Y, -df.dot(Y)); if (X.lengthSq() > 0.01) { X.normalize(); attempt(X, X.dot(df) > 0.8 ? 0.3 : 0.58, s, 0.75); } }
      this.scan = (this.scan + 7) % 72; across(X.copy(fw)).applyAxisAngle(Y, (this.scan % 24) / 24 * Math.PI * 2); s.copy(pole).normalize().applyAxisAngle(t1.subVectors(G, S).normalize().clone(), ((this.scan / 24 | 0) - 1) * 0.5); attempt(X, 0.4, s, 0.6);
    }
    for (const step of this.fresh ? [0.15, 0.08, 0.04, 0.04, 0.02] : [0.16, 0.05]) {
      for (const d of [-step, step]) { X.copy(bX).applyAxisAngle(Y, d); attempt(X, tilt, s.copy(bs)); }
      const line = t1.subVectors(G, S).normalize().clone(); for (const d of [-step, step]) { s.copy(bs).applyAxisAngle(line, d); attempt(X.copy(bX), tilt, s); }
      for (const d of [-step, step]) if (tilt + d > -0.15 && tilt + d < 0.62) attempt(X.copy(bX), tilt + d, s.copy(bs));
    }
    g.X.copy(flat(bX, back)); g.s.copy(flat(bs, back)); g.tilt = tilt; const e = this.fresh ? 1 : 1 - Math.exp(-22 * dt), calm = (from, to) => this.fresh ? 1 : Math.min(e, quick * dt / Math.max(1e-3, from.angleTo(to))), eX = calm(this.X, g.X), es = calm(this.s, g.s); this.fresh = false; // an arm changes its grip smoothly, it never jumps
    this.X.lerp(g.X, eX); if (this.X.lengthSq() < 0.05) this.X.set(0.1, 0.2, 1); this.X.normalize(); this.s.lerp(g.s, es); if (this.s.lengthSq() < 0.05) this.s.set(0, -1, 0.1); this.s.normalize(); this.tilt += (g.tilt - this.tilt) * e;
    this.price = this.test(across(X.copy(this.X).applyQuaternion(body)), this.tilt, s.copy(this.s).applyQuaternion(body)); this.write(weight); this.fingers = X; return this;
  }
  // An empty hand: goes to a point with a straight, relaxed wrist. aim = where claws want to point, never further than a wrist can bend.
  free(point, bodyQuat, { weight = 1, chest = null, aim = null, thumb = null, turn = 0.35, dt = 1 / 60 } = {}) {
    this.weight = weight; this.most = 0.94; this.soft = true; this.ready(bodyQuat, point, chest); const l1 = this.l1 * this.size, l2 = this.l2 * this.size, o = this.offset; df.subVectors(G, S).normalize();
    // The elbow follows slowly, so it can never flip to the other side. With the arm up high it points outward.
    sd.copy(pole).addScaledVector(out, 1.2 * Math.max(0, df.dot(up) + 0.2)); sd.addScaledVector(df, -sd.dot(df)).normalize().applyQuaternion(back); if (this.fresh) this.s.copy(sd); else { const k = Math.min(1 - Math.exp(-14 * dt), 6 * dt / Math.max(1e-3, this.s.angleTo(sd))); this.s.lerp(sd, k).normalize(); } this.fresh = false; const aside = this.s.clone().applyQuaternion(body);
    for (let n = 0; n < 3; n++) { if (!n) px.copy(df); D.copy(G).addScaledVector(px, -o.x * this.size).sub(S); this.elbow(aside, l1, l2);
      if (aim) { px.copy(aim); py.copy(thumb).addScaledVector(px, -thumb.dot(px)).normalize(); pz.crossVectors(px, py); this.comfort(); } else this.wrist = [turn, 0.12, 0]; const w = this.wrist, cl = (x, m) => Math.min(m, Math.max(-m, x)); w[0] = cl(w[0], LIMIT.twist); w[1] = cl(w[1], 0.5); w[2] = cl(w[2], 0.3);
      Q.setFromRotationMatrix(M.makeBasis(df, F, N)).multiply(T.setFromAxisAngle(t1.set(1, 0, 0), w[0])).multiply(T.setFromAxisAngle(t1.set(0, 1, 0), w[1])).multiply(T.setFromAxisAngle(t1.set(0, 0, 1), w[2])); px.set(1, 0, 0).applyQuaternion(Q); py.set(0, 1, 0).applyQuaternion(Q); pz.set(0, 0, 1).applyQuaternion(Q); }
    this.write(weight); return this;
  }
  write(weight) {
    fu.crossVectors(N, du); setWorld(this.upper, Q.setFromRotationMatrix(M.makeBasis(du, fu, N)).multiply(this.ku), weight);
    setWorld(this.fore, Q.setFromRotationMatrix(M.makeBasis(df, F, N)).multiply(T.setFromAxisAngle(t1.set(1, 0, 0), this.wrist[0] * 0.55)).multiply(this.kf), weight);
    setWorld(this.hand, Q.setFromRotationMatrix(M.makeBasis(px, py, pz)).multiply(this.palm), weight);
  }
}
