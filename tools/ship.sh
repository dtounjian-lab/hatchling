#!/bin/sh
# Push `next` and put it on staging, then look whether it is really there. Never the live game.  sh tools/ship.sh
R=/Users/devontounjian/Sites/turtle_game
test "$(git -C $R branch --show-current)" = next || { echo "not on next"; exit 1; }
test -z "$(git -C $R status --porcelain -- src public index.html worker)" || { echo "something is not committed"; git -C $R status --short; exit 1; }
git -C $R push -q origin next || exit 1
npm --prefix $R run build 2>&1 | grep -i "built in\|error"
npx --yes wrangler@latest deploy -c $R/wrangler.next.jsonc --name hatchling-next --cwd $R 2>&1 | grep -i "version id\|error"
U=https://hatchling-next.my-labs.workers.dev; sleep 4
for p in / /room/health /.wrangler/cache/wrangler-account.json /wrangler.jsonc /PROGRESS.md /src/main.js; do echo "$p $(curl -s -o /dev/null -w '%{http_code}' $U$p)"; done
echo "staging $(curl -s $U/ | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1), here $(grep -o 'index-[A-Za-z0-9_-]*\.js' $R/dist/index.html | head -1), live $(curl -s https://hatchling.my-labs.workers.dev/ | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1) (must stay index-fZxJQt2t.js)"
