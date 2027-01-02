// ============================================================
//  SKY DROP: THE GAME (keys, camera, rings, points, screens)
// ============================================================
(function () {
  const U = SD.U, S = SD.S, $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const P = SD.Player, Snd = SD.Sound;
  let save = { best: {}, stars: {} };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem('skydrop') || '{}')); } catch (e) { /* saving is blocked, that's ok */ }
  const keep = () => { try { localStorage.setItem('skydrop', JSON.stringify(save)); } catch (e) { /* that's ok */ } };

  // ---------- set up the 3D ----------
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });      // some computers have two graphics cards: ask for the fast one
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(65, 1, 1, 9500);
  SD.renderer = renderer; renderer.localClippingEnabled = true; cam.layers.enable(1);
  SD.World.init(scene, renderer); SD.Sky.build(scene, renderer); SD.Birds.build(scene); P.build(scene); SD.Crash.build(scene); SD.Crash.buildWrecks(scene, SD.streets.shapes);
  let sharp = 1.5;
  function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, sharp)); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  // white wind lines and little bits of cloud that rush past you: this is what makes it FEEL fast
  const rushing = (geo, count, size, opacity) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, fog: false, depthWrite: false }), count);
    m.frustumCulled = false; m.renderOrder = 4; scene.add(m);
    return { m, size, opacity, bits: Array.from({ length: count }, () => ({ p: new THREE.Vector3(Math.random(), Math.random(), Math.random()).subScalar(0.5).multiplyScalar(size), k: 0.5 + Math.random() })) };
  };
  const windLine = rushing(new THREE.BoxGeometry(0.05, 0.05, 1), 130, 46, 0.7);
  // bits of cloud: soft round dots
  const fog = document.createElement('canvas'); fog.width = fog.height = 64;
  { const g = fog.getContext('2d'), k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, 'rgba(255,255,255,.8)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); }
  const wisps = rushing(new THREE.PlaneGeometry(1, 1), 34, 170, 0.6); wisps.m.material.map = new THREE.CanvasTexture(fog);
  const ob = new THREE.Object3D();
  function rush(dt, set, how, place) {
    set.m.material.opacity = how * set.opacity; set.m.visible = how > 0.01; if (!set.m.visible) return;
    const h = set.size / 2;
    set.bits.forEach((b, i) => {
      b.p.addScaledVector(P.vel, -dt);
      for (const k of ['x', 'y', 'z']) b.p[k] = ((b.p[k] + h) % set.size + set.size) % set.size - h;
      ob.position.copy(cam.position).add(b.p); place(ob, b); ob.updateMatrix(); set.m.setMatrixAt(i, ob.matrix);
    });
    set.m.instanceMatrix.needsUpdate = true;
  }
  function windLines(dt) {
    const v = P.vel, flying = !calm && (P.state === 'drop' || P.state === 'chute'), sp = flying ? v.length() : 0;
    const dir = v.clone().normalize(), aim = new THREE.Vector3();
    // the lines get longer when you go faster. Lines right in front of your eyes are hidden.
    rush(dt, windLine, U.clamp((sp - 18) / 60, 0, 1), (o, b) => { aim.copy(o.position).add(dir); o.lookAt(aim); const near = b.p.length() < (C.near < 0.25 ? 15 : b.p.dot(dir) > 0 ? 5 : 0) ? 0.001 : 1; o.scale.set(near, near, near * sp * 0.075 * b.k); });
    const high = P.pos.y - SD.World.landAt(P.pos.x, P.pos.z);
    rush(dt, wisps, P.state === 'drop' && flying ? U.smooth(20, 60, sp) * U.smooth(120, 420, high) : 0, (o, b) => { o.quaternion.copy(cam.quaternion); const s = U.smooth(12, 40, b.p.length()) * b.k + 0.001; o.scale.set(s * 22, s * 13, 1); });
  }

  // ---------- controls ----------
  const keys = {}, look = { x: 0, y: 0 }, stick = { id: null, x: 0, y: 0 }, touch = { dive: false };
  let pressMain = false, hintFor = '';
  const BIND = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'dive', ShiftRight: 'dive', KeyQ: 'lookL', KeyE: 'lookR' };
  // the camera stays where you put it! It only goes back behind you in a new jump, or when you press C
  let eyes = false; const lookBy = (x, y) => { look.x -= x; look.y = U.clamp(look.y + y, (eyes ? -1.35 : -0.7) - C.pitch, 1.45 - C.pitch); };
  function useEyes(on) { eyes = on; look.y = 0; hintFor = ''; C.near = 0; if (!on && document.pointerLockElement) document.exitPointerLock(); say(on ? 'First person' : 'Camera behind you', 1.1); }
  function center() { look.y = 0; if ((P.state === 'ground' || P.state === 'tree') && !eyes) { C.yaw = P.yaw; } look.x = 0; }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (menuOpen) { if ((e.code === 'Escape' || e.code === 'KeyP') && started && !e.repeat) closeMenu(); return; }
    if (BIND[e.code]) { keys[BIND[e.code]] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'Space') { pressMain = true; e.preventDefault(); }
    else if (e.code === 'KeyV') useEyes(!eyes); else if (e.code === 'KeyC') center();
    else if (e.code === 'KeyB') press(); else if (e.code === 'KeyR') goUp(); else if (e.code === 'KeyN') nextJump();
    else if (e.code === 'Escape' || e.code === 'KeyP') openMenu();
    else if (e.key === 'm' || e.key === 'M') say(Snd.toggle() ? 'Sound off' : 'Sound on');
  });
  addEventListener('keyup', (e) => { if (BIND[e.code]) keys[BIND[e.code]] = false; });
  const letGo = () => { for (const k in keys) keys[k] = false; stick.id = null; stick.x = stick.y = 0; touch.dive = false; $('stick').hidden = true; };
  addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', () => { if (document.hidden && started && !menuOpen) openMenu(); });

  // touch: left side = steer, right side = look around. Mouse: drag to look around.
  const view = $('view'); let lookId = null, sx = 0, sy = 0, lx = 0, ly = 0;
  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') document.body.classList.add('touch');
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.55 && stick.id === null) {
      stick.id = e.pointerId; sx = e.clientX; sy = e.clientY; $('stick').hidden = false; $('stick').style.left = sx + 'px'; $('stick').style.top = sy + 'px'; $('knob').style.transform = '';
    } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
    if (eyes && e.pointerType === 'mouse' && view.requestPointerLock && !document.pointerLockElement) { try { const q = view.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (er) { /* not allowed here: then you drag */ } }
    try { view.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
  });
  document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === view && !menuOpen && Math.abs(e.movementX) < 400) lookBy(e.movementX * 0.0028, e.movementY * 0.0024); });
  view.addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === view) return;
    if (e.pointerId === stick.id) {
      let dx = (e.clientX - sx) / 52, dy = (e.clientY - sy) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      stick.x = dx; stick.y = -dy; $('knob').style.transform = `translate(${dx * 42}px,${dy * 42}px)`;
    } else if (e.pointerId === lookId) { lookBy((e.clientX - lx) * 0.006, (e.clientY - ly) * 0.005); lx = e.clientX; ly = e.clientY; }
  });
  const lift = (e) => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').hidden = true; } if (e.pointerId === lookId) lookId = null; };
  view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
  $('tMain').addEventListener('pointerdown', (e) => { e.preventDefault(); pressMain = true; });
  $('tDive').addEventListener('pointerdown', (e) => { e.preventDefault(); touch.dive = true; });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('tDive').addEventListener(n, () => { touch.dive = false; });
  $('tMenu').addEventListener('click', () => openMenu()); $('tView').addEventListener('click', () => useEyes(!eyes)); $('press').addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- controller ----------
  // Left stick = move, A = jump out and open the parachute, RT = dive. Right stick = look around.
  // Y = jump again, X = next jump, Start = menu, the small button on the left (View) = first person. Press the right stick = camera behind you.
  // In the menu: left stick to choose, A to pick.
  const pad = { id: -1, x: 0, y: 0, dive: false, was: [], moved: false, seen: false, on: false };
  const usePad = (on) => { if (document.body.classList.toggle('controller', on) !== pad.on) { pad.on = on; hintFor = ''; } };
  addEventListener('keydown', () => usePad(false)); addEventListener('pointerdown', () => { usePad(false); if (started) Snd.start(); });
  function readPad(dt) {
    let all = [], blocked = false; try { all = [...navigator.getGamepads()].filter((g) => g && g.connected); } catch (e) { blocked = true; }
    const busy = (g) => g.buttons.some((b) => b.pressed), g = all.find(busy) || all.find((q) => q.index === pad.id) || all[0];
    if (menuOpen) text('padLine', blocked ? 'This page is not allowed to use controllers.' : g ? 'Controller found! Left stick to choose, A to pick.' : 'Controller: plug it in and press any button on it.');
    pad.x = pad.y = 0; pad.dive = false; if (!g) { pad.seen = false; pad.was = []; return; }
    if (g.index !== pad.id) { pad.id = g.index; pad.was = []; }
    if (!pad.seen) { pad.seen = true; if (!menuOpen) say('Controller found!'); }
    // sticks never rest exactly in the middle, so very small moves don't count
    const axis = (i) => { const v = g.axes[i] || 0, a = Math.abs(v); return a < 0.18 ? 0 : Math.sign(v) * Math.min(1, (a - 0.18) / 0.77); };
    const now = g.buttons.map((b) => b.pressed || b.value > 0.35), hit = (i) => now[i] && !pad.was[i], x = axis(0), y = -axis(1);
    if (now.some(Boolean) || x || y) usePad(true);
    if (menuOpen) {
      const dx = now[15] ? 1 : now[14] ? -1 : Math.abs(x) > 0.5 && Math.abs(x) > Math.abs(y) ? Math.sign(x) : 0, dy = dx ? 0 : now[13] ? 1 : now[12] ? -1 : Math.abs(y) > 0.5 ? -Math.sign(y) : 0;
      if ((dx || dy) && !pad.moved) choose(dx, dy); pad.moved = !!(dx || dy);
      if (hit(0)) { pad.was = now; ($('menu').querySelector('.chosen') || $('play')).click(); return; }
      if (hit(9) && started) closeMenu();
    } else {
      pad.x = x; pad.y = y; pad.dive = !!now[7];
      if (hit(0)) pressMain = true;
      if (hit(1)) press(); if (hit(3)) goUp(); else if (hit(2)) nextJump(); else if (hit(9)) openMenu(); else if (hit(8)) useEyes(!eyes); else if (hit(11)) center();
      const rx = axis(2), ry = axis(3); if (g.mapping === 'standard' && (rx || ry)) lookBy(rx * 2.8 * dt, ry * 1.8 * dt);
    }
    pad.was = now;
  }
  // in the menu: go to the closest button in the direction of the stick
  function choose(dx, dy) {
    const all = [$('play'), $('gfx'), ...$('jumps').querySelectorAll('button')], old = $('menu').querySelector('.chosen') || $('play'), at = (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [ox, oy] = at(old);
    let best = null, bd = 1e9; for (const b of all) { if (b === old) continue; const [bx, by] = at(b), go = (bx - ox) * dx + (by - oy) * dy, side = Math.abs((bx - ox) * dy) + Math.abs((by - oy) * dx); if (go > 4 && (dy || side < 12) && go + side * 0.4 < bd) { bd = go + side * 0.4; best = b; } }
    for (const b of all) b.classList.toggle('chosen', b === (best || old)); (best || old).scrollIntoView({ block: 'nearest' });
  }

  function readInput() {
    const dead = (v) => (Math.abs(v) < 0.12 ? 0 : v);
    const i = { x: U.clamp((keys.right ? 1 : 0) - (keys.left ? 1 : 0) + dead(stick.x) + pad.x, -1, 1), y: U.clamp((keys.up ? 1 : 0) - (keys.down ? 1 : 0) + dead(stick.y) + pad.y, -1, 1), dive: !!keys.dive || touch.dive || pad.dive, main: pressMain, cam: C.yaw + look.x, eyes };
    pressMain = false; return i;
  }

  // ---------- one jump ----------
  const T = SD.World.targets; let ti = Math.max(0, T.findIndex((t) => !save.stars[t.place.id])), started = false, menuOpen = true;
  const J = { points: 0, chain: 0, rings: 0, over: false, land: null };
  const next = () => T[ti].rings.find((r) => r.state === 'wait') || null;
  function goUp(i) {
    if (typeof i === 'number') ti = i;
    Object.assign(J, { points: 0, chain: 0, rings: 0, over: false, land: null, asked: false, said: false });
    SD.World.showRings(T[ti]); SD.Sky.reset(T[ti]); P.enterPlane(T[ti]); SD.Birds.reset(T[ti]); SD.Crash.reset(); SD.World.heal(); SD.World.fans(T[ti]); SD.World.prepare(P.pos); pressMain = false; $('card').hidden = true; look.x = look.y = 0; shake = 0;
    say(T[ti].place.name, 1.6); snapCam = true; tryNicer();
  }
  function nextJump() { goUp((ti + 1) % T.length); }

  const was = new THREE.Vector3(), now = new THREE.Vector3(), tmp = new THREE.Vector3();
  function checkRings() {
    if (J.over) return;
    const list = T[ti].rings; let missed = false;
    for (let i = 0; i < list.length; i++) {
      const r = list[i]; if (r.state !== 'wait') continue;
      const a = tmp.copy(was).sub(r.pos).dot(r.dir), b = tmp.copy(now).sub(r.pos).dot(r.dir);
      if (a < 0 && b >= 0) {
        const off = tmp.copy(was).lerp(now, a / (a - b)).distanceTo(r.pos);
        if (off < 16.5 * r.size) {
          for (let k = 0; k < i; k++) if (list[k].state === 'wait') { list[k].state = 'miss'; J.chain = 0; }
          const perfect = off < 5, x = Math.min(++J.chain, 5), pts = S.ringPoints * x + (perfect ? S.perfectRing : 0);
          r.state = 'got'; J.rings++; J.points += pts; punch = 1; Snd.ring(J.chain - 1, perfect);
          pop((perfect ? 'Perfect! ' : '') + '+' + pts); continue;
        }
        if (off < 160) { r.state = 'miss'; missed = true; continue; }
      }
      if (now.y < r.pos.y - 45) { r.state = 'miss'; missed = true; }
    }
    if (missed) { if (J.chain > 1) say('Combo lost', 0.9); J.chain = 0; Snd.miss(); }
  }

  function onLand(e) {
    if (J.over) return; J.over = true;
    let hit = null, dist = 1e9;
    for (const t of T) { if (t.map !== T[ti].map || t.solid.off) continue; const d = Math.hypot(P.pos.x - t.x, P.pos.z - t.z); if (d < dist) { dist = d; hit = t; } }
    const on = !e.tree && dist <= hit.r && Math.abs(P.pos.y - (hit.high ? hit.high(P.pos.x, P.pos.z) : hit.y)) < 3, k = dist / hit.r, spot = on ? null : e.tree ? { title: 'Saved by a tree!', name: 'Landing in a tree', points: S.treeLanding } : SD.World.spot(P.pos);
    const land = on ? (k < 0.17 ? S.bullseye : k < 0.5 ? S.nearMiddle : S.onTarget) : spot ? spot.points : dist < 120 ? S.almost : 0;
    const soft = !e.water && !e.tree && e.down < 2.2 ? S.softLanding : 0, ringPts = J.points, total = ringPts + land + soft, id = T[ti].place.id;
    const all = T[ti].rings.length, right = on && hit === T[ti], stars = right ? 1 + (J.rings >= all * 0.5 ? 1 : 0) + (J.rings >= all * 0.8 && k < 0.5 ? 1 : 0) : 0;
    J.points = total;
    const record = total > (save.best[id] || 0); if (record) save.best[id] = total;
    save.stars[id] = Math.max(save.stars[id] || 0, stars); keep(); drawJumps();
    const title = on ? (k < 0.17 ? 'Bullseye!' : k < 0.5 ? 'Great landing!' : 'On the target!') : spot ? spot.title : e.water ? 'Splash!' : dist < 120 ? 'So close!' : 'You landed!';
    $('cTitle').textContent = title; $('cStars').innerHTML = starRow(stars);
    const row = (n, v) => `<li><span>${n}</span><b>${v}</b></li>`;
    $('cRows').innerHTML = row(`Rings ${J.rings} of ${T[ti].rings.length}`, ringPts) + row(spot ? spot.name : on ? `Landing, ${Math.round(dist)} m from the middle` : `Landing, ${Math.round(dist)} m from a target`, land) + (soft ? row('Soft landing', soft) : '') + row('Top speed', Math.round(P.topSpeed * 3.6) + ' km/h');
    $('cTotal').textContent = total; $('cBest').textContent = record ? 'New record!' : 'Your best here: ' + (save.best[id] || 0);
    $('card').hidden = false; J.land = P.pos.clone(); Snd.land(on); if (on) cheers(k < 0.5 ? 13 : 8, 3.4); if (document.pointerLockElement) document.exitPointerLock();
  }

  SD.emit = (name, e) => {
    if (name === 'jump') Snd.jump();
    if (name === 'open') { Snd.open(); punch = 0; }
    if (name === 'land') onLand(e);
    if (name === 'hop') Snd.hop();
    if (name === 'talk') { const d = Math.hypot(e.x - P.pos.x, e.z - P.pos.z); speak(e.what, kindOf(e.who), 'Excuse me!', Math.min(1, 2.5 / (d + 1)), sideOf(e.x, e.z) * 0.6); }
    if (name === 'bounce') { Snd.boing(); say('Boing!', 1); }
    if (name === 'volcano') { Snd.boom(); say('Volcano launch!', 1.6); }
    if (name === 'splat') {
      J.over = true; J.points = 0; shake = 1; $('msg').classList.remove('on'); SD.Crash.start(e, P.pos); const poor = e.kind === 'water' ? 0 : SD.World.hit(P.pos.x, P.pos.z, P.pos.y, e.kind === 'car' ? 1.9 : 1.5); const what = e.kind === 'car' ? 'car' : e.kind === 'water' ? (e.lava ? 'lava' : 'water') : poor && e.kind !== 'wall' ? 'person' : SD.World.nameOf(P.pos, e); text('why', SD.JOKES[what][0]); save.told_ = (save.told_ || []).slice(-140); text('joke', SD.joke(what, save.told_)); keep(); if (e.car) SD.World.wreck(e.car);
      if (e.kind === 'water') { Snd.splash(); Snd.bubbles(); } else if (e.kind === 'head') Snd.slam(); else if (e.kind === 'wall') Snd.splat(); else if (e.kind === 'car') Snd.crunch(); else Snd.belly(); Snd.wasted();
    }
    if (name === 'snap') { SD.Crash.snap(P.pos); Snd.rustle(false); }
    if (name === 'oof') { shake = 0.45; SD.Crash.oof(e, P.pos); if (e.water) Snd.splash(); else Snd.belly(); Snd.oof(); Snd.speak('oof', 'you', 0.9); const o = $('oof'); o.classList.remove('on'); void o.offsetWidth; o.classList.add('on'); }
    if (name === 'tree') { shake = e.chute ? 0.3 : 0.9; SD.Crash.treeHit(e, P.pos); Snd.rustle(!e.chute); }
    if (name === 'thud') { shake = 0.6; SD.Crash.thud(e, P.pos); if (!e.water) SD.World.hit(P.pos.x, P.pos.z, P.pos.y, 1.5); if (e.water) { Snd.splash(); Snd.bubbles(); } else Snd.belly(); }
  };

  // ---------- camera ----------
  const C = { yaw: 0, pitch: 0.3, dist: 20, up: 4, fov: 65, roll: 0, near: 1, wall: 1, lift: 0, was: '', eye: new THREE.Vector3() }, turnBy = (d) => { d %= Math.PI * 2; return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; }; let snapCam = true, punch = 0, shake = 0;
  function camera(dt) {
    const v = P.vel, hs = Math.hypot(v.x, v.z), sp = v.length(), st = P.state;
    let w = { pitch: 0.13, dist: 7.2, up: 0.2, fov: S.viewSlow, rate: 5 };
    if (st === 'drop') w = { pitch: U.clamp(Math.atan2(-v.y, hs + 6), -0.3, 1.18), dist: 5.9 - P.dive * 1.3, up: 1.2, fov: calm ? 70 : U.lerp(S.viewSlow, S.viewFast, U.smooth(20, 102, sp)), rate: 4.5 };
    else if (st === 'chute') w = { pitch: 0.42, dist: 21, up: 5.2, fov: S.viewSlow + (calm ? 0 : U.clamp(sp - 14, 0, 20) * 0.7), rate: 2.6 };
    else if (st === 'ground') w = { pitch: 0.13, dist: 5.6, up: 0.9, fov: S.viewSlow, rate: 4 };
    else if (st === 'splat') w = { pitch: { water: 0.5, belly: 0.86, car: P.crash.head ? 0.5 : 0.8, head: 0.4 }[P.crash.kind] || 0.3, dist: P.crash.kind === 'car' ? 5.8 : 4.3, up: P.crash.kind === 'car' ? 0.9 : P.crash.kind === 'belly' ? 0 : 0.4, fov: S.viewSlow, rate: 7 };      // (from above, or you don't see the hole)
    else if (st === 'tree') w = P.tree.down ? { pitch: 0.42, dist: 4.6, up: 0.3, fov: S.viewSlow, rate: 5 } : { pitch: 0.16, dist: 7.5, up: 0.4, fov: S.viewSlow, rate: 6 };
    const mine = eyes && st !== 'splat' && st !== 'tree';                 // first person: the camera is in your head (but in a crash, or in a tree, you see yourself)
    if (mine) { if (st === 'ground') w.pitch = 0.04; else if (st === 'chute') w.pitch = 0.3; else if (st === 'plane') w.pitch = 0.16; else { w.pitch = Math.min(w.pitch, 0.98); w.fov = Math.min(w.fov + 4, 92); } if (st !== 'drop') w.fov += 8; }
    if (keys.lookL || keys.lookR) lookBy(((keys.lookR ? 1 : 0) - (keys.lookL ? 1 : 0)) * 2.4 * dt, 0);
    if (st !== C.was) { if (C.was === 'ground' && !snapCam) { look.x = turnBy(C.yaw + look.x - P.yaw); C.yaw = P.yaw; } C.was = st; }
    // first person: you turn your whole body when you look around, so you fly where you look
    if (mine && !snapCam && look.x && (st === 'drop' || st === 'chute')) { P.yaw += look.x; C.yaw += look.x; look.x = 0; }
    if (st === 'plane') P.face(1.35 + (mine ? U.clamp(look.x, -1, 1) * 0.5 : 0));
    const go = (k, to, r) => { C[k] = snapCam ? to : U.damp(C[k], to, r, dt); };
    // in the air the camera turns with you. On the ground it stands still, and you walk where it looks
    const side = st === 'plane' && !mine ? -0.98 : 0;       // in the plane you see yourself in the door, from the side
    if (snapCam) C.yaw = P.yaw + side; else if (st === 'plane') C.yaw += turnBy(P.yaw + side - C.yaw) * (1 - Math.exp(-5 * dt)); else if (st === 'splat') C.yaw += turnBy(P.yaw + (P.crash.kind === 'wall' && !P.crash.down ? 0.7 : 0.95) + P.timer * 0.1 - C.yaw) * (1 - Math.exp(-5 * dt)); else if (st === 'tree') { if (P.timer < 1.2) C.yaw += turnBy(Math.atan2(-P.tree.ox, -P.tree.oz) + 0.55 - C.yaw) * (1 - Math.exp(-7 * dt)); }
    else if (st !== 'ground') C.yaw += turnBy(P.yaw - C.yaw) * (1 - Math.exp(-(st === 'drop' ? 9 : 5) * dt));
    go('pitch', w.pitch, w.rate); go('dist', w.dist, w.rate); go('up', w.up, w.rate); go('fov', w.fov, st === 'chute' ? 6 : 4); go('roll', calm || st === 'ground' ? 0 : P.turn * 0.12, 5); snapCam = false;
    punch = Math.max(0, punch - dt * 2.2);
    const a = C.yaw + look.x, q = U.clamp(C.pitch + look.y + (mine ? 0 : C.lift), mine ? -1.45 : -0.7, 1.5), cq = Math.cos(q), sq = Math.sin(q), fx = Math.sin(a), fz = Math.cos(a);
    let see = 1; cam.layers[mine ? 'disable' : 'enable'](1);
    if (mine) { const e = P.eye(tmp).sub(P.pos); if (C.near !== 0.22) C.eye.copy(e); else C.eye.lerp(e, 1 - Math.exp(-(st === 'ground' ? 30 : 14) * dt)); cam.position.copy(P.pos).add(C.eye); P.show(true); }
    else {
      const cx = P.pos.x, cy = P.pos.y + (st === 'ground' ? 1.25 : st === 'splat' ? 0.5 : 1.4), cz = P.pos.z, bx = -fx * cq * C.dist + fx * sq * C.up, by = sq * C.dist + cq * C.up, bz = -fz * cq * C.dist + fz * sq * C.up;
      // never look through a wall: walk from you to the camera, and stop in front of the first wall
      const n = Math.ceil(C.dist / (C.dist > 9 ? 0.7 : 0.35)), up = Math.min(0.9, C.up * 0.4), clear = (x, y, z) => { for (let i = 1; i <= n; i++) { const k = i / n; if (SD.World.inWall(cx + x * k, cy + up + (y - up) * k, cz + z * k, 0.35)) return (i - 1) / n; } return 1; };
      if (P.pos.y - SD.World.landAt(cx, cz) < 380) {
        see = clear(bx, by, bz);
        // a wall right behind you? Then the camera goes up and looks down on you
        if (st === 'ground' || st === 'splat') { let l = 0; const base = q - C.lift; if (C.lift > 0.02 || see * C.dist < 2.4) for (const t of [0, 0.4, 0.8, 1.15]) { const a_ = Math.min(1.5, base + t), c_ = Math.cos(a_), s_ = Math.sin(a_); l = t; if (clear(-fx * c_ * C.dist + fx * s_ * C.up, s_ * C.dist + c_ * C.up, -fz * c_ * C.dist + fz * s_ * C.up) * C.dist >= 2.4) break; } C.lift = U.damp(C.lift, l, 6, dt); } else C.lift = U.damp(C.lift, 0, 4, dt);
      } else C.lift = 0;
      C.wall = see < C.wall ? see : U.damp(C.wall, see, 4, dt); see = Math.max(C.wall, 0.25 / C.dist); cam.position.set(cx + bx * see, cy + by * see, cz + bz * see); P.show(C.dist * see > 1.15);
      const g = SD.World.floorAt(cam.position.x, cam.position.z, cam.position.y + 1).y + (see < 0.5 ? 0.9 : st === 'ground' || st === 'splat' ? 0.5 : 1.6); if (cam.position.y < g) cam.position.y = g;
    }
    if (shake > 0) { shake = Math.max(0, shake - dt * 2.4); if (!calm) { const k = shake * shake * 0.35; cam.position.x += (Math.random() - 0.5) * k; cam.position.y += Math.random() * k * 0.7; cam.position.z += (Math.random() - 0.5) * k; } }
    const nr = mine ? 0.22 : C.dist * see < 4 ? 0.3 : 1; if (C.near !== nr) { C.near = cam.near = nr; cam.updateProjectionMatrix(); }
    cam.rotation.set(0, 0, 0); cam.lookAt(cam.position.x + fx * cq, cam.position.y - sq, cam.position.z + fz * cq); cam.rotateZ(-C.roll);
    const f = C.fov + (calm ? 0 : punch * 7); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
  }

  // ---------- things on the screen ----------
  let sayT = 0, popT = 0, beep = 0;
  function say(t, secs, small) { $('say').textContent = t; $('small').textContent = small || ''; $('msg').classList.add('on'); sayT = secs || 1.2; }
  function pop(t) { const e = $('pop'); e.textContent = t; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); popT = 1; }
  // somebody says something: you hear it, and you can read it
  let talkT = 0; function speak(what, who, t, vol, side) { const e = $('talk'), w = Snd.speak(what, who, vol, side) || t; e.textContent = w; e.dataset.who = who; e.classList.add('on'); talkT = 1.35; }
  const kindOf = (c) => (!c.kind ? 'woman' : c.kind.kid ? 'kid' : c.kind.girl ? 'woman' : 'man'), sideOf = (x, z) => { const e = cam.matrixWorld.elements, dx = x - e[12], dz = z - e[14], l = Math.hypot(dx, dz) || 1; return (dx * e[0] + dz * e[2]) / l; };
  // your fans shout: everybody has another voice
  function cheers(n, secs) { const l = SD.streets && SD.World.map.fans ? SD.streets.people.filter((c) => c.fan && c.live && c.kind && !c.perch) : []; for (let i = 0; i < n; i++) { const c = l[Math.floor(Math.random() * l.length)]; Snd.speak('cheer', c ? kindOf(c) : ['woman', 'man', 'kid'][i % 3], 0.35 + Math.random() * 0.45, c ? sideOf(c.x, c.z) * 0.8 : Math.random() - 0.5, i ? Math.random() * secs : 0.1); } }
  let hiT = 0; function hello(dt) { if ((hiT -= dt) > 0 || !SD.streets || P.pos.y > 130 || SD.World.map !== SD.World.maps.paris) return; hiT = 0.4; const st = P.state; if (st !== 'chute' && st !== 'drop' && st !== 'ground') return; for (const c of SD.streets.people) { if (!c.fan || !c.live || !c.kind || c.down) continue; const d = Math.hypot(c.x - P.pos.x, c.y - P.pos.y, c.z - P.pos.z); if (d > (c.perch ? 32 : 70) || (st === 'ground' && !c.perch) || Math.random() > (c.perch ? 0.5 : 0.06)) continue; Snd.speak('cheer', kindOf(c), Math.min(0.9, 9 / (d + 4) + 0.1), sideOf(c.x, c.z)); hiT = st === 'ground' ? 6 + Math.random() * 6 : 1.1 + Math.random() * 1.3; break; } }
  // the button at a traffic light
  let post = null; function press() { if (!post || P.state !== 'ground') return false; Snd.click(); const r = SD.streets.traffic.lights.press(post); say(r === 'go' ? 'Green man! You can walk.' : r === 'soon' ? 'Click! The cars get red now...' : 'Wait for the green man.', 1.6); return true; }
  const HINTS = {
    plane: [['Space', 'jump'], ['Q E', 'look around'], ['V', 'first person']],
    drop: [['A D', 'turn'], ['W', 'fly far'], ['S', 'brake'], ['Shift', 'dive'], ['Space', 'parachute']],
    chute: [['A D', 'turn'], ['W', 'fast and steep'], ['S', 'float, and land softly']],
    ground: [['W A S D', 'walk'], ['Q E', 'turn the camera'], ['V', 'first person'], ['R', 'jump again'], ['N', 'next jump']],
    splat: [['Space', 'try again']], tree: [['Space', 'get up'], ['Q E', 'turn the camera'], ['R', 'jump again']],
  };
  const PAD_HINTS = {
    plane: [['A', 'jump'], ['Right stick', 'look around'], ['View', 'first person']],
    drop: [['Left stick', 'turn, fly far, brake'], ['RT', 'dive'], ['A', 'parachute']],
    chute: [['Left stick', 'turn'], ['Up', 'fast and steep'], ['Down', 'float, and land softly']],
    ground: [['Left stick', 'walk'], ['Right stick', 'turn the camera'], ['View', 'first person'], ['Y', 'jump again'], ['X', 'next jump']],
    splat: [['A', 'try again']], tree: [['A', 'get up'], ['Right stick', 'turn the camera'], ['Y', 'jump again']],
  };
  const MAIN = { plane: 'Jump', drop: 'Parachute', chute: '', ground: 'Hop', splat: 'Again', tree: 'Get up' };
  const text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  function hud(dt) {
    const st = P.state, floor = SD.World.floorAt(P.pos.x, P.pos.z, P.pos.y).y, high = Math.max(0, P.pos.y - floor), sp = st === 'plane' ? S.planeSpeed : P.vel.length();
    text('points', String(J.points)); text('chain', J.chain > 1 ? 'x' + Math.min(5, J.chain) : ''); text('ringCount', `${J.rings} of ${T[ti].rings.length} rings`);
    text('speed', String(Math.round(sp * 3.6))); text('high', Math.round(high) + ' m');
    $('needle').style.bottom = U.clamp(high / 1550, 0, 1) * 100 + '%'; $('high').style.bottom = $('needle').style.bottom;
    if (hintFor !== st) { hintFor = st; $('hint').innerHTML = (pad.on ? PAD_HINTS : HINTS)[st].map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join(''); $('tMain').textContent = MAIN[st]; $('tMain').hidden = !MAIN[st]; $('tDive').hidden = st !== 'drop'; $('bar').hidden = st === 'ground' || st === 'tree'; document.body.dataset.state = st; }
    // countdown in the plane: jump at the right moment
    if (st === 'plane') {
      const e = T[ti].exit, d = (e.x - P.pos.x) * Math.sin(P.yaw) + (e.z - P.pos.z) * Math.cos(P.yaw), s = d / S.planeSpeed;
      text('count', s > 3 || s < -1.6 ? '' : s > 0 ? String(Math.ceil(s)) : 'Jump!'); P.plane.go = s < 0.02 && s > -1.6; P.plane.talk = s < 5 && s > 3.5;
      if (!menuOpen) { if (s < 4.85 && !J.asked) { J.asked = true; speak('ready', 'pilot', 'You ready?'); } if (s < 3.65 && !J.said) { J.said = true; speak('yes', 'you', 'Yeah, I’m ready!'); } if (s < -9) { goUp(ti); say('One more round!', 1.4); } }      // too late? Then the pilot flies around again
    } else text('count', '');
    hello(dt); { const q = st === 'ground' && P.pos.y < 1 && SD.World.map === SD.World.maps.paris && SD.streets ? SD.streets.traffic.lights.button(P.pos.x, P.pos.z) : null; if (q !== post) { post = q; $('press').classList.toggle('on', !!q); } }
    if (talkT > 0 && (talkT -= dt) <= 0) $('talk').classList.remove('on');
    // open your parachute!
    const danger = st === 'drop' && P.vel.y < -20 && high < 90 + -P.vel.y * 2.4;
    $('warn').classList.toggle('on', danger); if (danger && (beep -= dt) < 0) { beep = 0.42; Snd.warn(); }
    if ((sayT -= dt) < 0) $('msg').classList.remove('on');
    if (J.land && P.pos.distanceTo(J.land) > 14) { $('card').hidden = true; }
    arrow(); map();
  }
  // an arrow at the edge of the screen when the next ring (or the target) is out of sight
  function arrow() {
    const el = $('arrow'), n = J.over || P.state === 'plane' || P.state === 'ground' ? null : (next() || { pos: tmp.set(T[ti].x, T[ti].y, T[ti].z), kind: 'pink' });
    if (!n) { el.hidden = true; return; }
    const v = new THREE.Vector3().copy(n.pos).applyMatrix4(cam.matrixWorldInverse), back = v.z > -1, h = Math.tan(cam.fov * Math.PI / 360), k = Math.max(1, -v.z) * h;
    let x = v.x / (k * cam.aspect), y = v.y / k; if (!back && Math.abs(x) < 0.92 && Math.abs(y) < 0.88) { el.hidden = true; return; }
    const m = Math.max(Math.abs(x), Math.abs(y), 0.001); x /= m; y /= m;
    el.hidden = false; el.style.color = n.kind === 'gold' ? '#ffc400' : '#ff3ea5';
    el.style.left = 50 + x * 38 + '%'; el.style.top = 50 - y * 34 + '%'; el.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(x * innerWidth, y * innerHeight)}rad)`;
  }
  const mc = $('map'), mg = mc.getContext('2d'), bases = {};
  // in Paris the map moves with you, on the island it stands still
  let mapX = 0, mapZ = 0; const mv = (v, mid) => U.clamp(((v - mid) / SD.World.map.half + 1) / 2, 0.04, 0.96) * mc.width, mx = (x) => mv(x, mapX), mz = (z) => mv(z, mapZ);
  function map() {
    const m = SD.World.map; const pic = bases[m.id] || (bases[m.id] = m.drawMap(mc.width)), half = mc.width / 2;
    mapX = m.follow ? P.pos.x : 0; mapZ = m.follow ? P.pos.z : 0;
    if (m.follow) { mg.fillStyle = '#b3afa8'; mg.fillRect(0, 0, mc.width, mc.width); mg.drawImage(pic, half - pic.at(mapX, 0), half - pic.at(mapZ, 1)); } else mg.drawImage(pic, 0, 0);
    T.forEach((t, i) => { if (t.map !== m.id || t.solid.off) return; mg.fillStyle = t.place.color; mg.strokeStyle = '#fff'; mg.lineWidth = 4; mg.beginPath(); mg.arc(mx(t.x), mz(t.z), i === ti ? 13 : 8, 0, 7); mg.fill(); mg.stroke(); });
    mg.save(); mg.translate(mx(P.pos.x), mz(P.pos.z)); mg.rotate(Math.PI - P.yaw); mg.fillStyle = '#ff6a00'; mg.strokeStyle = '#fff'; mg.lineWidth = 5; mg.beginPath(); mg.moveTo(0, -17); mg.lineTo(12, 13); mg.lineTo(0, 6); mg.lineTo(-12, 13); mg.closePath(); mg.stroke(); mg.fill(); mg.restore();
  }
  mc.addEventListener('click', () => openMenu());

  // ---------- menu ----------
  const star = (on) => `<svg viewBox="0 0 20 20" class="${on ? 'on' : ''}"><path d="M10 1.5l2.6 5.5 6 .8-4.4 4.2 1.1 6L10 15.1 4.7 18l1.1-6L1.4 7.8l6-.8z"/></svg>`;
  const starRow = (n) => [1, 2, 3].map((k) => star(k <= n)).join('');
  function drawJumps() {
    const button = (t, i) => `<button type="button" id="jump-${t.place.id}" data-i="${i}" class="${i === ti ? 'pick' : ''}" style="--c:${t.place.color}"><span>${t.place.name}</span><i aria-label="${save.stars[t.place.id] || 0} of 3 stars">${starRow(save.stars[t.place.id] || 0)}</i></button>`;
    $('jumps').innerHTML = [['paris', 'Paris'], ['london', 'London'], ['island', 'The island']].map(([id, name]) => `<h3>${name}</h3>` + T.map((t, i) => (t.map === id ? button(t, i) : '')).join('')).join('');
    text('allStars', `${Object.values(save.stars).reduce((a, b) => a + b, 0)} of ${T.length * 3} stars`);
  }
  $('jumps').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; begin(); closeMenu(); goUp(+b.dataset.i); });
  function begin() { Snd.start(); started = true; $('play').textContent = 'Keep flying'; }
  function openMenu() { menuOpen = true; letGo(); if (document.pointerLockElement) document.exitPointerLock(); drawJumps(); $('menu').hidden = false; $('hud').hidden = true; Snd.air(0, 'x', true); }
  function closeMenu() { menuOpen = false; $('menu').hidden = true; $('hud').hidden = false; last = performance.now(); if (document.activeElement) document.activeElement.blur(); }
  $('play').addEventListener('click', () => { const first = !started; begin(); closeMenu(); if (first) goUp(ti); });
  $('again').addEventListener('click', () => goUp()); $('nextJump').addEventListener('click', nextJump);

  // ---------- the loop ----------
  let last = performance.now(), time = 0;
  const NONE = { x: 0, y: 0, dive: false, main: false };
  function tick(dt, inp) {
    if (P.state === 'splat' && P.timer < 0.28 && !calm) dt *= 0.4;         // slow motion, right when you hit the ground
    time += dt;
    // small steps, so you can never fall through the floor
    let left = dt; const press = inp.main;
    for (let first = true; left > 1e-6; first = false) {
      const h = Math.min(left, 1 / 90); left -= h;
      was.copy(P.pos); was.y += 1.2; P.step(h, { ...inp, main: press && first }); now.copy(P.pos); now.y += 1.2;
      if (P.state === 'drop' || P.state === 'chute') checkRings();
    }
    if (P.state === 'splat' && (P.timer > P.crash.end || (press && P.timer > 0.9))) goUp();
  }
  // The game is always as beautiful as it can be, unless you choose something else in the menu. Auto = when it is not smooth, draw a bit less far and less sharp. Fast = always do that.
  const LEVELS = [[1, 1.5], [0.8, 1.2], [0.62, 1], [0.45, 0.8], [0.4, 0.65], [0.35, 0.5]], LAST = LEVELS.length - 1, LOOKS = { best: 'Beautiful', auto: 'Auto', fast: 'Fast' };      // [how far we draw, how sharp]
  let easy = 0, slow = [], slowTime = 0, rest = 0, slowBefore = false, first = null, stuck = false, good = 0, drag = 0; const ups = {};
  function setLevel(n) {
    slow = []; slowTime = 0; slowBefore = false; good = 0; rest = 6; if (n === easy) return; easy = n; const [far, s] = LEVELS[n]; sharp = s; resize();
    for (const m of Object.values(SD.World.maps)) if (m.quality) m.quality(far); SD.HD.setQuality(n, renderer); SD.Sky.setQuality(far); if (save.look === 'auto' && save.easy !== n) { save.easy = n; keep(); }
  }
  function keepSmooth(ms) {
    if (SD.testing || menuOpen || ms > 5000) return;          // (a very long frame = you were in another tab)
    if (rest > 0) { rest--; return; }
    slow.push(ms); slowTime += ms; if (slow.length < 30 && (slowTime < 800 || slow.length < 4)) return;
    const usual = slow.sort((a, b) => a - b)[slow.length >> 1]; slow = []; slowTime = 0;     // the middle one, so one little hiccup doesn't count
    if (usual < 21) { good++; slowBefore = false; return; } good = 0; if (stuck) return;
    if (save.look === 'best') { if (usual > 30 && ++drag === 6 && !save.told) { save.told = true; keep(); say('Not smooth? Menu: Graphics', 4); } return; }      // we never change it ourselves, we only tell you about the button (one time)
    if (!slowBefore && usual < 45) { slowBefore = true; return; }        // a bit slow: look once more before we do something
    if (easy === LAST) { if (first && first.ms < 45 && usual > first.ms * 0.85) { stuck = true; setLevel(first.level); } return; }      // nothing helps? Then this screen is just slow, so make it beautiful again
    if (!first) first = { ms: usual, level: easy }; setLevel(Math.min(LAST, easy + (usual > 90 ? 3 : usual > 45 ? 2 : 1)));
  }
  // it was very smooth during your last jump? Then try one step more beautiful (not more than 2 times)
  function tryNicer() { if (save.look !== 'auto' || !easy || good < 8 || (ups[easy] = (ups[easy] || 0) + 1) > 2) return; first = null; setLevel(easy - 1); }
  function useLook(l) { save.look = LOOKS[l] ? l : 'best'; $('gfx').textContent = 'Graphics: ' + LOOKS[save.look]; first = null; stuck = false; setLevel(save.look === 'best' ? 0 : save.look === 'fast' ? 2 : Math.min(LAST, Math.max(0, save.easy | 0))); }
  $('gfx').addEventListener('click', () => { const l = Object.keys(LOOKS); save.easy = 0; useLook(l[(l.indexOf(save.look) + 1) % l.length]); keep(); $('gfx').blur(); });
  useLook(save.look);
  // The first time the graphics card draws something new (a cloud from the inside, your parachute, a person) it has to think for a moment: that was the lag!
  // So we draw everything once in ONE tiny pixel, a few things at a time, before you need it.
  const known = new Set(), cold = [], warmCam = new THREE.PerspectiveCamera(60, 1, 0.1, 9000); warmCam.layers.set(5); let warmT = 0, warmed = 0;
  function warmUp(dt) {
    const calmNow = menuOpen || P.state === 'plane';
    if (!cold.length && (warmT -= dt) < 0) { warmT = calmNow ? 0.3 : 1; scene.traverse((o) => { if (o.isLight) o.layers.enable(5); if (!(o.isMesh || o.isPoints || o.isLine) || !o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const id = m.uuid + (o.isInstancedMesh ? 'i' : '') + (o.instanceColor ? 'c' : ''); if (!known.has(id)) { known.add(id); if (!cold.includes(o)) cold.push(o); } } }); }
    if (!cold.length) return; const back = [], put = (o, k, v) => { back.push([o, k, o[k]]); o[k] = v; }; let shadow = false;
    for (const o of cold.splice(0, calmNow ? 6 : 2)) { let root = o; while (root.parent) root = root.parent; if (root !== scene) continue; warmed++; o.layers.enable(5); back.push([o]); put(o, 'frustumCulled', false); if (o.isInstancedMesh && o.count < 1) put(o, 'count', 1); if (o.castShadow && calmNow) shadow = true; for (let q = o; q; q = q.parent) if (!q.visible) put(q, 'visible', true); }
    const auto = renderer.autoClear; renderer.autoClear = false; renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1); warmCam.position.copy(cam.position); if (shadow) renderer.shadowMap.needsUpdate = true;
    const bg = scene.background; scene.background = null; renderer.render(scene, warmCam); scene.background = bg; renderer.setScissorTest(false); renderer.autoClear = auto; if (shadow) renderer.shadowMap.needsUpdate = true;
    for (const [o, k, v] of back.reverse()) if (k) o[k] = v; else o.layers.disable(5);
  }
  function frame(t) {
    requestAnimationFrame(frame); keepSmooth(t - last);
    const dt = Math.min(0.1, Math.max(0.001, (t - last) / 1000)); last = t; readPad(dt);
    if (menuOpen && started) { renderer.render(scene, cam); return; }       // paused
    const inp = menuOpen ? NONE : readInput();
    if (!SD.testing) tick(dt, inp);
    if (menuOpen && P.plane.pos.distanceTo(tmp.set(T[ti].exit.x, T[ti].exit.y, T[ti].exit.z)) > 900) { P.enterPlane(T[ti]); SD.Birds.reset(T[ti]); snapCam = true; }
    const slowly = P.state === 'splat' && P.timer < 0.28 && !calm ? dt * 0.4 : dt; P.draw(slowly, time, inp); camera(dt); P.arms(dt, time, cam, C.near === 0.22); SD.Crash.update(slowly, cam); SD.World.update(dt, time, P.pos, next()); SD.HD.update(renderer, dt, P.pos, P.pos.y - SD.World.landAt(P.pos.x, P.pos.z), false); SD.Sky.update(renderer, cam, dt, SD.World.map, C.near < 0.25 ? 1.5 : C.dist * C.wall + 4); SD.Birds.update(dt, time, P.pos, P.state, P.vel.length()); windLines(dt);
    if (!menuOpen) { hud(dt); Snd.air(P.vel.length(), P.state, false); }
    warmUp(dt);
    renderer.render(scene, cam);
  }
  drawJumps(); SD.World.showRings(T[ti]); SD.Sky.reset(T[ti]); P.enterPlane(T[ti]); SD.Birds.reset(T[ti]);
  SD.cam = cam;
  SD.game = { get easy() { return easy; }, keepSmooth, tryNicer, get cold() { return cold.length; }, get warmed() { return warmed; }, get eyes() { return eyes; }, useEyes, look, C, tick, goUp, J, next, T, get ti() { return ti; }, save };
  $('play').disabled = false; $('play').textContent = 'Play';
  requestAnimationFrame(frame);
})();
