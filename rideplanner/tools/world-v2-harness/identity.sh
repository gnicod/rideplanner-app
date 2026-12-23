#!/usr/bin/env bash
# World v2 identity check (the E-track gate: a refactor must not change one byte of the deterministic harness).
#
#   identity.sh <tag>            run the identity set on a tree and keep the outputs as <tag>
#   identity.sh <tagA> <tagB>    diff two tags with only the wall-clock fields masked
#
# The set (HARNESS_DET=0.17, --tier high, one route per process): run.mjs nice:1, nice:3.5, annecy:4.8, alpe:9, nice:3.5 with
# &w3dlookahead=off, ride.mjs nice:0.5-3 at 35 km/h, nice:0.5-2 at 200 W, and nice:0.5-4 at 45 km/h from a cold start with every
# tile 70 s late (4 holds, 4 give-ups: the hold path). About 15 min on a quiet box.
#
# Environment:
#   WV2_BUNDLE_DIR  required: the harness bundle's cache dir under node_modules/.cache. Worktrees share node_modules through a
#                   symlink, so two jobs on one name overwrite each other's bundle: give every tree its own name
#   IDENT_TREE      the rideplanner directory to run (default: the one this script lives in). Run the base and the change from two
#                   worktrees, each with its own WV2_BUNDLE_DIR
#   IDENT_OUT       where the outputs go (default ${TMPDIR:-/tmp}/world-v2-identity); <case>_<tag>.txt / .json, diff_<case>_<a>_<b>.txt
#   IDENT_CACHE     the tile cache (default ~/.cache/rideplanner-tiles; the DEM is <cache>/world-v2-dem)
#   IDENT_ONLY      run only these cases, space separated (e.g. "ride_kph ride_pw"); the diff skips cases missing on either side
#   IDENT_SEARCH    appended to every case's --search (E5: '&w3dstream=fixed' proves the old budget path against a base tree)
#
# The box is the prod node: wait for a 1-min load under 3 and no other harness or playwright run before starting.
# Masked as wall clock: `route X: N s`, settle, piece, buf, heapMB and r0 p50/p95 columns, the bundle line, `(N sim s, N s
# real)`, stream tick max, the frame callback line, and ride.mjs's camera pose hash (the race TV camera's takes start on async
# IO, so that hash moves on unchanged code; the `rider` hash beside it and the per-km rows are the gate), and ride.mjs's count of
# all cells live at the end (`live 9/N`: the R1 cells the idle ring built by then, 57-62 on unchanged code at 200 W; E2 2026-10-18).
# Two more fields move between two runs of unchanged code (E3 base against base, masked since E4 2026-10-18): ride_pw's
# `queue end N max N` (the deepest build queue, 15 or 18) and ride_hold's per-km `cam` triple (the race TV take at km 2).
# ride_kph has the same two-state queue (E8a and E7a-2, base against base, 2026-10-19): `queue end 0 max 18` comes with
# the pose line's `rider 20e054dc`, `max 19` with `rider d9edc8d2`. Both are masked for ride_kph only; its per-km rows
# (s, v, grade, heading, rider position and rotation) stay the gate.
set -u
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TREE=${IDENT_TREE:-$(cd "$HERE/../.." && pwd)}
OUT=${IDENT_OUT:-${TMPDIR:-/tmp}/world-v2-identity}
C=${IDENT_CACHE:-$HOME/.cache/rideplanner-tiles}
CASES="nice_1 nice_3_5 annecy_4_8 alpe_9 nice_3_5_off ride_kph ride_pw ride_hold"
mkdir -p "$OUT"

mask() { # mask <file> <case>
  local c=${2:-}
  sed -E -e 's/route ([a-z]+): [0-9.]+ s/route \1: T s/' \
    -e 's/settle [0-9]+ ms/settle T ms/; s/settle [0-9]+$/settle T/' \
    -e 's/piece [0-9.]+ ms/piece T ms/; s/buf [0-9]+ MB/buf T MB/' \
    -e 's/bundle -?[0-9.]+ s( \(cached\))?, inline, total [0-9.]+ s/bundle T/' \
    -e 's/r0 p50\/p95 [0-9.]+\/[0-9.]+/r0 p50\/p95 T/' \
    -e 's/\(([0-9.]+) sim s, [0-9]+ s real\)/(\1 sim s, T real)/' \
    -e 's/frame callback p95 [0-9.]+ ms max [0-9.]+ ms, frames over 22 ms [0-9]+/frame T/' \
    -e 's/stream tick max [0-9.]+ ms/stream tick max T/' \
    -e 's/frames hash [0-9a-f]+ rider/frames hash T rider/' \
    -e 's/(queue end [0-9]+ max [0-9]+, live [0-9]+)\/[0-9]+$/\1\/T/' "$1" |
    case $c in
      ride_pw) sed -E 's/queue end [0-9]+ max [0-9]+,/queue end T max T,/' ;;
      ride_kph) sed -E -e 's/queue end [0-9]+ max [0-9]+,/queue end T max T,/' -e 's/(frames hash T) rider [0-9a-f]+$/\1 rider T/' ;;
      ride_hold) sed -E 's/^(  km [0-9.]+: .* rot [^ ]+) cam [^ ]+$/\1 cam T/' ;;
      *) cat ;;
    esac |
    awk -F'|' -v OFS='|' 'NF >= 19 && $1 !~ /^route / { $18 = " HEAP "; $19 = " R0T " } { print }'
}

if [ $# -eq 2 ]; then
  bad=0
  for f in $CASES; do
    a=$OUT/${f}_$1.txt; b=$OUT/${f}_$2.txt
    [ -f "$a" ] && [ -f "$b" ] || { echo "$f: missing"; continue; }
    d=$OUT/diff_${f}_$1_$2.txt
    if diff <(mask "$a" "$f") <(mask "$b" "$f") > "$d"; then echo "$f: identical (masked)"; else echo "$f: DIFF $(wc -l < "$d") lines ($d)"; bad=1; fi
    if cmp -s "$a" "$b"; then echo "  $f: raw byte-identical"; fi
  done
  exit $bad
fi
[ $# -eq 1 ] || { sed -n '2,6p' "$0"; exit 2; }
[ -n "${WV2_BUNDLE_DIR:-}" ] || { echo "identity.sh: set WV2_BUNDLE_DIR to a name of this tree's own (shared node_modules)" >&2; exit 2; }
TAG=$1
export HARNESS_DET=0.17 WV2_BUNDLE_DIR
want() { [ -z "${IDENT_ONLY:-}" ] || case " $IDENT_ONLY " in *" $1 "*) return 0 ;; *) return 1 ;; esac }
run() { # run <case> <script> <args...>
  local n=$1 s=$2; shift 2
  want "$n" || return 0
  if [ -n "${IDENT_SEARCH:-}" ]; then # fold IDENT_SEARCH into the case's own --search (the scripts read the first one)
    local a=() hit=0
    while [ $# -gt 0 ]; do
      if [ "$1" = --search ]; then a+=(--search "$2$IDENT_SEARCH"); hit=1; shift 2; else a+=("$1"); shift; fi
    done
    [ $hit = 1 ] || a+=(--search "$IDENT_SEARCH")
    set -- "${a[@]}"
  fi
  (cd "$TREE" && nice -n 10 node --expose-gc "tools/world-v2-harness/$s" "$@" --tier high --cache "$C" --dem "$C/world-v2-dem" --json "$OUT/${n}_$TAG.json") > "$OUT/${n}_$TAG.txt" 2>&1
  echo "$n done $(date -u +%T)" >> "$OUT/progress_$TAG.log"
}
for r in nice:1 nice:3.5 annecy:4.8 alpe:9; do run "${r//[:.]/_}" run.mjs "$r" --jobs 1 --inline; done
run nice_3_5_off run.mjs nice:3.5 --jobs 1 --inline --search '&w3dlookahead=off'
run ride_kph ride.mjs nice:0.5-3 --kph 35
run ride_pw ride.mjs nice:0.5-2 --power 200
# The holds: every tile 70 s late from a cold start, so the ride holds at four cell edges and gives up on each after 90 s (E2)
run ride_hold ride.mjs nice:0.5-4 --kph 45 --cold --netdelay 70000 --search '&w3dnetall=1'
echo "all done $(date -u +%T)" >> "$OUT/progress_$TAG.log"
