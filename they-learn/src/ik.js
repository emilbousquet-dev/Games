// Bends an arm so the hand reaches a point: this puts the sword exactly where we want it.
import { Vector3, Quaternion } from 'three';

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
