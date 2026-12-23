# Development tools

Run these commands from the application directory after installing dependencies.

- `node tools/engine-boundary.mjs --check` checks Terrae imports. Use `--starter` for the starter project.
- `npm run build:static && node tools/terrae-size.mjs dist` reports the shipped assets.
- `npm run test:tools` tests the tooling helpers.
- `npm run build:bake` builds the offline terrain worker.
- `python3 tools/notices.py` regenerates dependency notices after installing the frontend and backend packages.

## Visual checks

Use `npm run world:test` to open the 3D testbed. Save matching PNG filenames in two directories, then run
`node tools/w3d-sheet.mjs --before /path/to/baseline --after /path/to/candidate` to compare them.

See [moving ride checks](ride-performance/README.md) for GPU benchmarks. Supply your own GPX fixtures for real roads.

## Race simulation

Run `npm run test:balance` for the slower seeded race simulations. Two historical targets currently fail.
The hilly time trial has a smaller gap between Hard and Pro than expected. Stage racing also misses a jersey competition target.
Keep these benchmarks separate from the fast unit suite while tuning the simulation.
