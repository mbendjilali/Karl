# Karl

Overlay Windows pour Dofus : ton guide [Duffus](https://duffus.fr) par-dessus le jeu,
avec les quêtes de Dofus pour les Noobs condensées dans un panneau au style Duffus.

**Télécharger :** dernière version dans [Releases](../../releases/latest) → `Karl-Setup-x.y.z.exe`.
Karl se met ensuite à jour tout seul.

Mode d'emploi : [LISEZMOI.txt](LISEZMOI.txt).

## Publier une version

1. Monter `version` dans `package.json`.
2. `git tag vX.Y.Z && git push --tags` : GitHub Actions construit l'installateur
   et le publie dans Releases ; les Karl installés le récupèrent.
