# RidePlanner

Plan a ride in your browser, export a course for your bike computer or train in a fictional world. RidePlanner includes the planner, Ride indoor cycling and an optional API. The standalone [Terrae engine](rideplanner/vendor/README.md) is pinned to the same public release in the browser and the API. No separate engine checkout or registry login is required.

| Alps | Catalunya | Iceland |
| --- | --- | --- |
| ![Alpine ride](rideplanner/public/ride/thumbs/world-alps.webp) | ![Catalan coast](rideplanner/public/ride/thumbs/world-catalunya.webp) | ![Iceland ride](rideplanner/public/ride/thumbs/world-iceland.webp) |

## Start on your computer

With Docker Compose installed, run this from the repository root.

    docker compose up --build

Open the [planner](http://localhost:5173/) or [Ride](http://localhost:5173/ride/). In Ride, choose a fictional world and try a practice ride. Stop with Ctrl+C and run `docker compose down`. The default service binds to loopback. No account, server credentials or database are needed.

## What runs where?

| Feature | Device build | Hosted guest | Connected account |
|---|---|---|---|
| Manual waypoints, GPX/FIT import, course export | In browser | In browser | In browser |
| World exploration, races and rider progress | On this device | On this device | Synced with your account |
| Completed ride history | On this device | On this device | Synced with your account |
| View a shared route link | Unavailable | Read only | Read only |
| Automatic road routing | Unavailable | Unavailable | Requires routing data |
| Cloud saves, sharing and Companion | Unavailable | Unavailable | Requires an API and authentication |
| Streamed real roads | Unavailable | Unavailable | Requires world data services |

Manual segments connect points directly. Check that the route follows a usable road. The default map downloads tiles from OpenFreeMap. The app can run without a RidePlanner backend but it still needs network access for uncached assets and maps.

## Develop

From the repository root with Node 24 and npm 11, run

    cd rideplanner
    npm ci
    npm run dev -- --port 5173 --strictPort

See [installation and privacy](rideplanner/README.md), [architecture](ARCHITECTURE.md), [contributing](CONTRIBUTING.md) and [security](SECURITY.md). Original code and included original artwork are [AGPL-3.0-only](LICENSE). See [attribution and exclusions](NOTICE.md).

## Host your own copy

For a static site, run `npm run build:static` in the application directory and serve `dist/` at the root of an HTTPS origin. Set `VITE_SOURCE_URL` at build time to the corresponding source revision. The [connected setup](rideplanner/README.md#connected-development-installation) adds authentication, storage and routing for local development.

## Explore the code

- [Renderer choices and data flow](ARCHITECTURE.md)
- [Fictional worlds](rideplanner/packages/terrae-worlds/README.md) and [cycling physics and riders](rideplanner/packages/terrae-cycling/README.md)
- [Developer tools](rideplanner/tools/README.md) and [API](rideplanner/backend/README.md)
