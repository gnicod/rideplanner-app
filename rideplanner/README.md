# Installing RidePlanner

See the [design system](DESIGN.md) for shared UI components, navigation and visual checks.

Run commands from this directory. Use npm ci with the committed lockfiles. The root Compose files provide an alternative to installing Node locally.

See [Ride MCP](mcp/README.md) to connect a local assistant to your training plan and races.

## Static site

Run npm run build:static and serve dist at the root of an HTTPS origin. For a local preview run npm run preview -- --port 5173 --strictPort. The planner uses / and the cycling PWA uses /ride/. Use localhost or HTTPS for the service worker and supported Bluetooth devices.

The static build disables accounts even when local configuration files exist. A browser still downloads the site, selected worlds and OpenFreeMap tiles. The tile provider receives the IP and requested map area. A previously visited Ride page and cached assets can reopen offline. An unvisited world or missing tile still needs a connection.

Manual waypoints form straight lines and give no assurance of a passable road. Imported GPX and FIT files use their own elevations. Missing heights remain unknown. Exported courses are encoded in the browser.

Guest history belongs to this browser profile. Anyone using the profile can see the guest data. In Ride open Rider → Settings → Device history to back up completed rides or remove them. Backup files may contain location and heart rate. Store them privately. Clearing site data also deletes local progress, remembered devices and offline files. Signing in does not transfer guest rides. The backup covers completed rides only.

## Signed-in Ride sessions

Ride syncs recorded rides, virtual races, training goals, trophies, personal records, world exploration, landmark photos and rider equipment with the signed-in account. The browser keeps a working copy. Reopen Ride on the same browser with a connection to retry pending uploads before clearing site data. Heart rate requires a separate opt-in. Bluetooth pairings and hardware settings stay on the device.

To transfer completed guest rides, sign in and import a backup under Rider → Settings → Device history. Confirming the import queues those rides for account sync. Guest exploration and race progress remain separate.

## Connected development installation

From the repository root copy .env.example to .env. Use a fresh local database and a unique URL-safe DB_PASSWORD, for example the output of `openssl rand -hex 32`. Set AUTH0_DOMAIN to your tenant hostname, AUTH0_AUDIENCE to the API identifier and AUTH0_CLIENT_ID to the public SPA ID. Register http://localhost:5173 as callback, web origin and logout URL. Keep WEB_PORT at 5173 for this setup. Place separately sourced BRouter .rd5 segments in segments4/.

    docker compose -f compose.yaml -f compose.connected.yaml up --build

This stack enables automatic schema synchronization for a disposable database. Do not point it at existing data. The migration history assumes an existing base schema. Review migrations and prepare a backup before upgrading a persistent installation. The connected app can contact external routing, map and Overpass services. Check their terms, limits and privacy implications. Keep credentials on the server.

For a separate local Vite process use rideplanner/.env.example as a template. Supply all three VITE_AUTH0 values, VITE_API_URL and VITE_LOCAL_ONLY=0. Use http://localhost:5173/api/v1 with the development proxy to port 3000. Configure the API separately using backend/.env.example. All VITE values are public.

## Start a PC ride from Companion

Use a connected installation with the same account on both devices. Keep `/ride/` visible on the PC and open `/companion/` on the phone. Choose a scenic course or the next stage of an unfinished race and tap **Load race on PC**. Once the course is ready, start with a connected power source or choose simulation. Companion shows the PC’s trainer, power meter, heart rate and cadence connections. Wake your devices and tap **Connect saved devices** to retry previously approved devices. For new devices or expired permissions, use **Open device setup on PC** if setup is closed, then approve the Bluetooth chooser on the PC. Resolve any unfinished ride there too. Simulated rides use virtual power and do not record a trainer activity.

Keep the PC on Ride’s Today page to see **Today’s training plan** above the Companion tabs. When Ride offers a scheduled quick start, **Start workout on PC** uses that exact workout and the destination selected on the PC. A connected power source can start it immediately. Otherwise connect saved devices and start from Companion, or choose simulation.

In **Workouts**, filter the built-in sessions by duration and intensity, choose an open world and select Group, Pacer or ERG. Tap **Load workout** and start from Companion when the PC is ready. Set your FTP in the Ride profile first. ERG needs a connected trainer with control enabled. Simulating an ERG workout uses a pacer. Companion opens the live workout view when training begins.

## Optional browser settings

- VITE_STYLE_URL replaces the default OpenFreeMap style. Use an absolute URL and serve compatible OpenMapTiles resources from the same origin. VITE_TILEJSON_URL and VITE_TERRAIN_URL configure world data. Keep provider attribution accurate.
- VITE_SOURCE_URL shows a source link. Set SOURCE_URL in Compose. Link to the exact source revision and build instructions when hosting.
- VITE_SENTRY_DSN enables error reporting for signed-in sessions.
- VITE_UMAMI_ENDPOINT (HTTPS collection URL) and VITE_UMAMI_WEBSITE_ID enable guest and signed-in page views and events. VITE_UMAMI_RIDE_ID and VITE_UMAMI_COMPANION_ID override page view sites for those apps. When configured, the Ride site receives the shared funnel events across apps. Local-only builds disable Umami. Both integrations default off. Review consent requirements before enabling them.
- Third-party integrations such as Intervals and Strava require separate operator configuration. The source ships without personal routes, provider datasets or a production tile service.

API_RPM, ACCOUNT_RPM, PUBLIC_READ_RPM and API_CONCURRENCY default to 6000, 600, 30 and 100 per API process respectively. Request budgets reset each minute. Set shared limits at the ingress for multiple replicas and vendor spending caps before enabling paid integrations. Keep metrics and health endpoints internal. Anonymous reads are limited to individual public and unlisted routes and their places. Route creation, automatic routing and streamed terrain require authentication.

See [contributing](../CONTRIBUTING.md) for checks.

## Umami funnels

Use the Ride website in Umami and select events as the steps. Suggested reports include

| Question | Ordered events |
| --- | --- |
| Do visitors try a ride? | `landing_open` → `ride_click` → `ride_open` → `ride_ready` → `ride_start` |
| Which catalogue visitors start? | `catalogue_open` → `world_preview` → `ride_click` → `ride_start` |
| Do riders explore setup after a trial? | `ride_start` → `garage_open` → `ride_view_devices` → `pair_start` → `pair_connected` |
| Are rides recorded? | `ride_start` → `ride_saved` → `ride_sync` |
| Do plans turn into rides? | `planner_open` → `planner_launch_ride` → `ride_start` |

- Break down `ride_click` by source and destination, and `ride_start` by access (guest/account), mode (sim/trainer), course and activity. A simulation never saves a recording. `ride_setup` counts opening setup manually. Some workouts start automatically.
- `ride_finish` means reaching the course finish or race results. `ride_exit` distinguishes preview, early departure, manual end and finish. Closing a tab is best effort. `ride_saved` confirms local persistence and `ride_sync` records the resulting account save status for the normal end screen. Stage saves can bypass that screen.
- `ride_view_*` records screen changes including workouts, races, progress, profile and settings. `garage_open` combines the Rider hub and legacy Garage. Check `ride_load_error`, `ride_save_error`, `pair_cancel` and `pair_failed` for drop-offs. Pairing and reconnection events are separate.
- Events use fixed categories. No account IDs, raw routes, query strings, hashes, referrers, device names or sensor readings are sent. Sessions are anonymous and may split across networks or browsers. Do Not Track or `localStorage.setItem('umami.disabled', '1')` suppresses collection on the current origin.

### Device reports

Use `pair_connected` for newly paired devices and `reconnect_success` for returning ones. Group by `brand`, `model` and `kind`. These count connections, not unique devices. For compatibility issues compare `pair_failed` and `reconnect_failed` by `reason` and `model`. Cancellations have separate `pair_cancel` and `reconnect_cancel` events. Repeated background failures are suppressed until recovery.

- `method` distinguishes Bluetooth from a Companion phone remote. `source` distinguishes a new chooser, manual action and automatic connection. The ride host reports the phone connection. Companion does not expose a phone hardware model.
- `kind` distinguishes trainer, heart rate (`hr`), power meter (`power`), cadence, shifter, controller and phone. A combined sensor chooser reports `sensor` until the service is known.
- Product recognition uses a local catalogue of fixed labels and known controller types. Missing or unrecognized values become `unknown`. Customized names can prevent recognition. No raw device names, Bluetooth identifiers, serials, advertisement data, error messages, pairing codes or hashes of those values go to Umami.

### Hosting and verification

The host serves the homepage and catalogue separately from the Vite build. Publish `hosted/site/public/worlds/analytics.js` at `/worlds/analytics.js` and load it as a module on both pages in place of any existing automatic Umami script to avoid double counting. Keep the public Ride ID and endpoint in sync with the app build. Preserve other live HTML changes.

To test from this directory, build with the same VITE_UMAMI_ENDPOINT and VITE_UMAMI_RIDE_ID as the static script, then run `node e2e/analytics.mjs`. Playwright intercepts all traffic and checks the guest journey without sending test events to production.

For Free Ride and World v2, see [building, hosting and downloading regional PMTiles](tools/world-packs/README.md).
