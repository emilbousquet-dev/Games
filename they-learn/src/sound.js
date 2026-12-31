// Every sound in the game. Sounds in the world get quieter with distance and come from the correct side.
import { Vector3 } from 'three';

const to = new Vector3(), right = new Vector3(), front = new Vector3();
export class Sound {
  constructor(files) { this.files = files; this.bank = {}; this.loops = {}; this.last = {}; this.master = 0.8; this.ear = null; }

  // Browsers only allow sound after a click.
  async start() {
    if (this.ctx) { this.ctx.resume?.().catch(() => {}); return; }
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Audio) return;
    const c = this.ctx = new Audio(); this.out = c.createGain(); this.out.gain.value = this.master;
    const squash = c.createDynamicsCompressor(); squash.threshold.value = -14; squash.ratio.value = 5; this.out.connect(squash).connect(c.destination);
    // A long soft echo, like a huge empty plain.
    const n = c.sampleRate * 2.2 | 0, echo = c.createBuffer(2, n, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = echo.getChannelData(k); let s = 0; for (let i = 0; i < n; i++) { s += ((Math.random() * 2 - 1) - s) * 0.35; d[i] = s * (1 - i / n) ** 3.2; } }
    this.echo = c.createConvolver(); this.echo.buffer = echo; const wet = c.createGain(); wet.gain.value = 0.5; this.echo.connect(wet).connect(this.out);
    c.resume?.().catch(() => {});
    await Promise.all(Object.entries(this.files).map(async ([name, data]) => { try { const b = await c.decodeAudioData(data.slice(0)), key = name.replace(/-\d+$/, ''); (this.bank[key] ||= []).push(b); } catch { /* one missing sound must not stop the game */ } }));
    for (const [name, volume] of Object.entries(this.wanted || {})) this.loop(name, volume);
  }
  volume(v) { this.master = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  listen(camera) { this.ear = camera; }

  play(name, { at = null, volume = 1, rate = 1, vary = 0.08, echo = 0.12, delay = 0, far = 5 } = {}) {
    const list = this.bank[name]; if (!list || !this.ctx || this.ctx.state !== 'running') return;
    let k = Math.random() * list.length | 0; if (list.length > 1 && k === this.last[name]) k = (k + 1) % list.length; this.last[name] = k; // never the same one twice
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = list[k]; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    let gain = volume, node = g;
    if (at && this.ear) {
      const e = this.ear.matrixWorld.elements; to.set(at.x - e[12], at.y - e[13], at.z - e[14]); const d = to.length(); if (d > 70) return; to.divideScalar(d || 1); right.set(e[0], e[1], e[2]); front.set(-e[8], -e[9], -e[10]);
      gain *= 1 / (1 + (d / far) ** 1.6); const pan = c.createStereoPanner(), dull = c.createBiquadFilter(); pan.pan.value = to.dot(right) * 0.75 * Math.min(1, d / 1.5);
      dull.type = 'lowpass'; dull.frequency.value = Math.max(900, 18000 / (1 + d / 14)) * (to.dot(front) < -0.2 ? 0.45 : 1); g.connect(dull).connect(pan); node = pan;
    }
    g.gain.value = gain; s.connect(g); node.connect(this.out); if (echo) { const e = c.createGain(); e.gain.value = echo; node.connect(e).connect(this.echo); } s.start(c.currentTime + delay);
  }

  // Wind, fire and danger keep playing. Only their volume changes.
  loop(name, volume, speed = 0.8) {
    if (!Number.isFinite(volume)) return;
    (this.wanted ||= {})[name] = volume; const list = this.bank[name]; if (!list || !this.ctx) return;
    let l = this.loops[name];
    if (!l) {
      const c = this.ctx, src = list[0], n = src.length, f = Math.min(n >> 2, c.sampleRate * 1.5 | 0), b = c.createBuffer(1, n - f, c.sampleRate), a = src.getChannelData(0), d = b.getChannelData(0);
      for (let i = 0; i < n - f; i++) { const t = Math.min(1, i / f); d[i] = i < f ? a[i] * Math.sqrt(t) + a[n - f + i] * Math.sqrt(1 - t) : a[i]; } // the end melts into the start, so you never hear a click
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(this.out); s.start(); l = this.loops[name] = { g };
    }
    l.g.gain.setTargetAtTime(volume, this.ctx.currentTime, speed);
  }
}
