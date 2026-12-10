"""Télécharge les données du jeu Dofus 3 publiées par dofusdude
(github.com/dofusdude/dofus3-main/releases) dans tools/donnees/cache/.
Usage : python3 telecharger.py [VERSION]   (défaut : dernière version publiée)"""
import os, re, subprocess, sys, urllib.request
DEPOT = 'https://github.com/dofusdude/dofus3-main'
FICHIERS = ['quests', 'quest_steps', 'quest_objectives', 'quest_categories', 'npcs',
            'maps_information', 'subareas', 'items', 'item_types', 'monsters', 'fr', 'breeds',
            'achievements', 'achievement_objectives', 'achievement_rewards', 'quest_step_rewards', 'recipes', 'jobs',
            'achievement_categories', 'dungeons', 'monster_races']
ici = os.path.dirname(os.path.abspath(__file__))
cache = os.path.join(ici, 'cache')
os.makedirs(cache, exist_ok=True)
version = sys.argv[1] if len(sys.argv) > 1 else None
if not version:
    tags = subprocess.run(['git', 'ls-remote', '--tags', DEPOT], capture_output=True, text=True, check=True).stdout
    vs = re.findall(r'refs/tags/([\d.]+)$', tags, re.M)
    version = max(vs, key=lambda v: [int(x) for x in v.split('.')])
print('Version du jeu :', version)
for f in FICHIERS:
    url = f'{DEPOT}/releases/download/{version}/{f}.json'
    print('  ', f + '.json')
    urllib.request.urlretrieve(url, os.path.join(cache, f + '.json'))
open(os.path.join(cache, 'VERSION'), 'w').write(version)
