"""Where is the real grass of Paris? This makes js/ground-map.js: one small picture for every square kilometer.

You only need this to make the file again. To play, you don't need it!

    python make-ground.py <folder with the map layers> <folder "one" from get-ground.py> <js folder of the game>

The plant map (CoSIA 2021-2023, (c) IGN, French Open Licence 2.0) knows for every meter: house, stone, sand, water, tree or grass.
Under a tree it can't see the ground, so there we look at the closest spot next to the tree, and at the lawns on the real map.
Colors of our pictures: red = grass, green = paint stone here (there is a tree or a roof in the photo), green + blue = paint sand here, black = the photo is fine.
Needs: pip install pyarrow numpy scipy shapely pillow
"""
import base64, glob, io, json, math, multiprocessing, os, re, sys, time
import numpy as np, pyarrow.parquet as pq, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as nd
MAPS, ONE, OUT = sys.argv[1:4]
LON, LAT, K = 2.2945, 48.8584, math.sqrt(0.5); KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
WEST, NORTH, P = -5600, 6000, 2000; T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
# the colors of the plant map -> our own numbers: 0 house, 1 stone, 2 sand or earth, 3 water, 4 tree, 5 grass
COLORS = [((206, 112, 121), 0), ((166, 170, 183), 1), ((152, 119, 82), 2), ((187, 176, 150), 2), ((51, 117, 161), 3), ((98, 208, 255), 3), ((185, 226, 212), 0), ((76, 145, 41), 4), ((24, 100, 33), 4), ((181, 195, 53), 4), ((140, 215, 106), 5), ((222, 207, 85), 5), ((208, 163, 73), 2), ((176, 130, 144), 5)]
def classes(f):
    a = np.load(f).astype('i4'); best = np.full(a.shape[:2], 1 << 30, 'i4'); out = np.zeros(a.shape[:2], 'u1')
    for c, k in COLORS: d = ((a - np.array(c)) ** 2).sum(-1); m = d < best; best[m] = d[m]; out[m] = k
    return out
nx = 1 + max(int(re.findall(r'_(\d+)_', f)[0]) for f in glob.glob(f'{ONE}/cosia_*')); ny = 1 + max(int(re.findall(r'_(\d+)\.', f)[0]) for f in glob.glob(f'{ONE}/cosia_*'))
def one(t): return t, classes(f'{ONE}/cosia_{t[0]}_{t[1]}.npy')
def lawns():      # the lawns on the real map, painted on the same grid
    t = pq.read_table(f'{MAPS}/land_use.parquet', columns=['geometry', 'class'], filters=[('class', 'in', ['grass', 'village_green', 'flowerbed', 'meadow'])]); t2 = pq.read_table(f'{MAPS}/land.parquet', columns=['geometry', 'class'], filters=[('class', 'in', ['grass', 'grassland', 'forest', 'wood', 'scrub'])])
    im = Image.new('L', (nx * P, ny * P)); d = ImageDraw.Draw(im); n = 0
    for g in shapely.get_parts(shapely.from_wkb(np.array(t['geometry'].to_pylist() + t2['geometry'].to_pylist(), dtype=object))):
        if g.geom_type != 'Polygon': continue
        f = lambda r: [((x - LON) * KX - WEST, NORTH - (y - LAT) * KY) for x, y in np.array(r.coords)[:, :2]]; a = f(g.exterior)
        if max(q[0] for q in a) < 0 or min(q[0] for q in a) > nx * P or max(q[1] for q in a) < 0 or min(q[1] for q in a) > ny * P: continue
        d.polygon(a, fill=1); n += 1
        for h in g.interiors: d.polygon(f(h), fill=0)
    log('lawns', n); return np.asarray(im).astype(bool)
def graves():     # under the trees of a cemetery there is grass between the stones
    t = pq.read_table(f'{MAPS}/land_use.parquet', columns=['geometry', 'class'], filters=[('class', 'in', ['cemetery', 'grave_yard'])]); im = Image.new('L', (nx * P, ny * P)); d = ImageDraw.Draw(im)
    for g in shapely.get_parts(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object))):
        if g.geom_type == 'Polygon': d.polygon([((x - LON) * KX - WEST, NORTH - (y - LAT) * KY) for x, y in np.array(g.exterior.coords)[:, :2]], fill=1)
    return np.asarray(im).astype(bool)
if __name__ == '__main__':
    C = np.zeros((ny * P, nx * P), 'u1')
    with multiprocessing.Pool(4) as pool:
        for (i, j), a in pool.imap_unordered(one, [(i, j) for i in range(nx) for j in range(ny)]): C[j * P:(j + 1) * P, i * P:(i + 1) * P] = a
    log('plant map', C.shape, np.bincount(C.ravel()) / C.size); L = lawns(); C4 = graves(); L |= C4 & (C == 4)
    names = sorted(re.findall(r'(g-?\d+_-?\d+)\.js', ' '.join(os.listdir(f'{OUT}/photos')))); M = 24; t = np.arange(-M, 1000 + M) + 0.5; total = 0
    def piece(name):      # one square kilometer, in the direction of the game (turned 45 degrees)
        i, j = map(int, name[1:].split('_')); X, Z = np.meshgrid(i * 1000 + t, j * 1000 + t); u, v = np.clip(((X + Z) * K - WEST).astype(int), 0, C.shape[1] - 1), np.clip((NORTH - (X - Z) * K).astype(int), 0, C.shape[0] - 1); c, l = C[v, u], L[v, u]
        known = np.isin(c, (1, 2, 5)); near = nd.distance_transform_edt(~known, return_distances=False, return_indices=True); under = c[near[0], near[1]]      # the ground next to the tree
        g = np.where(c == 4, np.where(l, 5, under), c); g = np.where(l & np.isin(g, (2,)), 5, g); grass = (g == 5)
        grass = nd.gaussian_filter(grass.astype('f4'), 1.7) > 0.5; lab, n = nd.label(grass); size = np.bincount(lab.ravel()); grass &= (size >= 60)[lab]      # no tiny spots of grass
        lab, n = nd.label(~grass); size = np.bincount(lab.ravel()); grass |= (size < 30)[lab]
        cover = (nd.uniform_filter(np.isin(c, (0, 4)).astype('f4'), 11) > 0.18) & ~grass; sand = nd.uniform_filter((g == 2).astype('f4'), 13) > 0.5
        o = np.zeros((*c.shape, 3), 'u1'); o[grass] = (255, 0, 0); o[cover & ~sand] = (0, 255, 0); o[cover & sand] = (0, 255, 255); o = o[M:-M, M:-M]; b = io.BytesIO(); Image.fromarray(o).save(b, 'WEBP', lossless=True, quality=100, method=6); return name, base64.b64encode(b.getvalue()).decode(), float(grass.mean())
    with multiprocessing.get_context('fork').Pool(4) as pool: r = pool.map(piece, names, 4)
    log('pieces', len(r), 'grass', round(np.mean([q[2] for q in r]), 3))
    text = "// Where the real grass of Paris is, made with tools/make-ground.py. One small picture for every square kilometer.\n// Plant map: CoSIA 2021-2023, (c) IGN, French Open Licence 2.0. Lawns: (c) OpenStreetMap contributors, Overture Maps Foundation, ODbL 1.0\nSD.HD.ground(" + json.dumps({n: b for n, b, _ in r}, separators=(',', ':')) + ');\n'
    open(f'{OUT}/ground-map.js', 'w').write(text); log('ground-map.js', len(text) // 1024, 'KB')
