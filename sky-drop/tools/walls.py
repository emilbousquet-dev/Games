# make-streets.py and clean-trees.py use this: where do the famous buildings stand? (only the pieces that touch the ground)
def famous(M):
    d = np.frombuffer(base64.b64decode(M['exact']), '<i2').tolist(); i = 0; out = [shapely.Polygon([(3079.5, 2844.1), (3229.7, 2773.4), (3254.5, 2825.9), (3104.3, 2896.6)])]      # (the Centre Pompidou)
    while i < len(d):
        kind, base, n = d[i] & 3, d[i + 2], d[i + 4]; i += 5; size = 3 if kind == 1 else 2; rr = []
        for _ in range(n): k = d[i]; rr.append(np.array(d[i + 1:i + 1 + size * k]).reshape(-1, size)[:, :2] * M['fine']); i += 1 + size * k
        if base < 30: out.append(shapely.Polygon(rr[0], rr[1:]))
    for r in M['roofs']:
        d = np.frombuffer(base64.b64decode(r['rings']), '<i2').tolist(); i = 0
        while i < len(d):
            n = d[i]; i += 1; rr = []
            for _ in range(n): k = d[i]; rr.append(np.array(d[i + 1:i + 1 + 2 * k]).reshape(-1, 2) * M['fine']); i += 1 + 2 * k
            out.append(shapely.Polygon(rr[0], rr[1:]))
    return shapely.make_valid(np.array(out))
