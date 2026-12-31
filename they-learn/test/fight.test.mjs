// A robot plays the real game, to check that fights work and feel fair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, aim, slasher, play, nobody, over, mean, flat } from './robot.mjs';

test('every enemy finds you, attacks and can beat someone who does nothing', () => { for (const kind of ['ghoul', 'soldier', 'knight', 'brute']) { const g = arena([kind], 9), t = play(g, nobody, 60, over); assert.ok(g.player.dead, `${kind} did not win in 60 s, hp ${g.player.hp | 0}, ${g.live[0].state}`); assert.ok(t > 3, `${kind} won in only ${t.toFixed(1)} s`); } });

test('swinging the sword beats ghouls and soldiers', () => {
  for (const kind of ['ghoul', 'soldier']) { let wins = 0; const times = []; for (let n = 0; n < 6; n++) { const g = arena([kind], 6), t = play(g, slasher(['left', 'right', 'down']), 60, over); if (!g.player.dead) wins++; times.push(t); } console.log(kind, `${wins}/6 wins`, mean(times).toFixed(1), 's'); assert.ok(wins >= 4, `${kind}: ${wins}/6 wins`); }
});

test('a block at the last moment is a parry, and the next hit hurts a lot', () => {
  const g = arena(['knight'], 3); let parries = 0; const bot = slasher(['left', 'right']);
  play(g, g => { const e = aim(g, 1.8), i = g.input; if (!e) return; i.slash = false; i.block = false; if (e.state === 'stagger' && e.open) { bot(g); return; } i.block = e.state === 'windup' ? e.long - e.t < 0.02 : e.state === 'swing' && e.k < 0.6; }, 40, g => { const s = g.stats || {}; parries = s.parry || 0; return parries >= 4 || over(g); });
  assert.ok(parries >= 3 || g.kills, `${parries} parries`); assert.ok(g.words.includes('Big hit!'), g.words.join());
});

test('holding the block toward the hit saves you, but costs stamina', () => {
  const g = arena(['soldier'], 3); let low = 100; play(g, g => { const e = aim(g, 1.8), i = g.input, a = g.attacker; i.block = true; i.dx = a ? { left: -30, right: 30 }[{ right: 'left', left: 'right' }[a.move]] || 0 : 0; low = Math.min(low, g.player.stamina); if (!a) { g.sword.gx = 0; } if (!e) i.block = false; }, 20, over);
  assert.ok(g.player.hp > 45, `hp ${g.player.hp | 0}`); assert.ok(low < 95, `stamina never went down: ${low}`);
});

test('a dodge at the right time makes the hit miss', () => { const g = arena(['knight'], 3); let hits = 0; const h = g.hurt.bind(g); g.hurt = (...a) => { hits++; h(...a); }; play(g, g => { const e = aim(g, 1.8); if (e?.state === 'swing' && e.k > 0.05 && e.k < 0.3) { g.input.pressed.add('Space'); g.input.keys.add('KeyA'); g.player.stamina = 100; } }, 25, over); assert.ok(g.stats.dodge > 3, `${g.stats.dodge} dodges`); assert.ok(hits <= g.stats.dodge * 0.35, `${hits} hits in ${g.stats.dodge} dodges`); });

test('a kick breaks a guard', () => { const g = arena(['soldier'], 2.5); play(g, nobody, 3); const e = g.live[0]; e.go('fight'); e.guard = 'left'; e.guardLeft = 3; e.wait = 9; e.pos.set(0, 0, -1.5); g.player.pos.set(0, 0, 0); g.player.hp = 100; g.player.stamina = 100; play(g, g => { aim(g, 1.5); if (!g.stats?.k) { g.input.pressed.add('KeyF'); g.stat('k'); } }, 0.4); assert.equal(e.state, 'stagger'); });

test('two at once: they take turns, and resting brings everyone back', () => {
  const g = arena(['soldier', 'soldier', 'ghoul'], 5); let most = 0; g.player.max = g.player.hp = 1e9; play(g, nobody, 20, g => { most = Math.max(most, g.live.filter(e => e.state === 'windup' || e.state === 'swing').length); return false; }); assert.ok(most <= 2, `${most} attacked together`);
  for (const e of g.live) e.kill('left'); play(g, nobody, 20); assert.equal(g.live.length, 0); g.rest(flat.fires[0]); assert.equal(g.live.length, 3);
});
