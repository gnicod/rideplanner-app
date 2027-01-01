# Grand Tour stage review

From `rideplanner/`, install the app and e2e packages and start the Vite dev server. In a second terminal run

```sh
node tools/grand-tour-review/review.mjs /tmp/gt http://localhost:5173
```

The review uses the app's 20-minute race profiles, scenery, shaders and model loaders. It renders a single frame per stage from the road, aimed toward its landmark. It omits the race field, interface and gameplay post-processing. Camera positions and light presets live in `views.json`. Indices 0–20 cover the Giro and 21–41 the Tour. Paris is captured at the Montmartre climb, before the final boulevard.

Each frame has a numbered JPEG and route metadata file. Each complete tour also gets a labelled sheet. A repeat run skips existing frames. Pass a comma-separated list of indices to force selected replacements, or use a new directory for a fresh set.

```sh
node tools/grand-tour-review/review.mjs /tmp/gt http://localhost:5173 15,25,41
node tools/grand-tour-review/review.mjs /tmp/gt sheets
```

## Editing the landmark collection

`tools/grand-tours.blend` contains one main mesh per stage plus the separate windmill, equestrian statue and water tower for the French approaches. The object names match the landmark keys in `src/ride/grand-tours.ts`. The generator is the source for both the Blender library and `packages/terrae-worlds/src/shared-scene/grand-models.json`. Regenerating overwrites both, so save manual edits separately before running

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/grand-tours.py
```

## Rider camera and placement roadbook

Run the following with the same dev server. Use a separate capture directory for the chase view.

```sh
node tools/grand-tour-review/review.mjs /tmp/gt-chase http://localhost:5173 --chase
node tools/grand-tour-review/roadbook.mjs /tmp/gt-chase /tmp/Roadbook.html
```

This mounts the actual game world, medium detail, with the rider paused in the default chase camera. Each stage gets three numbered JPEGs at 19%, 52% and a site-specific distance before the main landmark, plus JSON with the distances and rendering counts. There is no per-shot lens, rotation, or camera offset. A numerical list before `--chase` refreshes selected stages. Use `sheets --chase` to rebuild only the contact sheets.

The two tour JSON files document the locations, research links and scenery ideas for every stage. Their fractions describe the miniature rides, without implying real GPS coordinates. Runtime stations use the finish offsets from `stage-bearings.json` or the proportions from `tour-sites.ts` for earlier passages. Changes to stage order or placement should update both and rerun the consistency test.


## Checking Montpellier and Montmartre

The two approaches use metre offsets from the stage landmark. The headings in
`french-approaches.ts` set the line of sight. The placements in `french-streets.ts`
use that same station at every duration. The Rue Foch model has a 4.70 m opening.
Its in-game scale is 1.5 to leave clearance for the 6.50 m race lane. The hill,
streets and 42 steps in Paris are compressed for the fictional course.

Open `/tools/grand-tour-review/chase.html` on the dev server to inspect additional
stations. In the console call `window.snap` with minutes set to 20, 30 or 45.
Each frame has a JPEG data URL, its position in metres and renderer statistics.
For example, the following views run from Rue Lepic to the base of the stairs
and from Rue Foch through the opening to the turn beside the promenade.

```js
const paris = await window.snap(41, { minutes: 20, high: true, offsets: [-440, -391, -64, -35] })
const peyrou = await window.snap(33, { minutes: 20, high: true, offsets: [-122, -51, -22, 21] })
```

The [regional inventory](https://inventaire.patrimoines.laregion.fr/dossier/IA34020026)
identifies the medallions on each side of the arch. The
[basilica guide](https://www.sacre-coeur-montmartre.com/decouvrir/patrimoine-et-art-sacre/lentree-et-sa-facade/)
describes the porch, blessing figure and mounted statues.

## Three-duration review

For the optional longer samples use fresh output directories. The two
additional sets inspect the entry bend, frontage and exit from the bike.
The positions are offsets from the stage landmark, measured in metres.
The roadbook includes all three sets when both extra folders are given.

```sh
node tools/grand-tour-review/review.mjs /tmp/gt-30 http://localhost:5173 --chase --minutes=30
node tools/grand-tour-review/review.mjs /tmp/gt-45 http://localhost:5173 --chase --minutes=45
node tools/grand-tour-review/roadbook.mjs /tmp/gt-chase /tmp/Roadbook.html /tmp/gt-30 /tmp/gt-45
```

Outside the two French street scenes, `stage-approaches.ts` defines each
landmark’s bank, setback, facade angle, scale, height, road bends and viewing
distance. `stage-places.ts` builds the neighbouring streets, fields, spectator
stands and waterside details. The Blender generator applies the geometry in
`grand-giro.py` and `grand-regions.py` to each base model.

## Photo comparisons

The photo viewer pairs unmodified Commons thumbnails with captures of the
Giro and Tour. Each of the 42 entries in `photographs.json` includes the
file page, author, licence, thumbnail URL and a note on viewpoint. A means
a similar direction, B shows the site from another viewpoint and C provides
context only. None of the photographs is a surveyed camera match.

Place the three sets of numbered chase captures in `photo20`, `photo30` and
`photo45` under the same output directory. Keep the prior 20-minute captures in
`prephoto` and the licensed JPEG thumbnails in `references/00.jpg` through
`references/41.jpg`, in manifest order. Run the following to produce an offline
HTML viewer and attribution CSV.

```sh
node tools/grand-tour-review/compare-photos.mjs ~/GrandTours
```

## 2027 road evidence

The [Giro](https://www.cyclingstage.com/giro-2027-gpx/) and [Tour](https://www.cyclingstage.com/tour-de-france-2027-gpx/) files are third-party reconstructions. The [Domaine de Chambord announcement](https://cdn1.chambord.org/fr/wp-content/uploads/sites/2/2026/10/CP-Tour-de-France-2027-Contre-la-montre-Blois-Chambord-VDEF.pdf) describes the time trial. Precise offsets are estimates from the traces. The miniatures soften bends, shorten setbacks, combine repeated passes and include scenic diversions. Libourne and Paris have significant differences between the listed and measured lengths.

Each row of `passages.json` records a source link, a site coordinate, the selected passage and an excerpt of the trace in local east/south metres. The trace is sampled every 10 m between 720 m before and 300 m after the selected passage, clipped to the stage. Distances use a local projection at the finish latitude. Coordinates include data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). To recheck the positions, save the GPX links as 00.gpx through 41.gpx in stage order, then run

```sh
node tools/grand-tour-review/verify-gpx.mjs /path/to/tracks
```

The runtime uses signed bearings relative to the passage, sampled every 20 m from 1,200 m before it through 380 m after it. Detours use the finish for those samples. The local geometry honours the forward-only terrain generator, with stronger bends preserved through Chambord and special handling at the two French street scenes. `sightStation` uses metres to the finish on short approaches and route fraction on earlier passes. Portet has a separate tunnel crossing and summit marker.

In addition to the Commons landmarks, preserve the credited photo derivatives under `route-references/<id>.jpg` using `route-photos.json`. Panoramax images are either original forward views or rectilinear crops from 360° panoramas, with the transformation and licence recorded per image. Derived photos remain under their indicated licences. Bearings and positions rely on provider metadata. Side paths and seasonal changes can affect the comparison.

A fresh 20-minute chase run appends a frame per photo after the standard three. The photo viewer checks each position before export. Earlier on-course views are aligned by distance from the local passage or, where marked, by the fraction completed. The displayed GPX diagram always describes the selected landmark passage. These frames follow the live rider camera. On the exposed descent it eases upwards and looks across the right parapet. In Paris it tilts up towards the top of the tower.

## Tour and Giro passages and Navacelles

Use the same GPX directory as above. The trace generator records 241 smoothed changes of heading per stage. The game places the named passages in sequence and makes extra space for the descent to the Vis. The viewer reports the full-length GPX kilometre for each place. The two rider views per passage follow the photographic checks in the 20-minute capture files.

```sh
node tools/grand-tour-review/trace-tour.mjs /path/to/tracks
node tools/grand-tour-review/review.mjs ~/GrandTours/tour20 http://localhost:5173 --chase
node tools/grand-tour-review/route-gallery.mjs ~/GrandTours both
```

Both galleries read the same numbered directory. Use a fresh directory when changing the number of views per stage. Files 00–20 are Giro stages and 21–41 are Tour stages. Pass `giro` or `tour` instead of `both` for one gallery. Every chase review includes an approach and a closer frame for each named stop, after the three main frames and any 20-minute photo stations. The colours in this review are examples. Real races award jerseys from standings. The KOM and points keys remain `polka` and `green` in saves even when rendering blue and cyclamen.

For the optional comparison, use `chase.html` and save each result's frames as `34-0.jpg`, `34-1.jpg` and so on, with metadata in `34.json`. Use these subfolders in `~/GrandTours/Navacelles`.

| Folder | Options for `window.snap(34, options)` |
|---|---|
| bike | `{high:true, relativeTo:'Cirque de Navacelles', metres:[-316,-270,-240,-196,-153,-106,-14,44,171,287,389,518]}` |
| rim | `{high:true, fractions:[1/3], overlook:true}` |
| tour30, tour45 | `{minutes, high:true, relativeTo:'Cirque de Navacelles', metres:[-260,-153,44]}` |

Keep the two original Panoramax images and their metadata as `61507.jpg`, `62544.jpg` and matching JSON files with the author, page, licenceURL, offset and GPX station s. The [first](https://panoramax.xyz/#pic=75f4fc1d-6085-4510-a946-225aadc6b0de) and [second](https://panoramax.xyz/#pic=3fa9c160-d4a3-4246-b3de-7f590d569d7e) photographs are by roxystar under CC BY-SA 4.0. Use [D. Villafruela’s overview](https://commons.wikimedia.org/wiki/File:Cirque_de_Navacelles-M%C3%A9andre_encaiss%C3%A9.jpg) under CC BY-SA 3.0 as `rim1.jpg` with the Commons imageinfo record in `view01.json`. Run `python3 tools/grand-tour-review/navacelles.py ~/GrandTours` before bundling the gallery and roadbook to include the local links.

## Continuous rider footage

With the dev server running, run `node tools/grand-tour-review/ride-video.mjs ~/GrandTours` to record La Caille, the Tourmalet, Navacelles, Ponte Real Ferdinando, the Gavia and the Eiffel Tower. This requires FFmpeg with libx264. The gallery links to the MP4s if present during export. Keep the four clips alongside the HTML files. The review uses the 20-minute stage at 318 W. Every 1/24-second simulation step runs through the normal steering, corner speed limit and camera smoothing.

The [Hérault Geopark](https://geoparc.herault.fr/1975-le-cirque-de-navacelles-et-le-belvedere-de-la-baume-auriol.htm) describes the old bed of the Vis. The descent is on the D130E7, the climb to Blandas is on the D713. The GPX traces show a left hairpin near km 60.97, the balcony and two opposing hairpins at km 63.05 and 63.21. The game places the bridge a third of the way through the ride. Its switchbacks keep a minimum radius so the terrain edges stay clear. On stage 21 the avenue opens onto the Seine with the tower on the right, and the river on the left. The model scales the [tower dimensions](https://www.toureiffel.paris/fr/le-monument/chiffres-cle) to fit the compressed approach.


### Mountain crossings

Stage 10 uses the centre of the road bridge on the [D1201](https://www.openstreetmap.org/#map=17/46.01165/6.11147). The [Charles-Albert suspension bridge](https://www.cruseilles.fr/decouvrir/3476) converges from the left on the way to Cruseilles. On stages 9 and 11, the view opens to the right over [Nantua](https://www.openstreetmap.org/#map=15/46.16357/5.5904) and [Roselend](https://www.openstreetmap.org/#map=15/45.68426/6.61998). The shorelines, approaches and sight lines are compressed. Summit signs give the elevations of the real passes. The training gradients and sector durations stay unchanged. On the short Portet ride, the Hourquette is brought forward to keep the summit clear of the tunnel. Locations and elevations include data from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Review the jersey colours

For a 40-second reel, record five seconds in each kit. The rider and camera use the game simulation. The FFmpeg build needs the drawtext filter.

```sh
node tools/grand-tour-review/ride-video.mjs ~/GrandTours/Grand-rides/films http://localhost:5173 --jerseys
node tools/grand-tour-review/jersey-reel.mjs ~/GrandTours/Grand-rides/films ~/GrandTours/Maillots.mp4
```

For the combined offline gallery, save the old 20-minute approach frames in `Grand-rides/before` and the new chase runs in `Grand-rides/20`, `Grand-rides/30` and `Grand-rides/45`. Run `node tools/grand-tour-review/stage-viewer.mjs ~/GrandTours`. Keep the numbered JPEGs under the gallery folder. The two passage galleries, photographic roadbook, kit contact sheet (`Maillots.jpg`) and optional video go beside the HTML.

## Compare a passage at the same point on the road

Copy a full 20-minute capture directory to `Grand-rides/previous` before updating the scenery. Include the numbered JSON records and their JPEGs. The viewer matches stops by name and checks that the two riders are within 10 cm of the same distance along the course. Select **Before & after** and use the arrow keys to visit a featured location on each stage. The previous captures are optional.

For Giro stage 8, the reference GPX crosses the Garigliano on [Via Appia](https://www.openstreetmap.org/way/60236520). The [pedestrian suspension bridge](https://www.openstreetmap.org/way/301072718) is about 26 m downstream. The road and footbridge stay parallel over the water. The surrounding bends and floodplain are adapted for the shortened course. Save the continuous chase clip as `Ponte-Real-Ferdinando.mp4` beside the HTML before generating the gallery to enable playback.

## Intermediate sprints and time checks

The game uses sprint stations on the shortened stage profiles. The lines are
fictional. The four time trials use the race engine's own split calculation.
The gallery takes a previous 20-minute chase run as its baseline. Use a fresh
output folder so the two sets of JPEGs stay separate. To regenerate just the
contact sheets, pass `sheets` in place of the Vite origin.

```sh
node tools/grand-tour-review/review.mjs /tmp/gt-race http://localhost:5173 --race-days=/tmp/gt-chase
node tools/grand-tour-review/race-days.mjs /tmp/gt-race /tmp/gt-chase /tmp/Race-days.html
node tools/grand-tour-review/ride-video.mjs /tmp/gt-films http://localhost:5173 --sprints
```

The clips start a fresh group on the approach and use live race physics.
For a specific sprint, the zero-based gate index selects the line and
negative offsets show the approach in metres.

```js
await window.snap(3, { raceLines: true, gate: 1, metres: [-320, -170, -68, -19, 9] })
```

### Climb approaches

Run `node tools/grand-tour-review/ride-video.mjs /tmp/gt-climbs http://localhost:5173 --climbs`
for continuous rider-camera passes in Ossau, on Zoncolan, on the Portet and in the Brenta.
Use `window.snap(index, { raceLines: true, crowds: true, fractions: [0.43] })` in the
review page to inspect a particular approach. The optional roadside totals count
instanced fans, motorhomes, articulated runner parts and the flag and chalk meshes
for the whole stage, including hidden sectors.

### Summit signs and finish approaches

Regenerate the short curves from the 42 numbered tracks listed in `passages.json`.
Place the two tours in a single directory, from `00.gpx` through `41.gpx`.

```sh
node tools/grand-tour-review/trace-approaches.mjs /path/to/tracks
npx vitest run src/ride/grand-summits.test.ts src/ride/grand-tours.test.ts
```

The generator checks the length of every track and samples the local heading every
10 m through the final 180 m of 40 stages and 100 m either side of 36 intermediate
climbs. Paris, Chambord and the Tourmalet keep their dedicated road geometry.
The GPX tracks are reconstructions. The game smooths sharp corners and limits
the sweep to keep both sides of the road moving forward through the terrain grid.

`sequence()` retains the source kilometre in `km`. Use `station` for the actual
rider position in metres. A sign, summit model, road paint and the start of the
descent share one timed sector boundary, except at the Serreyrède junction
where the road continues up Mont Aigoual. On very short Portet rides the gallery
moves down the slope to leave space for the Hourquette. Routes saved before
the `-cols` revision retain their original sector grades. The later `-crests`
revision covers Piani di Bobbio, Aprica, Sallanches, Les Saisies and Laruns.
Older `-cols` links for those stages still resolve to the original gradients.
The scenery uses the current layout. A sign on a saved ride can therefore differ
from the older profile.

The [Giro route announcement](https://www.giroditalia.it/en/news/from-trieste-to-rome-giro-ditalia-2027-route-unveiled/)
specifies two Mortirolo crossings around Gavia. The timed route uses the same
summit furniture for both, at the two distinct GPX stations. The climb before
the Roselend dam and the final Bisanne descent follow the
[Les Saisies stage description](https://www.letour.fr/fr/actus/2027/etape-11/cluses-les-saisies/1356697).
The two passes through Domancy, the five climbs on stage 11 and Marie Blanque
use the [2027 climb list](https://www.ledicodutour.com/cols/cols_par_annees/cols_2027.html).
The timing arch carries an elevation plate at eleven high finishes. For the
eight Italian sites it uses the GPX endpoint elevation rounded to 5 m. These
are place references, independent of trainer power and simulated elevation.
The panel occupies the sprint tile of the unused race palette, with no change
to the time check, kilometre sign or size of the texture.

On the chase page, use the same camera and kit at both ends of a climb.
For example, the following captures the Mortirolo immediately before the sign
and on the descent. Use stage indices 0 through 20 for Italy and 21 through 41
for the Tour des Régions. For a finish, pass the desired fractions of total
ride distance in `fractions` instead of `relativeTo` and `metres`.

```js
await window.snap(15, {
  ride: true, high: true, minutes: 20, jersey: 'pink',
  relativeTo: 'Passo del Mortirolo', metres: [-31, -14, 40],
})
```

## Frame rate and image comparisons

Run the app and e2e packages as above. With a quiet GPU, repeat the same course positions on the
two builds under test. Keep the viewport, graphics setting, browser and GPU driver the same.
Use the same review scripts in both checkouts. On thermally limited devices, set
`REST_MS` to an equal cooldown between stages on each build. It defaults to zero.
The optional stage indices start at zero,
with Giro 0–20 followed by Tour des Régions 21–41.

```sh
node tools/grand-tour-review/benchmark.mjs /tmp/grand-tour-frames http://localhost:5173
WARM_MS=6000 SAMPLE_MS=15000 FLAT=1 node tools/grand-tour-review/benchmark.mjs /tmp/grand-tour-long http://localhost:5173 19 39 3
MINUTES=45 node tools/grand-tour-review/benchmark.mjs /tmp/grand-tour-45 http://localhost:5173 19 34 41
```

The default run samples a busy stretch of each 20-minute stage for five seconds after three
seconds of warm-up. `FLAT=1` uses the coastal stretch of Misano for comparison with the
original three-route test. `CHROME_BIN` overrides the executable on Linux. Check `gpu` in
the output to distinguish a hardware run from software rendering.

Each pair of files contains a rider-camera PNG taken before the timed interval and a JSON
record of real frame intervals, p95 and worst frame time in milliseconds, frames over 100 ms,
average draw calls and triangles including the shadow pass, dynamic buffer sizes, distance
ridden and the full-stage inventory of fans, walkers and camper vans. The camera, 445 W power
input, race updates and graphics are from the game. Time trials run solo. Road stages use
40 racers by default, including the player. Set `FIELD_SIZE=20` to match the normal
race menu default, `10` for the smallest field or `12` to reproduce older runs.
Films keep their original group of twelve. The JSON `field` records the size from the
simulation and the number of opponents in the draw window at both endpoints. These
counts can include racers behind the camera. No React dashboard is mounted.
A sample is a short test of a particular approach.
Keep isolated hitches visible and rerun affected stages to see if they recur.


## Shared renderer benchmark

To compare the same 12 rider views across two builds, run the following command on each build with a separate output directory. Keep the browser, window size, GPU and power profile the same.

```sh
WARM_MS=3200 SAMPLE_MS=6000 REST_MS=5500 node tools/grand-tour-review/benchmark.mjs /tmp/ride-mixed http://localhost:5173 --mixed
```

This interleaves six race segments with five open-world loops and Costa Brava. It skips the aerial intro, samples the chase camera at 1280 × 720, and records the actual drawing buffer sizes. Solo rides use 280 W at 36% of the route. Race segments use 445 W with a bunch except in the time trial. Each PNG is taken before the timed window. Each JSON includes the frame intervals, draw calls, triangle count and scenery inventory. Check the images, inventories and buffer sizes alongside frame times.

To reproduce a specific mix, give `--mixed` the loop IDs, scenic IDs and zero-based race indices in the order to ride. Use a fixed post-processing setting for GPU profiling so the automatic resolution controller leaves the timer available.

```sh
DETAIL=ultra POST=full VIEWPORT=1920x1080 GPU_PROFILE=1 node tools/grand-tour-review/benchmark.mjs /tmp/ride-gpu http://localhost:5173 --mixed alps scenic-costa-brava 34
```

For displayed frame times, replace `GPU_PROFILE=1` with `DISPLAY_TRACE=1 FRAME_RATE=30` and use a separate output directory.

With `FRAME_RATE=30`, inspect `pacing.lastSkipped[i]` for the final callback the limiter declined between draws *i* and *i + 1*. Its value is milliseconds after submission *i*, or `null` if no callback was declined. Add `pacing.work[i]` to a non-null value to measure spacing from the previous draw start. Subtract it from `pacing.wait[i]` to see how long the browser took to offer the next opportunity.

### Throttling during a ride

On Linux with a readable `/sys/devices/system/cpu/cpu0/thermal_throttle/package_throttle_count`, add `THERMAL_TRACE=1` to a `DISPLAY_TRACE=1` run. The driver reads the counter every 100 ms. Use a sample of at least one second. A missing counter or incomplete timing coverage fails this optional diagnostic.

`packageThrottles.minimum` counts increments between the first and last complete reads inside the marked ride. `maximum` includes the intervals straddling its boundaries. The two durations in milliseconds describe these inner and outer windows. An increase after the last read cannot affect the result. A counter increase alone cannot explain an individual missed frame. This measures the package containing CPU 0, including other processes.

### Fullscreen desktop timing

The default benchmark runs headless. Use a separate output directory for a real browser window. This opens a temporary fullscreen Chromium window and closes it after the run. Set `VIEWPORT` to the display dimensions at 100% scaling. The example runs the three crowded climbs with the audio mixer active.

```sh
RIDE_FULLSCREEN=1 VIEWPORT=1920x1080 DETAIL=ultra POST=full FRAME_RATE=30 DISPLAY_TRACE=1 RIDE_AUDIO=1 WARM_MS=2500 SAMPLE_MS=10500 node tools/grand-tour-review/benchmark.mjs /tmp/ride-fullscreen http://localhost:5173 --mixed 34 19 39
```

This mode disables viewport emulation and uses Wayland on Linux when available. It rejects hidden, resized or tiled windows, a change of display mode, non-unit pixel ratios, touch emulation and any mismatch between the display, viewport, scene and output sizes. Leave the window visible during measurement. Each result records its presentation mode. Record the monitor or virtual display and refresh rate alongside the results. Chrome display events measure browser presentation and cannot confirm physical scanout.

## Stage launch on mobile

With the ride app running and the Playwright dependencies installed in `e2e/`, run
`node tools/grand-tour-review/launch.mjs /tmp/tour-launch http://localhost:5173/ride/`.
This opens a fresh French guest profile per tour, creates the 20-minute edition
and starts stage 1 in winter morning snow. It checks that the loading screen
gives way to the ride canvas and power controls on first launch and after
reloading the saved race, then saves screenshots.
Use this check alongside the camera review, which bypasses the React stage page.
Set `RIDE_AUDIO=1` to also start the mobile preview at ×16, wait for both
crowd recordings to play and check that pausing clears the crowd layer.

## Timing with sound

Run the following command for Monte Zoncolan, Laruns and Mende with the Web Audio mixer active.

```sh
RIDE_AUDIO=1 WARM_MS=3000 SAMPLE_MS=6000 node tools/grand-tour-review/benchmark.mjs /tmp/ride-sound http://localhost:5173 19 39 34
```

The test uses the rider's speed, position, surface and actual roadside crowd map. It holds the weather at a clear summer afternoon and uses a fixed nearby bunch level for road races. Time trials and solo rides have no bunch. The output JSON includes an `audio` object with elapsed audio seconds, HUD ticks, the number of ticks near roadside spectators and the final voice count. The run fails if the audio clock stalls. Use a separate run with `GPU_PROFILE=1` for GPU pass timings.

## Checking buffer transfers

Use the Mende approach to check terrain updates while the camera is moving.

```sh
GPU_PROFILE=1 RIDE_AUDIO=1 WARM_MS=3000 SAMPLE_MS=6500 node tools/grand-tour-review/benchmark.mjs /tmp/ride-buffers http://localhost:5173 34
```

Each complete frame in `profile.samples` reports `uploads`, `uploadBytes` and
`largestUpload` for WebGL `bufferSubData` calls. The last two values are
the total bytes transferred during the frame and the largest individual
transfer in bytes. Neither includes textures or initial buffer allocation.
The CLI prints the per-frame average and peak single transfer in KiB.
Run again with `GPU_PROFILE` unset for frame pacing.

### Ultra checks

[What we learned optimizing the Tour and Giro rides](OPTIMIZATION.md) covers the 30 fps limiter experiment, GPU timings, crowd visibility and regression checks.

Compare builds with the same viewport, device and light. The review camera uses the live ride's Sunlit Painterly theme. Earlier runs with the default Facets theme are not directly comparable. To measure cold starts without concurrent Vite transforms, build and serve the local lab from a new directory. This uses the production model packs and keeps the review pages out of the shipped application.

```sh
lab=$(mktemp -d)
node tools/grand-tour-review/build-lab.mjs "$lab"
python3 -m http.server 5173 --bind 127.0.0.1 --directory "$lab"
```

In another terminal, lock the effects and pixel ratio for a repeatable comparison.

```sh
DETAIL=ultra POST=full VIEWPORT=1408x792 RIDE_AUDIO=1 node tools/grand-tour-review/benchmark.mjs /tmp/ultra http://localhost:5173 34 19 41 39
```

Use `POST=auto` for the adaptive settings used during a normal ride. The output records the requested and actual tier, shadow size, sampled effects, scene dimensions (`sizes`), canvas dimensions (`outputSizes`), GPU and unmodified frame intervals. `TOUCH=1 DPR=3 VIEWPORT=780x360` checks the phone layout on the host GPU.

The JSON records the active theme, scene setup time, time to the first submitted draw and warmup intervals separately from the timed section. Setup starts at world construction, after routes and model packs are available. The first draw does not include monitor scanout. Compare the first course with another first course because the browser can reuse shader and audio caches.

For physical Android timings, keep the lab server running and use `adb reverse tcp:5173 tcp:5173` on a connected test handset. Open `http://localhost:5173/tools/grand-tour-review/ultra.html` on the handset. The test runs three 30-second rides with five seconds of warmup each. Choose **Adaptive** for the game governor or **Fixed** to hold full post effects and the initial Ultra pixel ratio. Select 10, 20 or 40 racers. The default field has 40. The file name includes the settings and its JSON stays on the device.

For a single file with the same three courses, models and sound, run

```sh
node tools/grand-tour-review/build-lab.mjs --standalone /tmp/ride-ultra.html
```

Open the file in a WebGL 2 browser, turn the screen to landscape and tap **Start Ultra test**. The test works offline. Use the local server above if the file viewer on a device blocks scripts. **Save measurements** exports the raw frame intervals, warmup, GPU, actual render sizes and audio checks for that run. Compare timings on the same hardware and record which build format you used. A phone-sized window on another machine still measures that machine’s GPU.

The Ultra results also show the number of people on the course and the memory reserved for the camera's crowd instance buffers. The JSON field `crowdBuffers` gives the number of viewing directions across all batches, their combined capacity in `slots` and the total `bytes` for their transform and colour arrays. The lab reads these after timing ends. A buffer retains its largest capacity until the stage closes, so match the path, camera and duration when comparing runs. The measurement excludes source geometry, shadow casters, props and driver allocations. Use `inventory` to check crowd density separately.

The `railFans` count is separate. It records the animated stands loaded with race props at the starting camera, including sprint and time check banners, climbs and the finish. Approach distance controls which gates are mounted. Compare this number at the same camera station.
