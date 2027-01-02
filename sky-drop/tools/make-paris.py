"""Turns the real map of Paris and the landmark models into files the game can load.

You only need this to rebuild js/paris-map.js and js/landmarks.js. To play, you don't need it!

    python make-paris.py <folder with the map layers> <every-landmark/models> <where to put the js files> <folder from get-ground.py>

Needs: pip install pyarrow numpy scipy shapely pillow
Map:    Overture Maps (building, building_part, water, land_use, land, infrastructure as .parquet), (c) OpenStreetMap contributors, ODbL
Laser:  LiDAR HD (heights of houses and trees) and CoSIA (where are the trees?), (c) IGN, French Open Licence 2.0
Models: https://github.com/AlbertAZ1992/every-landmark (MIT)
"""
import base64, glob, json, math, multiprocessing, os, re, struct, sys, time
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.geometry.polygon import orient
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay, cKDTree

MAPS, MODELS, OUT, LASER = sys.argv[1:5]
LON, LAT, TILE, TREE_TILE = 2.2945, 48.8584, 1000, 500    # the Eiffel Tower is the middle of the world
KX, KY, K = 111320 * math.cos(math.radians(LAT)), 110574, math.sqrt(0.5)
WEST, EAST, SOUTH, NORTH = -10000, 15500, -10200, 10200   # how much of the city we take (meters from the tower)
T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)

def turn(xy):    # meters, turned 45 degrees so the tower stands straight: +x is north east, +z is south east
    e, n = (xy[:, 0] - LON) * KX, (xy[:, 1] - LAT) * KY
    return np.column_stack([(e + n) * K, (e - n) * K])
corner = lambda e, n: ((e + n) * K, (e - n) * K)
CITY = shapely.Polygon([corner(WEST, SOUTH), corner(EAST, SOUTH), corner(EAST, NORTH), corner(WEST, NORTH)])
shapely.prepare(CITY)

# 0 = the middle of Paris, 1 = the ring road around Paris, more = the towns outside
out = lambda p: ((p[:, 0] + p[:, 1]) * K - 3500) ** 2 / 6300 ** 2 + ((p[:, 0] - p[:, 1]) * K + 200) ** 2 / 5000 ** 2
def read(name, keep, columns=()):
    t = pq.read_table(f'{MAPS}/{name}.parquet', columns=['geometry', 'class', 'names', *columns]); rows = t.drop(['geometry']).to_pylist()
    ok = [i for i, r in enumerate(rows) if keep(r)]
    g = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)[ok]), turn)
    return g, [rows[i] for i in ok]
def polygons(g):  # only clean, flat shapes
    g = shapely.get_parts(shapely.make_valid(g)); g = shapely.get_parts(g); return g[shapely.get_type_id(g) == 3]
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def rings(p, unit):   # one shape -> [how many rings, points, x, z, x, z, ... , points, x, z ...]
    p = orient(p); out = [1 + len(p.interiors)]        # the inside is always on the left
    for ring in [p.exterior, *p.interiors]:
        c = np.round(np.array(ring.coords)[:-1] / unit).astype(int); out += [len(c), *c.ravel().tolist()]
    return out

# ---------- water, parks, woods, lawns and squares ----------
UNIT = 0.6
def flat(g, eps, smallest):
    g = polygons(shapely.intersection(shapely.union_all(polygons(g)), CITY)); g = polygons(shapely.simplify(g, eps)); g = g[shapely.area(g) > smallest]
    m = shapely.centroid(g); g = g[(shapely.area(g) > 1500) | (out(np.column_stack([shapely.get_x(m), shapely.get_y(m)])) < 2.2)]     # far outside: only the big ones
    ints = [v for p in g for v in rings(shapely.Polygon(p.exterior, [h for h in p.interiors if shapely.Polygon(h).area > smallest]), UNIT)]
    return b64(np.array(ints, '<i2')), shapely.get_num_coordinates(g).sum(), g
of = lambda *names: (lambda r: r['class'] in names)
layers, shapes = {}, {}
water, wr = read('water', of('water', 'river', 'canal', 'pond', 'lake', 'basin', 'reservoir', 'fishpond', 'reflecting_pool'))
water = water[[not ((r['names'] or {}).get('primary') or '').startswith('Voûte') for r in wr]]      # (a part of the canal is under the ground)
for name, g, eps, small in [
    ('water', water, 1.2, 90), ('quay', shapely.buffer(polygons(shapely.union_all(polygons(water)))[shapely.area(polygons(shapely.union_all(polygons(water)))) > 20000], 8, join_style='mitre'), 2.5, 90),
    ('park', read('land_use', of('park', 'garden', 'recreation_ground', 'cemetery', 'meadow', 'village_green', 'allotments', 'track'))[0], 2.0, 260),
    ('wood', read('land', of('forest', 'wood'))[0], 4.0, 700),
    ('lawn', read('land_use', of('grass', 'flowerbed', 'pitch'))[0], 1.3, 160),
    ('square', read('land_use', of('pedestrian', 'plaza', 'playground'))[0], 1.5, 220)]:
    layers[name], n, shapes[name] = flat(g, eps, small); log(name, len(shapes[name]), 'shapes', n, 'points', len(layers[name]) // 1024, 'KB')

# ---------- buildings: one by one near the tower, joined into street blocks further away ----------
BAD = {'roof', 'shelter', 'houseboat', 'shed', 'garage', 'garages', 'greenhouse'}
g, rows = read('building', lambda r: r['class'] not in BAD and not r['is_underground'], ['id', 'height', 'num_floors', 'is_underground'])
c = shapely.centroid(g); xy = np.column_stack([shapely.get_x(c), shapely.get_y(c)]); far = np.hypot(*xy.T); area = shapely.area(g)
thin = np.array([bool(r['names']) and (r['height'] or 0) > 14 for r in rows]) & (area > 6)      # columns and the obelisk
ok = shapely.contains_xy(CITY, *xy.T) & ((area > 45) | thin) & (far > 75); g, xy, far, area = g[ok], xy[ok], far[ok], area[ok]; rows = [r for r, k in zip(rows, ok) if k]
h = np.array([r['height'] or (r['num_floors'] * 3.2 + 2.5 if r['num_floors'] else 0) for r in rows])
# monuments: the ones where a plain block looks wrong get a special height, and the game puts a dome on top
SPECIAL = {'Opéra Garnier': 34, 'Basilique du Sacré-Cœur': 28, 'Église du Dôme': 28, 'Panthéon': 26, 'Pyramide du Louvre': 0, 'Cathédrale Notre-Dame de Paris': 0, 'Arc de Triomphe': 0, 'Arc de Triomphe de l’Étoile': 0, "Arc de Triomphe de l'Étoile": 0}
places = {}; drop = np.zeros(len(g), bool)
for i, r in enumerate(rows):
    n = (r['names'] or {}).get('primary')
    if n in SPECIAL and area[i] > 300 and not (n in places and places[n][2] > area[i]):
        places[n] = [round(float(xy[i, 0]), 1), round(float(xy[i, 1]), 1), round(float(area[i]))]; h[i] = SPECIAL[n] or 1; drop[i] = SPECIAL[n] == 0
log('monuments', places)
# no height on the map? then it is as tall as its neighbours
cell = lambda p: tuple((p // 350).astype(int)); known = {}
for p, v in zip(xy, h):
    if 5 < v < 45: known.setdefault(cell(p), []).append(v)
mid = {k: float(np.median(v)) for k, v in known.items() if len(v) > 4}
inParis = out(xy) < 1; outside = out(xy) > 2
for i in np.flatnonzero(h == 0):
    w = mid.get(cell(xy[i]), 18 if inParis[i] else 10); w = max(w, 15) if inParis[i] else w
    h[i] = 4 if area[i] < 130 and far[i] < 900 else (6.5 if area[i] < 110 else w + (xy[i, 0] * 7 + xy[i, 1] * 3) % 5 - 2)
drop |= shapely.dwithin(g, shapely.Point(1230, -1178), 60)
# ---------- the laser: how tall is everything really? ----------
Image.MAX_IMAGE_PIXELS = None
class Laser:      # a big picture where every pixel is a height (or a kind of ground)
    def __init__(self, name, step, west, north):
        self.s, self.w, self.n = step, west, north; done = [f'{LASER}/{name}-{k}.npy' for k in 'hth'][:2] + [f'{LASER}/{name}-b.npy']
        if all(map(os.path.exists, done)): self.h, self.tree, self.house = map(np.load, done); return
        f = glob.glob(f'{LASER}/{name}/mnh_*'); ij = [tuple(map(int, re.findall(r'_(\d+)_(\d+)\.', q)[0])) for q in f]; nx, ny = 1 + max(q[0] for q in ij), 1 + max(q[1] for q in ij)
        self.h = np.zeros((ny * 2000, nx * 2000), 'u2'); self.tree = np.zeros(self.h.shape, bool); self.house = np.zeros(self.h.shape, bool)
        for a, b in ij:
            y, x = slice(b * 2000, b * 2000 + 2000), slice(a * 2000, a * 2000 + 2000); self.h[y, x] = np.load(f'{LASER}/{name}/mnh_{a}_{b}.npy'); f_ = f'{LASER}/{name}/cosia_{a}_{b}.npy'; c = (np.load(f_) if os.path.exists(f_) else np.zeros((2000, 2000, 3), 'u1')).astype('i4'); d = lambda k: ((c - np.array(k)) ** 2).sum(-1)
            self.tree[y, x] = np.minimum(d((76, 145, 41)), d((24, 100, 33))) < np.minimum(np.minimum(d((166, 170, 183)), d((140, 215, 106))), np.minimum(d((206, 112, 121)), d((152, 119, 82)))); self.house[y, x] = d((206, 112, 121)) < 2500
        for q, a in zip(done, (self.h, self.tree, self.house)): np.save(q, a)      # (the next time it goes faster)
    def px(self, p): e, n = (p[:, 0] + p[:, 1]) * K, (p[:, 0] - p[:, 1]) * K; return np.column_stack([(e - self.w) / self.s, (self.n - n) / self.s])
    def at(self, a, p): q = np.floor(self.px(p)).astype(int); return a[np.clip(q[:, 1], 0, a.shape[0] - 1), np.clip(q[:, 0], 0, a.shape[1] - 1)]
    def has(self, p, m=0): q = self.px(p); return (q[:, 0] >= m) & (q[:, 1] >= m) & (q[:, 0] < self.h.shape[1] - m) & (q[:, 1] < self.h.shape[0] - m)
    def measure(self, shapes_):      # for every shape: height at 30%, 60%, 90%, and how much of it is a house on the plant map
        im = Image.new('I', self.h.shape[::-1]); d = ImageDraw.Draw(im)
        for i in np.argsort(-shapely.area(shapes_)):
            for part in shapely.get_parts(shapes_[i]):
                if part.geom_type != 'Polygon': continue
                d.polygon([tuple(q) for q in self.px(np.array(part.exterior.coords)[:, :2])], fill=int(i) + 1)
                for h_ in part.interiors: d.polygon([tuple(q) for q in self.px(np.array(h_.coords)[:, :2])], fill=0)
        ids = np.asarray(im).ravel(); m = np.flatnonzero(ids); key = ids[m].astype('i8') * 8192 + self.h.ravel()[m]; house = np.bincount(ids[m], self.house.ravel()[m], len(shapes_) + 1)[1:]; key.sort(); who = key >> 13; n = np.bincount(who, minlength=len(shapes_) + 1)[1:]; first = np.searchsorted(who, np.arange(1, len(shapes_) + 1)); ok = n > 2
        out_ = np.full((len(shapes_), 4), np.nan)
        for q, f_ in enumerate((0.3, 0.6, 0.9)): out_[ok, q] = (key[(first + (n * f_).astype(int))[ok]] & 8191) / 10
        out_[ok, 3] = house[ok] / n[ok]; return out_
L1, L2 = Laser('one', 1, -5600, 6000), Laser('two', 2, -10000, 11800); log('laser', L1.h.shape, L2.h.shape)
inner = L1.has(xy, 60); seen = np.full((len(g), 4), np.nan)
for las, m in ((L1, inner), (L2, ~inner)): q = np.flatnonzero(m); seen[q] = las.measure(g[q])
ok = ~np.isnan(seen[:, 1]) & ~drop; new = np.where(seen[:, 1] < 2.6, seen[:, 2], seen[:, 1]); log('heights: map', np.round(np.nanmedian(h[ok]), 1), 'laser', np.round(np.nanmedian(new[ok]), 1), 'more than 30% wrong before:', round(float((np.abs(h - new)[ok] > 0.3 * np.maximum(new[ok], 4)).mean()), 2))
river = shapely.union_all(shapes['water']); shapely.prepare(river); wetHouse = np.zeros(len(g), bool); q = np.flatnonzero(shapely.intersects(river, g)); wetHouse[q] = shapely.area(shapely.intersection(g[q], river)) > 0.3 * area[q]
flatOnes = ok & ((seen[:, 2] < 2.6) | ((seen[:, 1] < 3.2) & (seen[:, 3] < 0.2))); log('not a house (a pool, a playground ...):', int(flatOnes.sum()), ' in the water:', int((wetHouse & ~drop).sum())); drop |= flatOnes | wetHouse
h = np.where(ok, np.clip(np.where(h > 1, np.maximum(new, 2.8), new), 2.8, 330), h)

def piece_(height, unit, p, out):      # one plain house
    global tris, count
    p = shapely.Polygon(p.exterior, [q for q in p.interiors if shapely.Polygon(q).area > (25 if unit < 0.3 else 420)])
    r = rings(p, unit); out += [round(height * 10), *r]; n = shapely.get_num_coordinates(p) - r[0]; tris += 3 * n + 2 * r[0] - 4; count += 1
NEAR = 850; SIGHTS = [(-20, -590, 420), (885, 985, 520), (2321, 1877, 560), (2414, 3196, 560), (4624, 414, 560), (1230, -1175, 560)]      # close to where you land, every house is its own house
near = far < NEAR; mid_ = np.zeros(len(g), bool)
for x, z, r_ in SIGHTS: mid_ |= np.hypot(xy[:, 0] - x, xy[:, 1] - z) < r_
mid_ &= ~near; tris = count = 0

# ---------- famous buildings: their real shape ----------
names_ = np.array([(r['names'] or {}).get('primary') or '' for r in rows], dtype=object); cls_ = np.array([r['class'] or '' for r in rows], dtype=object)
OLD = {'cathedral', 'church', 'chapel', 'religious', 'monastery', 'castle', 'palace', 'museum', 'library', 'temple', 'mosque', 'synagogue', 'train_station', 'government', 'college', 'monument', 'civic', 'public'}
# roofs: 0 zinc, 1 slate, 2 gold, 3 old copper (green), 4 white stone, 5 lead, 6 orange tiles, 7 glass, 8 stone.   walls: 0 a normal house, 1 old stone with tall windows, 2 glass, 3 plain stone
ROOF = [('Sacré-Cœur', 4), ('Église du Dôme', 2), ('Opéra Garnier', 3), ('Grand Palais', 7), ('Orsay', 7), ('Gare du Nord', 7), ('Gare ', 7), ('Halle', 7), ('Canopée', 7), ('Cirque', 1), ('Panthéon', 5), ('Madeleine', 3), ('Colonne', 3), ('Obélisque', 2), ('Arc de Triomphe du', 8), ('Bourse de Commerce', 7), ('Galeries Lafayette', 7), ('Philharmonie', 5), ('Fondation Louis', 7)]
MODERN = r"Philharmonie|Fondation Louis|Tribunal de Paris|Accor Arena|Parc des Princes|Cité des [Ss]ciences|Palais des Congrès|Canopée|Maison de la Radio|Institut du Monde|Gare Montp|Gare de Paris-B|Court Philippe|Court Suzanne|Stade "
def look(i, top):
    n, c_ = names_[i], cls_[i]; roof = next((v for k_, v in ROOF if k_ in n), None); old = c_ in OLD or roof is not None or re.search(r'Palais|Hôtel d|Église|Théâtre|Chapelle|Institut|Invalides|Louvre|Colonne|Obélisque|Fontaine', n); wall = 1 if old and top < 130 else 2 if top > 50 else 0
    if rows[i]['id'][:8] in ('71c9f447', '8baa466e'): wall, roof = 2, 4      # the Grande Arche: white and glass
    if re.search(MODERN, n) or c_ in ('stadium', 'grandstand'): wall, roof = 2, roof if roof is not None else 5
    if re.search(r'Colonne|Obélisque|Arc de|Fontaine|Sacré-Cœur', n): wall = 3
    return wall << 2 | (roof if roof is not None else 1 if old else 5 if wall == 2 else 0) << 4 | (i % 90) << 8
solid = []; FINE = 0.25; paint = 0
def put(p, base, top, y=None, kind=0, tip=0):      # kind: 0 = flat roof, 1 = every corner has its own height, 2 = a point, 3 = a dome
    global tris
    if p.area > 500 and kind == 0: p = shapely.buffer(shapely.buffer(p, 0.9, join_style='mitre'), -0.9, join_style='mitre')      # tiny folds in a big wall: away, or there is no place for windows
    for q in polygons(np.array([shapely.simplify(p, 0.35 if kind > 1 else 0.2 if p.area < 120 or kind == 1 else 0.5 if p.area < 500 else 0.9)])):
        if q.area < 1.2: continue
        q = orient(shapely.Polygon(q.exterior, [k_ for k_ in q.interiors if shapely.Polygon(k_).area > 6] if kind < 2 else [])); rr = [1 + len(q.interiors)]
        for ring in [q.exterior, *q.interiors]:
            a = np.array(ring.coords)[:-1]; c_ = np.round(a[:, :2] / FINE).astype(int); c_ = np.column_stack([c_, np.round(y(a) * 10).astype(int)]) if y else c_; rr += [len(c_), *c_.ravel().tolist()]
        solid.extend([kind + paint, round(top * 10), round(base * 10), round(tip * 10), *rr]); tris += 3 * shapely.get_num_coordinates(q)
def strips(p, along, base, top, rise, profile, cuts):      # cut the roof in strips, for roofs like a tent or a tunnel
    a = np.array(shapely.minimum_rotated_rectangle(p).exterior.coords); e = [a[1] - a[0], a[2] - a[1]]; l = [np.hypot(*v) for v in e]; k_ = (0 if l[0] > l[1] else 1); k_ = 1 - k_ if along == 'across' else k_; d = e[k_] / l[k_]; n = np.array([-d[1], d[0]]); o = a[:4].mean(0); w = l[1 - k_] / 2
    up = lambda q: top - rise + rise * np.interp((q[:, :2] - o) @ n / w, cuts, profile)
    for s_, t_ in zip(cuts[:-1], cuts[1:]):
        f = lambda v: n * w * v * (1.01 if abs(v) == 1 else 1); put(shapely.intersection(p, shapely.Polygon([o - d * 2 * l[k_] + f(s_), o + d * 2 * l[k_] + f(s_), o + d * 2 * l[k_] + f(t_), o - d * 2 * l[k_] + f(t_)])), base, top, up, 1)
def piece(p, r, top):
    base = r['min_height'] or 0; s_, rise, size = r['roof_shape'], r['roof_height'], math.sqrt(p.area)
    if top - base < 0.3: return
    rise = min(rise or {'gabled': size * 0.25, 'hipped': size * 0.25, 'dome': size * 0.5, 'round': size * 0.3, 'pyramidal': size * 0.6, 'skillion': 2, 'onion': size * 0.9}.get(s_, 0), top - base)
    if s_ == 'skillion' and r['roof_direction'] is not None and rise > 0.4:
        a = math.radians(r['roof_direction']); e, n = math.sin(a), math.cos(a); d = np.array([(e + n) * K, (e - n) * K]); t = np.array(p.exterior.coords)[:, :2] @ d; lo, hi = t.min(), t.max(); put(p, base, top, lambda q: top - rise * (q[:, :2] @ d - lo) / max(0.1, hi - lo), 1)
    elif s_ in ('gabled', 'hipped', 'half_hipped', 'gambrel', 'mansard', 'saltbox') and rise > 0.8 and size > 3: strips(p, r['roof_orientation'], base, top, rise, [0, 1, 0], [-1, 0, 1])
    elif s_ == 'round' and rise > 0.8: strips(p, r['roof_orientation'], base, top, rise, [0, 0.66, 0.94, 0.94, 0.66, 0], [-1, -0.75, -0.33, 0.33, 0.75, 1])
    elif s_ == 'pyramidal' and rise > 0.8: put(p, base, top, None, 2, rise)
    elif s_ in ('dome', 'onion') and rise > 0.8: put(p, base, top, None, 3, rise)
    else: put(p, base, top)
t = pq.read_table(f'{MAPS}/building_part.parquet', columns=['geometry', 'building_id', 'height', 'num_floors', 'min_height', 'is_underground', 'roof_shape', 'roof_height', 'roof_direction', 'roof_orientation']); prow = t.drop(['geometry']).to_pylist(); parts = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn)
c = shapely.centroid(parts); pxy = np.column_stack([shapely.get_x(c), shapely.get_y(c)]); pin = L1.has(pxy, 60); ph = np.full((len(parts), 4), np.nan); ph[pin] = L1.measure(parts[pin])
index = {r['id']: i for i, r in enumerate(rows)}; groups = {}
for i, r in enumerate(prow):
    k_ = index.get(r['building_id'])
    if k_ is not None and not r['is_underground']: groups.setdefault(k_, []).append(i)
SELF = ('Colonne Vendôme', 'Colonne de Juillet', 'Obélisque de Louxor', 'Notre-Dame de Paris', 'Arc de Triomphe de', 'Pyramide', 'Tour Eiffel')      # we have our own models of these
# these get a roof made of laser points: too special for a flat block
DRAPE = re.compile(r"Palais du Louvre|^Grand Palais|^Petit Palais|^Musée d'Orsay|Gare du Musée|Palais de Chaillot|^Gare du Nord|^Gare de l|^Gare de Lyon|^Gare d'Aust|^Gare Saint-L|Institut de France|Bourse de Commerce|Sulpice|Trinité|Vincent-de-Paul|Hôtel des Invalides|Louis des Invalides|Hôtel de la Marine|Hôtel de Crillon|Samaritaine|Galeries Lafayette|^Printemps|^Philharmonie|Fondation Louis V|Palais de l'Élysée|Tribunal de|Théâtre du Ch|Théâtre de la Ville|Hôtel de la Monnaie|France, Richelieu|[ÉE]cole [Mm]ilitaire|Opéra Garnier|Palais Brongniart|Palais de la Bourse|Palais de Tokyo|Bibliothèque Sainte-Gen|^Sorbonne|Salpêtrière|Hôtel de Ville|Hôtel de ville|Conseil d'|Palais-Royal|Palais Royal|Accor Arena|Parc des Princes|Grande [Hh]alle|Cité des [Ss]ciences|Palais des Congrès|Canopée|Maison de la Radio|Institut du Monde|Gare Montp|Gare de Paris-B|Palais Galliera|Musée Guimet|Cirque d'Hiver|Court Philippe|Court Suzanne|Stade Charl|Stade Jean-B|Stade de France|Muséum|Grande [Gg]alerie|Manufacture|Val-de-Gr")
isOpera = np.array(['Opéra Garnier' in q for q in names_]) & (area > 5000)
drape = [i for i in np.flatnonzero(~isOpera & (out(xy) < 1.25) & (np.abs(xy).max(1) < 7900) & ~drop & L1.has(xy, 150) & (area > 260)) if not any(q in names_[i] for q in SELF) and ((DRAPE.search(names_[i]) and area[i] > 500) or (cls_[i] in ('church', 'cathedral', 'chapel', 'synagogue') and area[i] > 380) or (cls_[i] in ('stadium', 'grandstand') and area[i] > 1500))]
used = 0; own = np.zeros(len(g), bool)
for k_, ids in groups.items():
    if any(q in names_[k_] for q in SELF) or (len(ids) < 6 and area[k_] > 380 and L1.has(xy[k_:k_ + 1], 150)[0] and out(xy[k_:k_ + 1])[0] < 1.25 and (DRAPE.search(names_[k_]) or cls_[k_] in ('church', 'cathedral', 'chapel', 'synagogue'))) or not L1.has(xy[k_:k_ + 1], 60)[0] or (out(xy[k_:k_ + 1])[0] > 1.15 and max(prow[i]['height'] or 0 for i in ids) < 70) or np.abs(xy[k_]).max() > 7900 or names_[k_] in ('Opéra Garnier', 'Grand Palais', 'Palais du Louvre', 'Hôtel des Invalides', 'Hôtel de Ville', 'Hôtel de ville de Paris', 'Hôtel de Ville de Paris') or wetHouse[k_]: continue
    tops = {i: prow[i]['height'] or (ph[i, 2] if ph[i, 2] > 2.5 else None) or (prow[i]['num_floors'] or 0) * 3.2 or h[k_] for i in ids}; low = [i for i in ids if (prow[i]['min_height'] or 0) < 8]
    if not low or shapely.area(shapely.union_all(shapely.make_valid(parts[low]))) < area[k_] * 0.55: continue
    own[k_] = True; used += 1; paint = look(k_, max(tops.values()))
    for i in ids: piece(parts[i], prow[i], tops[i])
green_ = np.zeros(len(g), bool); green_[STRtree(shapely.points(xy)).query(shapes['park'], predicate='intersects')[1]] = True; green_[STRtree(shapely.points(xy)).query(shapes['wood'], predicate='intersects')[1]] = True; green_ |= (np.hypot(xy[:, 0] - 2447, xy[:, 1] - 3291) < 95) & (area < 1100); green_ &= (out(xy) < 1.3) & ~own & ~drop & (np.abs(xy).max(1) < 7900) & (area < 1500) & (h < 20) & ~np.isin(cls_, ['apartments', 'residential', 'office'])
for i in np.flatnonzero(green_):      # little houses and chapels in parks: old stone, no shops
    paint = (1 if h[i] > 5.5 else 3) << 2 | 1 << 4 | (i % 90) << 8; own[i] = True
    strips(shapely.simplify(g[i], 0.4), 'along', 0, h[i] + 0.6, min(2.6, h[i] * 0.3), [0, 1, 0], [-1, 0, 1]) if len(shapely.get_coordinates(shapely.simplify(g[i], 0.4))) < 7 else put(g[i], 0, h[i])
for i in np.flatnonzero(isOpera)[:1]:      # the Opéra: every part has the size that the laser measured. u = from the front door to the back, v = from left to right
    own[i] = True; O, U, V = np.array([2993.25, 860.4]), np.array([0.48894, -0.87232]), np.array([0.87232, 0.48894])
    box = lambda a, b, c, d: shapely.Polygon([O + U * q + V * w for q, w in ((a, c), (b, c), (b, d), (a, d))]); disc = lambda u, v, r_, n=28: shapely.Polygon([O + U * (u + r_ * math.cos(t)) + V * (v + r_ * math.sin(t)) for t in np.arange(n) / n * 2 * math.pi])
    style = lambda wall, roof: wall << 2 | roof << 4 | 7 << 8
    paint = style(1, 0); parts_ = ((-76, -20, -29.5, 29.5, 29), (-20, 48, -29.5, 29.5, 30), (48, 62, -25, 25, 28))
    for q in polygons(np.array([shapely.difference(g[i], shapely.union_all([box(*q[:4]) for q in parts_]))])): put(q, 0, 24.5)
    for a, b, c, d, top in parts_: put(shapely.intersection(g[i], box(a, b, c, d)), 0, top)
    paint = style(3, 4); put(shapely.intersection(g[i], box(-76, -61, -30, 30)), 27.6, 30.6); put(box(5.4, 47.1, -28.6, 28.6), 47.6, 49.6); put(disc(-2, 0, 18.8), 37, 38.6)
    paint = style(3, 3); strips(box(6, 46.5, -28, 28), 'across', 24, 64.5, 15, [0, 1, 0], [-1, 0, 1]); put(disc(-2, 0, 18), 24, 38); put(disc(-2, 0, 17.6), 38, 48.5, None, 3, 10); put(disc(-2, 0, 3.6, 16), 46, 51); paint = style(3, 2); put(disc(-2, 0, 3.9, 16), 51, 54, None, 3, 2.9)
    for s_ in (-1, 1):
        paint = style(1, 3); put(disc(-6, 41 * s_, 8.6), 0, 27); paint = style(3, 4); put(disc(-6, 41 * s_, 9), 26.2, 27.4); paint = style(3, 3); put(disc(-6, 41 * s_, 8.4), 27.4, 33.4, None, 3, 6); put(disc(-6, 41 * s_, 1.5, 12), 33, 36, None, 2, 1.6)
        paint = style(3, 2); put(disc(-68, 23 * s_, 1.9, 10), 30.5, 36.5, None, 2, 5); put(disc(6.8, 26 * s_, 1.2, 10), 49, 55, None, 2, 5)      # the golden statues
    paint = style(3, 2); put(disc(7, 0, 1.3, 10), 63.5, 72, None, 2, 7)
log('houses in parks', int(green_.sum()), 'numbers', len(solid))
loose = [i for i, r in enumerate(prow) if r['building_id'] not in index and pin[i] and out(pxy[i:i + 1])[0] < 1 and (r['height'] or 0) > 5]; log('buildings made of parts', used, 'of', len(groups), 'parts without a house', len(loose), 'numbers', len(solid))
inside_0 = lambda X, Z, P: shapely.contains_xy(P, X, Z)
def roofOf(i):      # a roof from laser points: few triangles where it is flat, many where it is not
    P = polygons(np.array([shapely.simplify(shapely.buffer(shapely.buffer(g[i], 1.2, join_style='mitre'), -1.2, join_style='mitre') if area[i] > 4000 else g[i], 1.3 if area[i] > 4000 else 0.7)])); P = shapely.MultiPolygon([shapely.Polygon(q.exterior, [v for v in q.interiors if shapely.Polygon(v).area > 30]) for q in P if q.area > 40]); x0, z0, x1, z1 = P.bounds; X, Z = np.meshgrid(np.arange(math.floor(x0) - 2, x1 + 3), np.arange(math.floor(z0) - 2, z1 + 3)); q = np.column_stack([X.ravel(), Z.ravel()]); px = L1.px(q) - 0.5
    H = nd.map_coordinates(L1.h[:], [px[:, 1], px[:, 0]], order=1, output='f4').reshape(X.shape) / 10; ins = shapely.contains_xy(shapely.buffer(P, -1.6), X, Z); ins = ins if ins.sum() > 50 else shapely.contains_xy(P, X, Z); idx = nd.distance_transform_edt(~ins, return_distances=False, return_indices=True); H = nd.median_filter(H, 3); H = np.maximum(H[idx[0], idx[1]], 2.8); H = nd.median_filter(H, 5)
    if look(i, 20) >> 4 & 15 == 7 and (H > 7).sum() > 0.3 * inside_0(X, Z, P).sum(): idx = nd.distance_transform_edt(H < 7, return_distances=False, return_indices=True); H = H[idx[0], idx[1]]      # the laser went through the glass
    H = nd.gaussian_filter(nd.median_filter(H, 19), 1.5) if look(i, 20) >> 4 & 15 == 7 and 'Orsay' not in names_[i] and 'Palais' not in names_[i] else H; inside_ = shapely.contains_xy(P, X, Z)
    val = lambda p: H[np.clip(np.round(p[:, 1] - Z[0, 0]).astype(int), 0, H.shape[0] - 1), np.clip(np.round(p[:, 0] - X[0, 0]).astype(int), 0, H.shape[1] - 1)]
    edge, high = [], []      # the top of every wall is level, like in real life
    for q_ in P.geoms:
        for ring in [q_.exterior, *q_.interiors]:
            a = np.array(ring.coords)[:, :2]; walls_ = []
            for u, v in zip(a[:-1], a[1:]):
                l = np.hypot(*(v - u)); d = (v - u) / max(l, 1e-6); inn = np.array([-d[1], d[0]]); inn = inn if shapely.contains_xy(P, *((u + v) / 2 + inn * 0.5)) else -inn; n = max(1, round(l / 14)); part = []
                for k_ in range(n): t_ = (k_ + np.linspace(0.1, 0.9, 8)) / n; m_ = float(np.percentile(val(np.concatenate([u + (v - u) * t_[:, None] + inn * w_ for w_ in (1.5, 2.5)])), 40)); part.append([k_ / n, (k_ + 1) / n, m_])
                glued = [part[0] + [1]]
                for b_ in part[1:]:
                    o_ = glued[-1]
                    if abs(o_[2] - b_[2]) < 2.2: o_[2] = (o_[2] * o_[3] + b_[2]) / (o_[3] + 1); o_[1] = b_[1]; o_[3] += 1
                    else: glued.append(b_ + [1])
                walls_ += [(u + (v - u) * s_, u + (v - u) * e_, m_) for s_, e_, m_, _ in glued]
            for k_ in range(len(walls_)):      # a short wall takes the height of its neighbor
                if np.hypot(*(walls_[k_][1] - walls_[k_][0])) < 3: walls_[k_] = (*walls_[k_][:2], walls_[k_ - 1][2])
            for k_, (u, v, m_) in enumerate(walls_):
                l = np.hypot(*(v - u)); edge.append(u[None]); high.append([min(m_, walls_[k_ - 1][2])]); t_ = np.unique(np.r_[0.5 / l, np.linspace(0, 1, max(2, round(l / 7) + 1))[1:-1], 1 - 0.5 / l]) if l > 2 else np.zeros(0); edge.append(u + (v - u) * t_[:, None]); high.append([m_] * len(t_))
    ring2 = shapely.segmentize(shapely.buffer(P, -1.1, join_style='mitre'), 4); q = shapely.get_coordinates(ring2); edge_, high_ = np.concatenate(edge), np.concatenate(high); q = q[shapely.contains_xy(P, *q.T)]
    if len(q): dd, ii = cKDTree(edge_).query(q, 3); w_ = 1 / (dd + 0.3); edge.append(q); high.append(np.maximum((high_[ii] * w_).sum(1) / w_.sum(1), high_[ii[:, 0]]) + 0.5)
    edge = np.round(np.concatenate(edge), 2); high = np.concatenate(high); u = np.unique(np.round(edge, 1), axis=0, return_index=True)[1]; edge, high = edge[u], high[u]
    pts = edge; ys = high; most = min(5200, 400 + int(area[i] * 0.16)); inside_ &= shapely.contains_xy(shapely.buffer(P, -2.3), X, Z); G = np.column_stack([X[inside_], Z[inside_]]).astype(float); HG = H[inside_]; B = 5
    for _ in range(14):
        e = np.abs(np.nan_to_num(LinearNDInterpolator(pts, ys, 0)(G)) - HG); m = e > 0.9
        if not m.any() or len(pts) > most: break
        cellId = (np.floor(G[:, 0] / B) * 100003 + np.floor(G[:, 1] / B)).astype('i8'); o = np.lexsort((-e, cellId)); first = np.r_[True, cellId[o][1:] != cellId[o][:-1]]; w = o[first]; w = w[e[w] > 0.9]; w = w[np.argsort(-e[w])][:max(60, len(pts) // 2)]; pts = np.concatenate([pts, G[w]]); ys = np.concatenate([ys, HG[w]]); B = max(2, B - 0.5)
    pts, u = np.unique(pts, axis=0, return_index=True); ys = ys[u]; T = Delaunay(pts).simplices; m = pts[T].mean(1); T = T[shapely.contains_xy(shapely.buffer(P, 0.05), *m.T)]; a, b, c_ = pts[T[:, 0]], pts[T[:, 1]], pts[T[:, 2]]; cr = (b[:, 0] - a[:, 0]) * (c_[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c_[:, 0] - a[:, 0]); T = T[np.abs(cr) > 0.02]; cr = cr[np.abs(cr) > 0.02]; T = np.where((cr > 0)[:, None], T[:, [0, 2, 1]], T)
    for _ in range(8):      # super thin triangles at the edge would hide the real wall: away with them
        E_ = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]).astype('i8'); k_ = E_[:, 0] * 1000003 + E_[:, 1]; rim = ~np.isin(E_[:, 1] * 1000003 + E_[:, 0], k_); rim = rim.reshape(3, -1).any(0); a, b, c_ = pts[T[:, 0]], pts[T[:, 1]], pts[T[:, 2]]; long_ = np.maximum(np.maximum(np.hypot(*(b - a).T), np.hypot(*(c_ - b).T)), np.hypot(*(a - c_).T))
        thin_ = rim & (np.abs((b[:, 0] - a[:, 0]) * (c_[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c_[:, 0] - a[:, 0])) / long_ < 0.06)
        if not thin_.any(): break
        T = T[~thin_]
    cnt = {}      # the sides where the roof stops: there we build a wall
    for t_ in T:
        for a_, b_ in ((0, 1), (1, 2), (2, 0)): e_ = (int(t_[a_]), int(t_[b_])); cnt[e_] = 1
    wall = [e_ for e_ in cnt if (e_[1], e_[0]) not in cnt]; top = float(np.percentile(HG, 98)); ox, oz = round((x0 + x1) / 2), round((z0 + z1) / 2); rr = [v for q_ in P.geoms for v in rings(q_, FINE)]
    return dict(look=int(look(i, top)), x=ox, z=oz, pts=b64(np.round(np.column_stack([pts[:, 0] - ox, pts[:, 1] - oz, ys]) * 10).astype('<i2')), tri=b64(T.astype('<u2')), wall=b64(np.array(wall, '<u2')), rings=b64(np.array(rr, '<i2'))), len(T), names_[i] or cls_[i], round(top)
q = np.flatnonzero(own); t_ = STRtree(g[q]); a_, b_ = t_.query(g, predicate='intersects'); m = a_ != q[b_]; a_, b_ = a_[m], q[b_[m]]; same = np.zeros(len(g)); np.add.at(same, a_, shapely.area(shapely.intersection(g[a_], g[b_]))); twice = (same > 0.5 * area) & ~own; log('drawn two times on the map', int(twice.sum())); drop |= twice | np.array([r['id'][:8] == '6e334492' for r in rows])      # (that one is the air in the hole of the Grande Arche)
LD = np.array([(2.2215, 48.8835), (2.2525, 48.8975)]); ld = turn(np.array([[a, b] for a in LD[:, 0] for b in LD[:, 1]])); el, nl = (xy[:, 0] + xy[:, 1]) * K, (xy[:, 0] - xy[:, 1]) * K; e4, n4 = (ld[:, 0] + ld[:, 1]) * K, (ld[:, 0] - ld[:, 1]) * K      # La Défense: all modern glass offices
modern = (el > e4.min()) & (el < e4.max()) & (nl > n4.min()) & (nl < n4.max()) & ~own & ~drop & ((h > 24) | (area > 1500) | np.isin(cls_, ['office', 'commercial', 'retail']))
for i in np.flatnonzero(modern): paint = 2 << 2 | (5 if i % 3 else 8) << 4 | (i % 90) << 8; put(g[i], 0, h[i]); own[i] = True
log('modern buildings in La Défense', int(modern.sum()))
drape = [i for i in drape if not own[i] and not drop[i]]; own |= np.array([('Pompidou' in n and a > 5000) or any(q in n for q in SELF[:3]) for n, a in zip(names_, area)])      # (the game builds the Centre Pompidou itself)
with multiprocessing.get_context('fork').Pool(4) as pool: made = pool.map(roofOf, drape, 2)
log('laser roofs', len(made), 'triangles', sum(m[1] for m in made), sorted([m[1:] for m in made], key=lambda q: -q[0])[:45]); roofs = [m[0] for m in made]; own[drape] = True
def tidy(d):      # a piece that is hidden in a bigger piece: away. A tower on a roof: it starts at the roof, so no wall is drawn two times
    L, i = [], 0
    while i < len(d):
        at = i; k_, top, base, tip, n = d[i:i + 5]; i += 5; rr = []; w = 3 if k_ & 3 == 1 else 2
        for _ in range(n): m_ = d[i]; rr.append(np.array(d[i + 1:i + 1 + w * m_]).reshape(-1, w)); i += 1 + w * m_
        L.append([d[at:i], shapely.make_valid(shapely.Polygon(rr[0][:, :2] * FINE, [q[:, :2] * FINE for q in rr[1:]])), min(q[:, 2].min() for q in rr) if w == 3 else top - tip, top, base, k_ & 3])
    P = np.array([q[1] for q in L]); T = STRtree(P); A_, B_ = T.query(P, predicate='intersects'); keep = A_ != B_; A_, B_ = A_[keep], B_[keep]; part = shapely.area(shapely.intersection(P[A_], P[B_])) / np.maximum(shapely.area(P[A_]), 0.01); gone_, lift = set(), {}
    for a, b, c in zip(A_, B_, part):
        if c < 0.97 or a in gone_ or b in gone_ or L[b][5] > 1: continue
        if L[a][2:] == L[b][2:] and P[a].area < P[b].area * 0.97: yard = sum(shapely.Polygon(q).area for q_ in shapely.get_parts(P[a]) if q_.geom_type == 'Polygon' for q in q_.interiors); gone_.add(b if P[b].area - P[a].area < yard * 1.25 else a); continue      # the one with the courtyards is the real one
        if L[a][3] <= L[b][2] and L[a][4] >= L[b][4]: gone_.add(a)
        elif L[a][5] < 2 and P[a].area > P[b].area * 0.97 and L[a][4] >= L[b][4] and (L[a][3], L[a][2], a) < (L[b][3], L[b][2] + 10, b): gone_.add(a)      # two times the same piece: the highest one stays
        elif L[b][5] < 2 and L[a][3] > L[b][2] + 5 and L[a][2] >= L[b][2] and L[a][4] < L[b][2] - 10 and L[b][4] <= L[a][4]: lift[a] = max(lift.get(a, 0), L[b][2] - 5)
    for a, y_ in lift.items(): L[a][0][2] = int(y_)
    log('pieces', len(L), 'hidden', len(gone_), 'start on a roof', len(lift)); return [v for i, q in enumerate(L) if i not in gone_ for v in q[0]]
solid = tidy([int(v) for v in solid])
solidData = b64(np.array(solid, '<i2')); log('exact', len(solidData) // 1024, 'KB', 'roofs', len(json.dumps(roofs)) // 1024, 'KB')

near &= ~drop & ~own; mid_ &= ~drop & ~own; ints = []
for p, height in zip(shapely.simplify(g[near], 0.9), h[near]):
    for q in polygons(np.array([p])): piece_(height, 0.1, q, ints)
nearData = b64(np.array(ints, '<i2')); log('near', count, 'buildings', tris, 'triangles', len(nearData) // 1024, 'KB'); ints = []
for p, height in zip(shapely.simplify(g[mid_], 0.7), h[mid_]):
    for q in polygons(np.array([p])):
        if q.area > 30: piece_(height, FINE, q, ints)
midData = b64(np.array(ints, '<i2')); log('mid', count, 'buildings', tris, 'triangles', len(midData) // 1024, 'KB')
ints = []; groups = {}
for i in np.flatnonzero((far >= NEAR) & ~drop & ~own & ~mid_):       # 0 = close to the tower, 1 = Paris, 2 = the towns around Paris, 3 = far outside
    zone = 0 if far[i] < 2300 else 1 if inParis[i] else 3 if outside[i] else 2; step = (4.5, 6, 11, 16)[zone]
    groups.setdefault((zone, int(xy[i, 0] // TILE), int(xy[i, 1] // TILE), round(h[i] / step) if h[i] < 60 else -i), []).append(i)
def join(item):                                        # glue the houses of one neighbourhood together
    (zone, *_), ids = item; ids = np.array(ids); grow, eps, small = ((0.8, 1.2, 70), (1.6, 2.2, 150), (4.0, 4.6, 380), (8.0, 9.0, 900))[zone]
    u = shapely.buffer(shapely.union_all(shapely.buffer(g[ids], grow, join_style='mitre', quad_segs=1)), -grow, join_style='mitre')
    u = polygons(np.array([shapely.simplify(u, eps)])); return float(np.average(h[ids], weights=area[ids])), shapely.to_wkb(u[shapely.area(u) > small])
with multiprocessing.get_context('fork').Pool(4) as pool:
    for mean, shapes_ in pool.imap(join, list(groups.items()), 32):
        for p in shapely.from_wkb(shapes_): piece_(mean, UNIT, p, ints)
farData = b64(np.array(ints, '<i2')); log('all', count, 'blocks', tris, 'triangles', len(farData) // 1024, 'KB')

# ---------- trees: every real tree, with its real height ----------
def tops(las, size, lo):      # the highest spots of the tree tops
    H = las.h.astype('f4') * las.tree; H = nd.gaussian_filter(H, 1.0 / las.s); m = (H == nd.maximum_filter(H, size)) & (H > lo * 10) & las.tree; y, x = np.nonzero(m); e, n = las.w + (x + 0.5) * las.s, las.n - (y + 0.5) * las.s; return np.column_stack([(e + n) * K, (e - n) * K]), las.h[y, x] / 10
t = pq.read_table(f'{MAPS}/land.parquet', columns=['geometry', 'class'], filters=[('class', '=', 'tree')]); p = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn); p = np.column_stack([shapely.get_x(p), shapely.get_y(p)]); p = p[out(p) < 2.2]; rng = np.random.default_rng(7)
i1 = L1.has(p, 10); H1 = nd.maximum_filter(L1.h * L1.tree, 5); raw = nd.maximum_filter(np.where(L1.house, 0, L1.h), 3); ph_ = np.zeros(len(p)); ph_[i1] = L1.at(H1, p[i1]) / 10; r1 = np.zeros(len(p)); r1[i1] = L1.at(raw, p[i1]) / 10; H2 = nd.maximum_filter(L2.h * L2.tree, 3); o2 = ~i1 & L2.has(p, 10); ph_[o2] = L2.at(H2, p[o2]) / 10
young = (ph_ < 3) & (r1 > 2) & (r1 < 9); ph_[young] = r1[young]; keep_ = ph_ > 2; log('trees on the map', len(p), 'really there', int(keep_.sum())); p, ph_ = p[keep_], ph_[keep_]
a, ah = tops(L1, 7, 4); b, bh = tops(L2, 5, 5); m = ~L1.has(b, 10); b, bh = b[m], bh[m]; q = np.concatenate([a, b]); qh = np.concatenate([ah, bh]); log('tree tops', len(a), len(b)); m = (out(q) < 2.2) & shapely.contains_xy(CITY, *q.T); q, qh = q[m], qh[m]
far_, _ = cKDTree(p).query(q, distance_upper_bound=4.5); q, qh = q[far_ > 4.4], qh[far_ > 4.4]; wood = np.zeros(len(q), bool); wood[STRtree(shapely.points(q)).query(shapes['wood'], predicate='intersects')[1]] = True
dq = np.hypot(*q.T); m = (wood & (dq > 2600) & (rng.random(len(q)) < 0.6)) | (~wood & (out(q) > 1.05) & (rng.random(len(q)) < 0.65)); q, qh = q[~m], qh[~m]; log('new trees', len(q)); p, ph_ = np.concatenate([p, q]), np.concatenate([ph_, qh]); m = shapely.contains_xy(CITY, *p.T) & ~((np.abs(p) < 66).all(axis=1)); p, ph_ = p[m], ph_[m]
pts = shapely.points(p); bad = np.zeros(len(p), bool)
for block in (shapes['water'], g[near | mid_]): bad[STRtree(pts).query(block, predicate='intersects')[1]] = True
p, ph_ = p[~bad], ph_[~bad]; key = np.floor(p / 4).astype(int); u = np.unique(key, axis=0, return_index=True)[1]; p, ph_ = p[u], ph_[u]      # not two trees in the same spot
tile = np.floor(p / TREE_TILE).astype(int); order = np.lexsort((tile[:, 1], tile[:, 0])); p, ph_, tile = p[order], ph_[order], tile[order]; heads, start = np.unique(tile, axis=0, return_index=True); full = np.diff([*start, len(p)]); m = rng.random(len(p)) < np.repeat(np.minimum(1, 1500 / full), full); p, ph_, tile = p[m], ph_[m], tile[m]; heads, start = np.unique(tile, axis=0, return_index=True)
sizes = np.diff([*start, len(p)]); small = np.column_stack([np.clip(np.floor((p - tile * TREE_TILE) / 2), 0, 249), np.clip(np.round(ph_ * 5), 0, 255)]).astype('u1')      # every tree: x, z (2 meters), height (20 cm)
treeHeads = np.column_stack([heads, sizes]).ravel().tolist(); log('trees', len(p), 'most in one square', sizes.max(), 'height', np.percentile(ph_, [5, 25, 50, 75, 95]), len(b64(small)) // 1024, 'KB')

# ---------- bridges over the water, and boats ----------
river = shapely.union_all(shapes['water'][shapely.area(shapes['water']) > 20000]); wide = shapely.buffer(river, -24)
br = polygons(read('infrastructure', of('bridge', 'viaduct', 'movable'))[0]); br = br[shapely.intersects(br, river) & (shapely.area(shapely.intersection(br, river)) > 60)]
bridges = [v for q in polygons(shapely.simplify(br, 0.8)) for v in rings(shapely.Polygon(q.exterior), UNIT)]
boats = []; avoid = shapely.union_all(shapely.buffer(br, 34))
line = polygons(np.array([shapely.difference(wide, avoid)]))
for s in line:
    x0, z0, x1, z1 = s.bounds
    for q in rng.uniform([x0, z0], [x1, z1], (max(4, int((x1 - x0) * (z1 - z0) / 26000)), 2)):
        if len(boats) > 200 or not s.contains(shapely.Point(q)) or any(math.hypot(q[0] - b[0], q[1] - b[1]) < 130 for b in boats): continue
        reach = [min(shapely.LineString([q, q + 900 * np.array([math.sin(a), math.cos(a)])]).intersection(river.boundary).distance(shapely.Point(q)), 900) + min(shapely.LineString([q, q - 900 * np.array([math.sin(a), math.cos(a)])]).intersection(river.boundary).distance(shapely.Point(q)), 900) for a in np.linspace(0, math.pi, 24, endpoint=False)]
        if min(reach) < 260: boats.append([round(float(q[0])), round(float(q[1])), round(float(np.argmin(reach)) * math.pi / 24 + math.pi / 2, 2)])
log('bridges', len(br), 'boats', len(boats))

def write(path, head, name, data):
    text = f"// {head}\nwindow.SD = window.SD || {{}};\nSD.{name} = {json.dumps(data, separators=(',', ':'), ensure_ascii=False)};\n"
    open(f'{OUT}/{path}', 'w').write(text); log(path, len(text) // 1024, 'KB')
write('paris-map.js', 'The real map of Paris, made with tools/make-paris.py.\n// (c) OpenStreetMap contributors, Overture Maps Foundation. This file is a database under the\n// Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n// Everything is turned 45 degrees, so the Eiffel Tower stands straight at 0,0.', 'PARIS_MAP', dict(
    edges=[WEST, EAST, SOUTH, NORTH], unit=UNIT, fine=FINE, near=nearData, mid=midData, far=farData, exact=solidData, roofs=roofs, **layers, bridges=b64(np.array(bridges, '<i2')), boats=boats, treeTile=TREE_TILE, treeHeads=treeHeads, trees=b64(small), places=places))

# ---------- the models ----------
def model(path, unit):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); d = b[28 + n:]; parts, pts = [], []
    for p in j['meshes'][0]['primitives']:
        a = j['accessors'][p['attributes']['POSITION']]; v = j['bufferViews'][a['bufferView']]; pos = np.frombuffer(d, '<f4', a['count'] * 3, v.get('byteOffset', 0) + a.get('byteOffset', 0))
        parts.append([j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor'][:3], a['count']]); pts.append(np.round(pos / unit))
    pts = np.concatenate(pts); log(path.split('/')[-2], 'triangles', len(pts) // 9, pts.reshape(-1, 3).min(0) * unit, pts.reshape(-1, 3).max(0) * unit)
    return dict(unit=unit, parts=[[[round(c, 3) for c in col], n] for col, n in parts], points=b64(pts.astype('<i2')))
mit = open(f'{MODELS}/eiffel-tower/LICENSE').read().strip().replace('\n', '\n// ')
write('landmarks.js', 'Models of famous places, from https://github.com/AlbertAZ1992/every-landmark\n// ' + mit, 'LANDMARKS', dict(
    eiffel=model(f'{MODELS}/eiffel-tower/near.glb', 0.02), arc=model(f'{MODELS}/arc-de-triomphe/near.glb', 0.01), notredame=model(f'{MODELS}/notre-dame/near.glb', 0.01)))
