"""Turns the real streets of Paris into js/street-map.js: roads for the cars, paths for the people,
zebra crossings, street lamps, benches, traffic lights and metro signs.

You only need this to rebuild the file. To play, you don't need it!

    python make-streets.py <folder with the map layers> <js folder of the game>      (run make-paris.py first)

Needs: pip install pyarrow numpy shapely
Map:   Overture Maps (segment, infrastructure as .parquet), (c) OpenStreetMap contributors, ODbL
"""
import base64, collections, json, math, sys, time
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import STRtree
MAPS, OUT = sys.argv[1:3]
LON, LAT, TILE, UNIT = 2.2945, 48.8584, 500, 0.3
KX, KY, K = 111320 * math.cos(math.radians(LAT)), 110574, math.sqrt(0.5)
T0 = time.time(); log = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
def turn(xy): e, n = (xy[:, 0] - LON) * KX, (xy[:, 1] - LAT) * KY; return np.column_stack([(e + n) * K, (e - n) * K])
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def inside(p):     # Paris with its ring road, and the skyscrapers of La Defense
    e, n = (p[:, 0] + p[:, 1]) * K, (p[:, 0] - p[:, 1]) * K
    return (((e - 3500) / 6700) ** 2 + ((n + 200) / 5400) ** 2 < 1) | ((e > -5300) & (e < -2900) & (n > 2700) & (n < 4700))

# ---------- the walls, exactly like in the game ----------
s = open(f'{OUT}/paris-map.js').read(); M = json.loads(s[s.index('SD.PARIS_MAP = ') + 15:s.rindex(';')])
def shapes(text, unit, head):
    d = np.frombuffer(base64.b64decode(text), '<i2').tolist(); i = 0; out = []
    while i < len(d):
        i += head; n = d[i]; i += 1; rings = []
        for _ in range(n): k = d[i]; rings.append(np.array(d[i + 1:i + 1 + 2 * k]).reshape(-1, 2) * unit); i += 1 + 2 * k
        out.append(shapely.Polygon(rings[0], rings[1:]))
    return shapely.make_valid(np.array(out))
exec(open(__file__.replace('make-streets', 'walls')).read()); walls = np.concatenate([shapes(M['near'], 0.1, 1), shapes(M['mid'], M['fine'], 1), shapes(M['far'], M['unit'], 1), famous(M)]); wallTree = STRtree(walls)
decks = shapes(M['bridges'], M['unit'], 0); deckAll = shapely.union_all(decks); shapely.prepare(deckAll)
def toWall(p, most=30):    # meters from every point to the closest wall
    d = np.full(len(p), float(most)); i, dist = wallTree.query_nearest(shapely.points(p), max_distance=most, return_distance=True, all_matches=False); d[i[0]] = dist; return d
log('walls', len(walls), 'bridges', len(decks))

# ---------- the streets, cut at every crossroads ----------
KIND = dict(motorway=0, trunk=0, primary=1, secondary=2, tertiary=3, residential=4, unclassified=4, living_street=5, service=5, pedestrian=6, footway=7, path=7)
WIDE = {0: (11, 14), 1: (10, 13), 2: (8.6, 11), 3: (7.4, 9), 4: (7, 7.6), 5: (4, 4.6), 6: (4, 4), 7: (2, 2)}      # meters: one way, two ways
t = pq.read_table(f'{MAPS}/segment.parquet', columns=['geometry', 'subtype', 'class', 'subclass', 'road_flags', 'access_restrictions', 'level_rules'], filters=[('subtype', '=', 'road'), ('class', 'in', list(KIND))])
rows = t.drop(['geometry']).to_pylist(); geo = shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn)
mid = shapely.line_interpolate_point(geo, 0.5, normalized=True); mp = np.column_stack([shapely.get_x(mid), shapely.get_y(mid)]); ins = inside(mp); size = shapely.length(geo)
use = collections.Counter(); roads = []
for g, r, ok, l, m in zip(geo, rows, ins, size, mp):
    k = KIND[r['class']]; pad = shapely.distance(g, shapely.Point(0, 330)) < 41 or shapely.distance(g, shapely.Point(0, 12)) < 34     # keep the landing targets free
    if pad and k > 5: continue
    if not ok or (k == 7 and (r['subclass'] in ('sidewalk', 'crosswalk', 'cycle_crossing') or l < 18 or math.hypot(*m) > 3400)): continue
    if k == 5 and (r['subclass'] in ('driveway', 'parking_aisle', 'alley') or l < 25) and math.hypot(*m) > 900: continue
    p = np.round(np.array(g.coords), 2); at = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; f = at / max(at[-1], 1e-6); hide = np.zeros(len(p) - 1, bool); fm = (f[1:] + f[:-1]) / 2
    for q in (r['road_flags'] or []):
        if {'is_tunnel', 'is_covered', 'is_under_construction', 'is_indoor'} & set(q['values'] or []): a, b = q['between'] or (0, 1); hide |= (fm >= (a or 0)) & (fm <= (b or 1))
    for q in (r['level_rules'] or []):
        if q['value'] < 0: a, b = q['between'] or (0, 1); hide |= (fm >= (a or 0)) & (fm <= (b or 1))
    go = [1, 1] if k < 6 and not pad else [0, 0]
    for q in (r['access_restrictions'] or []):
        w = q['when'] or {}; mode = w.get('mode')
        if q['access_type'] != 'denied' or w.get('using') or w.get('recognized') or w.get('vehicle') or w.get('during') or (mode and not {'car', 'motor_vehicle', 'vehicle'} & set(mode)): continue
        if w.get('heading') == 'backward': go[1] = 0
        elif w.get('heading') == 'forward': go[0] = 0
        else: go = [0, 0]
    roads.append((k, go, p, hide)); ids = [tuple(q) for q in p]
    for i, q in enumerate(ids): use[q] += 2 if i in (0, len(ids) - 1) else 1
log('streets', len(roads))
edges = []      # kind, can drive there, can drive back, on a bridge, points
for k, go, p, hide in roads:
    deck = shapely.contains_xy(deckAll, *((p[1:] + p[:-1]) / 2).T); cur = [p[0]]
    for i in range(1, len(p)):
        if hide[i - 1]: cur = [p[i]]; continue
        cur.append(p[i]); end = i == len(p) - 1 or use[tuple(p[i])] > 1 or hide[i] or deck[i] != deck[i - 1]
        if end: edges.append([k, go[0], go[1], bool(deck[i - 1]), np.array(cur)]); cur = [p[i]]
line = shapely.simplify(np.array([shapely.LineString(e[4]) for e in edges]), 0.35)
ok = shapely.length(line) > 0.6; edges = [e for e, o in zip(edges, ok) if o]; line = line[ok]; log('pieces of street', len(edges))
# how wide can it be between the houses?
n = np.maximum(1, (shapely.length(line) / 8).astype(int)); own = np.repeat(np.arange(len(line)), n); f = np.concatenate([(np.arange(k) + 0.5) / k for k in n]); pt = shapely.line_interpolate_point(line[own], f, normalized=True)
d = toWall(np.column_stack([shapely.get_x(pt), shapely.get_y(pt)])); start = np.r_[0, np.cumsum(n)]
width = np.zeros(len(edges)); least = np.zeros(len(edges))
for i, e in enumerate(edges):
    q = d[start[i]:start[i + 1]]; least[i] = q.min(); base = WIDE[e[0]][0 if e[1] + e[2] == 1 else 1]; width[i] = max(2.6 if e[0] < 6 else 1.6, min(base, 2 * (np.percentile(q, 12) - 1.7)))
# the giant roundabout around the Arc de Triomphe is 30 meters wide (measured on the photo)
for i, e in enumerate(edges):
    a = np.hypot(e[4][:, 0] - 1230, e[4][:, 1] + 1178)
    if e[0] < 6 and a.min() > 62 and a.max() < 75: width[i] = 30
# cars may only take streets that lead to other streets, so nobody ever gets stuck
key = lambda q: (round(q[0] / UNIT), round(q[1] / UNIT)); fwd, back = collections.defaultdict(list), collections.defaultdict(list)
P = [np.round(np.array(l.coords) / UNIT).astype(int) for l in line]; A = [tuple(p[0]) for p in P]; B = [tuple(p[-1]) for p in P]
drive = [[e[1] and e[0] < 6 and least[i] > 1.2, e[2] and e[0] < 6 and least[i] > 1.2] for i, e in enumerate(edges)]
for i, (a, b) in enumerate(zip(A, B)):
    if drive[i][0]: fwd[a].append(b); back[b].append(a)
    if drive[i][1]: fwd[b].append(a); back[a].append(b)
def reach(g, s):
    seen = {s}; todo = [s]
    while todo:
        for q in g[todo.pop()]:
            if q not in seen: seen.add(q); todo.append(q)
    return seen
best = set()
for s in [A[i] for i in np.argsort([math.hypot(*(np.array(a) * UNIT - (400, -1200))) + (1e9 if not dr[0] else 0) for a, dr in zip(A, drive)])[:6]]:
    r = reach(fwd, s) & reach(back, s); best = r if len(r) > len(best) else best
net = {q: 0 for q in best}; done_ = set(best)      # net = which road network is this crossing in? 0 = Paris. There are more, like the one of La Défense
for s in sorted(set(fwd) | set(back)):
    if s in done_: continue
    r = reach(fwd, s) & reach(back, s); done_ |= r
    if len(r) >= 30: n_ = len(set(net.values())); net.update({q: n_ for q in r}); log('another road network', len(r), 'crossings near', [round(v) for v in np.mean([list(q) for q in r], axis=0) * UNIT])
count = 0; out = []
for i, e in enumerate(edges):
    f_, b_ = (bool(drive[i][q]) and A[i] in net and net[A[i]] == net.get(B[i]) for q in (0, 1)); count += f_ or b_; k = e[0]; w = width[i]; L = shapely.length(line[i])
    park = k in (3, 4) and math.hypot(P[i][:, 0].mean() * UNIT, P[i][:, 1].mean() * UNIT - 330) > 95 and w > 6.2 and L > 22 and least[i] > w / 2 + 0.2 and not e[3]; both = park and w > 8.4 and (e[1] + e[2] == 1)
    out.append((int(k) | f_ << 3 | b_ << 4 | bool(e[3]) << 5 | bool(park) << 6 | bool(both) << 7, round(w * 10), P[i]))
log('cars can drive on', count, 'pieces,', round(sum(shapely.length(line[i]) for i in range(len(line)) if out[i][0] & 24) / 1000), 'km. All:', round(shapely.length(line).sum() / 1000), 'km', collections.Counter(o[0] & 7 for o in out))
ints = [v for o in out for v in (o[0], o[1], len(o[2]), *o[2].ravel().tolist())]; roadsText = b64(np.array(ints, '<i2')); log('roads', len(roadsText) // 1024, 'KB')

# ---------- things that stand in the street ----------
isRoad = np.array([e[0] < 6 for e in edges]); rl, rw = line[isRoad], width[isRoad]; rk = np.array([e[0] for e in edges])[isRoad]; roadTree = STRtree(rl)
t = pq.read_table(f'{MAPS}/infrastructure.parquet', columns=['geometry', 'class'], filters=[('class', 'in', ['crossing', 'street_lamp', 'bench', 'traffic_signals', 'subway_station'])])
cls = np.array(t['class'].to_pylist()); c = shapely.centroid(shapely.transform(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)), turn)); p = np.column_stack([shapely.get_x(c), shapely.get_y(c)]); ok = inside(p) & (np.hypot(p[:, 0], p[:, 1] - 330) > 44) & (np.abs(p).max(axis=1) > 40); p, cls = p[ok], cls[ok]
def nearRoad(p, most):  # the closest road: which one, how far, which way it goes, and the closest point on it
    i, dist = roadTree.query_nearest(shapely.points(p), max_distance=most, return_distance=True, all_matches=False); q, r = i; s = shapely.line_locate_point(rl[r], shapely.points(p[q])); L = shapely.length(rl[r])
    a, b = (shapely.line_interpolate_point(rl[r], np.clip(s + o, 0, L)) for o in (-1.0, 1.0)); a, b = (np.column_stack([shapely.get_x(v), shapely.get_y(v)]) for v in (a, b)); m = shapely.line_interpolate_point(rl[r], s)
    return q, r, dist, np.arctan2(b[:, 0] - a[:, 0], b[:, 1] - a[:, 1]), np.column_stack([shapely.get_x(m), shapely.get_y(m)]), s, L
things = []   # x, z, which way it looks, what it is, size
def spread(p, far):   # not two things in the same spot
    k = np.floor(p / far).astype(int); return np.unique(k, axis=0, return_index=True)[1]
q = p[cls == 'crossing']; i, r, dist, ang, m, s_, L = nearRoad(q, 2.5); ok = (rk[r] > 0) & (rk[r] < 5) & (L > 6); i, r, ang, m, s_, L = i[ok], r[ok], ang[ok], m[ok], s_[ok], L[ok]
back_ = np.where(s_ < 5, np.minimum(5, L / 2) - s_, np.where(L - s_ < 5, -(np.minimum(5, L / 2) - (L - s_)), 0)); m = m + np.column_stack([np.sin(ang), np.cos(ang)]) * back_[:, None]     # a bit away from the corner
u = spread(m, 7); things += [(*m[j], ang[j], 4, rw[r[j]]) for j in u]; log('zebra crossings', len(u))
for name, kind, most in (('street_lamp', 0, 25), ('bench', 1, 40), ('traffic_signals', 2, 12), ('subway_station', 3, 60)):
    q = p[cls == name]; i, r, dist, ang, m, s_, L = nearRoad(q, most); v = q[i] - m; side = np.sign(np.sin(ang) * v[:, 1] - np.cos(ang) * v[:, 0]); side[side == 0] = 1; edge = rw[r] / 2 + 0.7
    out_ = np.column_stack([-np.cos(ang), np.sin(ang)]) * side[:, None]; pos = np.where((dist < edge)[:, None], m + out_ * edge[:, None], q[i])      # never in the middle of the road
    face = np.arctan2(m[:, 0] - pos[:, 0], m[:, 1] - pos[:, 1]); good = toWall(pos) > (0.5 if kind < 3 else 1.5); pos, face = pos[good], face[good]; u = spread(pos, 4 if kind < 2 else 6); things += [(*pos[j], face[j], kind, 0) for j in u]; log(name, len(u))
T = np.array(things); tile = np.floor(T[:, :2] / TILE).astype(int); order = np.lexsort((T[:, 3], tile[:, 1], tile[:, 0])); T, tile = T[order], tile[order]; heads, first = np.unique(tile, axis=0, return_index=True)
xz = np.clip((T[:, :2] - tile * TILE) / TILE * 65535, 0, 65535); ang = np.round((T[:, 2] % (2 * math.pi)) / (2 * math.pi) * 256).astype(int) % 256
rec = np.column_stack([xz, ang * 256 + T[:, 3].astype(int) * 32 + np.clip(np.round(T[:, 4] - 1), 0, 31)]).astype('<u2'); heads = np.column_stack([heads, np.diff([*first, len(T)])]).ravel().tolist(); log('things', len(T), len(b64(rec)) // 1024, 'KB')

# ---------- trees that stand on a road have to go ----------
spots = np.frombuffer(base64.b64decode(M['trees']), 'u1').reshape(-1, 3)[:, :2] * 2.0 + 1; h = np.array(M['treeHeads']).reshape(-1, 3); pos = spots + np.repeat(h[:, :2], h[:, 2], axis=0) * M['treeTile']
i, dist = roadTree.query_nearest(shapely.points(pos), max_distance=8, return_distance=True, all_matches=False); badTree = np.sort(i[0][dist < rw[i[1]] / 2 + 0.4]); log('trees on a road', len(badTree), 'of', len(pos))
# ---------- the railings of the bridges: everywhere, except where a street goes onto the bridge ----------
rails = []; allTree = STRtree(line)
for dk in shapely.get_parts(decks):
    if dk.geom_type != 'Polygon': continue
    g = np.array(dk.exterior.coords)
    for a, b in zip(g[:-1], g[1:]):
        l = np.hypot(*(b - a)); s = shapely.LineString([a, b])
        if l < 3: continue
        hit = shapely.unary_union([line[j].buffer(max(width[j] / 2 + 2.5, 3)) for j in allTree.query(s, predicate='intersects')] or [shapely.Point(1e7, 1e7)])
        for q in shapely.get_parts(shapely.difference(s, hit)):
            if q.length > 3: rails.append(np.round(np.array(q.coords) / UNIT).astype(int).ravel())
log('railings', len(rails)); rails = b64(np.array(rails, '<i2'))
text = ('// The real streets of Paris, made with tools/make-streets.py.\n// (c) OpenStreetMap contributors, Overture Maps Foundation. This file is a database under the\n// Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\nwindow.SD = window.SD || {};\nSD.STREET_MAP = '
    + json.dumps(dict(unit=UNIT, tile=TILE, roads=roadsText, heads=heads, things=b64(rec), noTrees=b64(badTree.astype('<u4')), rails=rails), separators=(',', ':')) + ';\n')
open(f'{OUT}/street-map.js', 'w').write(text); log('street-map.js', len(text) // 1024, 'KB')
