#!/usr/bin/env bash
# Build the regions around Free Ride's three starting points, one at a time.
set -euo pipefail
out=${1:-public/world-packs}
mkdir -p .world-work
work=$(mktemp -d .world-work/starter.XXXXXXXX)
trap 'rm -r -- "$work"' EXIT

build_region() {
  local source=$1
  shift
  local base="https://download.geofabrik.de/europe/$source"
  curl -fsSL --retry 3 "$base.poly" -o "$work/region.poly"
  curl -fsSL --retry 3 "$base-latest.osm.pbf" -o "$work/region.osm.pbf"
  python3 -B tools/world-packs/build.py "$work/region.osm.pbf" --poly "$work/region.poly" --out "$out" "$@"
}
build_region france/provence-alpes-cote-d-azur --bounds 5.02 43.99 5.53 44.37 --name 'Mont Ventoux' --id ventoux
build_region spain/cataluna --bounds 2.01 41.30 2.29 41.52 --name Barcelona --id barcelona
build_region italy/nord-est --bounds 10.37 46.47 10.89 46.77 --name 'Prato allo Stelvio' --id stelvio
