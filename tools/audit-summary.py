import json,sys
d=json.load(open('data/probe/npc_audit.json'))
def cond(c):
    if not c: return ''
    s=[]
    for x in c:
        t=x.get('Type','').split('::')[-1]; cmp=x.get('Comparison','').split('::')[-1].replace('EC_','')
        if 'NamedSaveData' in t: s.append(f"{x.get('DataToCheck')} {cmp} {x.get('ValueToCompare')}")
        else: s.append(f"{t} items={x.get('ItemsToCheck')} {cmp} {x.get('ValueToCompare')}")
        s[-1]+=' ['+x.get('Behaviour','').split('::')[-1].replace('EDCB_','')+']'
    return '; '.join(s)
def seq(ds):
    acts=[e.get('ActionToRun') for e in (ds or {}).get('DialogueSequence',[]) or [] if e.get('ActionToRun')]
    for f in ('ActionToRunAtEnd','OptionalDialogueToRunAfter'):
        if (ds or {}).get(f): acts.append(f+'='+str(ds[f]))
    return acts
only=sys.argv[1:] 
print('### NPCs')
for n,v in d['npcs'].items():
    if only and not any(o.lower() in n.lower() for o in only): continue
    rl=[(r.get(next(k for k in r if k.startswith('ItemPickup'))), r.get(next(k for k in r if k.startswith('Amount')))) for r in (v.get('RewardList') or [])]
    qc=v.get('QuestConditionName'); qc=cond([qc]) if isinstance(qc,dict) and qc.get('DataToCheck') else ''
    print(n,'| tree',v.get('DialogueTree'),'| count',v.get('RewardCountNamedData'),'| rewards',rl,'| ghostcond',qc,'| memento',v.get('MementoBP'))
print('### Dialogues')
for n,v in d['dialogues'].items():
    if only and not any(o.lower() in n.lower() for o in only): continue
    dd=v['data'] or {}
    for sec in ('Greetings','Options'):
        for g in dd.get(sec) or []:
            ch={k:(x.get('ChangeType','').split('_')[-1],x.get('Value')) for k,x in (g.get('NamedSaveDataValueChanges') or {}).items()}
            print(n,sec[0],g.get('DevName'),'| if',cond(g.get('Conditions')),'| set',ch or '','| do',seq(g.get('DialogueSequence')))
