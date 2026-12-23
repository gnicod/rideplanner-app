#!/bin/bash
# World v2 real-tile render: ./run.sh <alpe|annecy|paris> [extra env as VAR=value ...]
#   WV2_OUT=<dir>   where PNGs and the tile cache go (default /tmp/world-v2-render)
#   WV2_KM=<km>     rider km (defaults: paris 3, alpe 9, annecy 4.8)
#   WV2_WORLD=pair  v1 then v2 at the same km in ONE browser and ONE page load pair (PNG names carry -v1 for the v1 twin)
#   WV2_PREVIEW=1   serve the minified build (vite preview of dist-e2e, rebuilt only when the sources changed) instead of the dev server:
#                   no per-module transforms on the page load. The w3ddev hooks are on in it through the URL param
#   WV2_TAG=<text>  suffix of the PNG name   WV2_PARAMS='&w3dxx=1'  extra URL params   WV2_WORLD=v1 draws v1
# Waits for load < 3 and no other Playwright run, copies the spec into e2e/tests, runs it, removes it.
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
route="${1:-paris}"
shift
for kv in "$@"; do export "$kv"; done
export WV2_ROUTE="$route"
spec="$root/e2e/tests/zz-world-v2-render.spec.ts"
cp "$here/world-v2-render.spec.ts.txt" "$spec"
trap 'rm -f "$spec"' EXIT
cd "$root/e2e" || exit 1
for i in $(seq 1 60); do
  [ "$(awk '{print ($1<3)}' /proc/loadavg)" = 1 ] && ! pgrep -fa 'playwright test' | grep -v pgrep >/dev/null && break
  sleep 20
done
[ "${WV2_PREVIEW:-}" = 1 ] && export E2E_PREVIEW=1
E2E_DPR=1 timeout ${WV2_TIMEOUT:-1500} nice -n 10 npx playwright test zz-world-v2-render --project=desktop-chromium --workers=1 2>&1 \
  | grep -E "EVAL|ELEV|CENSUS|LIGHT|INTRO|RIDE|HOOK|STATS|QLATE|FRAME|DENSITY|NOBODY|ROADFAIL|R429|✘|✓|Error" | cut -c1-200000
