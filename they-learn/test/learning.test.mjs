// The big promise of the game: strong enemies learn how you fight. This file measures it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, slasher, play, mean } from './robot.mjs';

// How many of your swings he blocks. known = how much he already saw of you.
function blockRate(ways, known, seconds = 14) {
  const all = []; for (let n = 0; n < 3; n++) {
    const g = arena(['knight'], 4), e = g.live[0], s = slasher(ways); g.player.max = g.player.hp = 1e9; e.hp = 1e9; if (known) { e.style.time = known; for (let i = 0; i < 30; i++) e.style.see(ways[i % ways.length]); }
    play(g, g => { s(g); g.player.stamina = 100; }, seconds); all.push((g.stats.blocked || 0) / ((g.stats.blocked || 0) + (g.stats.hit || 0) || 1));
  } return mean(all);
}
test('the same move gets blocked more and more, and changing your style helps', () => {
  const early = blockRate(['left'], 0), late = blockRate(['left'], 70), mixed = blockRate(['left', 'right', 'down', 'jab', 'right', 'left', 'jab', 'down'], 70); console.log('blocked: early', early.toFixed(2), 'late', late.toFixed(2), 'late but mixed', mixed.toFixed(2));
  assert.ok(late > early + 0.12, `early ${early.toFixed(2)} late ${late.toFixed(2)}`); assert.ok(late > mixed + 0.05, `same move ${late.toFixed(2)} mixed ${mixed.toFixed(2)}`); assert.ok(late < 0.85, `never impossible: ${late}`);
});
test('weak enemies never learn', () => { for (const k of ['soldier', 'ghoul']) assert.equal(arena([k], 4).live[0].style, null); });
