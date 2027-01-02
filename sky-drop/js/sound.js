// ============================================================
//  SKY DROP: SOUNDS (made with math), AND VOICES (js/voices.js)
// ============================================================
SD.Sound = (function () {
  let ctx, out, wind, windF, rumble, motor, muted = false, noise;
  function start() {
    if (ctx) { ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    out = ctx.createGain(); out.gain.value = muted ? 0 : 0.7; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, freq, q) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(out); s.start(); return { f, g }; };
    const a = loop('bandpass', 400, 0.7), b = loop('lowpass', 130, 0.5); wind = a.g; windF = a.f; rumble = b.g;
    const o = ctx.createOscillator(); motor = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 72; motor.gain.value = 0; const lf = ctx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 260; o.connect(lf); lf.connect(motor); motor.connect(out); o.start();
  }
  function tone(f, t, len, type, vol, slideTo) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), n = ctx.currentTime + t;
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, n); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, n + len);
    g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(vol || 0.2, n + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, n + len);
    o.connect(g); g.connect(out); o.start(n); o.stop(n + len + 0.05);
  }
  function puff(freq, len, vol, slideTo) {
    if (!ctx) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), n = ctx.currentTime;
    s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, n); f.frequency.exponentialRampToValueAtTime(slideTo || 80, n + len);
    g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.0001, n + len); s.connect(f); f.connect(g); g.connect(out); s.start(n); s.stop(n + len);
  }
  const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];   // each ring in a row sounds higher
  return {
    start,
    // the faster you go, the louder and higher the wind
    air(speed, state, paused) {
      if (!ctx) return; const n = ctx.currentTime, k = paused ? 0 : Math.min(1, speed / 100), set = (p, v) => p.setTargetAtTime(v, n, 0.08);
      set(wind.gain, k * k * 0.75 + (k ? 0.015 : 0)); set(windF.frequency, 250 + k * k * 1900); set(rumble.gain, state === 'drop' ? k * k * 0.9 : 0); set(motor.gain, state === 'plane' && !paused ? 0.13 : 0);
    },
    ring(chain, perfect) { const f = NOTES[Math.min(chain, NOTES.length - 1)]; tone(f, 0, 0.35, 'triangle', 0.3); tone(f * 1.5, 0.05, 0.35, 'sine', 0.18); if (perfect) tone(f * 2, 0.1, 0.5, 'sine', 0.2); },
    miss() { tone(220, 0, 0.18, 'triangle', 0.14, 160); },
    jump() { puff(1800, 0.7, 0.5, 200); },
    open() { puff(2600, 0.5, 0.9, 120); tone(130, 0.04, 0.4, 'sine', 0.5, 45); },
    // somebody says something: what = ready, yes, oof, excuse, cheer. who = pilot, you, woman, man, kid. side = -1 left ... 1 right. Gives back the words
    speak(what, who, vol = 1, side = 0, wait = 0) {
      const all = (SD.VOICES || []).filter((v) => v[0] === what && v[1] === who); if (!all.length) return ''; const fresh = all.filter((v) => !v.used), l = fresh.length ? fresh : all; if (!fresh.length) for (const v of all) v.used = false; const v = l[Math.floor(Math.random() * l.length)]; v.used = true;
      if (ctx && !muted) { const play = (b) => { const s = ctx.createBufferSource(), g = ctx.createGain(), n = ctx.currentTime + wait; s.buffer = b; s.playbackRate.value = who === 'pilot' || who === 'you' ? 1 : 0.94 + Math.random() * 0.13; g.gain.value = vol; let to = out; if (ctx.createStereoPanner && side) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.9, Math.min(0.9, side)); p.connect(out); to = p; } if (who === 'pilot') { const f = ctx.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = 1700; f.gain.value = 7; f.connect(to); to = f; } s.connect(g); g.connect(to); s.start(n); };
        if (v.sound) play(v.sound); else { const b = atob(v[3]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); ctx.decodeAudioData(a.buffer, (s) => { v.sound = s; play(s); }, () => {}); } }
      return v[2];
    },
    click() { tone(1500, 0, 0.03, 'square', 0.12, 900); tone(900, 0.06, 0.05, 'square', 0.08); },
    oof() { tone(210, 0, 0.10, 'sawtooth', 0.10, 150); tone(150, 0.07, 0.22, 'sawtooth', 0.09, 85); puff(700, 0.16, 0.5, 260); },
    splat() { puff(900, 0.35, 1, 70); tone(190, 0, 0.35, 'square', 0.12, 50); },
    splash() { puff(4200, 0.9, 0.8, 300); tone(120, 0, 0.3, 'sine', 0.5, 45); },
    // your head in the ground: a deep bang and a crack. Your tummy on the ground: a loud slap
    slam() { puff(3200, 0.12, 1, 400); tone(95, 0, 0.5, 'sine', 0.9, 34); tone(1400, 0.01, 0.05, 'square', 0.14, 500); setTimeout(() => puff(600, 0.5, 0.35, 90), 90); setTimeout(() => puff(500, 0.22, 0.5, 70), 1750); },
    belly() { puff(5200, 0.10, 1, 900); puff(700, 0.3, 0.9, 60); tone(150, 0, 0.28, 'sine', 0.7, 42); setTimeout(() => puff(600, 0.16, 0.4, 70), 420); },
    // a car that gets flat: a deep crash, bending metal, glass, and then the alarm
    crunch() {
      puff(6000, 0.16, 1, 700); puff(900, 0.7, 1, 50); tone(70, 0, 0.5, 'sine', 0.9, 30); for (let i = 0; i < 7; i++) tone(160 + Math.random() * 620, 0.02 + i * 0.035, 0.10 + Math.random() * 0.14, i % 2 ? 'square' : 'sawtooth', 0.07, 90 + Math.random() * 120);
      for (let i = 0; i < 16; i++) tone(2600 + Math.random() * 4200, 0.08 + Math.random() * 0.75, 0.07, 'triangle', 0.05); for (let i = 0; i < 9; i++) tone(i % 2 ? 660 : 880, 1.15 + i * 0.34, 0.28, 'square', 0.045);
    },
    // leaves and branches
    rustle(hard) { if (!ctx) return; for (let i = 0; i < 12; i++) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), n = ctx.currentTime + i * 0.05 + Math.random() * 0.04; s.buffer = noise; f.type = 'bandpass'; f.frequency.value = 2200 + Math.random() * 3200; f.Q.value = 0.8; g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime((hard ? 0.5 : 0.25) * (1 - i / 13), n + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.11); s.connect(f); f.connect(g); g.connect(out); s.start(n, Math.random()); s.stop(n + 0.13); } if (hard) [0, 0.07, 0.19].forEach((t) => tone(240 + Math.random() * 200, t, 0.05, 'square', 0.16, 70)); },
    bubbles() { for (let i = 0; i < 9; i++) { const f = 190 + Math.random() * 190; tone(f, 1.2 + i * 0.24 + Math.random() * 0.1, 0.11, 'sine', 0.16, f * 1.9); } },
    wasted() { tone(196, 0.55, 1.5, 'sawtooth', 0.10, 92); tone(98, 0.55, 1.9, 'triangle', 0.35, 46); },
    boing() { tone(180, 0, 0.45, 'sine', 0.4, 620); },
    boom() { puff(700, 1.2, 1, 40); tone(90, 0, 0.9, 'sine', 0.6, 300); },
    warn() { tone(880, 0, 0.1, 'square', 0.1); tone(880, 0.15, 0.1, 'square', 0.1); },
    // pigeons taking off: a quick flap-flap-flap
    wings(vol) { if (!ctx) return; for (let i = 0; i < 16; i++) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), n = ctx.currentTime + i * 0.055 + Math.random() * 0.03; s.buffer = noise; f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 500; f.Q.value = 1.1; g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(0.5 * vol * (1 - i / 17), n + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.05); s.connect(f); f.connect(g); g.connect(out); s.start(n, Math.random()); s.stop(n + 0.07); } },
    hop() { tone(300, 0, 0.12, 'sine', 0.15, 480); },
    land(good) { puff(500, 0.2, 0.4, 90); if (good) [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12 + i * 0.1, 0.4, 'triangle', 0.25)); },
    toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.7; return muted; },
  };
})();
