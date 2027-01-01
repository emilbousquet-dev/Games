"""Turns the real map of London and four landmark models into js/london-map.js.

You only need this to rebuild that file. To play, you don't need it!

    python make-london.py <folder with the map layers> <every-landmark/models> <js folder of the game>

Needs: pip install pyarrow numpy shapely
Map:    Overture Maps (building, building_part, segment, water, land_use, land, infrastructure as .parquet), (c) OpenStreetMap contributors, ODbL
Models: https://github.com/AlbertAZ1992/every-landmark (MIT)
"""
import base64, json, math, multiprocessing, struct, sys, time
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
from shapely.geometry.polygon import orient

MAPS, MODELS, OUT = sys.argv[1:4]
LON, LAT, TILE, TREE_TILE, UNIT = -0.08028, 51.51449, 1000, 500, 0.35      # the Gherkin is the middle of the world
KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
WEST, EAST, NORTH, SOUTH = -11300, 8600, -9300, 9200                       # x = east, z = south (meters from the Gherkin)
SIGHTS = [(0, 0, 1000), (-3070, 1520, 420), (-2650, 1230, 350), (330, 1010, 500), (-1250, 80, 380), (-430, 1110, 420), (-3350, 720, 330), (4210, 1050, 480)]      # here every single house keeps its own shape
T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
def turn(xy): return np.column_stack([(xy[:, 0] - LON) * KX, (LAT - xy[:, 1]) * KY])
CITY = shapely.box(WEST, NORTH, EAST, SOUTH); shapely.prepare(CITY)
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def read(name, keep, columns=('class', 'names')):
    t = pq.read_table(f'{MAPS}/{name}.parquet', columns=['geometry', *columns]); rows = t.drop(['geometry']).to_pylist(); ok = [i for i, r in enumerate(rows) if keep(r)]
    return shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)[ok]), turn), [rows[i] for i in ok]
def polygons(g): g = shapely.get_parts(shapely.make_valid(g)); g = shapely.get_parts(g); return g[shapely.get_type_id(g) == 3]
def rings(p, heights=None):      # one shape -> how many rings, then for each ring: how many points, x, z, x, z... (with heights: x, z, y)
    p = orient(p); out = [1 + len(p.interiors)]
    for ring in [p.exterior, *p.interiors]:
        xy = np.array(ring.coords)[:-1]; c = np.round(xy[:, :2] / UNIT).astype(int)
        if heights: c = np.column_stack([c, np.round(heights(xy) * 10).astype(int)])
        out += [len(c), *c.ravel().tolist()]
    return out

# ---------- water, parks, woods, lawns and squares ----------
middle = lambda p: np.hypot(p[:, 0] + 1200, (p[:, 1] - 500) * 1.15) / 6300      # smaller than 1 = the middle of London
def flat(g, eps, smallest):
    g = polygons(shapely.intersection(shapely.union_all(polygons(g)), CITY)); g = polygons(shapely.simplify(g, eps)); g = g[shapely.area(g) > smallest]; m = shapely.centroid(g)
    g = g[(shapely.area(g) > 3000) | (middle(np.column_stack([shapely.get_x(m), shapely.get_y(m)])) < 1)]
    return b64(np.array([v for p in g for v in rings(shapely.Polygon(p.exterior, [h for h in p.interiors if shapely.Polygon(h).area > smallest]))], '<i2')), g
of = lambda *names: (lambda r: r['class'] in names); layers, shapes = {}, {}
water = polygons(read('water', of('water', 'river', 'canal', 'pond', 'lake', 'basin', 'reservoir', 'fishpond', 'reflecting_pool', 'dock'))[0])
for name, g, eps, small in [
    ('water', water, 1.2, 120), ('park', read('land_use', of('park', 'garden', 'recreation_ground', 'cemetery', 'meadow', 'village_green', 'allotments', 'track', 'golf_course', 'common'))[0], 2.0, 300), ('wood', read('land', of('forest', 'wood'))[0], 4.0, 800),
    ('lawn', read('land_use', of('grass', 'flowerbed', 'pitch'))[0], 1.6, 260), ('square', read('land_use', of('pedestrian', 'plaza', 'playground'))[0], 1.5, 250)]:
    layers[name], shapes[name] = flat(g, eps, small); log(name, len(shapes[name]), 'shapes', len(layers[name]) // 1024, 'KB')

# ---------- streets: simple gray lines ----------
WIDE = {'motorway': 15, 'trunk': 13, 'primary': 12, 'secondary': 10, 'tertiary': 8.5, 'residential': 6.5, 'unclassified': 6.5, 'living_street': 5, 'pedestrian': 6}
g, rows = read('segment', lambda r: r['class'] in WIDE, ('class', 'subtype')); big, small = [], []
g = shapely.simplify(g, 1.0); c = shapely.centroid(g); xy = np.column_stack([shapely.get_x(c), shapely.get_y(c)])
for line, r, p, m in zip(g, rows, xy, middle(xy)):
    w = WIDE[r['class']]; pts = np.round(np.array(line.coords)[:, :2] / UNIT).astype(int)
    if len(pts) < 2 or not CITY.contains(shapely.Point(p)) or np.abs(pts).max() > 32000 or (m > 1.25 and w < 8): continue
    (big if w >= 8 else small).extend([round(w * 10), len(pts), *pts.ravel().tolist()])
roads, lanes = b64(np.array(big, '<i2')), b64(np.array(small, '<i2')); log('streets', len(roads) // 1024, len(lanes) // 1024, 'KB')

# ---------- buildings ----------
BAD = {'roof', 'shelter', 'houseboat', 'shed', 'garage', 'garages', 'greenhouse', 'hut', 'carport'}
COLS = ['id', 'class', 'height', 'num_floors', 'is_underground', 'roof_shape', 'has_parts']
g, rows = read('building', lambda r: r['class'] not in BAD and not r['is_underground'], COLS)
c = shapely.centroid(g); xy = np.column_stack([shapely.get_x(c), shapely.get_y(c)]); area = shapely.area(g); ok = shapely.contains_xy(CITY, *xy.T) & (area > 32)
g, xy, area = g[ok], xy[ok], area[ok]; rows = [r for r, k in zip(rows, ok) if k]; h = np.array([r['height'] or (r['num_floors'] * 3.3 + 1.5 if r['num_floors'] else 0) for r in rows]); near = np.zeros(len(g), bool)
for x, z, r in SIGHTS: near |= np.hypot(xy[:, 0] - x, xy[:, 1] - z) < r
cell = lambda p: tuple((p // 300).astype(int)); known = {}
for p, v in zip(xy, h):
    if 4 < v < 45: known.setdefault(cell(p), []).append(v)
mid = {k: float(np.median(v)) for k, v in known.items() if len(v) > 4}; m = middle(xy)
for i in np.flatnonzero(h == 0):      # no height on the map? then it is as tall as its neighbours
    w = mid.get(cell(xy[i]), 16 if m[i] < 0.45 else 11 if m[i] < 1 else 8.5); h[i] = 4.5 if area[i] < 60 else w + (xy[i, 0] * 7 + xy[i, 1] * 3) % 3 - 1.5
log('buildings', len(g), 'with a height', int(sum(1 for r in rows if r['height'] or r['num_floors'])))
# Our own models stand here, so we leave out what the map has: the Gherkin, Big Ben, St Paul's, Tower Bridge, the White Tower, the London Eye
OWN = [shapely.Point(0, 0).buffer(31), None, None, None, None, shapely.LineString([(-2721, 1163), (-2739, 1302)]).buffer(16)]
def find(x, z, r, smallest=0, top=1e9):
    q = [i for i in np.flatnonzero(np.hypot(xy[:, 0] - x, xy[:, 1] - z) < r) if smallest < area[i] < top]; return min(q, key=lambda i: math.hypot(xy[i, 0] - x, xy[i, 1] - z)) if q else None
spots = {}
def place(name, k, x, z, r, smallest, top=1e9):
    i = find(x, z, r, smallest, top); q = shapely.minimum_rotated_rectangle(g[i]); a = np.array(q.exterior.coords); e = [a[1] - a[0], a[2] - a[1]]; e = max(e, key=lambda v: np.hypot(*v)); o = q.centroid
    spots[name] = dict(x=round(o.x, 1), z=round(o.y, 1), long=round(math.atan2(e[0], e[1]), 4), size=[round(float(np.hypot(*v)), 1) for v in (a[1] - a[0], a[2] - a[1])]); OWN[k] = shapely.buffer(g[i], 2); return i
place('pauls', 2, -1252, 75, 90, 4000); place('white', 4, 297, 706, 60, 700, 2000)
parts, prow = read('building_part', lambda r: not r['is_underground'], ['building_id', 'height', 'num_floors', 'min_height', 'is_underground', 'roof_shape', 'roof_height', 'roof_direction', 'roof_orientation'])
c = shapely.centroid(parts); pxy = np.column_stack([shapely.get_x(c), shapely.get_y(c)])
# Big Ben is the tallest part of the parliament. The two towers of Tower Bridge are the tallest parts there
tall = [i for i in range(len(parts)) if (prow[i]['height'] or 0) >= 60 and math.hypot(pxy[i, 0] + 3072, pxy[i, 1] - 1525) < 60]; q = pxy[max(tall, key=lambda i: prow[i]['height'])]; bq = np.array(shapely.minimum_rotated_rectangle(parts[max((i for i in tall if prow[i]['min_height'] and 200 > shapely.area(parts[i]) > 60), key=lambda i: shapely.area(parts[i]), default=tall[0])]).exterior.coords); spots['ben'] = dict(x=round(float(q[0]), 1), z=round(float(q[1]), 1), turn=round(math.atan2(*(bq[1] - bq[0])), 4)); OWN[1] = shapely.Point(*q).buffer(9.5)
tall = np.array([pxy[i] for i in range(len(parts)) if (prow[i]['height'] or 0) >= 64 and math.hypot(pxy[i, 0] - 340, pxy[i, 1] - 1000) < 160]); a, b = tall[np.argmin(tall[:, 1])], tall[np.argmax(tall[:, 1])]; o = (a + b) / 2; spots['bridge'] = dict(x=round(float(o[0]), 1), z=round(float(o[1]), 1), long=round(math.atan2(*(b - a)), 4), far=round(float(np.hypot(*(b - a))), 1)); log('spots', spots)
v = (b - a) / np.hypot(*(b - a)); OWN[3] = shapely.LineString([o - v * 125, o + v * 125]).buffer(15)
OWN = shapely.union_all(OWN); shapely.prepare(OWN); own = lambda p: shapely.contains_xy(OWN, *p.T)

# Houses with parts: the map knows the shape of every piece of the building, also slanted roofs, domes and points
solid = []; tris = 0; look = 0; OLD = {'cathedral', 'church', 'chapel', 'religious', 'monastery', 'castle', 'palace', 'parliament', 'museum', 'library', 'temple', 'mosque', 'synagogue', 'train_station', 'government', 'college', 'school', 'university', 'monument', 'tower'}      # (made of stone, not of glass)
def paint(k, top): glass = top > 42; return 16 * (k % 35) + (4 if glass and top < 110 and (rows[k]['class'] in OLD or math.hypot(xy[k, 0] + 3130, xy[k, 1] - 1580) < 330) else 8 if glass else 0)      # all the pieces of one building have the same color
def put(p, base, top, y=None, kind=0, tip=0):      # kind: 0 = flat roof, 1 = every corner has its own height, 2 = a point, 3 = a dome
    global tris
    for q in polygons(np.array([shapely.simplify(p, 0.25 if kind < 2 else 0.6)])):
        if q.area < 3: continue
        q = shapely.Polygon(q.exterior, [k for k in q.interiors if shapely.Polygon(k).area > 12] if kind < 2 else []); r = rings(q, y); solid.extend([kind + look, round(top * 10), round(base * 10), round(tip * 10), *r]); tris += 3 * shapely.get_num_coordinates(q)
def strips(p, along, base, top, rise, profile, cuts):      # cut the roof in strips, for roofs like a tent or a tunnel
    a = np.array(shapely.minimum_rotated_rectangle(p).exterior.coords); e = [a[1] - a[0], a[2] - a[1]]; l = [np.hypot(*v) for v in e]; k = (0 if l[0] > l[1] else 1); k = 1 - k if along == 'across' else k; d = e[k] / l[k]; n = np.array([-d[1], d[0]]); o = a[:4].mean(0); w = l[1 - k] / 2
    up = lambda xy: top - rise + rise * np.interp((xy[:, :2] - o) @ n / w, cuts, profile)
    for s, t in zip(cuts[:-1], cuts[1:]):
        box = shapely.Polygon([o - d * 2 * l[k] + n * w * s * (1.01 if abs(s) == 1 else 1), o + d * 2 * l[k] + n * w * s * (1.01 if abs(s) == 1 else 1), o + d * 2 * l[k] + n * w * t * (1.01 if abs(t) == 1 else 1), o - d * 2 * l[k] + n * w * t * (1.01 if abs(t) == 1 else 1)])
        put(shapely.intersection(p, box), base, top, up, 1)
def piece(p, r):
    top, base = r['height'] or ((r['num_floors'] or 0) * 3.3) or 0, r['min_height'] or 0; s, rise, size = r['roof_shape'], r['roof_height'], math.sqrt(p.area)
    if top - base < 0.3: return 0
    if size < 6 and top - base < 2: return 0
    rise = min(rise or {'gabled': size * 0.25, 'hipped': size * 0.25, 'dome': size * 0.5, 'round': size * 0.3, 'pyramidal': size * 0.6, 'skillion': 2}.get(s, 0), top - base)
    if s == 'skillion' and r['roof_direction'] is not None and rise > 0.5:
        a = math.radians(r['roof_direction']); d = np.array([math.sin(a), -math.cos(a)]); t = np.array(p.exterior.coords)[:, :2] @ d; lo, hi = t.min(), t.max(); put(p, base, top, lambda xy: top - rise * (xy[:, :2] @ d - lo) / max(0.1, hi - lo), 1)
    elif s in ('gabled', 'hipped', 'half_hipped', 'gambrel', 'mansard') and rise > 0.8 and size > 5: strips(p, r['roof_orientation'], base, top, rise, [0, 1, 0], [-1, 0, 1])
    elif s == 'round' and rise > 0.8: strips(p, r['roof_orientation'], base, top, rise, [0, 0.66, 0.94, 0.94, 0.66, 0], [-1, -0.75, -0.33, 0.33, 0.75, 1])
    elif s == 'pyramidal' and rise > 0.8: put(p, base, top, None, 2, rise)
    elif s in ('dome', 'onion') and rise > 0.8: put(p, base, top, None, 3, rise)
    else: put(p, base, top)
    return 1
index = {r['id']: i for i, r in enumerate(rows)}; groups = {}; cover = np.zeros(len(g))
for i, r in enumerate(prow):
    k = index.get(r['building_id'])
    if k is not None: groups.setdefault(k, []).append(i)
drop = own(xy); used = 0
for k, ids in groups.items():
    top = max([prow[i]['height'] or 0 for i in ids]); floor = [i for i in ids if (prow[i]['min_height'] or 0) < 8 and (prow[i]['height'] or prow[i]['num_floors'])]
    if not (near[k] or top > 40) or (floor and shapely.area(shapely.union_all(parts[floor])) < area[k] * 0.4) or not floor: continue
    drop[k] = True; used += 1; look = paint(k, max(top, h[k]))
    for i in ids:
        if not own(pxy[i:i + 1])[0]: piece(parts[i], prow[i])
log('buildings made of parts', used, [(r['class'], round(v)) for r, v, q in zip(rows, h, xy) if v > 42 and math.hypot(q[0] + 3100, q[1] - 1550) < 400])
ends = (near | (h > 42)) & ~drop
for i in np.flatnonzero(ends): look = paint(i, h[i]); put(shapely.simplify(g[i], 0.7), 0, h[i])
log('one by one', int(ends.sum())); groups = {}; look = 0
for i in np.flatnonzero(~ends & ~drop):
    zone = 0 if m[i] < 0.5 else 1 if m[i] < 1 else 2; groups.setdefault((zone, int(xy[i, 0] // TILE), int(xy[i, 1] // TILE), round(h[i] / (5, 7, 9)[zone])), []).append(i)
def join(item):                                        # further away: glue the houses of one row together
    (zone, *_), ids = item; ids = np.array(ids); grow, eps, small = ((1.2, 1.5, 70), (3.0, 3.0, 170), (5.0, 5.5, 420))[zone]
    u = shapely.buffer(shapely.union_all(shapely.buffer(g[ids], grow, join_style='mitre', quad_segs=1)), -grow, join_style='mitre'); u = polygons(np.array([shapely.simplify(u, eps)])); return float(np.average(h[ids], weights=area[ids])), shapely.to_wkb(u[shapely.area(u) > small]), zone
with multiprocessing.get_context('fork').Pool(4) as pool:
    for mean, s, zone in pool.imap(join, list(groups.items()), 32):
        for p in shapely.from_wkb(s): look = 16 * (tris % 35); put(shapely.Polygon(p.exterior, [q for q in p.interiors if shapely.Polygon(q).area > (150, 420, 900)[zone]]), 0, mean)
solid = np.array(solid, '<i2'); log('all buildings', tris, 'triangles', len(solid) * 2 // 1024, 'KB')

# ---------- trees, bridges ----------
t = pq.read_table(f'{MAPS}/land.parquet', columns=['geometry', 'class'], filters=[('class', '=', 'tree')]); p = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn)
p = np.column_stack([shapely.get_x(p), shapely.get_y(p)]); rng = np.random.default_rng(7); more = []
for name, each in (('wood', 420), ('park', 1300)):
    for s in shapes[name]: x0, z0, x1, z1 = s.bounds; n = int((x1 - x0) * (z1 - z0) / each); q = np.column_stack([rng.uniform(x0, x1, n), rng.uniform(z0, z1, n)]); more.append(q[shapely.contains_xy(s, *q.T)])
p = np.concatenate([p, *more]); p = p[(middle(p) < 1.25) & shapely.contains_xy(CITY, *p.T)]; pts = shapely.points(p); bad = np.zeros(len(p), bool)
for block in (shapes['water'], shapes['lawn'][shapely.area(shapes['lawn']) > 900], shapely.buffer(g[m < 1.3], 2)): bad[STRtree(pts).query(block, predicate='intersects')[1]] = True
p = p[~bad]; p = p[np.unique(np.floor(p / 5).astype(int), axis=0, return_index=True)[1]]; p = p[(middle(p) < 0.6) | (rng.random(len(p)) < 0.6)]
tile = np.floor(p / TREE_TILE).astype(int); order = np.lexsort((tile[:, 1], tile[:, 0])); p, tile = p[order], tile[order]; heads, start = np.unique(tile, axis=0, return_index=True); sizes = np.diff([*start, len(p)])
trees = b64(np.clip(np.floor((p - tile * TREE_TILE) / 2), 0, 249).astype('u1')); heads = np.column_stack([heads, sizes]).ravel().tolist(); log('trees', len(p), len(trees) // 1024, 'KB')
river = shapely.union_all(shapes['water'][shapely.area(shapes['water']) > 20000]); br = polygons(read('infrastructure', of('bridge', 'viaduct', 'movable', 'aqueduct'))[0]); br = br[shapely.intersects(br, river) & (shapely.area(shapely.intersection(br, river)) > 60)]
c = shapely.centroid(br); br = br[~own(np.column_stack([shapely.get_x(c), shapely.get_y(c)]))]; bridges = [v for q in polygons(shapely.simplify(br, 0.8)) for v in rings(shapely.Polygon(q.exterior))]; log('bridges', len(br))

# ---------- the models ----------
def model(name, unit):
    b = open(f'{MODELS}/{name}/near.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); d = b[28 + n:]; cols, pts = [], []
    for p in j['meshes'][0]['primitives']:
        a = j['accessors'][p['attributes']['POSITION']]; v = j['bufferViews'][a['bufferView']]; pos = np.frombuffer(d, '<f4', a['count'] * 3, v.get('byteOffset', 0) + a.get('byteOffset', 0))
        if 'indices' in p: q = j['accessors'][p['indices']]; v = j['bufferViews'][q['bufferView']]; pos = pos.reshape(-1, 3)[np.frombuffer(d, {5121: 'u1', 5123: '<u2', 5125: '<u4'}[q['componentType']], q['count'], v.get('byteOffset', 0) + q.get('byteOffset', 0))].ravel()
        cols.append([[round(c, 3) for c in j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor'][:3]], len(pos) // 3]); pts.append(np.round(pos / unit))
    return dict(unit=unit, parts=cols, points=b64(np.concatenate(pts).astype('<i2'))), np.concatenate(pts).reshape(-1, 3) * unit
# put the models the right way around
ben, _ = model('elizabeth-tower', 0.01); pauls, v = model('st-pauls', 0.01); white, _ = model('white-tower', 0.01); bridge, w = model('tower-bridge', 0.01)
q = spots['pauls']; q['dome'] = round(float(v[v[:, 1] > 88][:, 2].mean()), 1); q['turn'] = q.pop('long'); q = spots['white']; q['turn'] = q.pop('long')
q = spots['bridge']; q['tower'] = round(float(np.abs(w[w[:, 1] > 56][:, 0]).mean()), 1); q['size'] = round(q['far'] / 2 / q['tower'], 4); q['turn'] = round(q.pop('long') - math.pi / 2, 4); log('spots', spots, 'towers of st pauls', [round(float(v[(np.abs(v[:, 2] - z) < 9) & (np.abs(v[:, 0]) > 8)][:, 1].max()), 1) for z in (-62, 62)])
def write(path, head, name, data):
    text = f"// {head}\nwindow.SD = window.SD || {{}};\nSD.{name} = {json.dumps(data, separators=(',', ':'), ensure_ascii=False)};\n"; open(f'{OUT}/{path}', 'w').write(text); log(path, len(text) // 1024, 'KB')
mit = open(f'{MODELS}/tower-bridge/LICENSE').read().strip().replace('\n', '\n// ')
write('london-map.js', 'The real map of London, made with tools/make-london.py.\n// (c) OpenStreetMap contributors, Overture Maps Foundation. This map is a database under the\n// Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n// The Gherkin stands at 0,0. x = east, z = south.\n//\n// The models of Big Ben, Tower Bridge, St Paul\'s and the White Tower: https://github.com/AlbertAZ1992/every-landmark\n// ' + mit, 'LONDON_MAP', dict(
    edges=[WEST, EAST, NORTH, SOUTH], unit=UNIT, **layers, roads=roads, lanes=lanes, houses=b64(solid), bridges=b64(np.array(bridges, '<i2')), treeTile=TREE_TILE, treeHeads=heads, trees=trees, spots=spots,
    models=dict(ben=ben, pauls=pauls, bridge=bridge, white=white)))
