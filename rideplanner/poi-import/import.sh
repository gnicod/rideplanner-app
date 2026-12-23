#!/usr/bin/env bash
# Weekly import of OpenStreetMap places (water, food, bike, rest, passes, viewpoints) and
# cols (mountain passes + named road saddles) for France, Spain and the Canaries into the
# osm_pois table the backend searches first.
#
# Steps: download each Geofabrik extract (md5 checked) -> osmium tags-filter (only the tags
# the POI categories use, plus the roads) -> split into places and roads -> merge -> osmium
# export (nodes + way/area centroids, pg COPY format) -> roads near a pass or saddle ->
# load into osm_pois_staging -> sanity checks -> atomic rename swap.
#
# The same extracts also feed the 3D world (world-import.sh: osm_roads, osm_extras,
# osm_crossings): one more output of the same tags-filter pass, its own sanity check and swap,
# run BEFORE the places so a places failure leaves the world's tables fresh.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
REGIONS="${REGIONS:-europe/france europe/spain africa/canary-islands}"
GEOFABRIK_URL="${GEOFABRIK_URL:-https://download.geofabrik.de}"
WORKDIR="${WORKDIR:-/work}"
HERE="$(cd "$(dirname "$0")" && pwd)"
# Refuse to swap in a table with fewer rows than this share of the live one (a truncated
# or broken extract), in total or in any category with 100+ live rows. FORCE=1 skips it
MIN_ROW_RATIO="${MIN_ROW_RATIO:-0.8}"
FORCE="${FORCE:-0}"
# Local testing: reuse <name>-latest.osm.pbf already in WORKDIR instead of downloading
SKIP_DOWNLOAD="${SKIP_DOWNLOAD:-0}"
KEEP_DOWNLOADS="${KEEP_DOWNLOADS:-0}"
USER_AGENT="${USER_AGENT:-RidePlanner-poi-import/1.0 (+https://rideplanner.app)}"
# 0 skips the 3D world's roads, extras and crossings (world-import.sh)
WORLD_IMPORT="${WORLD_IMPORT:-1}"

# Tags kept by osmium, one filter per POI category. Source of truth:
#   backend/src/shared/constants/poi-categories.ts (Overpass queries) and
#   backend/src/pois/poi-classifier.ts (category + kind). danger and firstaid have queries
#   but the classifier drops them, so they are not imported. Keep in sync with sql/load.sql
# natural=saddle feeds the 'col' category (backend/src/cols), only when named and next to
# a road (see ROAD_FILTER and sql/load.sql); the POI search never asks for it
FILTERS=(
  'nwr/amenity=drinking_water,water_point,toilets,fountain'
  'nwr/amenity=bicycle_repair_station,bicycle_parking,bicycle_rental'
  'nwr/amenity=cafe,shelter'
  'nwr/shop=bakery,supermarket,convenience,bicycle'
  'nwr/mountain_pass=yes'
  'nwr/tourism=viewpoint'
  'n/natural=saddle'
)
# Roads a car or a road bike uses: a named saddle within 50 m (sql/load.sql) of
# one of these is a col worth listing, a pass near one ranks first. No tracks or paths
ROAD_FILTER='w/highway=trunk,primary,secondary,tertiary,unclassified,residential,living_street,cycleway'

# The 3D world's selectors (world-config.json, same as the Overpass queries): highways, extras
# tags, crossings. world-convert.py prints them as osmium expressions
mapfile -t WORLD_FILTERS < <(python3 "$HERE/world-convert.py" filters)

export PGOPTIONS="${PGOPTIONS:--c client_min_messages=warning}"

log() { echo "[poi-import] $(date -u +%FT%TZ) $*"; }
psql_db() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
fetch() { curl -fsSL --retry 3 --retry-delay 30 -A "$USER_AGENT" -o "$2" "$1"; }

mkdir -p "$WORKDIR"
cd "$WORKDIR"
started=$(date +%s)

filtered=()
roads=()
world=()
extract_pairs=()
: > coverage.tsv

for region in $REGIONS; do
  name="${region##*/}"
  pbf="$name-latest.osm.pbf"
  if [ "$SKIP_DOWNLOAD" = "1" ] && [ -f "$pbf" ]; then
    log "$name: reusing $pbf"
  else
    # Geofabrik rotates the extract daily; fetching the .md5 after a download that straddled the
    # rotation gives a mismatch (every weekly run from 2026-09 failed this way). Fetch the md5
    # first, then the pbf, and retry the pair when they still disagree
    ok=0
    for attempt in 1 2 3; do
      log "$name: downloading $GEOFABRIK_URL/$region-latest.osm.pbf (attempt $attempt)"
      fetch "$GEOFABRIK_URL/$region-latest.osm.pbf.md5" "$pbf.md5"
      fetch "$GEOFABRIK_URL/$region-latest.osm.pbf" "$pbf"
      if md5sum -c "$pbf.md5"; then ok=1; break; fi
      log "$name: md5 mismatch (extract rotated during the download?), retrying in 60 s"
      rm -f "$pbf" "$pbf.md5"
      sleep 60
    done
    [ "$ok" = 1 ] || { log "$name: download failed md5 check 3 times"; exit 1; }
  fi
  # The extract's boundary: routes inside the union of these are answered locally
  [ "$SKIP_DOWNLOAD" = "1" ] && [ -f "$name.poly" ] || fetch "$GEOFABRIK_URL/$region.poly" "$name.poly"
  awk -f "$HERE/poly-to-wkt.awk" "$name.poly" | sed "s/^/$name\t/" >> coverage.tsv

  ts=$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$pbf")
  [ -n "$ts" ] || ts=$(date -u -r "$pbf" +%FT%TZ)
  extract_pairs+=("\"$name\":\"$ts\"")
  log "$name: extract from $ts ($(du -m "$pbf" | cut -f1) MB)"

  # One pass over the big extract (the slow part), then split the small result in two
  if [ "$WORLD_IMPORT" = "1" ]; then
    osmium tags-filter "$pbf" "${FILTERS[@]}" "$ROAD_FILTER" "${WORLD_FILTERS[@]}" -O -o "$name-all.osm.pbf"
  else
    osmium tags-filter "$pbf" "${FILTERS[@]}" "$ROAD_FILTER" -O -o "$name-all.osm.pbf"
  fi
  [ "$KEEP_DOWNLOADS" = "1" ] || rm -f "$pbf" "$pbf.md5"
  osmium tags-filter "$name-all.osm.pbf" "${FILTERS[@]}" -O -o "$name-filtered.osm.pbf"
  osmium tags-filter "$name-all.osm.pbf" "$ROAD_FILTER" -O -o "$name-roads.osm.pbf"
  if [ "$WORLD_IMPORT" = "1" ]; then
    osmium tags-filter "$name-all.osm.pbf" "${WORLD_FILTERS[@]}" -O -o "$name-world.osm.pbf"
    world+=("$name-world.osm.pbf")
    log "$name: $(du -m "$name-world.osm.pbf" | cut -f1) MB for the 3D world"
  fi
  rm -f "$name-all.osm.pbf"
  log "$name: filtered to $(du -k "$name-filtered.osm.pbf" | cut -f1) KB of places, $(du -m "$name-roads.osm.pbf" | cut -f1) MB of roads"
  filtered+=("$name-filtered.osm.pbf")
  roads+=("$name-roads.osm.pbf")
done

regions="{$(echo $REGIONS | tr ' ' ',')}"
extracts="{$(IFS=,; echo "${extract_pairs[*]}")}"

# The 3D world first: its own tables, sanity check and swap. A failure is reported at the end
# (the job fails, so the weekly alert fires) but the places below still get their turn
world_failed=0
if [ "$WORLD_IMPORT" = "1" ]; then
  if ! EXTRACTS="$extracts" HERE="$HERE" "$HERE/world-import.sh" "${world[@]}"; then
    log "ERROR: the 3D world import failed, keeping its live tables"
    world_failed=1
  fi
fi

# France and Spain overlap along the border: merge keeps each object once
osmium merge "${filtered[@]}" -O -o merged.osm.pbf
# The location index only holds the filtered file's nodes: a few MB on disk, not RAM
rm -f nodes.idx
osmium export merged.osm.pbf -c "$HERE/export-config.json" -f pg \
  -i "sparse_file_array,$WORKDIR/nodes.idx" -O -o pois.pg
log "exported $(wc -l < pois.pg) features"

psql_db <<'SQL'
DROP TABLE IF EXISTS osm_pois_raw;
DROP TABLE IF EXISTS osm_pois_coverage_raw;
DROP TABLE IF EXISTS osm_roads_raw;
CREATE UNLOGGED TABLE osm_pois_raw (geom geometry(Geometry, 4326), osm_type text, osm_id bigint, tags jsonb);
CREATE UNLOGGED TABLE osm_pois_coverage_raw (region text, role text, wkt text);
CREATE UNLOGGED TABLE osm_roads_raw (geom geometry(Geometry, 4326), osm_type text, osm_id bigint, tags jsonb);
SQL
psql_db -c '\copy osm_pois_raw FROM pois.pg'
psql_db -c '\copy osm_pois_coverage_raw FROM coverage.tsv'

# Roads only matter next to a named saddle (kept only near one) or a mountain pass (a
# road pass ranks before a climbers' notch on the col map): cut them to small boxes
# around those first (+-0.004 deg, ~300-450 m), so the load handles thousands of roads,
# not millions
psql_db -At -o saddle-boxes.geojson <<'SQL'
SELECT json_build_object('type', 'Feature', 'properties', json_build_object(),
  'geometry', ST_AsGeoJSON(ST_Union(ST_Expand(geom, 0.004)), 6)::json)
FROM osm_pois_raw
WHERE tags->>'mountain_pass' = 'yes'
  OR (tags->>'natural' = 'saddle' AND NULLIF(btrim(tags->>'name'), '') IS NOT NULL)
HAVING count(*) > 0
SQL
if [ -s saddle-boxes.geojson ]; then
  near=()
  for f in "${roads[@]}"; do
    base="${f%.osm.pbf}"
    # The roads with a node in a box (simple strategy: only the nodes inside), then those
    # roads again with all their nodes (getid -r), so each geometry is whole. Same result
    # as `extract -s complete_ways`, which peaks at 3.6 GB on Spain against 2.1 GB here
    osmium extract -p saddle-boxes.geojson -s simple "$f" -O -o "$base-boxed.osm.pbf"
    osmium cat -t way -f opl "$base-boxed.osm.pbf" | cut -d' ' -f1 > "$base-ids.txt"
    rm -f "$base-boxed.osm.pbf"
    [ -s "$base-ids.txt" ] || continue
    osmium getid -r "$f" -i "$base-ids.txt" -O -o "$base-near.osm.pbf"
    near+=("$base-near.osm.pbf")
  done
  : > roads.pg
  if [ "${#near[@]}" -gt 0 ]; then
    osmium merge "${near[@]}" -O -o roads-near.osm.pbf
    rm -f roads-nodes.idx
    osmium export roads-near.osm.pbf -c "$HERE/export-roads-config.json" -f pg --geometry-types=linestring \
      -i "sparse_file_array,$WORKDIR/roads-nodes.idx" -O -o roads.pg
    psql_db -c '\copy osm_roads_raw FROM roads.pg'
  fi
  log "passes + named saddles: $(psql_db -At -c "SELECT count(*) FROM osm_pois_raw WHERE tags->>'mountain_pass' = 'yes' OR (tags->>'natural' = 'saddle' AND tags ? 'name')"), roads near them: $(wc -l < roads.pg)"
else
  log "no pass or named saddle in the extracts: no 'col' rows"
fi
rm -f "${roads[@]}"

log "building osm_pois_staging (extracts $extracts)"
psql_db -v extracts="$extracts" -v regions="$regions" -f "$HERE/sql/load.sql"

new_count=$(psql_db -At -c 'SELECT row_count FROM osm_pois_meta_staging')
old_count=0
live=0
if [ "$(psql_db -At -c "SELECT to_regclass('osm_pois') IS NOT NULL")" = "t" ]; then
  live=1
  old_count=$(psql_db -At -c 'SELECT count(*) FROM osm_pois')
fi
log "staging rows: $new_count (live: $old_count)"
drop_staging() { psql_db -c 'DROP TABLE IF EXISTS osm_pois_staging, osm_pois_meta_staging'; }
if [ "$new_count" -eq 0 ]; then
  log "ERROR: no rows imported, keeping the live table"
  drop_staging
  exit 1
fi
if [ "$FORCE" != "1" ] && [ "$old_count" -gt 0 ] && \
   awk -v n="$new_count" -v o="$old_count" -v r="$MIN_ROW_RATIO" 'BEGIN { exit !(n < o * r) }'; then
  log "ERROR: $new_count rows is under $MIN_ROW_RATIO x the live $old_count, keeping the live table (FORCE=1 to override)"
  drop_staging
  exit 1
fi
# Per category too: losing all the cols (a broken road step) is only ~1% of the rows.
# A category new in this run (no live rows yet) can't shrink. Toilets count with water: a live
# table imported before toilets got their own category (dd65fd8e, 2026-09-30) holds them as
# 'water', and comparing water 75528 to 119768 refused every weekly swap from 2026-10-05 on
if [ "$FORCE" != "1" ] && [ "$live" = "1" ]; then
  shrunk=$(psql_db -At -v ratio="$MIN_ROW_RATIO" <<'SQL'
SELECT string_agg(o.category || ' ' || COALESCE(n.count, 0) || '/' || o.count, ', ')
FROM (SELECT CASE WHEN category = 'toilets' THEN 'water' ELSE category END AS category, count(*) FROM osm_pois GROUP BY 1) o
LEFT JOIN (SELECT CASE WHEN category = 'toilets' THEN 'water' ELSE category END AS category, count(*) FROM osm_pois_staging GROUP BY 1) n USING (category)
WHERE o.count >= 100 AND COALESCE(n.count, 0) < o.count * :'ratio'::numeric
SQL
)
  if [ -n "$shrunk" ]; then
    log "ERROR: categories under $MIN_ROW_RATIO x their live count (new/live): $shrunk. Keeping the live table (FORCE=1 to override)"
    drop_staging
    exit 1
  fi
fi

psql_db -f "$HERE/sql/swap.sql"
psql_db -At -F ' ' -c "SELECT 'live: rows=' || count(*), 'table_mb=' || round(pg_relation_size('osm_pois') / 1048576.0, 1), 'index_mb=' || round(pg_indexes_size('osm_pois') / 1048576.0, 1) FROM osm_pois"
psql_db -At -c "SELECT category || ' ' || count(*) FROM osm_pois GROUP BY category ORDER BY category"
log "done in $(( $(date +%s) - started )) s"
[ "$world_failed" = "0" ] || exit 1
