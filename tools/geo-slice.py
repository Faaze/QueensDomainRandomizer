"""Top-down slice image of the extracted level geometry (data/geo) for checking: walls red, floors blue.
    python tools/geo-slice.py x0 x1 y0 y1 z0 z1 out.png [x,y,color ...]"""
import json, glob, os, sys, numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); G = os.path.join(ROOT, 'data', 'geo')
x0, x1, y0, y1, z0, z1 = map(float, sys.argv[1:7]); out = sys.argv[7]
M = json.load(open(os.path.join(G, 'meshes.json'))); raw = open(os.path.join(G, 'meshes.bin'), 'rb').read()
V = np.frombuffer(raw[:M['vbytes']], dtype='<f4').reshape(-1, 3); I = np.frombuffer(raw[M['vbytes']:], dtype='<u4')
W = 900; sc = W / (x1 - x0); H = int((y1 - y0) * sc)
img = Image.new('RGB', (W, H), (20, 20, 24)); d = ImageDraw.Draw(img); hits = {}
for f in sorted(glob.glob(os.path.join(G, '[0-9]*.json'))):
    if os.path.basename(f)[:3] in ('900', '990', '730') or 'Dekanima' in f: continue  # separate worlds on the same coordinates
    L = json.load(open(f))
    for ins in L.get('instances', []):
        r = M['meshes'][ins['mesh']]; m = np.array(ins['m']).reshape(4, 3)
        v = V[r['v0']:r['v0'] + r['nv']] @ m[:3] + m[3]
        if v[:, 0].max() < x0 or v[:, 0].min() > x1 or v[:, 1].max() < y0 or v[:, 1].min() > y1 or v[:, 2].max() < z0 or v[:, 2].min() > z1: continue
        tv = v[I[r['i0']:r['i0'] + r['ni']].reshape(-1, 3)]
        zmin, zmax = tv[:, :, 2].min(1), tv[:, :, 2].max(1)
        tv = tv[(zmax >= z0) & (zmin <= z1)]
        if not len(tv): continue
        hits[ins['mesh'].rsplit('/', 1)[-1] + ' @' + L['level']] = len(tv)
        n = np.cross(tv[:, 1] - tv[:, 0], tv[:, 2] - tv[:, 0]); nz = np.abs(n[:, 2]) / (np.linalg.norm(n, axis=1) + 1e-9)
        order = np.argsort(tv[:, :, 2].mean(1))  # draw low first, high last
        for k in order:
            tri = tv[k]; zz = (tri[:, 2].mean() - z0) / max(1, z1 - z0)
            col = (200, 80, 60) if nz[k] < 0.5 else (int(40 + 60 * zz), int(60 + 90 * zz), int(80 + 120 * zz))
            d.polygon([((p[0] - x0) * sc, (p[1] - y0) * sc) for p in tri], fill=col)
for a in sys.argv[8:]:
    x, y, c = a.split(','); px, py = (float(x) - x0) * sc, (float(y) - y0) * sc; d.ellipse([(px - 6, py - 6), (px + 6, py + 6)], fill=c)
img.save(out)
for k, v in sorted(hits.items(), key=lambda kv: -kv[1])[:10]: print(v, k)
