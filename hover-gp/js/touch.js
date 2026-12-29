// ============================================================
//  SIGMA HOVER GP — TOUCH CONTROLS (phones and tablets)
//  Left thumb: slide on the steering pad.
//  Right thumb: DRIFT (hold), ITEM (tap, or hold to drag it
//  behind you) and BRAKE. The gas is automatic.
// ============================================================
window.HG = window.HG || {};

HG.Touch = (function () {
  const U = HG.U;
  const state = { steer: 0, drift: false, item: false, brake: false };
  let on = false, root = null, pad = null, knob = null, shown = false;
  const isTouch = () => (window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);

  function el(tag, cls, parent, html) { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; parent.appendChild(e); return e; }

  // a button that is "held" while a finger is on it
  function holdButton(cls, html, key) {
    const b = el('div', 'tbtn ' + cls, root, html);
    const down = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } state[key] = true; b.classList.add('down'); if (HG.Audio) HG.Audio.init(); };
    const up = (e) => { e.preventDefault(); state[key] = false; b.classList.remove('down'); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    return b;
  }

  function build() {
    root = el('div', '', document.body);
    root.id = 'touch';
    // the steering pad: where your finger is on it = how much you turn
    pad = el('div', 'tpad', root, '<span class="ta l">◀</span><span class="ta r">▶</span>');
    knob = el('div', 'tknob', pad);
    let pid = null;
    const steerAt = (e) => {
      const r = pad.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.36);
      state.steer = U.clamp(x, -1, 1);
      knob.style.transform = 'translateX(' + (state.steer * r.width * 0.36) + 'px)';
    };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pid = e.pointerId; try { pad.setPointerCapture(pid); } catch (err) { /* fine */ } pad.classList.add('down'); steerAt(e); if (HG.Audio) HG.Audio.init(); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === pid) steerAt(e); });
    const release = (e) => { if (e.pointerId !== pid) return; pid = null; state.steer = 0; knob.style.transform = ''; pad.classList.remove('down'); };
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
    pad.addEventListener('lostpointercapture', release);
    holdButton('drift', 'DRIFT', 'drift');
    holdButton('item', 'ITEM', 'item');
    holdButton('brake', 'BRAKE', 'brake');
    // tapping the item box (top left) also uses the item
    holdButton('itembox', '', 'item');
    const pause = el('div', 'tbtn pause', root, 'II');
    pause.addEventListener('pointerdown', (e) => { e.preventDefault(); const g = HG.Game; if (g.state === 'race' && g.race && !g.race.ended) g.pause(!g.paused); });
  }

  function setOn(v) {
    if (v === on) return;
    on = v;
    document.body.classList.toggle('touch', on);
    if (on && !root) build();
  }

  function init() {
    if (isTouch()) setOn(true);
    // a finger on the screen turns touch mode on, a keyboard key turns it off
    window.addEventListener('touchstart', () => setOn(true), { passive: true });
    window.addEventListener('keydown', () => setOn(false));
  }

  // show the buttons only while racing
  function update() {
    if (!root) return;
    const g = HG.Game;
    const want = on && g.state === 'race' && !!g.race && !g.paused && !g.race.ended && g.race.phase !== 'intro' && g.views.length === 1;
    if (want !== shown) {
      shown = want;
      root.style.display = want ? 'block' : 'none';
      if (!want) { state.steer = 0; state.drift = state.item = state.brake = false; knob.style.transform = ''; root.querySelectorAll('.down').forEach((b) => b.classList.remove('down')); }
    }
  }

  return { init, update, state, get active() { return on && shown; }, get on() { return on; } };
})();
