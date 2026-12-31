// A robot that plays the real game rules without a screen. The tests use it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { readFighters } from '../src/fighter.js';
import { Game } from '../src/game.js';

const file = fs.readFileSync(new URL('../assets/fighters.bin', import.meta.url)), data = readFighters(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const material = new THREE.MeshBasicMaterial(), one = new Proxy({ eyes: material }, { get: () => material }), materials = new Proxy({}, { get: () => one });
export const flat = { height: () => 0, push() {}, fires: [{ x: 0, y: 0, z: 60 }], places: [] }, DT = 1 / 60;
export { data, materials };

export function arena(kinds, dist = 5) {
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.05, 500), words = [], hud = new Proxy({}, { get: (_, k) => k === 'word' ? w => words.push(w) : () => {} });
  const g = new Game({ data, materials, world: flat, camera, hud, spots: kinds.map((kind, i) => ({ kind, x: i * 1.5, z: -dist, yaw: 0 })) }); g.player.reset(0, 0, 0); g.populate(true); g.words = words; g.input = { dx: 0, dy: 0, slash: false, block: false, keys: new Set(), pressed: new Set() }; return g;
}
// Always look at the closest enemy, and walk to a good distance.
export function aim(g, keep = 1.7) {
  const p = g.player, e = g.live.filter(o => o.alive).sort((a, b) => a.dist - b.dist)[0], i = g.input; i.keys.clear(); i.pressed.clear(); i.dx = i.dy = 0; if (!e) return null;
  const want = Math.atan2(-(e.pos.x - p.pos.x), -(e.pos.z - p.pos.z)), off = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)); p.yaw += off * 0.25; p.pitch += (Math.atan2((e.kind === 'ghoul' ? 0.95 : 1.25 * e.cfg.size) - 1.68, e.dist || 5) - p.pitch) * 0.2; const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z); if (d > keep + 0.15) i.keys.add('KeyW'); else if (d < keep - 0.4) i.keys.add('KeyS'); return e;
}
// Big swings with the mouse: hold, pull to one side, sweep to the other.
export function slasher(ways) {
  let t = 0, n = 0; return g => { const e = aim(g); if (!e) return; const i = g.input, way = ways[n % ways.length]; t += DT; if (g.player.stamina < 15 && t < 0.02) { t = 0; i.slash = false; return; }
    if (way === 'jab') { i.slash = t < 0.06; if (t > 0.6) { t = 0; n++; } return; }
    const x = way === 'left' ? -1 : way === 'right' ? 1 : 0, y = way === 'up' ? -1 : way === 'down' ? 1 : 0; i.slash = t < 0.42; if (t < 0.2) { i.dx = -x * 24; i.dy = -y * 20; } else if (t < 0.4) { i.dx = x * 58; i.dy = y * 50; } if (t > 0.62) { t = 0; n++; } };
}
export const nobody = g => aim(g);
export function play(g, bot, seconds, stop = () => false) { let t = 0; for (; t < seconds && !stop(g); t += DT) { bot(g); g.tick(DT, g.input); const p = g.player; assert.ok(Number.isFinite(p.pos.x + p.pos.z + p.hp + p.yaw), 'player numbers'); for (const e of g.live) assert.ok(Number.isFinite(e.pos.x + e.pos.z + e.hp + e.yaw + e.f.bones[5].quaternion.x), `${e.kind} ${e.state} numbers`); } return t; }
export const over = g => g.player.dead || !g.live.some(e => e.alive), mean = l => l.reduce((a, b) => a + b, 0) / l.length;
