# Makes YOU: the body of the gardener and a younger head from Microsoft Rocketbox, in a jumpsuit that we paint ourselves.
# Usage: python3 make-you.py <folder with the .json files> <Rocketbox Assets/Avatars folder> <output folder js/people>
import base64, io, json, sys
import numpy as np
from PIL import Image, ImageFilter
SRC, BOX, OUT = sys.argv[1:4]; HEAD = sys.argv[4] if len(sys.argv) > 4 else 'Male_Adult_06'
d64 = lambda s, t: np.frombuffer(base64.b64decode(s), t); e64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def read(n):
    d = json.load(open(f'{SRC}/{n}.json')); N = d['n']
    return dict(pos=d64(d['pos'], np.int16).reshape(N, 3), nor=d64(d['nor'], np.int8).reshape(N, 4), uv=d64(d['uv'], np.uint16).reshape(N, 2), part=d64(d['part'], np.uint8), bone=d64(d['bone'], np.uint8).reshape(N, 4), wt=d64(d['wt'], np.uint8).reshape(N, 4), idx=d64(d['lods'][0], np.uint16).reshape(-1, 3), bind=d64(d['bind'], np.float32).reshape(22, 7), tall=d['tall'])
G, H = read('Gardener_Male_01'), read(HEAD)
move = np.round((G['bind'][5, :3] - H['bind'][5, :3]) * 10000).astype(int)                      # put the head exactly on the neck
def cut(m, part, shift):
    t = m['idx'][m['part'][m['idx'][:, 0]] == part]; u, inv = np.unique(t, return_inverse=True); return {k: (m[k][u] + shift).astype(np.int16) if k == 'pos' else m[k][u] for k in ('pos', 'nor', 'uv', 'bone', 'wt')} | {'idx': inv.reshape(-1, 3).astype(np.uint16)}
body, head = cut(G, 0, 0), cut(H, 1, move)

# ---------- where on the body is every dot of the picture? ----------
S = 2048
def spots(m):
    P = np.zeros((S, S, 3), np.float32); Nn = np.zeros((S, S, 3), np.float32); B = np.full((S, S), 255, np.uint8); W = np.zeros((S, S, 3), np.float32); wt = m['wt'] / 255.0; ws = np.stack([(wt * np.isin(m['bone'], g)).sum(1) for g in ([7, 8, 9, 11, 12, 13], list(range(14, 22)), [9, 13])], 1); pos = m['pos'] / 10000; nor = m['nor'][:, :3] / 127; uv = m['uv'] / 65535 * S; top = m['bone'][:, 0]
    for t in m['idx']:
        a, b, c = uv[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1; x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1; x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S), min(y1, S); D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(D) < 1e-6 or x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5); u = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / D; v = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / D; w = 1 - u - v; e = -1.5 / max(1, abs(D) ** 0.5); k = (u >= e) & (v >= e) & (w >= e)
        q = np.stack([u, v, w], -1)[k]; r = (slice(y0, y1), slice(x0, x1)); P[r][k] = q @ pos[t]; Nn[r][k] = q @ nor[t]; B[r][k] = top[t[0]]; W[r][k] = q @ ws[t]
    return P, Nn, B, W
P, Nn, B, W = spots(body); x, y, z = P[..., 0], P[..., 1], P[..., 2]; nx, nz = Nn[..., 0] / (np.linalg.norm(Nn, axis=-1) + 1e-6), Nn[..., 2] / (np.linalg.norm(Nn, axis=-1) + 1e-6); ax = np.abs(x); ok = B != 255
T = f'{BOX}/Professions/Gardener_Male_01/Textures/m106_'; old = np.asarray(Image.open(T + 'body_color.tga').convert('RGB')).astype(np.float32) / 255; lum = old @ [0.3, 0.59, 0.11]
soft = lambda a, r: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
hue = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255
step = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)
band = lambda v, half, e=0.0012: 1 - step(half - e, half + e, np.abs(v))

suit = (old[..., 0] > old[..., 2] * 1.25) & (lum < 0.36) & (old[..., 0] > old[..., 1]); boots = (old[..., 0] > 0.5) & (old[..., 2] < old[..., 0] * 0.55) & (y < 0.5); gloves = ok & (W[..., 2] > 0.02) & ~suit; arm = step(0.44, 0.56, W[..., 0]); leg = step(0.49, 0.51, W[..., 1]) * (1 - arm); torso = (1 - arm) * (1 - leg)
base = soft(lum, 26) + 0.02; folds = np.clip(lum / base, 0.45, 1.9)                              # the folds of the old suit
rgb = np.zeros((S, S, 3), np.float32); ORANGE, NAVY, WHITE, BLACK, GREY, PINK = map(hue, ('#f4570a', '#1b2540', '#e9ebee', '#15171b', '#5d6570', '#f0338f'))
mix = lambda m, c: rgb.__setitem__(slice(None), rgb * (1 - m[..., None]) + c * m[..., None])
rgb[:] = NAVY
side = np.abs(nx); t_or = torso * (1 - step(0.72, 0.76, side)) * step(0.985, 0.99, y); mix(t_or, ORANGE); mix(torso * band(side - 0.74, 0.035, 0.012) * step(0.985, 0.99, y), WHITE); mix(torso * band(y - 0.985, 0.006), WHITE)
# arms: along the arm we count from the shoulder (0) to the hand
s0, e0, h0 = G['bind'][7, :3], G['bind'][8, :3], G['bind'][9, :3]; Q = np.stack([ax, y, z], -1); dr = (e0 - s0) / np.linalg.norm(e0 - s0); al = (Q - s0) @ dr
mix(arm * (1 - step(0.195, 0.2, al)), ORANGE); mix(arm * band(al - 0.2, 0.006), WHITE); mix(arm * band(al - 0.225, 0.011), PINK); mix(arm * band(al - 0.25, 0.006), WHITE)
# legs: a stripe on the outside, and strong patches on the knees
out_ = nx * np.sign(x); mix(leg * step(0.80, 0.84, out_) * step(0.10, 0.11, y), WHITE); mix(leg * step(0.86, 0.9, out_) * step(0.10, 0.11, y), ORANGE)
knee = leg * step(0.3, 0.36, nz) * band(y - 0.50, 0.095, 0.004); mix(knee, BLACK * 1.3); seam = leg * step(0.3, 0.36, nz) * band(np.abs(y - 0.50) - 0.088, 0.0016, 0.0008)
bump = knee * 0.3
# zipper
zip_ = torso * (z > 0) * band(x, 0.006) * step(0.9, 0.91, y); mix(zip_, GREY * (0.6 + 0.5 * (np.sin(y * 2400) > 0))[..., None]); bump = np.maximum(bump, zip_ * 0.4)
# the harness: strong black straps that hold you to your parachute
yy = np.where(z > 0, y, y); strap = torso * band(ax - 0.118 - 0.03 * step(1.2, 1.0, y) * (z > 0), 0.023) * step(0.93, 0.94, y); strap = np.maximum(strap, torso * (z > 0) * band(y - 1.245, 0.0125) * (ax < 0.13)); strap = np.maximum(strap, torso * band(y - 0.965 - 0.02 * (z < 0), 0.02) * 1.0)
ring = leg * band(y - 0.835 - 0.55 * (ax - 0.09), 0.024); strap = np.maximum(strap, ring)
weave = 0.82 + 0.25 * (np.sin((x + y) * 3800) * np.sin((x - y) * 3800) > 0); mix(strap, BLACK * 1.15 * weave[..., None])
edge = np.maximum.reduce([torso * band(np.abs(ax - 0.118 - 0.03 * step(1.2, 1.0, y) * (z > 0)) - 0.0185, 0.0011, 0.0006) * step(0.93, 0.94, y), leg * band(np.abs(y - 0.835 - 0.55 * (ax - 0.09)) - 0.019, 0.0011, 0.0006)]) * (np.sin((y + x + z) * 1300) > -0.2); mix(edge * 0.8, GREY * 1.3); mix(seam * (np.sin((x + y) * 1500) > -0.2), GREY)
bump = np.maximum(bump, strap)
# shiny metal: three rings on each shoulder, and buckles
metal = np.zeros((S, S), np.float32)
for cy, r in ((1.345, 0.021), (1.312, 0.015), (1.288, 0.011)): metal = np.maximum(metal, torso * (z > 0) * band(np.hypot(ax - 0.118, y - cy) - r, 0.0038, 0.0014))
bk = lambda cx, cy, w, h: torso * (z > 0) * np.maximum(band(ax - cx, w) * band(y - cy, h) - band(ax - cx, w * 0.62) * band(y - cy, h * 0.55), 0)
metal = np.maximum(metal, bk(0.0, 1.245, 0.026, 0.02)); metal = np.maximum(metal, bk(0.145, 1.02, 0.03, 0.022)); metal = np.maximum(metal, leg * (nz > 0.2) * np.maximum(band(ax - 0.10, 0.028) * band(y - 0.842, 0.03) - band(ax - 0.10, 0.017) * band(y - 0.842, 0.016), 0))
mix(metal, hue('#c9ced6')); bump = np.maximum(bump, metal * 1.5)
handle = torso * (z > 0) * (x < 0) * band(ax - 0.118 - 0.03 * step(1.2, 1.0, y), 0.013, 0.002) * band(y - 1.12, 0.040, 0.003); mix(handle, hue('#d81f26')); bump = np.maximum(bump, handle * 1.4)            # the red handle
cloth = suit.astype(np.float32); cloth = soft(cloth, 1.2); new = rgb * (0.55 + 0.45 * folds)[..., None] * (1 + 0.05 * (np.sin((x + y) * 5200) * np.sin((y - x) * 5200)))[..., None]
grey = np.repeat(lum[..., None], 3, 2); g2 = grey / max(1e-3, float(np.median(lum[gloves & ok])) if (gloves & ok).any() else 1); b2 = grey / max(1e-3, float(np.median(lum[boots & ok])) if (boots & ok).any() else 1)
pic = old * 1.0; pic = np.where(gloves[..., None], hue('#22262d') * (0.4 + 0.6 * g2) + (np.clip(g2 - 1.25, 0, 1) * 0.1), pic); sole = y < 0.03; shoe = np.where(sole[..., None], WHITE * 0.85, np.where((band(y - 0.075, 0.012) > 0.5)[..., None], ORANGE, hue('#2b3038'))); shoe = np.where((y > 0.13)[..., None], NAVY, shoe); pic = np.where(boots[..., None], shoe * (0.45 + 0.55 * b2), pic); pic = pic * (1 - cloth[..., None]) + new * cloth[..., None]; pic = np.clip(pic, 0, 1)
bump = bump * cloth
# fill the empty dots around the shapes, so you never see seams
def fill(a, have):
    a, have = a.copy(), have.copy()
    for _ in range(10):
        n = np.zeros_like(a); c = np.zeros(have.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): h = np.roll(have, (dy, dx), (0, 1)); n += np.roll(a, (dy, dx), (0, 1)) * h[..., None]; c += h
        k = ~have & (c > 0); a[k] = n[k] / c[k][:, None]; have |= k
    return a
pic = fill(pic, ok)
# the bump picture: folds from the scan, plus our straps and buckles
n = np.asarray(Image.open(T + 'body_normal.tga').convert('RGB')).astype(np.float32) / 127.5 - 1; h = soft(bump / 1.5, 1.6); gx, gy = np.gradient(h, axis=1), np.gradient(h, axis=0); n[..., 0] -= gx * 7; n[..., 1] += gy * 7; n /= np.linalg.norm(n, axis=-1, keepdims=True)
shine = np.clip(0.80 - 0.5 * metal * cloth - 0.12 * strap * cloth - 0.25 * boots, 0.2, 1)           # how rough is it? (metal is smooth)
im = lambda a, s: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((s, s), Image.LANCZOS)
def web(i, q): o = io.BytesIO(); i.save(o, 'WEBP', quality=q, method=5); return base64.b64encode(o.getvalue()).decode()
bn = im(n * 0.5 + 0.5, 1024); r = im(shine, 1024); bn = Image.merge('RGB', [bn.split()[0], bn.split()[1], r])      # red, green = bumps, blue = how rough
import glob
hp = glob.glob(f'{BOX}/*/{HEAD}/Textures/*head_color.tga')[0]; hc = Image.open(hp).convert('RGB').resize((1024, 1024), Image.LANCZOS); hn = Image.open(hp.replace('color', 'normal')).convert('RGB').resize((512, 512), Image.LANCZOS); hn = Image.merge('RGB', [hn.split()[0], hn.split()[1], Image.new('L', (512, 512), 140)])
pics = {'you_body': web(im(pic, 2048), 90), 'you_bump': web(bn, 92), 'you_head': web(hc, 90), 'you_headbump': web(hn, 90)}
out = {'tall': G['tall'], 'bind': e64(G['bind'])}
for k, m in (('body', body), ('head', head)): out[k] = {'pos': e64(m['pos']), 'nor': e64(m['nor']), 'uv': e64(m['uv']), 'bone': e64(m['bone']), 'wt': e64(m['wt']), 'lods': [e64(m['idx'])]}
s = "// You! The body and head are from Microsoft Rocketbox (https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft, MIT License: see LICENSE.txt\nSD.YOU=" + json.dumps(out, separators=(',', ':')) + ';\n' + ''.join(f"SD.HD.photo('{k}','{v}');\n" for k, v in pics.items())
open(OUT + '/you.js', 'w').write(s); im(pic, 1024).save('you-look.png'); print('you.js', len(s) // 1024, 'KB', {k: len(v) // 1024 for k, v in pics.items()}, 'head moved', move)
