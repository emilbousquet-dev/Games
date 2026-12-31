// How a strong enemy learns. It remembers your last moves, and the longer the fight, the better it reads you.
export const MOVES = ['left', 'right', 'up', 'down', 'jab'];

export class Style {
  constructor(speed = 1) { this.speed = speed; this.time = 0; this.seen = 0; this.moves = Object.fromEntries(MOVES.map(m => [m, 0])); this.dodges = { left: 0, right: 0, back: 0 }; this.parries = 0; }
  tick(dt) { this.time += dt; }
  see(move) { this.seen++; for (const m of MOVES) this.moves[m] *= 0.86; this.moves[move] += 1; } // new moves count more than old ones
  seeDodge(way) { for (const k in this.dodges) this.dodges[k] *= 0.85; this.dodges[way] += 1; }
  seeParry() { this.parries += 1; }

  // 0 = knows nothing, 1 = knows you completely.
  get level() { return (1 - Math.exp(-this.time * this.speed / 40)) * (1 - Math.exp(-this.seen * this.speed / 8)); }
  share(move) { const t = MOVES.reduce((s, m) => s + this.moves[m], 0); return t ? this.moves[move] / t : 0.2; }

  // Which attack does it expect next? null means it just guesses.
  expect(rnd = Math.random) {
    if (rnd() > 0.25 + this.level * 0.75) return null;
    const sharp = 1 + this.level * 2.5, w = MOVES.map(m => (this.share(m) + 0.02) ** sharp); let x = rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return MOVES[i]; }
    return 'jab';
  }
  // It was sure of itself, and you did something new: that hit hurts more.
  fooled(move) { return this.level > 0.35 && this.share(move) < 0.14; }
  // Knows which way you jump, so it swings there. Knows you love to parry, so it waits a moment.
  dodgeSide() { const { left, right } = this.dodges; return this.level > 0.3 && Math.abs(left - right) > 1 ? (left > right ? 'left' : 'right') : null; }
  delay(rnd = Math.random) { return rnd() < this.level * Math.min(0.7, this.parries * 0.14) ? 0.22 + rnd() * 0.3 : 0; }
}
