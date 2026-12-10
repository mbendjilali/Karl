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
python3 build.py            # écrit src/data/quetes-fr.json
```

## Publier une version

Monter `version` dans `package.json` et pousser sur `main` : GitHub Actions construit
l'installateur et le publie dans Releases (tag `vX.Y.Z` créé automatiquement).
Un push sans changement de version ne publie rien.
