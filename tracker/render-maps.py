"""Renders the PopTracker map images from the level geometry in data/geo.

    python tracker/render-maps.py [area ...]

For every area: one overview map, plus one map per region when the area is big. Regions come from the game's
own sublevels (each a natural part of an area: the Isle's dungeon, Cube Hall, outer isles...); a sublevel with
many locations is split further by its save points (Scrap Yard, Overlook, Ossi's Lab...), and tiny groups join
their nearest neighbour. Separate worlds on the same coordinates (Dekanima, Halls Shrouded in Darkness...) always
keep their own map. Save crystals and wing altars are drawn and labelled as landmarks.

Writes tracker/pack/images/maps/<map>.png and tracker/maps.json (per map: area, name, image size, world origin,
scale, and the location keys it shows) that tracker/build-pack.mjs uses to place the pins."""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
G = os.path.join(ROOT, 'data', 'geo')
MAX_W = 1000                 # image width cap (px)
MAX_SCALE = 0.12             # px per world unit (cm): small regions are not blown up past ~8 cm/px
SPLIT_AT = 30                # a sublevel with this many locations is split by its save points
MERGE_GAP = 8000             # a small group further than this (cm, height weighted) from all others keeps its own map
MIN_REGION = 5               # smaller groups join their nearest neighbour
SEPARATE = ('730', '760_Dekanima', '800', '900', '990')  # own worlds on shared coordinates: never merged
CELL = 1000                  # height-band grid cell (cm)
Z_WEIGHT = 2.0               # height counts double when grouping (floors stacked in towers and caves)

world = json.load(open(os.path.join(ROOT, 'randomizer', 'data', 'world.json')))
atlas = json.load(open(os.path.join(ROOT, 'data', 'atlas', 'atlas.json')))
M = json.load(open(os.path.join(G, 'meshes.json')))
raw = open(os.path.join(G, 'meshes.bin'), 'rb').read()
V = np.frombuffer(raw[:M['vbytes']], dtype='<f4').reshape(-1, 3)
I = np.frombuffer(raw[M['vbytes']:], dtype='<u4')
LEVELS = {os.path.basename(f)[:-5]: f for f in glob.glob(os.path.join(G, '[0-9]*.json'))}
_tri_cache = {}


def level_tris(name):
    """All triangles of one level as an (n, 3, 3) array (cached)."""
    if name not in _tri_cache:
        L = json.load(open(LEVELS[name]))
        out = []
        for ins in L.get('instances', []):
            r = M['meshes'][ins['mesh']]
            m = np.array(ins['m']).reshape(4, 3)
            v = V[r['v0']:r['v0'] + r['nv']] @ m[:3] + m[3]
            out.append(v[I[r['i0']:r['i0'] + r['ni']].reshape(-1, 3)])
        _tri_cache[name] = np.concatenate(out).astype(np.float32) if out else np.zeros((0, 3, 3), np.float32)
    return _tri_cache[name]


NAV_MAPS = {'umbada'}     # maps drawn over the walkable-floor data too (tracker/export-nav.mjs)
_nav = None


def nav_polys(x0, x1, y0, y1):
    """Walkable-floor polygons whose centre lies in the box: [(points (k, 2), height)]."""
    global _nav
    if _nav is None:
        N = json.load(open(os.path.join(ROOT, 'data', 'cache', 'navigation-floor.json')))
        pts = np.array(N['points'], np.float32).reshape(-1, 2)
        _nav = [(pts[s:s + c], h) for s, c, h in zip(N['starts'], N['counts'], N['heights'])]
    out = []
    for poly, h in _nav:
        cx, cy = poly[:, 0].mean(), poly[:, 1].mean()
        if x0 <= cx <= x1 and y0 <= cy <= y1:
            out.append((poly, h))
    return out


def ramp(t):
    """Height colour for floors: deep blue-teal (low) -> sea green -> pale sand (high)."""
    stops = [(0.0, (46, 70, 104)), (0.35, (58, 122, 132)), (0.7, (132, 172, 128)), (1.0, (226, 214, 160))]
    t = min(1.0, max(0.0, t))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            u = (t - a) / (b - a)
            return tuple(int(ca[i] + (cb[i] - ca[i]) * u) for i in range(3))
    return stops[-1][1]


def font(size):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf'):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def render(key, title, levels, locs, marks, out):
    xs = np.array([l['x'] for l in locs], float); ys = np.array([l['y'] for l in locs], float); zs = np.array([l['z'] for l in locs], float)
    pad = max(1200, 0.10 * max(np.ptp(xs), np.ptp(ys)))
    x0, x1, y0, y1 = xs.min() - pad, xs.max() + pad, ys.min() - pad, ys.max() + pad
    # height band: everything you stand on near these locations, nothing far overhead (ceilings, upper floors)
    z0, z1 = np.percentile(zs, 2) - 1500, np.percentile(zs, 98) + 700
    sc = min(MAX_W / (x1 - x0), MAX_SCALE)
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    img = Image.new('RGB', (W, H), (8, 9, 13))
    d = ImageDraw.Draw(img)
    # per 10 m cell: the height band of the locations within ~40 m (cells with none use the whole band)
    nx, ny = int((x1 - x0) // CELL) + 1, int((y1 - y0) // CELL) + 1
    gz_lo = np.full((nx, ny), z0, np.float32); gz_hi = np.full((nx, ny), z1, np.float32)
    has = np.zeros((nx, ny), bool); lo_acc = np.full((nx, ny), np.inf); hi_acc = np.full((nx, ny), -np.inf)
    R = 3
    for l in locs:
        ix, iy = int((l['x'] - x0) // CELL), int((l['y'] - y0) // CELL)
        sl = (slice(max(0, ix - R), ix + R + 1), slice(max(0, iy - R), iy + R + 1))
        lo_acc[sl] = np.minimum(lo_acc[sl], l['z'] - 1500); hi_acc[sl] = np.maximum(hi_acc[sl], l['z'] + 400); has[sl] = True
    gz_lo[has] = lo_acc[has]; gz_hi[has] = hi_acc[has]
    # the height you are probably standing at in each cell (nearest location's height): drawn last, on top
    gz_mid = np.full((nx, ny), np.nan, np.float32); best = np.full((nx, ny), np.inf)
    gx, gy = np.meshgrid(np.arange(nx), np.arange(ny), indexing='ij')
    for l in locs:
        dd = (gx - (l['x'] - x0) / CELL) ** 2 + (gy - (l['y'] - y0) / CELL) ** 2
        m = dd < best; best[m] = dd[m]; gz_mid[m] = l['z']
    tris = []; mids = []
    # the shell levels (050 ocean, 070 upper shell) hold the terrain of every outdoor area
    if not any(l.startswith(SEPARATE) for l in levels):
        levels = list(levels) + [l for l in LEVELS if l.startswith(('050', '070'))]
    for name in levels:
        t = level_tris(name)
        if not len(t):
            continue
        lo, hi = t.min(1), t.max(1)
        keep = (hi[:, 0] >= x0) & (lo[:, 0] <= x1) & (hi[:, 1] >= y0) & (lo[:, 1] <= y1) & (hi[:, 2] >= z0) & (lo[:, 2] <= z1)
        t, lo, hi = t[keep], lo[keep], hi[keep]
        # local height band: near locations, keep only what lies from 15 m below to 5 m above them, so a cave map
        # is not covered by the ground over it (and a surface map not by the caves under it)
        cx = ((t[:, :, 0].mean(1) - x0) // CELL).astype(int); cy = ((t[:, :, 1].mean(1) - y0) // CELL).astype(int)
        cx = np.clip(cx, 0, gz_lo.shape[0] - 1); cy = np.clip(cy, 0, gz_lo.shape[1] - 1)
        blo, bhi = gz_lo[cx, cy], gz_hi[cx, cy]
        k = (hi[:, 2] >= blo) & (lo[:, 2] <= bhi)
        tris.append(t[k]); mids.append(gz_mid[cx, cy][k])
    # walkable floor from the navigation data, for maps whose ground is landscape terrain the mesh export lacks
    if key in NAV_MAPS:
        for poly, z in nav_polys(x0, x1, y0, y1):
            cx = int(min(max((poly[:, 0].mean() - x0) // CELL, 0), gz_lo.shape[0] - 1))
            cy = int(min(max((poly[:, 1].mean() - y0) // CELL, 0), gz_lo.shape[1] - 1))
            if gz_lo[cx, cy] <= z <= gz_hi[cx, cy]:
                d.polygon([((px - x0) * sc, (py - y0) * sc) for px, py in poly], fill=ramp((z - z0) / max(1.0, z1 - z0)))
    if tris:
        tv = np.concatenate(tris)
        n = np.cross(tv[:, 1] - tv[:, 0], tv[:, 2] - tv[:, 0])
        up = np.abs(n[:, 2]) / (np.linalg.norm(n, axis=1) + 1e-9)
        zc = tv[:, :, 2].mean(1); mid = np.concatenate(mids)
        px = (tv[:, :, 0] - x0) * sc; py = (tv[:, :, 1] - y0) * sc
        # draw far-from-your-level first and the floors at the locations' own height last, so a cave map shows the
        # cave floor even under a plateau, and a surface map the ground over a cave (walls stay behind floors)
        order = np.lexsort((zc, -np.abs(zc - mid) - (up < 0.45) * 50))
        for k in order:
            t = (zc[k] - z0) / max(1.0, z1 - z0)
            if up[k] < 0.45:
                col = (96, 84, 76)                       # walls and cliffs: warm grey, darker than any floor
            else:
                col = ramp(t)
            d.polygon(list(zip(px[k], py[k])), fill=col)
    img = img.filter(ImageFilter.SMOOTH)
    d = ImageDraw.Draw(img)
    f = font(max(11, min(15, W // 70)))
    for m in marks:  # save crystals (diamond) and wing altars (wing triangle), labelled
        mx, my = (m['pos'][0] - x0) * sc, (m['pos'][1] - y0) * sc
        if not (0 <= mx < W and 0 <= my < H):
            continue
        if m['category'] == 'monument':
            d.polygon([(mx, my - 9), (mx + 7, my), (mx, my + 9), (mx - 7, my)], fill=(120, 200, 255), outline=(10, 20, 40))
        else:
            d.polygon([(mx - 9, my + 6), (mx, my - 8), (mx + 9, my + 6)], fill=(255, 210, 110), outline=(40, 25, 5))
        d.text((mx + 11, my - 8), m['label'], fill=(235, 240, 245), font=f, stroke_width=3, stroke_fill=(8, 10, 14))
    d.text((10, 8), title, fill=(240, 240, 240), font=font(18), stroke_width=3, stroke_fill=(8, 10, 14))
    img.save(out, optimize=True)
    return {'width': W, 'height': H, 'x0': float(x0), 'y0': float(y0), 'scale': float(sc)}


def pretty_level(lv):
    return {'110_GR_dungeon': 'Dungeon', '120_GR_goldenroom': 'Golden Room', '125_GR_CubeHall': 'Cube Hall',
            '130_GR_outerisles': 'Outer Isles', '400_MAUS_entrance': 'Deimpo Entrance Caves', '210_AQ_underground': 'Underground',
            '710_SZ_AQ': 'Shadow Temple', '800_FinalZone': 'Final Zone', '760_Dekanima': 'Dekanima', '730_HOD': 'Halls Shrouded in Darkness',
            '310_LIB_exterior': 'Exterior', '320_LIB_basement': 'Basement', '610_Castle_Ext': 'Exterior',
            '775_JigekiTemple': 'Jigeki Temple', '750_SZ_MAUS2': 'Depths under Deimpo',
            '420_MAUS_mid': 'Mausoleum Halls', '450_MAUS_darkmaze': 'Dark Maze', '760_SZ_AUT': 'Record of Sin', '700_SZ_GR': 'Under the Isle',
            '720_SZ_LIB': 'Under the Tower', '200_AQ': 'Obmuer Temple', '500_AUT': 'Ancient World', '600_Castle': 'Castle'}.get(lv, lv.split('_', 1)[-1].replace('_', ' '))


def dist(a, b):
    return np.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (Z_WEIGHT * (a[2] - b[2])) ** 2)


def regions_of(key, locs, marks):
    """[(name, [locations])]: sublevels, big ones split by save point, small groups merged."""
    cen = lambda g: tuple(np.mean([[l['x'], l['y'], l['z']] for l in g], 0))
    by_level = {}
    for l in locs:
        by_level.setdefault(l.get('level') or '?', []).append(l)
    groups = []  # [name, level, locs]
    for lv, g in by_level.items():
        seeds = [m for m in marks if m['category'] == 'monument' and min(dist(m['pos'], (l['x'], l['y'], l['z'])) for l in g) < 6000]
        if len(g) >= SPLIT_AT and len(seeds) >= 2:
            parts = {}
            for l in g:
                s = min(seeds, key=lambda m: dist(m['pos'], (l['x'], l['y'], l['z'])))
                parts.setdefault(s['label'], []).append(l)
            groups += [[n, lv, p] for n, p in parts.items()]
        else:
            groups.append([None, lv, g])
    # level-less locations (events) and tiny groups join the nearest group (never across separate worlds)
    changed = True
    while changed and len(groups) > 1:
        changed = False
        groups.sort(key=lambda g: len(g[2]))
        for g in groups:
            sep = g[1].startswith(SEPARATE)
            if (len(g[2]) >= MIN_REGION or sep or g[1].startswith('#')) and g[1] != '?':
                continue
            others = [o for o in groups if o is not g and not o[1].startswith(SEPARATE)]
            if not others:
                continue
            c = cen(g[2])
            best = min(others, key=lambda o: min(dist((l['x'], l['y'], l['z']), (k['x'], k['y'], k['z'])) for l in g[2] for k in o[2]))
            gap = min(dist((l['x'], l['y'], l['z']), (k['x'], k['y'], k['z'])) for l in g[2] for k in best[2])
            if g[1] != '?' and gap > MERGE_GAP:
                g[0] = g[0] or pretty_level(g[1]); g[1] = '#' + g[1]  # far from everything (outer isles): own map
                changed = True
                break
            best[2] += g[2]; groups.remove(g); changed = True
            break
    out = []
    for name, lv, g in groups:
        if name is None:
            c = cen(g)
            near = [m for m in marks if m['category'] == 'monument' and dist(m['pos'], c) < 5000]
            name = min(near, key=lambda m: dist(m['pos'], c))['label'] if near and lv in ('?',) else pretty_level(lv.lstrip('#'))
        out.append((name, g))
    names = {}
    for i, (n, g) in enumerate(out):  # unique names
        names[n] = names.get(n, 0) + 1
        if names[n] > 1:
            out[i] = (f'{n} {names[n]}', g)
    return sorted(out, key=lambda r: min(l.get('vanillaSphere') or 0 for l in r[1]))


def main():
    os.makedirs(os.path.join(HERE, 'pack', 'images', 'maps'), exist_ok=True)
    only = sys.argv[1:]
    path = os.path.join(HERE, 'maps.json')
    meta = json.load(open(path)) if os.path.exists(path) and only else {}
    if only:
        meta = {k: v for k, v in meta.items() if v.get('area') not in only}
    for area in world['areas']:
        key = area['key']
        if only and key not in only:
            continue
        locs = [l for l in world['locations'] if l['area'] == key and l.get('x') is not None]
        if not locs:
            continue
        marks = [m for m in atlas.get('markers', []) if m.get('region') == key and m.get('category') in ('monument', 'altar') and m.get('pos')]
        lvset = sorted({l['level'] for l in locs if l.get('level')})
        main_lv = [lv for lv in lvset if not lv.startswith(SEPARATE)] or lvset
        info = render(key, area['name'], main_lv, [l for l in locs if not (l.get('level') or '').startswith(SEPARATE)] or locs, marks,
                      os.path.join(HERE, 'pack', 'images', 'maps', f'{key}.png'))
        meta[key] = {'area': key, 'name': area['name'], 'overview': True,
                     'keys': [l['key'] for l in locs if not (l.get('level') or '').startswith(SEPARATE)], **info}
        regs = regions_of(key, locs, marks)
        print(key, info['width'], info['height'], '|', ', '.join(f'{n} ({len(g)})' for n, g in regs))
        if len(regs) < 2:
            continue
        for i, (name, g) in enumerate(regs, 1):
            mk = f'{key}__{i}'
            lv = sorted({l['level'] for l in g if l.get('level')}) or main_lv
            info = render(mk, f"{area['name']}: {name}", lv, g, marks, os.path.join(HERE, 'pack', 'images', 'maps', f'{mk}.png'))
            meta[mk] = {'area': key, 'name': name, 'overview': False, 'keys': [l['key'] for l in g], **info}
    json.dump(meta, open(path, 'w'), indent=1)


if __name__ == '__main__':
    main()
