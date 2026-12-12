# Contribuer à Karl

Karl est libre et ouvert : le code est sous licence MIT-0 et les données ajoutées par ses
contributeurs sont dans le domaine public (CC0). Personne n'a besoin de citer qui que ce soit.
Toute aide est bienvenue, du simple signalement à la pull request.

## Sans toucher au code

Ouvrez un ticket : https://github.com/mbendjilali/karl/issues/new/choose

- **Signaler une erreur** : quête mal placée, prérequis faux ou manquant, lieu absent…
- **Suggérer un ajout** : sous-étapes d'une quête, prérequis, idée de fonctionnalité
- **Signaler un bug** : Karl plante ou s'affiche mal

Le menu ⋯ de Karl mène aussi à ces formulaires.

## D'où viennent les informations

Karl se construit à partir des données du jeu (extraites par dofusdude) et de ce que les
joueurs constatent en jeu. Merci de n'ajouter que des informations vérifiées en jeu ou tirées
des données du jeu, et de **ne pas recopier en masse le contenu d'un site de guides** (textes,
captures, listes complètes) : leurs auteurs ont des droits dessus. Une information ponctuelle,
vérifiée en jeu, ne pose pas de problème. Indiquez la source dans la colonne `source` ou
`raison` (« vu en jeu »…).

## Les fichiers de données (tools/donnees/)

| fichier | contenu |
|---|---|
| `sous-etapes.csv` | sous-étapes ajoutées à la main : `quete,objectif,ordre,texte,x,y,lieu,source` |
| `requis-manuels.csv` | prérequis absents des données du jeu : `quete,requis,raison` (numéros de quêtes ; `a\|b` = l'une ou l'autre) |
| `hors-aventure.csv` | quêtes à sortir de Mon aventure : `quete,raison` |
| `optionnelles.csv` | quêtes optionnelles ajoutées (`oui`) ou retirées (`non`) à la main : `quete,optionnelle,raison` |
| `donjons-manuels.csv` | objectifs qui se font dans un donjon sans que leur texte le dise : `quete,objectif,donjon,raison` |
| `guides.csv` | dans quel guide va chaque succès ou catégorie de quêtes |
| `objets-manuels.csv` | objets à prévoir qu'une étape demande sans que les données du jeu les nomment : `quete,objectif,objet,quantite,raison` |
| `objectifs-retires.csv` | objectifs des données du jeu à retirer : `quete,objectif,raison` |

Le format de chaque fichier est détaillé dans [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md).

## Proposer une modification (pull request)

1. Forkez le dépôt et modifiez le CSV ou le code.
2. Reconstruisez les données pour vérifier : `cd tools/donnees && python3 telecharger.py && python3 build.py`.
   La construction signale les lignes qu'elle ne comprend pas (« SOUS-ÉTAPES ligne n : … »,
   « À VÉRIFIER : … »).
3. Lancez Karl : `npm install && npm start`.
4. Ouvrez la pull request en décrivant ce que vous avez changé et d'où vient l'information.

En contribuant, vous acceptez que votre contribution soit publiée sous les mêmes licences
(MIT-0 pour le code, CC0 pour les données).
