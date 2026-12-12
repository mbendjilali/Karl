# Développer Karl

Ce document décrit le fonctionnement interne de Karl : l'application, la construction des
données et la publication. Pour contribuer, voir aussi [CONTRIBUTING.md](../CONTRIBUTING.md).

## Lancer Karl depuis les sources

```
npm install
npm start
```

Karl est une application Electron pour Windows. Elle se lance aussi ailleurs pour le
développement, sans « Ouvrir avec Dofus ».

## Organisation

| chemin | rôle |
|---|---|
| `src/main.js` | processus principal : fenêtre, barre repliable, opacité, raccourcis globaux, mises à jour |
| `src/bar.html`, `src/bar.js` | la barre du haut et son menu ⋯ |
| `src/guide/` | le guide : `guide.html`, `guide.js` (pages, progression, aventures), `guide.css` (thèmes) |
| `src/guide/import-duffus.js` | le code à coller dans la console de Duffus, qui lit les quêtes cochées sans rien modifier |
| `src/images.js` | icônes téléchargées à la demande, servies par `karl-img://` |
| `src/data/` | les données construites : `quetes-fr.json`, `progression-fr.json` |
| `veille/` | KarlVeille, le petit programme C qui lance Karl quand Dofus démarre |
| `build/` | icône et scripts de l'installateur |
| `tools/donnees/` | construction des données (Python) et fichiers CSV des contributeurs |

La fenêtre est un `BaseWindow` transparent qui contient deux vues : la barre (`bar.html`) et le
guide (`guide.html`). La progression est enregistrée dans le dossier de données de
l'utilisateur (`%APPDATA%\Karl`).

## Les données

Les quêtes (étapes, objectifs, PNJ, objets, monstres, positions, prérequis) viennent des
données du jeu DOFUS, © Ankama Games, extraites du client Dofus 3 et publiées par
[dofusdude](https://github.com/dofusdude/dofus3-main).

Reconstruire après un patch du jeu :

```
cd tools/donnees
python3 telecharger.py      # dernière version publiée par dofusdude
python3 build.py            # écrit src/data/quetes-fr.json et progression-fr.json
```

Le workflow « Données du jeu » le fait chaque jour : si dofusdude a publié une nouvelle version
de Dofus, il reconstruit les données, monte la version de Karl et lance la publication.

### Le chemin de progression

`tools/donnees/progression.py` calcule un chemin pour chaque combinaison camp × classe × ordre
(140 variantes), sans s'inspirer d'aucun guide existant :

1. **Prérequis du jeu**, alternatives comprises (« l'une de ces quêtes »), plus les prérequis
   manuels de `requis-manuels.csv`. Un objet à posséder fait passer avant la quête qui le donne.
2. **Niveau** où la quête devient faisable, et jamais avant le niveau de ses donjons. Les conditions de
   camp et de classe se lisent dans les deux sens (`Ps=1` : Bontarien ; `Ps!1` : pas Bontarien).
3. **Continuité** des chaînes et proximité des régions.
4. **Un donjon, un passage** : les quêtes d'un même donjon sont rapprochées quand leurs prérequis et leurs
   niveaux le permettent (la seconde avance, ou la première attend la seconde, à 10 niveaux au plus). Les quêtes
   déjà rapprochées se déplacent ensemble. Un donjon compte pour une quête quand elle en demande le boss, ou un
   objectif qui se fait à l'intérieur : texte comme « Sortie du Temple du Grand Ougah » ou « Trouver la statuette
   cachée dans le Temple du Grand Ougah » (pas « devant », « près de »…), ou ligne de `donjons-manuels.csv`.

Cas particuliers :

- **Quêtes de butin et de chasse** (objets qui ne tombent que pendant la quête, monstres à vaincre) :
  une carte « Lancer » en arrivant dans la région, la quête se rend plus tard.
- **Quêtes longues** (étapes dont le niveau conseillé monte de 20 niveaux ou plus) : lancées
  tôt, rendues au niveau de leur dernière étape.
- **Quêtes à attendre** (objets lâchés pendant la quête par des Dopeuls, qu'on ne combat qu'une
  fois par jour) : lancées au niveau où elles deviennent faisables, rendues un chapitre plus tard
  (+20 niveaux), et leur suite avec elles.
- **Quêtes optionnelles** (lancées par un objet qui peut ne pas tomber) : reconnues au butin du jeu,
  dont la condition `Qc=<quête>` réserve l'objet à qui peut lancer la quête (un objet garanti ne compte pas).
  Elles restent dans le chemin mais ne comptent pas dans les pourcentages, et ne sont jamais la prochaine
  quête tant qu'elles ne sont pas lancées. La carte du donjon ou du monstre rappelle ce qui peut y tomber.
  `optionnelles.csv` (`quete,optionnelle,raison`, `oui` ou `non`) en ajoute ou en retire.
- **Quêtes exclusives** (le jeu interdit l'une si l'autre est faite) : le chemin garde l'une et
  propose l'autre en remplacement (`alt`). Les quêtes qui n'existent que par l'une d'elles sont
  rattachées à leur branche (`branche`), et le guide n'affiche que la suite de la branche prise.

### Les guides

`tools/donnees/guides.csv` range chaque succès de quêtes, chaque catégorie de quêtes hors succès,
ou une quête précise (`quete:<id>`), dans un guide : Mon aventure, un Dofus ou un thème. Une quête
qu'un guide exige est toujours dans ce guide (`guides.py`).

Les quêtes répétables comptent une fois, sauf l'Almanax, les événements, les chasses aux
Dopeuls et les chasses au trésor. La construction signale (« À VÉRIFIER ») un succès rangé dans
Mon aventure alors que sa région a son propre guide.

### Les fichiers des contributeurs

**`requis-manuels.csv`** : prérequis absents des données publiées (une étape bloquée par une
autre quête, un portail…).

| colonne | contenu |
|---|---|
| quete | numéro de la quête |
| requis | numéro de la quête exigée ; `a\|b` pour l'une ou l'autre ; `donjon:<numéro>` : la quête attend le niveau de ce donjon |
| raison | pourquoi (« la quête X bloque une étape ») |

Les liens qui formeraient une boucle sont écartés.

**`hors-aventure.csv`** : quêtes à ne pas faire en suivant Mon aventure (réservées, trop longues pour ce
qu'elles rapportent, lancées par un objet rare…). Elles vont dans le guide de leur catégorie s'il y en a un.

| colonne | contenu |
|---|---|
| quete | numéro de la quête |
| raison | pourquoi elle sort de l'aventure |

La construction signale (« À VÉRIFIER ») une quête listée qu'une quête de l'aventure exige quand même.

**`donjons-manuels.csv`** : objectifs qui se font dans un donjon sans que le texte le dise. Le guide affiche
la carte du donjon à la place de l'objectif, avec ses sous-étapes, et propose les autres quêtes du même donjon.

| colonne | contenu |
|---|---|
| quete | nom ou numéro de la quête |
| objectif | comme dans `sous-etapes.csv` |
| donjon | nom ou numéro du donjon ; `-` : l'objectif ne se fait pas dans le donjon que son texte nomme |
| raison | pourquoi |

**`sous-etapes.csv`** : sous-étapes ajoutées à la main, une ligne par sous-étape.

| colonne | contenu |
|---|---|
| quete | nom de la quête, ou son numéro (utile quand deux quêtes portent le même nom) |
| objectif | texte de l'objectif tel que Karl l'affiche, nom du monstre, de l'objet ou du PNJ, ou `#3` pour le 3e objectif |
| ordre | rang parmi les sous-étapes du même objectif (décimales permises) ; vide : ordre du fichier |
| texte | l'instruction affichée |
| x, y | position (facultative) ; Karl affiche `[x,y]` juste après le texte |
| lieu | zone (facultative) ; déduite de la position si vide |
| source | facultative : d'où vient l'information (« vu en jeu »…) |

La construction signale chaque ligne qu'elle ne comprend pas (« SOUS-ÉTAPES ligne n : … »).
Un PNJ dont l'objectif n'a pas de carte dans les données du jeu prend la position du même PNJ ailleurs dans
le jeu, sinon celle d'une sous-étape qui le nomme seul, à condition qu'elle soit unique.
Dans Karl, chaque sous-étape se coche ; toutes cochées, l'objectif l'est aussi ;
`Ctrl+Alt+C` copie la position de la prochaine.

**`objets-manuels.csv`** : objets à prévoir qu'une étape demande sans que les données du jeu les nomment
(« Rapporter les ingrédients nécessaires… », ou une sous-étape « Acheter… »). Ils s'affichent sous l'objectif
(« À prévoir », avec recette et sources), dans « À réunir avant de partir » et dans « Préparer ce chapitre ».

| colonne | contenu |
|---|---|
| quete | nom ou numéro de la quête |
| objectif | comme dans `sous-etapes.csv` ; pour une sous-étape, l'objectif qui la porte |
| objet | nom de l'objet dans le jeu, ou son numéro |
| quantite | nombre à prévoir (1 si vide) |
| raison | pourquoi |

La construction signale les lignes qu'elle ne comprend pas (« OBJETS MANUELS ligne n : … »).

Les objets que nomment les sous-étapes (« Acheter 1 Bol auprès de… », « Acheter 25 Or et 1 000 kamas… »,
« Se procurer », « Récupérer », « Équiper »…) s'y ajoutent tout seuls : le nom de l'objet est le plus long début
de texte qui correspond à un seul objet du jeu ; « et » ou une virgule séparent plusieurs objets ; les kamas,
les objets donnés pendant la quête et ceux qui n'existent que pendant la quête sont laissés de côté.
Quantité « des » : non précisée, Karl affiche le nom seul. `objets-manuels.csv` reste pour le reste.

**`objectifs-retires.csv`** : objectifs des données du jeu à retirer (vides, en double, ou absents du jeu).
Colonnes `quete,objectif,raison`, objectif comme dans `sous-etapes.csv` ; toutes les correspondances partent.
Les numéros `#n` de `sous-etapes.csv` comptent les objectifs restants.

### Les images

Icônes d'objets, de succès, portraits de boss et de classes : téléchargés à la demande et
gardés dans un cache limité à 100 Mo et 30 jours (`src/images.js`) ; icônes des Dofus et portraits de
classe à part, gardés jusqu'au changement de version du jeu. Aucune image du jeu n'est dans le dépôt.

## Publier une version

Monter `version` dans `package.json` et pousser sur `main` : le workflow « Publier Karl »
construit l'installateur et le publie dans Releases (tag `vX.Y.Z` créé automatiquement), où
l'auto-mise à jour de Karl le trouve. Un push sans changement de version ne publie rien.

Le commit de version s'intitule `Karl X.Y.Z : résumé` : ce sujet devient le titre de la release.
Les notes reprennent, du plus ancien au plus récent, chaque commit poussé depuis la release
précédente (son sujet en titre, son texte dessous, sans les lignes `Co-Authored-By`…), puis le
lien vers la comparaison des deux versions (`.github/scripts/notes-version.sh`).
