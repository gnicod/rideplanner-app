-- Builds osm_pois_staging and osm_pois_meta_staging from osm_pois_raw (osmium export, pg
-- format), osm_roads_raw (car/bike roads near named saddles, linestrings) and
-- osm_pois_coverage_raw (Geofabrik .poly rings). Run by import.sh with
--   -v extracts='{"france":"2026-09-27T20:21:00Z",...}' -v regions='{europe/france,...}'
-- Nothing here touches the live osm_pois / osm_pois_meta tables: swap.sql does that.

\set ON_ERROR_STOP on

DROP TABLE IF EXISTS osm_pois_staging;
DROP TABLE IF EXISTS osm_pois_meta_staging;

-- One row per (OSM element, category). An element can belong to two categories (a cafe
-- that is also a bakery): the backend asks for rows of the requested categories, then
-- classifies the tags with poi-classifier.ts like an Overpass answer, so both paths agree.
-- `id` has the Overpass POI id format ("node-123"), so saved POIs keep matching.
CREATE TABLE osm_pois_staging (
  id text NOT NULL,
  category text NOT NULL,
  kind text NOT NULL,
  name text,
  opening_hours text,
  tags jsonb NOT NULL,
  geom geography(Point, 4326) NOT NULL
);

-- ~25k road pieces near passes and saddles: without an index, the near-road test below
-- compares every col with every road (7 min for France + Spain; seconds with it)
CREATE INDEX ON osm_roads_raw USING GIST (geom);
ANALYZE osm_roads_raw;

-- Country of a col (ISO 3166-1 alpha-2) from the extract it lies in. Neighbouring extracts
-- overlap by a few km along the border: a col covered by two countries gets none
CREATE TEMP TABLE region_country AS
SELECT
  CASE region
    WHEN 'france' THEN 'FR'
    WHEN 'spain' THEN 'ES'
    WHEN 'canary-islands' THEN 'ES'
    WHEN 'andorra' THEN 'AD'
    WHEN 'portugal' THEN 'PT'
    WHEN 'italy' THEN 'IT'
    WHEN 'switzerland' THEN 'CH'
  END AS code,
  ST_Union(ST_MakeValid(ST_GeomFromText(wkt, 4326))) AS geom
FROM osm_pois_coverage_raw
WHERE role = 'outer'
GROUP BY region;
DELETE FROM region_country WHERE code IS NULL;

-- Areas (closed ways, multipolygons) come out of osmium as a polygon and, for closed
-- ways, also as a linestring: keep one geometry per element, the polygon if any, and
-- use its centroid (Overpass `out center` uses the bbox centre, same idea)
WITH src AS (
  SELECT DISTINCT ON (osm_type, osm_id)
    osm_type,
    osm_id,
    tags,
    CASE WHEN GeometryType(geom) = 'POINT' THEN geom ELSE ST_Centroid(geom) END AS pt
  FROM osm_pois_raw
  WHERE geom IS NOT NULL
  ORDER BY osm_type, osm_id, (GeometryType(geom) IN ('POLYGON', 'MULTIPOLYGON')) DESC
),
-- Passes and named saddles within 50 m of a road (import.sh ROAD_FILTER): a col a rider
-- can reach, not a notch on a ridge. Named saddles are only kept when near one; passes are
-- all kept, and the near ones get tags.road = 'yes' (the col map lists them first). The &&
-- box (0.001 deg: >= 88 m of longitude up to 37 N, 79 m at 45 N, 69 m at 51 N) only
-- prefilters for the index; ST_DWithin on geography decides. A per-row flag, not a join:
-- the planner misjudges CTE sizes and a join here became a 700k x 4k nested loop (2.5 min)
flagged AS (
  SELECT src.*,
    CASE WHEN tags->>'mountain_pass' = 'yes'
          OR (tags->>'natural' = 'saddle' AND NULLIF(btrim(tags->>'name'), '') IS NOT NULL)
      THEN EXISTS (
        SELECT 1 FROM osm_roads_raw r
        WHERE r.geom && ST_Expand(src.pt, 0.001)
          AND ST_DWithin(r.geom::geography, src.pt::geography, 50)
      )
      ELSE false
    END AS near_road
  FROM src
),
-- Mirrors classifyElement() in backend/src/pois/poi-classifier.ts, one category at a time.
-- Keep the two in sync: backend/src/pois/local-poi.integration.spec.ts checks them.
-- 'col' is not a POI category: only backend/src/cols reads it
matched AS (
  SELECT flagged.*, c.category, c.kind
  FROM flagged
  CROSS JOIN LATERAL (VALUES
    ('water', CASE
      WHEN tags->>'amenity' IN ('drinking_water', 'water_point') THEN tags->>'amenity'
      WHEN tags->>'amenity' = 'fountain' AND tags->>'drinking_water' = 'yes' THEN 'fountain'
    END),
    ('toilets', CASE WHEN tags->>'amenity' = 'toilets' THEN 'toilets' END),
    ('food', CASE
      WHEN tags->>'shop' IN ('bakery', 'supermarket', 'convenience') THEN tags->>'shop'
    END),
    ('bicycle', CASE
      WHEN tags->>'shop' = 'bicycle' THEN 'bicycle_shop'
      WHEN tags->>'amenity' IN ('bicycle_repair_station', 'bicycle_parking', 'bicycle_rental') THEN tags->>'amenity'
    END),
    ('mountain', CASE WHEN tags->>'mountain_pass' = 'yes' THEN 'mountain_pass' END),
    ('rest', CASE WHEN tags->>'amenity' IN ('cafe', 'shelter') THEN tags->>'amenity' END),
    ('viewpoint', CASE WHEN tags->>'tourism' = 'viewpoint' THEN 'viewpoint' END),
    ('col', CASE
      WHEN near_road AND tags->>'natural' = 'saddle' AND tags->>'mountain_pass' IS DISTINCT FROM 'yes'
      THEN 'saddle'
    END)
  ) AS c(category, kind)
  WHERE c.kind IS NOT NULL
)
INSERT INTO osm_pois_staging (id, category, kind, name, opening_hours, tags, geom)
SELECT
  osm_type || '-' || osm_id,
  category,
  kind,
  NULLIF(left(btrim(tags->>'name'), 255), ''),
  -- OSM caps values at 255 chars; the backend applies the same cap (OPENING_HOURS_MAX_LENGTH)
  NULLIF(left(btrim(tags->>'opening_hours'), 255), ''),
  -- Only the tags the classifier reads, plus description (the name fallback), and the
  -- summit elevation of cols (free text in OSM: "2642", "2642 m"; parsed by the backend)
  jsonb_strip_nulls(jsonb_build_object(
    'amenity', tags->>'amenity',
    'shop', tags->>'shop',
    'tourism', tags->>'tourism',
    'mountain_pass', tags->>'mountain_pass',
    'natural', CASE WHEN category = 'col' THEN tags->>'natural' END,
    'ele', CASE WHEN category IN ('mountain', 'col') THEN left(tags->>'ele', 32) END,
    'road', CASE WHEN category = 'mountain' AND near_road THEN 'yes' END,
    'country', CASE WHEN category IN ('mountain', 'col') THEN (
      SELECT CASE WHEN count(DISTINCT rc.code) = 1 THEN min(rc.code) END
      FROM region_country rc WHERE ST_Covers(rc.geom, pt)
    ) END,
    'drinking_water', tags->>'drinking_water',
    'description', CASE WHEN tags ? 'name' THEN NULL ELSE left(tags->>'description', 255) END
  )),
  pt::geography
FROM matched
WHERE pt IS NOT NULL AND NOT ST_IsEmpty(pt);

CREATE INDEX osm_pois_staging_geom_idx ON osm_pois_staging USING GIST (geom);
-- The col layer (backend/src/cols): map boxes and id lookups over passes + saddles only.
-- Its queries repeat this literal predicate so the planner can use them
CREATE INDEX osm_pois_staging_cols_geom_idx ON osm_pois_staging USING GIST (geom) WHERE category IN ('mountain', 'col');
CREATE INDEX osm_pois_staging_cols_id_idx ON osm_pois_staging (id) WHERE category IN ('mountain', 'col');
ANALYZE osm_pois_staging;

-- Coverage: union of the regions' outer rings minus their holes. A route whose corridor
-- lies inside it is answered from osm_pois; anything else goes to Overpass
CREATE TABLE osm_pois_meta_staging AS
SELECT
  :'regions'::text[] AS regions,
  :'extracts'::jsonb AS extracts,
  -- The oldest extract: every place is at least this fresh
  (SELECT min(value::timestamptz) FROM jsonb_each_text(:'extracts'::jsonb)) AS data_date,
  (SELECT count(*)::int FROM osm_pois_staging) AS row_count,
  now() AS imported_at,
  ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Difference(
    (SELECT ST_Union(ST_MakeValid(ST_GeomFromText(wkt, 4326))) FROM osm_pois_coverage_raw WHERE role = 'outer'),
    COALESCE(
      (SELECT ST_Union(ST_MakeValid(ST_GeomFromText(wkt, 4326))) FROM osm_pois_coverage_raw WHERE role = 'hole'),
      'SRID=4326;POLYGON EMPTY'::geometry
    )
  )), 3))::geometry(MultiPolygon, 4326) AS coverage;

DROP TABLE osm_pois_raw;
DROP TABLE osm_pois_coverage_raw;
DROP TABLE osm_roads_raw;
DROP TABLE region_country;
