// Shapes for the world: rocks, dead trees, stone blocks, bones.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { random, tileNoise } from './textures.js';

const noise = tileNoise(301);
const lumps = (x, y, z, f) => (noise(x * f + 0.13, y * f + 0.57, 8, 4) + noise(y * f + 0.31, z * f + 0.77, 8, 4) + noise(z * f + 0.91, x * f + 0.05, 8, 4)) / 3 - 0.5;

// Stretches a texture over any shape from the side each triangle faces.
export function boxUV(source, scale = 0.5) {
  const g = source.index ? source.toNonIndexed() : source, p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z), [u, v] = x > y && x > z ? ['z', 'y'] : y > z ? ['x', 'z'] : ['x', 'y'];
    for (let k = 0; k < 3; k++) { a.fromBufferAttribute(p, i + k); uv[(i + k) * 2] = a[u] * scale; uv[(i + k) * 2 + 1] = a[v] * scale; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const welded = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-4); };

// A boulder: a ball cut flat by random planes, then roughened.
export function rock(seed, detail = 8) {
  const r = random(seed), g = welded(new THREE.IcosahedronGeometry(1, detail)), p = g.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: 11 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.62 + r() * 0.36]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let far = 1.05;
    for (const [n, d] of cuts) { const k = v.dot(n); if (k > 0.01) far = Math.min(far, d / k); }
    far *= 1 + lumps(v.x, v.y, v.z, 0.16) * 0.22 + lumps(v.z, v.x, v.y, 0.7) * 0.06;
    p.setXYZ(i, v.x * far, v.y * far * 0.78, v.z * far);
  }
  g.computeVertexNormals(); return boxUV(g, 0.45);
}

// A worn stone block with chipped edges. The origin is the middle of the bottom.
export function block(w, h, d, r) {
  const g = welded(new THREE.BoxGeometry(w, h, d, 3, 2, 3)), p = g.attributes.position, s = r() * 50;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), edges = (Math.abs(x) > w * 0.49) + (Math.abs(y) > h * 0.49) + (Math.abs(z) > d * 0.49), chip = edges > 1 ? 0.02 + 0.05 * noise(x + s, y + z, 32, 2) : 0;
    const k = lumps(x + s, y, z, 0.3) * 0.05;
    p.setXYZ(i, x - Math.sign(x) * chip + k, y - Math.sign(y) * chip * 0.8 + k + h / 2, z - Math.sign(z) * chip + k);
  }
  g.computeVertexNormals(); return g;
}

const put = (g, x, y, z, ry = 0, rx = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
export const join = (list, scale) => boxUV(mergeGeometries(list), scale);

export function column(r, height, broken = true) {
  const out = [put(block(1.5, 0.35, 1.5, r), 0, 0, 0), put(block(1.25, 0.25, 1.25, r), 0, 0.33, 0)]; let y = 0.55;
  while (y < height) {
    const h = 0.75 + r() * 0.35, last = y + h >= height, g = welded(new THREE.CylinderGeometry(0.44, 0.46, h, 22, 4)), p = g.attributes.position, s = r() * 9, tilt = r() * 6.28;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), R = Math.hypot(x, z), rim = Math.abs(yy) > h * 0.45 ? 0.965 : 1;
      const k = (R > 0.1 ? 1 - 0.045 * Math.max(0, Math.cos(a * 11)) : 1) * rim * (1 + lumps(x + s, yy, z, 0.35) * 0.1);
      p.setXYZ(i, x * k, yy + h / 2 + (last && broken && yy > 0 ? (Math.cos(a - tilt) * R - 0.25) * 1.1 + lumps(x, s, z, 0.9) * 0.5 : 0), z * k);
    }
    g.computeVertexNormals(); out.push(put(g, (r() - 0.5) * 0.04, y, (r() - 0.5) * 0.04, r() * 6)); y += h;
  }
  if (!broken) out.push(put(block(1.3, 0.4, 1.3, r), 0, y - 0.05, 0));
  return out;
}

// height(t) says how tall the wall still is along its length. holes(t, y) leaves windows open.
export function wall(r, length, height, holes = () => false) {
  const out = [], H = 0.46, D = 0.62;
  for (let row = 0; row * H < 9; row++) for (let x = row % 2 ? -0.45 : 0; x < length;) {
    const w = 0.7 + r() * 0.5, mid = (x + w / 2) / length;
    if (row * H < height(Math.min(1, Math.max(0, mid))) - r() * 0.35 && !holes(mid * length, row * H)) out.push(put(block(w - 0.015, H - 0.012, D + r() * 0.07, r), x + w / 2 - length / 2, row * H - 0.15, (r() - 0.5) * 0.05, (r() - 0.5) * 0.02));
    x += w;
  }
  return out;
}

export function arch(r, width = 3.4, height = 4) {
  const out = [];
  for (const s of [-1, 1]) for (let y = 0; y < height - 0.1; y += 0.55) out.push(put(block(0.9, 0.54, 0.95, r), s * width / 2, y - 0.1, 0, (r() - 0.5) * 0.05));
  const n = 11, R = width / 2 + 0.05;
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; out.push(put(put(block(0.62, 0.85, 0.95, r), 0, -0.42, 0), Math.cos(a) * R, height + Math.sin(a) * R, 0, 0, 0, a - Math.PI / 2)); }
  return out;
}

export function grave(r) {
  const h = 0.7 + r() * 0.6, w = 0.45 + r() * 0.25;
  if (r() < 0.3) return [put(block(0.2, h * 1.5, 0.18, r), 0, -0.2, 0), put(block(w * 1.7, 0.2, 0.18, r), 0, h * 0.85, 0)];
  const g = block(w, h, 0.17, r), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h; if (y > 0.7) p.setX(i, p.getX(i) * (1 - (y - 0.7) * 1.4)); }
  g.computeVertexNormals(); return [put(g, 0, -0.12, 0)];
}

// A tube that follows points: branches, trunks and giant ribs.
export function tube(points, radii, sides, rough = 0) {
  const pos = [], uv = [], index = [], n = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Vector3(); let along = 0;
  n.set(1, 0, 0);
  points.forEach((p, i) => {
    t.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]).normalize(); n.addScaledVector(t, -n.dot(t)); if (n.lengthSq() < 1e-4) n.set(0, 0, 1).addScaledVector(t, -t.z); n.normalize(); b.crossVectors(t, n);
    if (i) along += p.distanceTo(points[i - 1]);
    for (let k = 0; k <= sides; k++) { const a = k / sides * Math.PI * 2, r = radii[i] * (1 + rough * (noise((k % sides) / sides, along * 0.12, 8, 3) - 0.5)); q.copy(p).addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r); pos.push(q.x, q.y, q.z); uv.push(k / sides * 2, along * 0.5); }
    if (i) for (let k = 0; k < sides; k++) { const s = sides + 1, c = i * s + k, d = c - s; index.push(d, c, d + 1, c, c + 1, d + 1); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
}

// simple = the same tree with fewer triangles, for far away.
export function deadTree(seed, simple = false) {
  const r = random(seed), parts = [], turn = new THREE.Vector3();
  const grow = (from, dir, length, radius, depth) => {
    const steps = depth === 0 ? 9 : 5, pts = [from.clone()], rad = [radius * (depth ? 1 : 1.5)], d = dir.clone(), p = from.clone();
    for (let i = 1; i <= steps; i++) {
      turn.set(r() - 0.5, (r() - 0.35) * 0.5, r() - 0.5).multiplyScalar(depth ? 0.6 : 0.34); d.add(turn).normalize(); p.addScaledVector(d, length / steps);
      pts.push(p.clone()); rad.push(radius * (1 - i / steps * (depth === 4 ? 0.92 : 0.45)) * (i === 1 && !depth ? 1.1 : 1));
      if (depth < 4 && i > (depth ? 1 : 3) && r() < (depth ? 0.75 : 0.95)) { const a = r() * 6.28, side = new THREE.Vector3(Math.cos(a), 0.25 + r() * 0.5, Math.sin(a)); grow(p, d.clone().lerp(side, 0.55 + r() * 0.25).normalize(), length * (0.45 + r() * 0.25), rad.at(-1) * (0.5 + r() * 0.2), depth + 1); }
    }
    const keep = l => simple && depth ? l.filter((_, i) => i === 0 || i === l.length - 1 || depth < 4 && i === l.length >> 1) : l; parts.push(tube(keep(pts), keep(rad), (simple ? [6, 4, 3, 3, 3] : [11, 7, 5, 4, 3])[depth], depth < 2 && !simple ? 0.5 : 0));
  };
  grow(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 1, 0), 4.6 + r() * 1.6, 0.27 + r() * 0.08, 0);
  return mergeGeometries(parts);
}

export function ribs(r) {
  const parts = [], spine = [], rad = [];
  for (let i = 0; i <= 26; i++) { const t = i / 26; spine.push(new THREE.Vector3(Math.sin(t * 2) * 1.5, -0.3 + Math.sin(t * Math.PI) * 1.1, (t - 0.5) * 27)); rad.push(0.62 * (0.35 + Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.8) * 0.65) * (i % 2 ? 1.18 : 0.85)); }
  parts.push(tube(spine, rad, 12, 0.3));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    if (r() < 0.12) continue;
    const at = spine[5 + i * 2], size = 5.4 * Math.sin((i + 2) / 11.5 * Math.PI) + 1.2, cut = r() < 0.3 ? 0.55 + r() * 0.25 : 1, pts = [], w = [];
    for (let k = 0; k <= 14; k++) { const a = k / 14 * cut; pts.push(new THREE.Vector3(at.x + s * Math.sin(a * 2.5) * size * 0.72, at.y - 0.2 + (1 - Math.cos(a * 2.5)) * size * 0.68, at.z + a * a * 1.6)); w.push(0.27 * (1 - a * 0.72)); }
    parts.push(tube(pts, w, 9, 0.25));
  }
  return mergeGeometries(parts);
}

export function tower(r, radius = 6.5, height = 30) {
  const out = [], H = 0.95, n = 26, tilt = r() * 6.28;
  for (let row = 0; row * H < height; row++) for (let i = 0; i < n; i++) {
    const a = (i + (row % 2) / 2) / n * Math.PI * 2, y = row * H, top = height * (0.72 + 0.28 * Math.cos(a - tilt)) - r() * 2.2;
    if (y > top || (y < 4 && Math.abs(Math.atan2(Math.sin(a - tilt), Math.cos(a - tilt))) < 0.3) || (row % 8 > 4 && i % 7 === 2)) continue;
    const R = radius * (1 - y / height * 0.12); out.push(put(block(R * 2 * Math.PI / n - 0.03, H - 0.02, 1.15, r), Math.sin(a) * R, y - 0.4, Math.cos(a) * R, a));
  }
  return out;
}
export { put };
