// Materials made from maths: steel with dents, scratches and rust, chainmail, leather, cloth.
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function random(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }; }

// Noise that repeats perfectly, so the edges of a tile never show.
export function tileNoise(seed) {
  const r = random(seed), N = 256, g = Float32Array.from({ length: N * N }, r);
  const at = (x, y, p) => g[((y % p + p) % p) * N + ((x % p + p) % p)];
  const one = (u, v, p) => {
    const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h);
    return mix(mix(at(i, j, p), at(i + 1, j, p), a), mix(at(i, j + 1, p), at(i + 1, j + 1, p), a), b);
  };
  return (u, v, period, octaves = 4) => { let s = 0, w = 0.5, t = 0; for (let k = 0, p = period; k < octaves && p <= N; k++, p *= 2, w /= 2) { s += one(u + k * 0.37, v + k * 0.71, p) * w; t += w; } return s / t; };
}

// height(u, v) makes the bumps. paint(h, u, v) returns [r, g, b, roughness, metalness].
export function surface(size, bumps, height, paint) {
  const H = new Float32Array(size * size), color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4), orm = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = height(x / size, y / size);
  const h = (x, y) => H[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, dx = (h(x - 1, y) - h(x + 1, y)) * bumps, dy = (h(x, y - 1) - h(x, y + 1)) * bumps, l = Math.hypot(dx, dy, 1);
    normal.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], i);
    const [r, g, b, rough, metal, spot = 1] = paint(H[i / 4], x / size, y / size);
    color.set([clamp(r) * 255, clamp(g) * 255, clamp(b) * 255, 255], i); orm.set([clamp(spot) * 255, clamp(rough) * 255, clamp(metal) * 255, 255], i);
  }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: tex(color, true), normalMap: tex(normal), orm: tex(orm) };
}

function steelSurface({ size = 1024, seed = 3, rust = 0.5, scratches = 420, polish = 0, brushed = 0 }) {
  const n = tileNoise(seed), r = random(seed + 9), cuts = new Float32Array(size * size);
  for (let k = 0; k < scratches; k++) {
    let x = r() * size, y = r() * size; const a = brushed && r() < 0.8 ? 1.57 + (r() - 0.5) * 0.16 : r() * 6.28, len = (10 + r() * r() * 170) * size / 1024, deep = 0.15 + r() * 0.85;
    for (let i = 0; i < len; i++) { x += Math.cos(a); y += Math.sin(a); cuts[((y | 0) % size + size) % size * size + ((x | 0) % size + size) % size] = deep * Math.sin(i / len * Math.PI); }
  }
  // Every noise is drawn once and used by both the bumps and the colours.
  const N = size * size, dents = new Float32Array(N), worn = new Float32Array(N), eaten = new Float32Array(N), fine = new Float32Array(N);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = x / size, v = y / size; dents[i] = n(u, v, 9, 2); worn[i] = n(u, v + 0.3, 7, 5); fine[i] = n(u + 0.2, v, 60, 2);
    eaten[i] = smooth(0.62 - rust * 0.16, 0.74 - rust * 0.1, n(u, v, 5, 5)) * smooth(0.3, 0.6, n(u + 0.5, v, 24, 3));
  }
  const at = (u, v) => Math.round(v * size) * size + Math.round(u * size);
  return surface(size, 6, (u, v) => { const i = at(u, v); return dents[i] * 1.5 + fine[i] * 0.1 - cuts[i] * 0.09 - eaten[i] * 0.3 * fine[i]; }, (h, u, v) => {
    const i = at(u, v), e = eaten[i], c = cuts[i], d = 0.62 + worn[i] * 0.7, q = fine[i], o = [0.21 + q * 0.12, 0.135 + q * 0.07, 0.09 + q * 0.04];
    return [...o.map(k => mix(0.62 * d + c * 0.16, k, e)), mix(0.27 - polish + worn[i] * 0.3 - c * 0.08 + q * 0.06, 0.92, e), mix(1, 0.2, e), clamp(worn[i] * 0.75 + q * 0.35)];
  });
}

// Every material gets old in the same way: metal is rubbed bright on the edges, gaps are dark and dirty, boots are muddy.
// wear = (how close to an edge, how much light gets in, how sharp the ridge is, height above the ground)
function aged(m, { tint = null, paint = null, metal = true, mud = 0.8, lining = false } = {}) {
  const col = c => new THREE.Color(...c);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTint: { value: col(tint || [1, 1, 1]) }, uPaint: { value: col(paint || [0, 0, 0]) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 wear; varying vec4 vWear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear=wear;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vWear; uniform vec3 uTint,uPaint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float spot=texture2D(roughnessMap,vRoughnessMapUv*.43).r, rub=max(vWear.x*.9,vWear.z), sky=smoothstep(.06,.9,vWear.y), bare=1.;
        diffuseColor.rgb*=uTint;
        ${paint ? 'bare=smoothstep(.6,.7,rub*.62+spot*.52); float lum=dot(diffuseColor.rgb,vec3(.6)); diffuseColor.rgb=mix(uPaint*(.45+lum*1.3),diffuseColor.rgb*1.25,bare);' : ''}
        ${metal ? 'diffuseColor.rgb*=.78+.75*rub*rub;' : ''}
        diffuseColor.rgb*=mix(vec3(.24,.20,.16),vec3(1.),sky);
        float muddy=smoothstep(.27,.03,vWear.w+(spot-.5)*.2)*${mud.toFixed(2)}; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.040,.030,.021),muddy);${lining ? ' if(gl_FrontFacing) diffuseColor.rgb=vec3(.012,.010,.011)*(.6+spot);' : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${paint ? 'roughnessFactor=mix(roughnessFactor*.75+.2,roughnessFactor,bare); metalnessFactor=mix(.35,metalnessFactor,bare);' : ''}
        ${metal ? 'roughnessFactor=clamp(roughnessFactor-.12*rub+.25*(1.-sky),.08,1.);' : ''} roughnessFactor=mix(roughnessFactor,.95,muddy); metalnessFactor*=1.-muddy;`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse*=sky; reflectedLight.indirectSpecular*=sky*sky; reflectedLight.directDiffuse*=mix(.4,1.,sky); reflectedLight.directSpecular*=mix(.2,1.,sky);`);
  };
  m.customProgramCacheKey = () => `aged${!!paint}${metal}${mud}${lining}`; return m;
}

let shared;
function textures() {
  if (shared) return shared;
  const a = tileNoise(11), b = tileNoise(29), c = tileNoise(47);
  const ring = (x, y) => { const d = Math.hypot(x, y); return Math.max(0, 1 - ((d - 0.34) / 0.13) ** 2); }, crack = (n, u, v, p, w) => 1 - smooth(0, w, Math.abs(n(u, v, p, 4) - 0.5));
  const mail = (u, v) => { const x = u * 8, y = v * 8, f = t => t - Math.floor(t) - 0.5; return Math.max(ring(f(x), f(y)), 0.85 * ring(f(x + 0.5), f(y + 0.5))); };
  const weave = (u, v, n) => Math.sin(u * 6.2832 * n) * Math.sin(v * 6.2832 * n);
  return shared = {
    steel: steelSurface({ rust: 0.1 }), blade: steelSurface({ size: 512, seed: 17, rust: 0.02, scratches: 260, polish: 0.12, brushed: 1 }), gold: steelSurface({ size: 512, seed: 41, rust: 0.12, scratches: 120 }), rusty: steelSurface({ size: 512, seed: 53, rust: 0.95, scratches: 160 }),
    mail: surface(256, 2.4, (u, v) => mail(u, v), h => [0.05 + h * 0.42, 0.05 + h * 0.43, 0.055 + h * 0.45, 0.72 - h * 0.38, h > 0.25 ? 1 : 0.2, 0.5]),
    leather: surface(512, 4, (u, v) => a(u, v, 26, 4) * 0.7 + Math.abs(a(u, v, 15, 3) - 0.5) * 1.1, (h, u, v) => { const d = 0.5 + a(u, v, 5, 5) * 0.95; return [0.16 * d, 0.098 * d, 0.06 * d, 0.5 + h * 0.3, 0, a(u, v, 9, 3)]; }),
    cloth: surface(512, 2.2, (u, v) => weave(u, v, 128) * 0.28 + b(u, v, 8, 5) * 1.3, (h, u, v) => { const d = 0.4 + b(u, v, 4, 6) * 1.0 + weave(u, v, 128) * 0.08; return [d * 0.8, d * 0.8, d * 0.8, 0.94, 0, b(u, v, 9, 3)]; }),
    skin: surface(512, 3.2, (u, v) => a(u, v, 60, 3) * 0.4 + c(u, v, 12, 4) * 0.9 + crack(c, u, v, 9, 0.03) * 0.22, (h, u, v) => {
      const vein = crack(c, u, v, 9, 0.035), rot = smooth(0.55, 0.72, b(u, v, 7, 5)), d = 0.6 + a(u, v, 6, 5) * 0.75;
      return [mix(mix(0.36, 0.16, vein * 0.7), 0.17, rot) * d, mix(mix(0.345, 0.15, vein * 0.7), 0.12, rot) * d, mix(mix(0.30, 0.17, vein * 0.7), 0.105, rot) * d, 0.46 + a(u, v, 30, 3) * 0.3 - rot * 0.1, 0, b(u, v, 9, 3)]; }),
    bone: surface(256, 3, (u, v) => a(u, v, 14, 4) + crack(b, u, v, 8, 0.04) * -0.15, (h, u, v) => { const d = 0.5 + a(u, v, 5, 5) * 0.75; return [0.46 * d, 0.40 * d, 0.29 * d, 0.55, 0, 0.5]; }),
    fur: surface(256, 2, (u, v) => b(u * 1, v * 0.0625, 128, 1), (h, u, v) => { const d = 0.5 + b(u, v * 0.0625, 128, 1) * 0.7; return [0.105 * d, 0.082 * d, 0.062 * d, 0.9, 0, 0.5]; }),
    wood: surface(256, 3, (u, v) => b(u, v * 0.0625, 64, 2) + a(u, v, 10, 3) * 0.3, (h, u, v) => { const d = 0.4 + b(u, v * 0.0625, 64, 2) * 0.8; return [0.17 * d, 0.115 * d, 0.07 * d, 0.7, 0, 0.5]; }),
  };
}

// One set of materials for one look. All looks share the same pictures, only the colours change.
export function armorMaterials({ paint = [0.105, 0.0065, 0.006], steel = [0.72, 0.69, 0.7], gold = [1.05, 0.62, 0.24], blade = [1.1, 1.12, 1.16], cloth = [0.16, 0.010, 0.010], wool = [0.05, 0.043, 0.038], skin = [1, 1, 1], eyes = 0xff4a1a, rusty = false } = {}) {
  const t = textures(), iron = rusty ? t.rusty : t.steel, tiled = (s, repeat) => { const o = {}; for (const k of ['map', 'normalMap', 'orm']) { const c = o[k] = s[k].clone(); c.repeat.set(repeat, repeat); c.needsUpdate = true; } return o; };
  const make = (s, repeat, o, extra = {}) => { const q = tiled(s, repeat); return aged(new THREE.MeshStandardMaterial({ map: q.map, normalMap: q.normalMap, roughnessMap: q.orm, metalnessMap: q.orm, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMapIntensity: o.metal === false ? 1.1 : 1.7, ...extra }), o); };
  return {
    steel: make(iron, 2.2, { tint: steel }), paint: make(t.steel, 2.2, { tint: [0.95, 0.93, 0.95], paint }), gold: make(t.gold, 4, { tint: gold }), blade: make(rusty ? t.rusty : t.blade, 2, { tint: blade, mud: 0 }, { envMapIntensity: 4.5, metalness: 0.6 }),
    mail: make(t.mail, 36, { tint: [0.9, 0.9, 0.95] }), leather: make(t.leather, 5, { metal: false }), cloth: make(t.cloth, 2, { tint: cloth, metal: false, lining: true }), wool: make(t.cloth, 5, { tint: wool, metal: false }),
    skin: make(t.skin, 1.3, { tint: skin, metal: false, mud: 0.6 }), bone: make(t.bone, 3, { metal: false }), fur: make(t.fur, 1, { metal: false }), wood: make(t.wood, 4, { metal: false, mud: 0 }),
    dark: new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }), eyes: new THREE.MeshBasicMaterial({ color: new THREE.Color(eyes).multiplyScalar(4) }),
  };
}
