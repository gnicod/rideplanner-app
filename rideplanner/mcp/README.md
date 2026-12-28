# Ride MCP

## Remote access

In a Streamable HTTP client supporting OAuth with dynamic registration and PKCE, add `https://rideplanner.app/mcp`. Start the connection in the client. Sign in to Ride, check the return domain and approve read access. Enable plan edits only for a trusted assistant. If the client requests explicit scopes, include both `ride:read` and `ride:write` for editing. A read-only grant cannot be upgraded by refreshing it.

You can close Ride. Go to [Rider → Connected apps](https://rideplanner.app/ride/#/connections) to copy the address or revoke a grant. Grants last up to 90 days. Access tokens last one hour and refresh tokens rotate.

The remote tools use synced activities, power, account race standings and training plans. Try “Compare my last two weeks, then preview a plan for Monday, Wednesday and Friday with 20, 30 and 45 minutes.” Check the preview before saving. Ride still adapts automatic workouts on the device. Local-only UCR, unsynced rides and third-party integrations require the local connection.

## Local access

Install Node 20 or newer, Git and a local MCP client. The following commands install just the server for Codex on macOS or Linux. Other stdio clients can launch `node` with the absolute path to `mcp/server.mjs` as the argument.

```sh
git clone --filter=blob:none --sparse https://github.com/gnicod/rideplanner-app.git
cd rideplanner-app
git sparse-checkout set rideplanner/mcp
cd rideplanner
npm ci --prefix mcp --omit=dev
codex mcp add ride -- node "$PWD/mcp/server.mjs"
```

Open a new Codex session and ask “What’s my form and where am I in UCR?” The first tool call provides a URL and a single-use code valid for five minutes. Open the link or choose **Rider → Connected apps → Connect locally** in your Ride browser profile, paste the code, then click Connect. Keep the tab open and retry the request. Disconnect or close the tab to end access.

The default URL is https://rideplanner.app/ride/?mcp=1. The hosted frontend must include Ride MCP, and the backend must accept weekday durations before saving them. If you see the ordinary home screen, check the deployed frontend version. Sign in before pairing to use your account. Run `ride_connection` to verify the profile and permissions. For a different installation running this version of Ride, set the server’s `RIDE_URL` to that installation’s Ride URL. The browser must run on the same machine as the server and allow a loopback WebSocket. The server checks the browser origin. Device data belongs to that browser profile and origin. A local development site cannot see races on the hosted site. Account requests use Ride’s existing browser session.

## Time by day

In Ride, open Train → Calendar → Edit plan (or Plan my week). Select the days you can train, then choose a duration for each under **Time by day**. “Usual” follows the session length at the top. Each weekday setting repeats weekly. A session moved to another day takes that day’s duration. The Coach can use extra available days for missed sessions.

To preview a new plan with `ride_plan_week`, use

```json
{"goal":"climbing","minutes":30,"rides":3,"days":[1,3,5],"availability":{"tue":20,"thu":30,"sat":45}}
```

To change just two days on an existing plan with `ride_set_availability`, use

```json
{"availability":{"tue":30,"sat":20}}
```

Use weekday names mon through sun. A number enables a day, "default" restores the usual duration, and "off" removes it from weekly scheduling. Existing dated exceptions take precedence. To remove slots below the current target, also supply a lower `rides` value. Add `"save":true` when ready to apply the change.

## Tools

| Tool | Example |
| --- | --- |
| `ride_coach_today` | Should I ride today? Show the blocks in percent FTP and watts if available. |
| `ride_review_training` | Compare two rolling seven-day periods, including volume and recorded workout reviews. |
| `ride_set_event` | Set a target date for the Coach taper, or clear it with a null date. This does not register a race. |
| `ride_scout_rivals` | Who is close to me on UCR points and how often have we beaten each other? |
| `ride_find_races` | Find mountain events with no stage longer than 45 estimated minutes. Estimates use the app’s standard preview rider. |
| `ride_race_brief` | Use a race slug such as `tour-du-jura` to get stage tactics and a setup link. |
| `ride_race_debrief` | Review the latest ridden race or pass a raceId from the recent list for GC gaps and next-stage tactics. |
| `ride_get_form` | Show this week’s actual riding, FTP, form, fitness, fatigue and readiness. Load and readiness may be unavailable without Intervals.icu. |
| `ride_get_classification` | Show my UCR season rank, points, recent finishes and team rank. |
| `ride_get_week` | Show this week or the week containing a future date. |
| `ride_plan_week` | Preview a recurring climbing plan with three 45-minute rides on Monday, Wednesday and Saturday. |
| `ride_update_workout` | Make Friday a recovery day, take it off, or restore automatic scheduling. |

| Tool group | Methods and coverage |
| --- | --- |
| Connection | `ride_connection` reports site, device or account, FTP, Intervals connection, edit permission and local race count. |
| Calendar | `ride_set_availability`, `ride_move_workout` and `ride_training_block` adjust weekdays, swap within one week or project up to eight weeks. |
| Workout library | `ride_list_workouts` and `ride_workout_details` give blocks, cadence, power percentages and available watt targets. |
| Progress | `ride_journey` and `ride_ftp_review` use the paired device’s journey and race estimates. |
| History | `ride_activities`, `ride_activity_details`, `ride_power_curve`, `ride_zone_totals` and `ride_load_trend` use 28 or 90 days through an optional end date. Power records require local samples. Zone totals require recorded Intervals.icu data. GPS tracks are excluded. |
| Races | `ride_race_list` and `ride_stage_results` include account races when available. `ride_leaderboard`, `ride_team_standings`, `ride_rider_profile` and `ride_championships` use the paired browser's race records, as does UCR in Ride. |
| Courses | `ride_worlds`, `ride_find_routes` and `ride_passport` show world IDs, courses by distance and ascent, and exploration progress. |

Clients with MCP prompt support can use **ride_daily_coach** for a training check-in or **ride_directeur_sportif** for a race strategy meeting. Use **ride_weekly_review** to prepare a schedule or **ride_season_review** to choose a racing goal. They run on request.

Pairing is read-only unless you check **Allow edits to my training plan** before connecting. All five editing tools preview by default. With editing enabled, `save: true` writes to the paired device or account without a second prompt. Avoid concurrent edits in other tabs. Refresh an existing Coach view after saving.

Weekly goals repeat from today. Choose endurance, climbing or FTP, 20/30/45/60 minutes, and one to six rides. Weekdays run from Monday (0) to Sunday (6). A dated override changes intensity for that date only. Coach selects the session, preserves recovery rules and can rebalance other days.

## Local testing

Start Vite with `npm run dev -- --port 5173 --strictPort`. For manual local pairing, register with `codex mcp add ride-local --env RIDE_URL=http://localhost:5173/ride/ -- node "$PWD/mcp/server.mjs"`.

In a full checkout, run `npm ci --prefix mcp` to install test dependencies. Run `npm test --prefix mcp` to test the protocol. With Vite running and the e2e Playwright dependencies and Chromium installed, run `RIDE_E2E=1 npm test --prefix mcp` to exercise a fresh device profile.
