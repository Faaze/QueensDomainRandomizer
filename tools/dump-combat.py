"""Dump the data the combat logic needs straight from the game's .pak (read-only):
item data (DataTags, slot, category, keys) for every FS_ItemData under Items/, every FS_WeaponStats,
PlayerBalance, and the enums used for damage types / resistances.

    python tools/dump-combat.py  -> data/probe/combat_data.json
"""
import json, os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import load

P = Pak()
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = {'items': {}, 'weapon_stats': {}, 'balance': {}, 'enums': {}, 'errors': []}
KEEP = ('DataImportKey', 'DataTags', 'EquipSlot', 'Category', 'ItemTags', 'WeaponStats', 'Stats', 'SortOrder', 'Equippable')
for k in sorted(P.files):
    if not k.endswith('.uasset'): continue
    base = k[:-7]
    if base + '.uexp' not in P.files: continue
    if k.startswith('QueensDomain/Content/Items/'):
        # data assets are tiny; skip meshes/textures/materials by size and name
        if re.search(r'(_SM|_TX|_tx|_MI|_Mat|_Icon|_Pickup|_SK|_Skeleton|_PhysicsAsset|_Anim|_FX|_mesh|_Tex)\d*$', base, re.I): continue
        try: a = load(P, base)
        except Exception as e: out['errors'].append([base, str(e)]); continue
        for e in a.exports:
            cls = str(e['class'])
            if cls in ('FS_ItemData_C', 'FS_ItemData') or cls.startswith('FS_ItemData'):
                try: p = a.export_props(e)
                except Exception as ex: out['errors'].append([base, str(ex)]); continue
                out['items'][base.split('/')[-1]] = {'path': base, 'class': cls, **{x: p.get(x) for x in KEEP if x in p},
                                                     **{x: p[x] for x in p if x not in KEEP and not re.search(r'3DConfig|Visual|Icon|Pos$|Name$|Description$|Mesh|Sound|Material', x)}}
            elif cls.startswith('FS_WeaponStats'):
                try: out['weapon_stats'][base.split('/')[-1]] = {'path': base, **a.export_props(e)}
                except Exception as ex: out['errors'].append([base, str(ex)])
    elif k.endswith('PlayerBalance.uasset') or re.search(r'/(E_|Enum)[^/]*(Damage|Resist)[^/]*\.uasset$', k, re.I):
        try:
            a = load(P, base)
            for e in a.exports:
                key = base.split('/')[-1] + ':' + e['name']
                try: (out['balance'] if 'Balance' in k else out['enums'])[key] = {'class': str(e['class']), 'props': a.export_props(e)}
                except Exception as ex: out['errors'].append([base, str(ex)])
            if 'Balance' not in k: out['enums'][base.split('/')[-1] + ':names'] = [n for n in a.names if '::' in n or n.startswith('NewEnumerator')]
        except Exception as ex: out['errors'].append([base, str(ex)])
json.dump(out, open(os.path.join(root, 'data', 'probe', 'combat_data.json'), 'w'), indent=1, default=str)
print('items', len(out['items']), 'weapon_stats', len(out['weapon_stats']), 'balance', len(out['balance']), 'enums', len(out['enums']), 'errors', len(out['errors']))
