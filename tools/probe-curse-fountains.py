"""Read-only: the Rotting Cavern curse fountains and the Jigeki runes that clear each one (770_SZ_Swamp, from the .pak).
    python tools/probe-curse-fountains.py > data/probe/curse_fountains.json
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import Asset
P = Pak(); lvl = '770_SZ_Swamp'
k = [f for f in P.files if f.endswith('/' + lvl + '.umap')][0]
a = Asset(P.read(k), P.read(k[:-5] + '.uexp')); ex = a.exports
def pos(i):
    for f in ex:
        if f.get('outer') == i + 1 and f['name'] in ('DefaultSceneRoot', 'Mesh', 'Root', 'SkeletalMesh'):
            try:
                r = a.export_props(f).get('RelativeLocation')
                if r: return [round(x) for x in r]
            except Exception: pass
out = {'level': lvl, 'fountains': [], 'runes': []}
for i, e in enumerate(ex):
    c = str(e['class'])
    if c == 'CurseFountain_BP_C':
        p = a.export_props(e); out['fountains'].append({'actor': e['name'], 'flag': p.get('NSDToSet'), 'pos': pos(i)})
    elif c == 'Jigeki_Rune_BP_C':
        p = a.export_props(e); t = [x for x in p.get('ActivatableTargets', []) if x.startswith('CurseFountain')]
        if t: out['runes'].append({'actor': e['name'], 'fountain': t[0], 'pos': pos(i)})
print(json.dumps(out, indent=1))
