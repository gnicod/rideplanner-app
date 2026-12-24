# Terrae engine for RidePlanner

The application installs `terrae-engine-0.3.2-ride.5.tgz` using the integrity
hash in the npm lockfile. To reproduce it with Node.js 24, Git and npm,
run the following from this directory.

```sh
bash verify.sh
```

This extracts the included [Terrae 0.3.1 source](terrae-0.3.1-source.tar.gz)
from commit `63b24fa0c9517bfbd6719888cf3865db75558d14`, applies the
[RidePlanner patch](terrae-engine-0.3.2-ride.0.patch), the
[regional tile adapters](terrae-engine-0.3.2-ride.3.patch) and the
[World v2 grade and lighting changes](terrae-engine-0.3.2-ride.5.patch), installs locked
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
