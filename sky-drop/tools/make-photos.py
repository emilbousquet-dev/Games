"""Turns aerial photos into ground pictures for the game: js/photos/*.js

You only need this to make the photos again. To play, you don't need it!

    python make-photos.py <folder with map tiles named zoom_x_y.jpg> <where to put the .js files> [piece names] [plants=<folder "one" from get-ground.py>]

With plants=... the big picture "city" gets green lawns. (In the photo they are brown, because it was a dry summer.)

Photos: BD ORTHO 2021, (c) IGN, French Open Licence 2.0 (Etalab). From https://data.geopf.fr (WMTS, layer ORTHOIMAGERY.ORTHOPHOTOS2021)
Needs: pip install pillow numpy
"""
import base64, io, math, multiprocessing, os, sys
import numpy as np
from PIL import Image, ImageFilter
PLANTS = next((a[7:] for a in sys.argv if a.startswith('plants=')), None); sys.argv = [a for a in sys.argv if not a.startswith('plants=')]; TILES, OUT = sys.argv[1:3]
LON, LAT, K = 2.2945, 48.8584, math.sqrt(0.5)
KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
WEST, EAST, SOUTH, NORTH = -10000, 15500, -10200, 10200

def pixel(e, n, z):      # meters from the tower -> pixel in the big map picture
    s = 256 * 2 ** z; lat = np.radians(LAT + n / KY)
    return ((LON + e / KX) + 180) / 360 * s, (1 - np.arcsinh(np.tan(lat)) / math.pi) / 2 * s
def sample(e, n, z):     # the color of the photo at these places (smooth)
    px, py = pixel(e, n, z); x0, x1, y0, y1 = int(px.min() // 256), int(px.max() // 256) + 1, int(py.min() // 256), int(py.max() // 256) + 1
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), 'f4'); missing = 0
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            f = f'{TILES}/{z}_{x}_{y}.jpg'
            if os.path.exists(f): big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = np.asarray(Image.open(f).convert('RGB'))
            else: missing += 1
    if missing: print('  missing tiles:', missing, 'zoom', z, flush=True)
    px, py = px - x0 * 256 - 0.5, py - y0 * 256 - 0.5; ix, iy = np.clip(np.floor(px).astype(int), 0, big.shape[1] - 2), np.clip(np.floor(py).astype(int), 0, big.shape[0] - 2); fx, fy = (px - ix)[..., None], (py - iy)[..., None]
    return (big[iy, ix] * (1 - fx) + big[iy, ix + 1] * fx) * (1 - fy) + (big[iy + 1, ix] * (1 - fx) + big[iy + 1, ix + 1] * fx) * fy
def grade(a):            # the photo is a bit dark and blue: make it a warm summer day, with lighter shadows
    a = np.clip(a / 255, 0, 1); a = np.clip((a - 0.035) / 0.93, 0, 1); lum = a.mean(-1, keepdims=True)
    a = a * (1 + 0.55 * np.exp(-lum * 6)) ; a = a ** 0.86; g = a.mean(-1, keepdims=True); a = g + (a - g) * 1.28; a = a * np.array([1.045, 1.0, 0.94])
    return (np.clip(a, 0, 1) * 255).astype('u1')
def save(name, a, q, sharp=60):
    im = Image.fromarray(a).filter(ImageFilter.UnsharpMask(1.2, sharp, 2)); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=5)
    open(f'{OUT}/{name}.js', 'w').write(f"SD.HD.photo('{name}','{base64.b64encode(b.getvalue()).decode()}');\n"); return len(b.getvalue())
def green(a, E, N):      # lawns: green instead of brown
    u, v = (E + 5600).astype(int), (6000 - N).astype(int); ok = (u >= 2) & (v >= 2) & (u < 15998) & (v < 11998); k = np.zeros(E.shape, 'f4')
    for i in range(8):
        for j in range(6):
            m = ok & (u // 2000 == i) & (v // 2000 == j)
            if not m.any(): continue
            c = np.load(f'{PLANTS}/cosia_{i}_{j}.npy', mmap_mode='r'); y, x = v[m] - j * 2000, u[m] - i * 2000; w = 0
            for dy, dx in ((0, 0), (-2, 0), (2, 0), (0, -2), (0, 2)): q = np.asarray(c[np.clip(y + dy, 0, 1999), np.clip(x + dx, 0, 1999)]).astype('i4'); w = w + (np.abs(q - (140, 215, 106)).sum(-1) < 40)
            k[m] = w / 5
    b = (a / 255.0) ** 2.2; l = b.mean(-1, keepdims=True); g = np.array([0.86, 1.20, 0.44]) * (l * 0.45 + 0.125 * 0.55); k = k[..., None] * 0.8; return (np.clip(b * (1 - k) + g * k, 0, 1) ** (1 / 2.2) * 255).astype('u1')
def city(_):             # one picture of everything, for far away
    W, H = 5100, 4080; e = WEST + (np.arange(W) + 0.5) * (EAST - WEST) / W; out = []
    for r in range(0, H, 510): n = NORTH - (np.arange(r, min(H, r + 510)) + 0.5) * (NORTH - SOUTH) / H; E, N = np.meshgrid(e, n); a = grade(sample(E, N, 15)); out.append(green(a, E, N) if PLANTS else a)
    return 'city', save('city', np.concatenate(out), 62, 40)
def piece(job):          # 1 km x 1 km, in the direction of the game (turned 45 degrees)
    i, j, size, z = job; t = (np.arange(size) + 0.5) / size * 1000; X, Z = np.meshgrid(i * 1000 + t, j * 1000 + t); a = sample((X + Z) * K, (X - Z) * K, z); a = grade(a)
    if i in (-1, 0) and j in (-1, 0):   # under the tower: the photo shows the tower lying there, so paint a stone square instead
        r = np.maximum(np.abs(X), np.abs(Z)); m = np.clip((66 - r) / 5, 0, 1)[..., None]; rng = np.random.default_rng(3); g = 176 + rng.normal(0, 7, X.shape) + 5 * np.sin(X * 1.1) * np.sin(Z * 1.1); a = (a * (1 - m) + np.stack([g, g * 0.965, g * 0.90], -1) * m).clip(0, 255).astype('u1')
    return f'g{i}_{j}', save(f'g{i}_{j}', a, 70 if size > 1500 else 66)
def jobs():
    out = []
    for i in range(-9, 16):
        for j in range(-9, 16):
            x, z = i * 1000 + 500, j * 1000 + 500; e, n = (x + z) * K, (x - z) * K
            if (max(abs(x), abs(z)) < 1600 and math.hypot(x, z) < 2200) or (i, j) in ((2, 1), (2, 2), (2, 3), (4, 0)):     # close to the tower, and where you can land: Louvre, Notre-Dame, Sacré-Cœur
                out.append((i, j, 2048, 18))
            elif ((e - 3500) / 6700) ** 2 + ((n + 200) / 5400) ** 2 < 1 or (-5300 < e < -2900 and 2700 < n < 4700): out.append((i, j, 1024, 17))     # Paris, and the skyscrapers of La Defense
    return out
if __name__ == '__main__':
    todo = jobs(); want = sys.argv[3:]; todo = [t for t in todo if not want or f'g{t[0]}_{t[1]}' in want]; print(len(todo), 'pieces', flush=True); total = 0; names = []
    with multiprocessing.Pool(4) as pool:
        r = pool.map_async(city, [0]) if not want or 'city' in want else None
        for name, n in pool.imap(piece, todo, 2): total += n; names.append(name)
        if r: name, n = r.get()[0]; total += n; print('city', n // 1024, 'KB')
    print('total', total // 1024, 'KB'); 
    if not want: open(f'{OUT}/list.js', 'w').write('// which 1 km pieces of Paris have a sharp photo\nSD.PHOTOS = ' + repr(sorted(names)).replace(' ', '') + ';\n')
