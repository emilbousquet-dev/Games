// Everything drawn on top of the world: health, stamina, the compass, warnings and words.
import { FROM } from './enemy.js';

const $ = id => document.getElementById(id), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const FLASK = full => `<svg viewBox="0 0 17 24"><path d="M6 1h5v6c4 2 5 5 5 9 0 5-3 7-7.500 7S1 21 1 16c0-4 1-7 5-9z" fill="${full ? '#a3221a' : 'rgba(0,0,0,.5)'}" stroke="#c9a25a" stroke-width="1.200"/></svg>`;
const FIRE = '<svg viewBox="0 0 18 20"><path d="M9 1c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 1 3 2 3 1-2 1-5 1-8z" fill="#ff9a3c"/></svg>', BLADE = '<svg viewBox="0 0 18 20"><path d="M8 1h2l.5 12h3.500v2h-4v4h-2v-4H4v-2h3.500z" fill="#c9d3e6"/></svg>';

export class Hud {
  constructor(keys = k => k.replace('Key', '')) { this.key = keys; this.seen = {}; this.slowHp = 1; this.foeHp = 1; this.wordT = 0; this.redT = 0; this.blackT = 9; this.blackLong = 0; this.marks = []; this.hintT = 0; this.lesson = 0; this.shown = ''; this.did = {}; }
  show(on) { $('hud').classList.toggle('off', !on); }
  word(text, big = false) { const w = $('word'); w.textContent = text; w.className = big ? 'big' : ''; this.wordT = big ? 1.3 : 0.8; }
  hurt(from, damage) { this.redT = Math.min(1, 0.45 + damage / 60); const a = { left: 90, right: -90, up: 180, jab: 0 }[from]; $('cut').style.background = from === 'jab' ? 'none' : `linear-gradient(${a}deg,rgba(150,10,6,.75),transparent 32%)`; }
  fell() { this.black('You fell', 3.3, 1.2); }
  black(text = '', long = 1.5, wait = 0) { $('black').textContent = text; this.blackT = -wait; this.blackLong = long - wait; }
  k(code) { return `<kbd>${this.key(code)}</kbd>`; }

  compass(world) {
    const way = $('way'); way.textContent = ''; this.marks = []; const add = (html, o) => { const s = document.createElement('span'); s.innerHTML = html; way.append(s); this.marks.push({ s, w: s.offsetWidth / 2, ...o }); };
    for (const [t, a] of [['N', 0], ['E', -Math.PI / 2], ['S', Math.PI], ['W', Math.PI / 2]]) add(t, { angle: a }); for (const f of world.fires) add(FIRE, { at: f, far: 420 }); for (const p of world.places) if (p.type === 'sword') add(BLADE, { at: p, far: 2000 });
  }
  // One small lesson at a time, until you have done it once.
  lessons(g) {
    const s = g.stats || {}, p = g.player, near = g.live.some(e => e.alive && e.dist < 26), list = [
      [`${this.k('KeyW')}${this.k('KeyA')}${this.k('KeyS')}${this.k('KeyD')} to walk, mouse to look around`, () => (this.walked ||= 0) > 6, () => { this.walked = (this.walked || 0) + Math.hypot(p.vel.x, p.vel.z) / 60; }],
      ['Hold <kbd>left click</kbd> and swing the mouse to slash', () => (s.left || 0) + (s.right || 0) + (s.up || 0) + (s.down || 0) >= 4], ['Click <kbd>left</kbd> quickly to jab', () => s.jab >= 1], ['Pull the sword far back, wait a moment, then swing: a heavy hit', () => near || this.lessonT > 12],
      ['Hold <kbd>right click</kbd> to block. Move the mouse toward the red mark', () => (this.did.block ||= g.sword.mode === 'block' && g.sword.sinceBlock > 0.6)], ['Start the block at the very last moment: a parry. Then hit back!', () => s.parry >= 1 || this.lessonT > 40], [`<kbd>Space</kbd> to dodge, ${this.k('KeyF')} to kick a blocking enemy`, () => s.dodge >= 1 || this.lessonT > 25] ];
    const now = list[this.lesson]; if (!now) return ''; now[2]?.(); this.lessonT = (this.lessonT || 0) + 1 / 60; if (now[1]()) { this.lesson++; this.lessonT = 0; } return now[0];
  }

  update(dt, g) {
    const p = g.player, hp = Math.max(0, p.hp / p.max), set = (el, k) => { el.style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`; };
    this.slowHp += (hp - this.slowHp) * Math.min(1, dt * (hp < this.slowHp ? 2.2 : 12)); set($('hp').lastElementChild, hp); set($('hp').firstElementChild, this.slowHp); set($('st').firstElementChild, p.stamina / 100); $('st').classList.toggle('low', p.stamina < 15);
    if (this.flasks !== p.flasks) { this.flasks = p.flasks; $('flasks').innerHTML = [0, 1, 2].map(i => FLASK(i < p.flasks)).join(''); }
    const e = g.target; $('foe').style.opacity = e ? 1 : 0;
    if (e) { if (this.foe !== e) { this.foe = e; this.foeHp = e.hp / e.max; $('name').textContent = e.cfg.name; $('know').style.visibility = e.style ? '' : 'hidden'; } const k = Math.max(0, e.hp / e.max); this.foeHp += (k - this.foeHp) * Math.min(1, dt * 2.5); const [slow, now] = $('foe').querySelector('.bar').children; set(now, k); set(slow, this.foeHp); if (e.style) set($('know').querySelector('i'), e.level); } else this.foe = null;
    // Where the next hit comes from. It turns white at the moment to parry.
    const a = g.attacker; for (const m of $('warn').children) { const on = a && FROM[a.move] === m.dataset.w; if (!on) { m.style.opacity = 0; continue; } const left = a.state === 'swing' ? 0 : a.long - a.t, close = Math.max(0, 1 - left / 0.75), now = left < 0.1; m.style.opacity = 0.25 + close * 0.75; m.style.stroke = now ? '#fff3d8' : '#e0402c'; m.style.strokeWidth = now ? 8 : 3 + close * 3; }
    this.wordT -= dt; $('word').style.opacity = Math.max(0, Math.min(1, this.wordT * 3)); this.redT = Math.max(0, this.redT - dt * 1.7); $('cut').style.opacity = this.redT; $('red').style.opacity = Math.max(this.redT * 0.8, hp < 0.32 && !p.dead ? 0.42 + 0.16 * Math.sin(g.time * 5.5) : 0);
    this.blackT += dt; const b = this.blackT, L = this.blackLong; $('black').style.opacity = b < 0 || b > L + 0.9 ? 0 : b < 0.5 && L > 1.6 ? b * 2 : b < L ? 1 : 1 - (b - L) / 0.9; 
    for (const m of this.marks) { let ang = m.angle, show = 1; if (m.at) { const dx = m.at.x - p.pos.x, dz = m.at.z - p.pos.z, d = Math.hypot(dx, dz); ang = Math.atan2(-dx, -dz); show = d > m.far ? 0 : m.far > 1000 ? 0.75 : 1 - d / m.far * 0.75; } const x = -wrap(ang - p.yaw) / 1.15; m.s.style.transform = `translateX(${((x * 0.5 + 0.5) * (this.wide ||= $('way').clientWidth) - m.w).toFixed(1)}px)`; m.s.style.opacity = Math.abs(x) < 1.05 ? show : 0; }
    const text = g.canRest ? `${this.k('KeyE')} Rest at the fire` : p.hp < 45 && p.flasks > 0 && p.drink < 0 && !p.dead ? `${this.k('KeyR')} Drink to heal` : this.lessons(g); if (text !== this.shown) { this.shown = text; if (text) $('hint').innerHTML = text; $('hint').style.opacity = text ? 1 : 0; }
  }
}
