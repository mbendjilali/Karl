# Karl

Guide de quêtes Dofus en overlay Windows, par-dessus le jeu : livre de quêtes,
objectifs à cocher, positions copiables en `/travel`, suite des quêtes, progression locale.

Mode d'emploi : [LISEZMOI.txt](LISEZMOI.txt).

## Données

Les quêtes (étapes, objectifs, PNJ, objets, monstres, positions, prérequis) viennent
des **données du jeu DOFUS, © Ankama Games**, extraites du client Dofus 3 et publiées par
[dofusdude](https://github.com/dofusdude/dofus3-main). Karl n'utilise le contenu d'aucun
site de guides. Karl est un outil indépendant, sans lien avec Ankama.

Mettre à jour la base après un patch du jeu :

```
cd tools/donnees
python3 telecharger.py      # dernière version publiée par dofusdude
python3 build.py            # écrit src/data/quetes-fr.json et progression-fr.json
```

Les guides viennent de `tools/donnees/guides.csv` : un guide (Progression, un Dofus ou un
thème) pour chaque succès de quêtes, chaque catégorie de quêtes hors succès, ou une quête
précise (`quete:<id>`). Une quête qu'un guide exige est toujours dans ce guide
(`tools/donnees/guides.py`). Les quêtes répétables comptent une fois, sauf l'Almanax, les
événements, les chasses aux Dopeuls et les chasses au trésor. La construction signale
(« À VÉRIFIER ») un succès rangé dans Mon aventure alors que sa région a son propre guide.

Prérequis absents des données publiées (une étape bloquée par une autre quête, un portail…) :
`tools/donnees/requis-manuels.csv`, une ligne par lien. Les liens qui formeraient une boucle
(quêtes qui s'entremêlent) sont écartés.

Sous-étapes ajoutées à la main (lieux et instructions absents des données, par exemple les
familiers à soigner dans « Cauchemars prémonitoires ») : `tools/donnees/sous-etapes.csv`, une ligne
par sous-étape.

| colonne | contenu |
|---|---|
| quete | nom de la quête (ou son numéro) |
| objectif | texte de l'objectif tel que Karl l'affiche, ou `#3` pour le 3e objectif de la quête |
| ordre | ordre des sous-étapes sous cet objectif |
| texte | l'instruction (« Soigner … ») |
| x, y | coordonnées (facultatives) |
| lieu | zone (facultative : déduite des coordonnées si vide) |
| source | d'où vient l'information (« vu en jeu »…) |

La construction signale chaque ligne qu'elle ne comprend pas (« SOUS-ÉTAPES ligne n : … »).
Dans Karl, chaque sous-étape se coche ; toutes cochées, l'objectif l'est aussi ; Ctrl+Alt+C copie
la prochaine sous-étape.

Quêtes de butin (n'apporter que des objets qui tombent sur des monstres) : une carte
« Lancer » en arrivant dans la région, la quête se rend après les autres quêtes de la région.

Icônes : téléchargées à la demande (API dofusdude pour les objets, archive des données pour
les succès) et gardées dans un cache limité à 50 Mo et 30 jours (`src/images.js`).

Le chemin de progression (`tools/donnees/progression.py`) est calculé pour chaque
combinaison camp × classe par trois règles : prérequis du jeu (alternatives comprises),
niveau où la quête devient faisable, puis continuité de la chaîne et proximité.
Aucun guide existant ne sert de modèle.

Les données se mettent à jour seules : le workflow « Données du jeu » regarde chaque jour si
dofusdude a publié une nouvelle version de Dofus, reconstruit les guides, monte la version de
Karl et lance la publication.

## Raccourcis

- Ctrl+Alt+D : afficher ou masquer Karl
- Ctrl+Alt+Espace : cocher l'objectif en cours (sur l'accueil : ouvre la quête à reprendre)
- Ctrl+Alt+C : copier le prochain /travel
- Ctrl+Alt+T : clic à travers · Ctrl+Alt+Haut/Bas : opacité

## Publier une version

Monter `version` dans `package.json` et pousser sur `main` : GitHub Actions construit
l'installateur et le publie dans Releases (tag `vX.Y.Z` créé automatiquement).
Un push sans changement de version ne publie rien.

## Licences et contributions

- Code : MIT-0 (`LICENSE`), sans obligation de citer.
- Données ajoutées par les contributeurs (`tools/donnees/*.csv`) : domaine public, CC0 1.0
  (`tools/donnees/LICENCE-DONNEES.md`). Les données du jeu restent la propriété d'Ankama Games.
- Signaler une erreur, suggérer un ajout, signaler un bug, proposer une pull request :
  voir `CONTRIBUTING.md`.
