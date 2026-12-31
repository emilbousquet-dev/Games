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
    const [r, g, b, rough, metal] = paint(H[i / 4], x / size, y / size);
    color.set([clamp(r) * 255, clamp(g) * 255, clamp(b) * 255, 255], i); orm.set([255, clamp(rough) * 255, clamp(metal) * 255, 255], i);
  }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: tex(color, true), normalMap: tex(normal), orm: tex(orm) };
}

const material = (s, repeat, extra = {}) => {
  for (const t of [s.map, s.normalMap, s.orm]) t.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, metalnessMap: s.orm, roughness: 1, metalness: 1, vertexColors: true, side: THREE.DoubleSide, ...extra });
};

function steelSurface({ size = 512, seed = 3, rust = 0.5, tone = [0.47, 0.49, 0.52], scratches = 260, polish = 0 }) {
  const n = tileNoise(seed), r = random(seed + 9), cuts = new Float32Array(size * size);
  for (let k = 0; k < scratches; k++) {
    let x = r() * size, y = r() * size; const a = r() * 6.28, len = 10 + r() * 90, deep = 0.2 + r() * 0.8;
    for (let i = 0; i < len; i++) { x += Math.cos(a); y += Math.sin(a); cuts[((y | 0) % size + size) % size * size + ((x | 0) % size + size) % size] = deep * Math.sin(i / len * Math.PI); }
  }
  const cut = (u, v) => cuts[Math.round(v * size) * size + Math.round(u * size)] || 0;
  const eaten = (u, v) => smooth(0.62 - rust * 0.16, 0.74 - rust * 0.1, n(u, v, 5, 6)) * smooth(0.3, 0.6, n(u + 0.5, v, 24, 3));
  return surface(size, 5, (u, v) => n(u, v, 6, 2) * 1.6 + n(u, v, 40, 3) * 0.12 - cut(u, v) * 0.1 - eaten(u, v) * 0.22 * n(u, v, 90, 2), (h, u, v) => {
    const e = eaten(u, v), c = cut(u, v), d = 0.72 + n(u, v + 0.3, 7, 5) * 0.5, q = n(u, v, 60, 2);
    const o = [0.2 + q * 0.12, 0.145 + q * 0.075, 0.105 + q * 0.04];
    return [...tone.map((t, i) => mix(t * d + c * 0.14, o[i], e)), mix(0.34 - polish + n(u + 0.2, v, 12, 4) * 0.3 - c * 0.1, 0.92, e), mix(1, 0.25, e)];
  });
}

export function armorMaterials({ cloth = [0.36, 0.03, 0.03], tone = [0.42, 0.235, 0.225], eyes = 0xff4a1a } = {}) {
  const a = tileNoise(11), b = tileNoise(29);
  const ring = (x, y) => { const d = Math.hypot(x, y); return Math.max(0, 1 - ((d - 0.34) / 0.13) ** 2); };
  const mail = (u, v) => { const x = u * 8, y = v * 8, f = t => t - Math.floor(t) - 0.5; return Math.max(ring(f(x), f(y)), 0.85 * ring(f(x + 0.5), f(y + 0.5))); };
  return {
    steel: material(steelSurface({ rust: 0.12, tone }), 2.4),
    blade: material(steelSurface({ seed: 17, rust: 0.12, tone: [0.72, 0.74, 0.77], scratches: 150, polish: 0.12 }), 1.6),
    gold: material(steelSurface({ size: 256, seed: 41, rust: 0.3, tone: [0.6, 0.43, 0.2], scratches: 80 }), 3),
    mail: material(surface(256, 2.2, (u, v) => mail(u, v), h => [0.06 + h * 0.3, 0.06 + h * 0.31, 0.065 + h * 0.33, 0.75 - h * 0.35, h > 0.25 ? 1 : 0.2]), 34),
    leather: material(surface(256, 3, (u, v) => a(u, v, 14, 4) * 0.7 + Math.abs(a(u, v, 9, 3) - 0.5), (h, u, v) => { const d = 0.6 + a(u, v, 5, 4) * 0.8; return [0.115 * d, 0.075 * d, 0.05 * d, 0.62 + h * 0.2, 0]; }), 4),
    cloth: material(surface(512, 1.6, (u, v) => (Math.sin(u * 804) * Math.sin(v * 804)) * 0.3 + b(u, v, 10, 5) * 0.8, (h, u, v) => { const d = 0.45 + b(u, v, 4, 6) * 0.9; return [...cloth.map(c => c * d), 0.95, 0]; }), 2.2),
    dark: new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }),
    eyes: new THREE.MeshBasicMaterial({ color: new THREE.Color(eyes).multiplyScalar(4), toneMapped: true }),
  };
}
