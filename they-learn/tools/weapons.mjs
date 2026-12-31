// Weapons. The hand holds the origin and the weapon points along +y.
import { Part, sheet, pipe, rivet, clamp, mix, smooth, V } from './shape.mjs';
const none = () => [[0, 1]], N0 = [[0, 1]];

function kit() { const bag = new Map(); return { part: m => { if (!bag.has(m)) bag.set(m, new Part(m)); return bag.get(m); }, done: () => { const p = [...bag.values()]; p.forEach(x => x.finish()); return p; } }; }

export function sword({ blade = 0.92, width = 0.054, guard = 0.22, grip = 0.21, thick = 0.0044 } = {}) {
  const k = kit(), steel = k.part('blade'), gold = k.part('gold'), wrap = k.part('leather'), N = 44, base = grip * 0.42;
  // Across the blade: sharp edge, bevel, flat, and the groove in the middle.
  const cross = [[-1, 0], [-0.72, 0.62], [-0.34, 1], [-0.27, 0.72], [-0.1, 0.34], [0.1, 0.34], [0.27, 0.72], [0.34, 1], [0.72, 0.62], [1, 0]];
  const half = v => width / 2 * (1 - 0.3 * v) * Math.sqrt(clamp((1 - v) / 0.1, 0, 1)), body = v => thick * (1 - 0.45 * v) * Math.min(1, half(v) / 0.01);
  for (const s of [1, -1]) for (let c = 0; c < cross.length - 1; c++) {
    steel.group++; let last = null;
    for (let i = 0; i <= N; i++) {
      const v = i / N, groove = smooth(0.74, 0.6, v), row = [cross[c], cross[c + 1]].map(([x, z]) => { const flat = Math.abs(x) < 0.3 ? mix(1 - Math.abs(x) * 0.1, z, groove) : z; return steel.vert(V(x * half(v), base + v * blade, s * body(v) * flat), x * 0.03 + 0.03, v * blade, Math.abs(x) > 0.99 ? 1 : Math.abs(x) > 0.7 ? 0.45 : 0.05, N0); });
      if (last) steel.quad(last[0], last[1], row[1], row[0]); last = row;
    }
  }
  const curve = t => { const x = (t * 2 - 1) * guard / 2, w = Math.abs(t * 2 - 1); return V(x, base - 0.007 + w ** 2.4 * 0.03, 0); };
  pipe(gold, curve, (t, a) => { const w = Math.abs(t * 2 - 1), r = 0.0075 + 0.004 * smooth(0.25, 0, w) + 0.0065 * Math.exp(-(((w - 0.93) / 0.07) ** 2)), e = Math.min(1, (1.0001 - w) * 30); const q = (Math.abs(Math.cos(a)) ** 3.2 + Math.abs(Math.sin(a)) ** 3.2) ** (-1 / 3.2); return [r * q * 1.25 * e, r * q * e]; }, { rings: 60, segs: 20, length: guard, skin: N0, up: V(0, 0, 1), wear: 0.25 });
  for (const z of [-1, 1]) { rivet(gold, V(0, base - 0.007, z * 0.0135), V(0, 0, z), 0.009, N0); sheet(gold, { rings: 8, segs: 12, length: 0.05, edge: false, skin: none, arc: () => [-1, 1], at: (t, x) => V(x * width * 0.42 * (1 - t * 0.7), base + t * 0.055, z * (thick + 0.0012) * (1 - 0.4 * Math.abs(x) ** 3)) }); }
  const low = base - grip - 0.032; // pommel: a heavy disc with a ring on it
  sheet(gold, { rings: 26, segs: 40, length: 0.06, round: 0.025, edge: false, skin: none, at: (t, a) => { const b = t * Math.PI, r = Math.sin(b) ** 0.55 * 0.0265, z = Math.cos(b) * 0.0135 * (1 + 0.25 * smooth(0.6, 0.35, Math.sin(b))); return V(Math.cos(a) * r, low + Math.sin(a) * r, z); } });
  pipe(gold, t => V(0, mix(low + 0.022, base - grip + 0.01, t), 0), () => [0.0125, 0.0105], { rings: 3, segs: 16, skin: N0, up: V(0, 0, 1) });
  pipe(wrap, t => V(0, mix(base - 0.013, base - grip + 0.004, t), 0), (t, a) => { const r = 0.0135 + 0.0028 * Math.sin(t * Math.PI) + 0.0017 * Math.abs(Math.sin(t * 36 + a / 2)) ** 0.5 + 0.003 * Math.exp(-(((t - 0.52) / 0.03) ** 2)); return [r * 1.08, r * 0.84]; }, { rings: 110, segs: 18, length: grip, skin: N0, up: V(0, 0, 1) });
  return { parts: k.done(), tip: base + blade, from: base, grip: -0.115 };
}

export function axe() {
  const k = kit(), wood = k.part('wood'), steel = k.part('blade'), leather = k.part('leather'), top = 0.66;
  pipe(wood, t => V(0.012 * Math.sin(t * 5), mix(-0.24, top + 0.05, t), 0), (t, a) => [0.0155 + 0.003 * Math.sin(t * 9) + 0.004 * smooth(0.06, 0, t), 0.0125 + 0.004 * smooth(0.06, 0, t)], { rings: 40, segs: 14, length: 0.95, skin: N0, up: V(0, 0, 1) });
  for (const [a, b] of [[-0.1, 0.09], [0.5, 0.56]]) pipe(leather, t => V(0.012 * Math.sin((mix(a, b, t) + 0.24) / 0.95 * 5), mix(a, b, t), 0), t => 0.0168 + 0.0016 * Math.abs(Math.sin(t * (b - a) * 300)), { rings: 60, segs: 14, length: b - a, skin: N0, up: V(0, 0, 1) });
  const head = (dir, L, H0, H1, bend) => { steel.group++; sheet(steel, { rings: 26, segs: 44, length: L, round: 0.05, edge: false, skin: none, at: (t, a) => { const H = mix(H0, H1, t ** 1.8), T = 0.021 * (1 - t) ** 0.8 * (1 - 0.35 * smooth(0, 0.3, t)) + 0.0004, c = Math.cos(a), s = Math.sin(a), y = Math.sign(c) * Math.abs(c) ** 0.7 * H, z = Math.sign(s) * Math.abs(s) ** 0.6 * T; return V(dir * (0.004 + t * L - bend * (y / H1) ** 2 * t), top - 0.02 + y - 0.018 * t * t * dir, z); } }); };
  head(1, 0.15, 0.034, 0.115, 0.055); head(-1, 0.085, 0.03, 0.008, 0);
  for (const z of [-1, 1]) rivet(steel, V(0.004, top - 0.02, z * 0.02), V(0, 0, z), 0.008, N0);
  return { parts: k.done(), tip: top + 0.08, from: top - 0.14, grip: -0.17 };
}

export function maul() {
  const k = kit(), wood = k.part('wood'), steel = k.part('steel'), gold = k.part('gold'), leather = k.part('leather'), top = 0.98;
  pipe(wood, t => V(0, mix(-0.42, top + 0.1, t), 0), () => 0.02, { rings: 24, segs: 16, length: 1.5, skin: N0, up: V(0, 0, 1) });
  pipe(leather, t => V(0, mix(-0.34, 0.12, t), 0), t => 0.0212 + 0.002 * Math.abs(Math.sin(t * 90)), { rings: 150, segs: 16, length: 0.46, skin: N0, up: V(0, 0, 1) });
  const box = a => (Math.abs(Math.cos(a)) ** 7 + Math.abs(Math.sin(a)) ** 7) ** (-1 / 7), prof = t => { const w = Math.abs(t * 2 - 1); return 0.078 + 0.017 * smooth(0.55, 0.72, w) - 0.02 * smooth(0.93, 1, w); };
  sheet(steel, { rings: 44, segs: 56, length: 0.36, round: 0.09, edge: false, skin: none, at: (t, a) => { const r = prof(t) * box(a); return V((t * 2 - 1) * 0.18, top + Math.cos(a) * r, Math.sin(a) * r); } });
  for (const s of [-1, 1]) { sheet(steel, { rings: 6, segs: 56, length: 0.09, round: 0.05, edge: false, skin: none, at: (t, a) => { const r = prof(1) * box(a) * t; return V(s * (0.18 + 0.006 * (1 - t * t)), top + Math.cos(a) * r, Math.sin(a) * r); } });
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const y = top + i * 0.044, z = j * 0.044; pipe(steel, t => V(s * (0.18 + t * 0.034), y, z), t => 0.0165 * (1 - t) + 0.0004, { rings: 3, segs: 4, length: 0.03, skin: N0, up: V(0, 0, 1), wear: 0.5 }); }
    sheet(gold, { rings: 6, segs: 56, length: 0.03, round: 0.09, edge: false, skin: none, at: (t, a) => { const r = (0.0785 + 0.006 * Math.sin(t * Math.PI) ** 0.5) * box(a); return V(s * mix(0.035, 0.065, t), top + Math.cos(a) * r, Math.sin(a) * r); } }); }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, d = V(0, Math.cos(a), Math.sin(a)); if (Math.cos(a) < 0.5) rivet(gold, V(0, top, 0).addScaledVector(d, 0.077), d, 0.02, N0); }
  pipe(steel, t => V(0, top + 0.07 + t * 0.17, 0), t => 0.026 * (1 - t) + 0.0005, { rings: 6, segs: 4, length: 0.17, skin: N0, up: V(0, 0, 1), wear: 0.5 });
  return { parts: k.done(), tip: top + 0.14, from: top - 0.14, grip: 0.36 };
}
