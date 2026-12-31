import test from 'node:test';
import assert from 'node:assert/strict';
import { Style, MOVES } from '../src/learn.js';
import { random } from '../src/textures.js';

const fight = (style, seconds, pick) => { for (let i = 0; i < seconds; i++) { style.tick(1); style.see(pick(i)); } return style; };
const guard = (style, move, rnd, n = 4000) => { let k = 0; for (let i = 0; i < n; i++) if (style.expect(rnd) === move) k++; return k / n; };

test('the longer the fight, the better it blocks your favourite move', () => {
  const rnd = random(4), at = [5, 20, 60].map(s => guard(fight(new Style(), s, () => 'left'), 'left', rnd));
  assert.ok(at[0] < at[1] && at[1] < at[2], at.join()); assert.ok(at[0] < 0.55, `early ${at[0]}`); assert.ok(at[2] > 0.75, `late ${at[2]}`);
});
test('mixing your moves keeps it guessing', () => {
  const rnd = random(5), mixed = fight(new Style(), 60, i => MOVES[i * 7 % 5]);
  for (const m of MOVES) assert.ok(guard(mixed, m, rnd) < 0.5, m);
});
test('you can trick it with a new move', () => {
  const s = fight(new Style(), 40, () => 'left');
  assert.equal(s.fooled('right'), true); assert.equal(s.fooled('left'), false);
});
test('it learns your new style too, so a trick only works for a while', () => {
  const s = fight(new Style(), 40, () => 'left'); fight(s, 10, () => 'right');
  assert.equal(s.fooled('right'), false); assert.ok(guard(s, 'right', random(6)) > 0.5);
});
