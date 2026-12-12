"""Chemin de progression de Karl, calculé uniquement à partir des données du jeu.

Règles (les seules) :
  1. une quête vient après ses prérequis (critères de départ du jeu, alternatives comprises) ;
  2. elle est placée dans la tranche de niveaux où elle devient faisable (niveau de la quête,
     niveau minimum exigé) ;
  3. dans une tranche, on enchaîne la quête la plus proche de la précédente (zone, puis distance) ;
  4. les quêtes d'un camp (Bonta / Brâkmar) ne sont gardées que pour ce camp ;
  5. on exclut ce qui n'est pas de la progression : Almanax, événements, Temporis, répétables
     (sauf si un Dofus en a besoin).
Les Dofus sont des jalons : obtenables dès que tout ce qu'exige leur succès (ou leur quête) est fait.
"""
import json, re, sys, os, math, collections
from gd import *

Q = table('quests'); S = table('quest_steps'); A = table('achievements'); AO = table('achievement_objectives')
MAP = table('maps_information'); SUB = table('subareas'); IT = table('items'); TY = table('item_types')
R = table('quest_step_rewards'); AR = table('achievement_rewards')

# Prérequis connus mais absents des données publiées (portails, éléments interactifs…) : requis-manuels.csv
import csv as _csv
NIV_MANUEL = {}                 # « donjon:<id> » dans requis-manuels.csv : la quête attend le niveau de ce donjon
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'requis-manuels.csv'), newline='') as _f:
    for _r in _csv.DictReader(_f):
        if _r['requis'].startswith('donjon:'):
            _d = table('dungeons').get(int(_r['requis'][7:]), {})
            NIV_MANUEL[int(_r['quete'])] = max(NIV_MANUEL.get(int(_r['quete']), 0), _d.get('optimalPlayerLevel') or _d.get('minLevel') or 0)
            continue
        _q = Q.get(int(_r['quete']))
        _req = '(' + '|'.join('Qf=' + x for x in _r['requis'].split('|')) + ')' if '|' in _r['requis'] else 'Qf=' + _r['requis']   # « a|b » : l'une ou l'autre
        if _q: _q['startCriterion'] = ('(' + _q['startCriterion'] + ')&' if _q.get('startCriterion') else '') + _req
SAISON = {31, 28, 47, 26, 29}  # Almanax, Événements, Temporis, îles saisonnières (Nowel, Vulkania)
BUTIN = set()                   # quêtes de butin, fournies par build.py
NIV_DONJON = {}                 # niveau du donjon le plus haut de chaque quête, fourni par build.py
DONJONS_Q = {}                  # donjons de chaque quête, fournis par build.py
DONJON_BOSS = {}                # donjons dont la quête combat le boss, fournis par build.py
DONJON_DEBUT = {}               # donjons de la première étape de chaque quête, fournis par build.py
# quêtes longues : leurs étapes montent en niveau (ex. L'éternelle moisson, 40 → 200).
# On les lance à leur niveau de départ et on les termine au niveau de leur dernière étape.
def _niveaux_etapes(q):
    return [S[x].get('optimalLevel', 0) for x in q['stepIds']['Array'] if x in S]
LONGUES = {}
for _qid, _q in Q.items():
    _lv = _niveaux_etapes(_q)
    if _lv and len(set(_lv)) > 1 and max(_lv) - max(1, _q['levelMin']) >= 20: LONGUES[_qid] = max(_lv)
# quêtes à attendre : leurs objets ne tombent que sur des monstres qu'on ne combat qu'une fois par jour
# (les Dopeuls), pendant la quête. On les lance tôt et on les rend un chapitre plus tard, avec leur suite.
ATTENTE_NIVEAUX = 20
ATTENTE = {}                    # quête -> monstres concernés
for _m in table('monsters').values():
    if not T(_m['nameId']).startswith('Dopeul'): continue
    for _d in _m.get('drops', {}).get('Array', []):
        for _qa in re.findall(r'Qa=(\d+)', _d.get('criterions') or ''):
            if int(_qa) in Q: ATTENTE.setdefault(int(_qa), set()).add(T(_m['nameId']))
HORS_GUIDE = {6}                # Avis de recherche : pas un guide, sauf si un Dofus en a besoin
EXCLUS = SAISON | HORS_GUIDE
SORTIE_INCARNAM = 2004          # « Destination Astrub » : on quitte Incarnam
INCARNAM_ZONES = {45}
TRANCHES = [(1, 20), (21, 40), (41, 60), (61, 80), (81, 100), (101, 120), (121, 140), (141, 160), (161, 180), (181, 199), (200, 200)]

# ---------- critères du jeu : petit analyseur (&, |, parenthèses) ----------
def tokens(s):
    return re.findall(r'\(|\)|&|\||[A-Za-z]+[!=<>~]+[^&|()]*', s or '')
def parse(s):
    t = tokens(s); i = 0
    def expr():
        nonlocal i
        node = term(); alts = [node]
        while i < len(t) and t[i] == '|': i += 1; alts.append(term())
        return ('or', alts) if len(alts) > 1 else node
    def term():
        nonlocal i
        parts = [atom()]
        while i < len(t) and t[i] == '&': i += 1; parts.append(atom())
        return ('and', parts) if len(parts) > 1 else parts[0]
    def atom():
        nonlocal i
        if i >= len(t): return ('vrai',)
        if t[i] == '(':
            i += 1; n = expr()
            if i < len(t) and t[i] == ')': i += 1
            return n
        a = t[i]; i += 1
        return ('atome', a)
    return expr() if t else ('vrai',)

def besoins(node, camp, classe=0, ok=None):
    """Ensemble de quêtes à terminer pour satisfaire le critère (alternative la moins chère),
    ou None si impossible pour ce camp. Renvoie aussi le niveau minimum exigé."""
    k = node[0]
    if k == 'vrai': return (set(), 0)
    if k == 'atome':
        a = node[1]
        m = re.match(r'QF>(\d+),', a) or re.match(r'(?:Q[fac])=(\d+)$', a)
        if m and a.startswith('QF'): return ({int(m.group(1))}, 0) if ok is None or ok(int(m.group(1))) else None
        m = re.match(r'(Q[fac])=(\d+)$', a)
        if m:                                                       # quête finie / en cours : à faire avant
            return ({int(m.group(2))}, 0) if ok is None or ok(int(m.group(2))) else None
        m = re.match(r'Qo[>=](\d+)$', a)                             # objectif d'une quête atteint : la quête est à faire
        if m:
            o = table('quest_objectives').get(int(m.group(1)))
            q = S.get(o['stepId'], {}).get('questId') if o else None
            if q: return ({q}, 0) if ok is None or ok(q) else None
            return (set(), 0)
        m = re.match(r'PO[>=](\d+)', a)                              # posséder un objet : la quête qui le donne passe avant
        if m and int(m.group(1)) in DONNEUR():
            for g in DONNEUR()[int(m.group(1))]:
                if ok is None or ok(g): return ({g}, 0)
            return (set(), 0)
        m = re.match(r'Ps([=!])(\d)$', a)                            # camp : être (=) ou ne pas être (!) de ce camp
        if m:
            meme = bool(camp) and int(m.group(2)) == camp
            return (set(), 0) if camp is None or (meme if m.group(1) == '=' else not meme) else None
        m = re.match(r'PG([=!])(\d+)$', a)                           # classe, de même
        if m:
            meme = bool(classe) and int(m.group(2)) == classe
            return (set(), 0) if classe is None or (meme if m.group(1) == '=' else not meme) else None
        m = re.match(r'PL>(\d+)$', a)
        if m: return (set(), int(m.group(1)) + 1)
        return (set(), 0)                                           # autres conditions : ignorées
    if k == 'and':
        tot, lv = set(), 0
        for p in node[1]:
            r = besoins(p, camp, classe, ok)
            if r is None: return None
            tot |= r[0]; lv = max(lv, r[1])
        return (tot, lv)
    if k == 'or':
        res = [r for r in (besoins(p, camp, classe, ok) for p in node[1]) if r is not None]
        if not res: return None
        return min(res, key=lambda r: (len(r[0]), r[1], sum(Q[x]['levelMin'] for x in r[0] if x in Q)))

_donneur = None
def DONNEUR():
    """objet -> quêtes qui le donnent en récompense (la plus basse d'abord)."""
    global _donneur
    if _donneur is None:
        _donneur = {}
        for r in R.values():
            q = S.get(r.get('stepId'), {}).get('questId')
            if q not in Q: continue
            for v in r.get('itemsReward', {}).get('Array', []):
                _donneur.setdefault(v['values']['Array'][0], set()).add(q)
        _donneur = {i: sorted(qs, key=lambda x: (Q[x]['levelMin'], x)) for i, qs in _donneur.items()}
    return _donneur
def gain(item, quete):
    """nombre d'objets donnés par une quête"""
    n = 0
    for sid in Q[quete]['stepIds']['Array']:
        for r in R.values():
            if r.get('stepId') == sid:
                n += sum(v['values']['Array'][1] for v in r.get('itemsReward', {}).get('Array', []) if v['values']['Array'][0] == item)
    return n

# ---------- positions ----------
def lieu(mapId):
    m = MAP.get(mapId)
    if not m: return None
    sa = SUB.get(m['subAreaId'], {})
    return (m['posX'], m['posY'], m.get('worldMap', 1), sa.get('areaId'))
def depart(q):
    for s in q.get('startPosition', {}).get('Array', []):
        l = lieu(s['mapId'])
        if l: return l
    for sid in q['stepIds']['Array']:
        for oid in S.get(sid, {}).get('objectiveIds', {}).get('Array', []):
            o = table('quest_objectives').get(oid)
            if o and o.get('mapId'):
                l = lieu(o['mapId'])
                if l: return l
    return None
def distance(a, b):
    if not a or not b: return 60
    d = math.hypot(a[0] - b[0], a[1] - b[1])
    if a[3] != b[3]: d += 25                                   # autre région
    if a[2] != b[2] and a[2] > 0 and b[2] > 0: d += 120        # autre monde (Frigost, dimensions…)
    return d
INCARNAM = (0, -3, 2, 45)  # on commence à Incarnam

# ---------- Dofus : sources ----------
DOFUS_TYPE = next(t['id'] for t in TY.values() if T(t['nameId']) == 'Dofus')
def sources_dofus():
    src = {}
    for r in R.values():
        for e in r['itemsReward']['Array']:
            it = e['values']['Array'][0]
            if IT.get(it, {}).get('typeId') == DOFUS_TYPE and r['stepId'] in S:
                src.setdefault(it, ('quete', S[r['stepId']]['questId']))
    for r in AR.values():
        for it in r['itemsReward']['Array']:
            if IT.get(it, {}).get('typeId') == DOFUS_TYPE and r['achievementId'] in A:
                src.setdefault(it, ('succes', r['achievementId']))
    # Dofus Ocre : remis par un PNJ à la fin de « L'éternelle moisson » (absent des tables de récompenses)
    ocre = next(i for i, o in IT.items() if o.get('typeId') == DOFUS_TYPE and T(o['nameId']) == 'Dofus Ocre')
    src[ocre] = ('quete', 439)
    return src

# Ordres d'alignement : quêtes « racines » au même critère (ex. Disciple de Ménalt / Jiva / Silvosse)
def racines_ordres():
    g = collections.defaultdict(list)
    for qid, q in Q.items():
        c = q.get('startCriterion', '')
        if 'Pr=' in c and 'Qf' not in c and 'QF' not in c and re.search(r'Ps=(\d)', c) and '|' not in c:
            g[int(re.search(r'Ps=(\d)', c).group(1))].append(qid)
    return {k: sorted(v) for k, v in g.items()}
ORDRES = racines_ordres()
# Quêtes exclusives : A exige que B ne soit pas terminée (« Qf!B »)
EXCLUSIONS = collections.defaultdict(set)
for _qid, _q in Q.items():
    for _b in re.findall(r'Qf!(\d+)', _q.get('startCriterion', '')):
        EXCLUSIONS[_qid].add(int(_b)); EXCLUSIONS[int(_b)].add(_qid)

def construire(camp, classe, ordre_choisi=0, base_ids=None):
    crit = {qid: parse(q.get('startCriterion', '')) for qid, q in Q.items()}
    interdites = set(x for x in ORDRES.get(camp, []) if x != ordre_choisi)   # les autres ordres
    besoin = {qid: (None if qid in interdites else besoins(c, camp, classe)) for qid, c in crit.items()}

    # faisabilité (une quête est faisable si son critère l'est et ses prérequis aussi).
    # Les alternatives (« l'une de ces quêtes ») sont résolues vers une branche faisable :
    # on recalcule jusqu'à ce que les choix ne bougent plus.
    memo = {}
    def faisable(qid, pile=()):
        if qid in memo: return memo[qid]
        if qid not in Q or besoin.get(qid) is None or qid in pile: memo[qid] = qid in pile and qid in Q; return memo[qid]
        ok = all(faisable(r, pile + (qid,)) for r in besoin[qid][0])
        memo[qid] = ok; return ok
    for _ in range(6):
        for x in Q: faisable(x)
        avant = dict(memo)
        besoin = {qid: (None if qid in interdites else besoins(c, camp, classe, lambda y: avant.get(y, False))) for qid, c in crit.items()}
        memo = {}
        for x in Q: faisable(x)
        if memo == avant: break
    # hors d'Incarnam, tout commence après « Destination Astrub »
    for qid, q in Q.items():
        b = besoin.get(qid)
        if b is None or qid == SORTIE_INCARNAM or q['categoryId'] == 24: continue
        d = depart(q)
        if q['categoryId'] != 19 and not (d and d[3] in INCARNAM_ZONES):
            besoin[qid] = (b[0] | {SORTIE_INCARNAM}, b[1])
    def fermeture(ids, out):
        for x in ids:
            if x in out or not faisable(x): continue
            out.add(x); fermeture(besoin[x][0], out)
        return out

    # Dofus : quêtes exigées et objectifs hors quêtes
    jalons = []
    for it, (k, i) in sorted(sources_dofus().items(), key=lambda x: T(IT[x[0]]['nameId'])):
        qs, autres, ok = set(), [], True
        def ach(aid, vus):
            nonlocal ok
            if aid in vus or aid not in A: return
            vus.add(aid)
            for oid in A[aid]['objectiveIds']['Array']:
                o = AO.get(oid)
                if not o: continue
                r = besoins(parse(o.get('criterion', '')), camp, classe, faisable)
                sous = [int(x) for x in re.findall(r'OA=(\d+)', o.get('criterion', ''))]
                for s_ in sous: ach(s_, vus)
                if r is None: ok = False; continue
                if r[0]: fermeture(r[0], qs)
                if not r[0] and not sous: autres.append(T(o['nameId']))
                if r[0] and not all(faisable(x) for x in r[0]): ok = False
        if k == 'quete':
            if faisable(i): fermeture({i}, qs)
            else: ok = False
        else: ach(i, set())
        jalons.append({'item': it, 'nom': T(IT[it]['nameId']), 'source': k, 'sourceId': i,
                       'sourceNom': T(Q[i]['nameId']) if k == 'quete' else T(A[i]['nameId']),
                       'quetes': qs, 'autres': [a for a in autres if a], 'possible': ok})

    # quêtes du chemin
    essentielles = set().union(*(j['quetes'] for j in jalons if j['possible']))
    if base_ids is not None:   # contenu des guides (guides.py)
        base = {qid for qid in base_ids if qid in Q and faisable(qid)}
    else:
        base = {qid for qid, q in Q.items() if T(q['nameId']) and q['categoryId'] not in EXCLUS and q['repeatType'] == 0 and faisable(qid)}
    chemin = fermeture(base | essentielles, set())
    # quêtes exclusives : on en garde une (celle d'un Dofus, puis celle qui se lance auprès d'un PNJ — pas avec un objet
    # rare ou réservé —, puis celle dont d'autres dépendent, puis la plus ancienne)
    alt = collections.defaultdict(list)
    dep = collections.Counter(r for x in chemin for r in besoin[x][0])
    for a in sorted(chemin):
        for b in EXCLUSIONS.get(a, ()):
            if a in chemin and b in chemin and a != b:
                garde, retire = sorted((a, b), key=lambda x: (x not in essentielles, not Q[x]['startPosition']['Array'], -dep[x], x))
                chemin.discard(retire); alt[garde].append(retire)
    # branches : une quête qui exige (même de loin) une quête d'un choix exclusif n'est possible
    # que si ce choix-là est fait ; le guide ne montre que la suite de la branche prise
    def amont(x, vus=None):
        vus = set() if vus is None else vus
        for r in (besoin[x] or (set(), 0))[0]:
            if r not in vus: vus.add(r); amont(r, vus)
        return vus
    # (seulement si son critère n'a pas d'autre issue : « Qf=710|Qf=711|Qf=1316 » n'est d'aucune branche)
    racines = set(alt) | {r for rs in alt.values() for r in rs}
    branche = {}
    for r in sorted(racines):
        interdit = {r}
        for x in sorted((x for x in chemin if r in amont(x)), key=lambda x: len(amont(x))):
            if besoins(crit[x], camp, classe, lambda y: y not in interdit and memo.get(y, False)) is None:
                interdit.add(x); branche.setdefault(x, r)
    # pour placer la suite d'une branche écartée, elle passe par l'alternative gardée
    for x in list(chemin):
        r = besoin[x][0]
        for g, rs in alt.items():
            if r & set(rs): besoin[x] = ((r - set(rs)) | {g}, besoin[x][1])

    def niv_depart(qid):
        q = Q[qid]; return max(1, q['levelMin'], besoin[qid][1])
    def niveau(qid):
        return max(niv_depart(qid), LONGUES.get(qid, 0), NIV_DONJON.get(qid, 0), NIV_MANUEL.get(qid, 0), min(200, niv_depart(qid) + ATTENTE_NIVEAUX) if qid in ATTENTE else 0)
    # niveau effectif : jamais avant celui de ses prérequis
    neff = {}
    def eff(qid, pile=()):
        if qid in neff: return neff[qid]
        if qid in pile: return niveau(qid)
        v = max([niveau(qid)] + [eff(r, pile + (qid,)) for r in besoin[qid][0] if r in chemin])
        neff[qid] = v; return v
    for x in chemin: eff(x)

    # ordre : par paliers de 5 niveaux ; dans un palier, on suit une chaîne commencée,
    # sinon la quête la plus proche de la précédente
    pos = {x: depart(Q[x]) for x in chemin}
    places, ordre, ici, derniere = set(), [], INCARNAM, None
    for hi in list(range(5, 200, 5)) + [200]:
        while True:
            dispo = [x for x in chemin if x not in places and neff[x] <= hi and all(r in places or r not in chemin for r in besoin[x][0])]
            if not dispo: break
            def cout(y):
                c = distance(ici, pos[y]) + 2 * max(0, neff[y] - (hi - 5))
                if derniere in besoin[y][0]: c -= 30          # la suite de la quête qu'on vient de finir
                return (c, neff[y], y)
            x = min(dispo, key=cout)
            places.add(x); ordre.append(x); ici = pos[x] or ici; derniere = x
    # un même donjon pour plusieurs quêtes : on les rapproche, pour n'y passer qu'une fois. La seconde avance juste
    # après la première si ses prérequis sont faits et son niveau proche ; sinon la première attend la seconde, si
    # rien entre les deux n'en dépend et que l'écart de niveau reste faible.
    def regrouper():
        # les quêtes déjà rapprochées forment un bloc, qui se déplace d'un seul tenant : sans cela, une troisième
        # quête du même donjon qui ne peut pas avancer attire la deuxième et défait la paire
        bouge = False
        for a in list(ordre):
            if a not in DONJONS_Q: continue
            dj = DONJONS_Q[a]
            i = ordre.index(a); fin = i
            while fin + 1 < len(ordre) and DONJONS_Q.get(ordre[fin + 1], set()) & dj: fin += 1
            for b in [y for y in ordre[fin + 1:] if DONJONS_Q.get(y, set()) & dj]:
                i = ordre.index(a); bloc = ordre[i:fin + 1]; j = ordre.index(b)
                if j == fin + 1: fin += 1; continue
                avant = set(ordre[:fin + 1])
                if abs(neff[b] - neff[a]) <= 5 and all(r in avant or r not in chemin for r in besoin[b][0]):
                    ordre.insert(fin + 1, ordre.pop(j)); fin += 1; bouge = True
                elif all(0 <= neff[b] - neff[x] <= 10 for x in bloc) and not any(x in besoin[y][0] for y in ordre[fin + 1:j] for x in bloc):
                    del ordre[i:fin + 1]; j = ordre.index(b); ordre[j:j] = bloc
                    i = ordre.index(a); fin = i + len(bloc); bouge = True     # le bloc, puis b
        return bouge
    for _ in range(3):
        if not regrouper(): break
    # dans un bloc de quêtes d'un même donjon, celle qui combat le boss passe en tête quand ses prérequis le permettent :
    # c'est là qu'on fait le donjon. Les autres sont à lancer juste avant elle (carte « Lancer »), pour avancer dans le
    # même passage, et se rendent juste après. Sans cela, le chemin fait refaire le donjon pour chacune.
    lancer_donjon = {}
    i = 0
    while i < len(ordre):
        a = ordre[i]
        if a not in DONJONS_Q: i += 1; continue
        dj = DONJONS_Q[a]; fin = i
        while fin + 1 < len(ordre) and DONJONS_Q.get(ordre[fin + 1], set()) & dj: dj = dj | DONJONS_Q[ordre[fin + 1]]; fin += 1
        bloc = ordre[i:fin + 1]
        if len(bloc) > 1:
            avant = set(ordre[:i])
            hote = next((x for x in bloc if DONJON_BOSS.get(x, set()) & dj and all(r in avant or r not in chemin for r in besoin[x][0])), None)
            if hote is not None and bloc[0] != hote:
                bloc = [hote] + [x for x in bloc if x != hote]; ordre[i:fin + 1] = bloc
            hote = bloc[0]
            for x in bloc[1:]:
                # comme la carte du donjon : seulement si le donjon est dans sa première étape (sinon la lancer ne suffit pas)
                if DONJON_DEBUT.get(x, set()) & DONJONS_Q[hote] and all(r in avant or r not in chemin for r in besoin[x][0]):
                    lancer_donjon[x] = hote
        i = fin + 1
    # quêtes de butin (« apporte N × objet ») : on la lance en arrivant dans sa région,
    # on la rend après les autres quêtes de la région dans la même tranche
    lancer = {}
    def tranche(n): return next((lo, hi) for lo, hi in TRANCHES if lo <= n <= hi)
    for d in [x for x in ordre if x in BUTIN]:
        a = pos[d][3] if pos[d] else None
        if a is None: continue
        i = ordre.index(d); lo, hi = tranche(neff[d])
        avant = set(ordre[:i])
        deps = [k for k in range(i + 1, len(ordre)) if d in besoin[ordre[k]][0]]
        borne = min(deps) if deps else len(ordre)
        fin = [k for k in range(i + 1, borne) if pos[ordre[k]] and pos[ordre[k]][3] == a and lo <= neff[ordre[k]] <= hi]
        if fin:
            ordre.insert(fin[-1], ordre.pop(i))
    for d in [x for x in ordre if x in BUTIN]:
        a = pos[d][3] if pos[d] else None
        if a is None: continue
        i = ordre.index(d); req = besoin[d][0]
        for j in range(i):
            y = ordre[j]
            if y not in BUTIN and pos[y] and pos[y][3] == a and neff[y] >= niveau(d) and all(r in set(ordre[:j]) or r not in chemin for r in req):
                lancer[d] = y; break
    for d, y in lancer_donjon.items():
        lancer.setdefault(d, y)
    # quêtes longues : « Lancer » à la première quête du chemin de leur niveau de départ
    for d in [x for x in ordre if (x in LONGUES or x in ATTENTE) and x not in lancer]:
        i = ordre.index(d); req = besoin[d][0]
        for j in range(i):
            y = ordre[j]
            if y not in BUTIN and y not in LONGUES and y not in ATTENTE and neff[y] >= niv_depart(d) and all(r in set(ordre[:j]) or r not in chemin for r in req):
                lancer[d] = y; break
    chapitres = [{'de': lo, 'a': hi, 'quetes': [x for x in ordre if lo <= neff[x] <= hi]} for (lo, hi) in TRANCHES]
    reste = [x for x in chemin if x not in places]  # cycles éventuels

    rang = {x: i for i, x in enumerate(ordre)}
    for j in jalons:
        if not j['possible'] or not all(x in rang for x in j['quetes']): j['apres'] = None; j['niveau'] = None; continue
        der = max(j['quetes'], key=lambda x: rang[x]) if j['quetes'] else None
        j['apres'] = der
        j['niveau'] = max(neff[x] for x in j['quetes']) if j['quetes'] else None   # obtenable
        j['equip'] = IT[j['item']].get('level', 1)                                    # équipable
    return {'lancer': lancer, 'alt': dict(alt), 'branche': branche, 'chapitres': chapitres, 'ordre': ordre, 'jalons': jalons, 'essentielles': essentielles, 'reste': reste, 'neff': neff, 'besoin': besoin, 'chemin': chemin}

if __name__ == '__main__':
    camp = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    classe = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    r = construire(camp, classe)
    print('camp', camp, '|', len(r['chemin']), 'quêtes au chemin,', len(r['essentielles']), 'pour les Dofus,', len(r['reste']), 'non placées')
    for c in r['chapitres']: print(f"  niv {c['de']:>3}-{c['a']:<3} {len(c['quetes']):4} quêtes")
    for j in sorted(r['jalons'], key=lambda j: (j['niveau'] or 999)):
        print(f"  {j['nom']:27} {'obtenable niv ' + str(j['niveau']) if j.get('apres') else ('IMPOSSIBLE' if not j['possible'] else 'sans quête'):18} équip {j.get('equip')}  {len(j['quetes']):4} quêtes  ({j['source']} {j['sourceNom']})  autres: {j['autres'][:3]}")

def exporter(sortie):
    import guides as G
    g = G.calculer()
    tout = set().union(*map(set, g['membres'].values()))
    B = table('breeds'); C = table('quest_categories')
    classes = sorted(B)
    variantes = {}
    for camp in (0, 1, 2):
        for od in (ORDRES.get(camp) or [0]):
            for cl in classes:
                r = construire(camp, cl, od, tout)
                jal = []
                deja = set()
                for j in sorted(r['jalons'], key=lambda j: (j.get('niveau') or 999)):
                    propres = [x for x in j['quetes'] if x not in deja]
                    j['debut'] = min((r['neff'][x] for x in propres), default=j.get('niveau'))
                    deja |= j['quetes']
                for j in sorted(r['jalons'], key=lambda j: ((j.get('niveau') or j.get('equip') or 999) if j['possible'] else 999, j['nom'])):
                    saison = sorted({T(C[Q[x]['categoryId']]['nameId']) for x in j['quetes'] if Q[x]['categoryId'] in SAISON})
                    jal.append({'nom': j['nom'], 'item': j['item'], 'apres': j.get('apres'), 'niv': j.get('niveau'), 'debut': j.get('debut'),
                                'equip': j.get('equip') or IT[j['item']].get('level'), 'possible': bool(j['possible']),
                                'src': ('Quête ' if j['source'] == 'quete' else 'Succès ') + j['sourceNom'],
                                'nq': len(j['quetes']), 'saison': saison, 'quetes': sorted(j['quetes'])})
                variantes[f'{camp}-{cl}-{od}'] = {'ordre': [[x, r['neff'][x]] for x in r['ordre']], 'jalons': jal,
                                                  'alt': {str(k): v for k, v in r['alt'].items()},
                                                  'branche': {str(k): v for k, v in sorted(r['branche'].items())},
                                                  'lancer': {str(k): v for k, v in r['lancer'].items()}}
                print(camp, od, cl, len(r['ordre']), 'quêtes', file=sys.stderr)
    # guides : Progression, un par Dofus obtenable par quêtes, un par thème
    dofus = {}
    for v in variantes.values():
        for j in v['jalons']:
            if j['possible']: dofus[j['nom']] = j['item']
    themes = sorted({k for k in g['membres'] if k.startswith('theme:')})
    liste = [{'cle': 'progression', 'nom': 'Mon aventure', 'type': 'progression'}]
    liste += [{'cle': 'dofus:' + n, 'nom': n, 'type': 'dofus', 'item': it, 'icone': IT[it].get('iconId'), 'equip': IT[it].get('level')}
              for n, it in sorted(dofus.items(), key=lambda x: (IT[x[1]].get('level', 0), x[0]))]
    liste += [{'cle': k, 'nom': k[6:], 'type': 'theme'} for k in themes]
    out = {'source': 'Chemin calculé par Karl à partir des données du jeu DOFUS © Ankama Games (dofusdude)',
           'version': open(D + 'VERSION').read().strip() if os.path.exists(D + 'VERSION') else '?',
           'tranches': TRANCHES, 'classes': [{'id': c, 'nom': T(B[c]['shortNameId'])} for c in classes],
           'ordres': {str(k): [{'id': x, 'nom': T(Q[x]['nameId']).replace('Apprentissage : ', '')} for x in v] for k, v in ORDRES.items()},
           'saison': sorted(SAISON), 'horsGuide': sorted(HORS_GUIDE),
           'guides': liste, 'membres': g['membres'], 'donjons': g['donjons'], 'donjonsGuide': g['donjonsGuide'],
           'succes': g['succes'], 'variantes': variantes,
           'bossGfx': sorted({table('monsters')[b]['gfxId'] for d in table('dungeons').values() for b in d.get('bosses', {}).get('Array', []) if b in table('monsters')})}
    json.dump(out, open(sortie, 'w'), ensure_ascii=False, separators=(',', ':'))
