"""Guides de Karl : à partir de guides.csv (un « foyer » par succès de quêtes, ou par catégorie
de quêtes hors succès), calcule le contenu de chaque guide, les donjons qu'ils exigent et la
liste des succès affichés dans l'app.

Règles :
  - chaque quête va dans le guide de son succès (ou de sa catégorie si elle n'a pas de succès) ;
  - une quête qu'un guide exige (prérequis d'une de ses quêtes) est toujours dans ce guide ;
  - un guide Dofus contient tout ce qu'exige le Dofus (calculé par variante dans progression.py) ;
  - un donjon exigé par un objectif de succès (boss vaincu : critères EM / EH) devient une étape.
"""
import csv, os, re, collections
from gd import *
from quest import zone_dehors
from progression import Q, A, AO, IT, MAP, SUB, parse, besoins, lieu, SAISON, sources_dofus

ICI = os.path.dirname(os.path.abspath(__file__))
AC = table('achievement_categories')
DONJONS = table('dungeons')
RACINES = ('Quêtes', "La Source : L'Héritage des Dofus", 'Événements')


def chemin_cat(cid):
    c = AC.get(cid); n = []
    while c: n.append(T(c['nameId'])); c = AC.get(c.get('parentId'))
    return ' > '.join(reversed(n))


def quetes_du_succes(a):
    out = set()
    for oid in a['objectiveIds']['Array']:
        c = AO.get(oid, {}).get('criterion', '')
        for x, y in re.findall(r'Qf=(\d+)|QF>(\d+),', c):
            out.add(int(x or y))
        for o in re.findall(r'Qo[>=](\d+)', c):                      # objectif d'une quête
            ob = table('quest_objectives').get(int(o))
            if ob and ob['stepId'] in table('quest_steps'): out.add(table('quest_steps')[ob['stepId']]['questId'])
    return {x for x in out if x in Q}


def sous_succes(aid, vus=None):
    """Le succès et tous ceux qu'il exige (OA=…)."""
    vus = vus if vus is not None else set()
    if aid in vus or aid not in A: return vus
    vus.add(aid)
    for oid in A[aid]['objectiveIds']['Array']:
        for s in re.findall(r'OA=(\d+)', AO.get(oid, {}).get('criterion', '')):
            sous_succes(int(s), vus)
    return vus


# donjon par boss
BOSS = {}
for d in DONJONS.values():
    for b in d.get('bosses', {}).get('Array', []):
        BOSS.setdefault(b, d['id'])


def donjons_du_succes(aid):
    out = set()
    for oid in A[aid]['objectiveIds']['Array']:
        for m in re.findall(r'E[MH]>(\d+)', AO.get(oid, {}).get('criterion', '')):
            if int(m) in BOSS: out.add(BOSS[int(m)])
    return out


def cle_guide(nom_guide):
    """« Progression », « Dofus : X », « Thème : Y » -> clé stable."""
    if nom_guide == 'Progression': return 'progression'
    if nom_guide.startswith('Dofus : '): return 'dofus:' + nom_guide[8:]
    if nom_guide.startswith('Thème : '): return 'theme:' + nom_guide[8:]
    return None


def lire_foyers():
    foyers = {}
    with open(os.path.join(ICI, 'guides.csv'), newline='') as f:
        for r in csv.DictReader(f):
            k = cle_guide(r['guide'])
            if k: foyers[r['cle']] = k
    return foyers


# quêtes répétables : comptées une fois et rangées dans le guide de leur catégorie, sauf celles
# qui se refont sans fin (Almanax, événements, chasses aux Dopeuls, chasses au trésor)
REPET_EXCLUES = SAISON | {2}
def repetable_gardee(q):
    return q['categoryId'] not in REPET_EXCLUES and not T(q['nameId']).startswith('Chasse au trésor')


def derives(foyers, succes_info, foyer):
    """Succès rangés ailleurs que le guide de la région de leurs quêtes : à vérifier dans la table."""
    out = []
    for s in succes_info:
        if not s['guide']: continue
        cats = collections.Counter(Q[x]['categoryId'] for x in s['quetes'])
        cat = cats.most_common(1)[0][0]
        region = foyers.get(f'categorie:{cat}')
        if s['guide'] == 'progression' and region and region != 'progression':
            out.append((s['id'], s['nom'], s['guide'], region))
    return out


# quêtes qu'on ne fait pas en suivant l'aventure : réservées (coffre premium), trop longues pour ce qu'elles
# rapportent, ou lancées par un objet rare
HORS_AVENTURE = {}
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hors-aventure.csv'), encoding='utf-8-sig', newline='') as _f:
    for _r in csv.DictReader(_f): HORS_AVENTURE[int(_r['quete'])] = _r['raison']


def requis_global(qid):
    r = besoins(parse(Q[qid].get('startCriterion', '')), None, None)
    return r[0] if r else set()


def calculer():
    foyers = lire_foyers()
    # foyer de chaque quête : celui de son succès (Progression d'abord s'il y en a plusieurs), sinon de sa catégorie
    par_quete = collections.defaultdict(set)
    succes_info = []
    for a in A.values():
        p = chemin_cat(a['categoryId'])
        if p.split(' > ')[0] not in RACINES: continue
        qs = quetes_du_succes(a)
        if not qs: continue
        g = foyers.get(f"succes:{a['id']}")
        if g:
            for q in qs: par_quete[q].add(g)
        succes_info.append({'id': a['id'], 'nom': T(a['nameId']), 'cat': p.split(' > ')[-1], 'icone': a.get('iconId'),
                            'niv': a.get('level'), 'guide': g, 'quetes': sorted(qs, key=lambda x: (Q[x]['levelMin'], x)),
                            'donjons': sorted(donjons_du_succes(a['id']))})
    foyer = {}
    for qid, q in Q.items():
        if not T(q['nameId']): continue
        gs = par_quete.get(qid)
        if f'quete:{qid}' in foyers: foyer[qid] = foyers[f'quete:{qid}']
        elif gs: foyer[qid] = 'progression' if 'progression' in gs else sorted(gs)[0]
        elif q['repeatType'] == 0 or repetable_gardee(q):
            g = foyers.get(f"categorie:{q['categoryId']}")
            if g: foyer[qid] = g
    # quêtes qui demandent un niveau de métier : guide Métiers plutôt que Mon aventure
    for qid, g in list(foyer.items()):
        if g == 'progression' and f'quete:{qid}' not in foyers and 'PJ>' in (Q[qid].get('startCriterion') or ''):
            foyer[qid] = 'theme:Métiers'
    # quêtes à ne pas faire en suivant l'aventure (hors-aventure.csv) : dans le guide de leur catégorie s'il y en a un
    for qid in HORS_AVENTURE:
        if foyer.get(qid) == 'progression':
            g = foyers.get(f"categorie:{Q[qid]['categoryId']}")
            if g and g != 'progression': foyer[qid] = g
            else: del foyer[qid]
    for c in sorted({q['categoryId'] for qid, q in Q.items() if T(q['nameId']) and qid not in foyer and (q['repeatType'] == 0 or repetable_gardee(q))}):
        if f'categorie:{c}' not in foyers and any(Q[x]['categoryId'] == c and x not in par_quete for x in Q if T(Q[x]['nameId'])):
            print('À VÉRIFIER : catégorie', c, 'sans guide dans guides.csv', file=__import__('sys').stderr)
    for d in derives(foyers, succes_info, foyer):
        print('À VÉRIFIER : succès', d[0], d[1], 'rangé dans', d[2], 'mais sa région est', d[3], file=__import__('sys').stderr)
    # contenu des guides : leurs quêtes + tous leurs prérequis
    membres = collections.defaultdict(set)
    for qid, g in foyer.items(): membres[g].add(qid)
    for g, qs in membres.items():
        pile = list(qs)
        while pile:
            x = pile.pop()
            for r in requis_global(x):
                if r in Q and r not in qs: qs.add(r); pile.append(r)
    for qid in HORS_AVENTURE:
        if qid in membres['progression']:
            print('À VÉRIFIER : quête', qid, T(Q[qid]['nameId']), 'listée hors aventure mais exigée par une quête de Mon aventure', file=__import__('sys').stderr)
    # donjons exigés par les succès de chaque guide (Dofus : tout l'arbre de son succès)
    donjons_guide = collections.defaultdict(set)
    for s in succes_info:
        if s['guide']: donjons_guide[s['guide']] |= set(s['donjons'])
    for it, (k, i) in sources_dofus().items():
        if k == 'succes':
            for aid in sous_succes(i): donjons_guide['dofus:' + T(IT[it]['nameId'])] |= donjons_du_succes(aid)
    donjons = {}
    for g, ds in donjons_guide.items():
        for d in ds:
            dj = DONJONS[d]; l = lieu(dj.get('entranceMapId'))
            donjons[d] = {'id': d, 'nom': T(dj['nameId']), 'niv': dj.get('optimalPlayerLevel') or dj.get('minLevel'),
                          'min': dj.get('minLevel'), 'pos': [l[0], l[1]] if l else None,
                          'lieu': zone_dehors(dj.get('entranceMapId')) if l else '',
                          'cles': [[o['quantity'], T(IT[o['id']]['nameId'])] for o in dj.get('requiredObjects', {}).get('Array', []) if o['id'] in IT],
                          'boss': [T(table('monsters')[b]['nameId']) for b in dj.get('bosses', {}).get('Array', []) if b in table('monsters')]}
    return {'foyer': foyer, 'membres': {g: sorted(v) for g, v in membres.items()},
            'donjons': donjons, 'donjonsGuide': {g: sorted(v) for g, v in donjons_guide.items()},
            'succes': succes_info}
