-- Puts the staging tables live in one transaction: the backend sees the old tables and
-- the old coverage, or the new ones, never a mix. Readers only wait for the renames (ms).
-- Independent of swap.sql (places): a places sanity failure does not hold the roads back

\set ON_ERROR_STOP on

DROP TABLE IF EXISTS osm_roads_old, osm_extras_old, osm_crossings_old;

BEGIN;
SET LOCAL lock_timeout = '30s';

CREATE TABLE IF NOT EXISTS osm_world_meta (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  extracts jsonb NOT NULL,
  imported_at timestamptz NOT NULL,
  roads int NOT NULL,
  extras int NOT NULL,
  crossings int NOT NULL,
  coverage geometry(MultiPolygon, 4326) NOT NULL
);

ALTER TABLE IF EXISTS osm_roads RENAME TO osm_roads_old;
ALTER INDEX IF EXISTS osm_roads_pkey RENAME TO osm_roads_old_pkey;
ALTER INDEX IF EXISTS osm_roads_geom_idx RENAME TO osm_roads_old_geom_idx;
ALTER TABLE osm_roads_staging RENAME TO osm_roads;
ALTER INDEX osm_roads_staging_pkey RENAME TO osm_roads_pkey;
ALTER INDEX osm_roads_staging_geom_idx RENAME TO osm_roads_geom_idx;

ALTER TABLE IF EXISTS osm_extras RENAME TO osm_extras_old;
ALTER INDEX IF EXISTS osm_extras_pkey RENAME TO osm_extras_old_pkey;
ALTER INDEX IF EXISTS osm_extras_geom_idx RENAME TO osm_extras_old_geom_idx;
ALTER TABLE osm_extras_staging RENAME TO osm_extras;
ALTER INDEX osm_extras_staging_pkey RENAME TO osm_extras_pkey;
ALTER INDEX osm_extras_staging_geom_idx RENAME TO osm_extras_geom_idx;

ALTER TABLE IF EXISTS osm_crossings RENAME TO osm_crossings_old;
ALTER INDEX IF EXISTS osm_crossings_pkey RENAME TO osm_crossings_old_pkey;
ALTER INDEX IF EXISTS osm_crossings_geom_idx RENAME TO osm_crossings_old_geom_idx;
ALTER TABLE osm_crossings_staging RENAME TO osm_crossings;
ALTER INDEX osm_crossings_staging_pkey RENAME TO osm_crossings_pkey;
ALTER INDEX osm_crossings_staging_geom_idx RENAME TO osm_crossings_geom_idx;

DELETE FROM osm_world_meta;
INSERT INTO osm_world_meta (id, extracts, imported_at, roads, extras, crossings, coverage)
SELECT 1, extracts, imported_at, roads, extras, crossings, coverage FROM osm_world_meta_staging;
DROP TABLE osm_world_meta_staging;
COMMIT;

DROP TABLE IF EXISTS osm_roads_old, osm_extras_old, osm_crossings_old;
