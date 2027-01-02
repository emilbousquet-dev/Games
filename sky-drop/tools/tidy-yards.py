"""No grass in little alleys and small courtyards! This tidies js/ground-map.js after make-ground.py.

You only need this to make the file again. To play, you don't need it!

    python tidy-yards.py <folder with a picture of the houses (red) and parks (green) of every square kilometer> <js folder of the game>

Between houses there is stone, when the gap is less than 24 meters wide. Parks and lawns keep their grass. Small spots of grass next to houses become stone too.
Needs: pip install numpy scipy pillow
"""
import base64, io, json, multiprocessing, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
PICS, OUT = sys.argv[1:3]; M, R = 40, 12
def one(job):
    name, data = job; g = np.pad(np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')), ((M, M), (M, M), (0, 0)), mode='edge').copy(); h = np.asarray(Image.open(f'{PICS}/{name}.png').convert('RGB')); house, park = h[..., 0] > 127, h[..., 1] > 127
    room = nd.distance_transform_edt(~house); wide = nd.distance_transform_edt(room < R) <= R; yard = ~house & ~wide & ~park; grass = g[..., 0] > 120; before = grass.sum()
    near = room < 40; lab, n = nd.label(grass & ~yard & ~house); size = np.bincount(lab.ravel()); small = grass & (size < 170)[lab] & ~park & near; fix = (yard & (grass | (g[..., 2] > 120))) | small
    g[fix] = (0, 255, 0); g = g[M:-M, M:-M]; b = io.BytesIO(); Image.fromarray(g).save(b, 'WEBP', lossless=True, quality=100, method=6); return name, base64.b64encode(b.getvalue()).decode(), before, int((fix & grass & ~house).sum())
if __name__ == '__main__':
    text = open(f'{OUT}/ground-map.js').read(); a = text.index('SD.HD.ground(') + 13; z = text.rindex(')'); D = json.loads(text[a:z])
    with multiprocessing.Pool(4) as pool: r = pool.map(one, D.items(), 2)
    open(f'{OUT}/ground-map.js', 'w').write(text[:a] + json.dumps({q[0]: q[1] for q in r}, separators=(',', ':')) + text[z:]); print(len(r), 'pictures, grass', sum(q[2] for q in r), 'm2, turned to stone', sum(q[3] for q in r), 'm2')
