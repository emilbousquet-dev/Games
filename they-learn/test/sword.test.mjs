import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Sword } from '../src/sword.js';

// Plays a mouse path: move(t) gives the speed in pixels per second.
function play(sword, time, { fps = 60, move = () => [0, 0], slash = false, block = false, each } = {}) {
  const dt = 1 / fps, events = [];
  for (let i = 0; i < Math.round(time * fps); i++) {
    const [x, y] = move((i + 0.5) * dt);
    const look = sword.update(dt, { dx: x * dt, dy: y * dt, slash, block });
    events.push(...sword.takeEvents());
    if (each) each(look);
  }
  return events;
}
const swings = e => e.filter(x => x.type === 'swing').map(x => x.swing);
const ready = () => { const s = new Sword(); play(s, 0.3, { slash: true, move: () => [-900, 0] }); play(s, 0.25, { slash: true }); return s; };

test('slow moves only aim, they are not swings', () => {
  assert.equal(swings(play(new Sword(), 1.5, { slash: true, move: () => [120, 0] })).length, 0);
});

test('a fast flick is one strong swing in the right direction', () => {
  const s = ready();
  const got = swings([...play(s, 0.16, { slash: true, move: () => [2800, 0] }), ...play(s, 0.4, { slash: true })]);
  assert.equal(got.length, 1);
  assert.equal(got[0].dir, 'right');
  assert.ok(got[0].peak > 8, `peak ${got[0].peak}`);
  assert.ok(s.damage(got[0]) > 20, `damage ${s.damage(got[0])}`);
});

test('the blade swings through a little, then settles', () => {
  const s = ready(); let far = -9;
  play(s, 0.14, { slash: true, move: () => [2600, 0], each: () => { far = Math.max(far, s.ax); } });
  play(s, 0.6, { slash: true, each: () => { far = Math.max(far, s.ax); } });
  const over = far - s.tx;
  assert.ok(over > 0.01 && over < 0.35, `overshoot ${over}`);
  assert.ok(Math.abs(s.ax - s.tx) < 0.01, 'settled');
});

test('changing direction makes a second swing', () => {
  const s = ready();
  const got = swings([...play(s, 0.16, { slash: true, move: () => [2800, 0] }), ...play(s, 0.16, { slash: true, move: () => [-2800, 0] }), ...play(s, 0.3, { slash: true })]);
  assert.deepEqual(got.map(x => x.dir), ['right', 'left']);
});

test('circles stay under control', () => {
  const s = new Sword();
  play(s, 3, { slash: true, move: t => [1800 * Math.cos(t * 9), 1800 * Math.sin(t * 9)], each: () => {
    assert.ok(Number.isFinite(s.ax + s.ay + s.roll));
    assert.ok(Math.abs(s.ax) < 1.9 && Math.abs(s.ay) < 1.7, `${s.ax} ${s.ay}`);
  } });
});

test('it feels the same on slow and fast computers', () => {
  const end = [30, 60, 144].map(fps => { const s = new Sword(); play(s, 0.2, { fps, slash: true, move: () => [1500, 700] }); return s; });
  for (const s of end) assert.ok(Math.hypot(s.ax - end[1].ax, s.ay - end[1].ay) < 0.08, `${s.ax} vs ${end[1].ax}`);
});

test('a quick tap is a jab that reaches forward', () => {
  const s = new Sword(); play(s, 0.2); let far = 0;
  play(s, 0.08, { slash: true });
  const got = swings(play(s, 0.5, { each: () => { far = Math.min(far, s.tip.z); } }));
  assert.deepEqual(got.map(x => x.kind), ['jab']);
  assert.ok(far < -1.95, `tip reached ${far}`);
});

test('holding the blade back loads a heavy hit', () => {
  const s = ready();
  assert.ok(play(s, 0.6, { slash: true }).some(e => e.type === 'charged') || s.charge > 0);
  assert.equal(swings(play(s, 0.16, { slash: true, move: () => [2800, 0] }))[0].heavy, true);
});

test('block, parry and no parry spamming', () => {
  const s = new Sword();
  assert.equal(s.defend('left').result, 'hit');
  play(s, 0.05, { block: true }); assert.equal(s.defend('left').result, 'parry');
  play(s, 0.3, { block: true }); assert.equal(s.defend('left').result, 'block');
  play(s, 0.05); play(s, 0.1, { block: true }); assert.equal(s.defend('left').result, 'block');
  play(s, 0.3, { block: true, move: () => [-900, 0] }); assert.equal(s.defend('left').clean, true);
});

test('fast swings never pass through an enemy, and hit once', () => {
  const s = ready(), a = new Vector3(0, -1.5, -1.3), b = new Vector3(0, 0.2, -1.3), foe = {}; let hits = 0;
  play(s, 0.4, { fps: 30, slash: true, move: t => [t < 0.14 ? 4000 : 0, 0], each: () => { if (s.hit(foe, a, b, 0.3)) hits++; } });
  assert.equal(hits, 1);
});

test('shaking the mouse is much weaker than real cuts', () => {
  const a = new Vector3(0, -1.5, -1.3), b = new Vector3(0, 0, -1.3);
  const total = move => {
    const s = new Sword(), foe = {}; let sum = 0;
    play(s, 4, { slash: true, move, each: () => { const h = s.hit(foe, a, b, 0.3); if (h) { sum += s.damage(h.swing); s.bite(); } } });
    return sum;
  };
  const cuts = total(t => [t % 0.45 < 0.2 ? (Math.floor(t / 0.45) % 2 ? 3000 : -3000) : 0, 0]);
  for (const f of [40, 60]) {
    const shake = total(t => [3000 * Math.sign(Math.sin(t * f)), 0]);
    assert.ok(shake < cuts / 4, `shake ${shake} vs cuts ${cuts}`);
  }
});

test('the camera turns when the arm cannot go further', () => {
  const s = new Sword(); let turned = 0;
  play(s, 0.5, { slash: true, move: () => [2000, 0], each: l => { turned += l.x; } });
  assert.ok(turned > 500, `turned ${turned}`);
});

test('a sideways swing from the ready position hits a standing enemy', () => {
  for (const way of [-1, 1]) for (const fps of [30, 60, 144]) {
    const s = new Sword(), foe = {}, a = new Vector3(0, -1.5, -1.3), b = new Vector3(0, 0, -1.3); let best = 0;
    play(s, 0.3);
    const cut = (time, dir) => play(s, time, { fps, slash: true, move: () => [dir * 2600, 0], each: () => { const h = s.hit(foe, a, b, 0.3); if (h) best = Math.max(best, s.damage(h.swing)); } });
    cut(0.1, -way); cut(0.2, way);
    assert.ok(best > 8, `way ${way} at ${fps} fps did ${best}`);
  }
});

test('a chop from above still comes straight down', () => {
  const s = new Sword(), foe = {}, a = new Vector3(0, -1.5, -1.3), b = new Vector3(0, 0, -1.3); let hit = null;
  play(s, 0.2, { slash: true, move: () => [0, -900] });
  play(s, 0.2, { slash: true, move: () => [0, 3000], each: () => { hit = s.hit(foe, a, b, 0.3) || hit; } });
  assert.ok(hit); assert.equal(hit.swing.dir, 'down');
});
