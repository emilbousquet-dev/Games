// The player's sword. The mouse pulls the blade, and a spring gives it weight,
// so it lags a little, swings through and settles like something heavy.
// Everything here is in view space: x right, y up, -z forward.
import { Vector3 } from 'three';

const STEP = 1 / 240;
const LIMIT = { left: -1.35, right: 1.35, down: -0.85, up: 1.15 };
const GUARD = { x: -0.12, y: 0.85 };
const LEVEL = -0.04;        // height of a natural sideways cut: chest high
const SWING_START = 5.5;   // tip speed in m/s that counts as a real swing
const FLICK = 6.2;            // the mouse must really be thrown: pulling the blade back is not a swing
const SWING_END = 3;
const TAP_TIME = 0.17;     // a shorter click than this is a jab
const TAP_MOVE = 0.12;
const PARRY_TIME = 0.18;
const JAB = { windup: 0.07, thrust: 0.21, end: 0.42 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sword {
  constructor({ length = 1, weight = 1, sens = 0.0042 } = {}) {
    this.length = length; this.weight = weight; this.sens = sens;
    this.ax = GUARD.x; this.ay = GUARD.y;     // where the blade points
    this.vx = 0; this.vy = 0;
    this.tx = GUARD.x; this.ty = GUARD.y;     // where the mouse wants it
    this.reach = 0; this.vr = 0;
    this.guard = 0; this.gx = 0; this.gy = 0; // 0 = attacking, 1 = blocking
    this.roll = 0;
    this.mode = 'guard';
    this.held = 0; this.moved = 0; this.live = 0;
    this.jabT = -1; this.numb = 0; this.mx = 0; this.my = 0;
    this.wind = 0; this.charge = 0;
    this.parryLeft = 0; this.sinceBlock = 9;
    this.swing = null; this.swingId = 0;
    this.events = [];
    this.wasSlash = false; this.wasBlock = false;
    this.hand = new Vector3(); this.dir = new Vector3(); this.tip = new Vector3();
    this.lastTip = null; this.speed = 0;
    this.samples = Array.from({ length: 16 }, () => ({ a: new Vector3(), b: new Vector3(), swing: null }));
    this.sampleCount = 0;
    this.pose();
  }

  // input: { dx, dy, slash, block }. Returns how far the camera should turn, in mouse pixels.
  update(dt, input, camera) {
    const look = { x: 0, y: 0 };
    const n = clamp(Math.round(dt / STEP), 1, this.samples.length);
    this.sampleCount = 0;
    this.press(input);
    for (let i = 0; i < n; i++) this.step(dt / n, input.dx / n, input.dy / n, input, look);
    if (camera) {
      for (let i = 0; i < this.sampleCount; i++) {
        this.samples[i].a.applyMatrix4(camera.matrixWorld);
        this.samples[i].b.applyMatrix4(camera.matrixWorld);
      }
    }
    return look;
  }

  press(input) {
    if (input.block && !this.wasBlock) {
      // Hammering the block button makes the parry window tiny.
      this.parryLeft = this.sinceBlock < 0.5 ? 0.07 : PARRY_TIME;
      this.sinceBlock = 0; this.gx = 0; this.gy = 0; this.jabT = -1;
      this.endSwing();
      this.events.push({ type: 'guard' });
    }
    if (input.slash && !this.wasSlash) {
      this.held = 0; this.moved = 0;
      this.tx = this.ax; this.ty = this.ay;
    }
    if (!input.slash && this.wasSlash && !input.block && this.jabT < 0
      && this.held < TAP_TIME && this.moved < TAP_MOVE) this.jabT = 0;
    this.wasBlock = input.block; this.wasSlash = input.slash;
  }

  step(dt, dx, dy, input, look) {
    this.mode = input.block ? 'block' : this.jabT >= 0 ? 'jab' : input.slash ? 'slash' : 'guard';
    this.sinceBlock += dt; this.numb -= dt;
    this.parryLeft = Math.max(0, this.parryLeft - dt);
    // The end of a slash still cuts, but pulling back after a jab does not.
    this.live = this.mode === 'slash' ? 0.12 : this.mode === 'jab' ? 0 : Math.max(0, this.live - dt);
    let stiff = 420 / this.weight, damp = 0.62, reach = 0;

    if (this.mode === 'slash') {
      this.held += dt;
      this.moved += Math.hypot(dx, dy) * this.sens;
      const quick = 1 - Math.exp(-45 * dt); this.mx += (dx * this.sens / dt - this.mx) * quick; this.my += (-dy * this.sens / dt - this.my) * quick;
      if (this.swing) reach = this.swing.heavy ? 0.62 : 0.5;   // the arm stretches out in the middle of a swing
      const wantX = this.tx + dx * this.sens, wantY = this.ty - dy * this.sens;
      this.tx = clamp(wantX, LIMIT.left, LIMIT.right);
      this.ty = clamp(wantY, LIMIT.down, LIMIT.up);
      // The camera follows a bit, and fully once the arm cannot go further.
      look.x += dx * 0.15 + (wantX - this.tx) / this.sens;
      look.y += dy * 0.15 - (wantY - this.ty) / this.sens;
      this.level(dt, dx, dy);
      this.windUp(dt);
    } else if (this.mode === 'jab') {
      this.jabT += dt;
      this.tx = 0; this.ty = 0.02; stiff *= 1.8; damp = 0.85;
      reach = this.jabT < JAB.windup ? -0.3 : this.jabT < JAB.thrust ? 1 : 0;
      look.x += dx; look.y += dy;
      if (this.jabT > JAB.end) this.jabT = -1;
    } else if (this.mode === 'block') {
      this.gx = clamp(this.gx + dx * this.sens * 1.3, -1, 1);
      this.gy = clamp(this.gy - dy * this.sens * 1.3, -1, 1);
      this.tx = -0.3; this.ty = 0.5; damp = 0.9;
      look.x += dx * 0.5; look.y += dy * 0.5;
    } else {
      this.tx = GUARD.x; this.ty = GUARD.y; stiff *= 0.35; damp = 0.95;
      look.x += dx; look.y += dy;
    }
    if (this.mode !== 'slash') { this.mx = this.my = 0; this.wind = 0; this.charge = 0; }

    const c = 2 * damp * Math.sqrt(stiff);
    this.vx = clamp(this.vx + (stiff * (this.tx - this.ax) - c * this.vx) * dt, -26, 26);
    this.vy = clamp(this.vy + (stiff * (this.ty - this.ay) - c * this.vy) * dt, -26, 26);
    this.ax += this.vx * dt; this.ay += this.vy * dt;
    this.vr += (900 * (reach - this.reach) - 48 * this.vr) * dt;
    this.reach += this.vr * dt;
    this.guard += ((this.mode === 'block' ? 1 : 0) - this.guard) * (1 - Math.exp(-26 * dt));

    // Turn the sharp edge toward where the blade is going.
    const turn = Math.hypot(this.vx, this.vy);
    if (turn > 2) {
      let d = Math.atan2(this.vy, this.vx) - this.roll;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > Math.PI / 2) d -= Math.sign(d) * Math.PI; // both edges are sharp
      this.roll += d * (1 - Math.exp(-turn * 2.2 * dt));
    }
    this.pose();
    this.track(dt);
    const s = this.samples[this.sampleCount++];
    s.a.copy(this.hand).addScaledVector(this.dir, 0.14); s.b.copy(this.tip); s.swing = this.swing;
  }

  // A fast sideways swing levels out and a fast chop comes to the middle,
  // so the cut goes through the enemy and not over it. Slow aiming is untouched.
  level(dt, dx, dy) {
    const move = Math.hypot(dx, dy) * this.sens, fast = clamp((move / dt - 2) / 4, 0, 1);
    if (!fast) return;
    const side = Math.abs(dx) * this.sens / move, chop = Math.abs(dy) * this.sens / move;
    this.ty += (LEVEL - this.ty) * (1 - Math.exp(-move * fast * side ** 4 * 2.6));
    this.tx += (0 - this.tx) * (1 - Math.exp(-move * fast * chop ** 4 * 0.9));
  }

  // Pull the blade far back and keep it still for a moment to load a heavy hit.
  windUp(dt) {
    const pulled = Math.abs(this.ax) > 0.75 || this.ay > 0.8;
    if (pulled && this.speed < 1.5 && !this.swing && this.held > 0.2) {
      const before = this.wind;
      this.wind = Math.min(1, this.wind + dt / 0.4);
      if (before < 1 && this.wind === 1) this.events.push({ type: 'charged' });
      if (this.wind === 1) this.charge = 0.5;
    } else {
      this.charge = Math.max(0, this.charge - dt);
      if (!this.charge) this.wind = 0;
    }
  }

  pose() {
    const { ax, ay, gx, gy, guard } = this, side = Math.abs(gx);
    const cy = Math.cos(ay);
    this.dir.set(Math.sin(ax) * cy, Math.sin(ay), -Math.cos(ax) * cy);
    this.hand.set(0.24 + 0.34 * ax, -0.34 + 0.3 * ay, -0.5 - 0.1 * Math.cos(ax) - 0.55 * this.reach);
    if (guard > 0.001) {
      const lerp = (a, b, t) => a + (b - a) * t;
      const hx = lerp(0.34, gx < 0 ? -0.28 : 0.42, side), hy = lerp(-0.18, -0.38, side) + 0.2 * gy;
      this.hand.set(lerp(this.hand.x, hx, guard), lerp(this.hand.y, hy, guard), lerp(this.hand.z, -0.58, guard));
      const bx = lerp(-0.95, gx < 0 ? 0.15 : -0.1, side), by = lerp(0.28, 0.98, side);
      this.dir.set(lerp(this.dir.x, bx, guard), lerp(this.dir.y, by, guard), lerp(this.dir.z, -0.15, guard)).normalize();
    }
    this.tip.copy(this.hand).addScaledVector(this.dir, this.length + 0.14);
  }

  track(dt) {
    this.speed = this.lastTip ? this.tip.distanceTo(this.lastTip) / dt : 0;
    this.lastTip = (this.lastTip || new Vector3()).copy(this.tip);
    const s = this.swing;
    if (this.mode === 'jab') {
      const thrusting = this.jabT > JAB.windup && this.jabT < JAB.thrust;
      if (thrusting && (!s || s.kind !== 'jab')) this.startSwing('jab', 'jab', 0, 0);
      else if (!thrusting && s) this.endSwing();
      return;
    }
    const turn = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / turn, uy = this.vy / turn;
    if (s) {
      s.peak = Math.max(s.peak, this.speed);
      s.arc += turn * dt;
      if (this.speed < SWING_END || ux * s.ux + uy * s.uy < 0.1 || !this.live) this.endSwing();
    } else if (this.mode === 'slash' && this.guard < 0.3 && this.numb <= 0 && this.speed > SWING_START) {
      const { mx, my } = this, flick = Math.hypot(mx, my);
      if (flick > FLICK && (ux * mx + uy * my) / flick > 0.3) this.startSwing('slash', Math.abs(mx) > Math.abs(my) ? (mx < 0 ? 'left' : 'right') : (my > 0 ? 'up' : 'down'), ux, uy);
    }
  }

  startSwing(kind, dir, ux, uy) {
    const heavy = kind === 'slash' && this.charge > 0;
    this.swing = { id: ++this.swingId, kind, dir, ux, uy, peak: this.speed, arc: 0, heavy, hits: new Set() };
    this.wind = 0; this.charge = 0;
    this.events.push({ type: 'swing', swing: this.swing });
  }

  endSwing() { this.swing = null; }

  // Fast, wide swings hurt. Wiggling the mouse does almost nothing.
  damage(swing) {
    if (swing.kind === 'jab') return 20;
    const speed = clamp(0.5 + (swing.peak - SWING_START) / 14, 0.5, 1.5);
    const arc = clamp(swing.arc / 0.55, 0.3, 1);
    return 24 * speed * arc * (swing.heavy ? 1.8 : 1) * Math.sqrt(this.weight);
  }

  // Did the blade cut through a capsule this frame? Each swing hits a target once.
  hit(target, a, b, radius) {
    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.samples[i];
      if (!s.swing || s.swing.hits.has(target)) continue;
      const point = new Vector3();
      if (segmentDistance(s.a, s.b, a, b, point) <= radius) {
        s.swing.hits.add(target);
        return { swing: s.swing, point };
      }
    }
    return null;
  }

  bite() { this.vx *= 0.45; this.vy *= 0.45; }                       // cutting into something
  clang() { this.vx *= -0.55; this.vy *= -0.55; this.tx = this.ax; this.ty = this.ay; this.numb = 0.2; this.endSwing(); } // bouncing off metal

  // An attack arrives from 'left', 'right', 'up' or 'jab', as the player sees it.
  defend(from) {
    if (this.mode !== 'block') return { result: 'hit', clean: false };
    if (this.parryLeft > 0) return { result: 'parry', clean: true };
    const clean = from === 'left' ? this.gx < -0.35 : from === 'right' ? this.gx > 0.35
      : from === 'up' ? Math.abs(this.gx) < 0.5 && this.gy > -0.3 : Math.abs(this.gx) < 0.5;
    return { result: 'block', clean };
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}

// Shortest distance between two segments. Writes the closest point on the first one.
const d1 = new Vector3(), d2 = new Vector3(), r = new Vector3(), q = new Vector3();
export function segmentDistance(p1, q1, p2, q2, point) {
  d1.subVectors(q1, p1); d2.subVectors(q2, p2); r.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b;
  let s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  let t = e > 1e-9 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  point.copy(p1).addScaledVector(d1, s);
  q.copy(p2).addScaledVector(d2, t);
  return point.distanceTo(q);
}
