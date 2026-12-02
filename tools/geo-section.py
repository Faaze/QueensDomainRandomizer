"""Side view (vertical cross-section) of the extracted level geometry along a line, for checking jumps/drops.
    python tools/geo-section.py ax,ay bx,by z0 z1 out.png [--slab 150] [x,y,z,color ...]"""
import json, glob, os, sys, numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); G = os.path.join(ROOT, 'data', 'geo')
args = [a for a in sys.argv[1:]]
slab = 150
if '--slab' in args: i = args.index('--slab'); slab = float(args[i + 1]); del args[i:i + 2]
A = np.array(list(map(float, args[0].split(',')))); Bp = np.array(list(map(float, args[1].split(',')))); z0, z1 = float(args[2]), float(args[3]); out = args[4]
d = Bp - A; L = np.linalg.norm(d); u = d / L; nrm = np.array([-u[1], u[0]])
pad = 1500; W = 1000; sc = W / (L + 2 * pad); Hh = int((z1 - z0) * sc)
M = json.load(open(os.path.join(G, 'meshes.json'))); raw = open(os.path.join(G, 'meshes.bin'), 'rb').read()
V = np.frombuffer(raw[:M['vbytes']], dtype='<f4').reshape(-1, 3); I = np.frombuffer(raw[M['vbytes']:], dtype='<u4')
img = Image.new('RGB', (W, Hh), (20, 20, 24)); dr = ImageDraw.Draw(img)
lo = np.minimum(A, Bp) - pad; hi = np.maximum(A, Bp) + pad
for f in sorted(glob.glob(os.path.join(G, '[0-9]*.json'))):
    if os.path.basename(f)[:3] in ('900', '990', '730') or 'Dekanima' in f: continue
    Lv = json.load(open(f))
    for ins in Lv.get('instances', []):
        r = M['meshes'][ins['mesh']]; m = np.array(ins['m']).reshape(4, 3)
        v = V[r['v0']:r['v0'] + r['nv']] @ m[:3] + m[3]
        if v[:, 0].max() < lo[0] or v[:, 0].min() > hi[0] or v[:, 1].max() < lo[1] or v[:, 1].min() > hi[1] or v[:, 2].max() < z0 or v[:, 2].min() > z1: continue
        tv = v[I[r['i0']:r['i0'] + r['ni']].reshape(-1, 3)]
        off = (tv[:, :, :2] - A) @ nrm  # distance from the plane
        keep = (off.min(1) <= slab) & (off.max(1) >= -slab)
        al = (tv[:, :, :2] - A) @ u
        keep &= (al.max(1) >= -pad) & (al.min(1) <= L + pad) & (tv[:, :, 2].max(1) >= z0) & (tv[:, :, 2].min(1) <= z1)
        for tri, a2 in zip(tv[keep], al[keep]):
            n = np.cross(tri[1] - tri[0], tri[2] - tri[0]); nz = abs(n[2]) / (np.linalg.norm(n) + 1e-9)
            dr.polygon([((a + pad) * sc, (z1 - p[2]) * sc) for a, p in zip(a2, tri)], fill=(200, 80, 60) if nz < 0.5 else (70, 90, 110))
for a in args[5:]:
    x, y, z, c = a.split(','); p = np.array([float(x), float(y)]); al = (p - A) @ u
    dr.ellipse([((al + pad) * sc - 6, (z1 - float(z)) * sc - 6), ((al + pad) * sc + 6, (z1 - float(z)) * sc + 6)], fill=c)
img.save(out); print('saved', out, W, Hh)
