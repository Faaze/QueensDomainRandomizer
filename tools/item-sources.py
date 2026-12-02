"""Read-only: what every item source in the game hands out, from the .pak.

    python tools/item-sources.py > data/probe/item_sources.json

pickups:  pickup class -> {item data path: count}   (ItemsToGrant on the class default object)
drops:    EnemyData name -> [[item data path, chance], ...]   (the enemy's Drop struct)
items:    item data name -> {path, key, consumable}   (DataImportKey is the string-table key of its name)
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import Asset

P = Pak()
out = {'pickups': {}, 'drops': {}, 'items': {}, 'errors': []}
for k in sorted(P.files):
    if not k.endswith('.uasset') or '/RuinsLevel/Maps/' in k: continue
    head = P.read(k)
    want_pick = b'ItemsToGrant' in head
    want_drop = b'Default__EnemyData_C' in head
    want_item = b'FS_ItemData' in head and '/Items/' in k
    if not (want_pick or want_drop or want_item): continue
    name = k.split('/')[-1][:-7]
    try:
        a = Asset(head, P.read(k[:-7] + '.uexp'))
        for e in a.exports:
            en = e['name']
            if want_pick and en == f'Default__{name}_C':
                p = a.export_props(e)
                if isinstance(p.get('ItemsToGrant'), dict): out['pickups'][name + '_C'] = p['ItemsToGrant']
            elif want_drop and en == name and 'EnemyData' in str(e['class']):
                d = a.export_props(e).get('Drop') or {}
                drops = []
                for ik, ck in (('Item_10', 'Chance_6'), ('Item2_15', 'Chance2_16')):
                    it = next((v for kk, v in d.items() if kk.startswith(ik)), None)
                    ch = next((v for kk, v in d.items() if kk.startswith(ck)), None)
                    if it: drops.append([it, ch])
                out['drops'][name] = drops
            elif want_item and en == name and 'ItemData' in str(e['class']):
                p = a.export_props(e)
                out['items'][name] = {'path': k[len('QueensDomain/Content'):-7].replace('QueensDomain/Content', '/Game'), 'key': p.get('DataImportKey'), 'consumable': bool(p.get('Consumable'))}
    except Exception as ex:
        out['errors'].append(f'{k}: {str(ex)[:80]}')
print(json.dumps(out, indent=0))
