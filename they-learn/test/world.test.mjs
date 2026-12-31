// The robot travels through the real world and fights whatever it meets. Nothing may crash, get stuck or become slow.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWorld } from '../src/world.js';
import { Game, choosePacks } from '../src/game.js';
import { data, materials, aim, slasher, DT } from './robot.mjs';

const world = createWorld({ grass: 0 });
test('monsters live everywhere, but never on top of a fire', () => {
  const spots = choosePacks(world.places); for (const k of ['ghoul', 'soldier', 'knight', 'brute']) assert.ok(spots.filter(s => s.kind === k).length >= 8, k); for (const f of world.fires) for (const s of spots) assert.ok(Math.hypot(f.x - s.x, f.z - s.z) > 20, `${s.kind} too close to a fire`);
  let empty = 0, n = 0; for (let x = -550; x <= 550; x += 110) for (let z = -550; z <= 550; z += 110) { n++; if (!spots.some(s => Math.hypot(s.x - x, s.z - z) < 110)) empty++; } assert.ok(empty / n < 0.12, `${empty} of ${n} areas are empty`);
});
test('a long journey with many fights', () => {
  const g = new Game({ data, materials, world, camera: new THREE.PerspectiveCamera(70, 1.6, 0.05, 500) }), input = g.input = { dx: 0, dy: 0, slash: false, block: false, keys: new Set(), pressed: new Set() }, hit = slasher(['left', 'jab', 'right', 'down']); g.populate(true);
  const route = world.places.slice(1).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 5); let goal = 0, walked = 0, most = 0, times = [], last = g.player.pos.clone(), stuck = 0;
  for (let i = 0; i < 60 * 150; i++) {
    const p = g.player, foe = g.live.filter(e => e.alive && e.dist < 7).length; if (p.hp < 45 && p.flasks) input.pressed.add('KeyR');
    if (foe && !p.dead) hit(g); else { input.slash = false; input.keys.clear(); input.pressed.clear(); input.dx = input.dy = 0; const q = route[goal % route.length], dx = q.x - p.pos.x, dz = q.z - p.pos.z; if (Math.hypot(dx, dz) < q.r * 0.8) goal++; const off = Math.atan2(-dx, -dz) + (stuck > 40 ? 1.2 : 0) - p.yaw; p.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * 0.2; input.keys.add('KeyW').add('ShiftLeft'); const m = Math.hypot(p.pos.x - last.x, p.pos.z - last.z); stuck = m < 0.02 ? stuck + 1 : Math.max(0, stuck - 0.5); }
    last.copy(p.pos); const t = performance.now(); g.tick(DT, input); times.push(performance.now() - t); walked += Math.min(1, Math.hypot(p.pos.x - last.x, p.pos.z - last.z)); most = Math.max(most, g.live.filter(e => e.alive).length);
    assert.ok(Number.isFinite(p.pos.x + p.pos.y + p.hp + p.yaw)); for (const e of g.live) assert.ok(Number.isFinite(e.pos.x + e.pos.y + e.hp + e.yaw), e.kind + e.state);
  }
  times.sort((a, b) => a - b); const middle = times[times.length >> 1], slow = times[times.length * 0.98 | 0]; console.log(`walked ${walked | 0} m, visited ${goal} places, ${g.kills} kills, most awake ${most}, one frame of rules takes ${middle.toFixed(2)} ms, slowest ones ${slow.toFixed(1)} ms`, g.stats);
  assert.ok(walked > 250, `only ${walked | 0} m`); assert.ok(g.kills > 2, `${g.kills} kills`); assert.ok(most <= 11); assert.ok(slow < 12, `too slow: ${slow} ms`);
});
