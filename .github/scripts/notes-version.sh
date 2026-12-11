#!/usr/bin/env bash
# Titre et notes d'une release, tirés des commits depuis la release précédente.
# Usage : notes-version.sh VERSION [COMMIT]   (COMMIT : par défaut HEAD)
# Écrit le titre dans titre.txt et les notes dans notes.md.
#   titre : sujet du commit de version (« Karl 1.4.10 : 778 sous-étapes ajoutées »), sinon « Karl VERSION »
#   notes : chaque commit depuis la release précédente, le plus ancien d'abord, en titre avec son texte ;
#           les commits de version eux-mêmes et les mentions de co-auteur ou de session sont retirés.
set -euo pipefail
VERSION="$1"; COMMIT="${2:-HEAD}"
PREC=$(git tag --merged "$COMMIT" --sort=-v:refname --list 'v*' | grep -vx "v$VERSION" | head -1 || true)
PLAGE="${PREC:+$PREC..}$COMMIT"
VERSION_RE='^Karl [0-9]+\.[0-9]+\.[0-9]+'

TITRE=$(git log --format=%s --no-merges "$PLAGE" | grep -m1 -E "^Karl ${VERSION//./\\.}( |$)" || true)
echo "${TITRE:-Karl $VERSION}" > titre.txt

texte() {   # corps du commit sans les lignes de mention (Co-Authored-By, Claude-Session, Signed-off-by)
  git log -1 --format=%b "$1" | grep -v -i -E '^(co-authored-by|claude-session|signed-off-by):' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'
}
: > notes.md
for c in $(git log --reverse --no-merges --format=%H "$PLAGE"); do
  sujet=$(git log -1 --format=%s "$c")
  if [[ "$sujet" =~ $VERSION_RE ]]; then
    # commit de version : son texte éventuel rejoint les notes, sans titre
    corps=$(texte "$c"); [ -n "$corps" ] && printf '%s\n\n' "$corps" >> notes.md
    continue
  fi
  printf '### %s\n\n' "$sujet" >> notes.md
  corps=$(texte "$c"); [ -n "$corps" ] && printf '%s\n\n' "$corps" >> notes.md
done
# rien d'autre que le commit de version : le résumé de son titre tient lieu de notes
if [ ! -s notes.md ]; then
  resume=$(sed -E "s/^Karl [0-9.]+ ?:? ?//" titre.txt)
  echo "${resume:-Karl $VERSION}" > notes.md
fi
[ -n "$PREC" ] && printf '**Depuis %s** : https://github.com/%s/compare/%s...v%s\n' "$PREC" "${GITHUB_REPOSITORY:-mbendjilali/karl}" "$PREC" "$VERSION" >> notes.md
