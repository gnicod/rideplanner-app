#!/usr/bin/env bash
# The 3D world's OSM data (roads, extras, crossings): pre-filtered extracts in, osm_roads /
# osm_extras / osm_crossings / osm_world_meta out. Called by import.sh once per run with the
# per-region world files; has its own sanity check and swap, so a failure here does not hold
# the places back and a places failure does not hold this back.
#   world-import.sh <extract>-world.osm.pbf... (env: DATABASE_URL, WORKDIR, HERE, EXTRACTS)
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
WORKDIR="${WORKDIR:-/work}"
HERE="${HERE:-$(cd "$(dirname "$0")" && pwd)}"
MIN_ROW_RATIO="${MIN_ROW_RATIO:-0.8}"
FORCE="${FORCE:-0}"
export PGOPTIONS="${PGOPTIONS:--c client_min_messages=warning}"

log() { echo "[poi-import] $(date -u +%FT%TZ) world: $*"; }
psql_db() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

cd "$WORKDIR"
started=$(date +%s)

# France and Spain overlap along the border: merge keeps each object once
osmium merge "$@" -O -o world-merged.osm.pbf
rm -f "$@"
log "merged $(du -m world-merged.osm.pbf | cut -f1) MB"

# Every way gets the position of each of its nodes (the node ids stay): one OPL line is then
# a whole road. Location index on disk (sparse file), not in RAM
rm -f world-nodes.idx
rm -rf world-out
mkdir world-out
osmium add-locations-to-ways world-merged.osm.pbf -i "sparse_file_array,$WORKDIR/world-nodes.idx" -f pbf -o - \
  | osmium cat -F pbf -f opl,locations_on_ways=true -o - \
  | python3 "$HERE/world-convert.py" convert world-out
rm -f world-merged.osm.pbf world-nodes.idx
log "converted: $(du -m world-out/roads.tsv | cut -f1) MB roads, $(du -m world-out/extras.tsv | cut -f1) MB extras, $(du -k world-out/crossings.tsv | cut -f1) KB crossings"

psql_db -f "$HERE/sql/world-staging.sql"
psql_db -c "\\copy osm_roads_staging FROM 'world-out/roads.tsv'"
rm -f world-out/roads.tsv
psql_db -c "\\copy osm_extras_staging FROM 'world-out/extras.tsv'"
rm -f world-out/extras.tsv
psql_db -c "\\copy osm_crossings_staging FROM 'world-out/crossings.tsv'"
rm -rf world-out
psql_db -c "\\copy osm_world_coverage_raw FROM 'coverage.tsv'"
log "loaded, indexing"
psql_db -v extracts="$EXTRACTS" -f "$HERE/sql/world-finish.sql"

read -r new_roads new_extras new_crossings < <(psql_db -At -F ' ' -c 'SELECT roads, extras, crossings FROM osm_world_meta_staging')
log "staging rows: roads $new_roads, extras $new_extras, crossings $new_crossings"
drop_staging() { psql_db -c 'DROP TABLE IF EXISTS osm_roads_staging, osm_extras_staging, osm_crossings_staging, osm_world_meta_staging'; }
if [ "$new_roads" -eq 0 ]; then
  log "ERROR: no roads imported, keeping the live tables"
  drop_staging
  exit 1
fi
if [ "$FORCE" != "1" ] && [ "$(psql_db -At -c "SELECT to_regclass('osm_world_meta') IS NOT NULL")" = "t" ]; then
  read -r old_roads old_extras old_crossings < <(psql_db -At -F ' ' -c 'SELECT COALESCE(roads, 0), COALESCE(extras, 0), COALESCE(crossings, 0) FROM (SELECT 1) one LEFT JOIN osm_world_meta ON true')
  for pair in "roads $new_roads $old_roads" "extras $new_extras $old_extras" "crossings $new_crossings $old_crossings"; do
    read -r what n o <<< "$pair"
    if [ "$o" -gt 0 ] && awk -v n="$n" -v o="$o" -v r="$MIN_ROW_RATIO" 'BEGIN { exit !(n < o * r) }'; then
      log "ERROR: $what $n is under $MIN_ROW_RATIO x the live $o, keeping the live tables (FORCE=1 to override)"
      drop_staging
      exit 1
    fi
  done
fi

psql_db -f "$HERE/sql/world-swap.sql"
psql_db -At -F ' ' -c "SELECT t || ' rows=' || n || ' total_mb=' || round(pg_total_relation_size(t) / 1048576.0, 1) FROM (VALUES ('osm_roads', (SELECT count(*) FROM osm_roads)), ('osm_extras', (SELECT count(*) FROM osm_extras)), ('osm_crossings', (SELECT count(*) FROM osm_crossings))) v(t, n)"
log "done in $(( $(date +%s) - started )) s"
