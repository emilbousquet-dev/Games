"""Takes away trees that stand in a wrong place: on a road, in a house, against a wall, on a zebra crossing
or much too close to another tree. It writes the list "noTrees" in js/street-map.js.

You only need this after make-streets.py. To play, you don't need it!

    python clean-trees.py <js folder of the game>

Needs: pip install numpy shapely
"""
import base64, json, math, sys
import numpy as np, shapely
from shapely import STRtree
from scipy.spatial import cKDTree
JS = sys.argv[1]
def load(name, var): s = open(f'{JS}/{name}').read(); i = s.index(var) + len(var); j = s.rindex(';'); return s[:i], json.loads(s[i:j]), s[j:]
_, M, _ = load('paris-map.js', 'SD.PARIS_MAP = '); head, S, tail = load('street-map.js', 'SD.STREET_MAP = ')
raw = lambda t, k: np.frombuffer(base64.b64decode(t), k)
def shapes(text, unit, first):
    d = raw(text, '<i2').tolist(); i = 0; out = []
    while i < len(d):
        i += first; n = d[i]; i += 1; rings = []
        for _ in range(n): k = d[i]; rings.append(np.array(d[i + 1:i + 1 + 2 * k]).reshape(-1, 2) * unit); i += 1 + 2 * k
        out.append(shapely.Polygon(rings[0], rings[1:]))
    return shapely.make_valid(np.array(out))
exec(open(__file__.replace('clean-trees', 'walls')).read()); walls = STRtree(np.concatenate([shapes(M['near'], 0.1, 1), shapes(M['mid'], M['fine'], 1), shapes(M['far'], M['unit'], 1), famous(M)]))
parks = STRtree(np.concatenate([shapes(M[k], M['unit'], 0) for k in ('park', 'wood', 'lawn')]))
d = raw(S['roads'], '<i2').tolist(); i = 0; line, wide, kind = [], [], []
while i < len(d): n = d[i + 2]; line.append(shapely.LineString(np.array(d[i + 3:i + 3 + 2 * n]).reshape(-1, 2) * S['unit'])); wide.append(d[i + 1] / 10); kind.append(d[i] & 7); i += 3 + 2 * n
line, wide, kind = np.array(line), np.array(wide), np.array(kind)
spot = raw(M['trees'], 'u1').reshape(-1, 3)[:, :2] * 2.0 + 1; h = np.array(M['treeHeads']).reshape(-1, 3); pos = spot + np.repeat(h[:, :2], h[:, 2], axis=0) * M['treeTile']; pt = shapely.points(pos); N = len(pos)
bad = np.zeros(N, bool); say = lambda what, b: (print(f'{what}: {(b & ~bad).sum()}'), bad.__ior__(b))
b = np.zeros(N, bool); b[walls.query(pt, predicate='intersects')[0]] = True; say('in a house', b)
def near(tree, most): i, far = tree.query_nearest(pt, max_distance=most, return_distance=True, all_matches=False); o = np.full(N, 99.0); w = np.zeros(N, int); o[i[0]] = far; w[i[0]] = i[1]; return o, w
o, _ = near(walls, 6); say('against a wall', o < 2.4)
edge = np.full(N, 99.0)
for name, m, gap in (('on a road for cars', (kind < 6), 0.8), ('on a street for people', kind == 6, 0.5), ('on a path', kind == 7, 0.3)):
    o, w = near(STRtree(line[m]), 20); e = np.where(o < 90, o - wide[m][w] / 2, 99); say(name, e < gap); edge = np.minimum(edge, e) if name != 'on a path' else edge
# zebra crossings: nobody can walk through a tree
t = raw(S['things'], '<u2').reshape(-1, 3).astype(int); tile = np.repeat(np.array(S['heads']).reshape(-1, 3)[:, :2], np.array(S['heads']).reshape(-1, 3)[:, 2], axis=0); z = ((t[:, 2] >> 5) & 7) == 4
zp = (tile[z] + t[z, :2] / 65535) * S['tile']; zw = (t[z, 2] & 31) + 1; a = (t[z, 2] >> 8) / 256 * 2 * math.pi; ends = np.concatenate([zp + np.column_stack([-np.cos(a), np.sin(a)]) * (s * (zw / 2 + 1.6))[:, None] for s in (1, -1)])
far, _ = cKDTree(ends).query(pos, distance_upper_bound=9); say('on a zebra crossing', far < 2.6)
# not too close together: 7.5 m next to a street, 5 m in a park
inPark = np.zeros(N, bool); inPark[parks.query(pt, predicate='intersects')[0]] = True; gap = np.where((edge < 7) & ~inPark, 7.5, 5.0); b = np.zeros(N, bool); tree = cKDTree(pos)
for q in range(N):
    if bad[q] or b[q]: continue
    for r in tree.query_ball_point(pos[q], gap[q]):
        if r > q and not bad[r]: b[r] = True
say('too close to another tree', b); print('trees left:', (~bad).sum(), 'of', N)
S['noTrees'] = base64.b64encode(np.flatnonzero(bad).astype('<u4').tobytes()).decode()
open(f'{JS}/street-map.js', 'w').write(head + json.dumps(S, separators=(',', ':')) + tail)
