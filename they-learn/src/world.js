// The big dark plain. One seed always makes the same world.
import * as THREE from 'three';
import { random, smooth, surface, tileNoise } from './textures.js';
import * as P from './props.js';

export const SIZE = 1536;
const MAP = 1024, CHUNK = 96, EDGE = SIZE * 0.44, noise = tileNoise(71), mix = (a, b, t) => a + (b - a) * t;
const FOG = new THREE.Color(0.0176, 0.0282, 0.0474), MOON = new THREE.Vector3(-0.52, 0.5, -0.69).normalize();

const std = (s, repeat, extra) => { for (const t of [s.map, s.normalMap, s.orm]) t.repeat.set(repeat, repeat); return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, metalnessMap: s.orm, roughness: 1, metalness: 1, ...extra }); };

function makeMaterials() {
  const a = tileNoise(5), b = tileNoise(6);
  const crack = (n, u, v, p) => 1 - smooth(0, 0.045, Math.abs(n(u, v, p, 4) - 0.5));
  const stone = std(surface(512, 5, (u, v) => a(u, v, 7, 6) + b(u, v, 60, 2) * 0.12 - crack(b, u, v, 5) * 0.12, (h, u, v) => { const d = 0.55 + a(u, v, 4, 6) * 0.65 - crack(b, u, v, 5) * 0.25, m = smooth(0.52, 0.68, b(u, v + 0.4, 6, 5)); return [mix(0.3, 0.17, m) * d, mix(0.295, 0.2, m) * d, mix(0.29, 0.12, m) * d, 0.86, 0]; }), 1);
  const bark = std(surface(256, 4, (u, v) => Math.abs(a(u, v * 0.25 + 0.1, 12, 4) - 0.5) * 2 + b(u, v, 30, 3) * 0.3, (h, u, v) => { const d = 0.35 + h * 0.75; return [0.15 * d, 0.125 * d, 0.105 * d, 0.92, 0]; }), 1);
  const bone = std(surface(256, 3, (u, v) => a(u, v, 9, 5) - crack(b, u, v, 7) * 0.15, (h, u, v) => { const d = 0.5 + a(u, v, 5, 5) * 0.7; return [0.5 * d, 0.46 * d, 0.37 * d, 0.7, 0]; }), 0.6);
  const ground = std(surface(512, 3.6, (u, v) => a(u, v, 9, 6) + b(u, v, 80, 2) * 0.12 + smooth(0.74, 0.86, b(u, v, 60, 1)) * 0.1, (h, u, v) => { const d = 0.45 + a(u, v, 6, 6) * 0.9, p = smooth(0.76, 0.84, b(u, v, 60, 1)); return [mix(0.17, 0.185, p) * d, mix(0.145, 0.165, p) * d, mix(0.112, 0.145, p) * d, 0.95, 0]; }), 1);
  ground.vertexColors = true; ground.normalScale.setScalar(0.85);
  // Mix two sizes of the same picture, so the ground never looks like repeated tiles.
  ground.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 g1=texture2D(map,vMapUv),g2=texture2D(map,vMapUv*.137+.31);diffuseColor*=vec4(g1.rgb*(g2.rgb*4.2+.35),1.);'); };
  return { stone, bark, bone, ground };
}

// Fog that hides big landmarks less, so you can see them from far away.
export const farFog = (m, k) => { const c = m.clone(); c.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replaceAll('fogDensity', `(fogDensity*${k.toFixed(2)})`)); }; c.customProgramCacheKey = () => 'far' + k; return c; };

function choosePlaces(seed) {
  const r = random(seed), list = [{ type: 'fire', x: 0, z: 0, r: 13, start: true }, { type: 'sword', x: 70, z: -165, r: 20 }, { type: 'ruin', x: -105, z: -70, r: 24 }];
  const want = [...Array(9).fill('fire'), ...Array(8).fill('ruin'), ...Array(6).fill('graves'), ...Array(6).fill('battle'), ...Array(5).fill('stones'), ...Array(3).fill('tower'), ...Array(3).fill('ribs'), 'sword', 'sword'];
  const size = { fire: 13, ruin: 24, graves: 20, battle: 26, stones: 17, tower: 20, ribs: 22, sword: 20 };
  for (const type of want) for (let k = 0; k < 400; k++) {
    const x = (r() * 2 - 1) * EDGE * 0.93, z = (r() * 2 - 1) * EDGE * 0.93, gap = k < 200 ? 105 : 75;
    if (list.every(p => Math.hypot(p.x - x, p.z - z) > (p.type === type ? gap * 1.7 : gap))) { list.push({ type, x, z, r: size[type] }); break; }
  }
  return list;
}

export function createWorld({ seed = 1307, grass = 1, sword = null } = {}) {
  const group = new THREE.Group(), materials = makeMaterials(), places = choosePlaces(seed), r = random(seed + 1);
  // Height of the ground, and how much grass grows there.
  const land = new Float32Array(MAP * MAP * 2), step = SIZE / MAP;
  for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
    const u = i / MAP, v = j / MAP, x = i * step - SIZE / 2, z = j * step - SIZE / 2, rim = Math.max(Math.abs(x), Math.abs(z)) + (noise(u, v, 11, 3) - 0.5) * 70, o = (j * MAP + i) * 2;
    land[o] = (noise(u, v, 7, 3) - 0.5) * 40 + (noise(u + 0.3, v, 26, 3) - 0.5) * 9 + (noise(u, v + 0.6, 128, 2) - 0.5) * 0.7 + smooth(EDGE, SIZE * 0.52, rim) * (22 + noise(u, v, 30, 5) * 52);
    land[o + 1] = smooth(0.3, 0.5, noise(u + 0.7, v + 0.2, 40, 4)) * smooth(EDGE + 40, EDGE - 10, rim);
  }
  const sample = (x, z, c = 0) => {
    const a = Math.min(MAP - 1.001, Math.max(0, (x + SIZE / 2) / step)), b = Math.min(MAP - 1.001, Math.max(0, (z + SIZE / 2) / step)), i = a | 0, j = b | 0, f = a - i, g = b - j, q = (p, s) => land[(s * MAP + p) * 2 + c];
    return mix(mix(q(i, j), q(i + 1, j), f), mix(q(i, j + 1), q(i + 1, j + 1), f), g);
  };
  const touch = (x, z, R, fn) => { for (let j = Math.floor((z - R + SIZE / 2) / step); j <= (z + R + SIZE / 2) / step; j++) for (let i = Math.floor((x - R + SIZE / 2) / step); i <= (x + R + SIZE / 2) / step; i++) if (i >= 0 && j >= 0 && i < MAP && j < MAP) fn((j * MAP + i) * 2, Math.hypot(i * step - SIZE / 2 - x, j * step - SIZE / 2 - z)); };
  for (const p of places) {
    p.y = sample(p.x, p.z);
    touch(p.x, p.z, p.r * 2, (o, d) => { land[o] = mix(land[o], p.y, smooth(p.r * 1.9, p.r * 0.8, d)); land[o + 1] *= p.type === 'fire' ? smooth(3, 9, d) : mix(0.55, 1, smooth(p.r * 0.5, p.r, d)); });
  }
  // Worn paths from each place to its closest neighbours.
  const paths = [];
  for (const p of places) for (const q of places.filter(o => o !== p).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 2)) if (!paths.some(([a, b]) => a === q && b === p)) paths.push([p, q]);
  for (const [p, q] of paths) {
    const L = Math.hypot(q.x - p.x, q.z - p.z), nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L, bend = (r() - 0.5) * L * 0.3;
    for (let d = 0; d < L; d += 1.2) { const t = d / L, w = Math.sin(t * Math.PI) * bend + Math.sin(d * 0.07) * 2.5; touch(p.x + (q.x - p.x) * t + nx * w, p.z + (q.z - p.z) * t + nz * w, 3.2, (o, e) => { land[o + 1] *= smooth(0.8, 3.1, e); }); }
  }
  const height = (x, z) => sample(x, z), normalAt = (x, z, out) => out.set(height(x - 1, z) - height(x + 1, z), 2, height(x, z - 1) - height(x, z + 1)).normalize();

  // Things you cannot walk through.
  const grid = new Map(), key = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  const solid = (x, z, R) => { for (let i = Math.floor((x - R) / 8); i <= Math.floor((x + R) / 8); i++) for (let j = Math.floor((z - R) / 8); j <= Math.floor((z + R) / 8); j++) { const k = `${i},${j}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ x, z, r: R }); } };
  function push(pos, R) {
    for (let k = 0; k < 2; k++) for (const c of grid.get(key(pos.x, pos.z)) || []) { const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + R; if (d < m && d > 1e-4) { pos.x = c.x + dx / d * m; pos.z = c.z + dz / d * m; } }
    const lim = EDGE + 25; pos.x = Math.min(lim, Math.max(-lim, pos.x)); pos.z = Math.min(lim, Math.max(-lim, pos.z));
  }

  // Ground, in squares with less detail far away.
  const chunks = new Map(), n3 = new THREE.Vector3();
  function chunkGeometry(cx, cz, seg) {
    const pos = [], nor = [], uv = [], col = [], index = [], W = seg + 3;
    for (let j = -1; j <= seg + 1; j++) for (let i = -1; i <= seg + 1; i++) {
      const ii = Math.min(seg, Math.max(0, i)), jj = Math.min(seg, Math.max(0, j)), x = cx + ii / seg * CHUNK, z = cz + jj / seg * CHUNK, skirt = ii !== i || jj !== j;
      normalAt(x, z, n3); pos.push(x, height(x, z) - (skirt ? 3 : 0), z); nor.push(n3.x, n3.y, n3.z); uv.push(x / 3.2, z / 3.2);
      const g = sample(x, z, 1), t = noise(x / SIZE + 0.5, z / SIZE + 0.5, 60, 4), steep = smooth(0.92, 0.75, n3.y);
      col.push(mix(mix(1.15, 0.8, g), 0.9, steep) * (0.7 + t * 0.6), mix(mix(1.1, 0.82, g), 0.95, steep) * (0.7 + t * 0.6), mix(mix(1.08, 0.6, g), 1.05, steep) * (0.7 + t * 0.6));
      if (i <= seg && j <= seg) { const a = (j + 1) * W + i + 1; index.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    }
    const g = new THREE.BufferGeometry(); for (const [k, d, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(d, s)); g.setIndex(index); g.computeBoundingSphere(); return g;
  }
  function updateChunks(x, z, budget) {
    const reach = 420, c0 = Math.floor((x - reach + SIZE / 2) / CHUNK), c1 = Math.floor((x + reach + SIZE / 2) / CHUNK), d0 = Math.floor((z - reach + SIZE / 2) / CHUNK), d1 = Math.floor((z + reach + SIZE / 2) / CHUNK), N = SIZE / CHUNK, seen = new Set(), todo = [];
    for (let j = Math.max(0, d0); j <= Math.min(N - 1, d1); j++) for (let i = Math.max(0, c0); i <= Math.min(N - 1, c1); i++) {
      const cx = i * CHUNK - SIZE / 2, cz = j * CHUNK - SIZE / 2, d = Math.hypot(Math.max(cx - x, 0, x - cx - CHUNK), Math.max(cz - z, 0, z - cz - CHUNK)), seg = d < 40 ? 64 : d < 130 ? 32 : 16, k = i + ',' + j, c = chunks.get(k);
      seen.add(k); if (!c || c.seg !== seg) todo.push([d, k, cx, cz, seg]);
    }
    for (const [k, c] of chunks) if (!seen.has(k)) { group.remove(c); c.geometry.dispose(); chunks.delete(k); }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, k, cx, cz, seg] of todo.slice(0, budget)) {
      const g = chunkGeometry(cx, cz, seg), old = chunks.get(k);
      if (old) { old.geometry.dispose(); old.geometry = g; old.seg = seg; } else { const m = new THREE.Mesh(g, materials.ground); m.receiveShadow = true; m.seg = seg; chunks.set(k, m); group.add(m); }
    }
  }

  // Grass: one drawing that always stays around the player. The graphics card places every tuft.
  const landTexture = new THREE.DataTexture(land, MAP, MAP, THREE.RGFormat, THREE.FloatType); landTexture.needsUpdate = true;
  const time = { value: 0 }, eye = { value: new THREE.Vector3() }, trample = { value: new THREE.Vector3(0, 0, -1) };
  const meadows = [];
  function makeGrass(count, area, wide, tall, near) {
    const pos = [], tip = [], index = [], rows = near ? [[-1, 0, 0], [1, 0, 0], [-0.8, 0.42, 0.18], [0.8, 0.42, 0.18], [-0.5, 0.76, 0.55], [0.5, 0.76, 0.55], [0, 1, 1]] : [[-1, 0, 0], [1, 0, 0], [-0.75, 0.6, 0.35], [0.75, 0.6, 0.35], [0, 1, 1]];
    for (let k = 0; k < (near ? 6 : 4); k++) {
      const a = k * 2.4 + 0.4, lean = 0.1 + k * 0.045, c = Math.cos(a), s = Math.sin(a), ox = Math.sin(k * 2.4) * 0.11, oz = Math.cos(k * 5.1) * 0.11, h = [1, 0.8, 0.92, 0.62, 0.72, 0.5][k], b = pos.length / 3;
      for (const [w, y, l] of rows) { pos.push(ox + c * w * wide + s * l * lean * 1.6, y * h, oz + s * w * wide - c * l * lean * 1.6); tip.push(y); }
      for (const i of near ? [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6] : [0, 1, 2, 1, 3, 2, 2, 3, 4]) index.push(b + i);
    }
    const g = new THREE.InstancedBufferGeometry(), q = random(area * 7 | 0), s = new Float32Array(count * 4); for (let i = 0; i < s.length; i++) s[i] = q();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.setIndex(index); g.instanceCount = count;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { land: { value: landTexture }, time, eye, trample });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute float tip; attribute vec4 seed; uniform highp sampler2D land; uniform float time; uniform vec3 eye, trample; varying vec3 vGrass;
        vec2 landAt(vec2 p){ vec2 q=clamp((p+${(SIZE / 2).toFixed(1)})/${step.toFixed(4)},vec2(0.),vec2(${MAP - 2}.)); ivec2 i=ivec2(q); vec2 f=q-vec2(i);
          return mix(mix(texelFetch(land,i,0).rg,texelFetch(land,i+ivec2(1,0),0).rg,f.x),mix(texelFetch(land,i+ivec2(0,1),0).rg,texelFetch(land,i+ivec2(1,1),0).rg,f.x),f.y); }`)
        .replace('#include <begin_vertex>', `
        vec2 spot=eye.xz+${area.toFixed(1)}*(fract(seed.xy-eye.xz/${area.toFixed(1)})-.5); vec2 g=landAt(spot); float d=distance(spot,eye.xz);
        float keep=step(seed.z*.92+.04,g.y)*smoothstep(${(area * 0.5).toFixed(1)},${(area * 0.38).toFixed(1)},d)*${near ? '1.' : 'smoothstep(9.,16.,d)'};
        float a=seed.w*6.283, size=(.55+fract(seed.z*7.3)*.8)*keep; float cs=cos(a), sn=sin(a); vec3 p=position*vec3(1.,${tall.toFixed(2)},1.); p.xz=mat2(cs,sn,-sn,cs)*p.xz; p*=size;
        float gust=sin(spot.x*.11+spot.y*.07-time*1.5)*.5+sin(spot.x*.031-spot.y*.05-time*.7)*.6; float bend=(gust*.16+.12+sin(time*4.+seed.x*40.)*.025)*tip*tip*size;
        p.x+=bend; p.z+=bend*.6; p.y-=abs(bend)*.25; vec2 away=spot-trample.xy; float near1=smoothstep(.9,.1,length(away)); p.xz+=normalize(away+.001)*near1*.28*tip*size; p.y*=1.-near1*.55;
        vec3 transformed=vec3(spot.x+p.x,g.x+p.y-.02,spot.y+p.z);
        vGrass=mix(vec3(.022,.019,.012),mix(vec3(.150,.112,.058),vec3(.085,.095,.045),fract(seed.w*5.7)),tip*tip)*(.6+fract(seed.z*3.1)*.7);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrass;').replace('#include <color_fragment>', 'diffuseColor.rgb=vGrass;');
    };
    m.customProgramCacheKey = () => `grass${area}${near}`;
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = near; group.add(mesh); meadows.push([g, count]);
  }
  if (grass > 0) { makeGrass(Math.round(14500 * grass), 30, 0.008, 0.56, true); makeGrass(Math.round(26000 * grass), 125, 0.027, 0.66, false); }

  // Rocks and dead trees, grouped by area so hidden ones cost nothing.
  const free = (x, z, m) => places.every(p => Math.hypot(p.x - x, p.z - z) > p.r + m), o = new THREE.Object3D();
  const groves = [], NEAR = 34; // close trees and stones are drawn in full detail, far ones with fewer triangles
  function scatter(shapes, simple, material, count, spot) {
    const cells = new Map(), close = shapes.map(g => { const m = new THREE.InstancedMesh(g, material, 60); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m; });
    for (let i = 0; i < count; i++) {
      const x = (r() * 2 - 1) * (EDGE + 30), z = (r() * 2 - 1) * (EDGE + 30), s = spot(x, z); if (!s) continue;
      o.position.set(x, height(x, z) + s.y, z); o.rotation.set(s.tilt * (r() - 0.5), r() * 6.28, s.tilt * (r() - 0.5)); o.scale.set(s.size * (0.85 + r() * 0.3), s.size * (0.8 + r() * 0.4), s.size * (0.85 + r() * 0.3)); o.updateMatrix();
      const k = `${Math.floor(x / 128)},${Math.floor(z / 128)},${r() * shapes.length | 0}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o.matrix.clone()); if (s.solid) solid(x, z, s.solid);
    }
    for (const [k, list] of cells) { const n = +k.split(',')[2], m = new THREE.InstancedMesh(simple[n], material, list.length); list.forEach((t, i) => m.setMatrixAt(i, t)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.near = 330; m.list = list; m.close = close[n]; m.split = false; group.add(m); far.push(m); groves.push(m); }
  }
  const far = [];
  scatter([1, 2, 3, 4].map(i => P.rock(seed + i)), [1, 2, 3, 4].map(i => P.rock(seed + i, 3)), materials.stone, 1500, (x, z) => { if (noise(x / SIZE + 0.5, z / SIZE + 0.1, 20, 3) < 0.42 || !free(x, z, 2)) return null; const size = 0.25 + r() ** 4 * 3.4; return { size, y: -size * 0.18, tilt: 0.5, solid: size > 0.55 ? size * 0.82 : 0 }; });
  scatter([1, 2, 3, 4].map(i => P.deadTree(seed + i * 5)), [1, 2, 3, 4].map(i => P.deadTree(seed + i * 5, true)), materials.bark, 900, (x, z) => { if (noise(x / SIZE + 0.2, z / SIZE + 0.8, 14, 3) < 0.5 || !free(x, z, 3)) return null; return { size: 0.8 + r() * 0.7, y: 0, tilt: 0.16, solid: 0.42 }; });

  // Places to discover.
  const fires = [], farStone = farFog(materials.stone, 0.42), farBone = farFog(materials.bone, 0.5);
  const add = (p, g, material, landmark) => { const m = new THREE.Mesh(g, material); m.position.set(p.x, p.y, p.z); m.castShadow = m.receiveShadow = true; m.near = landmark ? 900 : 330; group.add(m); far.push(m); return m; };
  for (const p of places) {
    const q = random(p.x * 31 + p.z * 17 + 9 | 0), list = [], at = (gs, x, z, ry = 0, rz = 0, y = 0) => { for (const g of gs) list.push(P.put(g, x, y + height(p.x + x, p.z + z) - p.y, z, ry, 0, rz)); };
    const block = (x, z, R) => solid(p.x + x, p.z + z, R), turn = q() * 6.28;
    const line = (x, z, a, len) => { for (let d = -len / 2 + 0.35; d <= len / 2 - 0.35; d += 0.6) block(x + Math.cos(a) * d, z - Math.sin(a) * d, 0.42); };
    if (p.type === 'fire') {
      for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28; const g = P.rock(i + 60, 3); g.scale(0.17, 0.15, 0.17); at([g], Math.cos(a) * 0.72, Math.sin(a) * 0.72, q() * 6); }
      for (let i = 0; i < 3; i++) { const a = turn + i * 1.9, s = P.block(1.7, 0.42, 0.55, q).toNonIndexed(); at([s], Math.cos(a) * 2.7, Math.sin(a) * 2.7, -a + Math.PI / 2 + (q() - 0.5) * 0.4); block(Math.cos(a) * 2.7, Math.sin(a) * 2.7, 0.75); }
      block(0, 0, 0.75); fires.push({ x: p.x, y: p.y + 0.1, z: p.z, place: p });
    } else if (p.type === 'ruin') {
      const n = 5 + (q() * 3 | 0);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) { if (q() < 0.2) continue; const x = s * 5.2, z = (i - n / 2) * 4.2, broken = q() < 0.72; at(P.column(q, broken ? 1.2 + q() * 4 : 6, broken), x, z); block(x, z, 0.72); }
      const w = n * 4.2 + 3, wave = q() * 9; at(P.wall(q, 13, t => 4.6 * (0.45 + 0.55 * Math.sin(t * 5 + wave) ** 2)), 0, -w / 2 - 2.5); line(0, -w / 2 - 2.5, 0, 13);
      at(P.wall(q, 9, t => 3.4 * (1 - t) + 0.3), -9.5, -w / 2 + 3, Math.PI / 2); line(-9.5, -w / 2 + 3, Math.PI / 2, 9);
      at(P.arch(q), 0, w / 2 + 1); block(-1.7, w / 2 + 1, 0.7); block(1.7, w / 2 + 1, 0.7);
      for (let i = 0; i < 16; i++) at([P.block(0.5 + q() * 0.6, 0.35 + q() * 0.2, 0.5, q)], (q() - 0.5) * 24, (q() - 0.5) * 28, q() * 6, (q() - 0.5) * 0.7, -0.08);
    } else if (p.type === 'graves') {
      for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) { if (q() < 0.32) continue; const gx = x * 3.1 + (q() - 0.5) * 1.2, gz = z * 3.6 + (q() - 0.5) * 1.2; at(P.grave(q), gx, gz, (q() - 0.5) * 0.5, (q() - 0.5) * 0.3); block(gx, gz, 0.33); }
      at(P.arch(q, 3, 2.6), 0, 18.5); block(-1.5, 18.5, 0.6); block(1.5, 18.5, 0.6);
      for (const s of [-1, 1]) { at(P.wall(q, 13, t => 1.3 + Math.sin(t * 9) * 0.5), s * 8.6, 18.5); line(s * 8.6, 18.5, 0, 12.6); }
    } else if (p.type === 'stones') {
      for (let i = 0; i < 12; i++) { if (q() < 0.12) continue; const a = i / 12 * 6.28, h = 2.6 + q() * 2.2, fell = q() < 0.18; at([P.block(1.1 + q() * 0.4, h, 0.7, q)], Math.cos(a) * 10, Math.sin(a) * 10, -a + Math.PI / 2, fell ? 1.4 : (q() - 0.5) * 0.18, -0.3); block(Math.cos(a) * 10, Math.sin(a) * 10, 0.75); }
      at([P.block(3, 0.8, 1.7, q)], 0, 0, turn); block(-0.7 * Math.cos(turn), 0.7 * Math.sin(turn), 0.95); block(0.7 * Math.cos(turn), -0.7 * Math.sin(turn), 0.95);
    } else if (p.type === 'tower') {
      at(P.tower(q), 0, 0); for (let a = 0; a < 6.28; a += 0.11) block(Math.sin(a) * 6.4, Math.cos(a) * 6.4, 0.6);
      for (let i = 0; i < 22; i++) { const a = q() * 6.28, d = 8.5 + q() * 8; at([P.block(1 + q() * 0.7, 0.9, 1, q)], Math.sin(a) * d, Math.cos(a) * d, q() * 6, (q() - 0.5) * 0.9, -0.2); block(Math.sin(a) * d, Math.cos(a) * d, 0.65); }
    } else if (p.type === 'ribs') {
      const m = add(p, P.ribs(q), farBone, true); m.rotation.y = turn;
      for (let d = -12; d <= 12; d += 1) block(Math.sin(turn) * d, Math.cos(turn) * d, 0.75);
    } else if (p.type === 'sword' && sword) {
      const g = sword(farFog); g.position.set(p.x, p.y + 15.5, p.z); g.scale.setScalar(19); g.rotation.set(Math.PI + 0.13, turn, 0.1); g.near = 900; group.add(g); far.push(g); block(0, 0, 0.9);
      for (let i = 0; i < 12; i++) { const a = q() * 6.28, d = 1.6 + q() * 3; const g2 = P.rock(i + 90, 5); g2.scale(0.7, 0.7, 0.7); at([g2], Math.cos(a) * d, Math.sin(a) * d, q() * 6); block(Math.cos(a) * d, Math.sin(a) * d, 0.6); }
    } else if (p.type === 'battle' && sword) {
      const blades = Array.from({ length: 34 }, () => { const a = q() * 6.28, d = q() ** 0.6 * p.r, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; o.position.set(x, height(x, z) + 0.55 + q() * 0.2, z); o.rotation.set(Math.PI + (q() - 0.5) * 0.9, q() * 6.28, (q() - 0.5) * 0.9); o.scale.setScalar(1); o.updateMatrix(); return o.matrix.clone(); });
      sword(null, blades).forEach(m => { m.near = 200; group.add(m); far.push(m); });
    }
    if (list.length) add(p, P.join(list.map(g => { const k = g.index ? g.toNonIndexed() : g; k.deleteAttribute('uv'); return k; })), p.type === 'tower' ? farStone : materials.stone, p.type === 'tower');
  }

  const last = new THREE.Vector3(1e9, 0, 0); let reach = 1;
  function sortGroves(at) {
    if (Math.hypot(at.x - last.x, at.z - last.z) < 3) return; last.copy(at); for (const m of groves) m.close.count = 0;
    for (const m of groves) {
      const c = m.boundingSphere, touch = Math.hypot(c.center.x - at.x, c.center.z - at.z) < c.radius + NEAR; if (!touch && !m.split) continue; let n = 0;
      for (const t of m.list) { const e = t.elements; if (touch && m.close.count < 60 && Math.hypot(e[12] - at.x, e[14] - at.z) < NEAR) m.close.setMatrixAt(m.close.count++, t); else m.setMatrixAt(n++, t); }
      m.count = n; m.split = touch; m.instanceMatrix.needsUpdate = m.close.instanceMatrix.needsUpdate = true;
    }
  }
  function update(dt, camera, feet) {
    time.value += dt; eye.value.copy(camera.position); if (feet) trample.value.set(feet.x, feet.z, 0);
    updateChunks(camera.position.x, camera.position.z, 2); sortGroves(camera.position);
    for (const m of far) { const c = m.isInstancedMesh ? m.boundingSphere.center : m.position; m.visible = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) < m.near * (m.near > 500 ? 1 : reach) + (m.isInstancedMesh ? 90 : 0); }
  }
  updateChunks(0, 0, 999);
  return { group, places, fires, paths, height, normalAt, solid, push, update, materials, time, prepare: (x, z) => updateChunks(x, z, 999), growth: (k, see = 1) => { reach = see; for (const [g, n] of meadows) g.instanceCount = Math.round(n * k); } };
}

// Sky, moon, clouds, fog and light.
export function createSky(renderer, scene) {
  scene.fog = new THREE.FogExp2(FOG, 0.0092);
  const time = { value: 0 };
  const dome = (env) => new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { time, moon: { value: MOON }, fogColor: { value: FOG } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
    fragmentShader: `varying vec3 d;uniform float time;uniform vec3 moon,fogColor;
      float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float s=0.,w=.5;for(int i=0;i<5;i++){s+=n2(p)*w;p=p*2.03+17.;w*=.5;}return s;}
      void main(){vec3 n=normalize(d);float up=max(n.y,0.),m=max(0.,dot(n,moon));vec3 c=mix(vec3(.014,.022,.036),vec3(.004,.0065,.013),smoothstep(0.,.6,up));
        vec2 q=n.xz/(up+.16);vec2 sp=n.xz/(n.y+.4)*150.,cell=floor(sp);float pick=h2(cell);vec2 mid=vec2(h2(cell+3.7),h2(cell+9.1))*.5+.25;float star=step(.9962,pick)*smoothstep(.17,.0,length(fract(sp)-mid));c+=star*smoothstep(.12,.5,up)*vec3(.42,.5,.62)*(.35+h2(cell+21.));
        float disc=smoothstep(.99935,.99955,m);c+=disc*vec3(1.5,1.65,1.8)*(.72+.28*fbm(n.xy*60.));c+=vec3(.30,.40,.55)*(pow(m,9.)*.07+pow(m,70.)*.18+pow(m,900.)*.4);
        float a=fbm(q*1.25+vec2(time*.006,time*.003)),b=fbm(q*2.7-vec2(time*.004,0.)+a*1.4),cl=smoothstep(.42,.78,a*.65+b*.45);
        vec3 cc=vec3(.012,.018,.029)+vec3(.16,.21,.29)*pow(m,5.)*(1.-cl*.65)+vec3(.02,.027,.04)*(1.-cl);c=mix(c,cc,cl*.88);
        c=mix(c,fogColor,exp(-max(up-.07,0.)*9.)*${env ? '.4' : '1.'}); if(n.y<0.)c=${env ? 'vec3(.012,.011,.010)' : 'fogColor'};
        gl_FragColor=vec4(c${env ? '*5.+vec3(.12,.16,.22)*exp(-abs(n.y)*6.)+vec3(.9,1.1,1.4)*pow(m,24.)' : ''},1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  const env = new THREE.Scene(); env.add(dome(true)); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.01, 1, 2000).texture; scene.environmentIntensity = 1; pm.dispose();
  const sky = dome(false); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
  const moon = new THREE.DirectionalLight(0xa8c6ff, 2.7), box = 34; moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -box, right: box, top: box, bottom: -box, near: 1, far: 220 }); moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.03; scene.add(moon, moon.target);
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), MOON).normalize(), upward = new THREE.Vector3().crossVectors(MOON, right), focus = new THREE.Vector3();
  return { sky, moon, update(dt, camera) {
    time.value += dt; sky.position.copy(camera.position);
    camera.getWorldDirection(focus).setY(0).normalize().multiplyScalar(14).add(camera.position);
    const s = box * 2 / 2048, a = Math.round(focus.dot(right) / s) * s, b = Math.round(focus.dot(upward) / s) * s, c = focus.dot(MOON); // whole shadow pixels, so edges never crawl
    moon.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(upward, b).addScaledVector(MOON, c); moon.position.copy(moon.target.position).addScaledVector(MOON, 110);
  } };
}
