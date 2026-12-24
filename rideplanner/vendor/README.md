# Terrae engine for RidePlanner

Both the browser and the API use the same [standalone release](https://github.com/gnicod/terrae/releases/tag/v0.4.2). Their npm lockfiles pin the public archive and its integrity hash. Terrae owns the PMTiles reader, regional format, elevation adapters and World v2 rendering. RidePlanner supplies the catalog URL, download storage, API fallback, PMTiles generation and cycling features.

[terrae-source.tar.gz](terrae-source.tar.gz) contains the unmodified upstream source, license, tests and build scripts from commit `fdbc42e1ac6e03daf152564bff6ede3e6bb77652`. The two installs use the upstream package directly. No local patches are applied.

Run `bash vendor/verify.sh` from the app directory with Node 24, npm and curl. This verifies the release archive against both installs, then rebuilds and tests the source in a temporary directory and compares unpacked package contents.

For road and grade checks, run `node tools/road-profile-check.mjs all --ride --offline` once the road and terrain cache has been filled. On a first run omit `--offline` and specify the running API with `--api URL`.
