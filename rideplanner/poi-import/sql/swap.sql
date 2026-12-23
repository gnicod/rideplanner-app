-- Puts osm_pois_staging live in one transaction: the backend sees either the old table
-- or the new one, never a half-loaded one. Readers only wait for the renames (ms)

\set ON_ERROR_STOP on

-- Left over by a run that died between the swap and the drop
DROP TABLE IF EXISTS osm_pois_old;

BEGIN;
-- Don't queue behind a long query forever (and block every reader behind us)
SET LOCAL lock_timeout = '30s';

CREATE TABLE IF NOT EXISTS osm_pois_meta (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  regions text[] NOT NULL,
  extracts jsonb NOT NULL,
  data_date timestamptz NOT NULL,
  row_count int NOT NULL,
  imported_at timestamptz NOT NULL,
  coverage geometry(MultiPolygon, 4326) NOT NULL
);

ALTER TABLE IF EXISTS osm_pois RENAME TO osm_pois_old;
ALTER INDEX IF EXISTS osm_pois_geom_idx RENAME TO osm_pois_old_geom_idx;
ALTER INDEX IF EXISTS osm_pois_cols_geom_idx RENAME TO osm_pois_old_cols_geom_idx;
ALTER INDEX IF EXISTS osm_pois_cols_id_idx RENAME TO osm_pois_old_cols_id_idx;
ALTER TABLE osm_pois_staging RENAME TO osm_pois;
ALTER INDEX osm_pois_staging_geom_idx RENAME TO osm_pois_geom_idx;
ALTER INDEX osm_pois_staging_cols_geom_idx RENAME TO osm_pois_cols_geom_idx;
ALTER INDEX osm_pois_staging_cols_id_idx RENAME TO osm_pois_cols_id_idx;

DELETE FROM osm_pois_meta;
INSERT INTO osm_pois_meta (id, regions, extracts, data_date, row_count, imported_at, coverage)
SELECT 1, regions, extracts, data_date, row_count, imported_at, coverage FROM osm_pois_meta_staging;
DROP TABLE osm_pois_meta_staging;
COMMIT;

DROP TABLE IF EXISTS osm_pois_old;
