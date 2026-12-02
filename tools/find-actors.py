"""Find placed actors of given classes in every level map of the game's .pak (read-only) and print their
world positions as JSON.

    python tools/find-actors.py <class-substring> [<class-substring> ...] > out.json
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import Asset

pats = [p.lower() for p in sys.argv[1:]]
P = Pak(); out = []
for k in sorted(P.files):
    if not (k.startswith('QueensDomain/Content/RuinsLevel/Maps/') and k.endswith('.umap')): continue
    base = k[:-5]; level = base.split('/')[-1]
    try: a = Asset(P.read(k), P.read(base + '.uexp'))
    except Exception as e: print('skip', level, e, file=sys.stderr); continue
    for idx, e in enumerate(a.exports):
        cls = str(e['class'])
        if not any(p in cls.lower() for p in pats): continue
        try: props = a.export_props(e)
        except Exception as ex: props = {'error': str(ex)}
        pos = None
        rc = props.get('RootComponent'); rot = scale = None
        comp = next((c for c in a.exports if c.get('outer') == idx + 1 and c['name'] == rc), None) if rc else None
        if comp:
            try:
                cp = a.export_props(comp); pos = cp.get('RelativeLocation'); rot = cp.get('RelativeRotation'); scale = cp.get('RelativeScale3D')
            except Exception: pass
        slim = {x: v for x, v in props.items() if not re.search(r'Component$|UberGraph|RootComponent|Mesh|Material|Sound|FX', x)}
        out.append({'level': level, 'actor': e['name'], 'class': cls, 'pos': pos, 'rot': rot, 'scale': scale, 'props': slim})
print(json.dumps(out, indent=1, default=str))
