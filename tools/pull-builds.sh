#!/bin/sh
# Copies each game's newest released web build into games/<slug>/play/, and its site/ folder into
# games/<slug>/site/, to commit. The site uses these when its pipeline cannot read a game's
# repository (a private one and no GAMES_TOKEN).
#
#   tools/pull-builds.sh            every game with a web build in its releases
#   tools/pull-builds.sh slot-racers papercut
#
# Needs `gh` signed in with read access to the game repositories.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

node tools/build.mjs --fetch --save-site --as-released --out "$tmp/site" > "$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
# "<slug>: web build <zip> (<tag>)" for each build that came from a release
sed -n 's/^\([a-z0-9-]*\): web build \(.*\)$/\1 \2/p' "$tmp/log" | while read -r slug build; do
  if [ $# -gt 0 ] && ! printf '%s\n' "$@" | grep -qx "$slug"; then continue; fi
  rm -rf "games/$slug/play"
  cp -R "$tmp/site/games/$slug/play" "games/$slug/play"
  echo "games/$slug/play <- $build"
done

# The link previews, from the site/ folders just copied in (needs Playwright).
node tools/cards.mjs > /dev/null && echo "games/*/card.jpg re-rendered" || echo "tools/cards.mjs failed: run it where Playwright is installed"
