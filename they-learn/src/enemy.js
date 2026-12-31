// Enemies: how they walk, look for you, swing, block, stagger and die. Only the strong ones learn how you fight.
import * as THREE from 'three';
import { makeFighter } from './fighter.js';
import { Holder, POSE, AXE, MAUL, CLAW, strike, mix } from './poses.js';
import { Cape } from './cape.js';
import { Style } from './learn.js';

// near = the distance they like to hit from, reach = how far the hit goes, windup = how long you can see it coming.
export const KINDS = {
  ghoul: { name: 'Ghoul', hp: 42, size: 0.98, weapon: null, walk: 1.2, run: 6.5, near: 1.3, ring: 2.6, reach: 1.75, damage: 11, windup: [0.44, 0.62], swing: 0.3, rest: [0.5, 1.5], moves: ['left', 'right', 'up'], combo: 2, poise: 0, guard: 0, react: 0, learns: 0, sight: 24, radius: 0.32, sounds: ['ghoul', 'ghoulhit', 'ghouldie'], flesh: true, pitch: 1 },
  soldier: { name: 'Dead soldier', hp: 74, size: 1, weapon: 'axe', walk: 1.1, run: 3.9, near: 1.5, ring: 2.7, reach: 2.0, damage: 17, windup: [0.52, 0.8], swing: 0.3, rest: [0.9, 2], moves: ['left', 'right', 'up'], combo: 1, poise: 0, guard: 0.32, react: 0.1, learns: 0, sight: 24, radius: 0.34, sounds: ['man', 'man', 'mandie'], flesh: true, pitch: 0.9 },
  knight: { name: 'Red knight', hp: 185, size: 1.04, weapon: 'sword', walk: 1.25, run: 4.7, near: 1.75, ring: 2.8, reach: 2.35, damage: 23, windup: [0.46, 0.72], swing: 0.27, rest: [0.7, 1.7], moves: ['left', 'right', 'up', 'jab'], combo: 3, poise: 34, guard: 0.75, react: 0.2, learns: 1, sight: 27, radius: 0.36, sounds: ['man', 'man', 'mandie'], flesh: false, pitch: 0.72 },
  brute: { name: 'Horned brute', hp: 330, size: 1.38, weapon: 'maul', walk: 1.2, run: 4.1, near: 2.2, ring: 3.6, reach: 3.1, damage: 38, windup: [0.85, 1.15], swing: 0.36, rest: [1, 2], moves: ['left', 'right', 'up', 'up'], combo: 2, poise: 70, guard: 0.3, react: 0.05, learns: 0.75, sight: 28, radius: 0.5, sounds: ['roar', 'man', 'roar'], flesh: false, pitch: 0.75 },
};
export const FROM = { right: 'left', left: 'right', up: 'up', jab: 'jab' };   // his right side is on your left
const HARD = { left: 0.75, right: 0.75, up: 0.34, jab: 0.3 };                // how wide each hit is, as an angle to each side
const rnd = (a, b) => a + Math.random() * (b - a), pick = l => l[Math.random() * l.length | 0], wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const v = new THREE.Vector3(), w = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Enemy {
  constructor(game, kind) {
    const c = this.cfg = KINDS[kind], mats = game.materials[kind]; this.kind = kind; this.game = game;
    const f = this.f = makeFighter(game.data, kind, mats, { weapon: c.weapon, size: c.size }); this.claw = kind === 'ghoul'; this.set = { ghoul: CLAW, soldier: AXE, brute: MAUL }[kind] || POSE; this.hold = new Holder(f, this.set); this.two = kind === 'soldier' ? 0 : 1;
    this.cape = f.info.cape ? new Cape(f, mats.cloth) : null; this.trail = c.weapon && game.fx.trail ? game.fx.trail([0.1, 0.1, 0.12], 0.1) : null;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.home = new THREE.Vector3(); this.goal = new THREE.Vector3(); this.yaw = 0; this.lean = 0; this.style = null;
    this.act = {}; for (const [k, n] of Object.entries({ idle: this.claw ? 'Crouch_Idle_Loop' : kind === 'brute' ? 'Idle_Loop' : 'Sword_Idle', walk: this.claw ? 'Crouch_Fwd_Loop' : 'Walk_Loop', jog: 'Jog_Fwd_Loop', run: 'Sprint_Loop', die: 'Death01' })) { const a = this.act[k] = f.mixer.clipAction(f.clips[n]); if (k === 'die') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } }
    this.head = f.find('head'); this.hips = f.find('hips'); this.neck = f.find('neck'); this.knees = [f.find('shin_L'), f.find('shin_R')]; this.feet = [f.find('foot_L'), f.find('foot_R')];
    this.show(false);
  }
  show(on) { this.active = on; this.f.root.visible = on; if (this.cape) this.cape.mesh.visible = on; if (!on && this.trail) this.trail.list.length = 0; }

  // Puts him somewhere in the world, fresh and healthy.
  place(spot) {
    const c = this.cfg; this.spot = spot; this.hp = this.max = c.hp; this.state = 'idle'; this.t = rnd(0, 2); this.home.set(spot.x, 0, spot.z); this.pos.set(spot.x, this.game.world.height(spot.x, spot.z), spot.z); this.vel.set(0, 0, 0); this.goal.copy(this.home); this.yaw = spot.yaw ?? rnd(0, 6.28);
    this.wait = rnd(0.3, 1.2); this.guard = null; this.guardLeft = 0; this.wall = 1; this.poise = c.poise; this.flinch = 0; this.flinchSide = 0; this.combo = 0; this.anger = 0; this.weight = 1; this.fade = 0; this.steps = 0; this.sure = 0; this.voice = rnd(3, 9); this.side = Math.random() < 0.5 ? -1 : 1; this.body = 0; this.gait = 0; this.counter = false; this.move = null; this.k = 0; this.sunk = 0;
    this.style = c.learns ? (spot.style ||= new Style(c.learns)) : null; if (this.cape) this.cape.fresh = true; for (const [k, a] of Object.entries(this.act)) { a.reset().play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); if (k === 'die') a.stop(); }
    this.f.setGlow(0.05); this.show(true); this.f.root.position.copy(this.pos); this.f.root.rotation.y = this.yaw; this.f.root.updateMatrixWorld(true); this.hold.plant = 0; for (const l of this.hold.legs) l.t = 1;
  }

  get alive() { return this.active && this.state !== 'dead'; }
  get fighting() { return this.alive && this.state !== 'idle' && this.state !== 'return'; }
  get level() { return this.style ? this.style.level : 0; }
  say(k, o = {}) { this.game.sound.play(this.cfg.sounds[k], { at: this.eye(w), rate: this.cfg.pitch, volume: 0.8, ...o }); }
  eye(o) { return o.copy(this.pos).setY(this.pos.y + 1.6 * this.cfg.size); }
  go(state, t = 0) { this.state = state; this.t = t; }

  update(dt, near) {
    const g = this.game, p = g.player, c = this.cfg, dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = this.dist = Math.hypot(dx, dz), want = Math.atan2(dx, dz), off = Math.abs(wrap(want - this.yaw)), know = this.level;
    this.t += dt; this.wall = Math.min(1, this.wall + dt * 0.12); if (this.fighting) this.style?.tick(dt); v.set(0, 0, 0); let turn = 5, face = this.yaw, pose = this.set.carry, speed = 9, plant = 1, gaze = 0;
    const toward = s => v.set(dx / dist * s, 0, dz / dist * s), home = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
    switch (this.state) {
      case 'idle': {
        if (!p.dead && dist < c.sight && (off < 1.7 || dist < (p.running ? 15 : 7))) { this.notice(); break; }
        const gx = this.goal.x - this.pos.x, gz = this.goal.z - this.pos.z, d = Math.hypot(gx, gz);
        if (d > 0.6) { v.set(gx / d * c.walk, 0, gz / d * c.walk); face = Math.atan2(gx, gz); turn = 2.5; } else if ((this.wait -= dt) < 0) { this.wait = rnd(2, 7); const a = rnd(0, 6.28), r = rnd(0, 7); this.goal.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r); }
        if (Math.hypot(this.vel.x, this.vel.z) < 0.15 && d > 0.6 && this.t > 9) { this.goal.copy(this.pos); this.t = 0; }
        break;
      }
      case 'notice': face = want; gaze = 1; pose = this.set.rest; if (this.t > (this.claw ? 0.35 : 0.7)) this.go('hunt'); break;
      case 'return': { const gx = this.home.x - this.pos.x, gz = this.home.z - this.pos.z, d = Math.hypot(gx, gz) || 1; v.set(gx / d * c.run * 0.6, 0, gz / d * c.run * 0.6); face = Math.atan2(gx, gz); this.hp = Math.min(this.max, this.hp + dt * 12); if (d < 2) { this.goal.copy(this.home); this.go('idle'); } else if (!p.dead && dist < 12) this.go('hunt'); break; }
      case 'hunt':
        face = want; gaze = 1; pose = dist < 9 ? this.set.rest : this.set.carry; toward(dist < c.ring + 1 && !p.running ? c.run * 0.7 : c.run); if (p.dead || (dist > 34 && home > 30) || home > 75) this.go('return'); if (dist < c.ring) { this.go('fight'); this.wait = rnd(0.1, 0.7); } break;
      case 'fight': {
        face = want; gaze = 1; turn = 8; pose = this.guard && !this.claw ? this.set.guard[this.guard] : this.set.rest; speed = 14; if (p.dead) { this.go('return'); break; } if (dist > c.ring + 2) { this.go('hunt'); this.guard = null; break; }
        // Walk around you, keep the right distance.
        if (Math.random() < dt * 0.35) this.side *= -1; const back = clamp((dist - c.ring) * 1.8, -1.5, 1.5), strafe = this.side * (this.claw ? 1.5 : 0.75) * Math.min(1, this.t * 2); v.set(dx / dist * back - dz / dist * strafe, 0, dz / dist * back + dx / dist * strafe);
        this.think(dt, know); this.wait -= dt * (1 + know * 0.7); if (this.wait <= 0 && g.mayAttack(this)) this.attack(); break;
      }
      case 'windup': {
        face = want; gaze = 1; turn = 9; speed = 13; pose = strike(this.move, 0, this.set); const left = this.long - this.t; if (left < 0.3 || dist > c.reach + 0.6) toward(clamp((dist - c.near) * 4, 0, c.run * 1.1));
        if (this.fake && left < 0.22) { this.fake = false; this.move = pick(c.moves.filter(m => m !== this.move)); this.t -= 0.24; } // a feint: he starts one hit and does another
        if (left <= 0) { this.go('swing'); this.k = 0; this.done = false; g.sound.play(c.weapon === 'maul' ? 'whoosh' : 'swing', { at: this.eye(w), rate: c.weapon === 'maul' ? 0.6 : 0.95, volume: 0.9 }); if (Math.random() < 0.5) this.say(0, { volume: 0.55 }); }
        break;
      }
      case 'swing': {
        const before = this.k; this.k += dt / c.swing; gaze = 0.7; turn = this.k < 0.35 ? 5 : 0.4; face = want; speed = 40; pose = strike(this.move, Math.min(1, this.k), this.set); if (this.k < 0.6) toward(clamp((dist - c.near) * 5, 0, c.run * 1.1));
        if (before < 0.42 && this.k >= 0.42) { if (dist < c.reach && off < HARD[this.move] + 0.35 / Math.max(0.6, dist)) g.strikePlayer(this, this.move); else { g.missed(this); if (c.weapon === 'maul') g.slam(this); } }
        if (this.state === 'swing' && this.k >= 1) { this.go('recover'); this.long = this.combo > 0 ? 0.1 : rnd(0.32, 0.5) * (c.weapon === 'maul' ? 1.6 : 1); }
        break;
      }
      case 'recover': gaze = 0.7; face = want; turn = 2; speed = 9; pose = strike(this.move, 1, this.set); if (this.t > this.long) { if (this.combo > 0 && dist < c.reach + 1.2 && !p.dead) { this.combo--; this.attack(true); } else { this.go('fight'); this.guard = null; this.guardLeft = 0.25; this.wait = rnd(...c.rest) * (1 - know * 0.45); } } break;
      case 'stagger': speed = 16; pose = this.set.stagger; toward(-1.1 * Math.max(0, 1 - this.t * 3)); if (this.t > this.long) { this.go('fight'); this.wait = rnd(0.2, 0.8); this.poise = c.poise * 2; this.wall = 1; this.guardLeft = 0; this.open = false; if (this.style) this.think(dt, know); } break;
      case 'dead': plant = 0; this.weight = ease(this.weight, 0, 11, dt); break;
    }
    if (this.state === 'dead') { this.die(dt); return; }

    // Move, without walking through each other or through stones.
    for (const o of near) if (o !== this && o.alive) { const ax = this.pos.x - o.pos.x, az = this.pos.z - o.pos.z, d = Math.hypot(ax, az), m = (this.cfg.radius + o.cfg.radius) * 1.7; if (d < m && d > 0.01) { v.x += ax / d * (m - d) * 5; v.z += az / d * (m - d) * 5; } }
    this.vel.x = ease(this.vel.x, v.x, 9, dt); this.vel.z = ease(this.vel.z, v.z, 9, dt); const px = this.pos.x, pz = this.pos.z; this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; const gap = c.radius + 0.42; if (dist < gap && !p.dead) { this.pos.x -= dx / (dist || 1) * (gap - dist); this.pos.z -= dz / (dist || 1) * (gap - dist); }
    g.world.push(this.pos, c.radius); this.pos.y = g.world.height(this.pos.x, this.pos.z); this.yaw = wrap(this.yaw + clamp(wrap(face - this.yaw), -turn * dt, turn * dt) * (turn > 6 ? 1 : 0.9));
    this.pushed(dt); const real = Math.hypot(this.pos.x - px, this.pos.z - pz) / Math.max(dt, 1e-4); this.firm = this.state === 'swing' || this.state === 'recover' || this.state === 'stagger'; this.walk(dt, real); this.bodyPose(dt, pose, speed, this.firm || plant && real < 0.5, gaze); // a hit comes from firm feet
    if ((this.voice -= dt) < 0 && dist < 40) { this.voice = rnd(5, 13); if (this.claw || this.kind === 'brute') this.say(0, { volume: 0.4 }); }
  }
  leap(s, yaw = this.yaw) { this.shove = new THREE.Vector3(Math.sin(yaw) * s, 0, Math.cos(yaw) * s); }
  pushed(dt) { if (!this.shove) return; this.pos.addScaledVector(this.shove, dt); this.shove.multiplyScalar(Math.exp(-7 * dt)); if (this.shove.lengthSq() < 0.01) this.shove = null; }

  // Legs: mixes standing, walking, jogging and running, and turns the hips toward where he goes.
  walk(dt, real) {
    const s = this.cfg.size, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ahead = this.vel.x * fx + this.vel.z * fz, beside = this.vel.x * fz - this.vel.z * fx, moving = this.gait = ease(this.gait, this.firm ? 0 : Math.min(real, Math.hypot(this.vel.x, this.vel.z)) / s, this.firm ? 16 : 11, dt), back = ahead < -0.1 ? -1 : 1;
    this.body = ease(this.body, moving > 0.25 ? clamp(Math.atan2(beside * back, Math.abs(ahead)), -0.95, 0.95) : 0, 7, dt);
    const idle = clamp(1 - moving / 0.45, 0, 1), run = clamp((moving - 3.6) / 1.4, 0, 1) * (1 - idle), jog = clamp((moving - 1.5) / 1, 0, 1) * (1 - run) * (1 - idle), walk = Math.max(0, 1 - idle - run - jog);
    for (const [k, x, base] of [['idle', idle, 0], ['walk', walk, this.claw ? 1.15 : 1.3], ['jog', jog, 3.1], ['run', run, 5.8]]) { const a = this.act[k]; a.setEffectiveWeight(x); a.setEffectiveTimeScale(base ? back * clamp(moving / base, 0.35, 1.7) : 1); }
    this.steps += moving * dt; if (this.steps > (moving > 2.5 ? 1.25 : 0.72)) { this.steps = 0; if (this.dist < 30) { const at = w.copy(this.pos); this.game.sound.play(this.kind === 'brute' ? 'stomp' : 'grass', { at, volume: this.kind === 'brute' ? 0.7 : 0.4, echo: 0 }); if (this.kind === 'knight' && Math.random() < 0.6) this.game.sound.play('chain', { at, volume: 0.16, echo: 0.05 }); } }
  }
  bodyPose(dt, pose, speed, plant, gaze) {
    this.flinch = Math.max(0, this.flinch - dt * 3.4); const f = this.f, q = this.flinch * this.flinch, p = mix(pose, this.set.stagger, Math.min(0.75, q * 0.75)); p.twist += this.flinchSide * q * 0.9 - this.body; p.lean -= q * 0.25;
    f.root.position.copy(this.pos); f.root.rotation.y = this.yaw + this.body; f.animate(dt); this.hold.apply(p, this.yaw, this.weight, dt, { speed, plant: plant ? 1 : 0, two: this.two });
    if (gaze && this.game.camera) f.lookAt(this.game.camera.position, gaze * (1 - q)); f.root.updateMatrixWorld(true); this.cape?.update(dt, this.pos.y, 1);
    const angry = this.state === 'windup' ? 0.35 : 0; f.setGlow(clamp(0.06 + this.level * 0.94 + angry, 0, 1.25));
    if (this.trail && this.state === 'swing' && f.weapon) { const u = f.weapon.userData; this.trail.add(v.set(0, u.tip * 0.35, 0).applyMatrix4(f.weapon.matrixWorld), w.set(0, u.tip, 0).applyMatrix4(f.weapon.matrixWorld)); }
  }

  notice() { if (this.state !== 'idle' && this.state !== 'return') return; this.go('notice'); this.say(0, { volume: 1 }); this.game.alarm(this); }

  // Which side will he protect? A strong enemy protects the side you like most.
  think(dt, know) {
    if ((this.guardLeft -= dt) > 0) return; const c = this.cfg, guess = this.style?.expect(); this.sure = guess ? know : 0;
    this.guard = this.wall > 0.15 && Math.random() < c.guard + know * 0.2 ? guess || pick(['left', 'right', 'up', 'down', 'jab']) : null; this.guardLeft = rnd(0.45, 1.1);
    if (this.guard && know > 0.45 && this.game.sword.charge > 0 && Math.random() < 0.5) this.leap(-6); // sees the heavy hit coming and steps away
  }
  // You started a swing close to him.
  seeSwing(way) {
    if (!this.fighting) return; const known = this.style?.share(way) ?? 0, chance = this.cfg.react + this.level * (0.02 + known * 0.8);
    this.fooled = !!this.style?.fooled(way); this.style?.see(way);
    const ready = this.state === 'fight' || this.style && (this.state === 'hunt' || this.state === 'recover' && this.t > 0.12 || this.state === 'windup' && this.t < 0.2 + this.level * 0.35); // a master can stop his own attack to protect himself
    if (!ready || this.wall <= 0.15 || this.fooled || this.guard === way) return;
    if (this.claw) { if (Math.random() < 0.14 && this.dist > 1.4) this.leap(-7); return; }
    if (this.cfg.guard && Math.random() < Math.min(0.82, chance)) { this.guard = way; this.guardLeft = 0.4; if (this.state !== 'fight') { this.go('fight'); this.wait = rnd(0.1, 0.5); } }
  }
  blocks(way) { return this.state === 'fight' && !!this.guard && this.guard === way && !this.fooled; }
  blocked(damage) {
    this.wall -= damage / (this.kind === 'soldier' ? 45 : 95); this.flinch = 0.35; this.guardLeft = 0.3;
    if (this.wall <= 0) { this.stagger(1.1); return true; } // hit the same guard long enough and it breaks
    if (this.style && Math.random() < 0.3 + this.level * 0.3) this.wait = 0.12; return false;
  }

  attack(again = false) {
    const c = this.cfg, know = this.level; if (!again) this.combo = Math.random() * (c.combo + know * 1.6) | 0;
    const side = this.style?.dodgeSide(); this.move = side && Math.random() < 0.6 ? (side === 'left' ? 'right' : 'left') : pick(c.moves); // you always jump left? then the hit comes to the left
    this.long = rnd(...c.windup) * (again ? 0.72 : 1) * (1 - know * 0.2) + (this.style?.delay() || 0); this.fake = know > 0.45 && Math.random() < 0.3 * know; this.guard = null; this.go('windup');
  }

  // You cut him. way = from which side, heavy hits push more.
  hurt(damage, way, heavy) {
    this.hp -= damage; this.flinch = 1; this.flinchSide = way === 'left' ? 1 : way === 'right' ? -1 : 0; this.poise -= damage * (heavy ? 1.8 : 1); if (this.state === 'idle' || this.state === 'return' || this.state === 'notice') { this.go('hunt'); this.game.alarm(this); }
    if (this.hp <= 0) { this.kill(way); return; } if (Math.random() < 0.6) this.say(1, { volume: 0.7 });
    if (this.state !== 'stagger' && this.poise <= 0) this.stagger(this.cfg.poise > 60 ? 0.8 : this.cfg.poise ? 0.65 : 0.42);
  }
  stagger(t) { this.go('stagger'); this.long = t; this.guard = null; this.combo = 0; this.wall = Math.max(this.wall, 0.5); }
  kill(way) { this.go('dead'); this.say(2, { volume: 1, echo: 0.3 }); this.fell = false; const a = this.act.die; a.reset().play(); a.setEffectiveTimeScale(1.15); a.setEffectiveWeight(1); this.spot.dead = true; this.game.killed(this, way); }
  die(dt) {
    const k = clamp(this.t / 0.2, 0, 1); for (const n of ['idle', 'walk', 'jog', 'run']) this.act[n].setEffectiveWeight((1 - k) * (n === 'idle' ? 1 : 0)); this.act.die.setEffectiveWeight(Math.max(0.01, k)); this.vel.multiplyScalar(Math.exp(-5 * dt)); this.pos.addScaledVector(this.vel, dt); this.pushed(dt); this.pos.y = this.game.world.height(this.pos.x, this.pos.z);
    if (!this.fell && this.t > 0.95) { this.fell = true; this.game.sound.play('fall', { at: this.pos, volume: 0.8, rate: this.kind === 'brute' ? 0.7 : 0.95 }); if (!this.cfg.flesh) this.game.sound.play('armor', { at: this.pos, volume: 0.35, rate: 0.7 }); this.game.fx.dust(this.pos, 9, 1.2); }
    if (this.t > 14) this.sunk += dt * 0.12; if (this.sunk > 0.6) { this.show(false); this.spot.enemy = null; return; }
    const root = this.f.root; root.position.copy(this.pos).y -= this.sunk; root.rotation.y = this.yaw + this.body * (1 - k); this.f.animate(dt); if (this.weight > 0.01) this.hold.apply(this.set.stagger, this.yaw, this.weight, dt, { speed: 8, plant: 0, two: this.two }); root.updateMatrixWorld(true); if (this.t < 9) this.cape?.update(dt, this.pos.y, 0.4);
    this.f.setGlow(0); for (const l of this.f.lights) l.material.opacity = Math.max(0, 0.6 - this.t);
  }

  // The parts of him that can be cut: [name, from, to, thickness, how much it hurts].
  parts() {
    const s = this.cfg.size, at = (b, o, up = 0) => o.setFromMatrixPosition(b.matrixWorld).addScaledVector(UP, up); this.cut ||= [['head', new THREE.Vector3(), new THREE.Vector3(), 0.15 * s, 1.5], ['body', new THREE.Vector3(), new THREE.Vector3(), 0.24 * s, 1], ['leg', new THREE.Vector3(), new THREE.Vector3(), 0.12 * s, 0.75], ['leg', new THREE.Vector3(), new THREE.Vector3(), 0.12 * s, 0.75]]; const [h, b, l, r] = this.cut;
    at(this.head, h[1], 0.03 * s); at(this.head, h[2], 0.16 * s); at(this.hips, b[1]); at(this.neck, b[2], -0.03 * s); at(this.knees[0], l[1], 0.2 * s); at(this.feet[0], l[2]); at(this.knees[1], r[1], 0.2 * s); at(this.feet[1], r[2]); return this.cut;
  }
}
