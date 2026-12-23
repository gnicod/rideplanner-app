-- Indexes, statistics and the meta row for the staging tables. Run by import.sh with
--   -v extracts='{"france":"2026-09-27T20:21:00Z",...}'
-- Nothing here touches the live tables: world-swap.sql does that.

\set ON_ERROR_STOP on

ALTER TABLE osm_roads_staging ADD CONSTRAINT osm_roads_staging_pkey PRIMARY KEY (way_id);
CREATE INDEX osm_roads_staging_geom_idx ON osm_roads_staging USING GIST (geom);
ALTER TABLE osm_extras_staging ADD CONSTRAINT osm_extras_staging_pkey PRIMARY KEY (osm_type, osm_id);
CREATE INDEX osm_extras_staging_geom_idx ON osm_extras_staging USING GIST (geom);
ALTER TABLE osm_crossings_staging ADD CONSTRAINT osm_crossings_staging_pkey PRIMARY KEY (node_id);
CREATE INDEX osm_crossings_staging_geom_idx ON osm_crossings_staging USING GIST (geom);
ANALYZE osm_roads_staging;
ANALYZE osm_extras_staging;
ANALYZE osm_crossings_staging;

-- Coverage: union of the regions' outer rings minus their holes (the same as osm_pois_meta).
-- A tile or corridor inside it is answered from SQL; anything else goes to Overpass
CREATE TABLE osm_world_meta_staging AS
SELECT
  :'extracts'::jsonb AS extracts,
  now() AS imported_at,
  (SELECT count(*)::int FROM osm_roads_staging) AS roads,
  (SELECT count(*)::int FROM osm_extras_staging) AS extras,
  (SELECT count(*)::int FROM osm_crossings_staging) AS crossings,
  ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Difference(
    (SELECT ST_Union(ST_MakeValid(ST_GeomFromText(wkt, 4326))) FROM osm_world_coverage_raw WHERE role = 'outer'),
    COALESCE(
      (SELECT ST_Union(ST_MakeValid(ST_GeomFromText(wkt, 4326))) FROM osm_world_coverage_raw WHERE role = 'hole'),
      'SRID=4326;POLYGON EMPTY'::geometry
    )
  )), 3))::geometry(MultiPolygon, 4326) AS coverage;
DROP TABLE osm_world_coverage_raw;
