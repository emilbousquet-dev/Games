// Makes assets/fighters.bin: every body, armour, weapon and animation, ready for the game.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Matrix4, Vector3, BufferGeometry, BufferAttribute, Ray, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MeshoptSimplifier as simplifier } from 'meshoptimizer';
import { buildHuman } from './human.mjs';
import { dress } from './armor.mjs';
import { sword, axe, maul } from './weapons.mjs';
import { random } from './shape.mjs';
await simplifier.ready;

const CLIPS = ['Sword_Idle', 'Sword_Attack', 'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Hit_Chest', 'Hit_Head', 'Death01', 'Roll', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Punch_Cross', 'Interact', 'Jump_Land', 'Spell_Simple_Shoot'];
const dead = { 'macrodetails/caucasian-male-old': 0.8, 'head/head-fat-decr': 0.9, 'cheek/l-cheek-volume-decr': 0.8, 'cheek/r-cheek-volume-decr': 0.8, 'cheek/l-cheek-inner-decr': 0.8, 'cheek/r-cheek-inner-decr': 0.8, 'cheek/l-cheek-bones-incr': 0.8, 'cheek/r-cheek-bones-incr': 0.8, 'eyes/l-eye-bag-incr': 0.8, 'eyes/r-eye-bag-incr': 0.8, 'nose/nose-volume-decr': 0.7, 'mouth/mouth-upperlip-height-decr': 0.8, 'mouth/mouth-lowerlip-height-decr': 0.8, 'expression/units/caucasian/mouth-open': 0.75, 'expression/units/caucasian/eyebrows-left-down': 0.9, 'expression/units/caucasian/eyebrows-right-down': 0.9, 'expression/units/caucasian/mouth-retraction': 0.6 };
const leg = n => /^(hips|thigh|shin|foot|toe)/.test(n), trunk = n => /^(hips|thigh)/.test(n);
const KINDS = {
  knight: { shapes: { 'macrodetails/caucasian-male-young': 1, 'macrodetails/universal-male-young-maxmuscle-averageweight': 0.75, 'macrodetails/universal-male-young-averagemuscle-averageweight': 0.25 }, wear: w => { w.under('mail'); w.hands('leather'); w.chest(); w.belt(); w.fauld(); w.tassets(); w.gorget(); w.pauldrons(); w.arms(); w.gauntlets(); w.legs(); w.shoes(); w.helm(); w.cape(); } },
  soldier: { shapes: { ...dead, 'macrodetails/universal-male-old-averagemuscle-minweight': 1 }, wear: w => {
    w.cover('mail', w.suit.filter(f => !f.some(([i]) => leg(w.main(i)))), { grow: 0.002 }); w.cover('wool', w.suit.filter(f => f.some(([i]) => leg(w.main(i)))), { grow: 0.004 });
    w.cover('skin', w.body.filter(f => f.every(([i]) => /^(head|neck|hand|thumb|f_)/.test(w.main(i))))); w.teeth(); w.eyeballs(); w.gambeson(); w.belt(); w.tassets({ material: 'leather', trim: 'steel' }); w.shoes('leather'); w.arms({ upper: false, only: '.R', trim: 'steel' }); w.pauldrons({ side: '.R', material: 'steel', trim: 'steel' }); w.kettle(); } },
  ghoul: { shapes: { ...dead, 'macrodetails/universal-male-old-minmuscle-minweight': 1, 'torso/torso-scale-depth-decr': 0.3, 'expression/units/caucasian/mouth-open': 1 }, wear: w => {
    w.cover('skin', w.body.filter(f => !f.every(([i]) => trunk(w.main(i))))); w.cover('wool', w.suit.filter(f => f.every(([i]) => trunk(w.main(i)) || w.main(i) === 'spine.001')), { grow: v => 0.007 + 0.005 * Math.sin(v.y * 90 + v.x * 40) * Math.sin(v.x * 70 + v.z * 60) }); w.teeth(); w.eyeballs(); w.claws(1.15); } },
  brute: { shapes: { ...dead, 'macrodetails/universal-male-young-maxmuscle-maxweight': 1, 'torso/torso-vshape-incr': 0.6, 'expression/units/caucasian/mouth-open': 0.6 }, wear: w => {
    w.under('leather'); w.cover('skin', w.body.filter(f => f.every(([i]) => /^(head|neck|upper_arm|forearm|shoulder|hand|thumb|f_)/.test(w.main(i)))), { grow: 0.001 }); w.teeth(); w.eyeballs(); w.chest({ material: 'steel', trim: 'steel' }); w.belt(); w.fauld({ trim: 'steel', count: 4 }); w.tassets({ material: 'steel', trim: 'steel' }); w.pauldrons({ material: 'steel', trim: 'steel', big: 1.22, spikes: true }); w.gauntlets({ trim: 'steel' }); w.arms({ upper: false, trim: 'steel' }); w.legs({ trim: 'steel', knee: 'steel' }); w.shoes(); w.fur(1500, 0.085); w.horned(); } },
};
KINDS.arms = { ...KINDS.knight, wear: w => { const arm = /^(upper_arm|forearm|hand|thumb|f_)/; w.cover('mail', w.suit.filter(f => f.every(([i]) => /^(upper_arm|forearm|hand)/.test(w.main(i)))), { grow: -0.003 }); w.cover('leather', w.body.filter(f => f.every(([i]) => arm.test(w.main(i)) && /^(hand|thumb|f_)/.test(w.main(i)))), { grow: 0.0015 }); w.arms(); w.gauntlets(); } };

const chunks = []; let size = 0;
const put = array => { const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = (4 - b.length % 4) % 4, o = { type: array.constructor.name, offset: size, length: array.length }; chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return o; };

// How much sky each point can see. Gaps between plates become dark, which makes metal look heavy and real.
const rnd = random(99), rays = Array.from({ length: 44 }, () => { const u = rnd(), a = rnd() * 6.283, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });
function shade(parts, far = 0.22) {
  const pos = [], index = []; for (const p of parts) { if (p.material === 'eyes') continue; const o = pos.length / 3; for (const v of p.pos) pos.push(v); for (const i of p.index) index.push(i + o); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index); const bvh = new MeshBVH(g), ray = new Ray(), x = new Vector3(), y = new Vector3(), n = new Vector3(), memo = new Map();
  for (const p of parts) p.ao = p.smooth.map((_, i) => {
    n.fromArray(p.normal, i * 3); const key = [0, 1, 2].map(k => Math.round(p.pos[i * 3 + k] * 1e4) + ':' + Math.round(n.getComponent(k) * 20)).join(); if (memo.has(key)) return memo.get(key);
    x.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); y.crossVectors(n, x); let s = 0;
    for (const [a, b, c] of rays) { ray.direction.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(n, c); ray.origin.fromArray(p.pos, i * 3).addScaledVector(n, 0.0016); const hit = bvh.raycastFirst(ray, DoubleSide, 0, far); s += hit ? (hit.distance / far) ** 0.7 : 1; }
    memo.set(key, s / rays.length); return s / rays.length;
  });
}
const triangles = [], LEVELS = [[0.42, 0.004], [0.13, 0.015], [0.035, 0.06]];
function pack(name, parts, skinned = true) {
  shade(parts, skinned ? 0.22 : 0.1); const total = [0, 0, 0];
  const list = parts.filter(p => p.index.length).map(p => {
    const bad = p.pos.findIndex(v => !Number.isFinite(v)); if (bad >= 0) throw new Error(`${name} ${p.material} has a broken point`);
    const position = new Float32Array(p.pos), normal = new Float32Array(p.normal), raw = new Uint32Array(p.index);
    const lods = LEVELS.map(([k, err]) => simplifier.simplifyWithAttributes(raw, position, 3, normal, 3, [0.35, 0.35, 0.35], null, Math.max(24, Math.floor(raw.length * k / 3) * 3), err, [])[0]);
    const to = new Int32Array(p.smooth.length).fill(-1), used = []; for (const l of lods) for (let i = 0; i < l.length; i++) { if (to[l[i]] < 0) { to[l[i]] = used.length; used.push(l[i]); } l[i] = to[l[i]]; }
    const count = used.length, Index = count < 65536 ? Uint16Array : Uint32Array, take = (a, n) => { const o = new Float32Array(count * n); used.forEach((v, i) => { for (let k = 0; k < n; k++) o[i * n + k] = a[v * n + k]; }); return o; };
    lods.forEach((l, i) => { total[i] += l.length / 3; });
    const wear = new Uint8Array(count * 4); used.forEach((v, i) => wear.set([p.wear[v] * 255, p.ao[v] * 255, Math.min(1, Math.max(0, (p.ridge[v] - 0.02) * 5)) * 255, Math.min(1, Math.max(0, p.pos[v * 3 + 1] / 2.2)) * 255], i * 4));
    const o = { material: p.material, position: put(take(position, 3)), normal: put(Int8Array.from(take(normal, 3), v => Math.round(v * 127))), uv: put(take(p.uv, 2)), wear: put(wear), lods: lods.map(l => put(new Index(l))) };
    if (skinned) { o.skinIndex = put(new Uint8Array(used.flatMap(v => [0, 1, 2, 3].map(k => p.skin[v][k]?.[0] ?? 0)))); o.skinWeight = put(new Uint8Array(used.flatMap(v => { const s = p.skin[v], w = [0, 1, 2, 3].map(k => Math.round((s[k]?.[1] ?? 0) * 255)); w[0] += 255 - w.reduce((a, b) => a + b, 0); return w; }))); }
    return o;
  });
  triangles.push(`${name} ${total.map(t => (t / 1000).toFixed(1) + 'k').join(' / ')}`); return list;
}

// Finds the lowest point of the feet, so every animation stands exactly on the ground.
function floorOf(human) {
  const soles = [...new Set(human.groups.body.flat().map(q => q[0]))].filter(i => human.skin[i].length && /^(foot|toe)/.test(human.bones[human.skin[i][0][0]].name) && human.verts[i].y < 0.05), one = new Vector3(1, 1, 1), inverse = human.bones.map(b => new Matrix4().compose(b.world, b.worldQuat, one).invert());
  const lowest = (tracks, time) => {
    const world = []; human.bones.forEach((b, i) => {
      const pos = b.pos.clone(), quat = b.quat.clone();
      for (const t of tracks) if (t.bone === b.name) { let k = t.times.findIndex(x => x >= time - 1e-4); if (k < 0) k = t.times.length - 1; if (t.path === 'rotation') quat.fromArray(t.values, k * 4).normalize(); else pos.fromArray(t.values, k * 3); }
      const m = new Matrix4().compose(pos, quat, one); world[i] = b.parent < 0 ? m : world[b.parent].clone().multiply(m);
    });
    const skin = world.map((m, i) => m.clone().multiply(inverse[i])); let low = 9;
    for (const i of soles) low = Math.min(low, human.skin[i].reduce((s, [b, w]) => s + human.verts[i].clone().applyMatrix4(skin[b]).y * w, 0)); return low;
  };
  return tracks => { const hips = tracks.find(t => t.path === 'translation'), end = Math.max(...hips.times); let low = 9; for (let k = 0; k <= 16; k++) low = Math.min(low, lowest(tracks, end * k / 16)); return low; };
}

const safe = n => n.replace(/\./g, '_'), one = process.argv[2], tmp = name => path.join(os.tmpdir(), `they-learn-${process.ppid}-${name}`);
function make(name) {
  const { shapes, wear } = KINDS[name], human = buildHuman({ shapes }), look = dress(human, wear), floor = floorOf(human), hips = {}, clips = {};
  for (const c of CLIPS) {
    const tracks = human.clips[c]; if (!tracks) throw new Error('no animation called ' + c); const t = tracks.find(q => q.path === 'translation');
    if (name !== 'arms') { const low = floor(tracks), v = Float32Array.from(t.values); for (let k = 2; k < v.length; k += 3) v[k] -= low - 0.006; hips[c] = { times: put(new Float32Array(t.times)), values: put(v) }; } // the hips bone counts height on its third number
    if (name === 'knight') clips[c] = tracks.filter(q => q.path === 'rotation').map(q => ({ bone: safe(q.bone), times: put(new Float32Array(q.times)), values: put(new Int16Array(Array.from(q.values, v => Math.round(v * 32767)))) }));
  }
  return { kinds: { [name]: { bones: human.bones.map(b => ({ name: safe(b.name), parent: b.parent, pos: b.pos.toArray(), quat: b.quat.toArray() })), hips, eyes: look.eyes, cape: look.cape, meshes: pack(name, look.parts) } }, weapons: {}, clips };
}
function makeWeapons() {
  const weapons = {}; for (const [name, w] of Object.entries({ sword: sword(), greatsword: sword({ blade: 1.12, width: 0.062, guard: 0.28, grip: 0.27, thick: 0.005 }), axe: axe(), maul: maul() })) weapons[name] = { tip: w.tip, from: w.from, grip: w.grip, meshes: pack(name, w.parts, false) };
  return { kinds: {}, weapons, clips: {} };
}
if (one) {
  const head = one === 'weapons' ? makeWeapons() : make(one); fs.writeFileSync(process.argv[3] + '.json', JSON.stringify(head)); fs.writeFileSync(process.argv[3] + '.bin', Buffer.concat(chunks)); console.log(triangles.join('\n'));
} else {
  const names = [...Object.keys(KINDS), 'weapons'], header = { kinds: {}, weapons: {}, clips: {} }, bins = []; let at = 0;
  await Promise.all(names.map(n => new Promise((ok, no) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), n, tmp(n)], { stdio: 'inherit' }); p.on('exit', c => c ? no(new Error(n + ' failed')) : ok()); })));
  const move = o => { if (!o || typeof o !== 'object') return; if (typeof o.offset === 'number') { o.offset += at; return; } Object.values(o).forEach(move); };
  for (const n of names) { const h = JSON.parse(fs.readFileSync(tmp(n) + '.json')), bin = fs.readFileSync(tmp(n) + '.bin'); move(h); for (const k in header) Object.assign(header[k], h[k]); bins.push(bin); at += bin.length; fs.rmSync(tmp(n) + '.json'); fs.rmSync(tmp(n) + '.bin'); }
  let head = Buffer.from(JSON.stringify(header)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length + 4) % 4) % 4, 32)]);
  const n = Buffer.alloc(4); n.writeUInt32LE(head.length); const all = Buffer.concat([n, head, ...bins]);
  fs.writeFileSync(new URL('../assets/fighters.bin', import.meta.url), all); console.log('file', (all.length / 1e6).toFixed(2), 'MB, packed', (gzipSync(all, { level: 9 }).length / 1e6).toFixed(2), 'MB');
}
