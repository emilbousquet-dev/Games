"""The real train tracks, tram tracks and metro bridges of Paris. This makes js/rails-map.js.

You only need this to make the file again. To play, you don't need it!

    python make-rails.py <raw.json: all features of BDTOPO_V3:troncon_de_voie_ferree from https://data.geopf.fr/wfs/ows> <js folder of the game>

Tracks: BD TOPO, (c) IGN, French Open Licence 2.0
"""
import json, math, os, re, sys, collections
RAW, OUT = sys.argv[1:3]; LON, LAT, K = 2.2945, 48.8584, math.sqrt(.5); KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
def xz(c): e, n = (c[0] - LON) * KX, (c[1] - LAT) * KY; return (e + n) * K, (e - n) * K
SQ = {tuple(map(int, f[1:-3].split('_'))) for f in os.listdir(f'{OUT}/photos') if re.match(r'g-?\d+_-?\d+\.js$', f)}       # only where we have the sharp photos
near = lambda p: (math.floor(p[0] / 1000), math.floor(p[1] / 1000)) in SQ
S = collections.defaultdict(list)
for f in json.load(open(RAW)):
    p = f['properties']; lv = int(p['position_par_rapport_au_sol']) if p['position_par_rapport_au_sol'].lstrip('-').isdigit() else -9; kind = {'Voie ferrée principale': 0, 'LGV': 0, 'Voie de service': 1, 'Tramway': 2, 'Métro': 3}.get(p['nature'])
    if kind is None or lv < 0 or p['etat_de_l_objet'] != 'En service': continue
    g = f['geometry']
    for cs in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']): S[kind, int(p['nombre_de_voies'] or 1) > 1].append(([xz(c) for c in cs], lv))
def chains(segs):      # glue pieces together where exactly two of them meet
    key = lambda p: (round(p[0], 1), round(p[1], 1)); ends = collections.defaultdict(list)
    for i, (p, lv) in enumerate(segs): ends[key(p[0])].append(i); ends[key(p[-1])].append(i)
    used = set(); out = []
    for i in range(len(segs)):
        if i in used: continue
        used.add(i); pts = [(*q, segs[i][1]) for q in segs[i][0]]
        for side in (0, 1):
            while True:
                e = pts[-1]; l = ends[key(e)]; o = [q for q in l if q not in used]
                if len(l) != 2 or not o: break
                q = o[0]; used.add(q); p, lv = segs[q]; p = p if key(p[0]) == key(e) else p[::-1]; pts += [(*a, lv) for a in p[1:]]
            pts.reverse()
        out.append(pts)
    return out
def thin(p, e):        # throw away points that don't change the line
    if len(p) < 3: return p
    a, b = p[0], p[-1]; l = math.dist(a[:2], b[:2]) or 1e-9; d = [abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / l if l > 1e-6 else math.dist(a[:2], q[:2]) for q in p[1:-1]]; m = max(range(len(d)), key=d.__getitem__)
    return thin(p[:m + 2], e)[:-1] + thin(p[m + 1:], e) if d[m] > e or p[m + 1][2] != p[0][2] else [a, b]
length = lambda p: sum(math.dist(a[:2], b[:2]) for a, b in zip(p, p[1:])); tracks, metro, total = [], [], 0
for (kind, two), segs in sorted(S.items()):
    for c in chains(segs):
        if kind == 3:
            up = sum(math.dist(a[:2], b[:2]) for a, b in zip(c, c[1:]) if b[2] > 0)
            if up > 300 and all(near(p) for p in c): metro.append([[round(a[0], 1), round(a[1], 1), min(a[2], 1)] for a in thin(c, 0.12)]); print('metro bridge', round(length(c)), 'm', [round(v) for v in c[0][:2]], [round(v) for v in c[-1][:2]])
            continue
        run = []
        for p in c + [None]:
            if p and near(p): run.append((p[0], p[1], 0)); continue
            if len(run) > 1: q = thin(run, 0.15); total += length(q); v = [round(t * 4) for p_ in q for t in p_[:2]]; tracks.append([kind + (4 if two else 0)] + v[:2] + [v[i] - v[i - 2] for i in range(2, len(v))])
            run = []
text = '// The real tracks of Paris, made with tools/make-rails.py. BD TOPO, (c) IGN, French Open Licence 2.0\n// metro: the bridges of the metro [x, z, 1 = high up]. tracks: [0 main line, 1 side track, 2 tram (+4 = two tracks), then x, z and the steps to the next points, in quarter meters]\nSD.RAILS = ' + json.dumps(dict(metro=metro, tracks=tracks), separators=(',', ':')) + ';\n'
open(f'{OUT}/rails-map.js', 'w').write(text); print(len(tracks), 'tracks', round(total / 1000), 'km', len(text) // 1024, 'KB')
