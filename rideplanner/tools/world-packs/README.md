# Regional World v2 packs

The browser and API use [Terrae's PMTiles module](https://github.com/gnicod/terrae/blob/v0.4.0/pmtiles.ts) for the catalog, tile format and cross-tile references. The browser also uses its range reader and verified downloads. This project owns pack generation, local file access, server-side spatial queries and the IndexedDB store.


RidePlanner uses one PMTiles v3 file per region. Its custom payload holds cycling roads, OSM junction IDs, roadside objects and marked crossings at zoom 13, plus distant landmark points at zoom 10. Only tiles fully covered by the source data on land are authoritative. Roads that span several tiles keep their complete geometry in one tile and use references within that file.

Free Ride and the live World v2 renderer use the same source order.

1. An installed pack in IndexedDB on this device.
2. A matching published pack over HTTP range requests.
3. The API reads its mounted PMTiles and falls back to cached Overpass.

An empty covered tile is a valid result. A missing tile, failed request or broken reference lets the next source try. Previously baked cells still take precedence in the renderer. The backend uses the same packs for arbitrary boxes, planned-ride corridors and calls from the bake worker. It returns the whole query to Overpass if any required tile is missing. The response header `X-OSM-Source` reports `pmtiles` or `overpass`. Terrain, specialist ground grids and weather keep their own sources.

The **Free ride → Regional downloads** controls let a signed-in rider save, update, cancel or remove a region. A downloaded file replaces its predecessor after length and SHA-256 verification. Local data is public geographic data shared across accounts in that browser profile. Clearing site data or browser storage pressure can remove it.

These are road and detail packs. [OpenFreeMap](https://openfreemap.org/) provides the base vector layers online. [Mapterhorn](https://mapterhorn.com/data-access/) provides elevation, with the original Terrarium and high-resolution services as fallbacks. Each native 512-pixel Mapterhorn tile at zoom z−1 supplies four 256-pixel tiles at zoom z. Free Ride still requires a connected account and a network connection for the surrounding world.

## Build off the application server

Use Python 3.11 or later, Node 24, curl and the frontend dependencies. From the rideplanner directory run

```sh
npm ci
python3 -m venv .world-work/venv
. .world-work/venv/bin/activate
python3 -m pip install -r tools/world-packs/requirements.txt
npm run world:starter -- .world-work/packs
npm run world:verify -- .world-work/packs
```

The starter script downloads three [Geofabrik](https://download.geofabrik.de/) extracts and their boundary polygons in sequence. It builds small areas around Bédoin, Barcelona and Prato allo Stelvio. Each is a subset of its region. A small pack may contain no complete zoom 10 tile. Provide several GiB of temporary disk for the extracts, location index, SQLite staging and archive writer.

## Country builds

The country collector needs a C++17 compiler and development headers for libosmium, protozero and zlib. On Debian these are `g++ libosmium2-dev libprotozero-dev zlib1g-dev`. Use the same Python environment and Node dependencies as above. The parity test works offline on a synthetic fixture.

```sh
python3 -B tools/world-packs/test_country.py
npm run world:country -- france guadeloupe guyane martinique mayotte reunion \
  spain canary-islands italy --download --out .world-work/countries
npm run world:verify -- .world-work/countries
```

The command downloads one Geofabrik extract and its polygon at a time. To reuse a saved snapshot, replace `--download` with `--input DIRECTORY` containing matching pairs such as `france.osm.pbf` and `france.poly`. Each argument is independent. The French overseas departments and Canaries need separate extracts. Use the same date for adjacent extracts.

The collector reads each sorted snapshot three times. It indexes only referenced nodes, joins their coordinates, then writes ways into compressed groups of tiles. The final encoder uses the same API reducers as the small builder. Allow space for the largest input, staging files, the catalog and any previous versions. `--jobs 1` reduces peak memory during encoding. Large catalogs use up to three verification workers by default. Set `WORLD_VERIFY_JOBS=1` to verify sequentially. Run one catalog writer at a time.

Downloads are geographic sectors, with separate islands and overseas areas. Boundaries follow zoom 10 tiles and do not trace administrative borders. A way spanning two regions has a complete copy on both sides. The initial builds skip partial tiles at the edge of a source polygon. Complete the boundary pass below to avoid falling back to the API there.

### Audit and repair a full country catalog

Run this after the individual country builds and before publishing the 22 packs. The first pass finds missing zoom 13 detail and zoom 10 landmark tiles using both extract polygons and independent country outlines. It checks each region separately, including tiles available only in another download. The second pass fills missing tiles from matching snapshots. It preserves existing compressed payloads, including earlier repairs.

Use [Natural Earth Admin 0 Countries](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip) and [Natural Earth Land](https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip) at 1:10m for the independent outline and land checks. Use [Geofabrik](https://download.geofabrik.de/) for road and landmark data. In a dedicated directory, keep a matching NAME.poly and NAME.osm.pbf for each source listed in edge-sources.txt. Use the final path component as NAME. For example, europe/germany/saarland becomes saarland.poly and saarland.osm.pbf. Verify each download against the provider checksum and use a single date across the collection.

```sh
python3 -m pip install -r tools/world-packs/requirements-edges.txt
python3 -B tools/world-packs/test_edges.py
python3 -B tools/world-packs/edges.py .world-work/countries .world-work/input \
  .world-work/ne_10m_admin_0_countries.zip --apply \
  --land .world-work/ne_10m_land.zip --extracts .world-work/input
python3 -B tools/world-packs/edges.py .world-work/countries .world-work/input \
  .world-work/ne_10m_admin_0_countries.zip
npm run world:verify -- .world-work/countries
```

Audit mode exits unsuccessfully if gaps remain. Repair mode rejects missing extracts and uncovered land in a candidate tile. It deduplicates OSM IDs by tile and object type, then writes self-contained additions. A checked empty tile prevents unnecessary fallback over open water. The outlines are approximate and the audit checks coverage, not the completeness of OSM mapping. A changed coastline or extract boundary may require another neighbouring source. Keep attribution and source dates current in SOURCES.txt.

## Custom regions

To build or replace one region, supply a complete OSM extract and its matching .poly file. The four bounds are west, south, east and north in degrees.

```sh
npm run world:pack -- cataluna.osm.pbf --poly cataluna.poly \
  --id barcelona --name Barcelona --bounds 2.01 41.30 2.29 41.52 \
  --out .world-work/packs --budget-mib 5120
npm run world:verify -- .world-work/packs
```

Without a polygon the specified bounds assert full coverage. Use this only for an extract known to contain the entire box. For international borders, merge complete source extracts first or leave edge tiles to the API. Split at the antimeridian. Run one writer per catalog at a time.

The builder reuses the POI import filters and API reducers. The verifier checks the file size and digest, walks the archive directories and resolves the references using the browser decoder. The default 5 GiB budget counts files in the active catalog only. It excludes staging files, previous versions, and the space reserved for other workloads. Check actual disk headroom before publishing. Prefer small regions for mobile downloads because verification reads the whole downloaded file into memory.

## Serve and update

For connected Compose set `WORLD_PACKS_DIR` to the verified directory on the host. Both nginx and the API mount it read-only. This keeps one copy outside the container images. The default directory is `rideplanner/public/world-packs`. Local Vite and Nest development also read this directory when launched from the frontend and backend package directories respectively.

To install a verified catalog for local development, run the following from the frontend directory. Use a fresh output directory for each build.

```sh
mkdir -p public/world-packs
cp .world-work/packs/*.pmtiles public/world-packs/
cp .world-work/packs/manifest.json public/world-packs/manifest.next
mv public/world-packs/manifest.next public/world-packs/manifest.json
npm run world:verify
```

The API reads the filesystem directory specified by `WORLD_PACKS_DIR` in its own environment. The catalog refreshes once per minute. Set `WORLD_PACKS_DIR=off` or `WORLD_LOCAL_OSM=off` on the API to force the Overpass path. `VITE_WORLD_PACKS_URL=off` only disables browser pack access.

World v2 no longer queries the PostGIS World tables. The weekly POI import skips them by default. `WORLD_IMPORT=1` on that job is for legacy deployments. Keep the existing tables for rollback until the new readers have been checked. PostgreSQL still stores application data, place search and the Overpass cache.

For hosting, mount the same read-only directory in nginx at `/usr/share/nginx/html/world-packs` or set `VITE_WORLD_PACKS_URL` to an HTTPS manifest. Publish immutable archives alongside the manifest. Upload the changed archive first, verify an HTTP range request returns 206 and the correct Content-Range, then atomically replace the manifest. Retain the previous manifest and files for rollback until older clients have refreshed. Retire obsolete files separately. The source export excludes generated geographic datasets.

Serve PMTiles without HTTP recompression or rewriting missing files to HTML. Cross-origin hosts need CORS for the app origin and byte-range requests. The browser requests one full archive only when the rider chooses to download it. Self-hosted files are public and use ordinary hosting bandwidth.

| Build variable | Default | Effect |
| --- | --- | --- |
| `VITE_WORLD_PACKS_URL` | `/world-packs/manifest.json` | Set to `off` to bypass packs. Missing catalogs fall back to the API. |
| `VITE_MAPTERHORN_URL` | `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp` | Set to `off` for the previous terrain sources. An existing `VITE_TERRAIN_URL` override takes precedence unless Mapterhorn is explicitly configured. |
| `VITE_TILEJSON_URL` | OpenFreeMap | Use another compatible OpenMapTiles source. |

Use `WORLD_PACKS_URL` and `MAPTERHORN_URL` for connected Compose. The hosted build accepts the two corresponding VITE variables. Provider tiles are streamed directly, outside the archives.

Retain [OpenStreetMap attribution and ODbL terms](https://www.openstreetmap.org/copyright) for derived archives, together with [Mapterhorn source credits](https://mapterhorn.com/attribution/) and the existing OpenFreeMap credits.

## Rebuild the synthetic test fixture

```sh
npm run world:pack -- tools/world-packs/fixtures/sample.osm \
  --id test --name Synthetic --bounds 0 0 .36 .36 --out .world-work/sample
npm run world:verify -- .world-work/sample
cp .world-work/sample/test-*.pmtiles tools/world-packs/fixtures/sample.pmtiles
npm run test:tools -- --maxWorkers=2
```

### Stelvio border tiles

The Italian extract clips the upper SS38 near Switzerland. For a targeted repair of an older catalog, use a complete cross-border extract to fill the six zoom 13 tiles at x 4332–4334 and y 2895–2896. The command keeps existing payloads and references intact and writes a new content-addressed Nord-Ovest archive only when coverage is missing. Keep the old file available for clients holding the previous manifest.

From the app directory with the pack environment active, fetch the buffered area once during generation. The following Overpass query includes the nodes of ways extending outside the box. Check that the response is complete and contains no error remarks before using it. A complete local OSM extract covering the same area also works.

```sh
curl -fsSL --data-urlencode 'data=[out:xml][timeout:100];(node(46.512,10.35,46.604,10.52);way(46.512,10.35,46.604,10.52););(._;>;);out body qt;' \
  https://overpass-api.de/api/interpreter -o .world-work/stelvio.osm
python3 -B tools/world-packs/stelvio.py .world-work/stelvio.osm public/world-packs
npm run world:verify -- public/world-packs
```

Record the supplemental OSM snapshot date in SOURCES.txt when publishing. Verify that 13/4334/2896 serves SS38 from the pack with network fallback disabled.
