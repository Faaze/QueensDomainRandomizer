"""Extract collidable level geometry from the game's .pak (read-only) for pathing and the 3D viewer.

    python tools/extract-geometry.py [level ...]

For every placed StaticMeshComponent (own mesh, or the mesh of the blueprint/class template it was made from)
that has collision, writes its world transform; every mesh used gets its LOD0 triangles once.
Outputs:  data/geo/meshes.bin + data/geo/meshes.json   (vertex/index ranges per mesh)
          data/geo/<level>.json                         (instances: mesh, 3x4 world matrix, actor)
"""
import json, math, os, re, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import Asset

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'geo')
MAPS = 'QueensDomain/Content/RuinsLevel/Maps/'
SKIP_LEVELS = re.compile(r'Cutscene|ShaderCompile|Shared_Base_Lighting|Ocean_Shadow|Intro_Level|^Ruins_Level_00$')
SKIP_PATH = re.compile(r'/Game/(Items|VFX|Enemies)/|CharmHints|AudioOcclusion|EnemyPPC|/Engine/', re.I)  # pickups, effects, enemy-only and audio-only meshes
SKIP_MESH = re.compile(r'water|fog|godray|light_?shaft|decal|lilypad|cobweb|^web|seaweed|vine|ivy|grass|flower|moss|plant|candle|flame|dust|cloud|sky|bubble|beam|glow', re.I)
SMC = {'StaticMeshComponent'}
NO_COLL = re.compile(r'NoCollision|Overlap|Trigger|Spectator|UI$', re.I)

P = Pak()
pkg_cache = {}
def load_pkg(path):  # '/Game/X/Y' -> Asset or None
    if path in pkg_cache: return pkg_cache[path]
    k = 'QueensDomain/Content/' + path[len('/Game/'):]
    a = None
    for ext in ('.uasset', '.umap'):
        if k + ext in P.files:
            try: a = Asset(P.read(k + ext), P.read(k + '.uexp'))
            except Exception: a = None
            break
    pkg_cache[path] = a
    return a

def imp_pkg(a, i):  # negative import index -> package path
    while i < 0:
        cls, name, outer = a.imports[-i - 1]
        if outer == 0: return name
        i = outer
    return None

def props(a, e):
    try: return a.export_props(e)
    except Exception: return {}

def mesh_path(a, name):  # StaticMesh object name referenced by asset a -> its package path
    if not name: return None
    for i, (cls, nm, outer) in enumerate(a.imports):
        if nm == name and cls == 'StaticMesh': return imp_pkg(a, -(i + 1))
    for e in a.exports:
        if e['name'] == name and str(e['class']) == 'StaticMesh': return '(self)'
    return None

# template lookup: component export -> (asset, export) of its archetype (SCS _GEN_VARIABLE or class default subobject)
def template_of(a, e):
    t = e.get('tmpl', 0)
    if t < 0:
        cls, name, outer = a.imports[-t - 1]
        pk = imp_pkg(a, t); ta = load_pkg(pk) if pk else None
        if ta:
            for x in ta.exports:
                if x['name'] == name: return ta, x
    elif t > 0:
        return a, a.exports[t - 1]
    return None, None

def resolved(a, e, depth=0):  # merged props: template chain first, instance overrides
    p = dict(props(a, e)); src = a
    if depth < 4:
        ta, te = template_of(a, e)
        if te is not None:
            tp, tsrc = resolved(ta, te, depth + 1)
            for k, v in tp.items(): p.setdefault(k, v)
            if 'StaticMesh' not in props(a, e) and 'StaticMesh' in tp: src = tsrc
    return p, src

def rot_matrix(r):
    p, y, ro = (math.radians(v) for v in r)
    SP, CP, SY, CY, SR, CR = math.sin(p), math.cos(p), math.sin(y), math.cos(y), math.sin(ro), math.cos(ro)
    return [[CP * CY, CP * SY, SP], [SR * SP * CY - CR * SY, SR * SP * SY + CR * CY, -SR * CP], [-(CR * SP * CY + SR * SY), CY * SR - CR * SP * SY, CR * CP]]

def local_m(p):  # rows: x-axis, y-axis, z-axis (scaled), translation
    loc = p.get('RelativeLocation') or [0, 0, 0]; rot = p.get('RelativeRotation') or [0, 0, 0]; sc = p.get('RelativeScale3D') or [1, 1, 1]
    if isinstance(loc, dict): loc = [loc['X'], loc['Y'], loc['Z']]
    if isinstance(rot, dict): rot = [rot.get('Pitch', 0), rot.get('Yaw', 0), rot.get('Roll', 0)]
    if isinstance(sc, dict): sc = [sc['X'], sc['Y'], sc['Z']]
    R = rot_matrix(rot)
    return [[R[i][j] * sc[i] for j in range(3)] for i in range(3)] + [list(loc)]

def compose(parent, child):  # world = parent(child(v))
    out = []
    for i in range(3): out.append([sum(child[i][k] * parent[k][j] for k in range(3)) for j in range(3)])
    t = child[3]; out.append([sum(t[k] * parent[k][j] for k in range(3)) + parent[3][j] for j in range(3)])
    return out

# ---------- mesh library ----------
meshes = {}   # path -> {v0, nv, i0, ni} into the shared buffers (kept across runs: levels can be extracted one call at a time)
VB = bytearray(); IB = bytearray()
if os.path.exists(os.path.join(OUT, 'meshes.json')) and '--fresh' not in sys.argv:
    _j = json.load(open(os.path.join(OUT, 'meshes.json'))); _raw = open(os.path.join(OUT, 'meshes.bin'), 'rb').read()
    VB = bytearray(_raw[:_j['vbytes']]); IB = bytearray(_raw[_j['vbytes']:]); meshes = dict(_j['meshes'])
def mesh_tris(path):
    if path in meshes: return meshes[path]
    meshes[path] = None
    a = load_pkg(path)
    if not a: return None
    sm = next((e for e in a.exports if str(e['class']) == 'StaticMesh'), None)
    if sm is None or not any(str(e['class']) == 'BodySetup' for e in a.exports): return None  # no collision
    d = a.ue[sm['off'] - a.total: sm['off'] - a.total + sm['size']]
    pos = None; p = -1
    while True:
        p = d.find(b'\x0c\x00\x00\x00', p + 1)
        if p < 0 or p > len(d) - 16: break
        s, n, es, c = struct.unpack_from('<IIii', d, p)
        if es == 12 and n == c and n > 2 and p + 16 + 12 * n <= len(d): pos = (p + 16, n); break
    if not pos: return None
    p0, n = pos; end = p0 + 12 * n; idx = None
    q = end - 1
    while True:
        q = d.find(b'\x01\x00\x00\x00', q + 1)
        if q < 0 or q > len(d) - 8: break
        p = q - 4
        if p < end: continue
        b, es, c = struct.unpack_from('<Iii', d, p)
        if b in (0, 1) and es == 1 and c > 0:
            w = 4 if b else 2
            if c % w or (c // w) % 3 or p + 12 + c > len(d): continue
            ii = struct.unpack_from('<%d%s' % (c // w, 'I' if b else 'H'), d, p + 12)
            if max(ii) < n: idx = ii; break
    if idx is None: return None
    rec = {'v0': len(VB) // 12, 'nv': n, 'i0': len(IB) // 4, 'ni': len(idx)}
    VB.extend(d[p0:end]); IB.extend(struct.pack('<%dI' % len(idx), *idx))
    meshes[path] = rec
    return rec

# ---------- levels ----------
levels = [a for a in sys.argv[1:] if not a.startswith('--')] or sorted(k[len(MAPS):-5] for k in P.files if k.startswith(MAPS) and k.endswith('.umap') and not SKIP_LEVELS.search(k[len(MAPS):-5]))
summary = {}
for lv in levels:
    a = Asset(P.read(MAPS + lv + '.umap'), P.read(MAPS + lv + '.uexp'))
    byname = {}
    for i, e in enumerate(a.exports): byname.setdefault((e['outer'], e['name']), i)
    wm_cache = {}
    def world_m(i, depth=0):
        if i in wm_cache: return wm_cache[i]
        e = a.exports[i]; p, _ = resolved(a, e)
        m = local_m(p); par = p.get('AttachParent')
        if par and depth < 12:
            j = byname.get((e['outer'], par))
            if j is not None and j != i: m = compose(world_m(j, depth + 1), m)
        wm_cache[i] = m
        return m
    inst = []; skipped = {'nomesh': 0, 'nocoll': 0, 'decor': 0, 'unparsed': 0}; dropped = []
    for i, e in enumerate(a.exports):
        if str(e['class']) not in SMC: continue
        p, src = resolved(a, e)
        mn = p.get('StaticMesh')
        if not mn: skipped['nomesh'] += 1; continue
        path = mesh_path(src, mn)
        if path == '(self)' or not path: skipped['nomesh'] += 1; continue
        if SKIP_MESH.search(path.rsplit('/', 1)[-1]) or SKIP_PATH.search(path): skipped['decor'] += 1; continue
        bi = p.get('BodyInstance') or {}
        prof = bi.get('CollisionProfileName') if isinstance(bi, dict) else None
        if prof and NO_COLL.search(str(prof)):
            skipped['nocoll'] += 1
            if '--debug' in sys.argv: dropped.append({'mesh': path, 'why': 'profile ' + str(prof), 'm': [round(v, 1) for row in world_m(i) for v in row]})
            continue
        rec = mesh_tris(path)
        if not rec:
            skipped['unparsed' if meshes.get(path) is None and load_pkg(path) else 'nocoll'] += 1
            if '--debug' in sys.argv: dropped.append({'mesh': path, 'why': 'no collision/unparsed', 'm': [round(v, 1) for row in world_m(i) for v in row]})
            continue
        actor = a.exports[e['outer'] - 1]['name'] if e['outer'] > 0 else ''
        m = world_m(i)
        inst.append({'mesh': path, 'm': [round(v, 4) for row in m for v in row], 'actor': actor})
    json.dump({'level': lv, 'instances': inst}, open(os.path.join(OUT, lv + '.json'), 'w'))
    if '--debug' in sys.argv: json.dump(dropped, open(os.path.join(OUT, 'debug-' + lv + '.dropped.json'), 'w'))
    tris = sum(meshes[x['mesh']]['ni'] // 3 for x in inst)
    summary[lv] = {'instances': len(inst), 'tris': tris, **skipped}
    print(lv, summary[lv], flush=True)
open(os.path.join(OUT, 'meshes.bin'), 'wb').write(bytes(VB) + bytes(IB))
json.dump({'vbytes': len(VB), 'meshes': {k: v for k, v in meshes.items() if v}}, open(os.path.join(OUT, 'meshes.json'), 'w'))
print('meshes', sum(1 for v in meshes.values() if v), 'verts', len(VB) // 12, 'indices', len(IB) // 4)
