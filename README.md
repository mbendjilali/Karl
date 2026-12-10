# Karl

Overlay Windows pour Dofus : ton guide [Duffus](https://duffus.fr) par-dessus le jeu,
avec les quêtes de Dofus pour les Noobs condensées dans un panneau au style Duffus.

**Télécharger :** dernière version dans [Releases](../../releases/latest) → `Karl-Setup-x.y.z.exe`.
Karl se met ensuite à jour tout seul.

Mode d'emploi : [LISEZMOI.txt](LISEZMOI.txt).

Karl est un outil indépendant, sans lien avec Duffus, Dofus pour les Noobs ou Ankama.
Il affiche leurs pages telles qu'elles sont servies, sans en copier le contenu.
Les guides sont leur travail : si Karl t'est utile, soutiens-les —
[Dofus pour les Noobs sur Ko-fi](https://ko-fi.com/dofuspourlesnoobs) ·
[Duffus sur Tipeee](https://fr.tipeee.com/duff-alexis).

## Publier une version

Monter `version` dans `package.json` et pousser sur `main` : GitHub Actions construit
l'installateur et le publie dans Releases (tag `vX.Y.Z` créé automatiquement) ;
les Karl installés le récupèrent. Un push sans changement de version ne publie rien.
