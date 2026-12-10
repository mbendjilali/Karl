import json, functools, collections, os
# Dossier des fichiers JSON téléchargés par telecharger.py
D=os.environ.get('KARL_GAMEDATA', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cache')) + '/'
@functools.lru_cache(None)
def fr(): return json.load(open(D+'fr.json'))['entries']
def T(i): return fr().get(str(i), '') if i not in (None,-1,0) else ''
@functools.lru_cache(None)
def table(name):
    d=json.load(open(D+name+'.json'))
    out={}
    for r in d['references']['RefIds']:
        o=r['data']; o['_class']=r['type']['class']
        if 'id' in o: out[o['id']]=o
        elif 'resultId' in o: out[o['resultId']]=o      # recettes : indexées par l'objet fabriqué
    return out
