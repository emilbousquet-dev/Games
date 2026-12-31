"""Turns the real map of Paris and the landmark models into small files the game can load.

You only need this to rebuild js/paris-map.js and js/landmarks.js. To play, you don't need it!

    python make-paris.py <folder with paris_*.parquet> <every-landmark/models> <where to put the js files>

Needs: pip install pyarrow numpy shapely
Map:    Overture Maps, theme buildings + base (c) OpenStreetMap contributors, ODbL
Models: https://github.com/AlbertAZ1992/every-landmark (MIT)
"""
import base64, json, math, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.affinity import affine_transform
from shapely.ops import unary_union

MAPS, MODELS, OUT = sys.argv[1:4]
LON, LAT, SIZE = 2.2945, 48.8584, 3200           # the Eiffel Tower is the middle of the world
KX, KY, K = 111320 * math.cos(math.radians(LAT)), 110574, math.sqrt(0.5)
# Meters, turned 45 degrees so the tower stands straight: +z is along the Champ de Mars (south east), +x is north east
TURN = [KX * K, KY * K, KX * K, -KY * K, -(LON * KX + LAT * KY) * K, -(LON * KX - LAT * KY) * K]
shape = lambda row: shapely.make_valid(affine_transform(shapely.from_wkb(row['geometry']), TURN))
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
read = lambda name: pq.read_table(f'{MAPS}/{name}.parquet').to_pylist()
pack = lambda ints: base64.b64encode(np.array(ints, '<i2').tobytes()).decode()

def write(path, head, name, data):
    text = f"// {head}\nwindow.SD = window.SD || {{}};\nSD.{name} = {json.dumps(data, separators=(',', ':'))};\n"
    open(f'{OUT}/{path}', 'w').write(text); print(path, len(text) // 1024, 'KB')

# ---------- buildings: near ones one by one, far ones glued together into blocks ----------
near, far = [], {}
for r in read('paris_buildings'):
    if r['is_underground'] or r['class'] in ('roof', 'shelter', 'houseboat', 'shed'): continue
    h = r['height'] or (r['num_floors'] * 3.2 + 2.5 if r['num_floors'] else 0)
    for p in polys(shape(r)):
        c = p.centroid; d = math.hypot(c.x, c.y)
        if d < 75 or p.area < 45: continue         # the tower itself, and tiny things
        if d < 800: near.append((p, h or (4 if p.area < 160 else 15 + abs(c.x * 7 + c.y * 3) % 9)))   # tiny buildings are kiosks
        else: far.setdefault(round((h or 19) / 5) * 5, []).append(p)
blocks = [(p.simplify(1.0), h) for p, h in near]
for h, ps in far.items():
    glued = unary_union([p.buffer(1.2, join_style=2) for p in ps]).buffer(-1.2, join_style=2)
    blocks += [(p.simplify(2.2), h) for p in polys(glued) if p.area > 90]
ints, tris = [], 0
for p, h in blocks:
    if p.geom_type != 'Polygon' or p.is_empty: continue
    pts = list(shapely.geometry.polygon.orient(p).exterior.coords)[:-1]
    if len(pts) < 3 or len(pts) > 400: continue
    ints += [len(pts), round(h * 10)] + [round(v * 10) for xy in pts for v in xy]; tris += len(pts) * 3 - 2
print('blocks', len(blocks), 'triangles', tris)

# ---------- water, parks, lawns and squares: flat shapes ----------
box = shapely.box(-SIZE, -SIZE, SIZE, SIZE)
def flat(rows, eps, smallest):
    g = unary_union([p for r in rows for p in polys(shape(r))]).intersection(box).simplify(eps); out = []
    for p in polys(g):
        if p.area < smallest: continue
        for ring in [p.exterior, *p.interiors]: out += [len(ring.coords) - 1] + [round(v * 10) for xy in list(ring.coords)[:-1] for v in xy]
        out.append(0)                              # 0 = this shape is finished (the rings after the first one are holes)
    return pack(out)
land = read('paris_land_use'); kind = lambda *names: [r for r in land if r['class'] in names]
write('paris-map.js', 'The real map of Paris around the Eiffel Tower, made with tools/make-paris.py.\n// (c) OpenStreetMap contributors, Overture Maps Foundation. This file is a database under the\n// Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n// Numbers are in 10 cm steps, turned 45 degrees.', 'PARIS_MAP', dict(
    size=SIZE, buildings=pack(ints), water=flat(read('paris_water'), 2, 60), park=flat(kind('park', 'garden', 'recreation_ground', 'cemetery', 'meadow'), 1.5, 80),
    lawn=flat(kind('grass', 'flowerbed', 'pitch'), 0.8, 40), square=flat(kind('pedestrian', 'plaza', 'track', 'playground'), 1.2, 80)))

# ---------- the models ----------
def model(path, unit):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); d = b[28 + n:]; parts, pts = [], []
    for p in j['meshes'][0]['primitives']:
        a = j['accessors'][p['attributes']['POSITION']]; v = j['bufferViews'][a['bufferView']]
        pos = np.frombuffer(d, '<f4', a['count'] * 3, v.get('byteOffset', 0) + a.get('byteOffset', 0))
        parts.append([j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor'][:3], a['count']]); pts.append(np.round(pos / unit))
    pts = np.concatenate(pts); print(path.split('/')[-2], 'triangles', len(pts) // 9, 'box', pts.reshape(-1, 3).min(0) * unit, pts.reshape(-1, 3).max(0) * unit)
    t = pts.reshape(-1, 3, 3) * unit; flatT = t[np.ptp(t[:, :, 1], axis=1) < .01]
    area = {}
    for q in flatT: u, w = q[1] - q[0], q[2] - q[0]; k = round(float(q[0, 1]), 1); area[k] = area.get(k, 0) + abs(u[0] * w[2] - u[2] * w[0]) / 2
    print('  flat floors (height: area)', {k: round(v) for k, v in sorted(area.items()) if v > 120})
    return dict(unit=unit, parts=[[[round(c, 3) for c in col], n] for col, n in parts], points=pack(pts.astype(int)))
mit = open(f'{MODELS}/eiffel-tower/LICENSE').read().strip().replace('\n', '\n// ')
write('landmarks.js', 'Models of famous places, from https://github.com/AlbertAZ1992/every-landmark\n// ' + mit, 'LANDMARKS', dict(
    eiffel=model(f'{MODELS}/eiffel-tower/near.glb', 0.02), arc=model(f'{MODELS}/arc-de-triomphe/far.glb', 0.01)))
