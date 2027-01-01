# Adds the pictures to the people made by make-people.js, and writes js/people/*.js (you don't need this to play).
# Usage: python3 make-people.py <folder with the .json files> <Rocketbox Assets/Avatars folder> <output folder js/people>
import base64, glob, io, json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageFilter
SRC, BOX, OUT = sys.argv[1:4]
LICENSE = "// People from Microsoft Rocketbox (https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft, MIT License: see js/people/LICENSE.txt\n"

def pack(name):
    d = json.load(open(f'{SRC}/{name}.json')); T = glob.glob(f'{BOX}/*/{name}/Textures'); files = {k: glob.glob(f'{T[0]}/*{k}_color.tga') for k in ('body', 'head', 'opacity')}
    get = lambda k, s: Image.open(files[k][0]).resize((s, s), Image.LANCZOS) if files[k] else Image.new('RGBA', (s, s), (0, 0, 0, 0))
    body = np.asarray(get('body', 768).convert('RGB')).astype(np.float32); r, g, b = body[..., 0], body[..., 1], body[..., 2]
    # where is skin? (its color never changes, but clothes can get another color)
    y = 0.299 * r + 0.587 * g + 0.114 * b; cb, cr = (b - y) * 0.564, (r - y) * 0.713; skin = ((cr > 8) & (cr < 48) & (cb < -6) & (cb > -42) & (cr + cb > -14) & (cr + cb < 20) & (y > 25)).astype(np.uint8) * 255
    skin = np.asarray(Image.fromarray(skin).filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MaxFilter(5)))
    im = Image.new('RGBA', (1152, 768)); im.paste(Image.merge('RGBA', [*Image.fromarray(body.astype(np.uint8)).split(), Image.fromarray(np.where(skin > 127, 204, 255).astype(np.uint8))]), (0, 0))
    im.paste(get('head', 384).convert('RGBA'), (768, 0)); im.paste(get('opacity', 384).convert('RGBA'), (768, 384))
    uv = np.frombuffer(base64.b64decode(d['uv']), np.uint16).reshape(-1, 2).astype(np.float64) / 65535; part = np.frombuffer(base64.b64decode(d.pop('part')), np.uint8)
    at = np.array([[0, 0, 768], [768, 0, 384], [768, 384, 384]])[part]; q = np.clip(uv, 0.5 / at[:, 2:3], 1 - 0.5 / at[:, 2:3]) * at[:, 2:3] + at[:, :2]; d['uv'] = base64.b64encode(np.round(q / [1152, 768] * 65535).astype(np.uint16).tobytes()).decode()
    o = io.BytesIO(); im.save(o, 'WEBP', quality=86, alpha_quality=60, method=5); s = LICENSE + f"SD.People.add('{name}'," + json.dumps(d, separators=(',', ':')) + f",'{base64.b64encode(o.getvalue()).decode()}');\n"
    open(f'{OUT}/{name}.js', 'w').write(s); return name, len(s) // 1024, len(o.getvalue()) // 1024

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); names = sorted(os.path.basename(f)[:-5] for f in glob.glob(SRC + '/*.json')); names = [n for n in names if n not in ('moves', 'Gardener_Male_01')]
    with Pool(3) as p: r = p.map(pack, names, 1)
    open(OUT + '/moves.js', 'w').write(LICENSE + 'SD.People.moves(' + open(SRC + '/moves.json').read() + ');\n'); print(r, 'KB together', sum(x[1] for x in r), os.path.getsize(OUT + '/moves.js') // 1024)
