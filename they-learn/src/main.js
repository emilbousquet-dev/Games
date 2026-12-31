// Starts everything: loading, menu, mouse and keyboard, and the loop that draws the game.
import * as THREE from 'three';
import { readFighters, makeWeapon } from './fighter.js';
import { armorMaterials } from './textures.js';
import { createWorld, createSky } from './world.js';
import { Effects } from './effects.js';
import { Sound } from './sound.js';
import { View } from './view.js';
import { Hud } from './hud.js';
import { Game } from './game.js';
import { POSE } from './poses.js';

const $ = id => document.getElementById(id), play = $('play'), menu = $('menu'), note = t => { $('note').textContent = t; }, soon = () => new Promise(r => setTimeout(r, 0));
const saved = (() => { try { return JSON.parse(localStorage.getItem('they-learn')) || {}; } catch { return {}; } })(), save = o => { Object.assign(saved, o); try { localStorage.setItem('they-learn', JSON.stringify(saved)); } catch { /* the game also works without saving */ } };
const LOOK = {
  me: { steel: [0.62, 0.6, 0.6], gold: [0.8, 0.55, 0.28] }, knight: {}, soldier: { steel: [0.5, 0.47, 0.44], rusty: true, cloth: [0.13, 0.105, 0.075], blade: [0.8, 0.78, 0.76], eyes: 0xbfd8ff },
  ghoul: { eyes: 0xd8ffb0, wool: [0.1, 0.075, 0.06] }, brute: { steel: [0.42, 0.4, 0.4], eyes: 0xffc040, skin: [0.8, 0.72, 0.68] },
};
// From best looking to fastest. ratio = how sharp the picture is, near = where models get simpler, every = how often shadows are drawn again.
const TIERS = [{ ratio: 1.75, grass: 1, near: [7, 19], every: 1 }, { ratio: 1.25, grass: 0.85, near: [7, 17], every: 1 }, { ratio: 1, grass: 0.65, near: [5, 14], every: 1 }, { ratio: 0.8, grass: 0.45, near: [3, 10], every: 2 }, { ratio: 0.62, grass: 0.28, near: [0, 7], every: 3 }], FIXED = { high: 0, medium: 2, low: 3 };

async function readPack() {
  let bytes; const inside = $('pack');
  if (inside) { play.textContent = 'Unpacking'; await soon(); const raw = Uint8Array.from(atob(inside.textContent.trim()), c => c.charCodeAt(0)); inside.remove(); bytes = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
  else {
    const r = await fetch('game.bin'); if (!r.ok) throw new Error('The game files did not load'); const total = window.PACK_SIZE || 1, parts = []; let got = 0; const reader = r.body.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; play.textContent = `Loading ${Math.min(99, got / total * 100 | 0)}%`; } bytes = new Uint8Array(got); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; }
  }
  const n = new DataView(bytes.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))), files = {}; for (const [name, [from, size]] of Object.entries(head)) files[name] = bytes.buffer.slice(4 + n + from, 4 + n + from + size); return files;
}

async function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping;  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.prepend(renderer.domElement);
  const files = await readPack(); play.textContent = 'Forging armour'; await soon(); const data = readFighters(files.fighters); await soon();
  const materials = {}; for (const k in LOOK) { materials[k] = armorMaterials(LOOK[k]); await soon(); }
  play.textContent = 'Building the plain'; await soon();
  const scene = new THREE.Scene(), sky = createSky(renderer, scene), camera = new THREE.PerspectiveCamera(68, 1, 0.05, 2000); scene.add(camera);
  const world = createWorld({ sword: (far, spots) => {
    if (spots) return data.weapons.sword.meshes.map(p => { const m = new THREE.InstancedMesh(p.lods[2], materials.soldier[p.material], spots.length); spots.forEach((s, i) => m.setMatrixAt(i, s)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m; });
    const g = makeWeapon(data, 'greatsword', materials.soldier, 0); for (const m of g.children) m.material = far(m.material, 0.42); return g; } }); scene.add(world.group); await soon();
  const fx = new Effects(scene, world.fires), sound = new Sound(Object.fromEntries(Object.entries(files).filter(([k]) => k !== 'fighters'))), view = new View(data, materials.me, camera), names = {};
  try { const map = await navigator.keyboard?.getLayoutMap?.(); if (map) for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyR', 'KeyE']) names[k] = map.get(k)?.toUpperCase(); } catch { /* not every browser can tell */ } for (const e of document.querySelectorAll('[data-k]')) e.textContent = names[e.dataset.k] || e.textContent;
  const hud = new Hud(k => names[k] || k.replace('Key', '')), game = new Game({ data, materials, world, camera, scene, fx, sound, hud, view, start: saved.fire }); game.saved = fire => save({ fire }); sound.listen(camera); hud.compass(world);
  // Get one of every monster ready now, so the game never stops for a moment later.
  play.textContent = 'Waking the monsters'; for (const [k, n] of [['ghoul', 3], ['soldier', 2], ['knight', 2], ['brute', 1]]) for (let i = 0; i < n; i++) { game.make(k); await soon(); }
  const guard = game.pool.knight[1], all = Object.values(game.pool).flat(); for (const e of all) e.show(true); view.f.root.visible = true; world.update(0, camera); try { await renderer.compileAsync(scene, camera); } catch { /* it will compile while playing */ } for (const e of all) e.show(false);

  // Mouse and keyboard.
  const input = { dx: 0, dy: 0, slash: false, block: false, keys: new Set(), pressed: new Set() }; let running = false, locked = false, free = false, mx = 0.5, my = 0.5;
  const clear = () => { input.keys.clear(); input.pressed.clear(); input.slash = input.block = false; input.dx = input.dy = 0; };
  addEventListener('keydown', e => { if (!running) return; if (e.code === 'Escape') { pause(); return; } if (!e.repeat) input.pressed.add(e.code); input.keys.add(e.code); if (!e.metaKey && !e.ctrlKey) e.preventDefault(); }); addEventListener('keyup', e => input.keys.delete(e.code));
  addEventListener('mousemove', e => { if (!running) return; mx = e.clientX / innerWidth; my = e.clientY / innerHeight; if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; input.dx += e.movementX * sens; input.dy += e.movementY * sens; });
  const button = on => e => { if (!running) return; if (e.button === 0) input.slash = on; if (e.button === 2) input.block = on; if (on && !free && !locked) lock(); }; addEventListener('mousedown', button(true)); addEventListener('mouseup', button(false)); addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === renderer.domElement; if (!locked && running && !free) pause(); }); addEventListener('blur', () => running && pause());
  async function lock() { try { await renderer.domElement.requestPointerLock({ unadjustedMovement: true }); } catch { try { await renderer.domElement.requestPointerLock(); } catch { free = true; document.body.style.cursor = 'none'; } } }
  function pause() { if (!running) return; running = false; clear(); free = false; document.body.style.cursor = ''; document.exitPointerLock?.(); play.textContent = 'Continue'; menu.hidden = false; hud.show(false); }
  let began = false;
  play.onclick = async () => { note(''); menu.hidden = true; hud.show(true); clear(); running = true; play.blur(); sound.start(); sound.loop('wind', 0.42); sound.loop('night', 0.2); if (!began) { began = true; view.f.root.visible = true; guard.show(false); game.wake(); game.populate(true); hud.black('', 0.3); } await lock(); };

  let sens = 1; const settings = () => { sens = saved.sens || 1; sound.volume(saved.volume ?? 0.8); renderer.toneMappingExposure = 1.5 * (saved.bright || 1); view.f.root.visible = began; }; $('sens').value = saved.sens || 1; $('vol').value = saved.volume ?? 0.8; $('bright').value = saved.bright || 1; $('quality').value = saved.quality || 'auto';
  $('sens').oninput = e => { save({ sens: +e.target.value }); settings(); }; $('vol').oninput = e => { save({ volume: +e.target.value }); settings(); }; $('bright').oninput = e => { save({ bright: +e.target.value }); settings(); }; $('quality').onchange = e => { save({ quality: e.target.value }); choose(FIXED[saved.quality] ?? tier); }; settings();
  // Automatic graphics: simpler pictures when the computer is slow, better ones when it is fast.
  let tier = FIXED[saved.quality] ?? saved.tier ?? 2, wait = 0, ms = 16, tried = 0, frame = 0; const resize = () => { const r = TIERS[tier].ratio; renderer.setPixelRatio(r < 1 ? r * Math.min(devicePixelRatio || 1, 1.5) : Math.min(devicePixelRatio || 1, r)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); hud.wide = 0; }; addEventListener('resize', resize);
  function choose(n) { tier = n; world.growth(TIERS[n].grass, [1, 1, 0.85, 0.65, 0.5][n]); resize(); wait = 0; } choose(tier); renderer.shadowMap.autoUpdate = false;
  const auto = dt => { ms += (dt * 1000 - ms) * 0.05; if (FIXED[saved.quality] != null) return; wait += dt; if (ms > 22 && wait > 1.5 && tier < TIERS.length - 1) { tried = tier + 1; choose(tier + 1); save({ tier }); } else if (ms < 17.2 && wait > 7 && tier > 0 && tier !== tried) { choose(tier - 1); save({ tier }); } };

  // Behind the menu: a red knight waits at the fire.
  const f0 = game.fire, kx = f0.x + 1.55, kz = f0.z + 0.6; guard.place({ x: kx, z: kz, yaw: 0.35 }); guard.style = null; let menuT = 0;
  const showMenu = dt => { menuT += dt; const a = 0.12 * Math.sin(menuT * 0.13), h = world.height(f0.x, f0.z + 6); camera.position.set(f0.x + 0.1 + Math.sin(a) * 2, h + 1.3, f0.z + 3.95); camera.lookAt(f0.x + 0.15 + Math.sin(a), h + 1.22, f0.z); guard.pos.y = world.height(kx, kz); guard.f.root.position.copy(guard.pos); guard.f.root.rotation.y = -0.1; guard.f.animate(dt); guard.hold.apply(POSE.rest, -0.1, 1, dt, { plant: 1 }); guard.f.lookAt(camera.position, 0.9); guard.f.root.updateMatrixWorld(true); guard.cape.update(dt, guard.pos.y, 1); guard.f.setGlow(0.45); };
  let last = performance.now();
  function step(dt) { // one frame of the game
    if (running) {
      if (free) { if (mx < 0.1) input.dx -= (0.1 - mx) * 9000 * dt; if (mx > 0.9) input.dx += (mx - 0.9) * 9000 * dt; if (my < 0.1) input.dy -= (0.1 - my) * 5000 * dt; if (my > 0.9) input.dy += (my - 0.9) * 5000 * dt; }
      game.tick(dt, input); input.dx = input.dy = 0; input.pressed.clear(); hud.update(dt, game); sound.loop('fire', 0.75 / (1 + (fx.fireNear / 4) ** 2)); sound.loop('danger', 0.36 * game.danger, 1.5); if (game.player.hp < 32 && !game.player.dead && (heart -= dt) < 0) { heart = 0.95; sound.play('heart', { volume: 0.7, vary: 0 }); }
    } else if (!began) showMenu(dt);
    const { near, every } = TIERS[tier]; for (const e of game.live) if (e.active) e.f.detail(e.dist < near[0] ? 0 : e.dist < near[1] ? 1 : 2); renderer.shadowMap.needsUpdate = frame++ % every === 0;
    world.update(running || !began ? dt : 0, camera, game.player.pos); sky.update(dt, camera); fx.update(running || !began ? dt : 0, camera); renderer.render(scene, camera);
  }
  let heart = 0; const loop = now => { const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); if (now - last < 400) auto((now - last) / 1000); last = now; step(dt); requestAnimationFrame(loop); };
  Object.assign(window, { theyLearn: { game, step, input, renderer, camera, hud, sound, view, world, scene, fx, get ms() { return ms; }, get tier() { return tier; }, begin() { began = running = true; free = true; guard.show(false); view.f.root.visible = true; menu.hidden = true; hud.show(true); game.wake(); game.populate(true); } } });
  play.textContent = saved.fire > 0 ? 'Continue' : 'Play'; play.disabled = false; play.focus(); if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) note('This game needs a mouse and a keyboard.'); if (!window.NO_LOOP) requestAnimationFrame(loop);
}
start().catch(e => { console.error(e); play.textContent = 'Could not start'; note(/webgl/i.test(e.message) ? 'Your browser has 3D graphics turned off. Try Chrome, or turn on hardware acceleration in its settings.' : `Something went wrong: ${e.message}`); });
