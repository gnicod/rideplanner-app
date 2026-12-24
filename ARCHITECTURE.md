# How the applications fit together

```mermaid
flowchart TD
  Planner[Planner] --> Client[Browser session and storage]
  Ride[Ride] --> Client
  Ride --> Cycling[Terrae Cycling]
  Ride --> Worlds[Terrae Worlds]
  Cycling --> Engine[Terrae]
  Worlds --> Engine
  Planner --> Map[MapLibre and tile providers]
  Client -. authenticated requests .-> API[NestJS API]
  Companion -. paired session .-> API
  Client --> Packs[World v2 regional PMTiles]
  API --> Packs
  API --> Overpass[Cached Overpass fallback]
  API --> DB[(PostgreSQL and PostGIS)]
  API --> Cache[(Redis and Bull)]
  API --> Router[BRouter and configured providers]
```

All paths below start in `rideplanner/`. Vite builds three HTML entry points. The planner lives in `src/`, indoor training in `src/ride/` and phone controls in `src/companion/`. The standalone showcase and flight starter are development tools.

## Follow a ride

1. The planner stores edits in `src/store/route-store.ts`. Browser exports reuse the course writers under `backend/src/fit-files/`. They run locally.
2. Ride owns trainer controls, UI, account state and storage. `packages/terrae-worlds` provides fictional road networks and landscapes. `packages/terrae-cycling` provides cycling behaviour.
3. The standalone `@terrae/engine` package builds terrain, roads and scenes. Import its public entries. Pass endpoints and capabilities from the caller. Keep browser storage, device access and application settings outside the engine.
4. `src/AccessProvider.tsx` selects device or Auth0 sessions. `src/lib/access.ts` scopes browser data and limits guest fetches. The API independently enforces authentication and request limits. Treat every browser request as untrusted.

## Connected development

The web container forwards /api/v1 to /v1 on the backend, including Companion WebSocket upgrades. Only the web port is published. Database and queue data use Docker volumes. Real geography, curated route collections, production infrastructure and private credentials are outside this source distribution. Some views need separately supplied data.

## Rendering paths

RidePlanner selects the scene in [World3dView](rideplanner/src/components/world3d/World3dView.tsx). Both real-road renderers are in use.

| Ride | Rendering path |
|---|---|
| Planned real route | V2 by default. Select Classic 3D world (V1) in Ride beta settings or open with `?ff=worldv1` to use V1. |
| Real-road free ride | V2, including junction choices and streamed cells |
| Fictional open world | The V1 scene with a landscape and road network from terrae-worlds |
| Dedicated scenic scene | The separate scenic-world renderer |

Terrae's standalone createEngine entry uses V2. The RidePlanner scene selection stays in the app. A V2 change needs a planned route and a free ride check. For shared rendering changes, also check a fictional world. The [engine upgrade guide](CONTRIBUTING.md#upgrading-terrae) covers the pinned package.
