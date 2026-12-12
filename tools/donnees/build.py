"""Construit src/data/quetes-fr.json pour Karl à partir des données du jeu
publiées par dofusdude (github.com/dofusdude/dofus3-main). Données © Ankama.
Usage : python3 telecharger.py && python3 build.py
Écrit aussi src/data/progression-fr.json (voir progression.py)."""
import sys, json, re, os
from gd import *
from quest import Q, S, O, NPC, MAP, IT, MON, SUB, pos, name, zone_dehors, zone_coords
C=table('quest_categories')
def obj(o):
    p=o['parameters']; t=o['typeId']; a=[p[f'parameter{k}'] for k in range(5)]
    r={'t':t}
    if t in (1,9): r['npc']=name(NPC,a[0])
    elif t in (2,3): r.update(npc=name(NPC,a[0]), item=name(IT,a[1]), iid=a[1], n=a[2] or 1, ic=IT.get(a[1],{}).get('iconId'))
    elif t==4: r['txt']=T(a[0])
    elif t==5: r['zone']=name(SUB,a[0])
    elif t in (6,14,16): r.update(mob=name(MON,a[0]), mid=a[0], n=a[1] or 1)
    elif t==12: r.update(npc=name(NPC,a[0]), mob=name(MON,a[1]))
    elif t==17: r.update(item=name(IT,a[0]), iid=a[0], n=a[1] or 1, ic=IT.get(a[0],{}).get('iconId'))
    else: r['txt']=T(a[0])
    c=pos(o['mapId']) if o.get('mapId') else None
    if c: r['pos']=[c[0],c[1]]; r['lieu']=c[2]
    return r
from progression import parse, besoins
def requis_de(crit):
    # prérequis réels : alternatives résolues (la moins chère), camp et classe ignorés
    r=besoins(parse(crit), None, None)
    return sorted(r[0]) if r else sorted({int(x) for x in re.findall(r'Qf=(\d+)',crit)})
TYPES=table('item_types')
def objet_de_quete(iid):                    # catégorie « Quête » : obtenu pendant une quête, pas dans le commerce,
    it_=IT.get(iid,{})                       # ou objet qui ne sert que pendant une quête (conditions « Qa=… », « Qo>… » : l'Épée Langue de Feu)
    return TYPES.get(it_.get('typeId'),{}).get('superTypeId')==14 or bool(re.search(r'\bQ[aof][=<>]', it_.get('criterions') or ''))
RECOMP={}                                   # récompenses par étape de quête
for r_ in table('quest_step_rewards').values(): RECOMP.setdefault(r_['stepId'],[]).append(r_)
quetes={}
for q in Q.values():
    nom=T(q['nameId'])
    if not nom: continue
    etapes=[]
    for sid in q['stepIds']['Array']:
        st=S.get(sid)
        if not st: continue
        objs_=[obj(O[i]) for i in st['objectiveIds']['Array'] if i in O]
        for o_ in objs_:
            if o_.get('iid') and objet_de_quete(o_['iid']): o_['oq']=1
        etapes.append({'nom':T(st['nameId']), 'desc':T(st['descriptionId']), 'obj':objs_})
    debut=[]
    for s in q.get('startPosition',{}).get('Array',[]):
        c=pos(s['mapId']); d={'npc':name(NPC,s['npcId'])}
        if c: d['pos']=[c[0],c[1]]; d['lieu']=c[2]
        debut.append(d)
    # objets reçus aux étapes : ceux que la quête redemande ensuite sont « donnés en route », les autres sont des récompenses
    recus={}
    for sid in q['stepIds']['Array']:
        for r_ in RECOMP.get(sid, []):
            for v in r_.get('itemsReward',{}).get('Array',[]):
                iid_, n_ = v['values']['Array'][0], v['values']['Array'][1]
                if iid_ in IT: recus[iid_]=recus.get(iid_,0)+(n_ or 1)
    demandes={o.get('iid') for e in etapes for o in e['obj'] if o.get('iid')}
    crit=q.get('startCriterion','')
    quetes[q['id']]={'id':q['id'],'nom':nom,'niv':q['levelMin'],'cat':q['categoryId'],
        'debut':debut,'requis':requis_de(crit),
        'nivMin':max([int(x)+1 for x in re.findall(r'PL>(\d+)',crit)]+[0]),
        'repet':q['repeatType']!=0,'etapes':etapes}
    if recus.keys() & demandes: quetes[q['id']]['donnes']=sorted(recus.keys() & demandes)
    recomp=[[n_,name(IT,i_),IT[i_].get('iconId'),i_] for i_,n_ in recus.items() if i_ not in demandes]
    if recomp: quetes[q['id']]['recompenses']=recomp
    # quête réservée à une classe ou à un camp (condition obligatoire, hors alternatives)
    if '|' not in crit:
        m=re.search(r'PG=(\d+)',crit); s_=re.search(r'Ps=(\d)',crit)
        if m: quetes[q['id']]['classe']=int(m.group(1))
        if s_: quetes[q['id']]['camp']=int(s_.group(1))
import csv, unicodedata
def _norm(x): return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',(x or '').replace('œ','oe').replace('’',"'").lower()).encode('ascii','ignore').decode()).strip()
def _libelle(o):
    if o.get('txt'): return o['txt']
    if o['t'] in (1,9) and o.get('npc'): return 'Parler à '+o['npc']
    if o['t'] in (2,3) and o.get('item'): return f"Apporter {o.get('n',1)} × {o['item']}" + (' à '+o['npc'] if o.get('npc') else '')
    return ''
def _cibles(q,cle):                         # objectifs de q désignés par cle : « #3 », texte de l'objectif, nom du monstre, de l'objet ou du PNJ
    objs=[o for e in q['etapes'] for o in e['obj']]
    if cle.startswith('#') and cle[1:].isdigit(): return [objs[int(cle[1:])-1]] if 0 < int(cle[1:]) <= len(objs) else []
    noms=lambda o: [_norm(_libelle(o))]+[_norm(o[k]) for k in ('mob','item','npc') if o.get(k)]
    return [o for o in objs if _norm(_libelle(o))==_norm(cle)] or [o for o in objs if _norm(cle) in noms(o)] \
           or [o for o in objs if _norm(cle) and any(_norm(cle) in n for n in noms(o))]
_parnom={}
for q in quetes.values(): _parnom.setdefault(_norm(q['nom']),[]).append(q)
# objets à prévoir ajoutés à la main (objets-manuels.csv) : ceux qu'une étape demande sans que les données du jeu
# les nomment (« Rapporter les ingrédients nécessaires… », sous-étapes « Acheter… »). Ils vont sur l'objectif désigné
# comme dans sous-etapes.csv, sous « prevoir », et passent dans « À réunir » et « Préparer » comme les objets à apporter.
_f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'objets-manuels.csv')
if os.path.exists(_f):
    _items={}
    for i_ in IT: _items.setdefault(_norm(name(IT,i_)),[]).append(i_)
    for n,r in enumerate(csv.DictReader(open(_f,encoding='utf-8-sig',newline='')), start=2):
        err=lambda m: print(f'OBJETS MANUELS ligne {n} : {m}', file=sys.stderr)
        qq=[quetes[int(r['quete'])]] if (r.get('quete') or '').strip().isdigit() and int(r['quete']) in quetes else _parnom.get(_norm(r.get('quete')),[])
        if not qq: err(f"quête inconnue « {r.get('quete')} »"); continue
        ob=(r.get('objet') or '').strip()
        ii=[int(ob)] if ob.isdigit() and int(ob) in IT else _items.get(_norm(ob),[])
        if len(ii)!=1: err(f"objet « {ob} » {'introuvable' if not ii else 'ambigu : ' + ', '.join(map(str,ii))}"); continue
        for q in qq:
            cle=(r.get('objectif') or '').strip(); cible=_cibles(q,cle)
            if len(cible)!=1: err(f"objectif « {cle} » {'introuvable' if not cible else 'ambigu'} dans « {q['nom']} »"); continue
            i_=ii[0]
            cible[0].setdefault('prevoir',[]).append({'item':name(IT,i_),'iid':i_,'n':int(r.get('quantite') or 1),'ic':IT[i_].get('iconId')})
# recettes des objets à fabriquer ou à apporter (quand l'objet se fabrique)
REC={r['resultId']:r for r in table('recipes').values()}
JOBS=table('jobs')
recettes={}
def recette_de(i):
    if i in REC and i not in recettes:
        r=REC[i]
        recettes[i]={'metier':T(JOBS.get(r['jobId'],{}).get('nameId')),'niv':r.get('resultLevel',1),
                     'ing':[[n,name(IT,x),IT.get(x,{}).get('iconId'),x] for x,n in zip(r['ingredientIds']['Array'],r['quantities']['Array'])]}
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if o.get('iid'): recette_de(o['iid'])
            for p_ in o.get('prevoir',[]): recette_de(p_['iid'])
# où trouver les objets à apporter : butin (meilleurs taux, sans archimonstres ni boss sauf s'ils sont seuls) et récolte
DONJ=table('dungeons')
BOSS={b:d['id'] for d in DONJ.values() for b in d.get('bosses',{}).get('Array',[])}
ARCHI=78
def zones(m, n=2):
    ids=([m['favoriteSubareaId']] if m.get('favoriteSubareaId') else [])+[s for s in m.get('subareas',{}).get('Array',[]) if s!=m.get('favoriteSubareaId')]
    return [T(SUB[s]['nameId']) for s in ids if s in SUB][:n]
GARDIENS={T(m['nameId']) for m in MON.values() if m.get('race')==191}   # race « Gardiens des anomalies »
sources={}
def source_de(i):
            if not i or i in sources or i not in IT: return
            it=IT[i]; butin=[]
            for mid in it.get('dropMonsterIds',{}).get('Array',[]):
                m=MON.get(mid)
                if not m: continue
                d=[x for x in m.get('drops',{}).get('Array',[]) if x['objectId']==i]
                if not d: continue
                pct=max(d[0].get('percentDropsForGrades',{}).get('Array',[0]) or [d[0].get('maxDropPercentage',0)])
                special = m.get('race')==ARCHI or mid in BOSS
                # monstres d'événement (Halouine, Nowel, Vulkania, Pwâk, Temporis…) : après les autres
                special = special or bool(re.search(r"Halouine|Nowel|Vulkania|Pwâk|Temporis|vénementiel", T(m['nameId']) + ' ' + T(table('monster_races').get(m.get('race'),{}).get('nameId'))))
                zs=zones(m, 4); zn=[z for z in zs if not z.startswith('Expédition')]
                butin.append((special, not zn, -pct, T(m['nameId']), pct, (zn or zs)[:2], BOSS.get(mid)))
            # gardiens des anomalies : n'importe quelle anomalie fait l'affaire, pas un monstre précis
            anom=[b for b in butin if b[3] in GARDIENS]
            butin=[b for b in butin if b[3] not in GARDIENS]
            if anom and not [b for b in butin if not b[0]]:
                butin=[(False, False, -max(b[4] for b in anom), "Gardien d'une anomalie (n'importe laquelle)", max(b[4] for b in anom), [], None)]
            normaux=[b for b in butin if not b[0]]
            vus=set(); choisis=[]
            for b in sorted(normaux or butin):          # un même monstre (variantes) une seule fois
                if b[3] in vus: continue
                vus.add(b[3]); choisis.append(b)
            choisis=choisis[:8]                           # l'affichage regroupe ceux d'un même taux et d'une même zone
            recolte=sorted(it.get('resourcesBySubarea',{}).get('Array',[]), key=lambda v:-v['values']['Array'][1])
            s={}
            if choisis: s['butin']=[[b[3], round(b[4],2), b[5]] + ([T(DONJ[b[6]]['nameId'])] if b[6] else []) for b in choisis]
            if recolte: s['recolte']=[T(SUB[v['values']['Array'][0]]['nameId']) for v in recolte[:3] if v['values']['Array'][0] in SUB]
            # lâché seulement quand une quête est en cours : rien à réunir à l'avance
            lies=[x for mid in it.get('dropMonsterIds',{}).get('Array',[]) for x in MON.get(mid,{}).get('drops',{}).get('Array',[]) if x['objectId']==i]
            if s.get('butin') and not s.get('recolte') and lies and all(re.search(r'Q[aoc][=>]', x.get('criterions','') or '') for x in lies): s['lie']=True
            if s: sources[i]=s
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if o['t'] in (2,3): source_de(o.get('iid'))
            for p_ in o.get('prevoir',[]): source_de(p_['iid'])
# ingrédients des recettes : où les trouver (liste de courses de la page « Préparer »)
for r in list(recettes.values()):
    for ing in r['ing']: source_de(ing[3])
# conditions de départ autres que les quêtes : objets à posséder, niveau de métier, succès
# (seulement les conditions obligatoires, hors alternatives)
import progression as PR
JOBS_=table('jobs'); ACH=table('achievements')
def obligatoires(node):
    if node[0]=='atome': return [node[1]]
    if node[0]=='and': return [a for p in node[1] for a in obligatoires(p)]
    return []
for q in Q.values():
    if q['id'] not in quetes: continue
    conds=[]
    for a in obligatoires(PR.parse(q.get('startCriterion','') or '')):
        m=re.match(r'PO([>=])(\d+)(?:,(\d+))?$',a)
        if m and int(m.group(2)) in IT:
            i=int(m.group(2)); n=int(m.group(3))+1 if m.group(1)=='>' else 1
            c={'t':'objet','iid':i,'item':name(IT,i),'n':n,'ic':IT[i].get('iconId')}
            g=[x for x in PR.DONNEUR().get(i,[]) if x in quetes and x!=q['id']]
            if g: c['via']=g[0]; c['par']=PR.gain(i,g[0]) or 1
            conds.append(c); continue
        m=re.match(r'PJ>(\d+),(\d+)$',a)
        if m and int(m.group(1)) in JOBS_: conds.append({'t':'metier','nom':T(JOBS_[int(m.group(1))]['nameId']),'niv':int(m.group(2))+1}); continue
        m=re.match(r'OA=(\d+)$',a)
        if m and int(m.group(1)) in ACH: conds.append({'t':'succes','id':int(m.group(1)),'nom':T(ACH[int(m.group(1))]['nameId'])})
    if conds: quetes[q['id']]['conds']=conds
# sous-étapes ajoutées à la main (sous-etapes.csv) : lieux et instructions absents des données du jeu
# objectifs retirés à la main (objectifs-retires.csv) : étapes des données du jeu qui n'existent pas en jeu,
# ou qui font doublon. Un objectif désigné comme dans sous-etapes.csv ; toutes les correspondances partent.
_f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'objectifs-retires.csv')
if os.path.exists(_f):
    for n,r in enumerate(csv.DictReader(open(_f,encoding='utf-8-sig',newline='')), start=2):
        qq=[quetes[int(r['quete'])]] if (r.get('quete') or '').strip().isdigit() and int(r['quete']) in quetes else _parnom.get(_norm(r.get('quete')),[])
        if not qq: print(f"OBJECTIFS RETIRÉS ligne {n} : quête inconnue « {r.get('quete')} »", file=sys.stderr); continue
        for q in qq:
            cle=(r.get('objectif') or '').strip()
            cibles=[o for e in q['etapes'] for o in e['obj'] if _norm(_libelle(o))==_norm(cle)] or _cibles(q,cle)
            if not cibles: print(f"OBJECTIFS RETIRÉS ligne {n} : objectif « {cle} » introuvable dans « {q['nom']} »", file=sys.stderr); continue
            for e in q['etapes']: e['obj']=[o for o in e['obj'] if not any(o is x for x in cibles)]
_f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'sous-etapes.csv')
if os.path.exists(_f):
    lignes=list(csv.DictReader(open(_f,encoding='utf-8-sig',newline='')))
    ok=0
    for n,r in enumerate(lignes, start=2):
        err=lambda m: print(f'SOUS-ÉTAPES ligne {n} : {m}', file=sys.stderr)
        qq=[quetes[int(r['quete'])]] if (r.get('quete') or '').strip().isdigit() and int(r['quete']) in quetes else _parnom.get(_norm(r.get('quete')),[])
        if not qq: err(f"quête inconnue « {r.get('quete')} »"); continue
        for q in qq:
            objs=[o for e in q['etapes'] for o in e['obj']]
            cle=(r.get('objectif') or '').strip()
            cible=_cibles(q,cle)
            if len(cible)!=1: err(f"objectif « {cle} » {'introuvable' if not cible else 'ambigu'} dans « {q['nom']} »"); continue
            try: x,y=int(r['x']),int(r['y'])
            except (TypeError,ValueError): x=y=None
            se={'txt':(r.get('texte') or '').strip(),'ordre':float(r.get('ordre') or 0)}
            if x is not None: se['pos']=[x,y]; se['lieu']=(r.get('lieu') or '').strip() or zone_coords(x,y)
            elif (r.get('lieu') or '').strip(): se['lieu']=r['lieu'].strip()
            cible[0].setdefault('sous',[]).append(se); ok+=1
    for q in quetes.values():
        for e in q['etapes']:
            for o in e['obj']:
                if 'sous' in o: o['sous'].sort(key=lambda z:z.pop('ordre'))
    print(f'sous-étapes : {ok} ajoutées sur {len(lignes)} lignes', file=sys.stderr)
# objets nommés par les sous-étapes (« Acheter 1 Bol auprès de… », « Acheter 25 Or et 1 000 kamas… ») :
# ajoutés aux objets à prévoir de leur objectif. Le nom de l'objet est le plus long début de texte qui est un objet
# du jeu (un seul) ; « et » ou une virgule séparent plusieurs objets ; les kamas ne sont pas des objets à prévoir.
# Laissés de côté : objets donnés pendant la quête, objets qui ne tombent que pendant la quête, et objets de quête
# sans autre source, sauf à acheter. Quantité 0 : non précisée (« Acheter des Blagues de Soufre »).
_VERBES=re.compile(r"^(acheter|fabriquer|obtenir|récupérer|recuperer|avoir|équiper|equiper|se procurer)\s+", re.I)
_NOMBRE={'un':1,'une':1,'des':1,'le':1,'la':1,'les':1,"l'":1}
_items=globals().get('_items') or {}
if not _items:
    for i_ in IT: _items.setdefault(_norm(name(IT,i_)),[]).append(i_)
_MONNAIE={i_ for i_ in IT if _norm(name(IT,i_)) in ('kama','kamas')}   # « 1 000 kamas » : de l'argent, pas un objet à prévoir
def _objet_en_tete(mots):
    for k in range(len(mots), 0, -1):
        n_=_norm(' '.join(mots[:k]))
        for v in (n_, re.sub(r'(?<=\w)[sx]\b','',n_)):          # pluriel : « 8 Bananagrumes »
            if len(_items.get(v,[]))==1 and _items[v][0] not in _MONNAIE: return _items[v][0], k
    return None, 0
def _objets_de(txt):
    m=_VERBES.match(txt.strip())
    if not m: return []
    out=[]
    for part in re.split(r'\s+et\s+|,\s*', txt.strip()[m.end():]):
        mq=re.match(r"^\s*(?:(\d[\d\u202f\u00a0 ]*)|(une|un|des|les|le|la|du|de la)\b|(l['’]))\s*(?:x|×)?\s*(.*)$", part, re.I)
        if not mq: n_, reste = 1, part
        else: n_, reste = (int(re.sub(r'\D','',mq.group(1))) if mq.group(1) else 0 if (mq.group(2) or '').lower() in ('des','les','du','de la') else 1), mq.group(4)
        i_, k = _objet_en_tete(reste.replace("’","'").split())
        if i_: out.append((i_, n_))
    return out
_auto=0
for q in quetes.values():
    donnes=set(q.get('donnes',[]))
    for e in q['etapes']:
        for o in e['obj']:
            for se in o.get('sous',[]):
                achat=bool(re.match(r'^(acheter|se procurer)\b', se['txt'].strip(), re.I))
                for i_, n_ in _objets_de(se['txt']):
                    if i_ in donnes or i_==o.get('iid') or any(p_['iid']==i_ for p_ in o.get('prevoir',[])): continue
                    recette_de(i_); source_de(i_)
                    src=sources.get(i_,{})
                    if src.get('lie') and i_ not in recettes: continue
                    if objet_de_quete(i_) and i_ not in recettes and not src and not achat: continue
                    o.setdefault('prevoir',[]).append({'item':name(IT,i_),'iid':i_,'n':n_,'ic':IT[i_].get('iconId'),'auto':1}); _auto+=1
                    for ing in recettes.get(i_,{}).get('ing',[]): source_de(ing[3])
print(f'objets à prévoir tirés des sous-étapes : {_auto}', file=sys.stderr)
# PNJ sans position : l'objectif n'a pas de carte dans les données du jeu. On reprend la position du même PNJ
# ailleurs dans le jeu (début de quête, autre objectif), sinon celle des sous-étapes qui le nomment, seulement
# si elle est unique. Un objectif qui a déjà des sous-étapes situées garde les siennes (PNJ qui se déplace).
_vu={}; _sous={}
for q in quetes.values():
    for d in q['debut']:
        if d.get('pos'): _vu.setdefault(d['npc'],set()).add((*d['pos'],d['lieu']))
    for e in q['etapes']:
        for o in e['obj']:
            if o.get('npc') and o.get('pos'): _vu.setdefault(o['npc'],set()).add((*o['pos'],o['lieu']))
_noms={_norm(n):n for n in sorted(_vu.keys()|{o['npc'] for q in quetes.values() for e in q['etapes'] for o in e['obj'] if o.get('npc')}) if len(_norm(n))>=4}   # trié : deux noms qui se ressemblent (Jujü, Juju) donnent le même choix à chaque construction
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            for se in o.get('sous',[]):
                if not se.get('pos'): continue
                t=' '+_norm(se['txt'])+' '
                cites=[k for k in _noms if ' '+k+' ' in t]
                cites=[_noms[k] for k in cites if not any(k!=j and ' '+k+' ' in ' '+j+' ' for j in cites)]   # le nom le plus long
                if len(cites)==1: _sous.setdefault(cites[0],set()).add((*se['pos'],se.get('lieu','')))
_places=0
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if not o.get('npc') or o.get('pos') or any(se.get('pos') for se in o.get('sous',[])): continue
            p=_vu.get(o['npc']) or _sous.get(o['npc'])
            if p and len({c[:2] for c in p})==1:
                x,y,l=min(p); o['pos']=[x,y]; o['lieu']=l or zone_coords(x,y); _places+=1   # min : même position sous deux noms de lieu, choix stable
print(f'PNJ : {_places} positions reprises d\'ailleurs', file=sys.stderr)
# quêtes à attendre (objets lâchés par les Dopeuls, un combat par jour) : niveau de départ, monstres
for qid, ms in PR.ATTENTE.items():
    if qid in quetes: quetes[qid]['attente'] = {'niv': max(1, quetes[qid]['niv'], quetes[qid]['nivMin']), 'monstres': len(ms)}
# quêtes longues : niveau de départ et niveau de la dernière étape
for qid, fin in PR.LONGUES.items():
    if qid in quetes: quetes[qid]['longue'] = [max(1, quetes[qid]['niv'], quetes[qid]['nivMin']), fin]
# quêtes de butin : n'apporter que des objets qui se ramassent sur des monstres (et ne se fabriquent pas)
import progression
for q in quetes.values():
    objs=[o for e in q['etapes'] for o in e['obj']]
    # objets à apporter : aucun ne se fabrique, au moins un ne tombe que pendant la quête (sinon on peut les réunir
    # avant, et la quête se fait d'une traite)
    if objs and all(o['t']==3 and o.get('iid') and o['iid'] not in REC for o in objs) and any(sources.get(o['iid'],{}).get('lie') for o in objs):
        q['butin']=True; progression.BUTIN.add(q['id'])
    # monstres à vaincre en nombre (pas de boss) : les combats ne comptent qu'une fois la quête lancée
    elif objs and all(o['t'] in (6,14,16) and o.get('mid') not in BOSS for o in objs) and sum(o.get('n',1) for o in objs)>=10:
        q['butin']=True; q['chasse']=True; progression.BUTIN.add(q['id'])
# donjons des boss à vaincre dans les quêtes
donjons={}
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if o.get('mid') in BOSS: o['donjon']=BOSS[o['mid']]
# objectifs qui se font dans un donjon sans en vaincre le boss (« Sortie du Temple du Grand Ougah », « Trouver la
# statuette cachée dans le Temple du Grand Ougah ») : reconnus à leur texte, ou listés dans donjons-manuels.csv.
# Pas ceux qui se font devant ou près du donjon, ni l'entrée seule.
_dnoms=sorted(((_norm(T(d['nameId'])),d['id']) for d in DONJ.values() if T(d['nameId'])), key=lambda x:-len(x[0]))
_dedans=re.compile(r'\b(sortie|fin|sommet|debarras|braver les dangers|explorer|fouiller|examiner|salle|dans|interieur|coeur)$')
_dehors=re.compile(r'\b(devant|proximite|pres|abords|chemin|jusqu a|jusqu au|(a l|au) (ouest|est|nord|sud))\b')
_article=re.compile(r'(\s*\b(du|de|des|d|la|le|l|les|premier|deuxieme|troisieme)\b)+$')
def _donjon_du_texte(txt):
    t=_norm(txt)
    for n,i in _dnoms:
        k=(' '+t+' ').find(' '+n+' ')
        if k<0: continue
        avant=_article.sub('',t[:k].strip()).strip(); apres=t[k+len(n):].strip()
        if _dehors.search(t[:k]): return None
        return i if (_dedans.search(avant) or re.search(r'\bdans\b',avant) or re.fullmatch(r'(\w+ )?(sortie|salle)',apres)) else None
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if not o.get('donjon') and o.get('txt') and o['t'] in (0,4):
                i=_donjon_du_texte(o['txt'])
                if i: o['donjon']=i; o['visite']=1
_f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'donjons-manuels.csv')
_dpar={_norm(T(d['nameId'])):d['id'] for d in DONJ.values()}
for n,r in enumerate(csv.DictReader(open(_f,encoding='utf-8-sig',newline='')) if os.path.exists(_f) else [], start=2):
    err=lambda m: print(f'DONJONS ligne {n} : {m}', file=sys.stderr)
    qid=(r.get('quete') or '').strip()
    qq=[quetes[int(qid)]] if qid.isdigit() and int(qid) in quetes else _parnom.get(_norm(qid),[])
    dj=(r.get('donjon') or '').strip(); dj=int(dj) if dj.isdigit() else _dpar.get(_norm(dj))
    if not qq: err(f"quête inconnue « {qid} »"); continue
    if dj not in DONJ and (r.get('donjon') or '').strip()!='-': err(f"donjon inconnu « {r.get('donjon')} »"); continue
    for q in qq:
        cible=_cibles(q,(r.get('objectif') or '').strip())
        if len(cible)!=1: err(f"objectif « {r.get('objectif')} » {'introuvable' if not cible else 'ambigu'} dans « {q['nom']} »"); continue
        if dj in DONJ: cible[0]['donjon']=dj; cible[0]['visite']=0 if cible[0].get('mid') in BOSS else 1
        else: cible[0].pop('donjon',None); cible[0].pop('visite',None)     # « - » : pas un passage dans le donjon
for q in quetes.values():
    for e in q['etapes']:
        for o in e['obj']:
            if not o.get('visite'): o.pop('visite',None)
            if o.get('donjon') and o['donjon'] not in donjons:
                d=DONJ[o['donjon']]; l=pos(d.get('entranceMapId'))
                donjons[d['id']]={'nom':T(d['nameId']),'niv':d.get('optimalPlayerLevel') or d.get('minLevel'),'min':d.get('minLevel'),
                                  'pos':[l[0],l[1]] if l else None,'lieu':zone_dehors(d.get('entranceMapId')) if l else '',
                                  'cles':[[x['quantity'],name(IT,x['id']),IT.get(x['id'],{}).get('iconId'),x['id']] for x in d.get('requiredObjects',{}).get('Array',[])],
                                  'boss':[[T(MON[b]['nameId']),MON[b].get('gfxId')] for b in d.get('bosses',{}).get('Array',[]) if b in MON]}
print(f"donjons : {sum(1 for q in quetes.values() for e in q['etapes'] for o in e['obj'] if o.get('visite'))} objectifs faits dans un donjon sans son boss", file=sys.stderr)
# quêtes optionnelles : lancées par un objet qui peut ne pas tomber. Le butin du jeu le dit : sa condition
# « Qc=<quête> » le réserve à qui peut lancer la quête. Elles restent dans l'aventure sans compter dans les
# pourcentages ; optionnelles.csv en ajoute (oui) ou en retire (non) à la main.
_opt={}
for m in MON.values():
    for d in (m.get('drops') or {}).get('Array',[]):
        for qid in map(int, re.findall(r'Qc=(\d+)', d.get('criterions') or '')):
            if qid not in quetes or d['objectId'] not in IT: continue
            taux=max((d.get('percentDropsForGrades') or {}).get('Array',[]) or [d.get('maxDropPercentage') or 0])
            o=_opt.setdefault(qid,{}).setdefault(d['objectId'],{'iid':d['objectId'],'objet':name(IT,d['objectId']),'ic':IT[d['objectId']].get('iconId'),'monstres':{}})
            o['monstres'][m['id']]=max(taux,o['monstres'].get(m['id'],0))
_f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'optionnelles.csv')
for n,r in enumerate(csv.DictReader(open(_f,encoding='utf-8-sig',newline='')) if os.path.exists(_f) else [], start=2):
    qid=(r.get('quete') or '').strip(); qq=[quetes[int(qid)]] if qid.isdigit() and int(qid) in quetes else _parnom.get(_norm(qid),[])
    if not qq: print(f"OPTIONNELLES ligne {n} : quête inconnue « {qid} »", file=sys.stderr); continue
    for q in qq:
        if (r.get('optionnelle') or 'oui').strip().lower()=='non': _opt.pop(q['id'],None)
        else: _opt.setdefault(q['id'],{})
for qid in [q for q,objets in _opt.items() if objets and all(max(o['monstres'].values())>=100 for o in objets.values())]: del _opt[qid]   # objet garanti : rien d'optionnel
for qid,objets in _opt.items():
    q=quetes[qid]; o=max(objets.values(), key=lambda x:len(x['monstres'])) if objets else None
    q['optionnel']={'raison':'objet'} if not o else {'iid':o['iid'],'objet':o['objet'],'ic':o['ic'],
        'monstres':[[T(MON[i]['nameId']),i,round(t,2)] for i,t in sorted(o['monstres'].items(), key=lambda x:-x[1]) if i in MON]}
    # rappel sur la carte des donjons dont un boss lâche l'objet
    if o:
        for dj in donjons:
            com=set(DONJ[dj].get('bosses',{}).get('Array',[])) & set(o['monstres'])
            if com: donjons[dj].setdefault('opt',[]).append([qid, round(max(o['monstres'][i] for i in com),2)])
print(f'optionnelles : {len(_opt)} quêtes lancées par un objet qui peut ne pas tomber', file=sys.stderr)
# une quête ne vient pas avant le niveau de ses donjons
for q in quetes.values():
    nd=[donjons[o['donjon']]['niv'] or 0 for e in q['etapes'] for o in e['obj'] if o.get('donjon') in donjons]
    if nd: progression.NIV_DONJON[q['id']]=max(nd); progression.DONJONS_Q[q['id']]={o['donjon'] for e in q['etapes'] for o in e['obj'] if o.get('donjon') in donjons}
    bo={o['donjon'] for e in q['etapes'] for o in e['obj'] if o.get('donjon') in donjons and o['t']==16}
    if bo: progression.DONJON_BOSS[q['id']]=bo      # la quête combat le boss du donjon (« Vaincre le boss »)
    d0={o['donjon'] for o in (q['etapes'][0]['obj'] if q['etapes'] else []) if o.get('donjon') in donjons}
    if d0: progression.DONJON_DEBUT[q['id']]=d0     # donjons de la première étape : lancer la quête suffit pour qu'ils comptent
for d in donjons.values():
    for c in d['cles']:
        recette_de(c[3]); source_de(c[3])
        for ing in recettes.get(c[3],{}).get('ing',[]): source_de(ing[3])
cats=[{'id':c['id'],'nom':T(c['nameId']),'ordre':c['order'],
       'quetes':[i for i in c['questIds']['Array'] if i in quetes]} for c in C.values()]
cats=[c for c in cats if c['quetes']]; cats.sort(key=lambda c:c['ordre'])
out={'source':'Données du jeu DOFUS © Ankama Games, extraites par dofusdude (github.com/dofusdude/dofus3-main)',
     'recettes':recettes,'sources':sources,'donjons':donjons,
     'version':open(D+'VERSION').read().strip() if os.path.exists(D+'VERSION') else '?','categories':cats,'quetes':quetes}
sortie=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','quetes-fr.json')
json.dump(out,open(sortie,'w'),ensure_ascii=False,separators=(',',':'))
print(len(quetes),'quêtes ->',os.path.normpath(sortie))
# chemin de progression (toutes les combinaisons camp × classe)
import progression
chemin=os.path.join(os.path.dirname(sortie),'progression-fr.json')
progression.exporter(chemin)
print('progression ->',os.path.normpath(chemin))
