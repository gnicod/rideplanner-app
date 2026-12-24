# Terrae engine for RidePlanner

The application installs `terrae-engine-0.3.2-ride.7.tgz` using the integrity
hash in the npm lockfile. To reproduce it with Node.js 24, Git and npm,
run the following from this directory.

```sh
bash verify.sh
```

This extracts the included [Terrae 0.3.1 source](terrae-0.3.1-source.tar.gz)
from commit `63b24fa0c9517bfbd6719888cf3865db75558d14`, applies the
[RidePlanner patch](terrae-engine-0.3.2-ride.0.patch), the
[regional tile adapters](terrae-engine-0.3.2-ride.3.patch), the
[World v2 grade and lighting changes](terrae-engine-0.3.2-ride.5.patch), the
[regional walls](terrae-engine-0.3.2-ride.6.patch) and
[exposed stone](terrae-engine-0.3.2-ride.7.patch), installs locked
dependencies, checks types, runs the engine tests and compares the unpacked
files with the shipped package. It uses a temporary directory and needs no
private credentials. The source includes the AGPL license, dependency notices,
showcase and test fixtures.

To modify the engine, extract the source into an empty directory, apply the
patches in order with `git apply`, then run `npm ci` and `npm pack` after your edits.
The patch corrects road heights when solving live or newly baked road profiles.
Previously baked cells keep their existing heights until rebuilt.

The ride.5 patch builds directly on ride.3. Grade smoothing runs on the
rider track at runtime and preserves the road surface and regional pack format.
From the app directory, run `node tools/road-profile-check.mjs all --ride --offline`
to compare road and rider ascent, adjacent sample grades and the 25 m HUD
grade on three climbs. Local PMTiles supply roads where available. To fill
the road and elevation cache on the first run, omit `--offline` and specify
the running API with `--api URL`.

`0.3.2-ride.6` adds an optional `wallModel` factory to World v2. RidePlanner
supplies the Virtual Worlds Provence and Catalunya stone models for road
banks and field walls. The engine fits the models to cleared panels, keeps
at most 24 nearby bays on lean tiers or 32 on richer tiers, and keeps the
continuous wall for distance. No new map data or models are downloaded.

`0.3.2-ride.7` adds World v2 exposed rock and loose scree using the existing
regional palettes, GLiM, mapped rock, WorldCover and terrain normals.
Paved shoulders share the stone tint. Near the rider, loose fragments use
the roadside flower budget. Snow and shoreline paint remain visible.
Neither patch changes ride geometry, route grades or the PMTiles format.
