"""Construit src/data/quetes-fr.json pour Karl à partir des données du jeu
publiées par dofusdude (github.com/dofusdude/dofus3-main). Données © Ankama.
Usage : python3 telecharger.py && python3 build.py
Écrit aussi src/data/progression-fr.json (voir progression.py)."""
import json, re, sys, os
from gd import *
from quest import Q, S, O, NPC, MAP, IT, MON, SUB, pos, name
C=table('quest_categories')
def obj(o):
    p=o['parameters']; t=o['typeId']; a=[p[f'parameter{k}'] for k in range(5)]
    r={'t':t}
    if t in (1,9): r['npc']=name(NPC,a[0])
    elif t in (2,3): r.update(npc=name(NPC,a[0]), item=name(IT,a[1]), iid=a[1], n=a[2] or 1)
    elif t==4: r['txt']=T(a[0])
    elif t==5: r['zone']=name(SUB,a[0])
    elif t in (6,14,16): r.update(mob=name(MON,a[0]), n=a[1] or 1)
    elif t==12: r.update(npc=name(NPC,a[0]), mob=name(MON,a[1]))
    elif t==17: r.update(item=name(IT,a[0]), iid=a[0], n=a[1] or 1)
    else: r['txt']=T(a[0])
    c=pos(o['mapId']) if o.get('mapId') else None
    if c: r['pos']=[c[0],c[1]]; r['lieu']=c[2]
    return r
from progression import parse, besoins
def requis_de(crit):
    # prérequis réels : alternatives résolues (la moins chère), camp et classe ignorés
    r=besoins(parse(crit), None, None)
    return sorted(r[0]) if r else sorted({int(x) for x in re.findall(r'Qf=(\d+)',crit)})
quetes={}
for q in Q.values():
    nom=T(q['nameId'])
    if not nom: continue
    etapes=[]
    for sid in q['stepIds']['Array']:
        st=S.get(sid)
        if not st: continue
        etapes.append({'nom':T(st['nameId']), 'desc':T(st['descriptionId']),
                       'obj':[obj(O[i]) for i in st['objectiveIds']['Array'] if i in O]})
    debut=[]
    for s in q.get('startPosition',{}).get('Array',[]):
        c=pos(s['mapId']); d={'npc':name(NPC,s['npcId'])}
        if c: d['pos']=[c[0],c[1]]; d['lieu']=c[2]
        debut.append(d)
    crit=q.get('startCriterion','')
    quetes[q['id']]={'id':q['id'],'nom':nom,'niv':q['levelMin'],'cat':q['categoryId'],
        'debut':debut,'requis':requis_de(crit),
        'nivMin':max([int(x)+1 for x in re.findall(r'PL>(\d+)',crit)]+[0]),
        'repet':q['repeatType']!=0,'etapes':etapes}
    # quête réservée à une classe ou à un camp (condition obligatoire, hors alternatives)
    if '|' not in crit:
        m=re.search(r'PG=(\d+)',crit); s_=re.search(r'Ps=(\d)',crit)
        if m: quetes[q['id']]['classe']=int(m.group(1))
        if s_: quetes[q['id']]['camp']=int(s_.group(1))
# recettes des objets à fabriquer ou à apporter (quand l'objet se fabrique)
REC={r['resultId']:r for r in table('recipes').values()}
JOBS=table('jobs')
recettes={}
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            i=o.get('iid')
            if i and i in REC and i not in recettes:
                r=REC[i]
                recettes[i]={'metier':T(JOBS.get(r['jobId'],{}).get('nameId')),'niv':r.get('resultLevel',1),
                             'ing':[[n,name(IT,x)] for x,n in zip(r['ingredientIds']['Array'],r['quantities']['Array'])]}
cats=[{'id':c['id'],'nom':T(c['nameId']),'ordre':c['order'],
       'quetes':[i for i in c['questIds']['Array'] if i in quetes]} for c in C.values()]
cats=[c for c in cats if c['quetes']]; cats.sort(key=lambda c:c['ordre'])
out={'source':'Données du jeu DOFUS © Ankama Games, extraites par dofusdude (github.com/dofusdude/dofus3-main)',
     'recettes':recettes,
     'version':open(D+'VERSION').read().strip() if os.path.exists(D+'VERSION') else '?','categories':cats,'quetes':quetes}
sortie=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','quetes-fr.json')
json.dump(out,open(sortie,'w'),ensure_ascii=False,separators=(',',':'))
print(len(quetes),'quêtes ->',os.path.normpath(sortie))
# chemin de progression (toutes les combinaisons camp × classe)
import progression
chemin=os.path.join(os.path.dirname(sortie),'progression-fr.json')
progression.exporter(chemin)
print('progression ->',os.path.normpath(chemin))
