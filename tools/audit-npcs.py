"""Read-only audit of NPC quest logic in the game's .pak: every NPC and ghost blueprint (rewards, quest
conditions, dialogue tree) and every dialogue asset (conditions, save-data changes, actions).

    python tools/audit-npcs.py > data/probe/npc_audit.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pak import Pak
from uasset import Asset

P = Pak()
def load(k):
    base = k[:-7]
    a = Asset(P.read(k), P.read(base + '.uexp'))
    return {e['name']: a.export_props(e) for e in a.exports}

out = {'npcs': {}, 'dialogues': {}}
for k in sorted(P.files):
    if not k.endswith('.uasset'): continue
    low = k.lower()
    name = k.split('/')[-1][:-7]
    try:
        if '/npcs/' in low and (name.endswith('_BP') or name.endswith('Ghost_BP') or name.endswith('_NPC')) and 'Base' not in name:
            ex = load(k); cdo = next((v for n, v in ex.items() if n.startswith('Default__')), None)
            if cdo: out['npcs'][name] = {'path': k, **{f: cdo.get(f) for f in ('DialogueTree', 'RewardList', 'RewardCountNamedData', 'QuestConditionName', 'MementoBP', 'NPC Data') if f in cdo}}
        elif 'dialog' in low:
            ex = load(k)
            d = next((v for n, v in ex.items() if not n.startswith('Default__') and isinstance(v, dict) and ('Greetings' in v or 'Options' in v)), None)
            if d is None: d = next((v for v in ex.values() if isinstance(v, dict) and v), None)
            out['dialogues'][name] = {'path': k, 'data': d}
    except Exception as e:
        out.setdefault('errors', []).append(f'{k}: {e}')
print(json.dumps(out, indent=1, default=str))
