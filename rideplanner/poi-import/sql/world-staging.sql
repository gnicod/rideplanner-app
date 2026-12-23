-- Empty staging tables for the 3D world's OSM data (roads, extras, crossings). import.sh
-- \copy's world-convert.py's files into them, then world-finish.sql indexes them and
-- world-swap.sql puts them live. Plain (logged) tables on purpose: an UNLOGGED table
-- truncated by a crash would make osm_world_meta claim coverage over empty tables.

\set ON_ERROR_STOP on

DROP TABLE IF EXISTS osm_roads_staging, osm_extras_staging, osm_crossings_staging, osm_world_meta_staging, osm_world_coverage_raw;

-- Bikeable highways (world-config.json "highways", Overpass rules of world-roads-query.ts).
-- nodes[i] is the OSM id of the i-th vertex of geom: the client joins tiles on them
CREATE TABLE osm_roads_staging (
  way_id bigint NOT NULL,
  nodes bigint[] NOT NULL,
  tags jsonb NOT NULL,
  geom geometry(LineString, 4326) NOT NULL
);

-- Things in the landscape (world-extras-query.ts selectors). near = a NEAR selector matched
-- (kept within 250 m of a route), otherwise FAR (within 1500 m). Points and lines (closed
-- ways are rings, as Overpass `out geom` gives them)
CREATE TABLE osm_extras_staging (
  osm_type char(1) NOT NULL,
  osm_id bigint NOT NULL,
  near boolean NOT NULL,
  tags jsonb NOT NULL,
  geom geometry(Geometry, 4326) NOT NULL
);

CREATE TABLE osm_crossings_staging (
  node_id bigint NOT NULL,
  tags jsonb NOT NULL,
  geom geometry(Point, 4326) NOT NULL
);

CREATE TABLE osm_world_coverage_raw (region text, role text, wkt text);
