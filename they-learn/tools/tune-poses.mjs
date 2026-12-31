// Finds comfortable arm poses: small changes to every hand and blade position until no elbow or wrist is bent too far. Usage: node tools/tune-poses.mjs knight
import * as THREE from 'three';
import { data } from '../test/robot.mjs';
import { makeFighter } from '../src/fighter.js';
import { Holder, POSE, AXE, MAUL, strike } from '../src/poses.js';
const [weapon, two, set, clip, size] = { knight: ['sword', 1, POSE, 'Sword_Idle', 1.04], soldier: ['axe', 0, AXE, 'Sword_Idle', 1], brute: ['maul', 1, MAUL, 'Idle_Loop', 1.38] }[process.argv[2]];
const mat = new THREE.MeshBasicMaterial(), f = makeFighter(data, process.argv[2], new Proxy({}, { get: () => mat }), { weapon, size }), h = new Holder(f, set); f.mixer.clipAction(f.clips[clip]).play(); const only = process.argv[4]; let seed = 5; const rnd = () => ((seed = Math.imul(seed ^ seed >>> 15, seed | 1) + 0x6D2B79F5 | 0) >>> 0) / 4294967296 * 2 - 1;
const price = p => { h.pose = p; for (const s of ['R', 'L']) h.arm[s].fresh = true; h.plant = 0; f.animate(0); h.apply(p, 0, 1, 1 / 60, { plant: 1, two }); let c = 0; for (const s of two ? ['R', 'L'] : ['R']) { const a = h.arm[s]; c += a.price + Math.max(0, a.bend - 2.2) * 6 + Math.max(0, 0.5 - a.bend) * 4 + Math.max(0, Math.abs(a.wrist[0]) - 1.3) * 5; } return c; };
// A hand must not turn over in the middle of a swing: compare the start pose with the rest of the same swing.
const flips = (m, i) => { const turn = k => { price(strike(m, k, set)); return [h.arm.R.wrist[0], two ? h.arm.L.wrist[0] : 0]; }, a = turn(0), b = turn(0.3), c = turn(0.6), d = turn(1); return [0, 1].reduce((n, s) => n + Math.max(0, Math.abs(a[s] - b[s]) - 1) * 3 + Math.max(0, Math.abs(b[s] - c[s]) - 1) * 3 + Math.max(0, Math.abs(c[s] - d[s]) - 1) * 3, 0); };
const angle = (a, b) => new THREE.Vector3(...a).angleTo(new THREE.Vector3(...b)), end = Date.now() + 1000 * (+process.argv[3] || 45); const jobs = [];
for (const g of ['rest', 'carry', 'stagger']) jobs.push([g, set[g], p => price(p)]); for (const g in set.guard) jobs.push(['guard ' + g, set.guard[g], p => price(p)]);
for (const m of ['right', 'left', 'up', ...(weapon === 'sword' ? ['jab'] : [])]) { jobs.push([m + ' 0', set[m][0], p => price(p) + flips(m)], [m + ' 2', set[m][2], p => price(p) + flips(m)]); jobs.push([m + ' 1', set[m][1], () => flips(m) + (price(strike(m, 0.3, set)) + price(strike(m, 0.5, set)) + price(strike(m, 0.7, set))) / 2.2]); }
if (only === 'check') { for (const m of ['right', 'left', 'up', ...(weapon === 'sword' ? ['jab'] : [])]) console.log(process.argv[2], m, 'flips', flips(m).toFixed(2)); process.exit(); }
if (only) jobs.splice(0, 99, ...jobs.filter(j => j[0].startsWith(only)));
jobs.forEach(([name, p, cost], n) => {
  const from = structuredClone(p), away = () => Math.hypot(...p.hand.map((v, i) => v - from.hand[i])) ** 2 / 0.0144 * 0.4 + (angle(p.blade, from.blade) / 0.42) ** 2 * 0.5 + ((p.twist - from.twist) / 0.4) ** 2 * 0.4 + (p.slide == null ? 0 : ((p.slide - from.slide) / 0.12) ** 2 * 0.3); const first = cost(p); let best = first, tries = 0; const stop = Date.now() + (end - Date.now()) / (jobs.length - n);
  while (Date.now() < stop) { const old = structuredClone(p), k = 0.25 + 0.75 * Math.exp(-tries++ / 60); p.hand = p.hand.map(v => v + rnd() * 0.07 * k); p.blade = p.blade.map(v => v + rnd() * 0.25 * k); const l = Math.hypot(...p.blade); p.blade = p.blade.map(v => v / l); p.twist += rnd() * 0.2 * k; if (p.slide != null) p.slide = Math.min(0.4, Math.max(0.12, p.slide + rnd() * 0.06 * k)); const c = cost(p) + away(); if (c < best) best = c; else Object.assign(p, old); }
  const r = v => '[' + v.map(x => +x.toFixed(2)).join(', ') + ']'; console.log(`${name.padEnd(12)} ${first.toFixed(1).padStart(5)} -> ${cost(p).toFixed(1).padStart(4)}  ${r(p.hand)}, ${r(p.blade)}, ${+p.twist.toFixed(2)}${p.slide == null ? '' : ' slide ' + p.slide.toFixed(2)} (${tries})`);
});
