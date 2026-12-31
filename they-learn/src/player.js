// You: walking, running, dodging, kicking, drinking, and your health and stamina.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), way = new THREE.Vector3();
export const COST = { slash: 10, heavy: 18, jab: 8, dodge: 19, kick: 13, run: 9 };
const EYE = 1.68, DODGE = 0.34, KICK = 0.5, DRINK = 1.05;

export class Player {
  constructor(world, camera) { this.world = world; this.camera = camera; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.push = new THREE.Vector3(); this.sens = 0.0021; this.reset(0, 4, Math.PI); }
  reset(x, z, yaw = 0) {
    this.pos.set(x, this.world.height(x, z), z); this.vel.set(0, 0, 0); this.push.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.hp = this.max = 100; this.stamina = 100; this.flasks = 3; this.dead = false; this.deadT = 0; this.rested = 0;
    this.dodge = -1; this.dodgeWay = null; this.sinceDodge = 9; this.kick = -1; this.drink = -1; this.stun = 0; this.shake = 0; this.tilt = 0; this.nod = 0; this.nodV = 0; this.stride = 0; this.bob = 0; this.y = this.pos.y; this.running = false; this.look(0, 0);
  }
  get safe() { return this.dodge > 0.02 && this.dodge < 0.27; }        // nothing can hit you in the middle of a dodge
  get tired() { return this.stamina <= 0; }
  spend(n) { this.stamina = Math.max(-12, this.stamina - n); this.rested = 0; }
  look(dx, dy) { this.yaw -= dx * this.sens; this.pitch = clamp(this.pitch - dy * this.sens, -1.35, 1.35); }
  forward(o) { return o.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  bump(n) { this.nodV += n; }

  // Returns what happened this frame, so the game can play sounds and test hits.
  update(dt, input, sword) {
    const did = {}, k = input.keys, hit = input.pressed, busy = this.stun > 0 || this.dead; this.stun = Math.max(0, this.stun - dt); this.rested += dt; this.sinceDodge += dt;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), z = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0); if (busy) x = z = 0; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dir = way.set(x * c - z * s, 0, -x * s - z * c);
    if (!busy && hit.has('Space') && this.dodge < 0 && this.stamina > 0) { this.dodge = 0; this.sinceDodge = 0; this.spend(COST.dodge); this.dodgeWay = x < -0.3 ? 'left' : x > 0.3 ? 'right' : 'back'; const d = x || z ? dir.clone() : dir.set(s, 0, c).clone(); this.dash = d; this.drink = -1; did.dodge = true; }
    if (!busy && hit.has('KeyF') && this.kick < 0 && this.dodge < 0 && this.stamina > 0) { this.kick = 0; this.spend(COST.kick); this.drink = -1; did.kick = true; }
    if (!busy && hit.has('KeyR') && this.drink < 0 && this.flasks > 0 && this.hp < this.max) { this.drink = 0; did.drink = true; }
    this.running = (k.has('ShiftLeft') || k.has('ShiftRight')) && z > 0 && !this.tired && !input.block && !input.slash && this.drink < 0 && (this.running || this.stamina > 12);
    let speed = this.running ? 5.9 : input.block ? 1.9 : input.slash ? 2.7 : 3.3; if (z < 0) speed *= 0.8; if (this.drink >= 0) speed *= 0.45; if (this.kick >= 0) speed *= 0.4;
    this.vel.x = ease(this.vel.x, dir.x * speed * (x || z ? 1 : 0), 11, dt); this.vel.z = ease(this.vel.z, dir.z * speed * (x || z ? 1 : 0), 11, dt); if (this.running) this.spend(COST.run * dt);
    let vx = this.vel.x + this.push.x, vz = this.vel.z + this.push.z; this.push.multiplyScalar(Math.exp(-6 * dt));
    if (this.dodge >= 0) { this.dodge += dt; const p = clamp(this.dodge / DODGE, 0, 1), d = 9.6 * (1 - p) ** 0.7; vx = this.dash.x * d; vz = this.dash.z * d; if (this.dodge > DODGE) this.dodge = -1; }
    if (this.kick >= 0) { const b = this.kick; this.kick += dt; if (b < 0.17 && this.kick >= 0.17) did.kicked = true; if (this.kick > KICK) this.kick = -1; }
    if (this.drink >= 0) { this.drink += dt; if (this.drink > DRINK) { this.drink = -1; this.flasks--; this.hp = Math.min(this.max, this.hp + 50); did.healed = true; } }
    if (this.rested > 0.65) this.stamina = Math.min(100, this.stamina + (input.block ? 11 : 32) * dt);
    if (!this.dead) { this.pos.x += vx * dt; this.pos.z += vz * dt; this.world.push(this.pos, 0.36); }
    this.pos.y = this.world.height(this.pos.x, this.pos.z); this.y = ease(this.y, this.pos.y, 16, dt);
    // Steps and head movement.
    const v = Math.hypot(this.vel.x, this.vel.z), moving = this.dodge < 0 ? v : 0; this.stride += moving * dt; const long = this.running ? 1.35 : 0.82; if (this.stride > long) { this.stride -= long; did.step = true; this.foot = -(this.foot || 1); }
    this.bob = ease(this.bob, clamp(moving / 3.3, 0, 1.5), 8, dt); this.shake *= Math.exp(-9 * dt); this.nodV += (-260 * this.nod - 22 * this.nodV) * dt; this.nod += this.nodV * dt;
    this.tilt = ease(this.tilt, (this.dodge >= 0 && this.dodgeWay !== 'back' ? (this.dodgeWay === 'left' ? 0.05 : -0.05) : -x * 0.012), 10, dt); if (this.dead) this.deadT += dt;
    this.place(sword); return did;
  }
  place(sword) {
    const p = this.stride / (this.running ? 1.35 : 0.82) * Math.PI, b = this.bob, c = this.camera, d = this.dodge >= 0 ? Math.sin(clamp(this.dodge / DODGE, 0, 1) * Math.PI) * 0.24 : 0, fall = this.dead ? Math.min(1, this.deadT / 0.9) ** 2 : 0, sh = this.shake, r = () => (Math.random() - 0.5) * sh;
    c.position.set(this.pos.x, this.y + EYE - d - fall * 1.35 - Math.cos(p * 2) * 0.018 * b * 0.6, this.pos.z); const sway = Math.sin(p) * 0.014 * b * (this.foot || 1); c.position.x += Math.cos(this.yaw) * sway; c.position.z -= Math.sin(this.yaw) * sway;
    const kick = this.kick >= 0 ? Math.sin(clamp(this.kick / KICK, 0, 1) * Math.PI) * 0.07 : 0; c.rotation.set(this.pitch + this.nod + kick + r() * 0.05 + fall * 0.35, this.yaw + r() * 0.05, this.tilt + r() * 0.04 + fall * 1.05, 'YXZ'); c.updateMatrixWorld(true);
  }
}
