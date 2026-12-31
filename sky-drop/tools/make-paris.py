"""Turns the real map of Paris and the landmark models into files the game can load.

You only need this to rebuild js/paris-map.js and js/landmarks.js. To play, you don't need it!

    python make-paris.py <folder with the map layers> <every-landmark/models> <where to put the js files>

Needs: pip install pyarrow numpy shapely
Map:    Overture Maps (building, water, land_use, land, infrastructure as .parquet), (c) OpenStreetMap contributors, ODbL
Models: https://github.com/AlbertAZ1992/every-landmark (MIT)
"""
import base64, json, math, multiprocessing, struct, sys, time
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.geometry.polygon import orient

MAPS, MODELS, OUT = sys.argv[1:4]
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
water = read('water', of('water', 'river', 'canal', 'pond', 'lake', 'basin', 'reservoir', 'fishpond', 'reflecting_pool'))[0]
for name, g, eps, small in [
    ('water', water, 1.2, 90), ('quay', shapely.buffer(polygons(shapely.union_all(polygons(water)))[shapely.area(polygons(shapely.union_all(polygons(water)))) > 20000], 8, join_style='mitre'), 2.5, 90),
    ('park', read('land_use', of('park', 'garden', 'recreation_ground', 'cemetery', 'meadow', 'village_green', 'allotments', 'track'))[0], 2.0, 260),
    ('wood', read('land', of('forest', 'wood'))[0], 4.0, 700),
    ('lawn', read('land_use', of('grass', 'flowerbed', 'pitch'))[0], 1.3, 160),
    ('square', read('land_use', of('pedestrian', 'plaza', 'playground'))[0], 1.5, 220)]:
    layers[name], n, shapes[name] = flat(g, eps, small); log(name, len(shapes[name]), 'shapes', n, 'points', len(layers[name]) // 1024, 'KB')

# ---------- buildings: one by one near the tower, joined into street blocks further away ----------
BAD = {'roof', 'shelter', 'houseboat', 'shed', 'garage', 'garages', 'greenhouse'}
g, rows = read('building', lambda r: r['class'] not in BAD and not r['is_underground'], ['height', 'num_floors', 'is_underground'])
c = shapely.centroid(g); xy = np.column_stack([shapely.get_x(c), shapely.get_y(c)]); far = np.hypot(*xy.T); area = shapely.area(g)
ok = shapely.contains_xy(CITY, *xy.T) & (area > 45) & (far > 75); g, xy, far, area = g[ok], xy[ok], far[ok], area[ok]; rows = [r for r, k in zip(rows, ok) if k]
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
NEAR = 850; near = (far < NEAR) & ~drop; ints = []; tris = 0; count = 0
def add(p, height, unit, out):
    global tris, count
    p = shapely.Polygon(p.exterior, [q for q in p.interiors if shapely.Polygon(q).area > (150 if unit < 0.2 else 420)])
    r = rings(p, unit); out += [round(height * 10), *r]; n = shapely.get_num_coordinates(p) - r[0]; tris += 3 * n + 2 * r[0] - 4; count += 1
for p, height in zip(shapely.simplify(g[near], 0.9), h[near]):
    for q in polygons(np.array([p])): add(q, height, 0.1, ints)
nearData = b64(np.array(ints, '<i2')); log('near', count, 'buildings', tris, 'triangles', len(nearData) // 1024, 'KB')
ints = []; groups = {}
for i in np.flatnonzero((far >= NEAR) & ~drop):       # 0 = close to the tower, 1 = Paris, 2 = the towns around Paris, 3 = far outside
    zone = 0 if far[i] < 2300 else 1 if inParis[i] else 3 if outside[i] else 2; step = (6, 10, 14, 16)[zone]
    groups.setdefault((zone, int(xy[i, 0] // TILE), int(xy[i, 1] // TILE), round(h[i] / step) if h[i] < 60 else -i), []).append(i)
def join(item):                                        # glue the houses of one neighbourhood together
    (zone, *_), ids = item; ids = np.array(ids); grow, eps, small = ((1.5, 1.8, 90), (3.2, 3.6, 260), (4.5, 5.0, 420), (8.0, 9.0, 900))[zone]
    u = shapely.buffer(shapely.union_all(shapely.buffer(g[ids], grow, join_style='mitre', quad_segs=1)), -grow, join_style='mitre')
    u = polygons(np.array([shapely.simplify(u, eps)])); return float(np.average(h[ids], weights=area[ids])), shapely.to_wkb(u[shapely.area(u) > small])
with multiprocessing.get_context('fork').Pool(4) as pool:
    for mean, shapes_ in pool.imap(join, list(groups.items()), 32):
        for p in shapely.from_wkb(shapes_): add(p, mean, UNIT, ints)
farData = b64(np.array(ints, '<i2')); log('all', count, 'blocks', tris, 'triangles', len(farData) // 1024, 'KB')

# ---------- trees: the real ones, and some more in the woods ----------
t = pq.read_table(f'{MAPS}/land.parquet', columns=['geometry', 'class'], filters=[('class', '=', 'tree')]); p = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn)
p = np.column_stack([shapely.get_x(p), shapely.get_y(p)]); rng = np.random.default_rng(7); more = []
for name, each in (('wood', 520), ('park', 1500)):
    for s in shapes[name]:
        x0, z0, x1, z1 = s.bounds; n = int((x1 - x0) * (z1 - z0) / each); q = np.column_stack([rng.uniform(x0, x1, n), rng.uniform(z0, z1, n)]); more.append(q[shapely.contains_xy(s, *q.T)])
p = np.concatenate([p, *more]); p = p[(out(p) < 2.2) & shapely.contains_xy(CITY, *p.T) & ~((np.abs(p) < 66).all(axis=1))]
pts = shapely.points(p); bad = np.zeros(len(p), bool)
for block in (shapes['water'], shapes['lawn'][shapely.area(shapes['lawn']) > 900], g[near]): bad[STRtree(pts).query(block, predicate='intersects')[1]] = True
p = p[~bad]; key = np.floor(p / 5).astype(int); p = p[np.unique(key, axis=0, return_index=True)[1]]      # not two trees in the same spot
d = np.hypot(*p.T); p = p[(d < 2600) | (rng.random(len(p)) < 0.6)]
tile = np.floor(p / TREE_TILE).astype(int); order = np.lexsort((tile[:, 1], tile[:, 0])); p, tile = p[order], tile[order]; heads, start = np.unique(tile, axis=0, return_index=True); trees = []
sizes = np.diff([*start, len(p)]); small = np.clip(np.floor((p - tile * TREE_TILE) / 2), 0, 249).astype('u1')
treeHeads = np.column_stack([heads, sizes]).ravel().tolist(); log('trees', len(p), 'most in one square', sizes.max(), len(b64(small)) // 1024, 'KB')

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
    edges=[WEST, EAST, SOUTH, NORTH], unit=UNIT, near=nearData, far=farData, **layers, bridges=b64(np.array(bridges, '<i2')), boats=boats, treeTile=TREE_TILE, treeHeads=treeHeads, trees=b64(small), places=places))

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
