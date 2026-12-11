import sys, json
from gd import *
Q=table('quests'); S=table('quest_steps'); O=table('quest_objectives')
NPC=table('npcs'); MAP=table('maps_information'); IT=table('items'); MON=table('monsters'); SUB=table('subareas')
def pos(mapId):
    m=MAP.get(mapId)
    if not m: return None
    return (m['posX'], m['posY'], T(SUB.get(m['subAreaId'],{}).get('nameId')))
# entrée d'un donjon : si la carte enregistrée est déjà dans le donjon, la zone extérieure
# est celle de la carte du monde aux mêmes coordonnées (la plus grande zone si plusieurs)
_tailles=None
def zone_dehors(mapId):
    global _tailles
    m=MAP.get(mapId)
    if not m: return ''
    if m.get('worldMap')==1: return T(SUB.get(m['subAreaId'],{}).get('nameId'))
    if _tailles is None:
        import collections
        _tailles=collections.Counter(x['subAreaId'] for x in MAP.values() if x.get('worldMap')==1)
    zs={x['subAreaId'] for x in MAP.values() if x.get('worldMap')==1 and x['posX']==m['posX'] and x['posY']==m['posY']}
    if not zs: return T(SUB.get(m['subAreaId'],{}).get('nameId'))
    return T(SUB.get(max(zs,key=lambda z:_tailles[z]),{}).get('nameId'))
# zone de la carte du monde à ces coordonnées (la plus grande si plusieurs)
def zone_coords(x,y):
    global _tailles
    if _tailles is None:
        import collections
        _tailles=collections.Counter(m['subAreaId'] for m in MAP.values() if m.get('worldMap')==1)
    zs={m['subAreaId'] for m in MAP.values() if m.get('worldMap')==1 and m['posX']==x and m['posY']==y}
    return T(SUB.get(max(zs,key=lambda z:_tailles[z]),{}).get('nameId')) if zs else ''
def name(tbl,i): o=tbl.get(i); return T(o['nameId']) if o else f'#{i}'
def objtext(o):
    p=o['parameters']; t=o['typeId']; a=[p[f'parameter{k}'] for k in range(5)]
    if t in (1,9): s=f"Parler à {name(NPC,a[0])}"
    elif t in (2,3): s=f"Apporter {a[2] or 1} × {name(IT,a[1])} à {name(NPC,a[0])}"
    elif t==4: s=f"Découvrir : {T(a[0])}"
    elif t==5: s=f"Découvrir la zone {name(SUB,a[0])}"
    elif t==6: s=f"Vaincre {a[1] or 1} × {name(MON,a[0])}"
    elif t==12: s=f"Apporter l'âme de {name(MON,a[1])} à {name(NPC,a[0])}"
    elif t==14: s=f"Vaincre {a[1] or 1} × {name(MON,a[0])} en un seul combat"
    elif t==16: s=f"Vaincre {a[1] or 1} × {name(MON,a[0])} sur cette carte"
    elif t==17: s=f"Fabriquer {a[1] or 1} × {name(IT,a[0])}"
    else: s=f"{T(a[0])}"
    c=pos(o['mapId']) if o['mapId'] else None
    if c: s+=f"  [{c[0]},{c[1]}] {c[2]}"
    return s
def find(q):
    q=q.lower(); return [x for x in Q.values() if q in T(x['nameId']).lower()]
def show(qd):
    print('#',T(qd['nameId']),f"(id {qd['id']}, niv {qd['levelMin']})")
    sp=qd.get('startPosition',{}).get('Array',[])
    for s in sp: c=pos(s['mapId']); print('  Début :',name(NPC,s['npcId']),c)
    for i,sid in enumerate(qd['stepIds']['Array'],1):
        st=S[sid]; print(f"  Étape {i} — {T(st['nameId'])}")
        d=T(st['descriptionId']);  print('     ',d[:300])
        for oid in st['objectiveIds']['Array']:
            print('      •',objtext(O[oid]))
if __name__=='__main__':
    for qd in find(sys.argv[1])[:int(sys.argv[2]) if len(sys.argv)>2 else 1]: show(qd)
