# Flight example

Fly through a course of rings using the Terrae engine. This development example runs independently of the planner and Ride builds.

From the application directory, install dependencies with `npm ci` and start `npm run game`. Open http://localhost:5175/. The example needs world data from a local API. To use your own remote provider, run `GAME_API=https://example.org npm run game` with its origin. The proxy requests world data under `/api/v1`.

Run `node tools/engine-boundary.mjs --starter` to check imports after changing the example.
