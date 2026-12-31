// A cape made of real cloth. The rule: it hangs behind the body, and it can never go in front of the legs.
import * as THREE from 'three';
import { random } from './textures.js';

const COLS = 13, ROWS = 17, LONG = 1.16, STEP = 1 / 90;
const v = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

export class Cape {
  constructor(fighter, material) {
    const size = fighter.size, data = fighter.info; this.f = fighter; this.size = size; const chest = fighter.find('spine_003'), rnd = random(77);
    fighter.root.updateMatrixWorld(true);
    const inside = chest.matrixWorld.clone().invert().multiply(fighter.root.matrixWorld);
    this.pins = data.cape.map(p => new THREE.Vector3(...p).applyMatrix4(inside)); this.chest = chest;
    this.pos = new Float32Array(COLS * ROWS * 3); this.old = new Float32Array(COLS * ROWS * 3); this.links = []; this.time = rnd() * 9; this.rest = 0;
    const wide = data.cape[0][0] - data.cape.at(-1)[0], w = r => Math.abs(wide) / (COLS - 1) * (1.06 + r / (ROWS - 1) * 0.95) * size, d = LONG / (ROWS - 1) * size, at = (r, k) => r * COLS + k;
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
      if (k + 1 < COLS && r) this.links.push([at(r, k), at(r, k + 1), w(r), 1]);
      if (r + 1 < ROWS) { this.links.push([at(r, k), at(r + 1, k), d, 1]); if (k + 1 < COLS) { const s = Math.hypot(w(r + 0.5), d); this.links.push([at(r, k), at(r + 1, k + 1), s, 0.35], [at(r, k + 1), at(r + 1, k), s, 0.35]); } }
      if (r + 2 < ROWS) this.links.push([at(r, k), at(r + 2, k), d * 2, 0.12]);
    }
    // What the cape has to stay behind. Each one: from bone, to bone, thickness.
    const b = fighter.find; this.body = [['spine_003', 'neck', 0.15], ['spine_001', 'spine_003', 0.165], ['hips', 'spine_001', 0.185]].map(([a, e, r]) => ({ a: b(a), b: b(e), r: r * size, chest: true }));
    for (const s of ['L', 'R']) this.body.push({ a: b('thigh_' + s), b: b('shin_' + s), r: 0.118 * size }, { a: b('shin_' + s), b: b('foot_' + s), r: 0.095 * size }, { a: b('foot_' + s), b: b('foot_' + s), r: 0.12 * size, heel: true });
    for (const o of this.body) { o.p = new THREE.Vector3(); o.q = new THREE.Vector3(); o.n = new THREE.Vector3(); }
    this.hips = b('hips'); this.back = [this.chest, this.hips].map(o => new THREE.Vector3(0, 0, -1).applyQuaternion(o.getWorldQuaternion(q).invert()).applyQuaternion(fighter.root.quaternion));
    const g = new THREE.BufferGeometry(), index = [], uv = [], wear = [];
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
      uv.push(k / (COLS - 1) * 0.7, r / (ROWS - 1) * 1.2); wear.push(0, 1 - 0.25 * Math.sin(k * 1.9) ** 2, 0, 0.42 * (1 - r / (ROWS - 1)) + 0.02);
      if (r + 1 < ROWS && k + 1 < COLS && !(r > ROWS - 5 && rnd() < (r - ROWS + 5) * 0.13)) { const i = at(r, k); index.push(i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1); } // the bottom is torn
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.pos.length), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('wear', new THREE.Float32BufferAttribute(wear, 4)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.fresh = true;
  }

  pin(k) { return v.copy(this.pins[k]).applyMatrix4(this.chest.matrixWorld); }
  look() {
    for (const o of this.body) {
      o.p.setFromMatrixPosition(o.a.matrixWorld); o.q.setFromMatrixPosition(o.b.matrixWorld);
      const [bone, dir] = o.chest ? [this.chest, this.back[0]] : [this.hips, this.back[1]];
      o.n.copy(dir).applyQuaternion(bone.getWorldQuaternion(q)).setY(0); o.flat = o.n.length(); o.n.normalize();
    }
  }
  // How far a point must still move backward to be behind this part of the body.
  missing(o, x, y, z) {
    const lo = Math.min(o.p.y, o.q.y), hi = Math.max(o.p.y, o.q.y); if (y > hi + o.r || y < lo - o.r) return 0;
    const t = hi - lo < 1e-4 ? 0 : Math.min(1, Math.max(0, (y - o.p.y) / (o.q.y - o.p.y))); c.lerpVectors(o.p, o.q, t);
    const dx = x - c.x, dz = z - c.z, side = Math.abs(dx * o.n.z - dz * o.n.x), back = dx * o.n.x + dz * o.n.z;
    return Math.max(0, (side < o.r ? Math.sqrt(o.r * o.r - side * side) : -(side - o.r) * 0.55) - back);
  }

  update(dt, ground = 0, wind = 1) {
    this.f.root.updateMatrixWorld(true); this.look(); const { pos, old } = this, standing = this.body[0].flat > 0.5 && this.body[0].p.y - ground > 0.7 * this.size;
    const mid = COLS >> 1, start = this.pin(mid).clone(); if (!this.fresh && Math.hypot(start.x - pos[mid * 3], start.z - pos[mid * 3 + 2]) > 1.2) this.fresh = true;
    if (this.fresh) { const n = this.body[0].n; for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) { this.pin(k); const i = (r * COLS + k) * 3, d = r / (ROWS - 1) * this.size; pos[i] = old[i] = v.x + n.x * d * 0.25; pos[i + 1] = old[i + 1] = v.y - d * LONG; pos[i + 2] = old[i + 2] = v.z + n.z * d * 0.25; } this.fresh = false; }
    this.rest = Math.min(this.rest + dt, STEP * 5);
    while (this.rest >= STEP) { this.rest -= STEP; this.step(ground, wind, standing); }
    this.normals(); this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.normal.needsUpdate = true;
  }

  step(ground, wind, standing) {
    const { pos, old, links } = this, N = COLS * ROWS, back = this.body[0].n; this.time += STEP;
    for (let i = COLS; i < N; i++) {
      const o = i * 3, gust = wind * (0.55 + 0.45 * Math.sin(this.time * 1.7 + i * 0.013)) + Math.sin(this.time * 5 + pos[o + 1] * 6 + (i % COLS) * 0.8) * 0.5 * wind;
      const ax = back.x * gust * 1.6, az = back.z * gust * 1.6;
      for (const [k, a] of [[0, ax], [1, -9.8], [2, az]]) { const p = pos[o + k]; pos[o + k] += Math.max(-0.12, Math.min(0.12, (p - old[o + k]) * 0.975)) + a * STEP * STEP; old[o + k] = p; }
    }
    for (let k = 0; k < COLS; k++) { this.pin(k); pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z; }
    for (let n = 0; n < 7; n++) {
      for (const [a, b, L, stiff] of links) {
        const i = a * 3, j = b * 3, x = pos[j] - pos[i], y = pos[j + 1] - pos[i + 1], z = pos[j + 2] - pos[i + 2], d = Math.hypot(x, y, z) || 1e-6, wa = a < COLS ? 0 : 1, wb = b < COLS ? 0 : 1; if (!(wa + wb)) continue;
        const k = (d - L) / d * stiff / (wa + wb); pos[i] += x * k * wa; pos[i + 1] += y * k * wa; pos[i + 2] += z * k * wa; pos[j] -= x * k * wb; pos[j + 1] -= y * k * wb; pos[j + 2] -= z * k * wb;
      }
      if (n % 2 === 0) this.keepBehind(ground, standing); // the last round always ends with the rule
    }
  }
  keepBehind(ground, standing) {
    const { pos } = this;
    for (let i = COLS; i < COLS * ROWS; i++) {
      const o = i * 3; if (pos[o + 1] < ground + 0.03) pos[o + 1] = ground + 0.03; if (!standing) continue;
      for (let n = 0; n < 2; n++) for (const b of this.body) { const m = this.missing(b, pos[o], pos[o + 1], pos[o + 2]); if (m > 0) { pos[o] += b.n.x * m; pos[o + 2] += b.n.z * m; } }
    }
  }
  // The deepest point that breaks the rule, in metres. Used by the tests.
  worst() { let w = 0; for (let i = COLS; i < COLS * ROWS; i++) for (const b of this.body) w = Math.max(w, this.missing(b, this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])); return w; }

  normals() {
    const { pos } = this, n = this.mesh.geometry.attributes.normal.array;
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
      const a = (r * COLS + Math.max(0, k - 1)) * 3, b = (r * COLS + Math.min(COLS - 1, k + 1)) * 3, e = (Math.max(0, r - 1) * COLS + k) * 3, f = (Math.min(ROWS - 1, r + 1) * COLS + k) * 3;
      const x1 = pos[b] - pos[a], y1 = pos[b + 1] - pos[a + 1], z1 = pos[b + 2] - pos[a + 2], x2 = pos[f] - pos[e], y2 = pos[f + 1] - pos[e + 1], z2 = pos[f + 2] - pos[e + 2];
      const x = y2 * z1 - z2 * y1, y = z2 * x1 - x2 * z1, z = x2 * y1 - y2 * x1, l = Math.hypot(x, y, z) || 1, o = (r * COLS + k) * 3; n[o] = x / l; n[o + 1] = y / l; n[o + 2] = z / l;
    }
  }
}
