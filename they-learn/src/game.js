// The rules of the game. Pictures and sounds live in other files, so the rules can be tested without a screen.
import * as THREE from 'three';
import { Sword } from './sword.js';
import { Player, COST } from './player.js';
import { Enemy, FROM, KINDS } from './enemy.js';
import { random } from './textures.js';

const SHOW = 95, HIDE = 125, MOST = 11, v = new THREE.Vector3(), d = new THREE.Vector3(), point = new THREE.Vector3();
const nothing = new Proxy({}, { get: (_, k) => k === 'trail' ? null : () => {} });

// Who lives where. Places far from the start are more dangerous.
export function choosePacks(places, seed = 5) {
  const r = random(seed), spots = [], far = p => Math.hypot(p.x, p.z), put = (kind, x, z) => spots.push({ kind, x, z }), around = (p, kinds, R) => kinds.forEach((k, i) => { const a = (i / kinds.length + r() * 0.12) * 6.283, d = R * (0.55 + r() * 0.45); put(k, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); });
  for (const p of places) {
    const d = far(p), hard = d > 330 ? 2 : d > 190 ? 1 : 0;
    if (p.type === 'ruin') around(p, [['knight'], ['knight', 'soldier'], ['knight', 'soldier', 'soldier']][hard], 7);
    if (p.type === 'graves') around(p, Array(3 + hard).fill('ghoul'), 13);
    if (p.type === 'battle') around(p, [['soldier', 'soldier'], ['soldier', 'soldier', 'soldier'], ['soldier', 'soldier', 'soldier', 'knight']][hard], 14);
    if (p.type === 'stones') around(p, [['ghoul', 'ghoul'], ['ghoul', 'ghoul', 'ghoul'], ['brute']][hard], 6);
    if (p.type === 'tower') around(p, [['knight'], ['knight', 'soldier'], ['knight', 'knight']][hard], 11);
    if (p.type === 'ribs') around(p, hard ? ['brute'] : ['ghoul', 'ghoul', 'ghoul'], 9);
    if (p.type === 'sword') around(p, hard ? ['knight', 'knight'] : ['knight'], 8);
  }
  // The empty land between the places is never really empty.
  const fires = places.filter(p => p.type === 'fire'); put('soldier', 7, -31); put('ghoul', -34, -26); put('ghoul', -37, -30);
  for (let i = 0, tries = 0; i < 62 && tries < 4000; tries++) { const x = (r() * 2 - 1) * 640, z = (r() * 2 - 1) * 640; if (fires.some(f => Math.hypot(f.x - x, f.z - z) < 38) || places.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 12) || spots.some(s => Math.hypot(s.x - x, s.z - z) < 30)) continue; i++; const k = r(), hard = Math.hypot(x, z) > 300; around({ x, z }, k < 0.42 ? Array(1 + (r() * (hard ? 3 : 2) | 0)).fill('ghoul') : k < 0.8 ? Array(1 + (r() * 2 | 0)).fill('soldier') : k < 0.94 || !hard ? ['knight'] : ['brute'], 3); }
  return spots;
}

export class Game {
  constructor({ data, materials, world, camera, scene, fx = nothing, sound = nothing, hud = nothing, view = null, spots = null, start = null }) {
    Object.assign(this, { data, materials, world, camera, scene, fx, sound, hud, view }); this.sword = new Sword({ length: view ? view.reach : 0.87 }); this.player = new Player(world, camera); this.spots = spots || choosePacks(world.places); this.pool = {}; this.live = []; this.freeze = 0; this.slow = 0; this.scan = 0; this.time = 0; this.kills = 0; this.strong = 0; this.danger = 0; this.lastAttack = 9; this.fade = 0; this.target = null; this.targetT = 9; this.reach = 1;
    this.fire = world.fires?.[0] || { x: 0, z: 0 }; if (start != null && world.fires?.[start]) this.fire = world.fires[start]; this.wake(); this.trail = fx.trail ? fx.trail([0.13, 0.15, 0.19], 0.085) : null;
  }
  // Stand up next to the last fire.
  wake() { const f = this.fire, a = f.x || f.z ? Math.atan2(f.x, f.z) : 0, x = f.x + Math.sin(a) * 4.4 + 0.3, z = f.z + Math.cos(a) * 4.4; this.player.reset(x, z, Math.atan2(x - f.x, z - f.z)); this.sword.wasBlock = false; }

  make(kind) { const e = new Enemy(this, kind); (this.pool[kind] ||= []).push(e); if (this.scene) { this.scene.add(e.f.root); if (e.cape) this.scene.add(e.cape.mesh); } return e; }
  // Wakes up monsters close to you and puts far ones back to sleep.
  populate(all = false) {
    const p = this.player.pos; for (const e of this.live) if (e.state !== 'dead' && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) > HIDE) { e.show(false); e.spot.enemy = null; } this.live = this.live.filter(e => e.active);
    const near = this.spots.filter(s => !s.dead && !s.enemy).map(s => [Math.hypot(s.x - p.x, s.z - p.z), s]).filter(o => o[0] < SHOW).sort((a, b) => a[0] - b[0]);
    for (const [, s] of near.slice(0, all ? 99 : 1)) { if (this.live.filter(e => e.alive).length >= MOST) break; const e = (this.pool[s.kind] || []).find(o => !o.active) || this.make(s.kind); s.enemy = e; e.place(s); this.live.push(e); }
  }
  reborn() { for (const e of this.live) e.show(false); this.live = []; for (const s of this.spots) { s.dead = false; s.enemy = null; } this.populate(true); }

  mayAttack(e) { const now = this.live.filter(o => o !== e && (o.state === 'windup' || o.state === 'swing')).length, crowd = this.live.filter(o => o.fighting).length; return now < (crowd > 3 ? 2 : 1) && this.lastAttack > 0.45 && ((this.lastAttack = 0), true); }
  alarm(e) { for (const o of this.live) if (o !== e && o.state === 'idle' && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 13) { o.go('notice'); o.t = -Math.random() * 0.6; } }
  between(e, h = 1.25) { return point.set((this.player.pos.x + e.pos.x) / 2, this.player.y + h, (this.player.pos.z + e.pos.z) / 2); }
  toward(e, o = d) { return o.set(e.pos.x - this.player.pos.x, 0, e.pos.z - this.player.pos.z).normalize(); }

  // An enemy's weapon arrives.
  strikePlayer(e, move) {
    const p = this.player, from = FROM[move]; if (p.dead) return; if (p.safe) { e.style?.seeDodge(p.dodgeWay); this.hud.word('Dodged'); return; }
    const front = this.toward(e).dot(p.forward(v)) > 0.25, r = front ? this.sword.defend(from) : { result: 'hit' }, damage = e.cfg.damage, at = this.between(e); this.target = e; this.targetT = 0;
    if (r.result === 'parry') {
      e.style?.seeParry(); e.stagger(e.kind === 'brute' ? 1.9 : 1.6); e.open = true; p.stamina = Math.min(100, p.stamina + 25); this.freeze = 0.09; this.slow = 0.28; p.shake = 0.5; this.fx.sparks(at, d, 60, 1.5); this.sound.play('clash', { volume: 1, rate: 1.1, echo: 0.5 }); this.sound.play('bell', { volume: 0.5, rate: 1.25, echo: 0.6 }); this.hud.word('Parry!', true); this.stat('parry'); return;
    }
    if (r.result === 'block') {
      const heavy = e.kind === 'brute', clean = r.clean && !heavy; p.spend(damage * (clean ? 0.75 : 1.35)); p.shake = clean ? 0.35 : 0.7; p.bump(clean ? -0.6 : -1.3); p.push.copy(d).multiplyScalar(clean ? -2 : -4.5); this.freeze = 0.045; this.fx.sparks(at, d, clean ? 26 : 16); this.sound.play('clash', { volume: 0.85, rate: 0.95, echo: 0.3 });
      if (p.stamina <= 0) { p.stun = 0.75; this.hurt(e, damage * 0.6, from); this.hud.word('Guard broken'); } else if (!clean) this.hurt(e, damage * 0.3, from); return;
    }
    this.hurt(e, damage, from);
  }
  hurt(e, damage, from) {
    const p = this.player; p.hp -= damage; p.shake = Math.min(1.4, 0.5 + damage * 0.03); p.tilt += from === 'left' ? -0.12 : from === 'right' ? 0.12 : 0; p.bump(from === 'up' ? -3.4 : 1.5); p.push.copy(this.toward(e)).multiplyScalar(-2.5 - damage * 0.06); p.drink = -1; this.freeze = 0.05;
    this.sound.play('punch', { volume: 1, rate: 0.9 }); this.sound.play('cut', { volume: 0.7 }); if (p.hp > 0) this.sound.play('man', { volume: 0.5, rate: 1.12, echo: 0.05 }); this.hud.hurt(from, damage); if (p.hp <= 0) this.die();
  }
  missed(e) { if (this.player.sinceDodge < 0.6) e.style?.seeDodge(this.player.dodgeWay); }
  slam(e) { v.copy(e.pos).addScaledVector(d.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)), 2.2); v.y = this.world.height(v.x, v.z); this.fx.dust(v, 14, 1.7); this.sound.play('stone', { at: v, volume: 1, rate: 0.7, echo: 0.3 }); this.player.shake = Math.max(this.player.shake, 0.8 / (1 + e.dist * 0.3)); }
  die() { const p = this.player; p.hp = 0; p.dead = true; p.deadT = 0; this.sound.play('mandie', { volume: 0.7, echo: 0.4 }); this.sound.play('fall', { volume: 0.8, delay: 0.5 }); this.hud.fell(); this.stat('death'); }
  killed(e) { this.kills++; if (e.cfg.learns) { this.strong++; this.player.flasks = Math.min(3, this.player.flasks + 1); this.hud.word(`${e.cfg.name} defeated`, true); this.freeze = 0.12; this.slow = 0.5; } this.stat('kill'); }
  stat(k) { (this.stats ||= {})[k] = (this.stats[k] || 0) + 1; }

  // Your blade touches someone.
  cut(e, part, hit) {
    const s = this.sword, p = this.player, { swing } = hit, way = swing.kind === 'jab' ? 'jab' : swing.dir, at = hit.point; this.target = e; this.targetT = 0; let damage = s.damage(swing) * (p.stamina <= 0 ? 0.5 : 1);
    this.toward(e); v.copy(d).multiplyScalar(swing.kind === 'jab' ? 1 : 0.35); if (swing.kind !== 'jab') { v.x += (swing.ux * Math.cos(p.yaw)) * 1.2; v.z -= swing.ux * Math.sin(p.yaw) * 1.2; v.y += swing.uy * 0.8; }
    if (e.blocks(way)) { const broke = e.blocked(damage); s.clang(); p.spend(7); p.shake = 0.4; p.bump(0.5); this.freeze = 0.05; this.fx.sparks(at, d.clone().negate(), 30, 1.15); this.sound.play('clash', { at, volume: 1.1, echo: 0.35 }); this.hud.word(broke ? 'Guard broken!' : 'Blocked', broke); this.stat('blocked'); return; }
    const open = e.state === 'stagger' && e.open, sure = e.fooled; damage *= part[4] * (open ? 2 : 1) * (sure ? 1.5 : 1); if (open) e.open = false;
    const heavy = swing.heavy || open; e.hurt(damage, way, heavy); s.bite(); this.freeze = Math.min(0.1, 0.028 + damage * 0.0011); p.shake = Math.max(p.shake, 0.12 + damage * 0.005); this.fx.blood(at, v, 10 + damage * 0.3 | 0, e.kind === 'ghoul' ? [0.02, 0.016, 0.006] : undefined); if (!e.cfg.flesh) this.fx.sparks(at, v, 12, 0.8);
    this.sound.play(e.cfg.flesh ? 'cut' : 'armor', { at, volume: 1, rate: heavy ? 0.85 : 1, echo: 0.2 }); if (heavy) this.sound.play('punch', { at, volume: 0.9, rate: 0.8 }); if (!e.cfg.flesh) this.sound.play('cut', { at, volume: 0.5 });
    if (open) this.hud.word('Big hit!', true); else if (sure) this.hud.word('Did not see that coming!', true); else if (part[0] === 'head' && damage > 20) this.hud.word('Head!'); this.stat('hit');
  }
  // A swing carries you forward a little, so you never miss by a hand.
  step() { const p = this.player, e = this.live.filter(o => o.alive && o.dist < 3 && this.toward(o).dot(p.forward(v)) > 0.7).sort((a, b) => a.dist - b.dist)[0]; if (e) { const gap = e.dist - 1.3 - e.cfg.radius * 0.6; if (gap > 0) p.push.addScaledVector(this.toward(e), Math.min(5, gap * 6)); } }
  kick() {
    const p = this.player; p.forward(v); let any = false;
    for (const e of this.live) if (e.alive && e.dist < 1.75 + e.cfg.radius && this.toward(e).dot(v) > 0.72) { any = true; const guarded = !!e.guard && e.state === 'fight'; e.leap(e.kind === 'brute' ? 1.2 : guarded ? 4 : 6, Math.atan2(d.x, d.z)); e.hurt(5, 'jab', false); if (e.alive && (guarded || e.kind !== 'brute')) e.stagger(guarded ? 1.15 : 0.55); if (guarded) this.hud.word('Guard broken!', true); this.target = e; this.targetT = 0; }
    if (any) { this.sound.play('punch', { volume: 1, rate: 0.8 }); this.sound.play('thud', { volume: 0.8 }); this.freeze = 0.05; p.shake = 0.4; }
  }
  nearFire() { const p = this.player.pos; return this.world.fires?.find(f => Math.hypot(f.x - p.x, f.z - p.z) < 3.6); }
  rest(f) { this.fire = f; for (const s of this.spots) s.style = null; const p = this.player; p.hp = p.max; p.stamina = 100; p.flasks = 3; this.reborn(); this.hud.black('Rested. The monsters are back.'); this.sound.play('flame', { volume: 0.6 }); this.saved?.(this.world.fires.indexOf(f)); this.stat('rest'); }

  tick(dt, input) {
    this.freeze -= dt; this.slow -= dt; if (this.freeze > 0) dt *= 0.05; else if (this.slow > 0) dt *= 0.45; const p = this.player, s = this.sword; this.time += dt; this.lastAttack += dt; this.targetT += dt;
    if ((this.scan -= dt) < 0) { this.scan = 0.25; this.populate(); }
    const idle = p.dead || p.stun > 0 || p.drink >= 0 || p.kick >= 0, use = { dx: input.dx, dy: input.dy, slash: input.slash && !idle, block: input.block && !idle }, did = p.update(dt, { keys: input.keys, pressed: input.pressed, slash: use.slash, block: use.block }, s);
    const turn = s.update(dt, use, this.camera); if (!p.dead) p.look(turn.x, turn.y);
    if (did.step) this.sound.play('grass', { volume: p.running ? 0.34 : 0.22, rate: 1.05, echo: 0 }); if (did.dodge) { this.sound.play('cloth', { volume: 0.8 }); this.sound.play('whoosh', { volume: 0.4 }); this.fx.dust(p.pos, 5); this.stat('dodge'); } if (did.kick) this.sound.play('whoosh', { volume: 0.7, rate: 0.8 }); if (did.kicked) this.kick(); if (did.drink) this.sound.play('cloth', { volume: 0.5 }); if (did.healed) { this.sound.play('flame', { volume: 0.4, rate: 1.3 }); this.hud.word('Healed'); this.stat('heal'); }
    for (const e of this.live) if (e.active) e.update(dt, this.live);
    for (const o of s.takeEvents()) {
      if (o.type === 'swing') { this.step(); const w = o.swing, way = w.kind === 'jab' ? 'jab' : w.dir; p.spend(COST[w.kind === 'jab' ? 'jab' : w.heavy ? 'heavy' : 'slash']); this.sound.play('swing', { volume: w.heavy ? 0.75 : 0.5, rate: w.heavy ? 0.8 : 1.05, echo: 0.05 }); if (w.heavy) this.sound.play('whoosh', { volume: 0.7, rate: 0.75 }); this.stat(way); for (const e of this.live) if (e.dist < 3.8 && this.toward(e).dot(p.forward(v)) > 0.2) e.seeSwing(way); }
      if (o.type === 'charged') { this.sound.play('draw', { volume: 0.22, rate: 1.5 }); this.hud.word('Heavy hit ready'); } if (o.type === 'guard') this.sound.play('armor', { volume: 0.12, rate: 1.4 });
    }
    if (s.swing) for (const e of this.live) if (e.alive && e.dist < 4.6) for (const part of e.parts()) { const hit = s.hit(e, part[1], part[2], part[3] + 0.05); if (hit) { this.cut(e, part, hit); break; } }
    if (this.trail && s.sampleCount) for (let i = 1; i < s.sampleCount; i += 3) { const o = s.samples[i]; if (o.swing) this.trail.add(v.copy(o.a).lerp(o.b, 0.3), o.b, Math.min(1, o.swing.peak / 16) * (o.swing.heavy ? 2.2 : 1)); }
    if (this.view) { const b = p.bob, k = p.stride / (p.running ? 1.35 : 0.82) * Math.PI; this.view.bob.set(Math.sin(k) * 0.012 * b * (p.foot || 1), -Math.abs(Math.cos(k)) * 0.012 * b - (p.running ? 0.03 : 0) - (p.drink >= 0 ? 0.3 * Math.sin(Math.min(1, p.drink) * Math.PI) : 0) - (p.dead ? Math.min(0.5, p.deadT) : 0), 0); this.view.update(dt, s); }
    const f = this.nearFire(); this.canRest = !p.dead && f && !this.live.some(e => e.fighting && e.dist < 25); if (this.canRest && input.pressed.has('KeyE')) this.rest(f);
    if (p.dead && p.deadT > 3.2) { for (const o of this.spots) if (o.style) { o.style.time *= 0.4; o.style.seen *= 0.4; } this.reborn(); this.wake(); this.reborn(); this.hud.black(''); }
    const fight = this.live.filter(e => e.fighting && e.dist < 22); this.danger += ((fight.length ? 1 : 0) - this.danger) * (1 - Math.exp(-dt * (fight.length ? 1.2 : 0.35)));
    if (!this.target || this.targetT > 4 || !this.target.alive) { const n = fight.sort((a, b) => a.dist - b.dist)[0]; if (n && n.dist < 9) { this.target = n; this.targetT = 3; } else if (this.targetT > 4 || this.target?.state !== 'dead' || this.targetT > 1.5) this.target = null; }
    this.attacker = this.live.filter(e => e.state === 'windup' && e.dist < e.cfg.reach + 2.2 || e.state === 'swing' && e.k < 0.42).sort((a, b) => a.dist - b.dist)[0] || null;
  }
}
export { KINDS };
