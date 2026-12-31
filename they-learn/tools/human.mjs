// Puts a realistic MakeHuman body (CC0) on the skeleton of the Universal Animation Library (CC0),
// so the body can play its sword animations.
import fs from 'node:fs';
import path from 'node:path';
import { Vector3, Quaternion, Matrix4 } from 'three';

const MH = process.env.MAKEHUMAN || '/home/user/makehumancommunity/makehuman/makehuman/data';
const UAL = process.env.ANIMATIONS || '/home/user/j-ponzo/gltf-universal-animation-library/glTF/AnimationLibrary_Godot_Standard.gltf';
const json = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function readObj(file) {
  const verts = [], uvs = [], groups = {}; let g = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'v') verts.push(new Vector3(+w[1], +w[2], +w[3]).multiplyScalar(0.1)); // decimetres to metres
    else if (w[0] === 'vt') uvs.push([+w[1], +w[2]]);
    else if (w[0] === 'g') g = groups[w[1]] ||= [];
    else if (w[0] === 'f') g.push(w.slice(1).map(c => c.split('/').map(n => n - 1)));
  }
  return { verts, uvs, groups };
}

function addShape(verts, name, amount) {
  for (const line of fs.readFileSync(path.join(MH, 'targets', name + '.target'), 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    verts[i].x += x * amount * 0.1; verts[i].y += y * amount * 0.1; verts[i].z += z * amount * 0.1;
  }
}

const FINGERS = ['', 'thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky'];
// Which animation bone does a MakeHuman bone belong to? 'torso' is split up by height later.
function boneFor(name) {
  const side = (name.match(/\.[LR]$/) || [''])[0], n = name.replace(/\.[LR]$/, '');
  const finger = n.match(/^finger(\d)-(\d)$/);
  if (finger) return `${FINGERS[finger[1]]}.0${finger[2]}${side}`;
  if (/^(root|pelvis|spine|breast)/.test(n)) return 'torso';
  if (/^(clavicle|shoulder)/.test(n)) return 'shoulder' + side;
  if (/^upperarm/.test(n)) return 'upper_arm' + side;
  if (/^lowerarm/.test(n)) return 'forearm' + side;
  if (/^(wrist|metacarpal)/.test(n)) return 'hand' + side;
  if (/^upperleg/.test(n)) return 'thigh' + side;
  if (/^lowerleg/.test(n)) return 'shin' + side;
  if (/^foot/.test(n)) return 'foot' + side;
  if (/^toe/.test(n)) return 'toe' + side;
  if (/^neck/.test(n)) return 'neck';
  return 'head';
}

export function readAnimations(file = UAL) {
  const g = json(file), bin = fs.readFileSync(path.join(path.dirname(file), g.buffers[0].uri));
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
  const read = i => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = size[a.type];
    if (a.componentType !== 5126) throw new Error('expected floats');
    const out = new Float32Array(a.count * n), start = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || n * 4;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin.readFloatLE(start + k * stride + c * 4);
    return out;
  };
  const clean = n => n.replace('DEF-', ''), parent = {};
  g.nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
  const local = n => new Matrix4().compose(new Vector3(...(n.translation || [0, 0, 0])), new Quaternion(...(n.rotation || [0, 0, 0, 1])), new Vector3(...(n.scale || [1, 1, 1])));
  const world = i => parent[i] === undefined ? local(g.nodes[i]) : world(parent[i]).multiply(local(g.nodes[i]));
  const skin = g.skins[0], inverse = read(skin.inverseBindMatrices), bones = []; let drift = 0;
  skin.joints.forEach((j, k) => {
    const bind = new Matrix4().fromArray(inverse, k * 16).invert(), w = world(j);
    drift = Math.max(drift, ...bind.elements.map((e, x) => Math.abs(e - w.elements[x])));
    const pos = new Vector3(), quat = new Quaternion(); bind.decompose(pos, quat, new Vector3());
    bones.push({ name: clean(g.nodes[j].name), parent: skin.joints.indexOf(parent[j]), pos, quat, rest: new Vector3(...(g.nodes[j].translation || [0, 0, 0])) });
  });
  const clips = {};
  for (const a of g.animations) {
    const tracks = [];
    for (const c of a.channels) {
      const bone = clean(g.nodes[c.target.node].name), s = a.samplers[c.sampler];
      if (c.target.path === 'rotation' || (c.target.path === 'translation' && bone === 'hips')) {
        tracks.push({ bone, path: c.target.path, times: read(s.input), values: read(s.output) });
      }
    }
    clips[a.name] = tracks;
  }
  return { bones, clips, drift };
}

export function buildHuman({ shapes }) {
  const { verts, uvs, groups } = readObj(path.join(MH, '3dobjs/base.obj'));
  for (const [name, amount] of Object.entries(shapes)) addShape(verts, name, amount);
  const rig = json(path.join(MH, 'rigs/default.mhskel')), weights = json(path.join(MH, 'rigs/default_weights.mhw')).weights;
  const spot = id => rig.joints[id].reduce((s, i) => s.add(verts[i]), new Vector3()).divideScalar(rig.joints[id].length);
  const head = n => spot(rig.bones[n].head), tail = n => spot(rig.bones[n].tail);
  const { bones, clips, drift } = readAnimations();
  const at = Object.fromEntries(bones.map((b, i) => [b.name, i])), ual = n => bones[at[n]].pos;

  // Where each joint sits inside the MakeHuman body.
  const from = {};
  from.neck = head('neck01'); from.head = head('head');
  for (const s of ['.L', '.R']) {
    from['shoulder' + s] = head('clavicle' + s); from['upper_arm' + s] = head('upperarm01' + s);
    from['forearm' + s] = head('lowerarm01' + s); from['hand' + s] = head('wrist' + s);
    from['thigh' + s] = head('upperleg01' + s); from['shin' + s] = head('lowerleg01' + s);
    from['foot' + s] = head('foot' + s); from['toe' + s] = head('toe2-1' + s);
    for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) from[`${FINGERS[f]}.0${k}${s}`] = head(`finger${f}-${k}${s}`);
  }
  const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
  const leg = p => p('thigh.L').distanceTo(p('shin.L')) + p('shin.L').distanceTo(p('foot.L'));
  const scale = leg(n => from[n]) / leg(ual);
  from.hips = mid(from['thigh.L'], from['thigh.R']).add(ual('hips').clone().sub(mid(ual('thigh.L'), ual('thigh.R'))).multiplyScalar(scale));
  const spine = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01'].map(head).sort((a, b) => a.y - b.y);
  for (const n of ['spine.001', 'spine.002', 'spine.003']) {
    const y = from.hips.y + (from.neck.y - from.hips.y) * (ual(n).y - ual('hips').y) / (ual('neck').y - ual('hips').y);
    let i = spine.findIndex(p => p.y > y); i = Math.max(1, i < 0 ? spine.length - 1 : i);
    const a = spine[i - 1], b = spine[i];
    from[n] = new Vector3(0, y, a.z + (b.z - a.z) * Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y))));
  }
  from.root = new Vector3();

  // Turn every limb from the MakeHuman rest pose to the animation rest pose.
  const next = { shoulder: 'upper_arm', upper_arm: 'forearm', forearm: 'hand', thigh: 'shin', shin: 'foot', foot: 'toe' };
  const turn = {}, to = {};
  const frame = (dir, side) => { const y = dir.clone().normalize(), z = new Vector3().crossVectors(side, y).normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z)); };
  for (const b of bones) {
    const [, n, k, s] = b.name.match(/^([a-z_]+)(?:\.(0\d+))?(\.[LR])?$/) || [];
    if (n === 'hand') {
      const f = p => frame(p('f_middle.01' + s).clone().sub(p('hand' + s)), p('f_index.01' + s).clone().sub(p('f_pinky.01' + s)));
      turn[b.name] = f(ual).multiply(f(x => from[x]).invert());
    } else if (n === 'foot') {
      // Feet only turn sideways. Tilting them too made him walk on tiptoe.
      const flat = v => v.setY(0).normalize(), c = 'toe' + s;
      turn[b.name] = new Quaternion().setFromUnitVectors(flat(from[c].clone().sub(from[b.name])), flat(ual(c).clone().sub(b.pos)));
    } else if (next[n]) {
      const c = next[n] + s;
      turn[b.name] = new Quaternion().setFromUnitVectors(from[c].clone().sub(from[b.name]).normalize(), ual(c).clone().sub(b.pos).normalize());
    } else if (s && k && k !== '03') {
      const c = `${n}.0${+k + 1}${s}`;
      turn[b.name] = new Quaternion().setFromUnitVectors(from[c].clone().sub(from[b.name]).normalize(), ual(c).clone().sub(b.pos).normalize());
    } else turn[b.name] = s && b.parent >= 0 && n !== 'shoulder' && n !== 'thigh' ? turn[bones[b.parent].name].clone() : new Quaternion();
    if (b.parent <= 0) to[b.name] = from[b.name].clone();
    else { const p = bones[b.parent].name; to[b.name] = from[b.name].clone().sub(from[p]).applyQuaternion(turn[p]).add(to[p]); }
  }

  // How much each part of the back moves the body at a certain height.
  const spineAt = y => {
    const [a, b, c] = ['spine.001', 'spine.002', 'spine.003'].map(n => smooth(from[n].y - 0.05, from[n].y + 0.05, y));
    return [['hips', 1 - a], ['spine.001', a * (1 - b)], ['spine.002', b * (1 - c)], ['spine.003', c]];
  };
  // Skin weights, moved over to the animation bones.
  const blend = verts.map(() => new Map());
  for (const [name, list] of Object.entries(weights)) {
    const target = boneFor(name);
    for (const [i, w] of list) {
      if (!verts[i]) continue;
      const add = (n, x) => { if (x > 0) blend[i].set(n, (blend[i].get(n) || 0) + x); };
      if (target !== 'torso') { add(target, w); continue; }
      for (const [n, k] of spineAt(verts[i].y)) add(n, w * k);
    }
  }
  const skinned = blend.map(m => {
    const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0);
    return sum ? top.map(([n, w]) => [at[n], w / sum]) : [];
  });
  const posed = verts.map((v, i) => skinned[i].reduce((s, [b, w]) => {
    const n = bones[b].name;
    return s.addScaledVector(v.clone().sub(from[n]).applyQuaternion(turn[n]).add(to[n]), w);
  }, new Vector3()));

  // Stand on the floor.
  const floor = Math.min(...groups.body.flat().map(c => posed[c[0]].y));
  for (const v of posed) v.y -= floor;
  for (const n in to) if (n !== 'root') to[n].y -= floor;

  const skeleton = bones.map((b, i) => {
    if (b.parent < 0) return { name: b.name, parent: -1, pos: to[b.name], quat: b.quat, world: to[b.name], worldQuat: b.quat };
    const p = bones[b.parent], inv = p.quat.clone().invert();
    return { name: b.name, parent: b.parent, pos: to[b.name].clone().sub(to[p.name]).applyQuaternion(inv), quat: inv.multiply(b.quat), world: to[b.name], worldQuat: b.quat };
  });
  // Longer legs take the hips higher.
  const hips = bones[at.hips], base = skeleton[at.hips].pos, out = {};
  for (const [name, tracks] of Object.entries(clips)) {
    out[name] = tracks.map(t => {
      if (t.path !== 'translation') return t;
      const values = t.values.map((v, i) => base.getComponent(i % 3) + (v - hips.rest.getComponent(i % 3)) * scale);
      return { ...t, values };
    });
  }
  return { verts: posed, uvs, groups, skin: skinned, bones: skeleton, clips: out, scale, drift, torso: y => spineAt(y + floor).filter(([, k]) => k > 0).map(([n, k]) => [at[n], k]).sort((a, b) => b[1] - a[1]) };
}
