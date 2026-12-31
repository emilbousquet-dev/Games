// Makes assets/fighter.bin: the armour, the sword and the animations, ready for the game.
import fs from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { buildHuman } from './human.mjs';
import { buildArmor, buildSword } from './armor.mjs';

const CLIPS = ['Sword_Idle', 'Sword_Attack', 'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Hit_Chest', 'Hit_Head', 'Death01', 'Roll', 'Crouch_Idle_Loop', 'Punch_Cross', 'Interact', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Spell_Simple_Shoot'];
const human = buildHuman({ shapes: { 'macrodetails/caucasian-male-young': 1, 'macrodetails/universal-male-young-maxmuscle-averageweight': 0.75, 'macrodetails/universal-male-young-averagemuscle-averageweight': 0.25 } });
// Put the feet exactly on the ground in every animation.
const soles = [...new Set(human.groups.body.flat().map(c => c[0]))].filter(i => human.skin[i].length && /^(foot|toe)/.test(human.bones[human.skin[i][0][0]].name) && human.verts[i].y < 0.05);
const inverse = human.bones.map(b => new Matrix4().compose(b.world, b.worldQuat, new Vector3(1, 1, 1)).invert());
function lowest(tracks, time) {
  const world = [];
  human.bones.forEach((b, i) => {
    const pos = b.pos.clone(), quat = b.quat.clone();
    for (const t of tracks) if (t.bone === b.name) {
      let k = t.times.findIndex(x => x >= time - 1e-4); if (k < 0) k = t.times.length - 1;
      if (t.path === 'rotation') quat.fromArray(t.values, k * 4).normalize(); else pos.fromArray(t.values, k * 3);
    }
    const m = new Matrix4().compose(pos, quat, new Vector3(1, 1, 1)); world[i] = b.parent < 0 ? m : world[b.parent].clone().multiply(m);
  });
  const skin = world.map((m, i) => m.clone().multiply(inverse[i])); let low = 9;
  for (const i of soles) low = Math.min(low, human.skin[i].reduce((s, [b, w]) => s + human.verts[i].clone().applyMatrix4(skin[b]).y * w, 0));
  return low;
}
const lift = {};
for (const name of CLIPS) {
  const hips = human.clips[name].find(t => t.path === 'translation'), end = Math.max(...hips.times); let low = 9;
  for (let k = 0; k <= 16; k++) low = Math.min(low, lowest(human.clips[name], end * k / 16));
  lift[name] = low; for (let k = 2; k < hips.values.length; k += 3) hips.values[k] -= low - 0.006; // the hips bone counts height on its third number
}
console.log('feet were off the ground by', Object.entries(lift).map(([n, v]) => `${n} ${(v * 100).toFixed(1)}cm`).join(', '));
const chunks = []; let size = 0;
const put = array => { const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = (4 - b.length % 4) % 4, o = { type: array.constructor.name, offset: size, length: array.length }; chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return o; };
const pack = parts => parts.map(p => {
  const bad = p.pos.findIndex(v => !Number.isFinite(v)); if (bad >= 0) throw new Error(`${p.name} has a broken point`);
  return { name: p.name, material: p.material, triangles: p.index.length / 3, position: put(new Float32Array(p.pos)), normal: put(new Int8Array(p.normals().map(v => Math.round(v * 127)))), uv: put(new Float32Array(p.uv)), wear: put(new Uint8Array(p.wear.map(v => Math.round(v * 255)))),
    skinIndex: put(new Uint8Array(p.skin.flatMap(s => [0, 1, 2, 3].map(k => s[k]?.[0] ?? 0)))), skinWeight: put(new Uint8Array(p.skin.flatMap(s => { const w = [0, 1, 2, 3].map(k => Math.round((s[k]?.[1] ?? 0) * 255)); w[0] += 255 - w.reduce((a, b) => a + b, 0); return w; }))), index: put(new Uint32Array(p.index)) };
});
const armor = buildArmor(human);
const header = {
  cape: armor.cape,
  bones: human.bones.map(b => ({ name: b.name.replace(/\./g, '_'), parent: b.parent, pos: b.pos.toArray(), quat: b.quat.toArray() })),
  armor: pack(armor), armorLow: pack(buildArmor(human, true)), sword: pack(buildSword()),
  clips: Object.fromEntries(CLIPS.map(n => [n, human.clips[n].map(t => ({ bone: t.bone.replace(/\./g, '_'), path: t.path, times: put(new Float32Array(t.times)), values: t.path === 'rotation' ? put(new Int16Array(Array.from(t.values, v => Math.round(v * 32767)))) : put(new Float32Array(t.values)) }))])),
};
let head = Buffer.from(JSON.stringify(header)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length + 4) % 4) % 4, 32)]);
const n = Buffer.alloc(4); n.writeUInt32LE(head.length);
fs.writeFileSync(new URL('../assets/fighter.bin', import.meta.url), Buffer.concat([n, head, ...chunks]));
console.log('triangles', header.armor.map(p => `${p.name} ${p.triangles}`).join(', '), '| total', header.armor.reduce((s, p) => s + p.triangles, 0), '| sword', header.sword.reduce((s, p) => s + p.triangles, 0));
console.log('far away', header.armorLow.reduce((s, p) => s + p.triangles, 0));
console.log('file', ((size + head.length) / 1e6).toFixed(2), 'MB');
