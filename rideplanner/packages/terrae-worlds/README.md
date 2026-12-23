# @terrae/worlds

This package holds the authored networks and scenery used by RidePlanner. Import the root for `OPEN_WORLDS`, `compiledWorld`, route points and the graph. Use `scenery` for the Three.js landscape builders. Keep saved world, road, route and sight identifiers stable.

- Add world definitions under `src/shared/open-world/worlds` and register them in `src/shared/open-world/registry.ts`.
- Landscape kits, model sources, landmark placement and terrain painting live under `src/shared-scene`. Blender generators in `rideplanner/tools` write the JSON here.
- Use both `terraeModels()` from the engine and `terraeWorlds()` from this package in the host's Vite configuration. The combined loader in `content` acquires the common models and the regional models together and releases successful loads if another pack fails.
- Open worlds reuse one landmark pack across crossings and weekly events. Catalunya, Jura, the Outback and the Canaries have separate cliff packs. Legacy scenic terrain needs three cliff packs.
- The host supplies the headlight transform. The package has no runtime dependency on cycling.

Run `npx vitest run packages/terrae-worlds` from RidePlanner. After changing ride definitions rebuild the catalogue with `node tools/world-catalogue.mjs`.
