# Makes the picture of 8 puffs of cloud (js/photos/puffs.js).
# Each puff is a real 3D cloud made of numbers. We let light shine through it from every side and save how bright it gets.
# Usage: python3 make-clouds.py <output folder>       (needs numpy and pillow, takes about a minute)
import base64, io, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image

N, D, V = 320, 96, 128                      # picture size, depth, size of the noise blocks

def worley(cells, seed):                    # noise that looks like a pile of balls: perfect for clouds. It repeats at the edges.
    r = np.random.default_rng(seed); p = r.random((cells, cells, cells, 3)).astype(np.float32)
    g = (np.arange(V, dtype=np.float32) + 0.5) / V * cells; out = np.full((V, V, V), 9, np.float32); c = np.floor(g).astype(int); f = g - c
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for d in (-1, 0, 1):
                q = p[np.ix_((c + a) % cells, (c + b) % cells, (c + d) % cells)]
                e = (a + q[..., 0] - f[:, None, None]) ** 2 + (b + q[..., 1] - f[None, :, None]) ** 2 + (d + q[..., 2] - f[None, None, :]) ** 2
                np.minimum(out, e, out=out)
    return 1 - np.clip(np.sqrt(out), 0, 1)

def look(vol, x, y, z):                     # read a noise block at any spot (smooth)
    r = 0; x, y, z = (np.mod(a, 1) * V for a in (x, y, z)); i, j, k = (np.floor(a).astype(np.int32) for a in (x, y, z)); fx, fy, fz = x - i, y - j, z - k
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + vol[(i + a) % V, (j + b) % V, (k + c) % V] * ((fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz))
    return r

def blur(a, r):
    for ax in (0, 1):
        k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2); k /= k.sum(); a = np.apply_along_axis(lambda m: np.convolve(m, k, 'same'), ax, a)
    return a

def puff(n):
    W = [worley(4, 1), worley(9, 2), worley(20, 3)]; r = np.random.default_rng(100 + n); wispy = n >= 6
    X = np.linspace(-1, 1, N, dtype=np.float32)[None, :, None]; Y = np.linspace(1, -1, N, dtype=np.float32)[:, None, None]; Z = np.linspace(-1, 1, D, dtype=np.float32)[None, None, :]
    X, Y, Z = (np.broadcast_to(a, (N, N, D)) for a in (X, Y, Z))
    far = np.full((N, N, D), 9, np.float32)  # a few balls melted together
    for i in range(1 if wispy else 9):
        s = 0.60 if i == 0 else r.uniform(0.26, 0.42); a = r.normal(size=3); a /= np.linalg.norm(a); c = a * (0 if i == 0 else 0.80 - s) * np.array([1.0, 0.85, 1.0])
        far = -np.logaddexp(-far * 14, -(np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - s) * 14) / 14
    o = r.random(3) * 7; bumps = 0
    for w, scale, k in zip(W, (0.30, 0.34, 0.36), (0.55, 0.30, 0.15)): bumps = bumps + k * look(w, X * scale + o[0], Y * scale + o[1], Z * scale + o[2])
    d = -far + (bumps - 0.55) * (1.05 if wispy else 0.62) - (0.20 if wispy else 0.0)
    edge = np.clip((0.97 - np.sqrt(X * X + Y * Y + Z * Z)) / 0.16, 0, 1); d = np.clip(d * (2.2 if wispy else 7.0), 0, 1) * edge * (5.5 if wispy else 15.0)
    s = 2 / N; view = np.cumsum(d, 2) * (2 / D); T = np.exp(-view); add = np.concatenate([1 - T[..., :1], T[..., :-1] - T[..., 1:]], 2); alpha = add.sum(2)
    def lit(t): return 0.62 * np.exp(-t * 0.85) + 0.38 * np.exp(-t * 0.16)     # light bounces around inside a cloud, so it never gets really dark
    out = []
    for ax, back in ((1, True), (1, False), (0, False), (0, True)):            # light from the right, left, top, bottom
        q = np.flip(np.cumsum(np.flip(d, ax), ax), ax) if back else np.cumsum(d, ax); out.append((lit(q * s) * add).sum(2))
    w = blur(alpha, 9) + 1e-3; out = [np.where(alpha > 0.03, c / np.maximum(alpha, 0.03), blur(c, 9) / w) for c in out]     # fill the empty part too, so the edges stay clean
    return [np.clip(c, 0, 1) for c in out] + [np.clip(alpha, 0, 1)]

if __name__ == '__main__':
    with Pool(3) as p: P = p.map(puff, range(8), 1)
    H = np.zeros((N * 4, N * 4, 3), np.float32)
    for n, (R, L, T, B, A) in enumerate(P):
        y, x = (n // 4) * N, (n % 4) * N; H[y:y + N, x:x + N] = np.stack([R, L, A], 2); H[y + 2 * N:y + 3 * N, x:x + N] = np.stack([T, B, A], 2)
    im = Image.fromarray((H * 255 + 0.5).astype(np.uint8)); b = io.BytesIO(); im.save(b, 'WEBP', lossless=True, quality=70, method=4)
    open(sys.argv[1] + '/puffs.js', 'w').write("SD.HD.photo('puffs','" + base64.b64encode(b.getvalue()).decode() + "');\n"); im.save('/tmp/puffs.png') if len(sys.argv) > 2 else 0
    print('puffs.js', len(b.getvalue()) * 4 // 3 // 1024, 'KB')
