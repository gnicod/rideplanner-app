# What we learned optimizing the Tour and Giro rides

**Target 30 FPS while riding.** For the Tour, Giro and other rides rendered by the shared scene or Atelier, this is the default. In **Light → Frame rate while riding** choose **30 FPS** or **Uncapped**. The choice takes effect during a ride and is remembered locally. The separate World v2 renderer keeps its own clock.

The first refresh-skipping limiter in the table below struggled on crowded climbs. The default checks a fractional deadline at each browser refresh. The [timing comparison](#target-30-fps-and-measure-delivery) explains the clocks. The [compositor measurements](#measure-displayed-frames-in-chrome) show how many frames Chrome displayed.

## Why the average was misleading

At 60 fps a frame has **16.7 ms**. At 30 fps it has **33.3 ms**. A ride averaging 31 fps can still hitch when one frame takes 46 ms. We track the 95th percentile (p95), the worst interval and the number of intervals over 100 ms alongside fps. A p95 of 46 ms means about one frame in twenty took at least that long.

We tried a 30 fps limit in the browser's rider draw loop on the build before the latest crowd changes. Each pass had 2.5 seconds of warmup and 8.5 seconds of riding. We varied which setting went first and repeated Mende in reverse order.

| Section | Uncapped fps | Limited fps | Uncapped p95 | Limited p95 |
| --- | ---: | ---: | ---: | ---: |
| Mende, first pair | 32.6 | 28.6 | 45.6 ms | 46.0 ms |
| Mende, reverse order | 31.3 | 28.7 | 46.4 ms | 45.7 ms |
| Monte Zoncolan | 31.2 | 28.1 | 46.6 ms | 48.0 ms |
| Paris | 33.0 | 29.3 | 41.1 ms | 45.1 ms |

In Paris the share of intervals over 41.7 ms rose from 5.0% to 13.6%. A limiter can delay a frame that finishes early. It cannot recover time spent drawing a late one. These are intervals between game renders, measured before physical display scanout. A battery-saving limit could still be useful, but we have no power measurements to justify it yet.

## Where the frame went

We measured Ultra at 1408 × 792, full effects, 4096 × 4096 shadows and live audio, with the chase camera following a rider producing 445 W. Separate GPU profiling runs used a 2.4 s warmup and a 4.4 s sample. Each value below is a median in milliseconds. Individual pass medians need not sum to the total.

| Section | Frames | CPU | GPU total | Crowd | Shadows | Colour grading | FXAA | Other scenery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 138 | 10.35 | 23.42 | 3.97 | 2.92 | 3.40 | 1.51 | 6.01 |
| Monte Zoncolan | 129 | 9.60 | 27.46 | 4.72 | 3.09 | 3.43 | 1.58 | 6.52 |
| Laruns | 142 | 10.65 | 22.19 | 3.26 | 3.50 | 3.37 | 1.53 | 6.20 |

The CPU column is the median of each frame’s summed pass times. CPU and GPU work can overlap. Adding those two columns would double-count time. The CPU column covers instrumented passes and excludes other browser work. The remaining columns show selected GPU passes. FXAA smooths edges. “Other scenery” is the profiler’s mixed `scene/other` bucket. We disable timer queries for normal riding measurements because they affect scheduling.

**The crowd was only part of the cost.** At Zoncolan the GPU exceeded the 60 fps budget by about 10.8 ms. Even subtracting the entire 4.72 ms crowd pass as a thought experiment leaves about 22.7 ms. Cutting spectators would compromise the climb and still leave a substantial gap. We need to address scenery, shading and full-screen effects too.

## Changes worth keeping

- **Keep the spectators and skip invisible triangles.** In [facing-instances.ts](../../src/components/world3d/facing-instances.ts), we prepare eight viewing directions for the detailed rows. A triangle can be dropped only when it faces away throughout the viewing sector and supported poses. Check both eyewear variants and the extremes of the clapping motion. Keep freely waving arms intact. Use the full mesh for unsupported close views.
- **Draw opaque rows from front to back.** Near spectators can hide portions of the rows behind them. In a separate draw-order trial the crowd pass moved from 4.59 to 4.41 ms at Zoncolan and from 3.71 to 3.62 ms at Mende. The full GPU frame at Mende barely moved (20.74 to 20.76 ms). Check whole-frame timing before crediting a local win.
- **Test sunlight separately from the rider's view.** A fan outside the camera can still cast a shadow across the road. [tour-visibility.ts](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts) groups summit fans in fours and transforms a conservative sphere around the moving body. In one Mende sample this sent 522 summit fans through the sun pass instead of 561, with the same spectators on the course.
- **Upload only the data that changed.** Reserve space only for occupied viewing directions, grow when needed, and update changed ranges. Check that the right colours and poses return after a seek. The benchmark reports reserved capacity in `crowdBuffers`. Allocated slots, fans drawn this frame and people placed along the entire stage are different counts.
- **Do static work once.** Paint the local destination and flags into the existing banner texture during setup. Keep the street-level shortcut in [ride-post.ts](../../src/components/world3d/ride-post.ts) where distant haze contributes nothing, and retain the full calculation in fog and cloud. Keep the presentation canvas steady when the internal scene resolution changes.
- **Separate loading from riding.** Warming a shader before a sprint can remove a first-use hitch but move work into startup. Report setup, first submitted draw, warmup and the timed ride separately. In this Mende pair, the first draw took 2.57 s before and 3.80 s after. That single slower start deserves a separate cold-start test even though the warmed ride was faster.

## Checking the result

The Intel Core i7-7500U laptop ran sections of the 20-minute stages on Linux using Chrome for Testing 148.0.7778.96 and Mesa Intel HD Graphics 620. For the first four rows we ran the previous build first, warmed up for 3.6 s and sampled 10.5 s. For the two finishes we reversed the order, started at 98.5% of Zoncolan and 98.9% of Paris, warmed up for 2.8 s and sampled 8.7 s.

| Section | Before fps | After fps | Before p95 | After p95 | Worst after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mende | 31.3 | 32.1 | 45.2 ms | 43.7 ms | 56.0 ms |
| Monte Zoncolan | 31.6 | 30.1 | 47.3 ms | 47.2 ms | 58.7 ms |
| Laruns | 30.8 | 31.5 | 46.5 ms | 46.9 ms | 66.1 ms |
| Paris | 35.5 | 34.9 | 42.1 ms | 41.4 ms | 62.6 ms |
| Monte Zoncolan finish | 31.5 | 32.9 | 45.5 ms | 41.4 ms | 61.8 ms |
| Paris finish | 29.3 | 28.8 | 48.0 ms | 48.1 ms | 72.5 ms |

**The result was mixed.** Mende improved in this pair. Zoncolan lost 1.5 fps despite submitting fewer triangles. With the updated build first in a second Zoncolan pair, the previous build ran at 26.5 fps and the updated build at 31.0 fps. The ordering reversed on the repeat. None of the 12 initial samples had a frame over 100 ms. The laptop’s thermal throttling counter increased during both four-stage runs. These short measurements cannot establish a consistent overall speedup.

We captured the rider view at 99.6% and 99.8% of each of the 42 stages. The inventories matched the baseline across both tours, with 223,724 roadside people and 24,151 finish-rail fans counted separately. These totals span entire stages.

In a separate check, we froze three frames at each of six locations across Mende, Zoncolan, Laruns and Paris. We redrew each with full front-row indices and additional shadow casters, checked the previous draw order, then restored the optimized path. **All 18 comparisons matched exactly** in the scene buffer before grading. This checks the sampled views and poses. It does not cover every camera angle, lighting condition or device.

### The last 105 metres in Paris

On the Champs-Élysées a single stand reached 1,720 spectators. Above 1,024 the renderer used to draw the source mesh directly. This bypassed both the close-up faces and the cheaper view-dependent geometry for distant fans. [SceneryDraws](../../src/components/world3d/scenery-draws.ts) now sizes that camera buffer for the stand and reuses it as the count changes. The sun still sees the original stand. Other scenery keeps its normal buffer limit.

We also moved the four diagonal samples in [FXAA](../../src/components/world3d/ride-post.ts) past the contrast check. All edge pixels keep the full filter. A separate experiment removing more back-facing triangles from the shadow map had no consistent effect on GPU time, so we discarded it.

The following runs used full Ultra on the same laptop with 11 opponents, audio and 4096² shadows. The new build also animates the hanging tricolours. The first three rows used 2.5 seconds of warmup and 7 seconds of riding. For the finish we started at 98.9% of the route, warmed for 2.8 seconds and timed 8.7 seconds. The second finish pair ran in reverse order.

| Section | Before fps | After fps | Before p95 | After p95 |
| --- | ---: | ---: | ---: | ---: |
| Mende | 33.7 | 34.6 | 38.3 ms | 40.6 ms |
| Monte Zoncolan | 30.7 | 33.1 | 48.9 ms | 39.2 ms |
| Montmartre | 36.7 | 38.8 | 35.5 ms | 34.7 ms |
| Champs-Élysées, first pair | 30.1 | 29.5 | 40.6 ms | 41.4 ms |
| Champs-Élysées, reverse order | 30.0 | 29.8 | 40.6 ms | 40.3 ms |

The finish averaged 1.635 million submitted triangles per frame, down from 1.711 million. Draw calls rose from 158 to 164 and the directional instance buffers grew by 209 KiB. The benefit there is more detailed faces at roughly the same frame rate. The climb numbers are single pairs. Mende's average rose while its slow frames got slower. Repeat both orders before treating a small difference as a speedup.

The offline test also ran with a 780 × 360 touch viewport and a 1766 × 815 drawing buffer on the Intel laptop. Over 30 seconds per section, Mende averaged 32.8 fps, Zoncolan 31.5 and Montmartre 34.3. All three kept full effects and had zero frames over 100 ms in the timed windows. This verifies the touch layout and export path. Measuring the Galaxy S23 requires its own GPU and thermal conditions.

### Why startup gets its own test

The offline test used a 780 × 360 touch viewport at 3× pixel density on the **laptop**. Mende averaged 35.3 fps once warmed up, yet the first submitted draw took 16.29 s. World setup accounted for 14.88 s of that wait. We launched two fresh browsers to check whether it would recur.

| Mende test | Setup | First draw | Warmup | Timed ride | Intervals over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Full ride sample | 14.88 s | 16.29 s | 5 s | 30 s | 0 |
| Fresh launch 1 | 2.54 s | 3.22 s | 0.2 s | 1.6 s | 5 |
| Fresh launch 2 | 2.20 s | 2.76 s | 0.2 s | 1.6 s | 0 |

The long startup did not recur in those two attempts. Its cause is still unknown. One repeat exposed five hitches just after startup, a period the standard warmup excludes. Keep a separate log of the first five seconds.

The internal scene changed resolution during the full ride sample. These timings cannot be compared directly with the fixed laptop runs or used to predict Galaxy S23 performance.

## What to check when a ride stutters

| Symptom | First check | Useful follow-up |
| --- | --- | --- |
| First ride starts slowly | Compare `startup.setupMs` and `startup.firstDrawMs` in fresh browsers. | Time downloads separately. Both clocks start after the route and model packs are available. |
| A hitch repeats at the same bend | Inspect `uploadBytes` and `largestUpload` in [GPU profiles](ride-profile.mjs). | Check for a whole terrain or instance buffer upload when only one range changed. |
| Hitches appear only near the crowd | Compare the audience and shadow passes at the same camera position. | Freeze an animation frame and compare the scene buffer. Examine hands, glasses and shadows at the screen edges. |
| A longer ride slows down | Compare early and late intervals at the same scene size. | Record power mode and temperature, then reverse the test order. |
| A faster run looks softer | Compare `sizes` with `outputSizes`. | Rerun with fixed post-processing before attributing the difference to code. |

## How to repeat the measurements

From the app directory (`rideplanner/`), install the app and e2e dependencies and Playwright's Chromium. Build the production lab and serve it locally.

```sh
lab=$(mktemp -d)
node tools/grand-tour-review/build-lab.mjs "$lab"
python3 -m http.server 5173 --bind 127.0.0.1 --directory "$lab"
```

In a second terminal in the same directory, use a fresh output directory for each build. The stage indices below select Mende, Zoncolan, Laruns and Paris in that order. The first test measures normal pacing. The second runs GPU queries for diagnosis and requires the WebGL extension `EXT_disjoint_timer_query_webgl2`.

```sh
out=$(mktemp -d)
unset GPU_PROFILE
export DETAIL=ultra POST=full VIEWPORT=1408x792 DPR=1 RIDE_AUDIO=1 MINUTES=20
export REST_MS=4500
WARM_MS=3600 SAMPLE_MS=10500 node tools/grand-tour-review/benchmark.mjs \
  "$out/ride" http://localhost:5173 34 19 39 41
GPU_PROFILE=1 WARM_MS=2400 SAMPLE_MS=4400 node tools/grand-tour-review/benchmark.mjs \
  "$out/profile" http://localhost:5173 34 19 39
```

The commands reproduce the moving course checks. The benchmark writes a screenshot and JSON file per stage. The limiter, frozen-frame comparisons and finish-line starts used separate lab instrumentation. The shipped game has no new frame cap.

1. Check that `endM > startM`, sound ran, and the GPU, `graphics`, `sizes`, `outputSizes`, weather, stage duration and crowd counts match. An automatic resolution change can hide a regression.
2. Keep the laptop on the same power setting and close competing workloads. Alternate builds at least three times, allow cooling, and compare medians plus the worst individual frames. Repeat after a sustained ride to expose heat-related slowdowns.
3. Inspect raw `intervals` using [the timing helper](../ride-performance/metrics.mjs). Compute fps from total frames divided by total elapsed time. Include the last long frame, even when it crosses the sample boundary. For a broader check, replace the stage numbers with `--mixed` on the normal run only.
4. Verify the Galaxy S23 on the physical phone using the [standalone Ultra test](README.md#ultra-checks). Save cold and warmed results with the actual GPU and scene dimensions. A touch viewport on the laptop checks layout and resolution selection only. It cannot measure phone thermals or GPU speed.

## Splitting sky and ground on Ultra

The next GPU capture separated the crowd, tree, roadway, shadow and full-screen passes. At Mende the colour combine cost 3.43 ms per frame, the near spectators 3.14 ms, shadows 2.42 ms, FXAA 1.91 ms and paving 1.61 ms. These are median GPU timer samples from a moving 1408 × 792 ride. The laptop has Intel HD Graphics 620. Individual medians cannot be added to predict the frame rate.

We kept two changes.

* The ride grade identifies the sky with a binary depth test. Branch on that same result before computing the ground contrast and distant tint. Still calculate cloud and valley intersections for every affected ray. Keep the original shader when its depth test, colour mix or atmosphere differs. The colour pass fell from 3.43 to 3.11 ms at Mende, from 3.46 to 3.14 ms at Zoncolan and from 3.44 to 3.19 ms at Chambord. Switching the guards for non-finite colour samples to vector operations did not help.
* When there is a dense stand near the camera, skip a trailing run of trees beyond 96 m in the optional depth prepass. Stop at the last close tree even when a bend changes the order. The colour and sun draws still use the full set. At Chambord the depth prepass fell from 0.48 to 0.27 ms. The triangle counter includes repeated passes, so a lower reading can mean the same trees reached the camera with less work.

For the colour check, we rendered the previous and updated shader against the same scene buffers, then repeated the updated draw to detect unstable inputs. All four channels matched at every pixel in 35 comparisons on this GPU. Seven locations covered Mende, Zoncolan, Laruns, Paris, Wales, Chambord and Misano. At each location we checked the regular view, valley fog, low cloud, sun rays, and the three atmospheric effects together. These checks isolate the colour pass. The six new regional horizons intentionally change the underlying scenery.

### Moving rider measurements

For the frame tests we turned off timer queries. Both builds used Ultra, full effects, 4096-pixel shadows, sound, 445 W, a 20-minute route and the same camera. Measurements ran for 7.5 seconds after 2.5 seconds of warmup. The starting point was the local build with the previous landscape pass. Each cell gives FPS followed by the 95th percentile frame interval in milliseconds.

| Section | Previous | Updated | Previous repeat | Updated repeat |
| --- | ---: | ---: | ---: | ---: |
| Mende | 35.2 / 35.9 | 36.9 / 34.5 | 35.6 / 35.5 | 36.2 / 35.1 |
| Monte Zoncolan | 34.7 / 36.2 | 35.8 / 36.7 | 34.9 / 36.2 | 36.0 / 33.0 |
| Paris | 40.3 / 30.4 | 38.2 / 33.3 | 37.6 / 32.9 | 39.6 / 32.9 |
| Chambord | 38.9 / 31.8 | 40.7 / 29.7 | — | — |
| Cardiff | 41.0 / 31.4 | 40.7 / 32.8 | — | — |
| Naples | 36.6 / 34.1 | 37.1 / 33.6 | — | — |

The initial six-stage average rose from 37.8 to 38.2 FPS. The mean of the per-stage p95 values went from 33.3 to 33.4 ms. We reversed build order on the repeat. Both climbs gained about 1 FPS on average. Paris changed direction on the repeat and its mean p95 grew by 1.45 ms. No interval exceeded 100 ms in the 18 samples. Heat and background load varied, so these short tests do not establish a general speedup or sustained 60 FPS. The timing results apply to the laptop only.

### The Tourmalet summit turn

Stage 18 uses a common station for the road tangent, elevation maximum, summit panel and Géant. Sample the last 50 metres before the pass as well as the first 90 metres after it. On a sharp bend a short blend between the valley floor and the outer hillside can form a wall in the rider's view. The distant terrain rows now blend over a longer stretch of road. The pasture colour and outcrops are set at scene construction. No new per-frame terrain pass is needed.

The revised 20-minute ride crossed the 3,655 m mark at 2,115 m altitude on the reference profile. We measured the moving rider separately from the fixed-step video capture.

| Laptop HD 620, Ultra, full effects and 4,096 px shadows | Scene | Sample | FPS | p95 | Longest frame |
| --- | --- | ---: | ---: | ---: | ---: |
| Straight approach, before the turn change | 1408 × 792 | 13.5 s | 38.5 | 34.6 ms | 45.3 ms |
| New turn and pasture | 1408 × 792 | 13.5 s | 37.8 | 35.1 ms | 73.7 ms |
| New turn, offline touch layout on the same laptop | 1766 × 815 | 30 s | 35.0 | 35.7 ms | 70.6 ms |

Both desktop runs start at 60.1% with a 2.5 s warmup. The touch run starts at 59% with a 5 s warmup and a 780 × 360 viewport at DPR 3. All use the yellow jersey, 445 W, a full bunch and sound. No interval exceeded 100 ms. The two desktop samples suggest a possible frame-time cost for the more open view. Repeat on the same hardware before attributing a change of this size to any one edit. The touch run tests the layout and offline build. Galaxy S23 throughput and sustained thermal behaviour still need a device run.

### Keeping the Tourmalet hillside still through the last turn

A road-relative terrain grid squeezed several hundred metres of relief into a narrow stripe when the road turned nearly parallel to a grid row. We traced the visible triangles through the rider camera. The distant rise now depends on map coordinates relative to the crest. The verge still follows the ridden grade, and the café terrace and statue share the road's bench. The inside bank uses the width perpendicular to the east turn. The slope, pasture colours and locations of the conifers, rock and scrub are baked when the scene loads.

For a reproducible check, serve the bundled review site on localhost. Use `START_FRACTION` with a single stage index to start at a particular point without changing the usual benchmark for that stage. Index 38 selects stage 18 in France. On the reference 20-minute ride, 0.601 puts the camera about 37 metres below the summit along the road before warmup.

```sh
START_FRACTION=0.601 WARM_MS=2500 SAMPLE_MS=30000 RIDE_AUDIO=1 \
  DETAIL=ultra POST=full VIEWPORT=1408x792 \
  node tools/grand-tour-review/benchmark.mjs /tmp/tourmalet http://localhost:5173 38
```

Look at frames 45 m before the pass, 8 m before it and 80 m down the other side. Repeat in 20, 30 and 45 minutes. Keep the altitude panel and sculpture visible, inspect the bank above the snow poles, and check the valley under the mountain silhouettes. Compare the same ride length and power because crowd sections vary with route length.

| Laptop HD 620 with full effects and 4,096 px shadows | Before | After |
| --- | ---: | ---: |
| 30 s at 1408 × 792, FPS / p95 | 35.8 / 36.2 ms | 36.7 / 35.5 ms |
| 13.5 s at 1408 × 792, reversed order, FPS / p95 | 36.5 / 35.6 ms | 39.0 / 33.7 ms |

The 30 s run went from 3,631 to 4,059 m on both builds. Its longest interval grew from 83.1 to 95.0 ms. The offline touch-layout test on the same laptop ran at 35.8 FPS with a 34.9 ms p95 at 1766 × 815. All runs used the full peloton with audio. The scene inventories matched at each duration, including 7,029 climbing spectators and 26 campers on the 20-minute route. None of these short runs establish sustained phone performance.

### The flamme rouge and the road beneath it

The original surface evaluated several noise fields per pixel. The 42 authored stages now use one 256 × 256 RGBA8 tile, about 341 KiB with mipmaps. Its four channels represent flecks, stone chips, binder and longitudinal wear. Two samples at different scales combine them in road metres, so the grain follows the bend and the tyre paths vary over a longer distance. The normal perturbation reads the same chips. The original wet-road shading, repair seams and cobble patterns still run.

The table shows median GPU time for the road draw alone, in milliseconds. These measurements used the HD 620 with the 0.4.3 engine, 1408 × 792, Ultra, full post, a 4096 px sun map and race audio. The diagnostic renderer placed a GPU timer around the road at render order 0.03125. The camera moved for 4.85 s after 2.5 s of warmup. Timing each draw changes submission costs, so use a separate run without timers for frame rate.

| Approach | Original | Filtered |
| --- | ---: | ---: |
| Monte Zoncolan | 1.65 | 1.35 |
| Croix Neuve, Mende | 1.65 | 1.31 |
| Col du Portet | 1.52 | 1.21 |
| Laruns | 1.51 | 1.22 |

The kilometre sign uses the free 32 × 96 pixels beside the climb categories. The poles and fabric share the finish buffers. The marker is last in both buffers so the camera and shadow pass can omit it on the earlier Champs-Élysées circuit. To check a change, seek to 1,019 m before the line and ride through the sign. Repeat one lap earlier in Paris and check for a stray shadow. Check the Portet gallery roof and wall clearance on all three durations. At the finish, check the approach from 38 m out. Use the actual race distance at the selected power to place the camera.

Frame pacing was mixed. We ran the same four approaches in both build orders for 7.5 seconds per ride. The new build ranged from 28.1 to 34.4 FPS, averaging 29.9 FPS across eight runs. The previous build averaged 30.9 FPS with the cooldown repeat below. Mean p95 frame time went from 45.9 to 47.0 ms. Those short runs support a saving in the road shader, but they do not establish a whole-frame speedup.

Record CPU frequency alongside these comparisons. In one baseline Portet run the laptop spent 31 consecutive quarter-second samples near 400 MHz on all four cores. The original build measured 6.3 FPS during that run and 33.7 FPS on the cooldown repeat. Keep both readings with the results. A single throttled baseline would greatly inflate the apparent benefit of any change.

### Animated crowd on the closest row

On the HD 620 a diagnostic flat fragment shader dropped the closest spectators from about 3 ms to 0.4 ms on Zoncolan. Most of the work was in shading overlapping arms and jerseys. On the existing integrated graphics depth path, repeat only the foreground camera buckets with colour writes disabled. The sun uses its own mesh and animation, so its depth cannot substitute for the camera's. Share the camera vertex shader, directional indices, matrices, colours and clock. If a bucket grows, pick up both new instance attributes after culling. Keep the usual shadow casters, the distant rows and the mobile path.

For each frame add the GPU time of the new depth draws to the colour draws **before** finding the median. On Ultra with sound, 4096 px shadows and full post at 1408 × 792, these were the 3.75 s samples after 2.4 s warmup. The figures are milliseconds per frame on the 0.4.3 engine.

| Approach | Original | With depth |
| --- | ---: | ---: |
| Zoncolan | 2.98 | 2.34 |
| Mende | 2.98 | 2.53 |
| Laruns | 1.75 | 1.68 |
| Portet | 2.75 | 2.37 |

For a correctness check, replay the same camera, poses and lighting twice before post-processing. Omit only the crowd depth submissions in the control. Compare all four channels of the scene target before another animation frame. The 20 pairs from those four stages and Paris matched exactly, including one view without a close crowd.

Measure frame pacing with the timers off. On the same laptop we ran Zoncolan, Mende and Laruns for 7.5 s each in both build orders. Mean FPS rose from 30.1 to 31.0, with mean p95 from 46.4 to 45.2 ms. Mende was slower on the reverse run (33.3 to 32.0 FPS). Treat the small overall gain as provisional. These runs precede the extra course geometry and say nothing about Adreno performance.

### The first bell after a quiet section

To reproduce the first use of animated prop shadows, start the 20-minute Portet stage at 0.601 with the peloton. Use 445 W, 2.5 seconds of warmup and 7.5 seconds of riding in Ultra at 1408 × 792. This crosses the Tourmalet summit. The first pair of placard and bell shadows reached the sun map about 6.7 seconds into the sample. In two runs, the longest frames took 138 and 124 ms. Tracing WebGL calls revealed two program links with a grip attribute, followed by blocking program and shader diagnostics.

Include a zero-instance sample for each actual animated prop depth material when parallel compilation is available. Match the sun target, winding and placard map. Three also keys on the presence of scene fog, even for these depth programs. Its shadow pass uses an empty scene. Retain the lights and omit fog only while collecting those keys. Restore fog before returning to the caller, including on failure.

With this warmup, two new HD 620 runs on the 0.4.3 engine averaged 36.9 and 37.9 FPS. Peak frame times fell to 77 and 66 ms. The ride still had 28 bells and 101 placards. A shorter first-use spike remains. These short runs measure the summit transition in isolation. A rider coming up from the start can encounter the same props earlier.

### Count the riders first

Earlier chase recordings and benchmark runs used a group of twelve. The menu default is twenty and the largest field is forty, counting the player. The moving benchmark now defaults to forty. Use `FIELD_SIZE=12` to reproduce the earlier timings. Time trials remain solo. Check `field.size`, `field.opponentsAtStart` and `field.opponentsAtEnd` in the JSON. The opponent count covers the renderer’s active window, including riders behind the camera.

The player already followed the surface beneath the wheels. Opponents followed the centre line height even on the outside of a banked turn. Across 49,296 sampled poses from six courses the largest height difference was 77 mm, near the Tourmalet. Query the two tyre positions on each rider’s lane. Keep the old track pose for gaps and unrelated road decks. A time trial start ramp supplies its own pitch and lift. The two dark tyre contacts and the softer frame shadow use the existing 4,096-texel footprint. Both jersey prints use their existing torso draws.

The game’s antialiased path resolves its scene offscreen, including the direct-view fallback. The last canvas draw is a rectangle. Request a canvas without depth only in that case. The scene, shadow maps and crowd depth passes still use depth. At 2,340 × 1,080 this avoids requesting 2,527,200 logical depth samples. The driver determines physical savings. The lab records the actual WebGL setting in `graphics.canvasDepth`.

Two short matched pairs per course on the HD 620 with engine 0.4.3 used 40 riders, audio, Ultra, full effects, 4096 px shadows and 1408 × 792 throughout. Each sample followed 2.5 seconds of warmup and ran for 7.5 seconds. Reverse build order between rounds. The table shows arithmetic means of the individual run metrics. The second Paris pair was run separately after an interrupted run and a repeated sample that overlapped compilation.

| Course | Baseline FPS | Updated FPS | Baseline p95 ms | Updated p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende | 36.75 | 37.60 | 35.25 | 33.60 |
| Zoncolan | 34.70 | 34.25 | 38.35 | 36.50 |
| Montmartre | 38.95 | 39.45 | 32.45 | 31.20 |

The spectator, camper, bell, placard and gate counts matched within each pair. The small FPS changes went both ways. Slower frames improved in these samples. Two pairs cannot establish a lasting speedup. Leave the existing edge search in place. The alternative FXAA search orders we tested cost more on this GPU.

Use the standalone file for three longer observations. Choose **Fixed** and 40 racers in landscape. The first run under system load started at 32.7 FPS on Mende with 18 intervals over 100 ms. We observed 19 more in warmup. Keep those data and repeat on an idle machine before attributing the slowdown to the course. The isolated run on the same laptop produced the following results after a five-second warmup per course.

| Course | Sample | FPS | p95 ms | Peak ms | Over 100 ms | Opponents at start and end |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 30 s | 34.8 | 37.5 | 80.7 | 0 | 39 |
| Zoncolan | 30 s | 36.5 | 34.8 | 44.4 | 0 | 39 |
| Montmartre | 30 s | 38.0 | 32.9 | 61.8 | 0 | 39 |

These numbers cover the moving race scene and sound, excluding the React dashboard. They remain below 60 FPS. The touch test at 780 × 360 with DPR 3 exercised offline loading, adaptive mode and export on the Intel GPU. Phone performance requires a run on the handset.

## Water visibility and mountain scenery

Check what the renderer drew this frame. Mende has water in the scene even when the camera is inside a crowd on the climb. On the full ride theme, clear a flag when the main scene starts and set it in the water material's draw callback after culling. If no water was submitted, compile the reflection toggle as zero for the colour pass. Keep the existing uniform and full shader for the first frame with water. Queue both programs at startup where parallel compilation is supported. Keep open worlds and other themes on their existing paths.

To check the change, render the colour pass twice from the same frozen inputs before FXAA. Compare all four channels with the reflection uniform enabled and with the constant zero. Readback stalls the GPU, so do this outside timed runs. Also count actual water draws independently. A view with water can still look identical when the surface is occluded or has no usable reflection.

In Chrome on the HD 620 with engine 0.4.3, the 20-minute courses gave 210 samples at 1408 × 792. Sample the benchmark approach, 2.6%, 30%, 71.6% and 42 m before each finish. Use the current simulated course length for each stage. The race starts with the field at the benchmark location where applicable. Seeking to the other samples can leave it behind.

- All 149 views without water draws matched exactly across 166,155,264 pixels.
- All 61 views with water draws used the full shader. Forcing reflections off would have changed 188,925 pixels across 21 of them.
- Grand Colombier, Les Saisies, Mende and Albi switched paths within the ride.

### Keep the detail in the model

The seven additional distant divides use 24 spans and 576 triangles each. Their profiles are hand drawn. The nearer mountains and the separate Portet foothills stay independent. The conifers vary the tips around each branch axis using the existing indices. Ground mountain villages on the terrain triangles and measure slope at the edge of the settlement as well as at the centre. Do this while creating scenery, without drawing random numbers that would change the rest of the ride.

### Ultra on the laptop

These are single short comparisons on Intel HD Graphics 620 with 40 racers, race audio, full effects and 4096 px shadows. The baseline ran in one order and the update in reverse. Each 7.5-second sample followed 2.5 seconds of warmup. The camera, field and route inventories matched, including spectator, camper, bell and placard counts. Separate GPU timer runs measured the colour pass. Neither test includes the application dashboard.

| Course | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Colour before (ms) | Colour after (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Aprica | 30.1 | 34.1 | 46.0 | 42.6 | 3.25 | 2.98 |
| Zoncolan | 30.9 | 33.6 | 43.8 | 42.0 | 3.14 | 2.88 |
| Mende | 30.0 | 34.5 | 44.5 | 41.7 | 3.13 | 2.87 |
| Col du Portet | 29.1 | 36.3 | 48.0 | 39.8 | 3.40 | 3.14 |

The colour pass saved around 0.25 ms across all four climbs. That accounts for a small part of the observed frame rate differences. Total GPU time in the separate profile went up on Aprica and Portet, and down on Zoncolan and Mende. The main scene was the largest GPU cost, at 11.3 to 14.8 ms. The total GPU times of 19.5 to 24.8 ms still exceed the 16.7 ms budget for 60 FPS. Repeat over longer rides and track clocks before claiming a sustained gain.

Log the throttled runs too. Paris initially fell from 35.3 to 6.8 FPS with 45 intervals over 100 ms while CPU frequency stayed at 400 MHz for most of the sample. Trieste showed the same low clock during a separate GPU profile. After 24 seconds of idle time before each Paris run, in reverse order, the baseline reached 37.4 FPS and the revision 38.0 FPS with no such stalls. These are short samples on a shared laptop. They cannot establish sustained speed on a phone.

The working tree uses engine 0.3.2-ride.4. Running that version directly with the same Ultra settings gave 31.5 FPS on Zoncolan, 34.1 on Mende and 31.9 on Portet, with no frame intervals over 100 ms. Keep these separate from the paired results on engine 0.4.3. The offline touch test ran in desktop Chrome and verifies controls and export only.

## Wind, crowds and laptop frame times

The summit flags, local pennants and vertical Paris banners share the same wind calculation in both passes. Their attached edges have zero displacement. A single time uniform drives the folds, so the CPU never rewrites the cloth buffers during a ride. The overhead strings and the small three-stripe flags at sprint and time-trial rails use folded geometry in the existing static batches. The sky uses 64 shared vertices for each 120-triangle cloud. The weather and horizon instance attributes stay in place.

For the nearby riders, composing only visible parts during the existing traversal skipped hidden kit and redundant outline transforms. With a 39-opponent field and 12 close slots, a local CPU test fell from 0.218 to 0.180 ms per update. That is the median of 12 batches of 790 updates per build after warmup. The visible instance transforms, colours and counts agreed on 41 sampled frames through three changes into and out of the time-trial pose. This saves about 0.04 ms of CPU work per frame. The GPU still sets the pace on dense climbs.

### Intel HD Graphics 620

These short samples used the working tree with engine 0.3.2-ride.4, fixed Ultra, 1408 × 792, full effects, 4096 shadows, 40 racers and live audio. The tests used real browser time, 2.5 seconds of warmup and 7.5 seconds of measurement. The screenshot came before the timed window. Run the production review bundle and the same benchmark settings on both revisions.

```sh
DETAIL=ultra POST=full VIEWPORT=1408x792 FIELD_SIZE=40 RIDE_AUDIO=1 WARM_MS=2500 SAMPLE_MS=7500 \
  node tools/grand-tour-review/benchmark.mjs /tmp/ride-flags http://127.0.0.1:5231 34 39 19 41 38
```

The final build ran first in this pair. The baseline ran in reverse order. Spectator, camper, bell and placard counts matched on each stage.

| View | Before FPS | Final FPS | Before p95 | Final p95 |
| --- | ---: | ---: | ---: | ---: |
| Mende | 33.6 | 32.4 | 42.9 ms | 44.1 ms |
| Laruns | 32.0 | 32.1 | 43.8 ms | 44.2 ms |
| Monte Zoncolan | 33.0 | 32.4 | 43.5 ms | 45.3 ms |
| Col du Portet | 33.1 | 32.8 | 41.9 ms | 44.8 ms |
| Paris | 35.8 | 36.6 | 40.8 ms | 39.4 ms |

Mende varied from 27.5 to 31.1 FPS in the two earlier cloth tests, while the two baseline runs gave 29.6 and 34.0. Keep the CPU improvement separate from any change in average FPS. Run-to-run variation is substantial, and the 16.7 ms frame budget for 60 FPS remains out of reach in these samples. For visual coverage, the rider camera checked 144 positions across the 42 short routes, including positions 68 and 19 metres before each sprint or checkpoint.

## Front-row spectators and Ultra lighting

The most visible failure at Laruns came from placing shoes on the underlying terrain even where a raised pavement covered it. The road builder now keeps a small list of the pavement sections it actually drew in each 320 m sector. Projecting each accepted spectator onto the top face, with the same yaw and pitch as the mesh, avoids a fixed offset on bare ground. Do this at build time after choosing the position, so it leaves the seeded crowd layout alone.

For a waving fan, bend the forearm about the elbow first, then turn the upper arm from the shoulder. Apply the same transform to the colour pass, shadow pass and held props. Include the elbow in the reach bound for culling. Smooth normals follow the slope of each ring of the face and limbs. The close model now has separate fingers. The default race shader shades skin and clothing without sampling terrain detail in world space.

For the default race theme, the shared style and facet values become shader constants. This lets the driver skip inactive styles. The program key includes both values. Private uniforms stay live and switching away from the race theme restores the original path. Profile the resulting scene and the whole frame separately. A faster individual draw can coincide with a slower frame.

### Laptop measurements

Repeat the Ultra benchmark command above twice per version. Run the prior flags build first, then the new one with the stage order reversed. Swap builds for the second pair. Each cell below is the mean of two short runs on Intel HD Graphics 620. The p95 columns average the two per-run frame-time percentiles. Use the same 40-rider field, warmup, shadow size, full effects and audio. Keep captures outside the measured window. The riders move relative to one another during the benchmark.

| View | Prior FPS | Updated FPS | Prior p95 in ms | Updated p95 in ms |
| --- | ---: | ---: | ---: | ---: |
| Mende | 34.50 | 36.80 | 36.05 | 34.55 |
| Laruns | 33.20 | 34.30 | 38.35 | 36.85 |
| Monte Zoncolan | 33.90 | 35.35 | 36.85 | 36.25 |
| Col du Portet | 33.75 | 34.80 | 38.65 | 38.55 |
| Paris | 37.70 | 38.75 | 34.05 | 32.55 |

The mean of the ten stage samples per build moved from 34.6 to 36.0 FPS. The first baseline Paris and Portet samples overlapped a test run. Both repetitions are included here. In the second pair alone, the five views averaged 35.7 before and 36.2 FPS after. At this sample size, laptop load and run order matter. Counts matched for racers, village spectators, climb crowds, spectators behind the barriers, camper vans, placards and bells. The rider camera also checked one approach on each of the 42 short routes.

In a separate GPU timer run, median time spent drawing the nearest crowd moved from 2.01 to 1.86 ms at Mende, 1.59 to 1.43 ms at Laruns and 2.10 to 1.91 ms on Monte Zoncolan. The summed GPU timings increased in this instrumented run. GPU timer queries affect scheduling. Use the uninstrumented rides to judge frame pacing. These samples are still well above the 16.7 ms frame budget for 60 FPS.

## Spectator spacing and village frontages

The pole bases were on the ground, but the flag schedule alternated sides at fixed intervals without consulting the crowd beside it. From the rider camera this could put a pole through a person. Keep a small occupancy map while building each sector. Index the people and lamps by whole metres along the track. Only the current and neighbouring metres can matter for clearances below one metre. Vary how far a group stands back, keeping the same race station for bells and crowd audio. Check the actual ground, reserved space and which hand can carry a placard before accepting a new position. Search locally for a flag site after placing the fans. Keep the existing site if the alternatives would obstruct a summit sign or leave the usable shoulder.

Café fittings and balcony decorations use the building's transform, including the vertical scale. The table and parasol rest on the pavement surface. Each stage reuses indexed models for the three new types of scenery. Placement runs during construction, with no neighbour searches in the animation loop.

### Repeating the placement check

With a review server running and the browser test dependencies installed, use the same camera and viewport as the benchmark. The optional audit inspects the source instances before the real-time warmup. Its results go in each stage JSON file under `roadside`. Leave the option off for comparative timing.

```sh
ROADSIDE_AUDIT=1 DETAIL=ultra POST=full VIEWPORT=1408x792 FIELD_SIZE=40 MINUTES=20 WARM_MS=250 SAMPLE_MS=350 \
  node tools/grand-tour-review/benchmark.mjs /tmp/ride-spacing http://127.0.0.1:5231
```

A warning means a horizontal separation under 35 cm. Check pole lean at 1.12 m above the base and count each nearby pole once. Count each pair of people once. Ignore large vertical separations at bridges and switchbacks. This measures static spacing and cannot guarantee clearance for waving hands, placards or moving riders.

Across all 42 short courses, the same opening positions gave these totals for the previous crowd build and the grouped layout. The count includes people along each course and the race stands mounted for that view. Only part of this population is visible at once.

| Measurement | Previous | Grouped |
| --- | ---: | ---: |
| Spectator and walker instances | 278,371 | 278,371 |
| Flagpoles | 8,799 | 8,799 |
| Poles near a spectator | 1,129 | 35 |
| Close pairs of people | 2,688 | 743 |
| Camper vans | 296 | 296 |
| Placards | 1,704 | 1,704 |
| Bells | 340 | 340 |

The visual check used one approach on each stage and three more views in each of 14 villages. Six stages also ran in both longer durations. For timing, the five-view Ultra test above ran twice per build in opposite orders with live audio. The mean moved from 36.09 to 35.41 FPS. The mean of the ten per-ride p95 intervals went from 35.25 to 36.41 ms. Portet and Zoncolan improved in those runs. Mende, Laruns and Paris slowed down.

A second test isolated Paris in a single browser, alternating the two builds in reverse order for the second pair. With four seconds of warmup and 12 seconds of timing, the previous build delivered 39.2 and 38.4 FPS and the grouped layout delivered 39.7 and 39.1 FPS. These measurements cover a longer stretch of road with fewer triangles on average. Keep these separate from the five-stage comparison.

## Direct sunlight on race surfaces

The directional shadow lookup in the Lambert material happened before the renderer calculated how much direct sunlight hit the surface. The five comparison samples can contribute nothing on the side facing away from the sun. Test the same normal and direction that the Lambert light uses. Keep all five samples for a positive dot product, including grazing angles. Keep the light accumulation, ambient lighting, sky bounce and rim lighting on both sides. Casting into the shadow map is unchanged.

[StageLighting](../../src/components/world3d/stage-lighting.ts) makes this change on the race material during shader compilation. The original Three.js chunks stay intact. A custom shader that replaces the Lambert response can wrap light onto the other side of a surface. Leave its lookup alone. Fall back to the standard shader if the expected calculation or directional lookup changes.

### Verify the pixels before timing the ride

A trial that skipped the whole direct-light calculation changed 22 to 95 pixels in each of six frozen views. We rejected that variant. The retained branch only conditions the directional texture lookup.

We compared the working tree's production review bundle on Intel HD Graphics 620 at 1408 × 792. For each of the 42 short courses, start at the benchmark position and then seek to 55 metres before the finish. Hold the simulation, shadow map, camera and pose constant at each stop. Render the original lookup, repeat it as a control, then render the conditional lookup. Read all four channels of the floating-point scene buffer before grading. The control and the conditional lookup both matched the original at every pixel in all 84 views. The finish seeks show the local scenery and do not simulate the other racers travelling the entire stage. This comparison covers those views and that driver.

### Time a separate ride

Keep GPU queries and pixel reads out of the timed interval. For each stage open a fresh tab for each of four runs, alternating which build goes first on successive stages. Reverse the order of the pair on the second pass. Rest for three seconds before each run, warm up for 2.5 seconds and time 7.5 seconds. Use Ultra, full effects, 4096 px shadows, a 40-rider field, live sound and 445 W. Check the original crowd inventories and held objects, display and internal sizes, field size and audio clock in the benchmark JSON.

Each cell averages the two runs for that stage. The last row gives equal weight to all five stages. The p95 entries average the per-run 95th percentile frame times.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 35.85 | 35.80 | 35.45 | 34.45 |
| Ossau · Laruns | 33.55 | 33.60 | 37.15 | 37.45 |
| Carnia · Monte Zoncolan | 33.45 | 34.45 | 38.00 | 34.85 |
| Saint-Lary · Col du Portet | 35.30 | 35.70 | 35.85 | 33.80 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 39.15 | 37.95 | 31.05 | 33.95 |
| Mean | 35.46 | 35.50 | 35.50 | 34.90 |

The first Laruns comparison overlapped a background compression check on the second baseline run. All four CPU cores dropped to 400 MHz and that run averaged 15.3 FPS. The table uses a fresh four-run comparison for Laruns. The CSV retains the first four measurements separately. A short ride through a single section cannot establish sustained speed for the entire course.

On the short Paris runs the updated shader was slower both times. We repeated Paris separately with the opposite build order, a four-second warmup and 14 seconds of measurement. The baseline averaged 39.10 FPS with a mean p95 of 32.05 ms. The updated build averaged 39.55 FPS with a mean p95 of 31.70 ms. This longer window includes more of the road, so its frame times are listed separately.

## Village paving and contact shadows

The route generator now indexes the pitched slabs it actually places. At construction time it intersects the two shoe centres with nearby top faces. The front row can step back up to 36 cm from the lip if both shoes land on the paving and the raised hand still matches. The same instance transform drives the body, carried prop and shadow. The correction adds no work to the animation loop.

All 15,524 village panels in the 20-minute stages share one stone pattern per loaded stage. Its single-channel 384 × 384 tile costs 144 KiB before mipmaps. Colour still comes from the region and the individual slab. The material reuses the terrain's sliding shade texture for people, façades, trees and street furniture. The daytime scene skips painting and uploading light from windows while the open-world headlamp still receives its light grid. Removing unused face groups also lets single-material boxes and cylinders share draw calls across sectors.

We audited all 42 stages by transforming both shoe centres into the horizontal footprint of the rendered top faces. The check compares a centre to the highest overlapping panel and discards vertical gaps over 65 cm. It flags differences above 4.5 cm. It covers the generated village pavement on 38 stages. Milan, Rome, Toulouse and Paris use their own streets. It does not measure toes, bare ground or hand-built plazas.

* Before the change 1,567 of 64,922 tested centres exceeded 4.5 cm. Afterward 36 of 67,526 did. The denominator changed because more shoes are fully on the path.
* The remaining centres above the path were in Cardiff, Grand Colombier, Albi and Libourne. No tested centre was more than 4.5 cm below it. Furniture origins outside tolerance fell from 226 to 2 across the same 9,066 checks.
* The counts of 278,371 spectators, 8,799 flags, 1,704 placards and 340 bells were unchanged across the routes. These totals include spectators and props outside the camera view.

### Laptop timing

Two rides per build per stage on Intel HD Graphics 620, 1408 × 792 Ultra, full effects, 4096 shadow map, 40 racers and audio enabled. Each run used a fresh page, 2.5 seconds of warmup and 7.5 seconds of motion. The order reversed within each stage. These are short samples at the standard benchmark positions. They include roads outside villages. The p95 columns average each run's 95th percentile frame time in milliseconds.

| Stage | Before FPS | After FPS | Before p95 | After p95 | Before calls | After calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 35.30 | 36.00 | 35.80 | 34.80 | 248.00 | 249.00 |
| Ossau · Laruns | 33.65 | 33.35 | 37.60 | 41.75 | 225.00 | 226.00 |
| Carnia · Monte Zoncolan | 35.90 | 35.25 | 35.40 | 35.40 | 248.00 | 247.00 |
| Saint-Lary · Col du Portet | 34.80 | 35.45 | 37.80 | 35.60 | 220.00 | 221.00 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 38.50 | 42.20 | 33.45 | 30.45 | 181.00 | 181.00 |
| Mean | 35.63 | 36.45 | 36.01 | 35.60 | 224.40 | 224.80 |

A separate package cache check overlapped the first updated Zoncolan ride. All four CPU threads then spent most of the second updated ride near 400 MHz. We repeated all four Zoncolan runs after the check finished. The table uses the repeat and the raw log retains the interrupted set separately.

Paris accounts for most of the average improvement. Across the four climbs the mean went from 34.91 to 35.01 FPS. Laruns and Zoncolan were a little slower, and the long frames at Laruns still need investigation. There is no evidence here of a general speedup on crowded climbs.

An isolated daylight test populated the contact grid with 5,478 building and spectator footprints. It advanced 24 m per refresh for 64 refreshes, reversing the build order across ten trials. Every contact texture matched byte for byte. Median time per refresh fell from 1.055 ms to 0.265 ms. This work runs when a grid changes. It saves CPU on those updates and does little for a steady camera between them.

## Road helmets, number sheets and colour grading

The detailed road helmets used to converge to a single point at the back. The normal chase view showed the ends of the ribs as a fan. The new shape ends the ribs at a bridge over the adjustment strap and leaves dark channels between them. The three cuts keep their own shell length, vent spacing and paint. The time trial uses its own helmet. Indexing the rigid head lets the player mesh and its ink outline reuse identical corners without altering the repaintable jersey triangles. For the standard high-detail head, 6,348 triangle corners now reference 1,690 distinct vertices. The original arrays keep their size.

Both poses and the detailed riders share the same 512 × 512 number sheet. The tour palette selects the ribbon, pins and tricolour beneath the number. The red strip remains available for races with no tour palette. Changing position updates a single slot in the number buffer. Changing tours repaints the sheet. No decal geometry or extra draw is needed.

### Measure the final colour pass in isolation

The ride shader checks HDR inputs at the centre, at four surrounding clarity samples and on the two bloom levels. For a finite 32-bit float the unsigned bits after removing the sign are below `0x7f800000`. The largest of the three channel magnitudes detects either sign of infinity and every NaN. A separate three-channel comparison keeps the existing upper limit for large finite values. A boolean selection takes the complete fallback colour for a bad sample. Multiplying invalid inputs by a zero weight could propagate NaNs.

Two tempting changes were slower here. Pairing edge searches in the antialiasing shader changed no pixels but increased GPU time. Several equivalent versions of the colour checks also lost time on the Intel driver. Only the version with a measured benefit went into the ride shader. The substitution requires the exact original block and the ride theme.

To isolate this change, render the same frozen inputs through the old and updated combine functions on the same laptop. Read all four 8-bit channels before antialiasing. First repeat the original to check stability. Interleave both versions in alternating order and time 14 draws per version with GPU queries. Exclude readback from timing. The new helmets and numbers are present in both renders.

* The 42 twenty-minute stages contributed one approach and one view 55 m before the line each. All 93,671,424 pixels matched with no changes on the control repeat. Across the 84 per-view medians the middle value fell from 3.286 to 3.117 ms. The revised pass was faster in 73 views.
* We also sampled the 30- and 45-minute versions of Mende, Laruns, Monte Zoncolan, Col du Portet, Paris and Blois to Chambord. All 24 additional views matched and each route length increased with the selected duration.
* For the exceptional cases, a 512 × 512 WebGL2 integer texture supplied 262,144 RGB bit patterns. The first 4,096 cover all triples from 16 boundary values. The rest are seeded random bits. The test identified 6,048 vectors with non-finite channels and 40,845 more above the finite ceiling. The two shaders returned identical RGBA8 results and every invalid sample selected the expected fallback.

### Time moving rides separately

The laptop ran Chromium on Mesa Intel HD Graphics 620 at 1408 × 792, fixed Ultra, full post-processing, 4096 × 4096 shadows, 40 racers, 445 W and live audio. Each 20-minute route used two short runs per build, reversing the build order. Each run opened a new page, warmed up for 2.5 seconds and recorded 7.5 seconds without GPU queries. Stage counts for racers, spectators, campers, rail supporters and handheld props matched at each starting point. Counts cover the whole stage. A rider sees only part of that population at a time.

The p95 values average the 95th percentile frame interval from each run. Lower values mean shorter waits on the slowest frames. The mean gives each stage equal weight.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 35.50 | 36.25 | 35.20 | 36.45 |
| Ossau · Laruns | 33.90 | 35.05 | 37.15 | 36.20 |
| Carnia · Monte Zoncolan | 35.45 | 34.95 | 35.95 | 36.80 |
| Saint-Lary · Col du Portet | 35.75 | 35.45 | 36.25 | 36.55 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 39.45 | 40.05 | 31.75 | 32.20 |
| Mean | 36.01 | 36.35 | 35.26 | 35.64 |

The four climbs averaged 35.15 FPS before and 35.43 after. The five-stage p95 average moved from 35.26 to 35.64 ms and the longest interval fell from 68.5 to 57.9 ms. No interval exceeded 100 ms. These are small, mixed changes relative to the spread between runs.

Zoncolan was 0.50 FPS slower in the short test. We ran four more rides with the starting order reversed, four seconds of warmup and 16 seconds of measurement each. The two averages were 34.30 FPS before and 35.05 after. Average p95 moved from 37.20 to 35.70 ms. The direction changed between the two experiments. Neither demonstrates a consistent gain or regression.

### Locate the remaining cost

A separate instrumented ride used a 2.4-second warmup and a 4.5-second sample. All values below are medians in milliseconds for the updated game. The CPU column covers wall time inside the renderer, including submission and possible driver waits. It excludes simulation and audio. CPU and GPU work can overlap. The GPU total includes the remaining post-processing passes.

| Stage | CPU in renderer | GPU total | Main scene | Shadows | Colour grade |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 8.90 | 21.42 | 12.79 | 2.88 | 2.83 |
| Ossau · Laruns | 8.90 | 24.16 | 14.85 | 2.96 | 2.96 |
| Carnia · Monte Zoncolan | 8.70 | 21.43 | 13.28 | 2.90 | 2.83 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 6.60 | 17.97 | 9.10 | 2.73 | 2.89 |

At 60 FPS the frame budget is 16.67 ms. The GPU alone exceeded it in every profiled ride. On the three climbs the main scene used 12.79–14.85 ms. In a separate diagnostic on the baseline, drawing the spectator geometry plus its depth pass took approximately 1.63–2.21 ms. The crowd is only one part of the cost. The next measurement should separate hidden scenery from visible scenery in the main pass, while keeping the same people, props, shadows and render size. Any change to draw order needs a pixel comparison at railings, trees, flags and transparent surfaces.

## Compacting the rider buffers

An index can reuse transformed corners while the underlying arrays still contain a record for every triangle corner. The renderer uploaded those unused records for positions, normals and paint. We now assign consecutive indices on first use and gather just those records. The order of the indexed triangles, draw ranges, groups and original 32-bit values stay the same. Indexing skips per-instance and dynamic attributes. Materials that can be repainted per face still require separate corners.

A useful test for this change is to expand each indexed geometry and compare every attribute as 32-bit words. Across 93 indexed parts, 125,322 triangles and 3,383,694 attribute values, every word matched. A second check compared 24 fixed views covering three road and time-trial helmet choices, two levels of model detail, and both close and full views. All four PNG sheets were byte-identical. The outdoor cameras have live animation, so different launch times make those captures unsuitable for a pixel identity test.

The figures below include the attribute and index buffers of each visible geometry once per model, excluding animation matrices and textures. The bunch shares geometries across riders. Multiplying its savings by the number of riders would overstate the benefit.

| Geometry | Triangles | Before, bytes | After, bytes | Saving |
| --- | ---: | ---: | ---: | ---: |
| Player on the road | 19,620 | 2,228,072 | 800,564 | 64.1% |
| Player in a time trial | 25,174 | 2,794,964 | 1,710,392 | 38.8% |
| Shared detailed road rider | 9,114 | 1,041,356 | 366,032 | 64.9% |
| Shared detailed time-trial rider | 5,542 | 631,700 | 189,548 | 70.0% |

A smaller upload is primarily a memory and setup improvement. The index sequence already let the GPU reuse transformed corners. Measure the moving game separately before making a claim about sustained frame rate.

For this comparison we built both versions from the v1.440.0 release source. The three climbs used the same laptop, 1408 × 792 Ultra settings, full effects, 4096 shadows, 40 racers, route positions and audio. Each stage had two runs per version, with 2.5 seconds of warmup and 7.5 seconds of measurement. Order reversed between runs. The p95 columns average each run's 95th percentile frame interval.

| Stage | Before FPS | Packed FPS | Before p95 ms | Packed p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 36.60 | 37.40 | 35.50 | 34.70 |
| Ossau · Laruns | 35.95 | 34.55 | 34.35 | 37.65 |
| Carnia · Monte Zoncolan | 36.20 | 37.40 | 35.65 | 33.30 |
| Mean | 36.25 | 36.45 | 35.17 | 35.22 |

Laruns ran slower in both short comparisons. With the starting order reversed, four seconds of warmup and 16 seconds of measurement per ride, the two runs averaged 35.55 FPS before and 35.45 after. The average p95 interval increased from 35.35 to 36.15 ms. The two longer pairs disagreed on which build was faster. The benefit demonstrated here is lower buffer memory. Frame pacing on busy climbs still needs work.

## Roadside trees on the Tour and Giro

The original depth pass needed 16 nearby trees in a batch of at least 24. At Laruns the spruce batch contained 163 trees, 15 within 65 m and several almost touching the road. It missed the cutoff. The coverage of the closest trees matters more than the size of the forest.

Keep the longer prepass for dense groups. When three trees are within 24 m of the camera in a sparser group, write depth through the last tree within 46 m. The order can change around a hairpin, so retain any intervening instances. Both paths use the same matrices, geometry and wind as the colour pass. Every visible tree still gets the full colour pass. Dithered groups stay out of the depth pass. A separate experiment extending the depth pass to the entire terrain ribbon cost extra time at Mende and Laruns.

Foliage now has a repeating pattern of smaller sprays, independent of the hillside paint. Generate it once from a fixed seed, then let each scene dispose of its own 256 × 256 single-channel tile. The base level costs 64 KiB. Filtering the smaller mip levels keeps the pattern stable in the distance. Mountain trees use a single texture sample. In Paris, Toulouse, Milan and Rome the rider can pass directly under the rounded tree crowns. Strokes stretched across those surfaces with a single projection. Blend the three local projections using the squared components of each vertex normal. Changing the gust or the camera leaves the strokes attached to the branches.

### Check the depth pass separately

Freeze the new foliage, camera, sunlight and rider positions. Draw once with the old depth threshold, repeat as a control and draw with the extra foreground pass. Compare all four floating-point channels before colour grading. The two comparisons each matched across 93,671,424 pixels in 84 rider views, covering the benchmark position and 55 m before the line on every 20-minute stage. Seeking to the line checks the scenery there without simulating the other racers riding the entire course. This comparison checks the depth shortcut in isolation. The new paint and branch shapes intentionally change the image.

In the 14 views where the extra depth pass ran, alternate 18 draws per version and time all tree draws together, including depth. On Intel HD Graphics 620 the mean of the per-view medians went from 1.469 to 1.363 ms. Thirteen views improved. The remaining view changed by 0.002 ms. At Laruns the canopy took 1.806 ms before and 1.416 ms after. At Mende the gain was about 0.05 ms. These are tree timings in stationary views, so measure a separate moving ride.

### Check for failed graphics before trusting FPS

During the review Chromium failed to allocate a command buffer in a temporary directory that had hit a user quota. The simulation kept moving and the renderer still advanced its frame counter against a blank canvas. Moving the test browser profile to a different temporary filesystem restored the same hardware renderer. The review now listens for a lost WebGL context, checks it at the boundaries of the sample and rejects affected runs even after recovery. Intentional losses during startup and mid-ride each failed the test as expected. Keep GL queries and image readbacks outside the regular timed loop.

### Moving rides with the new foliage

Both builds used the compact rider buffers. Each stage ran twice per build in alternating order at 1408 × 792 on Intel HD Graphics 620 with fixed Ultra, 4096 shadows, all effects, live audio, 40 racers and 445 W. Use the same race positions with 2.5 seconds of warmup and 7.5 seconds of measurement. The Paris pairs were repeated after the final change to the avenue trees. The table uses those final pairs. Counts for spectators, riders, placards, bells and campers matched. None of the 16 samples had an interval over 100 ms.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 35.80 | 34.85 | 35.65 | 36.70 |
| Ossau · Laruns | 34.30 | 35.70 | 39.40 | 36.65 |
| Carnia · Monte Zoncolan | 36.50 | 36.40 | 34.75 | 34.85 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 41.05 | 40.65 | 32.35 | 30.75 |
| Mean | 36.91 | 36.90 | 35.54 | 34.74 |

One Paris control sample coincided with an increase in the CPU thermal throttle counter. The average p95 interval across the four stages improved slightly. The small overall FPS difference and the variation between repeats leave the effect on sustained frame rate uncertain.

Mende looked slower in the short test. With the starting order reversed and two 18-second rides per version after four seconds of warmup, the control averaged 37.00 FPS and the update averaged 36.65. The new build lost one pair and won the other. The average p95 interval moved from 34.25 to 33.60 ms. These measurements justify the improvement in visible detail and the saving in tree shading time in close views. They do not establish an overall frame rate gain.

## Let spectators follow the rider

The track position of the rider drives the turn of the head, the lift of the hands and the pitch of a free arm. Share it as one uniform with the stand, the sun shader and the handhelds. Using the camera position would make spectators follow a television camera and cast a shadow in a different pose. A typical spectator picks up the rider between 17 and 27 metres away. The time and amplitude of the reaction vary with the person's stable track position. The CPU never has to animate individual faces.

Measure the inner edge of each hand on both sides. A triangular hand, a square hand and a detailed palm have different contact widths. On odd-sided cross sections the two hands also need mirrored ring orientations. At full compression all three models now meet at the centreline. Use one displacement per arm, weighted from shoulder to wrist. The four corners of its range bound the possible triangle orientations. Test both extremes of mouth opening and allow for the complete 30-degree turn in either direction at the neck. Keep faces that span the collar and neck.

The first version protected turning heads at every distance. In 16 short rides its mean fell from 37.89 to 36.98 FPS. Beyond the longest reaction distance a face is rigid again. Reuse the fixed indices for those distant views. When the rider passes fans seen by a remote camera, protect the moving heads independently of the camera distance.

For each of 42 stages, replay the reference approach and a position 55 metres short of the finish. With the new animation held at the same instant, repeat the HDR render with every spectator triangle restored at the same level of detail. All 93,671,424 pixels matched across those 84 views. The directional indices skipped 4,926,182 triangles in total, including the depth draws. This comparison checks the geometry optimization. It does not compare the old stationary faces to the new animation.

The two distance thresholds used for camera detail depend on each spectator's placement. Store them with the inverse instance transform and invalidate them when the instance matrix changes. Replay the same camera movement over recorded stands of 437 to 1,563 people. Across 16 alternating batches of 240 updates per version, the median cost of sorting and clipping the Zoncolan stands fell from 160 to 148 microseconds. The gain is small compared with the full frame.

### Moving rides with the final distance check

Repeat the four-stage test with the same Ultra settings and duration as the foliage test. Reverse the starting order of the builds. The two samples per build use the same positions, field, graphics settings, ambient audio, props and population. No video capture runs during the timing window.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 36.55 | 37.45 | 37.45 | 34.90 |
| Ossau · Laruns | 35.85 | 35.50 | 35.55 | 35.65 |
| Carnia · Monte Zoncolan | 36.90 | 35.30 | 33.80 | 35.55 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 41.10 | 40.05 | 31.15 | 32.10 |
| Mean | 37.60 | 37.08 | 34.49 | 34.55 |

The new crowd motion cost 0.52 FPS on average. Mende was faster in both pairs, while Paris and Zoncolan were slower. The CPU thermal throttle counter advanced during the faster Zoncolan control run. No sample had an interval above 100 ms. These short runs support a small CPU saving in the sorting step and show a small overall slowdown with the richer motion. The 60 FPS target remains open.

## Skip clear foreground fog and share the corners of city blocks

The two haze weights both vanish in front of the nearer of the live fog boundary and the 400 m height-haze threshold. Branch around only that calculation. The surface lighting in the same shader chunk still runs. Leave the weather uniforms live so that a change in visibility takes effect on the next frame. In an early experiment, reusing additional position values in that same shader affected six HDR pixels on Monte Zoncolan. We dropped that part of the change.

A box has 24 paint vertices because each corner has three face normals and UVs. The camera depth pass and the sun shadow only need eight positions on an opaque, rigid block. Keep all 12 triangles, their exact winding and the original instance transforms. The box owns its depth geometry. Retiring a sector cannot free it while another street still uses it.

In Paris, the first two large building sectors on the approach covered 10,916 instances. In 28 alternating GPU measurements, their median camera depth time went from 0.733 to 0.473 ms. At 55 m to go it went from 0.211 to 0.091 ms. This times only the contiguous facade depth draws.

For each Tour and Giro stage, freeze the same simulation instant at the benchmark position and again 55 m before the line. Rebuild the shadows for both renders. Compare against the original fog calculation and the 24-vertex boxes before tone mapping. The 84 Ultra views included 108,333 foreground depth instances and 76,933 sun depth instances across 82 views with at least one of these draws. All 93,671,424 HDR pixels matched. The stage inventories matched the previous build.

### Moving rides

Use a 1408 × 792 rider camera on the Intel HD 620 with 40 racers, the same spectator populations, live audio, full effects and 4096 shadows. Alternate builds in both orders. Each sample has 2.5 seconds of warmup and 7.5 seconds of measured riding. Average the two results for each build and stage. The last two columns give the mean of the per-ride 95th percentile frame times.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 37.20 | 38.75 | 34.25 | 33.25 |
| Ossau · Laruns | 34.30 | 35.65 | 37.40 | 36.00 |
| Carnia · Monte Zoncolan | 36.40 | 36.50 | 34.20 | 34.85 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 40.75 | 40.45 | 30.70 | 32.30 |
| Mean | 37.16 | 37.84 | 34.14 | 34.10 |

Mende and Laruns improved in both orders. Zoncolan split the two pairs and its p95 rose by 0.65 ms. Paris lost the first pair and won the second. Its mean frame rate fell by 0.30 FPS and its p95 rose by 1.60 ms. No interval exceeded 100 ms. The camera depth saving in Paris is real in isolation. It is too small to establish an improvement in the moving Paris ride. These short tests put the four-stage mean well below 60 FPS.

## Get more variation in the crowd without another draw

The frame budget at 60 FPS is 16.67 ms. In a separate moving profile on the HD 620, the median GPU time for the whole frame reached 21.93 ms on Monte Zoncolan and 21.84 ms at Laruns. The main scene alone took 12.66 and 12.58 ms. The corresponding CPU times for submitting all the render passes were 7.90 and 8.90 ms. These measurements overlap and exclude some simulation and browser work. Adding them would overstate the bottleneck.

Paint the seams, cap shadows and lens gradient once into the existing colour rings of each spectator mesh. Use the same position seed and dye that already survive changes in row detail to vary trousers, shoes, socks and sunglasses. No extra texture, geometry, material or draw is needed. The vertex shader does do some extra arithmetic. The high clouds now follow the stage's fair weather coverage through the existing veil uniform.

### Why the four-direction loop keeps a uniform

The contact shading pass samples opposing directions at half resolution. In Ultra, use a fixed four-iteration loop. Keep the original uniform inside the angle and normalization math. A first attempt to replace it with a literal also changed the rounding of one lookup on Zoncolan. Epic uses the original eight-iteration loop in the same shader. If the engine shader changes shape, leave it alone.

On each of the 42 stages, replay both loops with exactly the same depth input from the approach and again 55 m before the line. Read back the 704 × 396 floating-point render target at both quality settings. All 46,835,712 contact shading pixels matched. The comparison covers this pass only. The new crowd colours and skies intentionally change the final image.

Time the four-direction pass with alternating WebGL GPU timer queries on Mende, Laruns, Zoncolan and Paris. Average the eight camera medians. Time fell from 0.516 to 0.404 ms (21.7% less). That saves about 0.11 ms on a full frame, so normal variation can easily hide it in an FPS comparison.

### Full rides with the new clothing, sky and shading

Use a 1408 × 792 rider camera on the Intel HD 620 with 40 racers, the same spectator populations, live audio, full effects and 4096 shadows. Alternate builds in both orders. Each sample has 2.5 seconds of warmup and 7.5 seconds of measured riding. Average the two results for each build and stage. The last two columns give the mean of the per-ride 95th percentile frame times.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 36.20 | 35.85 | 36.40 | 35.95 |
| Ossau · Laruns | 36.35 | 36.40 | 34.60 | 35.45 |
| Carnia · Monte Zoncolan | 35.30 | 36.85 | 37.45 | 34.80 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 41.15 | 42.10 | 31.00 | 29.80 |
| Mean | 37.25 | 37.80 | 34.86 | 34.00 |

Zoncolan improved in both orders. Mende was 0.35 FPS slower on average, with a 0.45 ms improvement in p95. Laruns was essentially level but its p95 rose by 0.85 ms. Paris split the two pairs. No frame interval exceeded 100 ms. The processor's thermal throttle counter advanced once during the second updated Zoncolan run. Treat the small overall change as an observation from short runs. A stable 60 FPS still requires a much larger saving in the main scene.

## Keep the spectator rows clear without reshuffling the crowd

At 2.73 km on the 20-minute Laruns course, a boulder covered several people just past the polka-dot flag on the right. Counting spectator instances or drawing a box around a rock won't catch that reliably. The same two counts can describe very different views, and the empty corners of a box trigger false alarms.

Keep the original site decision and random draws, including the colour variation. Move the accepted rock before the sector is packed. Allow for the size of the model, measure clearance against all nearby segments of the road and check the new position against the same street, camper and landmark exclusions. If every uphill site is protected, search along the same bank up to 20 metres either way. Interpolate the actual terrain triangle so the foot of the rock stays buried on a slope. This runs at stage construction.

Run the optional audit from the lab with `ROADSIDE_AUDIT=1`. The `roadside.buriedSummitFans` field counts summit spectators whose vertical centre line from 5 cm to 1.70 m above the feet intersects the span of a boulder's triangles. It checks hidden sectors as well. A hand, flag or placard can still extend beyond this test. Audit before warmup and leave it off for performance comparisons.

Across the 42 summer Ultra stages at 20 minutes, 613 people on 11 courses failed the original check. All 132,919 summit spectator transforms matched byte for byte after the placement change. The new placement retained all 10,131 boulders and cleared every tested centre line. An independent projection of the rock triangles onto the ground agreed with the ray test. For the 11 stages that use this rock scatter, both tests also found zero hits among 84,715 summit spectators at 30 minutes and 86,248 at 45 minutes.

On a flag, the exposed lower corner now trails the top hem. Ease the cloth towards the pole when the wind drops and vary the highlight along each crest. Share the deformation with the shadow pass. The hoist remains fixed. No per-flag CPU animation, new mesh, texture or draw is needed.

### Draw the near slope first

Only the dense grids above 48 columns change from 6 × 24 cells per tile to 14 × 8. Smaller tiles in both dimensions improved depth rejection but more than doubled CPU clipping time in a trial. In each band of 16 tiles, skip a plane when it contains the whole band. Use the individual box checks for transformed objects and custom views. Never remove triangles inside a visible tile.

Compare the two index orders on the same scene, with wind, crowd and scenery held fixed. All 93,671,424 HDR pixels matched across the approach and a point 55 m before the line on every stage. This comparison isolates terrain visibility. The cloth and rock placements intentionally change the image.

Alternate GPU timer queries on the terrain draw for 21 samples per version and camera. Separately time CPU visibility over 72 slightly shifted camera frustums. Across 12 cameras on six stages the mean of the GPU medians fell from 0.979 to 0.965 ms. CPU clipping rose from 10.76 to 11.28 microseconds. On Zoncolan the finish cost 0.033 ms more. The Mende approach saved the most GPU time, from 1.122 to 0.977 ms. At the Mende finish the CPU cost rose from 16.7 to 32.6 microseconds. Do not extrapolate the best camera to a complete ride.

### Check the full frame

Use the Intel HD 620 at 1408 × 792 on Ultra with 4096 shadows, full effects, live audio and 40 riders. Alternate both builds in both orders, with 2.5 seconds of warmup and 7.5 seconds of measured riding per sample. The first comparison averaged 37.64 FPS before and 37.10 after. Recheck in reverse stage order after extending the protected site checks. Each cell below averages the two runs of the second comparison, including the per-run 95th percentile frame times.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 36.65 | 38.00 | 36.30 | 32.80 |
| Ossau · Laruns | 36.05 | 36.90 | 35.15 | 34.30 |
| Carnia · Monte Zoncolan | 37.05 | 35.65 | 33.95 | 37.80 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 40.95 | 41.15 | 31.55 | 30.95 |
| Mean | 37.67 | 37.92 | 34.24 | 33.96 |

Mende reversed its initial loss in both repeat pairs. The processor's thermal limit counter rose during its fastest run. Laruns and Paris split their pairs. Zoncolan lost 1.4 FPS in both repeat pairs. No sampled frame in either comparison took over 100 ms. Averaging the two comparisons gives 37.66 FPS before and 37.51 after, with the extra site exclusions only present in the second candidate. This is a visual improvement with no demonstrated overall speedup.

To investigate Zoncolan, run a separate four-pass profile at the same camera. Average the two per-run medians for each version. The flag draw took 0.095 ms before and 0.093 ms after. The rock draw took 0.274 and 0.211 ms. Neither explains the slower rides. With the GPU timers enabled, overall GPU time varied from 19.15 to 21.82 ms across the four runs, and median CPU submission went from 8.3 to 8.7 ms on average. These times overlap. The profile did not reproduce a GPU slowdown or establish the cause. Colour grading at 3.03 ms and shadows at 2.72 ms remain substantial costs against a 16.67 ms target.

## Budget for moving fans on a climb

On the HD 620 a sampled 180-frame profile on Zoncolan spent around 11 ms per frame in the world callback and 16 ms idle. The CPU profile includes sampling overhead. Idle time between callbacks is not a GPU timer. Forcing a WebGL flush after shadows and again after the scene cost CPU time. Flushing once after the scene gave mixed results. Leave submission to the driver and measure individual GPU passes directly.

### Group the checks in the colour pass

Full Ultra combines two bloom textures and computes clarity from the centre pixel and four neighbours. The usual input is finite, non-negative and no brighter than 64. In each group, take the unsigned maximum of the original floating point bit patterns. A maximum at or below `0x42800000u` proves every component in that group is already safe. Signed zero, negative numbers, NaNs, infinity or a hotter value all take the existing fallback. Keep the samples outside the new branch for texture derivatives. Keep the original addition order, weights, fallbacks and centre colour. Only apply the substitution if both expected shader expressions and wide bloom are present.

Compare both shaders against the same frozen inputs before FXAA. On 42 stages at 20 minutes, compare the approach and 55 m to go at 1408 × 792. All 93,671,424 output pixels matched in RGBA8. These are rider views, not full rides. As a separate check, rotate 15 test patterns across the seven taps and the three colour channels. The eight stress views also matched, including at the neighbours of 64.

Alternate the two shaders for 19 GPU timer queries each per camera and discard disjoint measurements. Across 12 cameras the median of the per-camera medians went from 3.258 to 2.835 ms. The median paired saving was 0.386 ms. Eleven cameras improved. At the Paris finish the median rose from 3.260 to 3.393 ms.

### Spend the saving on the people beside the rider

The new runner uses 41 rounded parts in one instanced draw shared by all runners per pass. Use the integral of forward speed as the step clock. At cruising speed the ankle moves back at the same speed as the hip moves forward for 32% of a 2.22 m cycle. Sample the local grade, solve the knee position and tilt the shoe against the slope. When a fan is waiting or has stopped, skip matrix writes only if both the occupant of the slot and the pose time match. A seek or a fan leaving the frame can move somebody else into that slot. Test this by changing the visible set on a 12% grade.

Roadside stones also changed. The same two filtered rock samples now use a smaller scale and shading relative to the foot of the stone. The huge distant cliffs retain their existing scale. The full image is intentionally different from the previous build.

### Time the whole ride separately

For each location on the Intel HD 620, alternate the old and new builds in both orders. Use the 20-minute route, 445 W, 40 racers, 1408 × 792, Ultra, full effects, 4096 shadows and live audio. Warm up for 2.5 seconds, then sample 7.5 seconds per run. Match the starting distance, graphics, field, roadside and held-item counts. This table averages two runs per build per location, including the per-run p95 frame interval.

| Stage | Before FPS | After FPS | Before p95 ms | After p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Carnia · Monte Zoncolan | 36.75 | 36.60 | 34.80 | 34.40 |
| Mende · Croix Neuve | 38.40 | 38.55 | 34.65 | 32.95 |
| Ossau · Laruns | 35.60 | 35.80 | 36.25 | 36.80 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 40.55 | 42.60 | 32.35 | 29.65 |
| Mean | 37.83 | 38.39 | 34.51 | 33.45 |

Across the 16 measured runs no frame exceeded 100 ms. Two samples per build at each location give a spot check. Most of the average benefit came from Paris. On the three climbs, the mean moved from 36.92 to 36.98 FPS. Laruns had a slightly worse p95 even as its mean FPS improved. The more detailed runners added about 32,000 submitted triangles per frame on Zoncolan and Mende. The full ride absorbed most of the colour saving on climbs, with no change in population or resolution. A 60 FPS target still requires the whole frame to fit in 16.67 ms.

## Target 30 FPS and measure delivery

The 30 FPS choice is a cadence target. A slow GPU or a busy compositor can still miss a frame. Keep the uncapped option for riders who prefer it and for throughput profiling.

### Deadline timer

Start the first deadline near the browser clock on a 60 Hz display, then carry forward the fractional part of 1000 / 30 ms. Schedule the next draw before starting the current one. After a significant miss, start a fresh period to avoid a fast catch-up frame. Submit timed WebGL draws with a non-blocking flush. Return to animation callbacks for the loading screen, preview, pause and finished state. A visibility change resets the clock and a disposed scene cancels its pending wake-up.

The simulation uses the real elapsed time with the original 50 ms safety limit. Keep the measured intervals in the HUD. For automatic graphics, an on-time frame includes deliberate idle time. Use measured work when available, a neutral estimate when GPU queries are unavailable and the elapsed interval on missed deadlines. The cap itself changes no detail tier, shadow size, crowd placement, rider count or audio mix.

### Reproduce the comparison

With the Vite review page served locally, run each setting separately. Omit FRAME_RATE for the previous uncapped throughput test. Enable GPU profiling only in a separate run. For manual checks the query settings are `w3dfps=30` and `w3dfps=uncapped`.

```sh
for rate in uncapped 30; do
  FRAME_RATE="$rate" DETAIL=ultra POST=full RIDE_AUDIO=1 FIELD_SIZE=40 VIEWPORT=1408x792 MINUTES=20 WARM_MS=2500 SAMPLE_MS=8200 \
    node tools/grand-tour-review/benchmark.mjs "/tmp/ride-$rate" http://localhost:5173 19 34 39 41
done
```

Use the same rider, power (445 W) and camera station. Alternate which mode starts first across locations. Verify the scene and output dimensions, 4096 shadows, 40 racers, the inventories of roadside people and held items, and active sound. Each row here is one short sample per mode on the HD 620 with hardware rendering in headless Chrome.

Measure three clocks. Draw starts track the game update. Submissions track when the game finishes issuing render commands. The browser observer counts at most one new draw per animation callback. It can miss intermediate draws. None of these directly measures physical monitor scanout.

| Stage | Draw starts FPS | Submitted FPS | Browser FPS | Browser p95 ms | Browser gaps 30–37 ms | Longest browser gap ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan, uncapped | 34.0 | 34.0 | 34.0 | 41.4 | 22.9% | 64.9 |
| Monte Zoncolan, 30 FPS | 30.0 | 30.0 | 29.2 | 45.0 | 66.7% | 69.9 |
| Mende, uncapped | 37.2 | 37.2 | 37.2 | 38.3 | 14.1% | 59.1 |
| Mende, 30 FPS | 30.0 | 29.9 | 29.8 | 41.4 | 73.1% | 48.6 |
| Ossau · Laruns, uncapped | 35.5 | 35.4 | 35.4 | 41.2 | 17.2% | 52.8 |
| Ossau · Laruns, 30 FPS | 30.0 | 29.9 | 28.8 | 46.2 | 61.9% | 120.9 |
| Paris, uncapped | 39.0 | 39.1 | 39.1 | 35.1 | 16.5% | 48.4 |
| Paris, 30 FPS | 30.0 | 30.0 | 29.7 | 40.3 | 76.2% | 65.4 |

Across the four timed routes with the target on, 99.9% of draw starts fell in the 30–37 ms band. The browser counted 29.36 FPS with 69.5% of gaps in that band, compared with 36.41 FPS and 17.6% uncapped. The browser p95 went from 39.6 to 43.4 ms and the standard deviation rose from 6.14 to 6.92 ms. More frames arrived close to 33.3 ms, but the long gaps got worse. The two additional Auto tests on Zoncolan and Mende retained full effects and 1408 × 792.

Laruns had a 120.9 ms browser gap while no draw submission interval exceeded 54.2 ms. A separate 8.5 s Chrome compositor trace on the same section recorded 30 draws per second and 28.5 displayed frames per second with a longest display interval of 83.1 ms. The uncapped trace recorded 33.5 displayed frames per second and a longest interval of 59.1 ms. Trace overhead and run-to-run variation matter. Use the browser and compositor measurements alongside the game clock before claiming a stable lock.

A 30-second repeat on Laruns covered 342 m with all 40 riders, 10,081 summit fans on the route and full effects. It yielded 900 draw intervals but only 844 browser intervals. Draw starts averaged 29.99 FPS with a 34.3 ms p95. Browser observations averaged 28.12 FPS with a 57.2 ms p95 and an 80.6 ms maximum. Use that longer test to check improvements in presentation. A stable simulation by itself did not guarantee even delivery.

## Measure displayed frames in Chrome

Compare the game clock with Chrome's compositor. A new draw can replace a pending frame before the compositor presents it. The game can then report 30 FPS while the rider sees uneven motion.

The deadline timer and the refresh scheduler both target one draw every 33.33 ms. The timer schedules the next draw independently of the browser. The refresh scheduler checks a fractional deadline at each animation callback. It accepts a callback up to 4 ms early, keeps at least 22 ms between draws, carries at most 10 ms of lateness and starts a fresh period after a stall. Skipping a callback does not advance the simulation clock. The next draw uses elapsed time with the existing 50 ms limit.

### Laptop comparison

Hardware-accelerated headless Chrome, Intel HD Graphics 620, 1408 × 792 at DPR 1, Ultra, 4096 shadows, 40 racers and live audio. Both versions used the same route marker, 20-minute variant, 445 W, crowd inventory, rider camera and full effects. The two Auto checks also retained full effects. The first four rows pool two 8.8-second samples per scheduler with 2.8 seconds of warmup, reversing the starting order for the repeat. Each extra row is one pair. The 1080p rows used a 1920 × 1080 viewport at DPR 1, reversing the starting order for the repeat. The longer Laruns test used 4.2 seconds of warmup.

| Course | Timer FPS | Refresh FPS | Timer p95 ms | Refresh p95 ms | Timer >50 ms | Refresh >50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | 29.46 | 28.83 | 46.8 | 48.3 | 3.5% | 4.1% |
| Mende | 29.94 | 29.84 | 44.4 | 44.6 | 1.7% | 1.5% |
| Laruns | 28.85 | 29.54 | 48.6 | 46.2 | 4.7% | 1.7% |
| Paris | 29.91 | 29.63 | 44.8 | 46.0 | 2.1% | 1.5% |
| Mende · Auto | 28.68 | 29.75 | 53.7 | 43.3 | 6.0% | 1.1% |
| Zoncolan · Auto | 29.37 | 29.30 | 47.0 | 46.7 | 3.5% | 3.1% |
| Laruns · 30 s | 28.80 | 29.07 | 49.0 | 46.4 | 4.4% | 3.2% |
| Mende · 1080p | 8.62 | 24.36 | 211.0 | 59.9 | 97.3% | 18.7% |
| Laruns · 1080p | 8.05 | 22.99 | 185.7 | 60.2 | 100.0% | 20.8% |
| Mende · 1080p repeat | 13.58 | 24.23 | 158.4 | 56.7 | 68.9% | 17.4% |
| Laruns · 1080p repeat | 3.97 | 23.01 | 370.9 | 60.1 | 100.0% | 21.3% |

Across the eight short full-effects samples per scheduler, the share of gaps over 50 ms changed from 2.99% to 2.22%. Displayed FPS went from 29.54 to 29.46. The longest gaps were 81.4 and 83.0 ms. The largest improvement came at 1080p. Across the four samples per version on Mende and Laruns, the timer averaged 8.55 displayed FPS and the refresh scheduler averaged 23.65. The refresh scheduler is the new default for the 30 FPS setting. It still falls short of a steady 30 at full resolution. At 1408 × 792, Laruns had fewer gaps over 50 ms, while Zoncolan had more.

### Reproduce a display trace

With the review page served locally and the e2e packages installed, run the following command from the app directory. Compare one browser page at a time. Repeat on the same laptop, with the same power state and warmup. Change SAMPLE_MS to 30000 and WARM_MS to 4200 for the longer sample. Use POST=auto for the Auto checks.

```sh
DISPLAY_TRACE=1 FRAME_RATE=30 DETAIL=ultra POST=full VIEWPORT=1408x792 \
  FIELD_SIZE=40 RIDE_AUDIO=1 WARM_MS=2800 SAMPLE_MS=8800 REST_MS=1800 \
  node tools/grand-tour-review/benchmark.mjs /tmp/ride-display http://localhost:5173 39 34 19 41
```

The optional trace adds `display` to each JSON result. Its `intervals` are milliseconds between consecutive, distinct `Display::FrameDisplayed` timestamps inside the ride sample. The top-level intervals still describe the animation callback that observed a draw. Keep `GPU_PROFILE` off for this test. Tracing itself has a cost. Chrome's compositor events are a proxy for delivery and cannot measure physical screen scanout. Compare multiple runs before drawing conclusions about stutter.

## Village materials and the cost of clearing a buffer

In the rider view, a horizontal ground texture turned into long vertical streaks on buildings. The new village shader maps its fine detail along the eaves and up the roof pitch. A single 256 × 256 RGBA tile stores masonry, timber, clay and limewash. Slate uses smaller masonry courses. The building mesh stores the finish in an unused byte of the existing window coordinates on opaque faces. Window groups, glazing and lamps keep their original coordinates. The shader substitutes this lookup for a fine ground sample. It keeps the broad painted wash.

The visual check used two 1920 × 1080 summer views on each of the 42 routes, at the benchmark marker and 55 m before the line. The tracked spectator, camper, tree and rider counts matched in the two builds. A route count includes people beyond the camera.

### Which clears can be skipped

Only skip a clear on a private colour buffer that an opaque full-screen quad will completely overwrite. Check all destinations during preparation because the blur shader alternates targets. At draw time, keep the clear if a scissor is enabled or the viewport covers only a portion of the target. Preserve all scene and canvas clears. Leave the existing sun depth clear in place.

On the HD 620 at 1080p, alternating clears on and off in the profiler reduced median ambient occlusion time from 0.793 to 0.710 ms at Laruns and from 0.782 to 0.716 ms at Mende. The four blur draws together saved about 0.02 ms. Differences elsewhere were mixed. The main scene alone took about 22–23 ms on those routes in an earlier GPU profile. These savings are small relative to a 33.3 ms frame budget.

To check coverage in the running game, fill the destination with opaque green, draw the pass and read back its floating-point pixels. Repeat with transparent magenta and identical inputs. The two results agreed at every pixel across 48 draws on the four routes, with two camera positions per route and six eligible draws per position. This test isolated the clear behaviour from the intentional material changes.

### Display timing with both changes

Both builds used the 30 FPS refresh scheduler, Ultra, full effects, 4096 shadows, 40 racers, the same power and camera, and audio on. Each build had a fresh page per route, three seconds to warm up and 8.3 seconds of Chrome display tracing. The starting build alternated between stages. The second resolution reversed the route order. The combined rows pool the first four pairs per resolution. The final two rows repeat the climbs at 1080p with the starting order reversed. A smaller p95 means shorter gaps near the slow end of the sample.

| Section | Before FPS | After FPS | Before p95 ms | After p95 ms | Before >50 ms | After >50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Laruns · 1080p | 22.32 | 20.97 | 60.5 | 66.6 | 25.4% | 40.5% |
| Mende · 1080p | 23.13 | 24.06 | 61.6 | 59.6 | 24.5% | 17.6% |
| Monte Zoncolan · 1080p | 22.71 | 22.62 | 61.8 | 62.7 | 22.3% | 25.1% |
| Paris · 1080p | 25.52 | 26.91 | 53.6 | 49.9 | 9.5% | 4.9% |
| All four · 1080p | 23.42 | 23.65 | 60.1 | 60.8 | 20.1% | 20.8% |
| Laruns · 792p | 29.33 | 28.80 | 45.3 | 47.8 | 2.5% | 4.6% |
| Mende · 792p | 28.72 | 29.01 | 51.1 | 48.5 | 5.5% | 4.2% |
| Monte Zoncolan · 792p | 28.63 | 28.69 | 48.1 | 51.4 | 3.4% | 5.5% |
| Paris · 792p | 29.79 | 29.48 | 44.5 | 47.5 | 1.6% | 3.7% |
| All four · 792p | 29.12 | 28.99 | 47.3 | 48.5 | 3.2% | 4.5% |
| Mende · 1080p repeat | 23.87 | 23.04 | 57.9 | 60.6 | 18.8% | 18.9% |
| Laruns · 1080p repeat | 22.58 | 23.04 | 59.4 | 61.7 | 24.1% | 18.9% |

The laptop’s thermal throttling counter advanced during the runs. Reversing the order flipped the FPS difference for both Laruns and Mende. The results show no repeatable whole-frame improvement. At 1408 × 792 the updated version averaged 28.99 displayed FPS with 4.47% of gaps over 50 ms, up from 3.21%. Mende recorded a 91.8 ms gap between draw starts and a 101.3 ms peak between displayed frames. Investigate both scheduling and drawing stalls before attributing the misses to presentation. At 1920 × 1080 about one in five gaps exceeded 50 ms in both versions. Neither resolution sustained a 30 FPS lock.

## Frame delivery on Intel integrated graphics

A gap between submissions includes the time before the next draw starts and the time it takes to submit that draw. The benchmark now computes both using the existing timestamps after the timed ride. With FRAME_RATE set, the JSON field `pacing.work` holds milliseconds spent inside each draw, including any driver stalls. Entry `pacing.wait[i]` runs from submission i to the next start. Add it to `pacing.work[i + 1]` to reconstruct `pacing.submits[i]`. The `pacing.slow` list records gaps over 50 ms, the zero-based draw index and its start time relative to the first timed draw. Waiting includes deliberate pacing, browser scheduling and any other work between draws. Keep collecting display traces because the GPU can still be busy after submission.

On the HD 620, a 14-second diagnostic on Laruns measured 2.5 ms median for the updates before drawing and 9.9 ms median for drawing and submission. One frame spent 52 ms in the latter portion alone. We tested explicitly flushing WebGL commands at the end of a paced draw. This queues pending work without waiting for completion. It does not change the simulation, pixels, crowd count or refresh target.

Both runs used the 30 FPS refresh scheduler, Ultra with full effects and 4096 shadows, 40 racers, the same power, camera and route markers, and live audio. Each measurement used 2.5 seconds of warmup and 8.2 seconds of Chrome display tracing. The 1408 × 792 rows pool two trials in opposite orders per route. The 900p and 1080p rows used a single pair per route with the order alternating between routes. Comparisons are against the regular submission path at that same size.

| Section | Normal FPS | Flush FPS | Normal p95 ms | Flush p95 ms | Normal >50 ms | Flush >50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Laruns · 1408 × 792 | 27.97 | 29.03 | 52.5 | 47.0 | 7.42% | 2.95% |
| Mende · 1408 × 792 | 29.31 | 29.41 | 47.8 | 45.1 | 4.18% | 2.91% |
| Monte Zoncolan · 1408 × 792 | 29.02 | 28.81 | 48.9 | 49.0 | 4.20% | 4.46% |
| Paris · 1408 × 792 | 29.23 | 29.41 | 48.1 | 47.4 | 3.14% | 3.73% |
| All four · 1408 × 792 | 28.88 | 29.16 | 49.7 | 47.4 | 4.71% | 3.51% |
| Laruns · 1600 × 900 | 28.02 | 28.52 | 47.1 | 49.7 | 2.18% | 3.86% |
| Mende · 1600 × 900 | 28.74 | 28.16 | 49.0 | 49.4 | 4.26% | 4.35% |
| Both climbs · 1600 × 900 | 28.38 | 28.34 | 47.8 | 49.4 | 3.23% | 4.10% |
| Laruns · 1920 × 1080 | 20.86 | 22.78 | 64.1 | 59.2 | 40.35% | 18.28% |
| Mende · 1920 × 1080 | 25.15 | 23.17 | 53.5 | 62.4 | 12.14% | 24.87% |
| Monte Zoncolan · 1920 × 1080 | 22.79 | 22.47 | 61.4 | 59.8 | 25.67% | 25.54% |
| Paris · 1920 × 1080 | 25.65 | 26.40 | 52.1 | 51.5 | 9.52% | 6.94% |
| All four · 1920 × 1080 | 23.61 | 23.70 | 60.7 | 59.0 | 20.93% | 18.45% |

At 1408 × 792 the share of gaps over 50 ms fell in both trials on Laruns and Mende. It increased slightly on Zoncolan and Paris when pooling the two trials. The four-route p95 went from 49.68 to 47.40 ms. A separate experiment admitting more early callbacks had a 104 ms gap on Zoncolan. We kept the original callback rule.

At 1600 × 900 the flush increased long gaps on both climbs. At 1080p the direction differed between Laruns and Mende. We therefore limited the change to 30 FPS riding on integrated Intel graphics with at most 1.12 million output pixels. This check only chooses how to submit work. It never resizes the canvas. The 900p and 1080p flush columns show experiments excluded from that change. Heat, scheduling and route timing affect the results. None of these tests establish a steady 30 FPS lock.

## Keep cloud lighting out of the frame loop

For the Tour and Giro, we integrated sunlight through four small cumulus volumes ahead of time. Run `node tools/grand-tour-review/bake-cumulus.mjs` to rebuild the 512 × 320 texture. The RGB channels hold directional lighting and alpha holds opacity. The vertex shader weights the channels using the current sun, sky and fog. A single filtered sample gives the surface light and soft edges. The original cloud mesh is available while loading and on failed requests.

Each instance now uses four triangles in place of 120. Keep the compacted transforms and haze values together when drawing the distant banks first. Leave the persistent weather and ground shadow data in route order. A triangle count alone can mislead here. Soft edges require blending and the sky dome still shades pixels behind the clouds.

### Measure the cost in the same frame

We rendered the opaque and soft cloud versions in alternating order at a fixed rider position, holding the sun shadow map, scene and camera still. Each number is the median of 36 GPU queries for the main scene at 1920 × 1080 on the Intel HD 620. This excludes the shadow pass and final effects. The last column uses the median of the paired differences. GPU clocks varied during these runs. In Mende the middle half of the paired differences ranged from −2.81 to +5.45 ms, so the exact size of a small change is uncertain.

| Section | Original scene, ms | New scene, ms | Paired change, ms |
| --- | ---: | ---: | ---: |
| Laruns | 15.07 | 15.60 | +0.13 |
| Mende | 22.96 | 23.34 | +0.16 |
| Monte Zoncolan | 17.12 | 17.42 | +0.17 |
| Paris | 12.25 | 12.29 | +0.06 |
| Carlisle | 18.82 | 20.06 | +0.62 |

### Check what the rider sees

We measured Chrome display intervals separately with the 30 fps setting, Ultra, full effects, 4096 shadow maps, audio and 40 racers. Each pass used 3 seconds of warmup and 8.3 seconds of riding. The order alternated between stages. The repeats reversed the first order on Mende and Carlisle at 1920 × 1080. The five-section rows pool individual intervals from the first pass only. The display trials preceded a final fix to keep light from wrapping across the sides of each texture tile. That fix changed 660 texels. The fixed-camera timings and screenshots include it.

| Sample | Before fps | After fps | Before p95, ms | After p95, ms | Before over 50 ms | After over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Five sections at 1920 × 1080 | 22.70 | 22.40 | 62.8 | 62.5 | 25.77% | 28.54% |
| Five sections at 1408 × 792 | 29.24 | 29.03 | 46.0 | 46.8 | 2.06% | 2.17% |
| Repeat, Croix Neuve | 23.75 | 23.65 | 59.7 | 59.6 | 17.35% | 19.90% |
| Repeat, Carlisle | 21.75 | 22.19 | 63.4 | 62.1 | 26.11% | 20.65% |

Treat this as a visual change. The full-HD runs still exceed the 33.3 ms budget and results on this laptop vary between runs. In a separate fixed-camera test we also tried drawing terrain depth ahead of the peloton. Output matched, but the additional draw cost 0.60–0.79 ms across the three climbs, so we left it out.

## Batch the player’s outlines and measure the actual ride

The race camera used to submit 17 back-face outlines and 17 double-sided shadows for the moving parts of the road bike and rider. The jersey colours change, and the cranks, wheels and limbs all move. The local positions, normals and indices stay fixed. Join those once and send an array of transforms for each view. Calculate each view matrix on the CPU before rounding to float32 to preserve small details far from the origin. Keep the two original extrusion widths for the colour pass. The sun needs the original surface, with both windings and no extrusion.

Only parts marked by the bike builder and accepted by the existing shadow checks participate. The time-trial switch hides the first ten parts together, so advance the draw range past them. Seven parts remain shared with the road bike. The additional time-trial meshes and the original coloured surfaces retain their own materials, animation and visibility.

### Verify the rendering work

We compared the same frozen pose with the original shells enabled and with the combined mesh enabled. At 1920 × 1080 on Ultra, we checked the review section and 55 metres before the line on every 20-minute stage. All 84 HDR images matched across 174,182,400 pixels. Triangle counts matched at each position. We also compared each texel of the 4096² sun depth texture at both positions on Mende, Laruns, Zoncolan, Paris, Carlisle and Monza–Milano. All 12 maps matched.

Across the 84 views, the combined mesh saved 16.7% of scene draws, counting shadows and excluding post-processing. It saved 32 calls per road view and 12 per time-trial view. Mende went from 245 to 213 calls for 1,675,242 triangles. To isolate the cost we replayed the two passes on the Intel HD 620, alternating their order for 24 pairs with eight repetitions per timing. The five road scenes saved about 0.1 ms of CPU submission time combined per frame. GPU time for those two passes stayed close to 0.04 ms in total. Small values in the CPU measurements can round to zero at the browser timer's resolution.

### Check the 33.3 ms budget

We timed Chrome display intervals with the 30 fps setting, full effects, 4096² shadows, audio and 40 racers. Each trial had 3 seconds of warmup and 8.3 seconds of riding. We alternated build order across the five road sections and ran two of them again at 1080p with the order reversed. Each aggregate pools the measured intervals. The repeats are separate.

| Sample | Before fps | After fps | Before p95, ms | After p95, ms | Before over 50 ms | After over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Five sections at 1408 × 792 | 29.25 | 29.24 | 45.59 | 45.77 | 1.74% | 2.64% |
| Five sections at 1920 × 1080 | 22.08 | 21.93 | 62.02 | 63.49 | 33.01% | 33.22% |
| Repeat, Mende at 1080p | 23.15 | 23.27 | 62.82 | 61.31 | 25.52% | 21.24% |
| Repeat, Laruns at 1080p | 23.10 | 22.88 | 60.46 | 60.62 | 18.32% | 24.34% |

The isolated CPU saving did not yield a consistent frame-rate gain. Mende improved from 29.50 to 29.76 fps at 1408 × 792, but Paris had a 112 ms hitch and Laruns had more frames over 50 ms. The two 1080p trials varied more between runs than between builds. Continue measuring displayed intervals alongside CPU and GPU time.

One tempting shortcut was to drop the spectator depth pass. On fixed views it increased the cost of drawing the crowds on all five tested sections. Mende rose from 2.885 to 3.790 ms and Paris from 2.201 to 2.891 ms. Keep that pass and the full crowds.

## Shared scenery and rider rendering

The race, scenic and open-world branches of [createWorld](../../src/components/world3d/world-scene.ts) now use the same asphalt grain and tyre wear, directional cloud lighting, rider outline batching and ride-theme shader constants. Weather, vegetation, landmarks and the race palette still come from each ride. The separate Atelier and streamed World v2 renderers have their own pipelines.

Adjacent clouds in a bank often point in almost the same direction. Choosing their shapes from heading alone repeated the same silhouette. The [sky shader](../../src/components/world3d/sunlit-clouds.ts) now chooses from four projections and their reflections using a stable cloud width, or a fixed haze value for a growing distant bank. Reflecting the illumination channels too keeps the sun on the correct side. A softer base lets the next layer show through. The atlas still takes one filtered sample per fragment.

### What can safely disappear

A single long cliff mesh can cost over 11,000 triangles. Give detailed scenery individual padded bounds even when the group is small. A bend can hide several sections behind the near hillside. [RidgeCover](../../packages/terrae-worlds/src/shared-scene/ridge-cover.ts) tests whether the edges of a continuous opaque slope surround the entire projected box with clearance, and whether that slope is well in front of it. It rejects ambiguous cases, including interrupted circuits and changing terrain meshes. Recompute the test from the current eye before each camera pass. Keep the shadow test independent.

Before the last cloud refinement we compared full 1920 × 1080 HDR buffers at a race section and 55 metres from the line on every 20-minute stage. We also took ten raised or turned views on each of seven stages. The reference used the previous group visibility rule in the same frozen scene. Each of the 154 views matched twice, first with individual bounds alone and then with terrain cover added. This comparison isolates landform visibility. The new sky and road finish are intentional visual changes.

Across the 84 standard views the two tests together saved 1,086,593 camera triangles in total. 34 of 42 stages saved triangles in at least one of the two views. The benefit varies with the route. Carlisle's race view went from 1,492,779 to 1,306,955 while Mende went from 1,263,142 to 1,262,026.

### Alternating runs before the last cloud refinement

We tested the Alps, Costa Brava, Outback, Japan, Tuscany and Norway alongside Carlisle, Mende, Monte Zoncolan and Laruns on the Intel HD 620 laptop. We alternated build order. The race samples kept 40 riders and the same spectator, sign, camper and bell inventories. We fixed Ultra, full effects and 4096² sun shadows, enabled audio and confirmed the requested scene and output sizes. The six solo views each saved 32 draw calls per frame with the combined player outline and shadow.

We pooled Chrome display intervals within each group. The 1408 × 792 samples ran for 6.2 seconds after 2.3 seconds of warmup. The 1080p samples ran for 7.9 seconds after 2.45 seconds of warmup.

| Group | Before FPS | After FPS | Before p95, ms | After p95, ms | Before over 50 ms | After over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Solo at 1408 × 792 | 28.75 | 29.35 | 47.33 | 45.54 | 2.63% | 1.65% |
| Race at 1408 × 792 | 29.24 | 29.19 | 44.53 | 46.36 | 1.39% | 2.35% |
| All at 1408 × 792 | 28.95 | 29.29 | 46.07 | 45.81 | 2.13% | 1.93% |
| Solo at 1920 × 1080 | 23.17 | 23.90 | 61.92 | 60.49 | 22.56% | 20.09% |
| Race at 1920 × 1080 | 22.78 | 22.88 | 59.98 | 60.49 | 22.95% | 22.16% |
| All at 1920 × 1080 | 23.01 | 23.49 | 60.79 | 60.49 | 22.71% | 20.90% |

A file indexing job ran during part of the 1080p test. We repeated the Japan, Outback, Costa Brava and Carlisle pairs after indexing, and retested the Alps in reverse order. The table uses those repeats. The other five pairs come from the original run. Clock and temperature changes remain a source of variation. Short averages near 30 FPS still include frames over the 33.3 ms budget.

### Separate GPU profile

At 1080p the median GPU time went from 39.85 to 38.43 ms in the Alps, from 29.27 to 28.08 ms on Costa Brava and from 36.25 to 36.83 ms on Mende. We repeated the Alps GPU pair after an unusually slow first sample of 110 ms on the previous build. These timings use GPU queries in separate runs. Mende spent 22.42 ms in the main scene alone after the changes. Reducing the number of draws helps CPU submission, but full-resolution scene shading and post-processing remain expensive.

To profile the same game path across ride types, use the [mixed benchmark](README.md#shared-renderer-benchmark) with a fixed effect level. Run GPU queries separately from display tracing.

### Final build

A longer 13.5 second Mende trial with the builds reversed showed why a near-30 average is insufficient. The previous renderer recorded 29.63 FPS and a 45.00 ms p95. The shared renderer recorded 29.10 FPS and a 48.75 ms p95.

We moved the lower cloud edge fade to [the volume baker](bake-cumulus.mjs). This keeps the falloff through the mip levels and removes per-pixel work from every ride. In a separate 9.6 second comparison at 1408 × 792, the fraction over 50 ms went from 4.06% to 3.25% on Mende and from 1.77% to 0.70% in the Alps. Both used the same field, post-processing, lighting and resolution. Mende was still slower than the target.

We then measured all ten sections again with the final texture and shader. This pass used the same settings, warmups and sample durations as the table above. It ran separately from the original build, so small differences may reflect temperature and system load. The first table shows the earlier alternating runs. These are Chrome display timings for the final build.

| Group | FPS | p95, ms | Over 50 ms | Worst, ms |
| --- | ---: | ---: | ---: | ---: |
| Solo at 1408 × 792 | 28.94 | 46.59 | 2.88% | 71.15 |
| Race at 1408 × 792 | 28.36 | 49.75 | 4.69% | 71.59 |
| All at 1408 × 792 | 28.71 | 48.12 | 3.60% | 71.59 |
| Mende at 1408 × 792 | 29.44 | 46.13 | 3.30% | 58.77 |
| Solo at 1920 × 1080 | 24.59 | 57.16 | 15.21% | 70.70 |
| Race at 1920 × 1080 | 23.08 | 58.68 | 20.19% | 78.55 |
| All at 1920 × 1080 | 23.99 | 57.95 | 17.12% | 78.55 |
| Mende at 1920 × 1080 | 23.37 | 56.26 | 19.57% | 77.43 |

Keep full-quality image checks independent of frame pacing. Individual terrain bounds can save a large number of triangles on a particular view without changing visible output. The rider batch reduces draw calls across the solo rides. Neither saving guarantees a stable 30 FPS on the integrated GPU.

## Shared roadside trees and frame pacing

### What runs once and what runs every frame

The open worlds and the stage renderer now share the same branch texture, canopy lighting and wind calculation for regional tree models. The geometry keeps the existing triangle indices and root position. Where the model has paired fans of branches, shape their tips around each fan's axis at load time. The course fir has its underside first, so take the upper hub and start with a fork. Keep the tree's lean, height, seasonal colours and existing wind.

The old open-world shader evaluated nine sine terms per pixel for the leaf pattern. A scene now owns one repeating 256 × 256 red texture with mipmaps, about 85 KiB. Sample it once for firs, spruces and larches. Around rounded crowns, blend three directions using squared vertex normals so the brush strokes wrap under low branches. The same samples provide vertical grain on trunks. The colour of the trunk stays independent of the seasonal foliage tint.

The two models of a tree stand share a distance fade. The nearby model is completely visible at 1. The distant model uses the complementary mask and is completely visible at −2. At either endpoint the renderer can use the same material without a discard instruction. During the transition both masks still run. The solid batch keeps one constant attribute for layout compatibility and never fills a per-instance fade buffer. Separate materials can add draw calls when opaque trees and dissolving trees share a view.

### Checking the shortcut separately from the artwork

Hold the camera, poses and sun map still. With the new artwork in both renders, compare the ordinary fade shader against the solid shortcut in the full 1920 × 1080 floating-point scene buffer. Repeat the ordinary shader as a control. All four channels matched in the Alps, Norway, Japan, Jura, Laruns and Monte Zoncolan. In the Alps, 28 of 702 tree instances still used a fade mask. The winter control initially failed even on repeats of the same shader. Falling snow advances on each render. Freezing the particle clock for this comparison only gave an exact match in the Alps, Norway and Jura. In Japan, one of 2,073,600 pixels changed, with a peak absolute channel difference of 0.434. A fresh Japan capture matched on both repeats. The comparison uses the scene before colour grading.

For a separate GPU check, alternate 14 renders per path and compare the median main-scene time. These timings exclude post-processing, shadow updates, readback and browser presentation. The measurements compare always running the mask against skipping it on solid trees, including the optimization already used on race stages.

| Scene | All masks, ms | Solid shortcut, ms |
| --- | ---: | ---: |
| Alps | 25.06 | 24.43 |
| Norway | 18.54 | 18.98 |
| Japan | 13.04 | 12.92 |
| Jura | 12.84 | 12.34 |
| Monte Zoncolan | 14.85 | 14.10 |
| Laruns | 16.18 | 15.04 |

### Moving rider measurements

Compare the complete previous build with the complete new build on the Intel HD Graphics 620. Alternate the order between routes and open a fresh page per run. Use the [mixed benchmark](README.md#shared-renderer-benchmark), 20-minute profiles, 30 FPS setting, Ultra, full effects, 4096 px shadows and audio. Confirm canvas and scene pixel counts, unaltered crowd inventories and a field of 40 from start to finish on every race. Solo sections use one rider. Each sample follows 2.5 seconds of warmup.

Separately, capture the Ultra rider camera at the review point and 55 metres before the finish of each of the 42 stages. All route lengths and tracked counts of fans, campers and tree species matched the previous build. These 84 camera checks are distinct from the timed routes below.

FPS, p95 and the percentage over 50 ms come from Chrome's displayed frame intervals. Draw time is the median elapsed time from draw start through CPU submission and can include driver waits. Both time columns use milliseconds. The table pools individual intervals. The solo rides ran once per build. Every race ran twice per build with a second 9-second run in reverse order. Short runs are sensitive to background load and GPU clocks.

#### 1408 × 792, first pass of 7.5 seconds plus race repeats

| Ride | FPS before | FPS after | p95 before | p95 after | >50 ms before | >50 ms after | Draw before | Draw after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Solo | 29.40 | 29.59 | 44.49 | 44.71 | 1.82% | 2.03% | 10.90 | 10.40 |
| Race | 29.17 | 29.15 | 46.41 | 47.32 | 2.76% | 2.71% | 12.70 | 14.20 |
| All | 29.24 | 29.29 | 45.85 | 46.69 | 2.46% | 2.49% | 12.00 | 12.60 |
| Alps | 29.42 | 29.08 | 46.01 | 47.96 | 2.27% | 3.23% | 10.90 | 9.25 |
| Japan | 29.60 | 30.02 | 43.65 | 41.11 | 2.25% | 0.00% | 9.80 | 7.95 |
| Norway | 28.90 | 29.53 | 44.39 | 43.86 | 2.30% | 1.81% | 13.30 | 11.40 |
| Jura | 29.68 | 29.72 | 42.68 | 44.38 | 0.45% | 3.15% | 10.60 | 12.20 |
| Zoncolan | 28.98 | 29.15 | 50.89 | 47.62 | 5.67% | 3.12% | 14.00 | 13.95 |
| Mende | 29.62 | 29.79 | 44.76 | 43.77 | 1.64% | 1.43% | 13.50 | 13.90 |
| Laruns | 29.25 | 29.17 | 44.53 | 47.37 | 1.04% | 2.49% | 12.70 | 14.20 |
| Carlisle | 28.84 | 28.50 | 47.15 | 48.91 | 2.73% | 3.84% | 10.60 | 14.80 |

#### 1920 × 1080, first pass of 7 seconds plus race repeats

| Ride | FPS before | FPS after | p95 before | p95 after | >50 ms before | >50 ms after | Draw before | Draw after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Solo | 24.12 | 25.04 | 57.67 | 55.14 | 19.58% | 15.14% | 12.45 | 13.10 |
| Race | 23.65 | 22.95 | 59.40 | 60.02 | 20.66% | 22.21% | 16.50 | 17.70 |
| All | 23.79 | 23.58 | 58.73 | 58.79 | 20.33% | 19.93% | 14.90 | 16.40 |
| Alps | 23.06 | 24.45 | 59.23 | 56.31 | 25.47% | 15.20% | 13.30 | 14.40 |
| Japan | 25.17 | 25.62 | 54.04 | 54.76 | 14.20% | 15.08% | 12.10 | 12.30 |
| Mende | 24.45 | 23.23 | 58.68 | 59.96 | 17.90% | 21.77% | 14.60 | 17.40 |
| Laruns | 22.84 | 22.67 | 59.67 | 60.37 | 23.63% | 22.65% | 17.65 | 17.90 |

The larger visual change is on free rides. At 1408 × 792 the four free rides gained 0.19 FPS in aggregate, with a 0.5 ms lower median draw time. The four races stayed within 0.02 FPS of the previous build. Fewer long gaps on Mende and Monte Zoncolan coincided with more on Laruns and Carlisle. The worst gap in this test was 81 ms on Carlisle. Median race draw time went up 1.5 ms. The full renderer still misses the 33.3 ms budget.

At 1080p the two free rides gained 0.92 FPS together. The two races lost 0.70 FPS together. Mende was particularly variable. It fell from 25.45 to 22.64 FPS in the first test, then rounded to 23.7 FPS on both builds in the repeat. Free rides and races have different workloads, so a change to the trees alone cannot establish a general frame rate improvement.

An earlier single-projection pilot on four solo routes and two stages averaged 29.54 FPS at 1408 × 792. It included a 103.9 ms display gap in Japan. The final pass wraps the rounded crowns and adds bark grain. Even when a short sample averages 30 FPS, check the long intervals against a steady 33.3 ms budget.

### Scheduling experiments

Extra WebGL flushes after the sun map or after the main scene gave mixed results. Over Mende, Monte Zoncolan and the Alps, the fraction of display intervals above 50 ms was 2.47% with normal submission, 3.26% after the sun map and 3.61% after the scene. The benchmark used separate six-second runs per variant and route. The game keeps its existing submission policy and frame clock.

## Shared roadside stone and directional shadows

### Materials and geometry

Use a single terrain texture for the hills, cliffs, boulders and dry-stone walls wherever regional ground paint is available. The free-ride renderer used to create another texture for the mountains even when one already existed. Reusing the 256 × 256 RGBA8 texture saves about 341 KiB of texture storage including mipmaps. Each landscape owns its copy. The rock material only disposes a texture it had to create itself.

The two rock projections use world metres. There are long strata on cliffs and short broken seams with lighter chips and a cooler, mossy foot on verge stones. Snow, the local stone colours, animated cloud shade and distance transitions stay active. Register the new material for ordinary static tile batching and shader warm-up too. In a pilot the Alps submitted stones separately by tile. With batching restored the camera drew all 53 split-rock instances together, as it did on the old build.

Every small stage stone starts from the original 36 triangles. Move coincident corners together to cut the upper face, recompute its flat normals once and use a white vertex tint to take the local palette. Include that stone in the existing ground contact grid and remove its footprint on retirement.

### Which part of the sun map can be skipped

An off-camera tree can still shadow the road. In an orthographic directional map, a caster and its shadow share the same texture coordinates. Transform the camera origin and the four corner rays into that space. If all four rays move in the same direction along one axis, no visible point along any ray can sample the opposite side beyond the eye. Leave a metre of slack, normal bias and extra texels for the filter. Round outwards to whole texels.

In Three r186 the light updates its matrix and frustum before clearing its map. Keep that entire depth clear. Narrow the side planes for CPU submission and set the WebGL scissor for depth rasterization only. The next render target restores its own scissor. The map size, projection, light direction, depth precision and PCF sampling are unchanged. Recheck this ordering and the four plane indices on Three upgrades.

Keep full coverage for unsupported views, pre-existing scissors, non-PCF maps, small savings and adaptive free rides that may reuse the map. A switch into adaptive mode forces a refresh if the previous frame used a trimmed map.

### Verification from the saddle

Compare frozen 1920 × 1080 floating-point scene buffers with identical new artwork. Repeat a full-map render as a control, then enable the optimisation. Compare all four channels before tone mapping. A separate JPEG gallery compares the old and new artwork at matching distances. The gallery includes normal animation and lighting variation.

| Views | Trimmed | Mean area skipped | Shadow draws before → after | Shadow triangles before → after | Changed pixels |
| --- | ---: | ---: | ---: | ---: | ---: |
| 42 stages at a race section and 55 m before the line | 29 / 84 | 16.45% | 3,213 → 3,096 | 20,261,349 → 20,102,197 | 0 / 174,182,400 |
| Seven solo rides at 36% | 2 / 7 | 13.45% | 317 → 293 | 864,416 → 822,744 | 0 / 14,515,200 |

The solo rides were the Alps, Norway, Japan, Jura, Tuscany, the Outback and Costa Brava. In the Alps, 58 shadow draws fell to 45. Norway went from 46 to 35. Other directions can keep the entire map. Measure GPU time separately from the map area skipped. The majority of geometry may already have been outside the pass or concentrated on the visible half of the road.

### Moving rides on the Intel HD Graphics 620

Use the [mixed benchmark](README.md#shared-renderer-benchmark) with the 30 FPS option, audio, Ultra, full post-processing, 4096² PCF and native output buffers. Compare the previous build with both the new stone work and shadow optimisation enabled. Check counts of spectators, field size, graphics settings, output size and route position for each pair. The races have 40 riders. Alternate build order between routes and pool displayed intervals within each group. Each run has 2.5 seconds of warm-up. These are sample windows, well short of a full stage.

#### 1408 × 792 over 7.5 seconds

| Ride | FPS | p95 display interval, ms | Over 50 ms | Median work, ms | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alps | 29.42 → 29.73 | 45.59 → 43.31 | 2.26% → 0.45% | 9.5 → 11.3 | 201.0 → 186.0 |
| Norway | 29.72 → 29.64 | 44.31 → 43.87 | 1.35% → 1.80% | 12.5 → 10.6 | 213.0 → 198.0 |
| Jura | 29.52 → 29.69 | 43.09 → 44.33 | 1.81% → 0.00% | 11.0 → 8.0 | 189.0 → 189.0 |
| Japan | 29.60 → 29.87 | 42.96 → 42.25 | 2.70% → 0.45% | 9.1 → 10.9 | 180.0 → 161.0 |
| Zoncolan | 28.83 → 29.12 | 47.29 → 46.09 | 3.26% → 3.23% | 10.4 → 14.4 | 218.0 → 218.0 |
| Mende | 29.29 → 28.86 | 44.42 → 51.76 | 0.91% → 6.02% | 11.5 → 10.6 | 220.0 → 212.0 |
| Laruns | 28.20 → 28.53 | 50.19 → 46.95 | 5.21% → 2.34% | 12.7 → 13.3 | 196.0 → 196.0 |
| Carlisle | 28.95 → 26.72 | 45.04 → 51.62 | 2.30% → 7.00% | 14.8 → 13.2 | 196.0 → 196.0 |
| Solo | 29.56 → 29.73 | 44.08 → 43.35 | 2.03% → 0.67% | 10.8 → 10.0 | 195.8 → 183.5 |
| Races | 28.82 → 28.31 | 46.55 → 49.23 | 2.90% → 4.60% | 12.7 → 13.1 | 207.5 → 205.5 |
| All | 29.19 → 29.02 | 45.34 → 46.57 | 2.46% → 2.59% | 11.4 → 11.5 | 201.6 → 194.5 |

#### 1920 × 1080 over 7 seconds

| Ride | FPS | p95 display interval, ms | Over 50 ms | Median work, ms | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alps | 23.02 → 24.26 | 57.78 → 55.98 | 23.75% → 14.79% | 15.5 → 14.8 | 200.0 → 186.0 |
| Norway | 23.06 → 23.04 | 58.37 → 59.21 | 22.50% → 20.50% | 15.7 → 15.6 | 212.0 → 198.0 |
| Mende | 24.26 → 24.54 | 57.75 → 54.81 | 15.38% → 13.45% | 16.2 → 17.1 | 220.0 → 212.0 |
| Laruns | 23.46 → 22.51 | 57.32 → 61.07 | 19.51% → 26.75% | 15.9 → 16.6 | 197.0 → 197.0 |
| Solo | 23.04 → 23.65 | 57.80 → 58.58 | 23.12% → 17.58% | 15.5 → 15.2 | 206.0 → 192.0 |
| Races | 23.86 → 23.52 | 57.71 → 58.85 | 17.42% → 19.82% | 16.1 → 16.6 | 208.5 → 204.5 |
| All | 23.45 → 23.59 | 57.78 → 58.75 | 20.21% → 18.69% | 15.7 → 15.6 | 207.2 → 198.2 |

#### Carlisle, Laruns and Mende at 1408 × 792, reversing build order over 9.5 seconds

| Ride | FPS | p95 display interval, ms | Over 50 ms | Median work, ms | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Carlisle | 27.47 → 27.34 | 50.51 → 49.76 | 5.38% → 4.62% | 12.7 → 13.4 | 193.0 → 193.0 |
| Laruns | 29.43 → 27.82 | 46.61 → 50.82 | 2.50% → 6.06% | 13.2 → 12.6 | 197.0 → 195.0 |
| Mende | 29.40 → 29.24 | 45.03 → 48.29 | 2.16% → 2.53% | 12.9 → 12.1 | 220.0 → 211.0 |
| All | 28.77 → 28.13 | 47.99 → 49.72 | 3.30% → 4.37% | 12.9 → 12.6 | 203.3 → 199.7 |

The free rides at 1408 × 792 saved an average of 12.3 draw calls and reached 29.73 FPS. Display intervals above 50 ms fell from 2.03% to 0.67%. Across the first pass and the three race repeats, the races fell from 28.79 to 28.22 FPS. Their 95th percentile rose from 47.29 to 49.66 ms and their share above 50 ms rose from 3.10% to 4.49%. Median work per race frame moved from 12.8 to 12.9 ms. The reduced work in the shadow pass alone cannot explain the timing of the entire frame.

Carlisle had a 112.46 ms gap with the new build on the first pass. Frame 100 took 61 ms of work in that run. Reversing the order brought the two builds much closer, with a worst new gap of 69.6 ms. Mende saved eight to nine calls per frame and still had slower tails in both laptop runs. Laruns improved on the first pass and slipped in the repeat. Include every run when assessing stability.

At 1920 × 1080 the four moving samples averaged 23.59 FPS after the change, up from 23.45. Free rides gained 0.61 FPS and races lost 0.34 FPS. These short measurements show the visual change and the reduction in shadow draws can coexist with slower frame delivery in races. Both resolutions miss the 33.3 ms target.

## Camera visibility and terrain at the roadside

Camera pages can collect instances directly from scattered positions. A single tile can stretch behind the camera and far around a bend. Test the individual padded bounds of fixed trees, shrubs, roadside rocks and fences in open worlds, plus small stage stands and chalets. Keep the existing clipping for large race batches. Keep source order, seasonal colours and complementary tree fades. The light, terrain contacts and animation still read the original meshes. A camera cut can replace every visible tree and keep the count identical. Compare the selected indices and invalidate the page slot when their order or membership changes.

Every regional terrain material now derives the finer seed heads, cooler cuts and sunlit tips from the same three filtered samples. The vertex shader projects the two tilted texture coordinates. Fences, walls and low vegetation use the contact map. Streaming a distant object updates the spatial index without repainting the map or uploading the light texture. A seek or a nearby edit still refreshes the map.

### Isolating the camera change

Render each frozen 1920 × 1080 view with the new artwork. Toggle only the camera filter and compare all four channels before tone mapping. Use the race benchmark and a second view 55 m before the finish of each of the 42 stages. Sample Norway, the Alps, Japan, Jura and Tuscany at 36% and 69%, plus the Outback at 69%.

| Set | Views with savings | Camera triangles, summed | Reduction | Changed HDR pixels |
| --- | ---: | ---: | ---: | ---: |
| Free rides | 11 of 11 | 3,687,146 → 3,176,748 | 13.84% | 0 |
| Tour and Giro | 10 of 84 | 71,275,191 → 71,203,353 | 0.10% | 0 |

### Measuring the full update

Use the [mixed benchmark](README.md#shared-renderer-benchmark) on Intel HD Graphics 620, Ultra, full post, 4096 px shadows, audio and a 30 FPS cap. Alternate the build order by route. Compare the previous local build with the complete camera and terrain changes. Check the drawing buffers, effects, rider field and crowd inventories for each pair. The 1408 × 792 samples ran for 7.5 seconds after 2.5 seconds of warm-up on Laruns, Carlisle, Mende, Zoncolan, the Alps, Norway, Japan and Jura. The 1920 × 1080 samples ran for 7 seconds on Laruns, Mende, Norway and the Alps.

| Displayed by Chrome | FPS | p95 interval (ms) | Over 50 ms |
| --- | ---: | ---: | ---: |
| 1408 × 792 · Free rides | 29.58 → 29.56 | 42.87 → 45.18 | 1.47 → 1.92% |
| 1408 × 792 · Races | 28.58 → 29.02 | 48.04 → 47.58 | 3.16 → 3.34% |
| 1408 × 792 · All | 29.08 → 29.29 | 46.46 → 46.15 | 2.30 → 2.62% |
| 1920 × 1080 · Free rides | 23.40 → 23.86 | 59.01 → 58.28 | 20.86 → 18.92% |
| 1920 × 1080 · Races | 23.68 → 23.84 | 57.41 → 57.78 | 18.48 → 18.26% |
| 1920 × 1080 · All | 23.54 → 23.85 | 58.32 → 57.78 | 19.66 → 18.59% |

Jura was slower on the first pass. Repeat Jura, Laruns and Mende at 1408 × 792 with build order reversed. These three routes together went from 29.70 to 29.52 FPS on the repeat. Pooling displayed frame intervals from both passes weights those routes twice and gives 29.25 → 29.35 FPS overall. The 95th percentile moved from 46.12 to 46.02 ms and the fraction over 50 ms from 2.16% to 2.15%. The worst interval grew from 68.33 to 77.77 ms. Mende went from 29.41 to 29.36 FPS with a 46.83 → 47.32 ms 95th percentile. Jura went from 29.68 to 29.35 FPS with a 42.66 → 45.82 ms 95th percentile.

The reliable gain here is less hidden geometry in the free rides. The change in delivered frames is small relative to the variation between runs. On crowded stages most vegetation was already clipped. For the next performance pass separate the GPU cost of visible geometry and shading from CPU submission and Chrome presentation delays. Keep measuring the slower frames against 33.3 ms.

The timed and full-gallery runs preceded a public re-export and an import alias for the Three.js helper. The final bundle has a different hash. Recheck Norway, the Alps, Jura, Laruns, Mende, Zoncolan and Paris on that bundle. Each had the same census, camera triangle count and draw count as the timed build at the same marker, with no changed pixels when toggling the filter in that bundle.

## Batch distant terrain and weather the timber

An extra terrain depth pass helped some views and hurt others on the HD 620. The free-ride renderer had another cost we could remove. It submitted each visible 800 m cell separately even when dozens of cells shared one material.

Keep the terrain at both original resolutions, including the skirts, colours and normals. Store the vertices of each arriving cell in a reusable slot. Test the original boxes against the camera after applying the ride origin. Assemble the visible triangles in depth order and upload only the changed span of indices. Do this even if the number of tiles stays constant. A swap between the two grid sizes can shift every following offset. Keep the fine mesh separate for stream cutouts and band clipping.

The first version changed 67 pixels in the Alps because overlapping surfaces can tie in depth. Sorting the coarse tiles near to far resolved those differences in the test views. A long seek can temporarily fill a page, so another page can receive the incoming tiles. Retired slots become available again. A 289-slot page reserves about 5.7 MiB for vertex and index arrays before counting the per-tile CPU index copies and driver storage.

### What changes in both types of ride

Free rides and races share the regional cedar, bamboo, chestnut and pasture gate models. Their new finish follows each post, plank and diagonal brace. Metal bands and fasteners keep their own paint. The shader reuses the terrain atlas with a local projection and a stable offset per placement. The three distance levels share the grain attribute. There is no extra geometry pass. Races use a continuous terrain ribbon, so the tile batching applies only to free rides.

### Frozen camera check

Hold the updated art, camera, shadows and animation fixed. Compare each original terrain mesh with the batched draw in the same frame. Read back all four HDR channels before tone mapping, including a second control read. For each of Norway, the Alps, Japan, Jura, the Outback and Tuscany, capture 36% and 69% of the route at 1920 × 1080.

| Sum of 12 views | Separate tiles | Batched tiles |
| --- | ---: | ---: |
| Distant terrain draws | 668 | 13 |
| Main camera draws | 1,607 | 952 |
| Distant terrain triangles | 384,480 | 384,480 |
| All camera triangles | 3,469,060 | 3,469,060 |

None of the 24,883,200 pixels changed when switching the terrain path. The 40.76% reduction in camera draws excludes the shadow pass. The separate visual comparison includes the intentional change to the wood finish.

### Moving benchmark

Compare the previous local build and this full update on Intel HD Graphics 620. Use the [mixed benchmark](README.md#shared-renderer-benchmark) with FRAME_RATE=30, DISPLAY_TRACE=1, DETAIL=ultra, POST=full, RIDE_AUDIO=1 and 4096 px shadows. Alternate the build order by route. Check the actual buffer sizes, rider counts and scenery inventories for every pair. Use 2.5 seconds of warm-up before each timed section.

The 1408 × 792 samples ran for 7.5 seconds each on the Alps, Laruns, Norway, Mende, Japan, Jura, the Outback and Tuscany. The 1920 × 1080 samples ran for 7 seconds each on Norway, the Alps, Japan and Jura. Pool displayed frame intervals by group. Draw work includes time in the driver. Scene calls include shadows.

| Chrome display | FPS | p95 gap (ms) | Over 50 ms (%) | Median draw work (ms) | Mean scene calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| 792p · Free rides | 29.57 → 29.53 | 44.74 → 43.96 | 1.73 → 1.36 | 9.9 → 8.5 | 176.8 → 126.5 |
| 792p · Races | 28.33 → 28.51 | 49.05 → 50.17 | 4.72 → 5.16 | 12.4 → 11.8 | 204.0 → 204.0 |
| 792p · All | 29.26 → 29.27 | 45.83 → 45.72 | 2.45 → 2.28 | 10.5 → 9.5 | 183.6 → 145.9 |
| 1080p · Free rides | 24.70 → 24.60 | 56.48 → 56.31 | 15.80 → 14.10 | 12.9 → 12.6 | 183.2 → 133.2 |

Mende was slower on the first pass. The Alps had a longer maximum frame gap. Repeat Mende, the Alps and Laruns with the build order reversed. Pool both passes below.

| Chrome display | FPS | p95 gap (ms) | Over 50 ms (%) | Median draw work (ms) | Mean scene calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| 792p · Mende | 29.33 → 29.18 | 45.22 → 47.51 | 1.59 → 4.12 | 12.7 → 12.8 | 211.5 → 212.0 |
| 792p · Laruns | 28.32 → 28.77 | 49.05 → 47.52 | 4.49 → 2.33 | 12.8 → 13.3 | 195.5 → 195.5 |
| 792p · Alps | 29.35 → 29.52 | 44.69 → 46.12 | 2.05 → 2.04 | 10.3 → 12.6 | 187.0 → 133.0 |
| 792p · Races combined | 28.83 → 28.98 | 47.45 → 47.51 | 3.01 → 3.23 | 12.8 → 13.1 | 203.5 → 203.8 |

Mende measured 29.25 → 28.74 FPS in the first pair and 29.41 → 29.61 FPS in the second. Its longest gap went from 58.95 to 71.00 ms. Across the two runs, the share of gaps over 50 ms rose from 1.59% to 4.12% on Mende and fell from 4.49% to 2.33% on Laruns. Both race views retained all 40 riders. These runs include variation in GPU clock and thermal throttling. Avoid attributing a race timing change to the free-ride terrain code.

At 1408 × 792 on the six free rides, median draw work fell from 9.9 to 8.5 ms. The longest gap grew from 71.20 to 84.45 ms. At 1920 × 1080 across four free rides the proportion above 50 ms fell from 15.8% to 14.1%, with a small decline in mean frame rate. A reduction in calls does not translate directly into a faster displayed frame. Keep measuring display intervals and draw work independently. These measurements do not establish a stable 30 FPS lock.

## Use one tile for road texture, loose stone and worn paint

The 256 × 256 aggregate texture already had filtered flecks, chips, binder and longitudinal wear. Use its fine red channel at seven cells per metre and its broad alpha channel at one cell per 28 m. Alpha varies over 8 × 32 texels, so its world footprint is 896 × 224 m. Both samples stay anchored in the landscape as the camera moves. This replaces five per-fragment sine hashes for the road tone. Two more reads replace the shoulder noise and vary the gravel in clusters. The gutter, transverse joints, regional colours, stone overrides and snow treatment remain in the shader.

Route markings use the same texture and moving cloud cover. The colour attribute still supplies each region’s pigment. The cloud shader already provides world coordinates, so even crossings without strip UVs can use this treatment. Mipmaps soften the chips as the line narrows. This adds work to the marking material but adds no texture allocation, geometry or draw pass. The scene owns the texture once. Race lettering uses its own material.

The change applies to the ride theme and stage skies in the shared scene. It covers the two tours, scenic rides and open worlds. It does not change the separate World v2 or Atelier renderers. Tests exercise both road shader layouts in use here and check that unknown margin layouts keep their original code.

### Measuring the cost of the new materials

On the Intel HD 620, time the road and paint calls separately with WebGL timer queries. Keep the rider camera fixed at 1920 × 1080 with full effects. Alternate the two materials in the same scene after both compile. For each of 18 samples per version, add all road sections and their paint. Take the median of those sums. A view with no paint calls contributes zero for paint. The timings include driver scheduling and small draws can be noisy.

For the winter views, freeze the particle clock in the comparison tool after the initial camera seek. The snowfall updates on every render even when the ride is paused. With its clock fixed, two renders of the same material gave identical high dynamic range buffers in all 11 views. Leave the live clock alone during play.

The median paired saving was 0.19 ms including the paint. The extra paint detail cost a median 0.023 ms. Ten views were faster. The exception was Carlisle in winter. The initial winter trial with the live snow clock gave the opposite result on both winter routes. Treat those two timings with caution.

| Frozen camera at 1080p | Before, ms | After, ms |
| --- | ---: | ---: |
| Alps | 3.899 | 3.710 |
| Tour · Mende | 4.134 | 3.437 |
| Norway | 3.252 | 3.145 |
| Tour · Laruns | 2.500 | 2.374 |
| Giro · Monte Zoncolan | 2.358 | 2.225 |
| Jura | 3.320 | 3.219 |
| Tour · Carlisle | 2.473 | 2.260 |
| Japan | 3.731 | 3.524 |
| Carlisle · Winter | 3.001 | 3.386 |
| Alps · Winter | 4.131 | 3.887 |
| Tour · Paris | 2.866 | 2.105 |

### Check what reaches the display

Use Chrome display intervals with Ultra, full effects, 4096² sun shadows, audio and the 30 FPS setting. Keep 40 racers in the field. The first six rides were Mende, the Alps, Norway, Laruns, Monte Zoncolan and Japan. The four at 1080p were Mende, the Alps, Norway and Laruns. Alternate build order between rides. Measure for 7.5 seconds per ride at 1408 × 792 and 6.8 seconds per ride at 1920 × 1080 after 2.5 seconds of warmup. Pool the frame intervals within each group.

| Sample | FPS before → after | p95 interval in ms | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| 1408 × 792, six rides | 29.46 → 29.31 | 44.30 → 45.38 | 1.13% → 2.51% |
| 1408 × 792, races | 29.25 → 29.33 | 45.60 → 46.59 | 1.67% → 3.03% |
| 1408 × 792, free rides | 29.68 → 29.30 | 42.89 → 44.24 | 0.60% → 1.98% |
| 1920 × 1080, four rides | 21.78 → 22.24 | 63.52 → 63.60 | 32.26% → 30.63% |
| 1408 × 792, reverse order on the three slower rides | 29.40 → 28.98 | 44.93 → 47.12 | 1.51% → 3.07% |
| 1408 × 792, longer Laruns ride | 29.16 → 29.03 | 46.00 → 45.69 | 2.03% → 2.51% |

Mende went from 29.24 to 29.71 FPS at 1408 × 792 with almost identical p95 intervals. Laruns, Norway and Japan lost ground at that resolution even on a second pass in reverse build order. The longer Laruns run (22 seconds after 4.2 seconds of warmup) reduced the gap. Over the two short Laruns samples the new build ran at a mean GPU clock roughly 100 MHz lower than the original. The longer sample reversed that clock difference.

The material change saved GPU time in the fixed summer views. The moving trials do not establish an overall speedup, and slower frames still exceed the 33.3 ms budget. Keep the two measurements separate, check a longer run and report the slow frames along with FPS.

## Share shadow draws while keeping each sector’s visibility test

Most of the trees, small roadside props and spectators in one world use a few models. Each stretch of road has to decide independently which ones cast shadows. The renderer can combine the survivors after those decisions. This is especially useful on riders’ routes through wooded valleys, where the sun sees several stretches of road at once.

### What the renderer can reuse

- Use `PlacementGroup` for finished scenery whose children stay fixed in group space. A changed world matrix or a newly attached stand refreshes the group, including hidden views. This skips repeated matrix updates on stable frames. Foliage, colours, poses, fades and individual instance buffers still animate. Use an ordinary group if a child can change its own transform or acquire moving descendants.
- Collect a separate set of instanced draws for the directional light. The camera can miss a tree that casts a shadow across the road. Keep each sector’s original light test, ground bounds, model, colour, fade and depth material. A spectator can retain a different silhouette for the sun. Skip custom shadow hooks, cutouts, unknown depth shaders and incompatible instance layouts.
- Keep the collector after the world in scene order. In Three r186 the renderer builds the camera list first. It then visits the original casters before the combined shadow draws. Clear the counts at the start of every render. Recheck this ordering after a renderer upgrade.

This covers the shared scenery in both tours, scenic rides and open worlds. It leaves the separate World v2 renderer alone.

### Compare the same rider pose

On the Intel HD 620, render an identical simulation tick with both shortcuts disabled and enabled. Force a fresh sun map for each pass. Compare the ordered camera draws, the transformed casters including per-instance data, submitted vertex counts and all four channels of the HDR scene before post-processing. Use the route benchmark position and 55 m before the finish on each 20-minute stage. In free rides use 36% and 69% of the route. Sample Ultra at 1408 × 792 in summer.

| Area | Poses | Sun draws before | Sun draws after | Fewer draws | Median world transform time in ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Giro, all 21 stages | 42 | 1,637 | 1,398 | 14.6% | 0.046 → 0.029 |
| Tour, all 21 stages | 42 | 1,627 | 1,370 | 15.8% | 0.038 → 0.025 |
| Seven free rides | 14 | 579 | 310 | 46.5% | 0.092 → 0.013 |
| Combined | 98 | 3,843 | 3,078 | 19.9% | 0.042 → 0.025 |

All 109,283,328 HDR pixel comparisons matched. The camera draws and all 149,542 caster instances matched too. The free rides were the Alps, Costa Brava, Japan, Jura, Norway, Outback and Tuscany. Timings use the first pose per route, with 24 alternating samples of 24 calls after warmup. These measure just the world transform update.

The first Mende view still submitted 1,208,724 vertex references to the sun pass. It saved three calls out of 61. The Alps saved 25 out of 47. Combining draws mainly reduces CPU submission work. A dense climb can still spend most of its frame drawing the same triangles and shading the same pixels.

### Check the 33.3 ms frame budget

Run independent builds with the 30 FPS setting, Ultra, full post-processing, 4096² sun shadows, audio and 40 racers on race days. Alternate build order by route and reverse the starting order at 1080p. Use 2.5 seconds of warmup, then record Chrome’s displayed frame intervals for 7.5 seconds per ride at 1408 × 792 and 6.8 seconds at 1920 × 1080. Pool intervals within each row. Mende, Laruns, Norway and the Alps run at both sizes. Monte Zoncolan and Japan join at the smaller size. Repeat the two slower cases in reverse build order after 4.2 seconds of warmup, with 22 seconds in Laruns and 18 in the Alps. Keep these repeats separate from the pooled results.

| Rides | FPS before → after | p95 frame interval in ms | Frames over 50 ms | Mean draws per ride frame |
| --- | ---: | ---: | ---: | ---: |
| 1408 × 792, combined | 29.35 → 29.51 | 46.08 → 46.16 | 2.05% → 2.04% | 168.8 → 155.2 |
| 1408 × 792, races | 29.31 → 29.36 | 46.23 → 47.33 | 1.82% → 2.73% | 208.3 → 201.0 |
| 1408 × 792, free rides | 29.38 → 29.66 | 45.45 → 44.58 | 2.27% → 1.35% | 129.3 → 109.3 |
| 1408 × 792, Mende | 29.08 → 29.49 | 46.30 → 45.65 | 1.84% → 1.81% | 212.0 → 206.0 |
| 1408 × 792, Laruns | 29.63 → 29.17 | 44.94 → 49.93 | 1.35% → 4.57% | 195.0 → 187.0 |
| 1408 × 792, Monte Zoncolan | 29.22 → 29.42 | 47.98 → 45.78 | 2.28% → 1.82% | 218.0 → 210.0 |
| 1408 × 792, Norway | 29.22 → 29.56 | 46.88 → 44.97 | 3.20% → 0.90% | 136.0 → 120.0 |
| 1408 × 792, Alps | 29.60 → 29.75 | 44.41 → 43.24 | 1.35% → 1.79% | 133.0 → 111.0 |
| 1408 × 792, Japan | 29.32 → 29.66 | 46.82 → 43.31 | 2.27% → 1.35% | 119.0 → 97.0 |
| 1920 × 1080, combined | 23.36 → 23.57 | 60.64 → 58.88 | 18.80% → 20.53% | 169.5 → 156.8 |
| 1920 × 1080, races | 23.20 → 24.13 | 60.72 → 58.03 | 19.11% → 17.48% | 205.0 → 198.0 |
| 1920 × 1080, free rides | 23.52 → 23.00 | 60.18 → 59.69 | 18.50% → 23.72% | 134.0 → 115.5 |
| 1920 × 1080, Mende | 24.22 → 24.31 | 58.67 → 56.61 | 16.46% → 15.85% | 213.0 → 207.0 |
| 1920 × 1080, Laruns | 22.18 → 23.96 | 65.22 → 58.63 | 22.00% → 19.14% | 197.0 → 189.0 |
| 1920 × 1080, Norway | 23.16 → 23.19 | 61.57 → 60.34 | 17.83% → 18.47% | 136.0 → 120.0 |
| 1920 × 1080, Alps | 23.88 → 22.82 | 57.61 → 59.51 | 19.14% → 29.03% | 132.0 → 111.0 |
| 1408 × 792, Laruns repeat | 29.06 → 29.23 | 46.46 → 44.94 | 2.97% → 1.71% | 196.0 → 190.0 |
| 1920 × 1080, Alps repeat | 24.41 → 24.71 | 57.60 → 54.26 | 15.72% → 14.19% | 132.0 → 112.0 |

The strongest repeatable result is fewer submissions on the same scenes. The game still shades the same pixels. At 1408 × 792 the average rose by 0.16 FPS across six rides, with little change in the share of frames above 50 ms. At 1080p the average rose by 0.21 FPS, while the share above 50 ms increased. Neither run achieved a steady 30 FPS. The short Laruns slowdown reversed in a longer sample at similar mean GPU clocks.

In the short Alps sample the GPU averaged 1,017 MHz before and 938 MHz after. In the longer repeat it averaged 1,001 MHz before and 1,025 MHz after. The average and p95 then improved, though the longest frame reached 94.6 ms. These short runs establish no consistent improvement in frame pacing. Keep the hardware clock, individual outliers and resolution in the record. Check pixel shading and time waiting for the GPU alongside draw counts when investigating further.

## Let cloud shadows follow slopes, houses and trees

On the Intel HD 620 at 1920 × 1080, the main scene took 20.76 ms at Mende, 23.12 ms at Laruns, 24.69 ms in the Alps and 27.24 ms in Norway. Colour grading took 4.82–5.08 ms. These are separate pass medians from instrumented rides. Cloud shading is part of many expensive surface draws, including pavement, trees, buildings and terrain.

### Project onto the receiving surface

The CPU places each projected cloud ellipse on the horizontal plane through the rider. A fragment higher than the road must sample at another point on that plane. Follow the sunlight from the surface to the plane. For a normalized sun direction, use `slope = sun.xz / sun.y` and sample at `world.xz - slope * (world.y - rider.y)`. The shader uses the elevation already supplied to the painted materials. The world coordinates for road paint, rock grain and pasture stay unchanged.

Subtract `slope * rider.y` from the weather drift too. This cancels the rider height in the noise field. A cloud can move with the wind or the sun without sliding along a building when the rider climbs a ramp. Use zero slope below the engine’s low-sun cutoff. This applies to the shared ride scenery across both tours and the scenic and open worlds. It does not change the separate World v2 renderer.

### Skip only constant coverage

On integrated graphics the shadow is the maximum of four rotated ellipses and a two-scale layer of moving cloud. For each ellipse, bound the change in normalized radius by the largest stretch of its world-to-ellipse matrix. A point inside the solid core of any ellipse is shaded even when the other ellipses miss it. To prove clear sky, exclude all four ellipses and check the moving layer.

Use the actual 128 × 128 repeating texture. Each cell has monotone cubic easing on the two coordinates and then bilinear interpolation. This puts the extrema on the corners of each clipped cell. Check the square enclosing the proposed disk, including the repeat seam, at both scales. Bound the opposite end of the ramp using the complements of the two scales. Keep one metre for position rounding and 0.02 of the noise range for filtering. Try progressively smaller disks if the larger ones cross a transition.

Update the bound after the wind and projected clouds have moved. Each material projects the fragment first, then checks the disk. Partial shadows outside it keep both filtered texture reads and all four ellipses. No additional pass, texture, model or draw is needed. The 16-cloud shader retains its existing ellipse shortcut and evaluates the procedural field separately.

### Check the shortcut independently of the art change

Use the summer rider camera at 1408 × 792 on Ultra. Stop at the benchmark position and 55 m before the finish of each 20-minute stage. In the Alps, Costa Brava, Japan, Jura, Norway, Outback and Tuscany use 36% and 69% of the route. Read all four channels of the HDR buffer at the same simulation tick with constant coverage enabled and disabled. Render the enabled version twice to measure repeatability.

| Area | Poses | Clear disk | Shaded disk | Full calculation everywhere | Different pixels vs full calculation | Different pixels on identical repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 38 | 0 | 4 | 2 | 4 |
| Tour | 42 | 37 | 0 | 5 | 1 | 0 |
| Free rides | 14 | 9 | 1 | 4 | 3 | 1 |
| Total | 98 | 84 | 1 | 13 | 6 | 5 |

Of 109,283,328 pixels compared, the largest difference from the full calculation in any channel was 0.001587. The maximum difference between identical repeats was 0.000122. The change in shadow placement is intentional. Switching between the old flat projection and the new illumination changed 4,477,777 pixels in a separate comparison. These counts describe the sampled views and exclude post-processing.

### Check the GPU and the display separately

Alternate the old and new fragment shaders at a fixed 1080p rider pose. Measure the main scene with WebGL timer queries while holding the sun map and animation fixed. Use 22 renders per variant on each route. Repeat Mende and Laruns with 48 renders per variant, reversing which shader goes first. GPU timings vary with laptop power and temperature.

| Route | Median GPU time in ms | Mean GPU time in ms |
| --- | ---: | ---: |
| Mende · Croix Neuve | 21.75 → 23.35 | 21.43 → 22.34 |
| Alps | 14.43 → 14.23 | 16.79 → 15.72 |
| Ossau · Laruns | 16.41 → 21.22 | 18.83 → 20.00 |
| Norway | 16.25 → 16.35 | 19.05 → 20.14 |
| Carnia · Monte Zoncolan | 19.08 → 16.99 | 20.25 → 19.91 |
| Japan | 12.57 → 11.79 | 12.64 → 11.86 |
| Scottish Borders · Carlisle | 28.70 → 23.36 | 26.47 → 23.23 |
| Jura | 12.12 → 11.52 | 12.21 → 11.91 |
| Mende · Croix Neuve repeat | 14.05 → 13.34 | 15.18 → 15.14 |
| Ossau · Laruns repeat | 15.12 → 14.29 | 18.89 → 17.47 |

For moving rides, compare independent builds at 30 FPS with Ultra, full post-processing, 4096² sun shadows and running audio. Check identical crowd inventories and a field of 40 racers on race days. Alternate build order by route and reverse the starting order at 1080p. After 2.5 seconds of warmup, sample 7.5 seconds at 1408 × 792 and 6.8 seconds at 1920 × 1080. Pool Chrome display intervals within each group. Repeat Mende and Laruns at 1408 × 792 with build order reversed, 3.9 seconds of warmup and a 17.4-second sample, separate from the pooled runs.

| Rides | FPS before → after | p95 frame interval in ms | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| 1408 × 792, combined | 29.61 → 29.42 | 45.00 → 44.99 | 1.35% → 2.19% |
| 1408 × 792, races | 29.49 → 29.31 | 46.38 → 46.32 | 1.81% → 3.19% |
| 1408 × 792, free rides | 29.73 → 29.53 | 44.01 → 44.18 | 0.90% → 1.20% |
| 1408 × 792, Mende | 29.49 → 29.26 | 46.15 → 44.60 | 2.71% → 0.91% |
| 1408 × 792, Laruns | 29.64 → 29.22 | 46.06 → 48.19 | 0.90% → 3.65% |
| 1408 × 792, Monte Zoncolan | 29.33 → 29.44 | 46.64 → 49.62 | 1.82% → 4.98% |
| 1408 × 792, Norway | 29.79 → 29.73 | 44.01 → 42.32 | 0.45% → 0.90% |
| 1408 × 792, Alps | 29.47 → 29.45 | 45.80 → 44.94 | 1.36% → 1.36% |
| 1408 × 792, Japan | 29.92 → 29.41 | 41.45 → 44.48 | 0.89% → 1.36% |
| 1920 × 1080, combined | 23.75 → 23.85 | 58.57 → 59.45 | 19.66% → 19.63% |
| 1920 × 1080, races | 23.76 → 24.06 | 57.85 → 59.30 | 19.50% → 17.48% |
| 1920 × 1080, free rides | 23.74 → 23.64 | 59.93 → 59.45 | 19.81% → 21.81% |
| 1920 × 1080, Mende | 24.33 → 23.93 | 57.68 → 59.62 | 18.67% → 18.52% |
| 1920 × 1080, Laruns | 23.18 → 24.19 | 58.42 → 58.90 | 20.38% → 16.46% |
| 1920 × 1080, Norway | 22.82 → 23.13 | 62.40 → 60.94 | 22.58% → 20.38% |
| 1920 × 1080, Alps | 24.65 → 24.15 | 56.17 → 58.87 | 17.26% → 23.17% |
| 1408 × 792 repeat, Mende | 29.66 → 29.52 | 43.66 → 45.73 | 0.58% → 1.36% |
| 1408 × 792 repeat, Laruns | 29.17 → 29.49 | 45.10 → 45.12 | 1.78% → 1.17% |

The short GPU samples disagreed with the longer climb tests. Repeating the fixed poses saved 0.71 ms at Mende and 0.84 ms at Laruns in the median main-scene draw. A separate three-way test projected the sunlight at each vertex and interpolated across the triangles. Over 30 queries per variant in six scenes, the vertex version averaged 17.42 ms, compared with 17.13 ms per fragment and 17.95 ms with the old lighting. It also introduced small interpolation differences. The per-fragment projection stays.

Across the six moving rides at 1408 × 792 the average dropped by 0.19 FPS and the proportion of frames over 50 ms rose from 1.35% to 2.19%. In the longer climb repeat, Mende lost 0.14 FPS and Laruns gained 0.32 FPS. At 1080p the four rides gained 0.10 FPS overall. These runs show a lighting improvement with mixed performance. A steady 30 FPS still needs shorter slow frames. Keep the 33.3 ms target, the full race field and the same visual settings when comparing further work.

## Road repairs and regional shoulders

The road shader evaluated a rectangular patch, its tar rim and a narrow repaired crack for every asphalt fragment. The authored hash makes these features mutually exclusive. Keep the existing hash, widths, feathering, weather and per-panel placement. Evaluate the screen-space width before diverging. A key of at least 0.77 needs the patch and rim. A key in [0.54, 0.74) needs the crack. All other keys skip both. A different shader layout or a derivative inside a candidate branch keeps the original calculation.

The Outback previously had the same olive shoulder as green pastures. Use the landscape’s two ground colours and two rock colours to mix the gravel once when creating the material. The inner edge retains the tint supplied by the mesh. City stages have a stone lip, gutter and transverse slab joints. Existing pavement and cobbled sections are preserved. Routes with no terrain profile keep the engine’s bank colour. The change uses the same geometry, the same aggregate tile and the same number of texture reads.

### Separate the rendering shortcut from the new colours

Use the Ultra rider camera in summer at 1408 × 792 on Intel HD Graphics 620. For the 42 short courses take the benchmark position and 55 m before the line. Use 36% and 69% in the Alps, Costa Brava, Japan, Jura, Norway, Outback and Tuscany. Freeze the simulation tick and shadow map. Compare the four HDR channels before post-processing, then render the same revision again to measure repeatability.

The first comparison includes the new colours. The second keeps the new colours and evaluates every repair as a reference. The camera checks cover two positions in each ride. The previous and updated builds had matching recorded counts of roadside spectators, placards, bells, campers and trees for every route. Racer counts within camera range matched at both positions, including time trials.

| Area | Poses | HDR pixels | Changed by update | Changed by branching alone | Changed on repeat |
| --- | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 46,835,712 | 1,839,586 | 533 | 0 |
| Tour | 42 | 46,835,712 | 1,841,537 | 369 | 0 |
| Free ride | 14 | 15,611,904 | 872,260 | 37 | 0 |
| Total | 98 | 109,283,328 | 4,553,383 | 939 | 0 |

The largest channel difference from branching was 0.000244. The repeat maximum was 0.000000. The authored Paris street covered the generic shoulder in both sampled views.

### Measure the visible road on its own

Hold the camera, simulation and sun map fixed at 1920 × 1080. Use a WebGL timer query around each main-camera draw of the base road material. Sum the visible road sections within each sample. The separate paint strips and full-screen effects are outside these queries. Rotate the first variant on every iteration for 27 samples per variant. The middle column of timings shows the new palette with the previous repair shader.

| Route | Draws | Previous road in ms | Regional colours in ms | Regional colours with repair branches in ms |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 1 | 2.064 | 2.066 | 1.925 |
| Alps | 14 | 3.538 | 3.500 | 3.353 |
| Ossau · Laruns | 1 | 2.087 | 2.078 | 1.954 |
| Norway | 15 | 2.987 | 2.966 | 2.888 |
| Carnia · Monte Zoncolan | 1 | 2.025 | 2.016 | 1.893 |
| Japan | 6 | 3.001 | 3.022 | 2.846 |
| Monza → Milano | 1 | 2.376 | 2.349 | 2.201 |
| Outback | 5 | 3.662 | 2.976 | 3.002 |

All eight poses had lower medians than the previous road. The median of the eight differences was 0.147 ms. In the Outback the palette-only sample was faster than the version with both changes. The other seven views improved when skipping unused repair work.

In separate experiments, compiling only asphalt changed rendered pixels and made little difference to total scene time. Grouping all six FXAA search steps increased the mean of the per-view medians from 3.48 to 4.04 ms across eight 1080p scenes. Keep the existing surface selection and antialiasing.

### Check frame pacing on moving rides

Use the production review bundles with Ultra detail, full post-processing, 4096² sun shadows, a 30 FPS cap and live audio. Compare the same camera and location in the 20-minute courses with 40 riders on race days. Verify identical spectator inventories and output dimensions. Use Chrome display intervals and omit GPU timers while riding. Pool the intervals within each group.

At 1408 × 792 take 7.8 seconds per route after 2.5 seconds of warmup. Rotate the order of three variants across the six rides. In the results files `old` is the previous road, `new` is the updated road, and `bound` is an experimental scheduler with the updated road. The experiment anchored scheduling to the browser’s refresh timestamp with at most 8 ms of correction, keeping at least 22 ms between draw starts. It ran at 29.65 FPS with 2.31% of display intervals over 50 ms, compared with 29.70 FPS and 1.51% on the existing scheduler. Keep the existing scheduler.

The 1080p runs alternate build order and sample 7.5 seconds after 2.5 seconds of warmup. Repeat the three climbs at 1408 × 792 with build order reversed, 3.9 seconds of warmup and 17.2 seconds of measurement. For Mende and Norway at 1080p reverse the first run’s order and record another 17.3 seconds after 4.2 seconds of warmup. Keep the repeats separate. Weather and the course are fixed. Clock frequency and browser scheduling still vary between runs.

| Sample | FPS before → after | p95 display interval in ms | Intervals over 50 ms |
| --- | ---: | ---: | ---: |
| 1408 × 792, combined | 29.15 → 29.70 | 46.70 → 43.62 | 2.65% → 1.51% |
| 1408 × 792, races | 28.81 → 29.58 | 47.70 → 44.40 | 2.82% → 2.02% |
| 1408 × 792, free rides | 29.50 → 29.82 | 45.01 → 42.39 | 2.47% → 1.00% |
| 1408 × 792, Mende | 28.46 → 29.02 | 48.87 → 47.14 | 4.50% → 3.54% |
| 1408 × 792, Laruns | 29.42 → 29.88 | 44.58 → 41.76 | 0.87% → 1.72% |
| 1408 × 792, Monte Zoncolan | 28.55 → 29.85 | 48.49 → 42.81 | 3.15% → 0.86% |
| 1408 × 792, Norway | 29.23 → 29.51 | 45.94 → 44.42 | 2.20% → 1.30% |
| 1408 × 792, Alps | 29.70 → 30.08 | 44.75 → 40.44 | 2.16% → 1.28% |
| 1408 × 792, Japan | 29.56 → 29.86 | 45.85 → 42.29 | 3.04% → 0.43% |
| 1920 × 1080, combined | 24.08 → 23.47 | 57.61 → 58.67 | 17.36% → 20.94% |
| 1920 × 1080, races | 24.42 → 23.57 | 57.16 → 58.27 | 15.89% → 21.02% |
| 1920 × 1080, free rides | 23.74 → 23.37 | 57.75 → 60.81 | 18.87% → 20.86% |
| 1920 × 1080, Mende | 25.09 → 24.08 | 56.64 → 56.24 | 16.49% → 20.00% |
| 1920 × 1080, Laruns | 23.74 → 23.05 | 58.37 → 58.66 | 15.25% → 22.09% |
| 1920 × 1080, Norway | 22.73 → 22.64 | 61.59 → 64.00 | 22.94% → 22.94% |
| 1920 × 1080, Alps | 24.76 → 24.10 | 53.96 → 56.71 | 15.14% → 18.89% |
| 1408 × 792 repeat, combined | 29.41 → 29.22 | 44.67 → 46.42 | 1.65% → 2.39% |
| 1408 × 792 repeat, Mende | 29.65 → 29.30 | 44.01 → 47.76 | 0.98% → 2.58% |
| 1408 × 792 repeat, Laruns | 29.55 → 29.33 | 44.30 → 45.39 | 1.97% → 1.59% |
| 1408 × 792 repeat, Monte Zoncolan | 29.03 → 29.05 | 45.53 → 47.16 | 2.00% → 3.01% |
| 1920 × 1080 repeat, combined | 23.54 → 23.83 | 58.87 → 57.72 | 20.79% → 17.84% |
| 1920 × 1080 repeat, Mende | 23.99 → 24.47 | 57.73 → 56.49 | 19.81% → 14.89% |
| 1920 × 1080 repeat, Norway | 23.09 → 23.20 | 59.23 → 58.89 | 21.80% → 20.95% |

The six short laptop rides improved by 0.55 FPS and had fewer intervals over 50 ms, but the longer climbs lost 0.19 FPS and had more long gaps. Mende was particularly variable. The longer ride on the updated road averaged 842 MHz on the GPU, compared with 911 MHz before. On Monte Zoncolan the GPU ran faster in the updated build, yet the 95th percentile still worsened. Record both temperature and clock alongside each result.

At 1080p the four short runs lost 0.61 FPS. In the reverse-order retest on Mende and Norway the combined result gained 0.29 FPS, with fewer frames over 50 ms but a longer worst frame in Norway. The native panel remains below 30 FPS. The measurable benefit is a lower cost for rendering the road in the eight fixed views. A steadier ride still needs more time saved across the rest of the frame.

## Draw near trees in the correct coordinate system

In the Norway free ride, the eye and the stand had different origins. At 36% of the route, the stand was translated by 5,500 m on X and −1,840 m on Z. The closest silver fir measured 11 m from the camera. Comparing its local offset with the camera’s world position gave about 5,800 m. This accidentally disabled the depth pass on some of the largest overlapping crowns. Facades used the same distance test.

The [scenery renderer](../../src/components/world3d/scenery-draws.ts) now removes the origin shift once per page. For tilted or scaled parents, project the instance centre onto the horizontal plane with the parent transform. Measure every candidate with the current camera, including cameras that cut between riders. Keep the original order because a road can loop back towards the camera after several distant stands.

One opaque tree within 18 m can justify a depth pass. Keep the three-tree rule at 24 m and the denser stand rule at 65 m. Track the last tree inside the short and long reaches in one pass. Draw the prefix through that tree, including any intervening instances. No additional matrix or colour uploads are needed. A facade within 45 m qualifies its whole page. Exclude alpha-tested, clipped and blended materials. Each original camera and sun draw retains its instances.

### Keep the detail local to each branch

A tilted texture projection could look almost edge-on along one triangle of a fir. The [canopy builder](../../packages/terrae-worlds/src/shared-scene/canopy-light.ts) unfolds each pair of fans around its own axis. It bakes the coordinates together with the leaf mask, keeps the bark mapping separate and varies the inclination of the lower branches while preserving the original tip. The fragment shader still reads the needle texture once on mountain trees.

Long side shoots break the outline close to the camera. A test that put them on every full-size fir added about 0.28 ms to the Alps tree draws and 0.46 ms at Laruns. Keep them on a separate camera mesh sharing the stand’s material, wind, transforms and season colours. Fine shoots receive the existing sun shadows. Only the main crown casts them. The original geometry also remains the occluder in the camera depth pass.

The leaf attribute on the original tree has three components. Its implicit fourth component is one. On the shoots the fourth component encodes the negative attachment height. From 25 to 49 m the shader folds each triangle into its stem before applying wind. Beyond 50 m the CPU can skip the trailing instances. Farther trees between two close ones stay in the draw as degenerate triangles. The full crown remains in place. The fade views and the distant silhouette use only their own original geometry.

### Check the depth shortcut separately from the artwork

Use the production rider camera at 1408 × 792 in summer, fixed Ultra, 20-minute stages. Take the approach and 55 m before the line on each race day. Sample the Alps, Costa Brava, Japan, Jura, Norway, Outback and Tuscany at 36% and 69%. Freeze the simulation tick and the existing sun map, render into the same HDR target and compare all four channels before post-processing. The extra shoots are visible in 21 views. Other changes to branch shape and needle mapping are present on both sides of this pixel test. The separate before and after pictures use the two complete builds.

| Rides | Views | Views with depth draws for crowns or facades | Pixels compared | Different with previous depth selection | Different with both depth passes off | Changed by shoots | Different on repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 29 | 46,835,712 | 0 | 0 | 129,510 | 0 |
| Tour | 42 | 33 | 46,835,712 | 0 | 0 | 98,829 | 0 |
| Free ride | 14 | 11 | 15,611,904 | 0 | 0 | 109,926 | 0 |
| All | 98 | 73 | 109,283,328 | 0 | 0 | 338,265 | 0 |

### Isolate tree and building draw times

At 1920 × 1080, use WebGL timer queries on camera draws with leaf or facade attributes, including their depth draws. Sum those durations per frame. Keep the updated geometry and shaders throughout. Compare the old distance rule with the new one. Then omit just the close shoots under the new rule. This last variant is a measurement control. Each cell below is the median of 24 samples in milliseconds. These timings exclude the rest of the scene and the overhead of presenting a frame.

| Route | Previous depth rule | New rule | New rule without shoots |
| --- | ---: | ---: | ---: |
| Norway | 4.854 | 3.637 | 3.389 |
| Misano · Adriatico | 2.835 | 2.738 | 2.702 |
| Alps | 2.311 | 2.157 | 1.982 |
| Ossau · Laruns | 3.304 | 4.024 | 3.097 |
| Japan | 2.885 | 2.425 | 2.423 |
| Mende · Croix Neuve | 2.670 | 3.451 | 2.712 |
| Carnia · Monte Zoncolan | 7.320 | 7.301 | 6.881 |
| Jura | 2.394 | 2.582 | 2.458 |
| Tuscany | 1.352 | 1.087 | 1.084 |

Norway, Japan and Tuscany benefited most. At Laruns, the two runs with all the shoots had 10th percentiles of 3.217 and 3.226 ms even though their medians differed by 0.720 ms. At Mende the shoots changed zero pixels. Timing only its three cypresses over 50 samples gave 0.010 ms with either rule. The full set of trees and walls was slower there. At Monte Zoncolan the difference between the 10th percentile and the median exceeded 5 ms under both rules. Use the moving camera results alongside these short, variable samples.

### Time the whole ride including the new branches

Use the [mixed benchmark](README.md#shared-renderer-benchmark) with FRAME_RATE=30, DETAIL=ultra, POST=full, DISPLAY_TRACE=1, RIDE_AUDIO=1 and 40 racers. On Intel HD Graphics 620, alternate independent production review builds by route. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording, then repeat Mende in reverse order for 19 seconds at 1408 × 792. Repeat Laruns and Monte Zoncolan at 1920 × 1080 for 16 seconds each, running the new build first on both climbs. Here the figures pool Chrome display intervals within each group. All courses retained the 4096² sun texture. Recorded crowd counts and field sizes matched. The race and solo rows are subsets of the six-ride samples.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.46 | 29.53 | 45.97 | 45.35 | 2.32% | 1.93% |
| 792p · Free rides | 29.41 | 29.82 | 45.10 | 45.19 | 1.81% | 1.91% |
| 792p · Norway | 29.14 | 29.64 | 46.27 | 46.84 | 2.34% | 1.92% |
| 792p · Races | 29.52 | 29.24 | 46.17 | 45.86 | 2.83% | 1.95% |
| 792p · Mende · Croix Neuve | 29.67 | 29.40 | 46.17 | 46.24 | 3.08% | 3.10% |
| 792p · Alps | 29.25 | 29.84 | 46.49 | 44.96 | 1.95% | 3.05% |
| 792p · Ossau · Laruns | 29.42 | 29.25 | 46.13 | 44.51 | 4.26% | 0.39% |
| 792p · Japan | 29.83 | 30.00 | 43.11 | 42.82 | 1.15% | 0.76% |
| 792p · Carnia · Monte Zoncolan | 29.48 | 29.08 | 46.20 | 46.70 | 1.16% | 2.34% |
| 1080p · Combined | 24.58 | 24.72 | 56.56 | 58.01 | 15.94% | 15.35% |
| 1080p · Free rides | 24.67 | 25.84 | 56.98 | 55.24 | 16.64% | 11.47% |
| 1080p · Norway | 22.26 | 25.57 | 61.00 | 55.24 | 29.74% | 12.50% |
| 1080p · Races | 24.49 | 23.61 | 55.98 | 59.41 | 15.24% | 19.58% |
| 1080p · Mende · Croix Neuve | 24.76 | 25.28 | 55.59 | 57.02 | 13.36% | 13.51% |
| 1080p · Alps | 24.95 | 25.24 | 55.19 | 56.38 | 15.53% | 14.41% |
| 1080p · Ossau · Laruns | 24.19 | 22.58 | 55.88 | 60.55 | 17.92% | 25.63% |
| 1080p · Japan | 26.81 | 26.70 | 50.74 | 53.19 | 6.81% | 7.69% |
| 1080p · Carnia · Monte Zoncolan | 24.51 | 22.98 | 56.68 | 60.42 | 14.49% | 20.30% |
| 792p · Mende repeat | 29.74 | 29.62 | 45.58 | 46.74 | 2.30% | 2.31% |
| 1080p · Repeated climbs | 22.19 | 21.19 | 61.56 | 63.70 | 31.59% | 40.47% |
| 1080p · Laruns repeat | 20.61 | 20.43 | 63.12 | 64.67 | 46.81% | 46.01% |
| 1080p · Monte Zoncolan repeat | 23.77 | 21.94 | 59.32 | 62.09 | 18.42% | 35.33% |

The six-ride averages mask different outcomes. On free rides at 1080p the largest gain was in Norway, up from 22.26 to 25.57 FPS. The three races together slowed at that size and had more displayed intervals over 50 ms. At 792p the race sample also lost a fraction of a frame per second but the share over 50 ms fell. The 19-second Mende repeat at 792p had 13 intervals over 50 ms each time. Its maximum gap grew from 62.13 to 87.92 ms even though median drawing work on the CPU dropped from 15.0 to 12.8 ms.

Laruns lost 1.61 FPS in the first 1080p pair and 0.18 in the longer pair. Monte Zoncolan lost 1.53 and 1.83 FPS. Those longer rides cover more of each climb. Compare builds within each row. Neither the 8.8-second samples nor their repeats establish a sustained rate. GPU clock rates varied and the package reported thermal throttling in some short recordings. Stable 30 FPS remains an open target on this laptop.

### Follow Monte Zoncolan for 58 metres

Check five rider positions inside the longer 1080p sample. Use the same light and camera position for each shader variant. Draw the original build, the new build twice, then the original again. At each position take 12 GPU samples per configuration. Within the new build, rotate and reverse the draw order of the three variants. Read back a single pixel between groups to limit the queued work. This changes scheduling, so keep these measurements separate from the moving ride.

Each cell is the mean of two run medians in milliseconds. Each reading covers the camera draws for trees and facades, including their depth draws. The crown column uses the new mesh and UVs with the previous depth rule and the extra shoots hidden. Read across to see the effect of updating the depth rule and then adding the shoots.

| Rider position | Original | New crown | With new depth rule | With shoots |
| --- | ---: | ---: | ---: | ---: |
| 2846 m | 3.54 | 2.329 | 2.319 | 2.453 |
| 2860 m | 2.015 | 2.069 | 1.982 | 2.122 |
| 2875 m | 2.192 | 2.252 | 2.231 | 2.378 |
| 2890 m | 2.159 | 2.151 | 2.135 | 2.29 |
| 2904 m | 3.295 | 2.36 | 2.273 | 2.846 |
| Mean | 2.640 | 2.232 | 2.188 | 2.418 |

Across the three middle locations the full change added 0.107 to 0.186 ms. With the new crown held fixed, the revised depth rule saved 0.010 to 0.087 ms at all five locations. The shoots added 0.134 to 0.155 ms at the first four, then 0.573 ms at the last. The original build varied by about 2 ms between repetitions at both ends, so the overall mean is sensitive to those two points.

The 16-second repeat lost 1.83 FPS, about 3.5 ms more per displayed frame. These isolated draws show a small cost for the extra geometry and do not account for that whole gap. They exclude the rest of the camera pass, shadows, post-processing, simulation and presentation. The measurements support keeping the corrected distance test. They leave the source of the larger climb slowdown unresolved.

## Share the rider draw and keep camera colours out of the sun map

[Rider paint](../../src/components/world3d/rider-ink.ts) uses the positions, normals and part numbers already used for the rider outline. A separate index selects the rigid surfaces. The helmet, jersey, upper arms and race number keep their own updates. Construct each normal matrix from the original camera-relative transform, before converting the matrix to floats. A time trial skips the hidden road parts. Draw the frame just before the kit and outline to preserve the order at intersecting edges.

In [the scenery queue](../../src/components/world3d/scenery-draws.ts), only the plain and animated crowd sun shaders take this path. Both use the complete poses. Neither reads instance colours or the camera fade, so skip those two buffers and use a consistent depth layout. The [near racers](../../src/components/world3d/near-racers.ts) arrive after scene setup. Prepare their depth materials when their first batches are created, after choosing which use instance colours. The shadow shader for ordinary rider spokes can then stay on its original layout.

The [tree and plant models](../../packages/terrae-worlds/src/shared-scene/tree-models.ts) bake cooler tones into the shaded sides of low trunks, stems and folded grass blades when each model is built. The gradient leaves the white tint mask and golden flower centres intact. It adds no shader samples, draw calls or triangles. Each landscape keeps its own species and colours.

### Check the work removed from the renderer

These are median counts from steady frames at five matched rider positions on the laptop. Instrument WebGL calls and program key requests after warmup. Discard the first frame of each trace. The two traces are separate runs with animation, so the exact draw count can move. The fixed camera check below isolates the change to the player. A program key request means Three reconsidered the shader configuration. It does not imply a compilation.

| Route | WebGL calls before | After | Key requests before | After | Sun instances retaining their poses | Unused colour entries eliminated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan | 824 | 786 | 2 | 0 | 1,143 | 50 |
| Mende | 820 | 781 | 4 | 0 | 994 | 69 |
| Laruns | 726 | 685 | 2 | 0 | 796 | 38 |
| Alps | 451 | 421 | 0 | 0 | 439 | 439 |
| Norway | 483 | 454 | 0 | 0 | 388 | 388 |

These counts describe the active shadow batches. An unchanged placement may already have avoided an upload. On the two free rides the count of actual program changes rose by two, even though the total number of WebGL calls fell.

Compare the batched shadow pass with direct draws at two locations each on Monte Zoncolan, Mende, Laruns, Paris, the Alps and Norway. Read all 16,777,216 depth values per frame. The 12 shadow maps, 1080p HDR images and submitted triangle counts matched.

### Compare the rider and vegetation separately

Use the real chase camera at the benchmark position and 55 metres from the line on all 42 stages. Add two positions at 36% and 69% in each of the Alps, Costa Brava, Japan, Jura, Norway, Outback and Tuscany. Keep the simulation fixed at each position. Draw the original rider twice, then the grouped rider, then the original rider with the previous vegetation colours. Read the linear HDR frame at 1408 × 792 after each draw.

| Mode | Checks | Fewer calls per frame | Changed pixels from the rider | Views with new plant shading |
| --- | ---: | ---: | ---: | ---: |
| Road race | 76 | 11 | 1 | 62 |
| Time trial | 8 | 6 | 0 | 7 |
| Free ride | 14 | 11 | 0 | 12 |

Repeating the control changed zero pixels. Grouping the rider preserved triangle counts at every position. One of the 109,283,328 compared pixels changed on the first Trieste view. Its largest linear channel difference was 0.0351 or less. All 40 additional 1080p rider comparisons matched in the draw-order trial. These samples cover particular poses and camera angles. A depth tie at another pose remains possible.

The deliberate vegetation update reached 31 of 42 Giro views, 38 of 42 Tour views and 12 of 14 free-ride views. Recorded tree, crowd, roadside and camper counts matched the previous build. Compare full precision frames at the same instant for equivalence checks. Flags, spectators and clouds can move between separately captured JPEGs.

### Measure presentation on the laptop

Use the [mixed benchmark](README.md#shared-renderer-benchmark) with FRAME_RATE=30, DETAIL=ultra, POST=full, DISPLAY_TRACE=1, RIDE_AUDIO=1 and 40 racers. On Intel HD Graphics 620, alternate independent production review builds by route. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Repeat Mende at 1080p and Laruns at both resolutions for 19 seconds each with the order reversed. Here the figures pool Chrome display intervals within each group. All courses retained the 4096² sun texture. Recorded crowd counts and field sizes matched. The race and solo rows are subsets of the six-ride samples.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.17 | 29.38 | 46.79 | 45.68 | 2.74% | 2.91% |
| 792p · Races | 28.75 | 29.04 | 48.41 | 48.65 | 3.31% | 4.31% |
| 792p · Carnia · Monte Zoncolan | 29.32 | 28.88 | 47.28 | 46.01 | 1.95% | 3.54% |
| 792p · Free rides | 29.60 | 29.72 | 44.47 | 44.05 | 2.18% | 1.53% |
| 792p · Norway | 29.41 | 29.55 | 44.17 | 44.77 | 3.10% | 1.92% |
| 792p · Mende · Croix Neuve | 28.74 | 29.42 | 48.61 | 46.58 | 3.97% | 2.71% |
| 792p · Alps | 29.76 | 29.78 | 45.82 | 44.41 | 1.53% | 1.15% |
| 792p · Ossau · Laruns | 28.18 | 28.82 | 49.34 | 52.67 | 4.05% | 6.72% |
| 792p · Japan | 29.63 | 29.85 | 43.84 | 43.06 | 1.92% | 1.53% |
| 1080p · Combined | 24.89 | 24.63 | 56.06 | 57.45 | 14.42% | 15.81% |
| 1080p · Races | 24.24 | 23.56 | 57.30 | 59.94 | 16.59% | 21.10% |
| 1080p · Carnia · Monte Zoncolan | 23.56 | 23.57 | 58.87 | 59.28 | 19.32% | 18.36% |
| 1080p · Free rides | 25.55 | 25.70 | 54.40 | 54.03 | 12.35% | 10.95% |
| 1080p · Norway | 25.08 | 25.01 | 55.08 | 56.62 | 13.18% | 14.16% |
| 1080p · Mende · Croix Neuve | 25.68 | 24.57 | 56.27 | 58.66 | 11.06% | 15.74% |
| 1080p · Alps | 24.88 | 24.87 | 55.81 | 55.02 | 16.51% | 14.68% |
| 1080p · Ossau · Laruns | 23.47 | 22.55 | 57.48 | 62.04 | 19.90% | 29.80% |
| 1080p · Japan | 26.69 | 27.21 | 51.19 | 49.79 | 7.69% | 4.60% |
| 1080p · Mende repeat | 21.92 | 21.96 | 61.20 | 60.25 | 36.30% | 36.69% |
| 792p · Laruns repeat | 29.30 | 29.11 | 45.64 | 46.89 | 2.52% | 2.17% |
| 1080p · Laruns repeat | 21.04 | 20.24 | 62.34 | 65.83 | 43.86% | 46.88% |

### Interpret the differences

The six 792p rides together rose from 29.17 to 29.38 FPS. The three races averaged 29.04 FPS, with 4.31% of intervals longer than 50 ms, up from 3.31%. At native 1080p the average across all six fell from 24.89 to 24.63 FPS. The race average fell from 24.24 to 23.56 FPS. Neither resolution sustained an even 30 on this laptop. The WebGL call reduction is reproducible. The timings give mixed evidence for a speedup.

At 1080p, Mende lost 1.11 FPS in the short pair and gained 0.04 FPS in the longer pair. Laruns lost 0.92 and 0.80 FPS at that resolution. The system throttle counter rose by 18 during the new build's longer Laruns sample, and stayed flat during both short Laruns recordings. The loss is still unresolved. The longer runs cover a different portion of the course, so compare builds within each pair.

### Separate the GPU cost of drawing the bike

At 1080p, alternate both rider paths at the first benchmark position and again 22 and 44 metres farther up the road. Use a fixed sun map and pose. Time the camera pass with WebGL timer queries, 24 samples per path per position. Then repeat with just the affected surfaces and 54 samples per path. Each cell below shows the difference in median GPU time in milliseconds. Positive numbers mean the new path took longer.

| Route | Camera at start | +22 m | +44 m | Rider only at start | +22 m | +44 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | −0.131 | −0.102 | +1.510 | −0.007 | −0.006 | +0.019 |
| Laruns | −1.027 | +0.153 | −2.562 | +0.015 | +0.012 | −0.003 |
| Monte Zoncolan | +0.153 | +4.704 | +0.012 | +0.027 | +0.029 | +0.012 |

The 7,284 triangles in these rider surfaces cost an extra 0.011 ms on average, while their calls fell from 12 to one. The complete camera timings varied substantially across the same test. Even the largest isolated difference cannot explain the several milliseconds between some moving frame times. Continue measuring whole-frame presentation, especially on the crowded 1080p climbs.

## Skip repeated visibility work in short stands and vary foliage by crown

In [tour visibility](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts), a group of 5–16 short runs now shares one enclosing box. When all runs were already drawn and the box remains fully in view, the camera can keep its existing buffers. A crossing plane still checks individual bounds. Keep independent checks for sun receivers, hidden slopes and moved stands. A colour change rewrites visible colours and leaves unchanged transform ranges alone. Free rides recompute the plane mask each frame and reuse the existing instance order when the entire mask matches. Rebuilding the bounds invalidates the remembered mask, even after a seek to another tile of the same size.

[Branch paint](../../packages/terrae-worlds/src/shared-scene/branch-tile.ts) draws a midrib, tapered tips and two differently lit faces on each leaf. Firs have finer secondary needles. The rounded crowns in open worlds and the avenue material in city stages use wider leaf clusters. The choice follows the existing material group, so mixed stands within a group still share a texture. Keep the two average pigment values close to avoid a brightness step as the mip level changes. The new means are 114.9 and 116.2 on a 0–255 scale, compared to 113.8 before. Each uses one 256 × 256 single-channel tile with mipmaps. Scenes using both shapes own one additional 64 KiB base level, about 85 KiB including mipmaps. The shader, sample count, geometry, draw distance and crowd settings stay unchanged.

### Separate CPU savings from frame pacing

Capture the camera and sun selections at the benchmark position and 34 and 64 metres farther along Zoncolan, Mende, Laruns, Norway and the Alps. Replay each selection with the same frustum and meshes. Check the original and selected counts for each captured batch. The table counts calls to the individual box test. It excludes enclosing-box and mask arithmetic, which still run. It does not measure rendered frames.

| Route | Individual box tests before | After |
| --- | ---: | ---: |
| Zoncolan | 4,956 | 3,850 |
| Mende | 4,681 | 3,452 |
| Laruns | 4,627 | 3,341 |
| Alps | 2,795 | 564 |
| Norway | 3,509 | 497 |
| Total | 20,568 | 11,704 |

In a second run without counters, warm each selection 20 times and take the median of 15 groups of 20 replays. Sum the medians across the passes for each pose and average the 15 poses. This took 0.186 ms before and 0.173 ms after. The small timing difference varied by route. This work alone cannot explain a missed 33.3 ms frame budget. An extra terrain and road depth pass raised GPU time in several scenes and was discarded.

### Compare visibility and texture separately

Capture the 20-minute profiles at the review approach and 55 metres from the line on each of the 42 stages. In the Alps, Japan, Jura, Norway, Outback, Costa Brava and Tuscany sample 36% and 69% of each free ride. Use the actual chase camera, summer lighting and Ultra at 1408 × 792.

For each pose, hold the same scene state and read the HDR target before post-processing. Compare a repeat frame, the original branch pigment with the new visibility code, and the new pigment with the earlier visibility tests. The repeat and visibility comparisons produced zero changed pixels across all 109,283,328 pixels. Every variant retained the same draw and triangle counts. The inventory of tracked spectators, campers, trees and roadside props matched the prior build on all 49 routes. Comparing separate JPEG captures would mix in animation differences.

| Series | Views | Views with a foliage change | Changed HDR pixels | Pixels with any channel change over 0.005 |
| --- | ---: | ---: | ---: | ---: |
| Giro | 42 | 39 | 5,046,791 | 1,281,908 |
| Tour | 42 | 42 | 5,480,417 | 1,213,155 |
| Free rides | 14 | 10 | 1,840,482 | 574,133 |
| All | 98 | 91 | 12,367,690 | 3,069,196 |

These counts describe the extent of the texture change. A tiny difference in HDR values might be invisible after tone mapping.

### Measure presentation on the laptop

Use the [mixed benchmark](README.md#shared-renderer-benchmark) with FRAME_RATE=30, DETAIL=ultra, POST=full, DISPLAY_TRACE=1, RIDE_AUDIO=1 and 40 racers. On Intel HD Graphics 620, alternate independent production review builds by route. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Repeat Zoncolan, Mende and Laruns at 1080p for 19 seconds each with the older build first. Here the figures pool Chrome display intervals within each group. All courses retained the 4096² sun texture. Recorded crowd counts and field sizes matched. The race and solo rows are subsets of the six-ride samples.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.06 | 29.19 | 47.38 | 47.87 | 3.07% | 3.51% |
| 792p · Races | 28.73 | 28.91 | 49.02 | 48.33 | 3.57% | 3.42% |
| 792p · Carnia · Monte Zoncolan | 27.90 | 28.23 | 49.18 | 50.36 | 3.27% | 5.26% |
| 792p · Free rides | 29.40 | 29.48 | 46.02 | 47.44 | 2.59% | 3.60% |
| 792p · Norway | 29.40 | 29.73 | 46.97 | 48.57 | 3.10% | 4.21% |
| 792p · Mende · Croix Neuve | 28.79 | 29.22 | 50.21 | 47.29 | 5.16% | 2.33% |
| 792p · Alps | 29.18 | 29.00 | 47.24 | 48.47 | 2.35% | 3.92% |
| 792p · Ossau · Laruns | 29.48 | 29.28 | 45.89 | 46.33 | 2.32% | 2.72% |
| 792p · Japan | 29.62 | 29.70 | 44.54 | 44.45 | 2.31% | 2.68% |
| 1080p · Combined | 24.97 | 24.07 | 55.93 | 59.49 | 13.61% | 20.03% |
| 1080p · Races | 24.02 | 22.38 | 58.23 | 62.17 | 18.67% | 30.90% |
| 1080p · Carnia · Monte Zoncolan | 24.39 | 23.24 | 56.75 | 60.99 | 18.22% | 21.57% |
| 1080p · Free rides | 25.91 | 25.75 | 52.42 | 53.29 | 8.93% | 10.60% |
| 1080p · Norway | 25.27 | 24.93 | 53.48 | 56.81 | 13.51% | 16.89% |
| 1080p · Mende · Croix Neuve | 24.74 | 23.52 | 57.55 | 61.32 | 14.75% | 26.21% |
| 1080p · Alps | 24.84 | 25.03 | 55.69 | 53.03 | 12.33% | 11.82% |
| 1080p · Ossau · Laruns | 22.94 | 20.40 | 59.71 | 64.11 | 23.38% | 46.93% |
| 1080p · Japan | 27.65 | 27.29 | 47.94 | 48.96 | 1.65% | 3.75% |
| 1080p · Zoncolan repeat | 20.11 | 20.22 | 67.29 | 63.85 | 47.64% | 48.70% |
| 1080p · Mende repeat | 24.67 | 24.47 | 55.18 | 56.39 | 14.32% | 14.19% |
| 1080p · Laruns repeat | 20.28 | 20.47 | 65.22 | 65.47 | 47.40% | 44.33% |

### Read the repeats alongside the short samples

At 1408 × 792 the pooled average moved from 29.06 to 29.19 FPS, while the share of intervals over 50 ms rose from 3.07% to 3.51%. At 1920 × 1080 the first six-ride sample was slower by 0.90 FPS. All three races ran the new build first in that sample. Repeating each race for 19 seconds with the older build first gave 21.69 FPS before and 21.72 after across the three climbs. The 95th percentile moved from 64.87 ms to 63.31 ms, with 34.93% and 34.36% of display intervals over 50 ms.

The first 8.8 seconds of those longer repeats also changed relative to the first run. With the same pooling they gave 21.76 FPS before and 21.92 after. The order and laptop conditions varied between samples. These measurements do not establish an overall frame rate gain or rule out a regression. The reliable result is less individual visibility work with the same selection and more varied foliage. Sustained 30 FPS on Ultra remains open on this laptop. The separate World v2 renderer and mobile devices were outside this test.

## Make the light follow the leaves and simplify FXAA edge selection

The leaves used to have a mask attached to each branch, plus brushwork in world coordinates. Wind displaced the branch under that second projection. The [branch tile](../../packages/terrae-worlds/src/shared-scene/branch-tile.ts) now stores one group of four values for each point on the shoot. Red carries the light shared by a cluster. Green describes folds and fine marks. Blue picks out warmer new growth toward the tips. Alpha holds the original light mask. Comparing all 131,072 mask bytes against the previous generator found zero differences.

[Canopy lighting](../../packages/terrae-worlds/src/shared-scene/canopy-light.ts) reads all four channels in branch coordinates before applying the existing light, weather and season. In the painterly style the relief derivatives now use the same local sample as the colour. This removes one separate world-space lookup. Firs use one projected sample and rounded trees blend three. The two canopy levels still share the same wind, paint and fade. Other styles retain their original texture inputs. A 256 × 256 tile now uses RGBA8 in place of R8. Including mipmaps that costs about 256 KiB extra for a scene with one crown type or 512 KiB with two.

[Ride post-processing](../../src/components/world3d/ride-post.ts) selects the horizontal or vertical step and the two distances in FXAA with conditional expressions. Keep the two edge searches, their exact step sizes, the distance tie and the final blend. Only replace both blocks when both match the known shader. A different experiment reused one rotation for all five PCF taps. It changed shadow edges and had mixed timings, so the sun filter stays unchanged.

### GPU time by pass

At 1920 × 1080, pause 34 metres beyond the review approach. For the canopy, alternate both shader paths on the same scene with the same sun map, reading the previous pigment from an independent R8 texture. Sum the WebGL timer queries for the canopy draws in each frame. For FXAA, alternate the shaders against the same graded image. Report the median of 30 measurements per variant. Repeat the canopy test with the order changed and 26 measurements per variant, including a third trial deriving all colour channels from one mask. The table shows only the original and selected variants. Each cell gives milliseconds before and after.

| Route | Canopy | Canopy repeat | FXAA |
| --- | ---: | ---: | ---: |
| Zoncolan | 2.021 → 1.995 | 2.014 → 2.009 | 2.710 → 2.684 |
| Mende | 1.582 → 1.577 | 1.604 → 1.593 | 2.709 → 2.675 |
| Laruns | 2.974 → 2.886 | 2.964 → 2.968 | 2.956 → 2.929 |
| Alps | 2.222 → 2.629 | 2.041 → 2.036 | 2.916 → 2.882 |
| Norway | 3.862 → 3.829 | 4.301 → 3.958 | 2.789 → 2.767 |
| Japan | 2.627 → 3.265 | 2.993 → 2.481 | 2.916 → 2.876 |

The mean FXAA time fell from 2.833 to 2.802 ms. The canopy differences reversed on some routes. Across the six views the mean rose by 0.149 ms in the first test and fell by 0.145 ms in the second. Treat this as a visual improvement with uncertain GPU cost. A lower lookup count alone cannot establish higher frame rates.

### Camera checks

Use the 20-minute profiles, summer lighting and the Ultra rider camera at 1408 × 792. Sample every race at the approach and 55 metres from the line. In the Alps, Japan, Jura, Norway, Outback, Costa Brava and Tuscany sample 36% and 69% of each free ride.

First hold the scene and sun map still. Read the HDR buffer with both canopy paths, then restore the new one and read it again. The controls matched on every view. Each version had the same number of camera draws and triangles. The full draw and triangle counts including the sun also matched the earlier review. All 49 routes retained their lengths and tracked populations of fans, roadside props and trees.

Then compare both FXAA paths in the unscaled 8-bit output buffer, keeping the graded image identical for each pair. The comparison covered all four channels. No pixel changed in these views. The JPEG pairs illustrate the two builds separately, so flags, clouds and people can move between shots.

| Sample | Views | HDR pixels per version | Views with leaf changes | HDR pixels changed | Any channel changed by more than 0.005 | FXAA pixels changed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 46,835,712 | 39 | 5,221,192 | 3,218,840 | 0 |
| Tour | 42 | 46,835,712 | 42 | 5,653,019 | 3,357,214 | 0 |
| Free rides | 14 | 15,611,904 | 10 | 1,873,706 | 1,034,827 | 0 |
| All | 98 | 109,283,328 | 91 | 12,747,917 | 7,610,881 | 0 |

An HDR difference can disappear in the final display. These counts locate affected areas and check for unintended changes. They cannot score how natural a tree looks.

### Measure presentation on the laptop

The [mixed benchmark](README.md#shared-renderer-benchmark) ran on Intel HD Graphics 620 with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1`. The route order used the zero-based arguments `--mixed 19 norway 34 alps 39 japan`. All rides retained 4096² sun shadows. Crowd counts and field sizes matched, with 40 riders in each race and one on each free ride.

The first sample used 2.5 seconds of warmup and 8.8 seconds per recording. Each pair compared independent production review builds. The starting order alternated between climbs and free rides, with the Mende order reversed. At native 1080p each pair started with the other build. The 19-second repeats started with the newer build at 1080p and the older build at 792p. Norway ran again after the laptop rested.

The combined figures pool Chrome display intervals from the six short rides per resolution. The race and free ride rows show subsets of each group. The p95 column gives the frame time that 95% of the recorded intervals met or beat.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 28.99 | 29.07 | 47.77 | 47.06 | 3.08% | 2.54% |
| 792p · Races | 28.37 | 28.53 | 49.06 | 48.76 | 4.28% | 3.46% |
| 792p · Carnia · Monte Zoncolan | 27.91 | 29.28 | 48.16 | 46.48 | 4.08% | 0.78% |
| 792p · Free rides | 29.60 | 29.62 | 45.67 | 43.98 | 1.92% | 1.66% |
| 792p · Norway | 29.70 | 29.85 | 44.26 | 47.09 | 0.38% | 1.52% |
| 792p · Mende · Croix Neuve | 29.62 | 28.64 | 44.99 | 48.76 | 2.69% | 3.98% |
| 792p · Alps | 29.87 | 29.76 | 44.44 | 41.93 | 2.28% | 1.15% |
| 792p · Ossau · Laruns | 27.60 | 27.66 | 50.11 | 50.64 | 6.20% | 5.76% |
| 792p · Japan | 29.24 | 29.24 | 47.91 | 46.09 | 3.11% | 2.33% |
| 1080p · Combined | 22.71 | 23.21 | 60.68 | 60.02 | 30.10% | 27.33% |
| 1080p · Races | 21.90 | 21.72 | 62.35 | 61.91 | 34.32% | 36.19% |
| 1080p · Carnia · Monte Zoncolan | 20.20 | 20.47 | 64.26 | 64.36 | 51.12% | 48.33% |
| 1080p · Free rides | 23.51 | 24.70 | 58.74 | 56.06 | 26.17% | 19.54% |
| 1080p · Norway | 22.10 | 25.78 | 61.60 | 54.09 | 37.63% | 12.83% |
| 1080p · Mende · Croix Neuve | 22.25 | 21.44 | 61.19 | 63.25 | 35.90% | 42.02% |
| 1080p · Alps | 21.72 | 21.31 | 60.18 | 59.52 | 40.53% | 43.85% |
| 1080p · Ossau · Laruns | 23.26 | 23.24 | 59.63 | 58.91 | 18.14% | 20.10% |
| 1080p · Japan | 26.70 | 27.01 | 50.13 | 50.61 | 5.11% | 6.75% |
| 1080p · Mende repeat | 22.01 | 22.00 | 59.73 | 62.31 | 36.60% | 37.89% |
| 1080p · Norway repeat | 24.89 | 15.97 | 55.91 | 170.86 | 16.07% | 37.29% |
| 792p · Mende repeat | 29.33 | 29.13 | 46.35 | 46.83 | 3.23% | 3.44% |
| 1080p · Norway after rest | 21.95 | 21.93 | 60.99 | 60.00 | 36.45% | 37.26% |

The combined 792p result was close to the 30 FPS cap. One frame in twenty still took about 47 ms or longer. The clearest gain came on Zoncolan, where intervals over 50 ms fell from 4.08% to 0.78% in the short run. Mende went the other way. Its longer runs were closer in average FPS, with slower p95 times on both resolutions. The share of long frames also grew across the three races at 1080p. A 0.03 ms saving on FXAA cannot close that gap.

Norway shows why the free ride average needs context. The first 19-second recording with the new build had 68 display intervals over 100 ms. The GPU averaged 639 MHz versus 966 MHz for the older build. The CPU core throttle counter rose by 64 in the first six seconds. Between roughly 8 and 16 seconds the GPU sampled at 300 MHz throughout and 59 of those 68 stalls occurred. Clock samples were about 240 ms apart. They show when the slowdown happened, but cannot establish its cause.

After 58 seconds of idle time the package temperature was 56 °C. With the new build first again, Norway ran at 21.93 FPS with a mean GPU clock of 968 MHz. The previous build ran at 21.95 FPS at 1026 MHz. Neither showed a throttle increment or a frame over 100 ms. Log both clocks and display times in future comparisons and keep anomalous runs visible. Stable 30 FPS on Ultra remains an open target.

## Which roadside groups changed since the last frame?

The GPU was still busy shading the road. In the 1080p rider view 34 m beyond the approach marker, the most expensive single camera draw at Mende was the road at 2.20 ms. The same draw took 2.99 ms in the Alps and 2.82 ms in Japan. A shader specialised for asphalt changed some pixels and failed to deliver a consistent saving. A second trial reused world coordinates for fog, cloud shade and road colour. Six views matched, but the apparent timing advantage disappeared when we reversed the order and kept the materials ready. Neither experiment shipped in this revision.

A separate CPU profile showed the camera and shadow traversals spending time checking individual rows of spectators and trees. The [shared visibility code](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts) now uses the same plane test for roadside groups that roads and trees already use. Each bit in a 16-bit mask represents one contiguous run of instances. When a plane contains an entire group, every run passes that plane. Only planes crossing the group need individual checks.

Camera and sun store separate masks. Recheck the receiving area and ridge cover before comparing masks. Identical counts can hide different selections after turning a corner. An unchanged mask can skip copying, except when the season or jersey colours have changed. After a change, preserve the unaffected prefix and copy adjacent visible runs together in their original order. This also covers a new run adjoining the last unchanged one. Transformed stands and multi-view cameras retain their individual box tests.

In [open worlds](../../packages/terrae-worlds/src/shared-scene/open-world-landscape.ts), a diagonal row can span a valley while its trees all fall outside the view. Test the previous hit first and still check it against the current camera or shadow planes. When the tile origin only translates the row, shift both corners of the axis-aligned box directly. Rotations and other transforms keep all eight corner transforms. A different tree silhouette retains the existing sphere test.

A separate stress test compared the previous and current functions on 48 batches of 12 to 1,027 instances. It moved the camera, sun, ridge and receiving area over 180 steps, changed colours every seventh step and applied a nonuniform transform every fifth step. All 17,280 visibility results matched. For the 12,155 accepted batches the instance order, update ranges, versions and 9,815,269 matrix and colour values matched byte for byte.

### Measure the individual checks

Capture the live groups 0, 34 and 64 m beyond the benchmark marker. Replay the previous and current functions in alternating order on the Intel HD 620 laptop. Move one side plane by 0 to 3.45 m in steps of 0.15 m, check matching selections and time 16 batches per version after warmup. Each batch repeats the group until it has at least 13,600 individual tests. The table averages the per-view medians in microseconds per group of checks. These figures exclude simulation, rendering and presentation.

| Group | Views | Before (µs) | After (µs) | Faster views |
| --- | ---: | ---: | ---: | ---: |
| Race camera | 15 | 65.6 | 49.2 | 15 |
| Carnia · Monte Zoncolan | 3 | 88.2 | 62.5 | 3 |
| Loire · Angers | 3 | 55.3 | 41.4 | 3 |
| Mende · Croix Neuve | 3 | 69.5 | 52.7 | 3 |
| Ossau · Laruns | 3 | 82.5 | 70.0 | 3 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 3 | 32.7 | 19.4 | 3 |
| Race shadows | 15 | 37.8 | 28.1 | 15 |
| Carnia · Monte Zoncolan | 3 | 47.3 | 39.0 | 3 |
| Loire · Angers | 3 | 28.0 | 19.7 | 3 |
| Mende · Croix Neuve | 3 | 33.1 | 24.7 | 3 |
| Ossau · Laruns | 3 | 36.3 | 26.6 | 3 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 3 | 44.4 | 30.2 | 3 |
| Free ride rows | 15 | 47.3 | 42.2 | 4 |
| Alps | 3 | 69.9 | 70.5 | 0 |
| Japan | 3 | 42.1 | 45.2 | 0 |
| Jura | 3 | 32.1 | 32.1 | 1 |
| Norway | 3 | 81.5 | 51.9 | 3 |
| Outback | 3 | 10.8 | 11.3 | 0 |

The camera and shadow work together saved about 0.026 ms on the sampled races. Norway accounted for most of the benefit in tree rows. In Japan those checks were slightly slower. These savings are small in a 33.33 ms frame budget.

### Keep the roadside selection and vary the asphalt

In the rider view the wheel paths had the same finish across their width. The [road shader](../../src/components/world3d/stage-asphalt.ts) now uses the existing two samples of aggregate to vary the wear. Long strokes darken narrow patches within each wheel path. Where passing tyres have polished the road most, reduce the relief of the grit and cool the binder slightly. Between those paths the rougher aggregate catches the light. The texture sizes, number of reads, crack and repair locations, wet reflections and other surface types stay the same.

The camera check used 20-minute races at the benchmark position and 55 metres before the line. In the Alps, Japan, Jura, Norway, Outback, Costa Brava and Tuscany it used 36% and 69% of each route. All captures used the Ultra rider camera in summer at 1408 × 792.

For each tested group, evaluate both visibility functions on the same live view. Compare the decisions and, for accepted race batches, the ordered matrix and colour buffers where present. The totals include repeat camera passes, shadow checks and offscreen rejections. Compare the population of tracked props, fans and trees along each route as well as both rider counts, draw calls and triangles including the sun with the previous run. Every comparison matched.

Separately, hold the tick and sun map still. Compare the old and new road shading in the floating-point scene buffer. Restore the new shader and repeat the read. No channel changed in the repeat. The two Paris views kept their cobbles. The gameplay images in the review are separate captures, so flags and spectators can move between shots.

| Routes | Rider views | Visibility decisions checked | Views with road changes | HDR pixels changed | Pixels with any channel changing by more than 0.005 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 23,656 | 42 | 9,141,524 | 4,055,405 |
| Tour | 42 | 21,559 | 40 | 8,792,743 | 3,972,462 |
| Free rides | 14 | 18,821 | 14 | 3,140,883 | 1,490,372 |
| Combined | 98 | 64,036 | 96 | 21,075,150 | 9,518,239 |

### Time the road in isolation

Pause 34 metres beyond the benchmark camera in a 1920 × 1080 Ultra view. Alternate the old and new asphalt on the same frame and sun map. Sum GPU timer queries around the base road draws for each of 32 measurements per version. Repeat in the reverse route order with the other shader first. Medians are in milliseconds.

| Route | Before | After | Repeat before | Repeat after |
| --- | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 3.322 | 3.067 | 2.186 | 2.911 |
| Carnia · Monte Zoncolan | 2.446 | 2.577 | 2.555 | 2.582 |
| Ossau · Laruns | 2.208 | 2.366 | 2.300 | 2.485 |
| Alps | 4.050 | 4.109 | 4.363 | 3.320 |
| Japan | 3.256 | 3.307 | 3.315 | 3.265 |
| Norway | 4.398 | 4.030 | 3.829 | 3.617 |
| Mean | 3.280 | 3.243 | 3.091 | 3.030 |

The mean road cost was similar in the two versions. Norway was faster on both runs and Laruns was slower on both. Mende went from 0.255 ms faster to 0.725 ms slower. Treat tyre wear as a visual change. These measurements do not show a reliable GPU saving.

### Which scenery costs the most across these rides?

The initial 1080p profile covered six fixed rider views on the previous build. Time each draw with a GPU timer query, discard the first replay and group the next 11 replays by material inputs and terrain order. In each replay sum the colour draws with the road attributes, near or race ground meshes, and the trees with animated leaves. The table gives the median milliseconds in each group and the median of the combined times. It excludes shadows, depth-only work and post-processing. Per-draw queries add overhead, so use these figures to choose where to investigate.

| Camera | Road | Terrain | Trees | All three |
| --- | ---: | ---: | ---: | ---: |
| Mende | 2.293 | 1.335 | 2.656 | 7.244 |
| Zoncolan | 2.483 | 1.910 | 2.072 | 6.730 |
| Laruns | 2.500 | 3.555 | 4.241 | 11.418 |
| Alps | 3.669 | 3.931 | 2.669 | 11.450 |
| Japan | 4.097 | 2.350 | 3.248 | 11.354 |
| Norway | 4.115 | 1.904 | 4.697 | 11.718 |

Laruns and Norway both spend over 4 ms on the trees in this capture. Start the next comparison with their shared canopy shader. Keep the same wind animation, branch shapes, tree count and shadow map. Verify the change with the rider camera and the moving benchmark because timing a single leaf draw misses the contribution of the other stands.

### Moving rides on the laptop

Use the [mixed benchmark](README.md#shared-renderer-benchmark) with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1` and 40 racers. The zero-based route arguments were `--mixed 19 norway 34 alps 39 japan`. Alternate independent production review builds between each climb and free ride, and reverse which build starts the Mende pair. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Run the 19-second Mende repeats in reverse order at each resolution. Repeat Laruns at 792p with the new build first and Mende at 1080p once more with the old build first. The combined figures pool Chrome display intervals within each six-ride sample. The race and solo rows are subsets. The 4096² sun texture, output resolution, recorded crowds, field sizes and effects matched within each pair.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.05 | 29.01 | 46.82 | 48.31 | 2.88% | 3.53% |
| 792p · Races | 28.46 | 28.57 | 47.57 | 49.80 | 3.34% | 4.65% |
| 792p · Carnia · Monte Zoncolan | 27.95 | 29.07 | 48.80 | 48.53 | 4.90% | 3.91% |
| 792p · Free rides | 29.63 | 29.46 | 45.98 | 45.29 | 2.43% | 2.45% |
| 792p · Norway | 29.51 | 29.44 | 48.40 | 48.66 | 3.88% | 3.09% |
| 792p · Mende · Croix Neuve | 28.77 | 28.81 | 47.57 | 48.91 | 3.57% | 4.35% |
| 792p · Alps | 29.83 | 29.71 | 42.43 | 43.30 | 1.52% | 1.53% |
| 792p · Ossau · Laruns | 28.67 | 27.83 | 45.69 | 50.65 | 1.59% | 5.74% |
| 792p · Japan | 29.56 | 29.22 | 45.98 | 45.85 | 1.92% | 2.72% |
| 1080p · Combined | 23.20 | 23.68 | 59.79 | 59.01 | 26.45% | 23.80% |
| 1080p · Races | 21.89 | 22.70 | 61.78 | 61.04 | 33.85% | 30.10% |
| 1080p · Carnia · Monte Zoncolan | 20.69 | 20.94 | 62.56 | 62.87 | 45.60% | 42.39% |
| 1080p · Free rides | 24.50 | 24.67 | 56.51 | 55.74 | 19.84% | 18.00% |
| 1080p · Norway | 21.57 | 22.11 | 59.05 | 59.44 | 41.27% | 37.11% |
| 1080p · Mende · Croix Neuve | 22.15 | 24.49 | 61.24 | 56.71 | 32.47% | 18.60% |
| 1080p · Alps | 24.97 | 25.06 | 54.56 | 53.51 | 15.53% | 14.55% |
| 1080p · Ossau · Laruns | 22.83 | 22.66 | 60.37 | 61.09 | 24.50% | 31.16% |
| 1080p · Japan | 26.97 | 26.84 | 51.98 | 50.25 | 6.75% | 5.51% |
| 1080p · Mende repeat · new build first | 25.20 | 21.61 | 54.92 | 62.55 | 12.34% | 38.54% |
| 792p · Mende repeat | 29.42 | 29.66 | 45.48 | 45.09 | 2.51% | 2.31% |
| 792p · Laruns repeat | 27.82 | 27.88 | 50.05 | 48.73 | 5.11% | 4.54% |
| 1080p · Mende repeat · old build first | 21.78 | 21.66 | 61.62 | 61.22 | 36.32% | 37.71% |

### What still misses the target?

At 1408 × 792 the six short rides averaged 29.01 FPS, down from 29.05. The share of intervals over 50 ms rose from 2.88% to 3.53%. Laruns had the largest increase, from 1.59% to 5.74%. In the longer run with the new build first, it fell from 5.11% to 4.54%. The two builds were within 0.06 FPS on that repeat. Mende was close to the cap on its longer 792p ride, but even there one frame in 43 took over 50 ms.

The six short native 1080p rides rose from 23.20 to 23.68 FPS. Mende alone went from 22.15 to 24.49 FPS in the short test, then from 25.20 to 21.61 FPS in the first longer test. The first build in each pair ran slower. In the second 19-second comparison the old build ran first at 21.78 FPS, followed by the new build at 21.66 FPS. The CPU thermal throttle counter increased by 14 during that final run. All other recordings had a zero increase.

Pooling the two 19-second Mende runs per build at 1080p gives 23.49 FPS before and 21.63 after. Intervals over 50 ms rose from 23.46% to 38.12%. The old build varied by 3.42 FPS between repeats, and the new build by 0.05 FPS. Keep the Mende regression open. These data cannot distinguish a change in rendering cost from variation in laptop performance. The visibility checks use less CPU time, but neither resolution held a steady 30 FPS across all rides.

## Light the forest and the roadside trees together

A flat green cedar in the Norway rider camera belonged to the gull encounter. The pixel came from the combined roadside scene after the forest had already drawn. Looking only at the forest material would have missed it. In this case, reading a few pixels after successive colour draws identified the object. Keep that readback confined to diagnosis.

The [canopy painter](../../packages/terrae-worlds/src/shared-scene/canopy-light.ts) estimates overhead shelter once per species. It projects the crown vertices and triangle centres into a small height grid. Each leaf vertex checks the surrounding nine cells for higher branches. Exposed tips pick up warmer light while the fork below a higher bough takes a cooler tint. This is a local colour estimate. The wind, season colours, sun map and full tree geometry remain active.

The [roadside models](../../packages/terrae-worlds/src/shared-scene/tree-models.ts) now use the same shelter and spruce shaping as the surrounding trees. Preserve the upper and lower face inks before bending the boughs to keep the original triangle indices. [Stationary trees](../../packages/terrae-worlds/src/shared-scene/living-stage.ts) borrow the forest’s existing two textures. Their unused motion coordinates hold the local brush coordinates. A negative mode selects needle or broadleaf paint and keeps these coordinates out of the motion calculation. Moving objects keep their original trajectories. The forest adds no texture reads. The combined roadside material samples one of the existing textures where it draws these leaves.

### Reuse a model when a new scene comes into range

Previously, each placement traversed the Blender faces, built a map of colour seams and scanned the illuminated parts. Compile that mapping once per model on demand. Append the transformed corners with the current cue, motion, lamp intensity and index offset. Keep the original order of first use. The cache holds model data for the module lifetime. It contains no scene or GPU objects.

For a replay in Node on the Intel HD 620 laptop, assemble a group once per stage object. Warm up each version eight times, alternate which runs first on 32 samples and time the constructor and placements. Use four repetitions per sample for the full group or the non-tree models and 25 for the trees. The table shows median milliseconds per group. It excludes the first cache fill, final geometry conversion, rendering and presentation. Each group is timed independently.

| Cached placements | Models | Before | After | Faster samples |
| --- | ---: | ---: | ---: | ---: |
| All | 27 | 5.410 | 1.509 | 32 of 32 |
| Trees | 4 | 0.729 | 0.215 | 32 of 32 |
| Other models | 23 | 5.285 | 1.384 | 32 of 32 |

The separate comparison placed each model three times with rotation, scaling and motion after a box. Across 30,723 vertices and 46,578 triangles, all indices and lamp intensities matched. The 23 non-tree models matched every attribute byte for byte. Of the tree vertices, 3,112 used static leaf coordinates. All moving vertices retained their original excursions.

### Skip only the fully folded shoots

[Additional evergreen shoots](../../src/components/world3d/scenery-draws.ts) shrink into the trunk between 25 and 49 metres. Previously a draw stopped at the last tree within 50 metres. A bend could put distant instances before that final tree. Across 40 positions on ten routes those intervening instances accounted for 34,612 of 88,412 shoot triangles. They have no visible area, but their vertices still ran through the shader.

Keep the one-metre guard and the original order. If the nearby instances form a prefix, the shoot draw borrows the parent buffers. On the first gap, give that draw its own buffers. When the parent changes colour or pose, refresh the selection. For a camera change, update from the first different instance. The complete trees and sun casters stay untouched.

For the comparison, use both camera positions on every 20-minute stage and the 36% and 69% positions in the seven free rides. Record the current list and compare its transforms and colours with the near trees of the complete page. On the same frozen scene with the same sun map, replay the previous prefix and then the new selection. Read the 1408 × 792 scene buffer before grading. The test holds the new branch colours constant. The separate before and after screenshots include the visual changes.

| Series | Views | Views with folded shoots | Shoot triangles before | After | Pixels changed by selection |
| --- | ---: | ---: | ---: | ---: | ---: |
| Giro | 42 | 7 | 27,528 | 15,780 | 0 |
| Tour | 42 | 5 | 20,124 | 15,440 | 0 |
| Free rides | 14 | 5 | 23,264 | 12,144 | 0 |
| All | 98 | 17 | 70,916 | 43,364 | 0 |

All 109,283,328 pixels matched on both comparisons. The number of draw calls, riders in camera range and tracked roadside objects also matched the previous build. The 38.9% saving applies to the extra shoot triangles in this sample. Their share of the whole scene is small and varies with road position.

### Check the whole scene before changing a shadow shader

Another experiment rotated the five directional PCF offsets with one sine and cosine pair per fragment. Across six 1080p cameras the mean of the per-view median times for shadow receivers fell by 0.195 ms in one order and 0.111 ms in reverse. Timing the whole colour pass instead raised the mean by 0.320 ms, with the largest increase in the Alps. None of the sampled HDR channels changed by more than 0.005. Keep the original shadow shader until a repeatable saving appears in full rides.

### Moving rides on the laptop

On the Intel HD 620 laptop use the [mixed benchmark](README.md#shared-renderer-benchmark) with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1` and 40 racers. The zero-based route arguments were `--mixed 19 norway 34 alps 39 japan`. Alternate independent production review builds between each climb and free ride, and reverse which build starts the Mende pair. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Run the 19-second Mende repeats in reverse order at each resolution. The combined figures pool Chrome display intervals within each six-ride sample. The race and solo rows are subsets. The 4096² sun texture, output resolution, recorded crowds, field sizes and effects matched within each pair.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.11 | 29.28 | 47.22 | 47.00 | 2.93% | 3.37% |
| 792p · Races | 28.80 | 29.15 | 48.42 | 48.30 | 3.69% | 3.91% |
| 792p · Carnia · Monte Zoncolan | 28.07 | 28.53 | 49.33 | 51.33 | 4.88% | 5.98% |
| 792p · Free rides | 29.41 | 29.41 | 45.65 | 46.13 | 2.19% | 2.84% |
| 792p · Norway | 28.88 | 28.86 | 46.32 | 48.72 | 1.97% | 3.54% |
| 792p · Mende · Croix Neuve | 29.24 | 29.39 | 49.46 | 45.41 | 4.28% | 2.33% |
| 792p · Alps | 29.56 | 29.52 | 47.83 | 45.49 | 3.08% | 3.09% |
| 792p · Ossau · Laruns | 29.10 | 29.55 | 46.55 | 48.30 | 1.96% | 3.47% |
| 792p · Japan | 29.79 | 29.85 | 43.23 | 42.17 | 1.53% | 1.91% |
| 1080p · Combined | 24.76 | 24.53 | 56.24 | 57.24 | 15.72% | 16.25% |
| 1080p · Races | 23.58 | 23.40 | 58.56 | 59.79 | 21.77% | 20.78% |
| 1080p · Carnia · Monte Zoncolan | 23.60 | 22.90 | 56.97 | 60.60 | 21.74% | 23.88% |
| 1080p · Free rides | 25.94 | 25.66 | 53.79 | 54.29 | 10.23% | 12.13% |
| 1080p · Norway | 25.50 | 24.72 | 55.33 | 55.14 | 13.39% | 13.36% |
| 1080p · Mende · Croix Neuve | 24.64 | 24.05 | 56.52 | 56.95 | 17.59% | 18.96% |
| 1080p · Alps | 24.96 | 25.14 | 55.06 | 55.75 | 14.61% | 14.93% |
| 1080p · Ossau · Laruns | 22.48 | 23.26 | 64.48 | 59.29 | 26.40% | 19.61% |
| 1080p · Japan | 27.36 | 27.12 | 48.27 | 51.84 | 3.32% | 8.40% |
| 1080p · Mende repeat | 24.54 | 23.91 | 57.45 | 58.98 | 13.30% | 19.38% |
| 792p · Mende repeat | 29.56 | 29.71 | 43.91 | 44.97 | 1.78% | 1.95% |

### Separate time between draws from time spent drawing

The six 792p rides went from 29.11 to 29.28 FPS while the proportion of display gaps over 50 ms rose from 2.93% to 3.37%. At native 1080p the same set fell from 24.76 to 24.53 FPS and long gaps rose from 15.72% to 16.25%. The CPU thermal throttle counter increased on the old build in the short Mende 792p and Laruns 1080p runs. It stayed flat during both longer Mende pairs. Neither resolution held a stable 30 FPS across these rides.

Mende at 1080p fell by about 0.6 FPS in both orders. In the 19-second repeat, intervals over 50 ms increased from 13.30% to 19.38%. Keep this regression open. In the same repeat the median time from draw start to submission went from 16.2 to 14.7 ms. Time spent issuing a draw by itself cannot explain the slowdown.

For each submission interval, pair the wait since the last submission with the work of the current draw. The numbers below count components of the same interval. A gap may have neither component over the limit or have both over it. The Chrome display trace is independent.

| New build | Submissions over 50 ms | Wait over 33.33 ms within those | Draw work over 33.33 ms within those |
| --- | ---: | ---: | ---: |
| Six rides at 792p | 40 | 29 | 3 |
| Six rides at 1080p | 214 | 172 | 4 |
| Mende repeat at 792p | 10 | 4 | 3 |
| Mende repeat at 1080p | 102 | 85 | 4 |

### Which waits include a declined refresh?

In a separate 11.5-second diagnostic on the new build, record each animation callback’s timestamp, the actual start of the game callback and the return value of the frame limiter. Match the accepted callbacks to the original draw starts. Between each pair count all declined callbacks. Do this before inferring that the limiter caused a long wait. The browser can delay the next callback while the GPU or compositor works.

| Ride | Submission intervals | Over 50 ms | Of these with no declined callback | One declined | Two declined |
| --- | ---: | ---: | ---: | ---: | ---: |
| 792p · Mende | 337 | 7 | 0 | 4 | 3 |
| 792p · Norway | 333 | 12 | 0 | 6 | 6 |
| 1080p · Mende | 287 | 36 | 25 | 11 | 0 |
| 1080p · Norway | 286 | 44 | 44 | 0 | 0 |

At 792p, drawing on every second callback is normal on a 60 Hz display. For nine of the 19 long gaps the game declined two callbacks, so compare the browser’s refresh phase with the actual callback start when testing the 30 FPS gate. Keep the simulation on elapsed time. At 1080p the first callback arrived over 33.33 ms after the preceding submission in 57 of the 80 long gaps. A change to the gate alone cannot fill that time.

Counting the callback intervals from the first accepted draw start to the last gives 56.17 callbacks per second in Mende and 57.74 in Norway at 792p. At 1080p those rates fell to 28.21 and 24.93 respectively. In Norway at native resolution, the limiter accepted every one. These rates describe the game under load. They do not measure the physical panel’s refresh rate.

## Share shadow geometry across race stages and free rides

A boulder in this kit uses 240 face corners to draw 80 triangles. It has only 42 distinct positions. At a colour seam, two corners in exactly the same place can have different normals and different pigments. The ordinary opaque sun shader only needs their positions.

[Model indexing](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts) already built a separate depth mesh for some large race batches. [Shared sun draws](../../src/components/world3d/scenery-draws.ts) can now also use it for small groups. Look up the source position buffer and require the same index buffer. A view with a different index can contain a different selection of triangles. Keep custom shadow shaders, crowd animation, alpha cutouts, draw ranges and the camera's material seams intact.

Prepare the shared indices once when building roadside stone, railings and flowering bushes in the free rides, and for more of the race scenery including camper vans, street lamps and pots. For the camera, reuse a corner only when every attribute matches. Neither pass removes triangles or changes their order. A camper still has 1,476 triangles. Its 4,428 face corners now refer to 812 distinct shadow positions.

The deliberate art change is separate. [Shared trees](../../packages/terrae-worlds/src/shared-scene/tree-models.ts) spread the buried trunk ring unevenly before computing normals. A tree with its next ring just above the ground can flare more than a fir or distant tree with one long first segment. This leaves the crown and ground height intact, with no extra vertices, textures or per-frame updates.

### Measure the shadow pass separately

Freeze the rider camera 34 metres beyond the review approach on each route, holding the new trunk shape, weather, animation and lighting constant. Compare the old and new index paths inside the same scene. Read the full floating-point HDR camera buffer and the 4096 × 4096 sun depth map, including a repeat control. For timing, alternate the order of the two paths over 24 pairs of WebGL timer queries per view. Scope the query to the shadow pass and keep readback outside it.

| Rider camera | Shadow ms before | After | Shadow positions before | After |
| --- | ---: | ---: | ---: | ---: |
| Carnia · Monte Zoncolan | 1.823 | 1.851 | 234,103 | 184,719 |
| Mende · Croix Neuve | 1.699 | 1.545 | 220,414 | 181,582 |
| Ossau · Laruns | 1.831 | 1.824 | 218,744 | 164,095 |
| Paris | 2.007 | 2.010 | 53,473 | 43,427 |
| Alps | 0.883 | 0.692 | 108,017 | 42,689 |
| Japan | 1.062 | 0.995 | 151,976 | 101,387 |
| Norway | 1.132 | 1.036 | 170,865 | 123,815 |
| Costa Brava | 0.648 | 0.633 | 22,904 | 22,904 |

The shadow counts sum the number of distinct referenced indices in each tracked draw times the number of instances. They describe the input to the GPU. They cannot tell us the exact number of cache hits. Identical triangle counts in each pair and identical pixel values at every checked position are separate checks.

Across these eight views, the tracked shadow draws referenced 1,180,496 positions before and 864,618 after. The mean of their scene-wide shadow medians fell from 1.386 to 1.323 ms. Zoncolan and Paris were slightly slower. All 134,217,728 depth samples and 8,921,088 HDR pixels matched. These results isolate the indexing change. The moving runs below also include the change to tree roots.

Across the same views in reverse order, the mean of the per-scene medians fell from 1.366 to 1.300 ms. Zoncolan rose slightly in both runs. The other seven views improved on the second run. Keep both samples and avoid attributing variation in whole-frame delivery to a fraction of a millisecond of shadow work.

### Test a returning group after the first group grew

At the Aprica finish, one comparison matched and the next repeat of the same view changed about 4,350 pixels. Switching only the camera indices did not trigger it. With the shadow grouping switched, a six-instance batch could overwrite the beginning of a neighbouring batch. On return, that neighbour still had the same object ID, source version, offset and count. Those keys were all correct, yet part of its destination buffer belonged to the previous group.

Keep the allocated slots but only reuse entries from the last nonempty layout. In the [regression test](../../src/components/world3d/scenery-root.test.ts), show A and B with three and six instances, then C with six, then A and B again. Check both sets of transforms, the camera colours and the fade mask. Also hide the entire page for one frame. It can reuse the previous layout on return because no other group wrote to the page.

Use the rider camera at the approach and 55 metres from the finish on all 42 race stages in their 20-minute versions. Add the 36% and 69% positions in the Alps, Japan, Jura, Norway, Outback, Costa Brava and Tuscany. After the slot fix, the Aprica finish matched across four full shadow-map comparisons. All 98 views matched through a new–old–new comparison of the index paths. The 109,283,328 HDR pixels, triangle counts per view and tracked roadside inventories matched. The paired screenshots include the separate tree change and may differ in animation timing. These checks cover selected points along each ride.

### Identify the first available callback

On a laptop with a 30 FPS limit a 50 ms gap can have several causes. Add the optional [skipped refresh callback](../../src/components/world3d/world-scene.ts) to the review harness and use the same monotonic clock as the draw observer. The normal ride does no sample collection. The [gap measurements](../ride-performance/metrics.mjs) report three aligned series.

- `pacing.wait[i]` measures the time from submission i until draw i + 1 begins.
- `pacing.firstRefresh[i]` measures the time from that submission to the first callback, whether accepted or declined.
- `pacing.skipped[i]` counts callbacks the limiter declined in between. A zero means the next draw began on the first opportunity.

The difference between wait and first refresh includes time until another browser callback arrives. It does not measure work done by the limiter. A late first callback can reflect GPU load, browser scheduling or other work. Keep Chrome display events separate from these submission times.

Two experiments changed the admission rule at 1408 × 792 on Mende and Norway. Following the browser timestamp while enforcing minimum spacing on the wall clock pushed Mende’s displayed p95 from 48.61 to 51.78 ms. Allowing an earlier callback only after a skip gave 47.77 and 47.58 ms respectively on Mende, but the proportion of display gaps over 50 ms rose from 2.72% to 3.64%. Neither change was retained. Ride timing, the 30 FPS default and the uncapped option are unchanged.

### Moving rides on the laptop

On the Intel HD 620 laptop use the [mixed benchmark](README.md#shared-renderer-benchmark) with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1` and 40 racers. The zero-based route arguments were `--mixed 19 norway 34 alps 39 japan`. Alternate independent production review builds between each climb and free ride, and reverse which build starts the Mende pair. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Run the 19-second Mende repeats in reverse order at each resolution. The combined figures pool Chrome display intervals within each six-ride sample. The race and solo rows are subsets. The 4096² sun texture, output resolution, recorded crowds, field sizes and effects matched within each pair.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.30 | 29.11 | 46.42 | 46.62 | 2.72% | 2.61% |
| 792p · Races | 29.00 | 28.75 | 46.50 | 46.94 | 2.35% | 2.64% |
| 792p · Carnia · Monte Zoncolan | 28.06 | 28.22 | 47.71 | 47.16 | 4.05% | 3.23% |
| 792p · Free rides | 29.61 | 29.48 | 46.38 | 46.23 | 3.08% | 2.58% |
| 792p · Norway | 29.54 | 28.83 | 48.62 | 49.51 | 3.86% | 4.37% |
| 792p · Mende · Croix Neuve | 29.76 | 28.70 | 43.78 | 47.68 | 1.53% | 3.17% |
| 792p · Alps | 29.60 | 29.77 | 45.99 | 43.97 | 2.69% | 1.53% |
| 792p · Ossau · Laruns | 29.18 | 29.33 | 47.10 | 46.08 | 1.56% | 1.55% |
| 792p · Japan | 29.68 | 29.82 | 43.23 | 43.97 | 2.68% | 1.91% |
| 1080p · Combined | 24.61 | 25.05 | 57.37 | 56.60 | 16.45% | 14.09% |
| 1080p · Races | 23.69 | 24.12 | 58.11 | 57.97 | 18.46% | 17.92% |
| 1080p · Carnia · Monte Zoncolan | 22.75 | 23.55 | 61.40 | 61.16 | 23.12% | 24.64% |
| 1080p · Free rides | 25.53 | 25.98 | 55.64 | 53.57 | 14.58% | 10.53% |
| 1080p · Norway | 24.94 | 25.09 | 55.07 | 53.98 | 18.26% | 13.18% |
| 1080p · Mende · Croix Neuve | 24.62 | 24.97 | 56.95 | 54.12 | 14.35% | 12.33% |
| 1080p · Alps | 24.80 | 25.33 | 58.10 | 56.81 | 17.05% | 13.51% |
| 1080p · Ossau · Laruns | 23.69 | 23.85 | 57.37 | 57.21 | 18.27% | 17.14% |
| 1080p · Japan | 26.84 | 27.53 | 53.24 | 50.04 | 8.90% | 5.37% |
| 1080p · Mende 19 s | 24.79 | 25.28 | 54.41 | 56.75 | 14.44% | 14.38% |
| 792p · Mende 19 s | 29.36 | 29.53 | 47.30 | 44.01 | 3.05% | 2.50% |
| 1080p · Mende 13.5 s | 24.66 | 24.26 | 56.07 | 58.61 | 15.06% | 17.74% |
| 792p · Mende 13.5 s | 29.77 | 29.47 | 41.85 | 46.05 | 1.75% | 2.27% |

### What still delays the next frame

At 1408 × 792, the six rides showed a small drop in average FPS. The proportion of long displayed intervals fell on the free rides but increased on the climbs. Median CPU work on the climbs fell from 12.85 to 12.00 ms. At 1920 × 1080 it fell from 16.30 to 13.00 ms. Every 1080p route improved slightly in average FPS, although Zoncolan had more gaps above 50 ms.

On the new build at 1080p, 128 of the 195 submission gaps over 50 ms had no skipped refresh at all. In 118 cases the first available callback arrived more than 33.3 ms after the previous submission. Only four of those 195 draws took more than 33.3 ms of measured work. At 792p the pattern was different. Only three of the 44 long submission gaps had no skipped refresh. The next 1080p investigation should measure GPU and compositor delays together.

The 19-second Mende repeats improved average FPS at both resolutions, with a worse 1080p p95. The processor throttle counter advanced during both older-build repeats. The six-route samples had no such increases. The short and 19-second runs preceded the extra checks for restricted geometry views and the returning-slot fix. After those fixes we ran an additional comparison in separate browser sessions with a cooldown before every measurement.

Those final 13.5-second runs showed no increase in the CPU throttle counter during the timed windows. Mende was slower in both pairs, with the biggest increase in p95 at 792p. In the 1080p run, 49 of 53 long submission intervals had no skipped callback. This is a geometry and correctness improvement. Frame delivery on this laptop still varies, particularly on Mende, and no sample here establishes a stable 30 FPS lock.

## Share sunlight and colour grading across rides

### Why the 36 ms timer stayed out

In the first 1408 × 792 pilot, a one-shot timer could cover a late callback after the pacer had declined a refresh. It rechecked pause, visibility, canvas size and frame rate before letting the normal pacer draw. In 11-second runs, submission gaps over 50 ms following at least one declined refresh fell from 10 to 1 on Mende and from 6 to 1 in Norway. Chrome also displayed more frames on both rides.

The result changed in the six-ride test with the shading and shadow changes included. The timer build drew at 29.64 FPS on Zoncolan and 29.55 on Laruns. Chrome displayed only 28.95 and 28.84 respectively, six fewer intervals on each climb than the engine recorded. This happens when a new frame replaces a pending one or misses presentation. Across three climbs Chrome measured 29.06 FPS with 3.39% of intervals above 50 ms, compared with 29.32 FPS and 3.11% before. Across all six rides it measured 29.48 versus 29.51. The final build keeps the original refresh scheduling. Compare displayed frames before changing when the engine starts a draw.

### Measure shading and shadows separately

The two split-tone weights never overlap. Above the shadow shoulder at 0.32 the cool tint has zero weight. Up to 0.5 the highlight tint has zero weight. Apply just the contributing tint, preserving both original curves and the colour of the midtones. Match the entire shader block so a future change to either curve falls back to the original shader.

Render each fixed camera with both versions of the colour pass and alternate the order within each repeat. Across six 1920 × 1080 views, the median of the per-view paired changes in GPU time was −2.6% over 21 repeats and −3.0% over 24 repeats with the test order reversed. All 24,883,200 graded pixels agreed. These percentages apply only to colour grading.

A camera-hidden tree can still shadow the road. Use the actual light frustum and a separate instance list for each eligible fixed stand. Check material compatibility, shadow hooks and geometry before dropping any instances. On both a newly allocated page and a reused one, copy the selected transforms in order. Never use the sun selection for a camera draw. Animated crowds keep their own depth shaders.

Compare the full 4096² sun texture and the 1408 × 792 HDR scene from the same frame before and after the shadow change. In six views, all 100,663,296 depth texels and 6,690,816 scene pixels matched. The sun pass skipped 55,006 triangles in Norway, 46,273 in Japan, 42,513 in the Alps and 242 on Mende. Zoncolan and Laruns had no triangles to skip in these views. Sun timings varied even in the two unchanged scenes. Use triangle counts as the evidence for less work here.

### Moving rides on the laptop

On the Intel HD 620 laptop use the [mixed benchmark](README.md#shared-renderer-benchmark) with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1` and 40 racers. The zero-based route arguments were `--mixed 19 norway 34 alps 39 japan`. Alternate independent production review builds between each climb and free ride, and reverse which build starts the Mende pair. Reverse the starting order at native 1080p. Use 2.5 seconds of warmup and 8.8 seconds per recording. Run the 19-second Mende repeats in reverse order at each resolution. The combined figures pool Chrome display intervals within each six-ride sample. The race and solo rows are subsets. The 4096² sun texture, output resolution, recorded crowds, field sizes and effects matched within each pair.

| Ultra sample | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 29.40 | 29.23 | 45.64 | 47.67 | 2.06% | 3.19% |
| 792p · Races | 29.10 | 29.14 | 46.44 | 47.40 | 2.61% | 3.00% |
| 792p · Carnia · Monte Zoncolan | 28.09 | 28.42 | 49.51 | 49.52 | 3.24% | 4.02% |
| 792p · Free rides | 29.71 | 29.32 | 44.13 | 48.05 | 1.53% | 3.37% |
| 792p · Norway | 29.75 | 28.99 | 43.77 | 50.12 | 1.91% | 5.14% |
| 792p · Mende · Croix Neuve | 29.71 | 29.62 | 45.02 | 46.23 | 1.92% | 2.31% |
| 792p · Alps | 29.84 | 29.69 | 44.64 | 46.07 | 1.53% | 3.07% |
| 792p · Ossau · Laruns | 29.50 | 29.39 | 45.74 | 47.45 | 2.70% | 2.71% |
| 792p · Japan | 29.54 | 29.27 | 43.42 | 48.19 | 1.16% | 1.95% |
| 1080p · Combined | 24.80 | 25.02 | 55.91 | 56.28 | 13.86% | 14.21% |
| 1080p · Races | 23.87 | 24.25 | 57.95 | 57.90 | 19.11% | 16.77% |
| 1080p · Carnia · Monte Zoncolan | 23.10 | 23.89 | 59.59 | 57.08 | 22.17% | 18.66% |
| 1080p · Free rides | 25.73 | 25.79 | 52.42 | 54.07 | 9.00% | 11.80% |
| 1080p · Norway | 25.44 | 24.62 | 53.48 | 57.08 | 10.76% | 17.59% |
| 1080p · Mende · Croix Neuve | 24.89 | 24.82 | 54.26 | 56.89 | 14.22% | 14.22% |
| 1080p · Alps | 25.16 | 25.11 | 53.07 | 54.04 | 10.41% | 14.09% |
| 1080p · Ossau · Laruns | 23.63 | 24.02 | 58.70 | 59.05 | 21.26% | 17.54% |
| 1080p · Japan | 26.59 | 27.63 | 50.48 | 49.48 | 5.98% | 4.55% |
| 1080p · Mende repeat | 24.43 | 25.04 | 58.80 | 54.91 | 16.85% | 12.21% |
| 792p · Mende repeat | 29.82 | 29.76 | 45.20 | 42.72 | 1.95% | 1.42% |

### What made it to the screen

The original and updated builds both targeted 30 FPS. Across the six short 792p recordings the new build took 11.3 ms of median CPU time per draw, down from 12.0 ms. Chrome displayed slightly fewer frames and more gaps over 50 ms. The largest loss was Norway. On the three 1080p climbs median CPU work fell from 15.7 to 14.5 ms and display gaps above 50 ms fell from 19.11% to 16.77%. The free rides had more long gaps. On Mende the longer repeat had better 95th-percentile frame times at both sizes, although the shorter samples went the other way. The CPU throttle counter did not advance inside the measured windows. GPU clock speeds varied.

At 1080p, 151 of the updated build’s 189 long submission intervals had no skipped refresh at all. In 120 of those 189 intervals, the first available callback arrived more than 33.3 ms after the preceding submission. Only four had measured draw work over 33.3 ms. This leaves little room for a different frame limiter to improve full HD. A separate GPU profile of the original moving rides measured median GPU times of 35.4 ms on Mende and 36.8 ms in Norway, including about 20–22 ms in the main scene.

To isolate the rendering changes, freeze the camera, simulation, shadow pose and post clock. Alternate the old and new paths within the same frame for 24 pairs per view. Include the shadow pass, main scene, grading, anti-aliasing and other post effects. Compare the final canvas bytes before timing. The 12 views agreed on all 19,132,416 pixels. The median of the six per-view paired GPU changes was −4.15% at 792p and −0.97% at 1080p. This measurement is noisy. Two 792p climbs and one 1080p free ride were slower. These timings omit simulation and presentation, so use the Chrome table above for the actual riding experience. Neither resolution has a stable 30 FPS yet.

## Shared lighting, sun rays and spectator clothing

In [stage lighting](../../src/components/world3d/stage-lighting.ts) the painted shadow blend ends at 0.12 and highlights start at 0.38. The two regions cannot overlap. Compute only the contributing blend. Keep sky bounce and texture derivatives outside the branch. For the variant that tints shaded midtones, apply the tint before computing the midtone. A different ramp or a material with its own style control keeps its shader.

Check the lighting change alone by alternating programs while holding the scene, camera, animation and post clock fixed. Compare all four channels of the final 1920 × 1080 frame. The first six views comprised Mende, Zoncolan, Laruns, Norway, the Alps and Japan. Reverse program order and repeat the three climbs. All 18,662,400 pixels agreed. With 18 timed pairs per view the median of the per-view paired GPU changes was −3.69% and −2.67% in the repeat. Mean time across the per-view medians rose from 26.34 to 27.15 ms in the first run and was almost unchanged in the second. GPU clock and temperature varied. These are checks on equivalence and timing variability, not evidence of a guaranteed speedup.

[Ride post-processing](../../src/components/world3d/ride-post.ts) reads the red channel of the low sun mask once. Use R8 in place of RGBA8 and omit its depth attachment. Retain all taps, bilinear filtering, the full mask resolution and the alpha in the separate bright-pass input. Inspect the mask through the combine pass during warmup, including when a midday sun leaves the ray pass dormant. At 1920 × 1080 the 480 × 270 mask saves 388,800 colour bytes when allocated, plus depth storage. There is no ray pass to speed up at midday.

[The spectator models](../../packages/terrae-worlds/src/shared-scene/spectator.ts) now use the same vertices for a curled visor, light crown panels, a swept fringe and warmer cheeks. Keep shirt prints stable across camera pages. Remove the repeated terrain samples from each matching clothing shader branch. Close the gap at the waist by ending each thigh inside the hips and tapering the waistband under the jersey. Check both stances in three rows. The cheering rows still have 1,284, 267 and 158 triangles. The clapping rows have 1,308, 259 and 150. Joint IDs, index order and attribute sizes matched the previous models. The new crowd appearance deliberately changes the image. Compare the rider views separately from the lighting parity test.

### Moving climbs on the laptop

On the Intel HD 620 laptop use the [mixed benchmark](README.md#shared-renderer-benchmark) with `FRAME_RATE=30 DETAIL=ultra POST=full DISPLAY_TRACE=1 RIDE_AUDIO=1`, 40 racers, the summer 20-minute courses and the same three approach positions. Compare independent production review builds. At 1408 × 792 run Mende (34) new first, Zoncolan (19) old first and Laruns (39) new first. Reverse the order at 1920 × 1080. Use 2.5 seconds of warmup and 10.5 seconds per recording. Pool the Chrome display intervals for each combined row. Match actual output pixels, field size, spectator and prop inventories, 4096² sun texture, full effects and audio before comparing. Both versions ran after the restart. The restart alone cannot explain a difference between them.

| Ultra climb | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 792p · Combined | 28.43 | 28.50 | 49.86 | 49.77 | 4.80% | 4.46% |
| 792p · Mende · Croix Neuve | 28.65 | 29.16 | 50.10 | 49.63 | 5.32% | 4.25% |
| 792p · Carnia · Monte Zoncolan | 28.36 | 27.74 | 49.83 | 50.74 | 4.38% | 5.15% |
| 792p · Ossau · Laruns | 28.27 | 28.61 | 49.82 | 49.24 | 4.71% | 4.00% |
| 1080p · Combined | 24.10 | 24.72 | 61.82 | 58.44 | 19.26% | 15.19% |
| 1080p · Mende · Croix Neuve | 25.23 | 25.15 | 56.40 | 58.87 | 14.39% | 16.29% |
| 1080p · Carnia · Monte Zoncolan | 23.89 | 24.83 | 60.26 | 57.15 | 18.33% | 13.08% |
| 1080p · Ossau · Laruns | 23.18 | 24.16 | 63.78 | 58.44 | 25.51% | 16.21% |

### What the laptop actually displayed

792p had 895 earlier and 897 updated display intervals. Median CPU work per draw went from 11.5 to 12.6 ms. In the updated build, 37.1% of the display intervals were between 30 and 37 ms. The CPU throttle counter advanced during Carnia · Monte Zoncolan (updated build). Treat the results for these rides as observations under load.

1080p had 758 earlier and 777 updated display intervals. Median CPU work per draw went from 14.3 to 15.1 ms. In the updated build, 39.6% of the display intervals were between 30 and 37 ms. The CPU throttle counter advanced during Ossau · Laruns (updated build). Treat the results for these rides as observations under load.

An earlier run used the same lighting code and crowd sizes before the final waist adjustment. It reversed the build order on each climb. At 792p it went from 28.71 to 29.15 FPS and from 4.10% to 2.40% of intervals over 50 ms. At 1080p it went from 23.06 to 23.26 FPS. The older Laruns build in that first 1080p run averaged 90°C and its throttle counter rose by 230. Keep that run separate. Even the cooler 792p measurements fell short of a consistent 33.3 ms per frame.

Two discarded experiments are worth recording. Repartitioning middle-row fans into narrower viewing angles saved 14,853 of 7,635,922 triangles in six views while adding 14 draw calls. Keeping the original partitions avoids that trade-off. An opaque canvas changed the compositor path but had mixed results on the actual climbs. Keep the existing WebGL context.

The recordings cover a moving section on each of three climbs with the real rendering, race and audio paths in the review harness. They exclude the full dashboard. They cannot establish a full-stage minimum or predict performance on the Galaxy S23.

## Fullscreen timing and evergreen detail

### Check the display as well as the render buffer

The same rendered image can reach Chrome through very different presentation paths. On the Intel HD 620 with 40 racers, the median GPU time in separate timer-query runs at 1920 × 1080 was 26.80 ms at Mende and 29.61 ms on Monte Zoncolan. In another run with Chrome GPU and Viz tracing, the median duration of `SkiaOutputSurfaceImplOnGpu::SwapBuffers` was 27.83 and 29.94 ms respectively in headless mode. The wait can overlap GPU execution, so adding the two durations would double-count work.

On Zoncolan, the desktop test initially reported 30 FPS with a 1920 × 1080 canvas, but the outer window was only 968 × 1045. Discard that result. A second window reported fullscreen with an actual viewport of 948 × 1025. [Fullscreen mode](README.md#fullscreen-desktop-timing) disables viewport emulation and [checks the dimensions](../ride-performance/metrics.mjs) before saving. Keep the existing headless mode for build comparisons. Always distinguish these modes when comparing timing.

The physical panel was disabled during the fullscreen tests. Run a private 1920 × 1080, 60 Hz virtual Wayland output on the laptop, using hardware-accelerated Chromium and the Mesa Intel HD 620 driver. Chrome reported a 1920 × 1080 display and viewport at DPR 1 and both game buffers matched. The virtual compositor reported DMA-BUF feedback warnings. Chrome display events in this setup are useful for controlled comparisons. They cannot establish physical scanout, direct presentation or input latency.

### What stayed out of the game

Allowing refresh callbacks up to 7.5 ms early instead of 4 ms helped two short trials. Over the three 12.5-second fullscreen samples the pooled average went from 29.24 to 29.62 FPS. The 95th percentile went from 46.63 to 46.65 ms, and both runs had 28 gaps over 50 ms. The share of intervals between 30 and 37 ms decreased from 42.10% to 41.43%. Keep the original deadline. A separate 25 ms minimum spacing trial fell below 28.5 FPS on both climbs.

Replacing the FXAA neighbourhood reads with fixed texture offsets or integer fetches preserved every RGBA8 output pixel on Mende, Zoncolan, Laruns, Norway, Japan and the Alps at 1920 × 1080. All four alternatives were slower on all six views across 28 GPU samples per path per view. Leave the filter unchanged.

### Shape close sprays without adding triangles

On the [shared evergreens](../../packages/terrae-worlds/src/shared-scene/canopy-light.ts), plant both inner corners of each short spray on its parent bough. Interpolate the parent’s texture coordinates at these points. Spread the outer shoots unevenly across the branch and lean their normals toward the light on either side. Bake deeper, cooler shade near the trunk before dropping the temporary needle coordinates. The wind, branch count, distance fade, shader and GPU attribute layout stay the same.

An early version changed which branches grew smaller shoots. Restore the original main crown profile and use the existing shoots to vary the silhouette. [Geometry tests](../../src/ride/grove-model.test.ts) check both attachment points, needle coordinates, normal length, clearance and stem colour for four evergreen models. Compare the rider views 34 metres beyond the 20-minute approach markers on Mende, Laruns, Monte Zoncolan and Piani di Bobbio, plus the 36% mark and 34 metres on the Alps, Jura and Norway rides. The seven 1080p views drew 7,268,617 triangles per build, including 16,392 in the close shoots. Each pair kept the same draw calls, triangle count, roadside inventory and racers in camera range. The image pairs use independent animation clocks.

### Moving rides with the tree update

Use Ultra with 4096² shadows, full effects and the audio mixer running. Compare the deployed source at `8f6dbe8` with the tree update. Keep the 30 FPS cap, 2.5 seconds of warmup and 13.5 seconds of measurement. Run the new version first on Mende and Laruns and the previous build first on Zoncolan and Norway. Measure each in a fresh browser on the same virtual output. Three rides have 40 racers. Norway is a solo control. Pool the climb display intervals separately.

| Ultra route | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Gaps over 50 ms before | Gaps over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 29.14 | 29.49 | 44.24 | 46.91 | 9 of 392 | 7 of 396 |
| Carnia · Monte Zoncolan | 29.10 | 29.22 | 43.40 | 46.51 | 6 of 392 | 12 of 394 |
| Ossau · Laruns | 29.03 | 29.30 | 46.37 | 45.67 | 7 of 391 | 10 of 394 |
| Norway | 29.16 | 29.18 | 45.79 | 46.02 | 7 of 393 | 11 of 393 |
| Three climbs | 29.09 | 29.34 | 44.87 | 45.86 | 22 of 1175 | 29 of 1184 |

The short paired runs had no increase in the CPU throttle counter. The average rose by 0.25 FPS across the climbs, while p95 increased by 0.99 ms and the proportion of gaps over 50 ms rose from 1.87% to 2.45%. The shots show a visual change within the same geometry budget. These timing results do not demonstrate a speedup or stable 30 FPS.

Repeat Zoncolan for 30 seconds in reverse order. The deployed version had 17 of 877 gaps over 50 ms, averaging 29.30 FPS with a 45.80 ms p95. The update had 17 of 875, averaging 29.19 FPS with a 45.69 ms p95. The CPU throttle counter increased by 62 during the deployed run and by 66 during the updated run, including browser startup and teardown. Keep that pair separate. The short-run increase in long gaps did not repeat, but sustained thermal load remains a confounder.

Keep this change local for now. A stronger verification would use the physical display at 100% scaling in the full app, including the dashboard. These measurements cover selected rider sections in the review harness.

## Spectator visibility and fitted team jerseys

### Why can a frame with no long WebGL call still take 20 ms?

The Intel HD 620 shares a package with the i7-7500U CPU. On the Zoncolan approach we measured Chrome on a private 1920 × 1080 Wayland display. Three separate short investigations informed the next change.

- During 9.5 seconds of riding, four of the instrumented WebGL calls exceeded 0.65 ms. Together they accounted for about 4.2 ms out of 4,265 ms spent inside the frame callbacks. Timing the calls changes their cost. This does not measure asynchronous GPU execution.
- On another ride, the fastest 50 callbacks averaged 7.05 ms and the slowest 50 averaged 22.69 ms. The latter spent longer updating the world, collecting objects, rendering the sun and drawing the scene. The largest single game function by self samples in a separate JavaScript profile sorted spectators for the camera.
- Sample the four Linux CPU frequency readings about every 16 ms. For each draw, average the highest reported core frequency in samples from 6 ms before the draw until 10 ms after it. The quickest 50 callbacks averaged 4.84 ms at 3.25 GHz. The slowest 50 averaged 20.61 ms at 0.84 GHz. This is a correlation. Sampling cannot identify the frequency of a specific instruction or establish the reason for a clock change.

Two trial schedulers estimated when the next draw would finish from previous draw durations capped at 24 ms. Both kept a 22 ms minimum spacing, a 10 ms catch-up limit and the existing animation callbacks. Across Mende and Monte Zoncolan, the existing limiter had 12 of 562 display intervals above 50 ms. Smoothing with a weight of 0.35 on the latest duration and a 6 ms early window gave 16 of 562. A weight of 0.65 with the original 4 ms early window gave 17 of 557. Keep the existing 30 FPS limiter.

### Reuse the order of the stands

A spectator's moving body fits a sphere about the local point (0, 1, 0). In [the camera pass](../../src/components/world3d/facing-instances.ts), cache the minimum and maximum transformed centres for each run of 16 when the pose changes. This costs 48 bytes per run. For each of the six planes, test the corner with the smallest signed distance. When all six distances are nonnegative, every centre is inside and every sphere passes. For any partial run, test each original transformed sphere, including its lean, scale and shear. The shortcut never rejects a spectator. The sun pass uses its own selection.

Keep checking the viewing direction, distance, projected size and whether the fan is following the rider. When all the assignments in a retained prefix are unchanged, each directional draw still holds its own prefix in source order. The counts suffice. A longer stand, changed pose or colour, or even one changed assignment takes the original packing path. A camera cut can change the people in two buckets without changing either count.

Replay the approach 34 metres beyond each review marker. Record the source transforms, colours, view planes, eye, projected depth and rider. In Node, move the eye and planes together in increments of 3.2 cm over 64 steps, cycling for 224 updates per batch. Alternate the old and new ordering over 18 pairs. Also compare the page, count, colour and transform of every selected instance at 12 offsets including camera cuts. Both versions use the same supporter models. The table shows median microseconds per update and the median change across paired batches.

| Approach | Instances | Before (µs) | After (µs) | Paired change |
| --- | ---: | ---: | ---: | ---: |
| Lombardia · Piani di Bobbio | 1466 | 120.3 | 88.9 | -26.1% |
| Carnia · Monte Zoncolan | 1575 | 133.3 | 95.8 | -26.2% |
| Misano · Adriatico | 210 | 18.5 | 14.0 | -24.1% |
| Mende · Croix Neuve | 989 | 79.6 | 59.9 | -24.5% |
| Ossau · Laruns | 1014 | 81.3 | 61.4 | -24.3% |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 180 | 14.5 | 13.3 | -8.3% |

This measures CPU sorting alone. The absolute saving is a few hundredths of a millisecond on the crowded approaches. It cannot close a multi-millisecond frame deficit by itself.

### Keep the trim on the fabric

The shared [spectator model](../../packages/terrae-worlds/src/shared-scene/spectator.ts) now shapes folds over the waistband and dips at the neck. A separate ring for the chest stripe could sit 30 mm above the shirt at one edge and sink 10 mm inside it at another. Interpolate each trim vertex along the corresponding shirt edge and offset it outwards by 4 mm. Check the actual triangles by casting horizontal rays through the stripe, collar and hem on both stances. The front row still has 1,284 cheering triangles or 1,308 clapping triangles. The cap panels, shaded cheekbones, lens highlights and colour variations use existing attributes and dyes. No extra texture, geometry layer or draw is needed.

For a separate visibility check, run the previous and current camera routines side by side using the same updated models. On each of the 42 summer stages at 20 minutes, seek 34 m beyond the approach marker, then to 55 m before the line. In 84 views at 1920 × 1080 the routines visited 171 stand pages covering 50,799 input instances, including repeated spectators across views. They agreed on the fallback decision, visible buckets, counts and all 49,512 submitted transforms and colours in draw order. The finish cameras seek away from the test peloton. Use the moving climb measurements for the cost of the full race field. The visibility comparison does not imply identical pixels after changing the clothing and faces.

### What reached Chrome on the four climbs

Compare two production review builds with the same tree models. Use the [shared benchmark](README.md#shared-renderer-benchmark) with `RIDE_FULLSCREEN=1 VIEWPORT=1920x1080 DISPLAY_TRACE=1 RIDE_AUDIO=1 FRAME_RATE=30 DETAIL=ultra POST=full` and 40 racers. For each of the 20-minute approach markers, run one course at a time with 2.5 seconds of warmup and 13.5 seconds of measured riding. Start the new build first at Mende and Laruns and the previous build first on Zoncolan and Piani di Bobbio. Compare the output, scene and display dimensions, Ultra settings, 4096² sun texture, full effects, audio, field, spectators and props.

| Approach | FPS before | FPS after | p95 before (ms) | p95 after (ms) | Over 50 ms before | Over 50 ms after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | 29.38 | 29.38 | 47.53 | 47.73 | 10 of 396 | 14 of 396 |
| Carnia · Monte Zoncolan | 29.39 | 29.53 | 49.80 | 48.91 | 19 of 396 | 17 of 397 |
| Ossau · Laruns | 29.26 | 29.48 | 47.55 | 47.05 | 12 of 394 | 11 of 397 |
| Lombardia · Piani di Bobbio | 29.58 | 29.56 | 46.11 | 46.81 | 12 of 399 | 7 of 399 |
| All four | 29.40 | 29.49 | 47.61 | 47.21 | 53 of 1585 | 49 of 1589 |

The pooled average rose by 0.09 FPS, and intervals over 50 ms fell from 3.34% to 3.08%. The share between 30 and 37 ms went from 39.8% to 39.4%. Mende had four more long intervals and the same mean FPS. The CPU throttle counter advanced during seven of the eight browser sessions, including both Mende samples. On six of those seven runs, the first observed increase came in the last 1.2 seconds of the browser session. The heat logs cover startup and shutdown as well as riding, so the counter alone cannot explain a hitch. These small differences do not establish an overall speedup.

Chrome used a virtual 60 Hz Wayland output on the laptop, with the viewport and both render buffers at 1920 × 1080 and DPR 1. The private compositor logged DMA-BUF feedback warnings. The physical panel was also active for part of the test. The timing trace covers Chrome display events in the review harness, excluding the full dashboard. It does not measure physical presentation on the panel or establish sustained 30 FPS.

## Lit hedges and timing on the Intel HD 620

### Why measure the ride window?

The benchmark records the window between the two ride marks in Chrome. Loading, shader warmup, the still photo and shutting down the browser all compete for the same package power. Reading a thermal counter once before Chrome starts and once after it exits can attribute these increments to the race.

With `THERMAL_TRACE=1 DISPLAY_TRACE=1`, the [benchmark driver](benchmark.mjs) samples the Linux package counter from CPU 0 every 100 ms. Each sysfs read has a start and end on the monotonic clock. The [range calculation](../ride-performance/metrics.mjs) compares the first and last complete reads within the ride, then bounds possible extra increments using the last complete read before and the first complete read after. Runs with too few readings or a counter reset fail the optional diagnostic. If the two bounds agree, the table shows one value. A counter increase can come from other processes.

On the first updated Mende run, a separate monitor saw the CPU 0 core counter advance by 10 during the browser session. All changes were in its closing half second. Both bounds on the CPU package counter during the timed ride were zero. Core and package counters measure different events. The timing window matters for either.

### Where Mende spends a frame

A separate moving diagnostic on the earlier build used WebGL elapsed queries. In 199 complete frames the median total GPU time was 26.80 ms and the 95th percentile was 41.54 ms. The main scene was the most variable pass at 14.31 and 26.22 ms. The colour grade was much steadier at 4.67 and 4.85 ms. Per-pass percentiles need not come from the same frame and timers can change scheduling.

In a separate 12.5-second trace we recorded 702 animation callbacks and 363 draws. Chrome issued 363 display events during the window, including one before the first timed draw. Align the remaining events in order with the first 362 game submissions. In this pairing each event followed submission, with a median separation of about 4.4 ms. Display and submission intervals had a correlation of 0.90. All 12 paired display gaps above 50 ms had submission intervals above 40 ms, with 10 following a single declined refresh. This is a timing comparison. The trace has no common frame ID and cannot establish when each picture reached the screen.

### What changes in the verge models

Free rides previously stored 774 vertices per hedge mesh. The [shared grove geometry](../../packages/terrae-worlds/src/shared-scene/grove-model.ts) stores 151 indexed vertices with the same 258 triangles. Race stages already shared vertices for hedges and their smaller shrubs, which have 125 vertices and 214 triangles. The shared plants have slightly uneven leaf clusters, with shelter baked into their colour. The larger free-ride shrub retains its separate 288-triangle Blender model and now uses the same leaf lighting.

Wood keeps its model coordinates and bark pigment. Leaves use the existing seasonal instance tint, brush marks and canopy wind. The comparison tests check every reshaped triangle's facing against the source and verify that the plants need no extra fine shoot meshes.

### Test the glow reads independently

The full Ride shader samples two bloom textures. A trial read and validated them next to the central colour sample, keeping the light addition after reflections, ambient occlusion, haze and sun rays. Alternate the programmes on frozen inputs with 44 GPU queries per version per view. At 1920 × 1080 the original and trial agreed on all four channels of 16,588,800 graded pixels before FXAA. The mean of the eight median pass times fell by 0.08 ms. Three climbs had a slightly slower median, including Mende.

| View | Original ms | Earlier glow reads ms |
| --- | ---: | ---: |
| Mende · Croix Neuve | 4.718 | 4.753 |
| Carnia · Monte Zoncolan | 5.080 | 4.938 |
| Ossau · Laruns | 5.023 | 5.028 |
| Lombardia · Piani di Bobbio | 4.931 | 4.936 |
| Paris · 2 × Montmartre → 2 × Champs-Élysées | 4.826 | 4.771 |
| The Alps | 5.083 | 4.934 |
| Japan | 4.966 | 4.813 |
| Norway | 4.992 | 4.811 |
| Average | 4.952 | 4.873 |

### How to read the moving comparisons

Use the Intel HD 620 laptop with hardware-accelerated Chrome and a private 60 Hz Wayland output. Require a fullscreen 1920 × 1080 viewport at DPR 1 and both game buffers at the same size. Fix Ultra, 4096² shadows, full effects and 30 FPS with audio. Race on the 20-minute profiles with 40 riders. Start each browser separately. Warm up on the approach for 2.5 seconds and measure the next 13.5 seconds. The harness covers the game view, excluding the full dashboard. The compositor logged DMA-BUF feedback warnings. The display events cannot verify presentation on the physical panel.

“Earlier” uses the existing code. “Combined” adds the shared foliage and moves the two bloom reads in every full Ride grade. “Colour” moves those reads alone. “Foliage” changes just the plants. For the first comparison, start with the earlier build on Mende and Laruns and the combined version on Zoncolan and Piani di Bobbio. Use nearest-rank percentiles. Pool intervals across routes when computing an aggregate, without including the gaps between runs.

| Course | Build | FPS | p95 ms | Over 50 ms | 30–37 ms | Maximum ms | Package counter Δ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.46 | 45.26 | 7/397 | 48.9% | 55.5 | 0 |
| Mende · Croix Neuve | Combined | 29.28 | 48.43 | 16/394 | 35.3% | 90.8 | 0 |
| Carnia · Monte Zoncolan | Earlier | 29.72 | 44.83 | 5/401 | 54.9% | 55.4 | 0 |
| Carnia · Monte Zoncolan | Combined | 29.63 | 47.14 | 10/400 | 45.5% | 71.4 | 0 |
| Ossau · Laruns | Earlier | 29.45 | 46.64 | 9/397 | 37.3% | 61.3 | 0 |
| Ossau · Laruns | Combined | 29.01 | 48.01 | 15/390 | 40.0% | 88.2 | 0 |
| Lombardia · Piani di Bobbio | Earlier | 29.51 | 46.38 | 12/397 | 44.6% | 75.0 | 0 |
| Lombardia · Piani di Bobbio | Combined | 29.33 | 45.53 | 8/395 | 37.7% | 58.1 | 0 |
| Pooled | Earlier | 29.54 | 46.20 | 33/1592 | 46.4% | 75.0 |  |
| Pooled | Combined | 29.32 | 47.40 | 49/1579 | 39.6% | 90.8 |  |

### Repeat in reverse order and separate the changes

On Mende the first run went from 7 to 16 intervals over 50 ms. In reverse order the earlier build had 14, the combined build 7. Check both versions again on Zoncolan and keep the individual changes separate. The relative timing varies even with the same route, field, graphics and display. An increment on the CPU package alone does not establish a slower run.

| Course | Build | FPS | p95 ms | Over 50 ms | 30–37 ms | Maximum ms | Package counter Δ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.16 | 47.12 | 14/393 | 41.5% | 69.0 | 0 |
| Mende · Croix Neuve | Foliage | 29.38 | 46.72 | 8/396 | 46.2% | 63.4 | 0 |
| Mende · Croix Neuve | Colour | 29.47 | 45.37 | 7/397 | 42.6% | 58.7 | 0 |
| Mende · Croix Neuve | Combined | 29.52 | 44.64 | 7/397 | 50.1% | 56.2 | 11 |
| Carnia · Monte Zoncolan | Earlier | 29.49 | 46.30 | 10/397 | 46.9% | 88.6 | 0 |
| Carnia · Monte Zoncolan | Foliage | 29.58 | 44.94 | 8/399 | 46.6% | 59.3 | 0 |
| Carnia · Monte Zoncolan | Colour | 29.60 | 45.34 | 8/399 | 40.9% | 81.2 | 0 |
| Carnia · Monte Zoncolan | Combined | 29.33 | 44.16 | 5/395 | 50.4% | 69.1 | 2 |
| Pooled | Earlier | 29.32 | 46.30 | 24/790 | 44.2% | 88.6 |  |
| Pooled | Foliage | 29.48 | 46.15 | 16/795 | 46.4% | 63.4 |  |
| Pooled | Colour | 29.53 | 45.34 | 15/796 | 41.7% | 81.2 |  |
| Pooled | Combined | 29.43 | 44.33 | 12/792 | 50.3% | 69.1 |  |

### Final renderer and separate free ride

Keep the original lookup order on the short shader with reflections compiled out. Schedule the bloom samples early only in the full reflection programme. The isolated timing on the Alps, Japan and Norway improved on all three by an average of about 0.16 ms, and the shorter shader showed smaller, mixed differences. Check the actual moving climbs again in the opposite order to the first trial. Run the Norway loop at 280 W separately from the race averages.

| Course | Build | FPS | p95 ms | Over 50 ms | 30–37 ms | Maximum ms | Package counter Δ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.42 | 48.86 | 16/397 | 40.8% | 64.3 | 0 |
| Mende · Croix Neuve | Updated | 29.50 | 48.35 | 14/398 | 41.5% | 72.9 | 0 |
| Carnia · Monte Zoncolan | Earlier | 29.31 | 46.85 | 13/395 | 48.9% | 63.9 | 0 |
| Carnia · Monte Zoncolan | Updated | 29.43 | 45.47 | 9/397 | 51.4% | 74.5 | 1 |
| Ossau · Laruns | Earlier | 29.17 | 46.97 | 13/393 | 46.1% | 84.7 | 0 |
| Ossau · Laruns | Updated | 29.44 | 43.77 | 7/396 | 50.5% | 72.2 | 0 |
| Lombardia · Piani di Bobbio | Earlier | 29.34 | 46.77 | 8/396 | 44.2% | 66.4 | 0 |
| Lombardia · Piani di Bobbio | Updated | 29.40 | 45.94 | 8/396 | 39.6% | 66.7 | 0 |
| Pooled | Earlier | 29.31 | 46.92 | 50/1581 | 45.0% | 84.7 |  |
| Pooled | Updated | 29.44 | 45.48 | 38/1587 | 45.7% | 74.5 |  |

Norway on Ultra recorded 29.44 → 29.45 FPS, p95 47.80 → 46.79 ms, intervals above 50 ms 13/397 → 14/397.

The four climbs averaged 29.44 FPS, up from 29.31. Gaps over 50 ms fell from 50 of 1,581 to 38 of 1,587. The 95th percentile improved from 46.92 to 45.48 ms. Mende and Zoncolan still had longer worst frames, and only 45.7% of the updated intervals were between 30 and 37 ms. Across three Mende runs per build, both versions had 34 gaps over 50 ms. This result falls short of a steady 30 FPS.

### What kept the game waiting?

Chrome display events and game submissions measure different steps. The game records the gap between each pair of successive frame submissions. It splits this interval into the wait from the previous submission until the next accepted animation callback and the time inside that callback up to submission. The second number includes any synchronous browser or driver waits. The two components add to the observed gap for every submission, but the medians below are independent. The four climbs share the same 30 FPS limiter in both builds.

| Four climbs | Earlier | Updated |
| --- | ---: | ---: |
| Submission intervals | 1582 | 1588 |
| Work median (ms) | 12.5 | 11.5 |
| Work p95 (ms) | 22.4 | 20.7 |
| Intervals above 50 ms | 31 | 19 |
| Median wait during long intervals (ms) | 36.3 | 36.4 |
| Median work during long intervals (ms) | 17.5 | 17.5 |
| Long intervals with a declined callback | 29 | 19 |
| Long intervals with first callback over 33.3 ms after submission | 0 | 0 |
| Long intervals with work above 33.3 ms | 3 | 0 |

The limiter passed over at least one callback in 19 of 19 long submission intervals on the update. That alone is expected when drawing at 30 FPS on a 60 Hz output. It happened in 1490 of 1588 intervals overall.

In 15 long intervals the first callback came less than 22 ms after the preceding draw started, and at least one more callback was declined. This same pattern occurred in 115 of 1588 intervals overall. The first callback arrived too early for the limiter's minimum spacing.

### When was the last opportunity to draw?

The first comparisons only recorded the first opportunity and the number declined. Add `pacing.lastSkipped` to measure the final declined callback using the existing timestamps. Repeat the Mende approach in reverse order. In the table below the time of the last declined callback is measured from the preceding draw start, including the previous draw work. The last column measures time from that callback to the next accepted draw start. Both columns use only submission intervals over 50 ms with at least one declined callback.

| Renderer | Submission intervals above 50 ms | With a declined callback | Last at least 22 ms from draw start | Median last (ms) | Median wait after last (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier | 2/395 | 2 | 2 | 30.3 | 21.1 |
| Updated | 4/393 | 4 | 1 | 19.1 | 23.8 |

Chrome recorded the following intervals in an additional repeat using the earlier benchmark bundle.

| Course | Build | FPS | p95 ms | Over 50 ms | 30–37 ms | Maximum ms | Package counter Δ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.58 | 45.09 | 10/399 | 48.9% | 61.1 | 0 |
| Mende · Croix Neuve | Updated | 29.49 | 46.67 | 9/397 | 48.6% | 64.4 | 0 |

After rebuilding the browser bundle with the extra timing field, Chrome recorded these intervals for the repeat analysed above.

| Course | Build | FPS | p95 ms | Over 50 ms | 30–37 ms | Maximum ms | Package counter Δ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.33 | 46.61 | 8/395 | 40.5% | 58.1 | 0 |
| Mende · Croix Neuve | Updated | 29.14 | 45.17 | 11/393 | 48.3% | 65.4 | 0 |

Across all three final comparisons on Mende, the earlier build averaged 29.44 FPS with 34 of 1,191 intervals over 50 ms. The update averaged 29.38 with 34 of 1,188 above 50 ms. The respective p95 values were 46.41 and 46.11 ms. There is no consistent improvement on Mende. The four-climb pool uses just the original pair for each climb, giving Mende the same exposure as the others.

The 22 ms threshold is the minimum start spacing. The limiter also has a rolling deadline with a 4 ms early window. A late declined callback is a candidate for investigating that rule. A new draw would itself change the following callback times. Keep the current limiter until a pacing experiment improves the tail of the display intervals on repeated rides.

## Catching late callbacks on the laptop

### The gap between an early start and a late picture

Mende sometimes lost a full refresh just as the browser offered another chance to draw. On the earlier build, the limiter declined a callback 32.8 ms after the preceding draw. The next opportunity came 19.3 ms later. A previous frame can arrive early enough that even a 32.8 ms gap still misses the rolling deadline’s 4 ms early window.

The [frame limiter](../../src/lib/world3d/frame-pacer.ts) now allows more leeway as the interval approaches a full frame. Starting at 23 ms, each extra millisecond of spacing adds 2 ms of leeway, up to 16 ms total at 29 ms. We can carry up to 14 ms of lateness across an ordinary delayed draw. A stall of more than one period past the deadline still resets it. Draws remain at least 22 ms apart. Early draws leave the deadline on its original 30 FPS clock. Only the admission rule changes. Simulation time, graphics, cameras, audio, field size, uncapped play and the loading screen keep their existing behaviour.

The [tests](../../src/lib/world3d/frame-pacer.test.ts) exercise a sequence where declining a second opportunity would leave 50 ms between starts. They also cover an uneven callback stream, regular displays from 30 to 240 Hz, fractional refresh, stalls, pauses and switching to uncapped play.

### Four climbs in two orders

Compare two production review bundles that differ only in the limiter, before the plant changes below. Use Chrome with the Intel HD 620 on a private 60 Hz Wayland output on the laptop. Both the viewport and the two render buffers must be 1920 × 1080 at DPR 1. Use Ultra, 4096² shadows, full effects, 40 racers, summer, race audio, 20-minute courses and a 30 FPS target. Verify spectator and equipment inventories in each pair. The review camera uses the game engine without the full dashboard.

Use the [fullscreen benchmark](README.md#fullscreen-desktop-timing) with `FRAME_RATE=30 DETAIL=ultra POST=full RIDE_AUDIO=1 RIDE_FULLSCREEN=1 VIEWPORT=1920x1080 DISPLAY_TRACE=1 THERMAL_TRACE=1 WARM_MS=2500`. Run each build in a separate browser. Use `--mixed` with indices 34, 19, 39 and 13 in order. Alternate the leading build on successive climbs, starting with the earlier build on Mende. Use 13,500 ms per ride, then reverse the order within each pair at 16,500 ms. A window-change event invalidated one Zoncolan attempt. Repeat it with the same settings. The CPU package counter increased by one for each build on the second Piani di Bobbio comparison. All other retained samples had no increase during the measured interval.

FPS and interval statistics come from Chrome's compositor. Start p95 is the time between starts of the game's draw callbacks. Pool complete intervals, never the gap between two rides, and use nearest-rank percentiles. The virtual compositor logged DMA-BUF feedback warnings. These events cannot verify presentation on the physical panel.

### First pass at 13.5 seconds per ride

| Course | Build | FPS | p95 ms | p99 ms | Above 50 ms | 30–37 ms | Worst ms | Start p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.42 | 45.29 | 53.55 | 10/395 | 44.1% | 57.8 | 44.00 |
| Mende · Croix Neuve | Trial | 29.85 | 46.47 | 55.41 | 13/402 | 44.5% | 66.2 | 41.70 |
| Carnia · Monte Zoncolan | Earlier | 29.36 | 46.94 | 52.17 | 8/396 | 43.2% | 61.4 | 44.80 |
| Carnia · Monte Zoncolan | Trial | 30.00 | 44.12 | 53.46 | 9/404 | 49.0% | 68.3 | 41.00 |
| Ossau · Laruns | Earlier | 29.35 | 46.10 | 55.97 | 11/396 | 47.5% | 66.3 | 44.20 |
| Ossau · Laruns | Trial | 29.90 | 44.12 | 51.19 | 6/403 | 42.4% | 60.4 | 41.50 |
| Lombardia · Piani di Bobbio | Earlier | 29.24 | 48.70 | 56.31 | 16/394 | 44.2% | 69.6 | 44.30 |
| Lombardia · Piani di Bobbio | Trial | 29.56 | 46.32 | 54.72 | 10/398 | 42.5% | 61.1 | 41.00 |
| All four | Earlier | 29.34 | 46.81 | 54.80 | 45/1581 | 44.7% | 69.6 | 44.20 |
| All four | Trial | 29.83 | 45.16 | 54.48 | 38/1607 | 44.6% | 68.3 | 41.30 |

### Reverse order at 16.5 seconds per ride

| Course | Build | FPS | p95 ms | p99 ms | Above 50 ms | 30–37 ms | Worst ms | Start p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.52 | 46.29 | 59.69 | 16/486 | 42.2% | 73.0 | 43.30 |
| Mende · Croix Neuve | Trial | 29.79 | 46.02 | 61.84 | 13/491 | 46.4% | 86.8 | 42.10 |
| Carnia · Monte Zoncolan | Earlier | 29.47 | 47.33 | 55.10 | 17/486 | 43.8% | 74.9 | 45.20 |
| Carnia · Monte Zoncolan | Trial | 29.72 | 46.87 | 57.19 | 12/490 | 45.9% | 73.8 | 41.50 |
| Ossau · Laruns | Earlier | 29.44 | 46.89 | 52.79 | 14/485 | 43.1% | 58.9 | 44.00 |
| Ossau · Laruns | Trial | 29.72 | 46.73 | 55.32 | 12/490 | 43.3% | 59.6 | 41.70 |
| Lombardia · Piani di Bobbio | Earlier | 29.31 | 45.83 | 53.93 | 10/483 | 47.4% | 57.4 | 43.40 |
| Lombardia · Piani di Bobbio | Trial | 29.89 | 46.12 | 54.57 | 10/492 | 43.5% | 61.5 | 41.80 |
| All four | Earlier | 29.43 | 46.86 | 54.05 | 57/1940 | 44.1% | 74.9 | 44.00 |
| All four | Trial | 29.78 | 46.22 | 55.35 | 47/1963 | 44.8% | 86.8 | 41.70 |

### Both passes

| Course | Build | FPS | p95 ms | p99 ms | Above 50 ms | 30–37 ms | Worst ms | Start p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · Croix Neuve | Earlier | 29.48 | 46.19 | 56.10 | 26/881 | 43.0% | 73.0 | 43.60 |
| Mende · Croix Neuve | Trial | 29.82 | 46.08 | 57.90 | 26/893 | 45.6% | 86.8 | 41.80 |
| Carnia · Monte Zoncolan | Earlier | 29.42 | 47.09 | 53.93 | 25/882 | 43.5% | 74.9 | 44.90 |
| Carnia · Monte Zoncolan | Trial | 29.84 | 45.38 | 54.33 | 21/894 | 47.3% | 73.8 | 41.10 |
| Ossau · Laruns | Earlier | 29.40 | 46.62 | 54.60 | 25/881 | 45.1% | 66.3 | 44.00 |
| Ossau · Laruns | Trial | 29.80 | 46.31 | 54.05 | 18/893 | 42.9% | 60.4 | 41.60 |
| Lombardia · Piani di Bobbio | Earlier | 29.28 | 47.36 | 55.07 | 26/877 | 46.0% | 69.6 | 44.00 |
| Lombardia · Piani di Bobbio | Trial | 29.74 | 46.12 | 54.57 | 20/890 | 43.0% | 61.5 | 41.30 |
| All four | Earlier | 29.39 | 46.86 | 54.66 | 102/3521 | 44.4% | 74.9 | 44.10 |
| All four | Trial | 29.80 | 46.02 | 55.13 | 85/3570 | 44.7% | 86.8 | 41.50 |

The four climbs averaged 29.80 FPS, up from 29.39. Gaps over 50 ms fell from 102 of 3,521 to 85 of 3,570. The 95th percentile improved by 0.84 ms. The 99th percentile increased by 0.47 ms and Mende still had 26 long gaps. A consistent 33.3 ms between pictures remains out of reach in these sections.

The callback trace helps explain the change. The number of submissions following two or more skipped callbacks fell from 273 of 3,523 to 160 of 3,573. The last skipped callback was at least 26 ms after the previous start in 216 cases before and 80 after. Gaps over 50 ms between game submissions fell from 66 to 43. Of those, 43 and 17 respectively followed at least two skips.

This helped the timing of the game loop more than presentation. Mende went from 29.48 to 29.82 FPS, but the longest gap rose from 73.0 to 86.8 ms. The next place to investigate is the gap between a finished draw and the display update. Keep the compositor trace, game start times and submission times separate when checking a change here.

### Lighting the low plants

Mediterranean scrub now shares the existing leaf material with hedges on both scenic stages and free rides. The near mesh has uneven shoots, sheltered colour and brush strokes. The far mesh keeps the original silhouette. Both keep the same triangle counts. The mesh builder computes normals once, after shaping the leaves.

On free rides, each white flower in the Blender model now has a gold centre and notches between six petals. Local colours tint the petals. The mesh shares vertices across faces, so one flowering bush stores 849 positions instead of 1,662. Folding the petals increases the triangle count from 554 to 878. The material and new attributes have a cost too. Check the actual ride before calling this a speedup.

Compare 45 matching rider views on Ultra in Bali, Peru, Jura, Catalunya, New Zealand and Patagonia and on stages 1, 4, 6, 8 and 11 of the Giro and 4, 13 and 14 of the Tour. All pairs matched camera distance, 1920 × 1080 drawing size, opponent count, sampled crowd and camper inventories and draw calls. The new material was active in 38 views. Seven were control views, including all three Mende shots. Counts from the colour pass include whole groups submitted for rendering, even if some plants were hidden. Across all cameras the submitted flower count stayed at 98 and the scrub count changed from 4,986 to 4,974. Five views differed by one to five scrub instances each. Placement rules and draw distances were unchanged.

### Combined changes on two coastal rides

Use the same settings for 13.5 seconds per ride. Start a Bali free ride at 27% of the loop, earlier build first. Run Trieste with the 40-rider field from the usual approach, updated build first. These runs include both the frame limiter and the vegetation changes.

| Course | Build | FPS | p95 ms | p99 ms | Above 50 ms | 30–37 ms | Worst ms | Start p95 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bali | Earlier | 29.03 | 45.06 | 51.41 | 7/392 | 41.3% | 131.7 | 43.40 |
| Bali | Updated | 29.55 | 43.85 | 53.00 | 6/397 | 50.4% | 86.4 | 42.00 |
| Trieste · Carso | Earlier | 29.43 | 46.74 | 57.45 | 10/397 | 44.3% | 67.5 | 43.80 |
| Trieste · Carso | Updated | 29.89 | 44.70 | 51.83 | 8/402 | 50.5% | 60.6 | 41.20 |

Bali kept 80 draw calls on average and increased the average triangle count from 577,056 to 582,952. In both builds a single draw took much longer about 8.4 seconds into the sample, near 18.37 km. Work within that draw took 109.1 ms in the earlier run and 70.2 ms in the updated run. Revisit this section when profiling open-world streaming. The timing alone cannot identify the cause.

Trieste kept 184 draw calls on average, with the same inventory of 1,568 walkers, 784 fans and 827 summit spectators. All 39 opponents were present at the start and end. Neither pair recorded any increase in the CPU package throttle counter during the sample. The first attempt at the updated Bali run was interrupted before it returned data and was repeated. Both pairs improved in this short test. These measurements cannot isolate the cost of the new plants or establish sustained performance.

### Mende in the full app

Use two local production builds of the offline app with the same 30 FPS setting, Ultra, full effects, clear summer midday and the same private 1920 × 1080 desktop. Load the 20-minute Mende route at 3.58 km and start a simulated indoor race from the rider camera with 40 racers. Leave the dashboard and map visible. Start counting 3.6 seconds after moving three metres from the grid. Run the updated build first for 13.5 seconds, then reverse the order for 45 seconds. Check for 39 other racers and no recreational cyclists at both ends. Exclude a setup attempt that stopped at the countdown.

A measurement hook records the time directly after each scene submission. Use the intervals between these submissions to measure game FPS. Chrome can also display updates to the dashboard without a new 3D frame. For the longer comparison, trace only the start and end markers to place the package readings. Treat the results separately from the compositor measurements above.

| Build | Start–end km | Game FPS | p95 ms | Gaps over 50 ms | Worst ms | Start p95 ms | Package increments |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier · 13.5 s | 3.597–3.655 | 29.60 | 41.40 | 6/398 | 103.5 | 39.00 | 5 |
| Updated · 13.5 s | 3.597–3.657 | 29.94 | 40.80 | 7/403 | 63.1 | 38.10 | 13 |
| Earlier · 45 s | 3.598–3.761 | 29.58 | 42.90 | 20/1330 | 69.3 | 39.90 | 82 |
| Updated · 45 s | 3.597–3.760 | 29.79 | 41.80 | 13/1339 | 76.4 | 38.40 | 62 |

Across both passes, the game went from 29.59 to 29.83 FPS. Gaps over 50 ms fell from 26 of 1,728 to 20 of 1,742. The longest gap on the 45-second repeat grew from 69.3 to 76.4 ms. Both builds still missed the 33.3 ms target on some frames.

The 95th percentile across both passes improved from 42.7 to 41.7 ms. The share of intervals between 30 and 37 ms rose from 75.4% to 77.3%. In the shorter run, the updated game submitted 29.94 frames per second while Chrome showed 59.81 compositor updates per second. Dashboard updates can make a compositor-only measurement look much faster than the ride.

Both 45-second runs started after cooling to 61 °C. Both registered package throttle events during play. The race objectives and rider positions can vary across launches. These differences and the small sample count limit how much of the gain can be credited to code. Repeat for a full stage before drawing conclusions about sustained performance.

## Preparing the ground before the rider gets there

### Finding the stall

At 18.37 km on the Bali loop, the edge of the fine terrain square passes three 800 m tiles almost together. The old renderer built one complete grid on each of three successive draws. In a separate CPU profile between 8.120 and 8.365 s, 240 of 385 samples included the draw. Of those, 184 included the tile scan, 157 included geometry generation and 51 included colour parsing. These are inclusive sample counts, so the numbers overlap. The three draws took 52.1, 45.9 and 25.7 ms.

The [terrain builder](../../packages/terrae-worlds/src/shared-scene/terrain-tile.ts) samples heights first and then fills positions, normals, colours and indices. A 64-cell tile needs 67 rows per pass including its skirt. The [landscape](../../packages/terrae-worlds/src/shared-scene/open-world-landscape.ts) picks the nearest missing fine tile within 160 m of the usual boundary. Visible work takes priority. A partially built tile stays off the scene. The far grid stays visible until the same handoff distance as before. Starts and jumps finish any required grid immediately. Eight kits share a [palette](../../packages/terrae-worlds/src/shared-scene/ground-colour.ts) of decoded source colours. Blends still use a separate output.

### Testing the time budget

Run the [fullscreen benchmark](README.md#fullscreen-desktop-timing) on Intel HD Graphics 620 with `FRAME_RATE=30 DETAIL=ultra POST=full RIDE_AUDIO=1 RIDE_FULLSCREEN=1 VIEWPORT=1920x1080 DISPLAY_TRACE=1 THERMAL_TRACE=1 WARM_MS=2500`. Use a fresh browser for each build. Start Bali at `START_FRACTION=.27` with 280 W. The first experiment allowed four rows per draw. Test the earlier build first over 13.5 s, then reverse the order over 16.5 s.

FPS, p95, p99 and gaps over 50 ms describe Chrome's compositor intervals. Work measures the duration of a game draw, including any graphics driver waits. Calls and triangles are rounded averages across moving runs, so slightly different sample positions and animation phases can change them. The last column gives the range of increases across CPU package throttle counters during the sample. Render at full resolution with 4096² shadows on an isolated 60 Hz desktop. The compositor logged DMA-BUF feedback warnings. These traces cannot establish presentation on the physical panel.

| Ride | Build | FPS | p95 ms | p99 ms | Above 50 ms | Worst ms | Work p95 ms | Worst work ms | Calls | Triangles | Package increments |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First | Earlier | 29.72 | 45.23 | 51.16 | 6/401 | 99.0 | 14.7 | 74.0 | 80 | 583,220 | 0–0 |
| First | Four rows | 29.75 | 43.75 | 48.55 | 4/400 | 55.2 | 14.5 | 28.0 | 80 | 583,193 | 0–0 |
| Reverse | Earlier | 29.89 | 43.22 | 50.83 | 5/493 | 79.4 | 14.0 | 44.6 | 81 | 583,690 | 0–0 |
| Reverse | Four rows | 29.70 | 45.53 | 50.60 | 5/489 | 68.0 | 14.8 | 32.6 | 81 | 583,738 | 0–0 |

Four rows at a time reduced the crossing peak in both comparisons. A separate instrumented pass found that some four-row steps elsewhere took up to 9.6 ms. The final version checks the clock after each row and stops at six rows or about 1 ms. Finishing a row, computing mesh bounds or scheduling delays can still take it over budget.

In an instrumented repeat, the three tiles finished about 1.90 s and 0.78 s before the measured interval and 0.56 s into it. They reached the scene at 8.24, 8.28 and 8.32 s. Each was ready. The measured CPU cost to attach a prepared tile was at most 0.1 ms, excluding its later GPU upload. Of the 160 preparation steps during the sample, 95% took at most 1.9 ms. The longest took 5.4 ms.

### Lighting birches and tropical trees

The [grove builder](../../packages/terrae-worlds/src/shared-scene/grove-model.ts) gives both species the same crown shading and leaf texture as the other broadleaf trees. Each species uses its own scale to break up the straight rings in the foliage. The bark stays fixed. The [geometry tests](../../src/ride/grove-model.test.ts) check the edited crowns against their original faces.

Compare 45 rider-camera pairs at identical positions on Bali, Sweden, Peru, Lake Siljan, Mende and Monte Zoncolan. All pairs matched on draw calls, triangles, rider counts and tree counts. The new material appeared in 26 views. Across the 45 earlier frames and again across the 45 updated frames the renderer submitted 1,694 birch instances and 5,387 tropical trees. A tree can appear in more than one view. The two race climbs serve as controls.

A separate comparison used the first road on 37 free-ride maps and nine crossing maps. For each, take the tile containing the track sample at 27% of the point count. Compare the earlier and updated terrain arrays at 12.5, 50 and 100 m spacing. Positions, normals, colours and indices matched byte for byte on all 138 tiles, covering 228,666 vertices. This samples the ground beneath the scene. It does not check every tile or the separate water and ice overlays. The [tile tests](../lib/terrain-tile.test.ts) also cover resuming a partial job, shared normals, stream cuts and skirts.

### Full changes on the laptop

The following pairs include the new foliage and the time budget. Measure 16.5 s per ride. The first two Bali pairs reversed the build order. Start with the earlier build on Sweden at 16% of its route, then the updated build first on Mende. Use 280 W for free rides and 445 W for the 20-minute Mende race at index 34 with all 40 riders. The third Bali pair checks an unusually long gap in the second. It repeats the order of the first pair.

| Ride | Build | FPS | p95 ms | p99 ms | Above 50 ms | Worst ms | Work p95 ms | Worst work ms | Calls | Triangles | Package increments |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bali 1 | Earlier | 29.60 | 44.39 | 49.36 | 3/487 | 60.5 | 12.7 | 35.0 | 81 | 583,767 | 0–0 |
| Bali 1 | Updated | 29.46 | 43.77 | 49.87 | 4/485 | 57.2 | 13.0 | 19.6 | 81 | 583,996 | 0–0 |
| Bali 2 | Earlier | 29.46 | 43.75 | 53.01 | 8/485 | 63.0 | 13.9 | 52.5 | 81 | 583,752 | 0–0 |
| Bali 2 | Updated | 29.55 | 44.56 | 55.59 | 8/487 | 92.9 | 14.0 | 40.5 | 81 | 583,849 | 0–0 |
| Bali 3 | Earlier | 29.56 | 44.23 | 51.35 | 7/487 | 98.3 | 13.1 | 76.8 | 81 | 583,967 | 0–0 |
| Bali 3 | Updated | 29.68 | 44.70 | 52.49 | 7/488 | 55.0 | 14.0 | 29.1 | 81 | 583,837 | 3–3 |
| Sweden | Earlier | 29.78 | 45.32 | 52.10 | 7/491 | 99.5 | 12.5 | 76.8 | 74 | 344,481 | 0–0 |
| Sweden | Updated | 29.80 | 44.44 | 49.19 | 4/490 | 58.2 | 13.0 | 28.6 | 74 | 344,361 | 0–0 |
| Mende | Earlier | 29.70 | 45.94 | 53.61 | 11/489 | 62.9 | 23.7 | 38.6 | 191 | 1,548,066 | 0–0 |
| Mende | Updated | 29.74 | 45.86 | 56.06 | 14/490 | 85.8 | 25.2 | 52.5 | 190 | 1,547,521 | 5–5 |

At the Bali crossing, peak draw time fell from 35.0, 52.5 and 76.8 ms to 18.3, 21.8 and 18.9 ms. Across the complete runs, Bali averaged 29.56 FPS after the change versus 29.54 before. One 92.9 ms gap occurred about five seconds before the crossing.

Take the largest work duration with a start between 7.35 and 9.35 s from the first draw. In the corresponding window on the display clock, the longest intervals fell from 59.3, 59.4 and 98.3 ms to 56.1, 47.4 and 51.5 ms. The two clocks have slightly different origins. The evidence supports a smaller stall at this particular terrain boundary.

Across all three Bali runs, display p95 rose from 44.20 to 44.54 ms and gaps above 50 ms went from 18 of 1,459 intervals to 19 of 1,460. The 92.9 ms interval began at 3.39 s, close to a 40.5 ms draw. The trace cannot identify which operation delayed that frame. The third updated pass recorded three CPU package throttle increments and the Mende update recorded five. Keep both in the results. Sweden had a shorter worst interval in one pair. More data would be needed to establish a general pacing improvement.

### Crowded climb control

Mende uses the race landscape, outside this terrain path. The earlier and updated rides both had a 40-rider field, 5,968 summit fans, 16 campers and 584 spectators at the rail. The updated ride averaged 29.74 FPS, with 14 gaps over 50 ms and a worst interval of 85.8 ms. A separate earlier-build profile sampled 6,518 stacks in the game draw. Of those, 5,049 included rendering, 1,881 included direct buffer submission and 1,018 included shadow rendering. These inclusive counts point to rendering as the next place to investigate. They cannot separate driver stalls from JavaScript execution. A steady 33.3 ms interval remains the goal.

## Stock road wheels and fullscreen timing

The [road bike](../../packages/terrae-cycling/src/shared-scene/rider.ts) uses vertex colours to shade the casing. The tread stays black and each stock rim has two satin highlights. Custom rim colours and the time trial wheels keep their previous finishes. Both the player and nearby racers use the road model. No texture, material or draw pass was added.

### Checking the finish independently

The renderer is unchanged in this comparison. After the prototype tests below, run two new pairs of 14.5 seconds per climb. Use a fresh browser for each, reverse build order in the second pair, and start with the wheel update on Piani di Bobbio and the earlier build on Mende. Use the same 20-minute approach, 40 racers, 30 FPS cap, Ultra, full effects, 4096² shadows, audio and 1920 × 1080 private 60 Hz output. Verify the same crowd inventory at each start. The arrows point from the previous build to the wheel finish alone. The table pools individual Chrome compositor intervals on the laptop's Intel HD Graphics 620.

For both stock and custom rims, a direct comparison of all triangle corners found identical positions and normals. Each detailed wheel still uses 928 triangles. Separate colours at the edge of a highlight require distinct indexed vertices. The detailed stock wheel uses 789 vertices, up from 730. The lower detail wheel uses 523, up from 485, with the same 530 triangles. The selected blue rims retained the original vertex counts at both detail levels.

| Climb and pass | FPS | p95 gap | Gaps > 50 ms | Longest gap | Draws | Mean frame work |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · First | 29.70 → 29.75 | 45.70 ms → 45.73 ms | 9 / 430 → 11 / 431 | 73.0 ms → 77.8 ms | 191 → 191 | 12.15 ms → 12.78 ms |
| Mende · Reverse | 29.79 → 29.78 | 47.11 ms → 43.75 ms | 17 / 431 → 7 / 431 | 65.1 ms → 72.9 ms | 191 → 191 | 12.25 ms → 12.06 ms |
| Mende | 29.75 → 29.77 | 46.24 ms → 44.96 ms | 26 / 861 → 18 / 862 | 73.0 ms → 77.8 ms | 191 → 191 | 12.20 ms → 12.42 ms |
| Piani di Bobbio · First | 29.60 → 29.76 | 46.09 ms → 46.83 ms | 10 / 428 → 11 / 431 | 91.9 ms → 59.2 ms | 179 → 179 | 12.42 ms → 12.33 ms |
| Piani di Bobbio · Reverse | 29.80 → 29.86 | 45.91 ms → 46.74 ms | 9 / 432 → 16 / 432 | 58.0 ms → 66.7 ms | 179 → 179 | 12.81 ms → 12.02 ms |
| Piani di Bobbio | 29.70 → 29.81 | 45.95 ms → 46.74 ms | 19 / 860 → 27 / 863 | 91.9 ms → 66.7 ms | 179 → 179 | 12.62 ms → 12.18 ms |
| Combined | 29.72 → 29.79 | 46.04 ms → 45.96 ms | 45 / 1,721 → 45 / 1,725 | 91.9 ms → 77.8 ms | 185 → 185 | 12.41 ms → 12.30 ms |

The new finish averaged 29.79 FPS. Both builds had 45 display gaps over 50 ms across the two climbs. Mende went from 26 to 18, while Piani di Bobbio went from 19 to 27. The longest gap fell from 91.9 to 77.8 ms overall. These short tests show no consistent pacing gain. Only 43.1% of the new intervals fell between 30 and 37 ms.

### Fullscreen startup

Chrome can report fullscreen dimensions before it dispatches the resize event from switching to fullscreen. In 18 alternating browser launches, two of nine immediate starts saw a window change in the first three refreshes. Zero of nine saw one after waiting for two refreshes. A simulated resize still invalidated all 18 samples. The [benchmark](benchmark.mjs) now waits before arming the window monitor. Scene loading, warm-up and the measured ride remain guarded. The original Laruns and Piani di Bobbio attempts that failed the guard were discarded and rerun.

### A rider prototype we set aside

A per-part visibility test rejected zero instances on 159 frames at Mende and 158 at Monte Zoncolan. The test checked each instanced racer part's bounding sphere with 3 cm of extra room against the chase camera. Those two stretches gave no reason to add the test to every frame.

An experimental version of the [nearby racers](../../src/components/world3d/near-racers.ts) used a list of animated joints for each road and time trial kit. The list stored references to the moving parts. Each cyclist still got a fresh pose, paint, equipment and bib. Reusing the list avoided another scene traversal and material lookup per rider. Two identical sleeves shared a model while their transforms remained independent. Hands stayed separate because their thumbs face opposite ways.

A wheel's spokes and rim share a transform and material. The prototype merged them for colour and shadow and kept the original rim geometry for the outline. Together with the shared sleeves this saved two draws in the colour pass, two in the shadow pass and one outline draw for a road group. Each time trial bike kept its original wheels.

In an isolated CPU test, updating eight nearby road racers took 50.0 µs per frame, down from 69.5 µs. Twelve went from 101.5 to 72.7 µs, eight time trial riders from 43.9 to 32.8 µs and eight teammates from 61.7 to 46.1 µs. These are medians of 27 alternating batches of 400 frames after warm-up. The eight-rider road saving is about 0.02 ms of the 33.3 ms frame budget. A separate check compared the pose matrices and triangle totals over 120 road and time trial changes.

### Frozen rider cameras

Hold pedal pose, lighting, shadows and the original paint fixed on each climb. Render each version in the same scene. Compare all four channels at 1920 × 1080 and record 16 GPU samples per version and climb. All 8,294,400 pixels matched. The GPU measurements vary by climb. The arrows below run from the earlier renderer to the prototype.

| Climb | Draws | Triangles | Pixels changed | Median GPU (ms) |
| --- | ---: | ---: | ---: | ---: |
| Mende | 200 → 195 | 1,658,447 | 0 | 27.251 → 27.123 |
| Monte Zoncolan | 195 → 190 | 1,617,549 | 0 | 28.758 → 28.091 |
| Laruns | 171 → 166 | 1,308,783 | 0 | 28.888 → 29.257 |
| Piani di Bobbio | 176 → 171 | 1,481,723 | 0 | 30.684 → 30.219 |

A second prototype packed multiple joints into a shader. It removed fifteen draws but increased median submission time from 10.7 to 12.1 ms at Mende and 9.7 to 11.5 ms at Monte Zoncolan. This was a useful reason to test CPU and GPU cost separately. The prototype was discarded.

### Moving races with both the prototype and the new wheels

Use the [fullscreen benchmark](README.md#fullscreen-desktop-timing) with a fresh hardware-accelerated browser for each ride. The laptop uses Intel HD Graphics 620. Its private 60 Hz Wayland output reported DMA-BUF feedback warnings. Display gaps measure Chrome compositor events on this output. The physical screen may differ. Frame work includes time in the driver.

Set `FRAME_RATE=30 DETAIL=ultra POST=full RIDE_AUDIO=1 RIDE_FULLSCREEN=1 VIEWPORT=1920x1080 DISPLAY_TRACE=1 THERMAL_TRACE=1 WARM_MS=2500`. Use the 20-minute stages at 445 W with 40 riders. Sample 13.5 s per version and climb, then reverse build order for another 16.5 s. Start earlier first on Mende and Laruns and updated first on Monte Zoncolan and Piani di Bobbio. Keep both game buffers at 1920 × 1080 with 4096² shadows. Verify identical crowd and prop counts and 39 opponents at both ends of each ride.

The four starts are Mende at 51.4%, Monte Zoncolan at 73.4%, Laruns at 42.1% and Piani di Bobbio at 86.8%. They have 5,968, 5,184, 10,081 and 9,915 summit fan instances respectively. These are counts in the loaded scene. The camera can see a subset. The table pools individual display gaps. Moving draw counts are rounded averages because the frames fall at slightly different positions.

| Climb | FPS | p95 gap | Gaps > 50 ms | Longest gap | Draws | Mean frame work |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 29.83 → 29.76 | 43.42 ms → 45.07 ms | 12 / 893 → 21 / 891 | 64.8 ms → 73.8 ms | 191 → 186 | 12.12 ms → 12.32 ms |
| Monte Zoncolan | 29.77 → 29.72 | 45.70 ms → 46.43 ms | 24 / 892 → 24 / 891 | 84.0 ms → 64.3 ms | 194 → 188 | 12.28 ms → 13.20 ms |
| Laruns | 29.75 → 29.73 | 45.26 ms → 45.38 ms | 16 / 891 → 16 / 890 | 84.3 ms → 76.6 ms | 177 → 172 | 11.99 ms → 12.17 ms |
| Piani di Bobbio | 29.85 → 29.81 | 46.13 ms → 47.70 ms | 19 / 895 → 33 / 892 | 70.1 ms → 74.7 ms | 178 → 174 | 11.35 ms → 12.67 ms |
| First pass | 29.79 → 29.76 | 44.45 ms → 46.30 ms | 25 / 1,606 → 47 / 1,603 | 84.3 ms → 73.8 ms | 185 → 180 | 12.24 ms → 13.18 ms |
| Reverse pass | 29.81 → 29.75 | 45.86 ms → 45.91 ms | 46 / 1,965 → 47 / 1,961 | 84.0 ms → 76.6 ms | 185 → 180 | 11.68 ms → 12.11 ms |
| Combined | 29.80 → 29.76 | 45.17 ms → 46.12 ms | 71 / 3,571 → 94 / 3,564 | 84.3 ms → 76.6 ms | 185 → 180 | 11.94 ms → 12.59 ms |

Across four climbs the prototype averaged 29.76 FPS. Gaps over 50 ms rose from 71 to 94, while the longest fell from 84.3 to 76.6 ms. Fewer draw calls did not produce steadier delivery.

On the same two passes, the number of gaps over 50 ms between draw starts fell from six to four. Between submissions the count rose from 41 to 47. Chrome recorded 71 and 94 long display gaps. The three clocks cover different work and their events can overlap. In 45 of the 47 long submission intervals, the later draw took over 15 ms including driver waits. In 27 of the 47, the gap before that draw exceeded 32 ms. Tuning only the frame limiter would leave substantial variation after each draw begins.

### Repeating the two largest differences

Run two more pairs of 18.5 seconds on each of the climbs with more long intervals in the first comparison. For Mende use earlier first, then updated first. For Piani di Bobbio use the opposite order. Use the same game builds and settings as above. The only benchmark change is waiting for fullscreen to settle before watching the window. Keep this follow-up separate so the four-climb result gives each climb equal time.

| Climb and pass | FPS | p95 gap | Gaps > 50 ms | Longest gap | Draws | Mean frame work |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende · First | 29.77 → 29.70 | 44.45 ms → 45.07 ms | 5 / 401 → 12 / 400 | 60.1 ms → 73.8 ms | 192 → 187 | 12.18 ms → 13.25 ms |
| Mende · Reverse | 29.88 → 29.81 | 42.86 ms → 44.93 ms | 7 / 492 → 9 / 491 | 64.8 ms → 60.6 ms | 190 → 186 | 12.07 ms → 11.56 ms |
| Mende · Third | 29.93 → 29.86 | 45.07 ms → 44.96 ms | 13 / 553 → 11 / 552 | 76.3 ms → 112.2 ms | 190 → 185 | 11.68 ms → 11.54 ms |
| Mende · Fourth | 29.88 → 29.77 | 44.16 ms → 44.22 ms | 10 / 551 → 12 / 550 | 59.3 ms → 72.8 ms | 190 → 185 | 11.95 ms → 11.10 ms |
| Piani di Bobbio · First | 29.87 → 29.80 | 45.20 ms → 49.92 ms | 8 / 403 → 20 / 401 | 70.1 ms → 65.8 ms | 178 → 173 | 11.77 ms → 13.51 ms |
| Piani di Bobbio · Reverse | 29.83 → 29.81 | 46.41 ms → 46.43 ms | 11 / 492 → 13 / 491 | 67.0 ms → 74.7 ms | 179 → 174 | 11.01 ms → 11.99 ms |
| Piani di Bobbio · Third | 29.83 → 29.81 | 44.17 ms → 45.52 ms | 7 / 551 → 12 / 550 | 61.9 ms → 84.7 ms | 179 → 174 | 11.73 ms → 11.96 ms |
| Piani di Bobbio · Fourth | 29.61 → 29.75 | 44.70 ms → 46.40 ms | 6 / 546 → 14 / 549 | 136.5 ms → 66.6 ms | 179 → 174 | 11.32 ms → 12.17 ms |

Across all four pairs on Mende, gaps over 50 ms went from 35 of 1,997 to 44 of 1,993. The 95th percentile went from 44.16 to 44.91 ms. Across all four pairs on Piani di Bobbio, gaps over 50 ms went from 32 of 1,992 to 59 of 1,991. The 95th percentile went from 45.02 to 46.63 ms.

The five fewer draws and the faster pose updates were measurable. The moving runs gave too little reason to use the prototype. The original rider renderer remains in place. The wheel finish was then tested on its own.

### How often frames arrive on time

At 30 FPS a frame lasts 33.33 ms. The first column counts intervals in a 30–37 ms band around that target. The last three columns count long gaps at increasingly visible thresholds. These counts overlap. Each row compares the earlier build with the named change. The two experiments used different samples and durations.

| Comparison | Within 30–37 ms | Over 50 ms | Over 66.7 ms | Over 100 ms |
| --- | ---: | ---: | ---: | ---: |
| Wheel finish · Mende | 43.7% → 46.9% | 26 → 18 | 1 → 2 | 0 → 0 |
| Wheel finish · Piani di Bobbio | 41.0% → 39.3% | 19 → 27 | 1 → 0 | 0 → 0 |
| Wheel finish · combined | 42.4% → 43.1% | 45 → 45 | 2 → 2 | 0 → 0 |
| Prototype · initial four climbs | 46.8% → 42.9% | 71 → 94 | 7 → 4 | 0 → 0 |

### Thermal and display checks

The table gives increments of the CPU package thermal throttling counter during each measured ride, earlier → updated. Both builds experienced throttling. The results include all valid fullscreen samples. A thermal event does not establish which individual frame it affected.

| Pass | Mende | Monte Zoncolan | Laruns | Piani di Bobbio |
| --- | ---: | ---: | ---: | ---: |
| Prototype · First | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Prototype · Reverse | 0 → 0 | 1 → 0 | 19 → 0 | 3 → 0 |
| Prototype · Third | 4 → 5 | — | — | 0 → 2 |
| Prototype · Fourth | 0 → 0 | — | — | 4–5 → 11 |
| Paint · First | 0 → 0 | — | — | 0 → 0 |
| Paint · Reverse | 2 → 0 | — | — | 0 → 0 |

During the third Mende comparison, the updated build had a 112.2 ms display gap about 15.1 seconds into the sample. No interval between submissions exceeded 59.2 ms in that ride. The next three display gaps were 17.6, 16.3 and 16.3 ms. This sequence is consistent with a queue draining after a stall. Separating GPU execution from compositor delay would require more instrumentation. On the fourth Piani di Bobbio pass, the earlier build recorded a 136.5 ms display gap and a 109.6 ms draw near 18.3 s. Both kinds of stall are worth tracking.

## Camera and shadow visibility on climbs and free rides

A 30 FPS frame lasts 33.3 ms. In separate Ultra diagnostics, the median GPU sample was 27.0 ms at Mende and 28.1 ms at Piani di Bobbio. Chrome's swap call averaged about 0.5 ms at Mende. A short swap call does not measure the queue ahead of the display. CPU and GPU work can overlap.

### Keep the original bounds

The camera and sun revisit groups of up to 16 bounds for roadside objects, terrain and vegetation. Reject the whole group first, then test only the planes crossing it. Store six coordinates per box together in a Float64Array when building grouped bounds. This adds 48 bytes per grouped box and avoids rounding an object off the screen or out of a shadow. Rebuild the packed limits with the original bounds when an instance changes.

A replay of 16 sampled frames per ride matched the previous selections and Three.js across 31,110 groups and 414,981 box checks. These are median CPU microseconds for the visibility calculation per captured frame in a Node replay. Each pair alternated the implementations over 224 frames after warmup.

| Ride | Box checks | Earlier (µs) | Packed (µs) | Faster pairs of 33 |
|---|---:|---:|---:|---:|
| Mende | 72,352 | 87.43 | 68.61 | 33 |
| Monte Zoncolan | 66,134 | 74.69 | 60.55 | 31 |
| Laruns | 61,194 | 94.13 | 67.67 | 32 |
| Piani di Bobbio | 59,370 | 71.44 | 49.73 | 33 |
| Paris | 29,844 | 33.94 | 24.69 | 31 |
| Misano | 32,131 | 48.11 | 32.42 | 33 |
| Alps | 23,122 | 23.11 | 16.59 | 33 |
| Japan | 13,805 | 14.93 | 10.80 | 32 |
| Norway | 57,029 | 54.09 | 40.19 | 33 |

The saving at Mende is about 0.019 ms per sampled frame. It is reproducible in isolation and too small to explain large changes in whole-frame timing.

### Separate movement from the artwork

These 13.3-second comparisons change only visibility. Each pair held the scene inventory, roadside crowd count, graphics settings and start position fixed. The 20-minute race stages kept all 39 opponents. The Norway free ride used the same display settings. Each ride used Intel HD Graphics 620, 1920 × 1080 fullscreen Ultra, full effects and audio, 4096 shadows and a 30 FPS target. Chrome recorded display intervals on a private 60 Hz compositor. These timings do not measure physical panel scanout.

| Ride | FPS | p95 gap (ms) | Gaps over 50 ms | Worst gap (ms) | Mean work (ms) |
|---|---:|---:|---:|---:|---:|
| Mende | 29.69 → 29.98 | 45.45 → 43.72 | 4/393 → 9/398 | 90.9 → 65.3 | 11.55 → 12.15 |
| Piani di Bobbio | 29.74 → 29.83 | 46.1 → 45.71 | 6/395 → 7/396 | 57.2 → 59.3 | 12.5 → 10.88 |
| Monte Zoncolan | 29.9 → 29.85 | 45.25 → 43.22 | 7/397 → 6/397 | 63.8 → 58.0 | 12.84 → 11.57 |
| Norway | 29.71 → 29.57 | 45.33 → 45.23 | 7/395 → 7/392 | 73.2 → 69.6 | 11.21 → 10.19 |
| Combined | 29.76 → 29.81 | 45.45 → 44.93 | 24/1580 → 29/1583 | 90.9 → 69.6 | 12.02 → 11.2 |

The average moved little. There were more gaps over 50 ms despite the shorter worst gap. A single pair per route cannot establish a pacing win.

### Paint the road at setup

Draw local lettering, country colours and worn wheel tracks into the eight existing road panels when the stage texture is created. Keep separate seeds for paint and roadside placement. Longer names can use two lines to stay legible in perspective. A browser comparison of all 42 stage textures kept the eight flag panels pixel-identical and found no unsupported lettering in the current road labels. The same geometry, material, texture dimensions and draw calls remain in use.

## Gravel, visibility and the time between frames

### Match the shoulder to the landscape

The non-city shoulder uses the ground cover and fractured stone colours that already tint the landscape. Mix the stone itself into the gravel strip. The previous treatment mixed it with a much brighter pavement colour that looked like flecks of snow. The two existing grit samples break up the grass line and let more of the soil show between pebbles. The six grit reads across the shader, gutter, slab joints and separate city kerb treatment are unchanged. Recheck all regional palettes when changing this material.

### Measure the camera and sun together

A single Norway rider view made 1,320 instanced sphere queries. All the sampled matrices had the same translation. The Alps sample had 1,542 queries, also with a common translation. The four race samples each had 171–231 queries with identity transforms. These counts include ordinary Three.js meshes outside the shared visibility code.

[Stand visibility](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts) already needs to distinguish an identity matrix from a transformed one before clipping groups. Reuse that check to pass the sphere directly to Three.js for identity transforms. Check all 16 matrix entries and read the current sphere on each camera and sun pass. Defer lazy bounds, non-identity transforms and custom object tests to Three.js. The first prototype shifted the sphere centre for translated groups as well. That shortcut was inconsistent in the forest replays and was dropped.

Capture queries at 16 rider positions spaced six metres apart per ride. Replay against Three.js across the four climbs, Norway and the Alps. All 33,797 decisions matched. Of these, 7,965 were race stand tests. The other 25,832 were placements in free rides. The final implementation leaves their sphere test alone. The replay below times the race sphere test and the associated matrix check on the captured inputs in Node. The two columns give median microseconds per captured frame over 33 alternating pairs after warmup. The replay excludes subsequent box tests, draws and GPU time.

| Ride | Queries | Previous µs | Updated µs | Faster pairs of 33 |
| --- | ---: | ---: | ---: | ---: |
| Piani di Bobbio | 2098 | 10.01 | 8.87 | 30 |
| Monte Zoncolan | 2270 | 11.02 | 9.99 | 29 |
| Mende | 1592 | 7.22 | 6.39 | 29 |
| Laruns | 2005 | 10.04 | 9.07 | 26 |

Median savings on these specific queries ranged from 0.83 to 1.14 microseconds per captured race frame. This small improvement accounts for much less than 1% of the 33.3 ms frame budget.

### Measure delivery independently

Use the Chrome display trace on a private 60 Hz Wayland compositor with Intel HD Graphics 620. These measurements end at the compositor, before the physical panel. All runs used fullscreen 1920 × 1080, DPR 1, Ultra, 4096 shadows, full effects, audio and a 30 FPS target. Compare the v1.441.2 source with the first prototype including the new gravel shader. The first pairs ran for 13.5 seconds per ride. Mende and Norway ran the previous build first. Piani di Bobbio and Monte Zoncolan ran the update first. The 15.6-second repeats reversed the order on Bobbio and Mende.

The races used the 20-minute courses with 39 opponents and the rider. The spectator inventory and held counts matched within each pair. The summit fan totals were 5,968 at Mende, 9,915 at Bobbio and 5,184 at Zoncolan. Norway was a solo free ride. The six runs per build include the two repeats.

Each cell gives previous → updated. Work measures the mean time inside the game frame callback including possible driver waits. The final column gives increments of the CPU package thermal throttling counter during each sample. Ranges cover uncertainty at the sample boundaries. A frame delivered every 33.3 ms would give 30 FPS.

| Ride | FPS | p95 ms | Over 50 ms | Worst ms | Within 30–37 ms | Work ms | Throttles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 29.75 → 29.95 | 47.48 → 47.71 | 11/401 → 13/404 | 61.3 → 64.7 | 45.1% → 44.1% | 12.16 → 12.95 | 0 → 0 |
| Piani di Bobbio | 29.73 → 29.78 | 45.38 → 45.45 | 9/401 → 12/402 | 69.7 → 117.4 | 44.1% → 42.3% | 11.47 → 12.31 | 1 → 0 |
| Monte Zoncolan | 29.89 → 29.74 | 44.49 → 45.18 | 6/403 → 8/401 | 64.2 → 66.6 | 50.4% → 47.9% | 12.36 → 12.55 | 0 → 0 |
| Norway | 29.87 → 29.82 | 44.81 → 44.07 | 4/402 → 5/401 | 51.7 → 65.3 | 43.0% → 51.6% | 10.57 → 10.33 | 0 → 0 |
| Mende · repeat | 29.91 → 29.72 | 44.02 → 44.18 | 9/466 → 4/463 | 77.6 → 75.5 | 47.6% → 49.0% | 12.15 → 12.29 | 0 → 0 |
| Piani di Bobbio · repeat | 29.9 → 29.76 | 46.59 → 48.46 | 12/466 → 18/464 | 69.3 → 68.7 | 43.3% → 40.9% | 12.19 → 12.05 | 0 → 0 |
| Mende · both runs | 29.83 → 29.83 | 44.95 → 45.82 | 20/867 → 17/867 | 77.6 → 75.5 | 46.5% → 46.7% | 12.15 → 12.6 | 0, 0 → 0, 0 |
| Piani di Bobbio · both runs | 29.82 → 29.77 | 45.59 → 46.56 | 21/867 → 30/866 | 69.7 → 117.4 | 43.7% → 41.6% | 11.86 → 12.17 | 1, 0 → 0, 0 |
| All six runs | 29.84 → 29.79 | 45.26 → 45.62 | 51/2539 → 60/2535 | 77.6 → 117.4 | 45.6% → 45.9% | 11.83 → 12.08 | 0, 1, 0, 0, 0, 0 → 0, 0, 0, 0, 0, 0 |

The first prototype averaged 29.79 FPS against 29.84 FPS. Long intervals increased on Bobbio in both orders. The 117.4 ms gap included in the first run did not recur in the repeat. The largest single game callback during that first run lasted 74.4 ms. Its thermal counter remained flat.

In a separate GPU test with the same pigments, fixed sun and camera, alternate the previous and updated road shader 24 times each. The median time for road draws changed from 2.167 to 2.151 ms on Mende, 2.444 to 2.458 ms on Bobbio, 2.408 to 2.454 ms on Zoncolan and 2.995 to 3.062 ms in Norway. These GPU differences range from a saving of 0.016 ms to a cost of 0.067 ms.

### Check the final code separately

Retest the narrower visibility change with the same gravel shader. Use 16 seconds per ride on the same display and settings. The updated build went first at Bobbio and second at Mende.

| Ride | FPS | p95 ms | Over 50 ms | Worst ms | Within 30–37 ms | Work ms | Throttles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 29.59 → 29.76 | 44.05 → 45.86 | 8/472 → 9/475 | 58.8 → 59.0 | 48.5% → 41.5% | 12.12 → 12.65 | 0 → 0 |
| Piani di Bobbio | 29.82 → 29.8 | 47.85 → 45.91 | 15/476 → 14/475 | 59.6 → 60.0 | 39.1% → 36.8% | 12.62 → 12.91 | 2 → 0 |
| Both climbs | 29.71 → 29.78 | 45.94 → 45.86 | 23/948 → 23/950 | 59.6 → 60.0 | 43.8% → 39.2% | 12.37 → 12.78 | 0, 2 → 0, 0 |

The two rides averaged 29.78 FPS compared with 29.71 for the release. Both delivered 23 intervals above 50 ms. The proportion within 30–37 ms fell from 43.8% to 39.2%. Piani di Bobbio improved at the 95th percentile while Mende went the other way. The earlier Bobbio run recorded two CPU package thermal throttles. The other three final runs had none. Treat the small FPS difference as inconclusive. The narrow CPU saving is measurable in isolation. Steady delivery at 30 FPS remains an open problem.

### Investigate the next gap

In separate instrumented rides on the earlier release, draw starts at Mende had two gaps above 50 ms and completed submissions had three. Chrome recorded five such display intervals. At Piani di Bobbio the corresponding counts were zero, five and eight. The next compositor frame generation event followed the end of the game callback by a median 0.63 ms and 0.65 ms respectively. This event only starts the compositor work. A regular draw schedule alone cannot establish that the frames were presented at a regular interval.

For a closer look, pair each submission with the next compositor frame generation event, allowing 0.12 ms for timestamp rounding. The index offsets stayed constant through the trace. Match the display events in sequence and drop incomplete intervals at the edges. This gives 316 paired intervals at Mende and 315 at Bobbio.

| Correlation with the display interval | Mende | Piani di Bobbio |
| --- | ---: | ---: |
| Time between accepted callback starts | 0.58 | 0.70 |
| Time between draws just before rendering | 0.68 | 0.76 |
| Time between submissions at the ride draw observer | 0.92 | 0.92 |

These Pearson correlations describe the two traces. They cannot separate CPU execution, driver waits or GPU backpressure. For the next investigation, split the interval from the start of rendering to the submission observer into scene passes, post-processing, HUD and any driver waits. The final display times track submissions much more closely than callback starts.

Five changes to the anti-aliasing shader matched the final RGBA8 pixels in six fixed rider views but failed to save GPU time consistently. Three asphalt shader rearrangements also failed to show a consistent saving and changed some HDR pixels. Keep the existing filter and asphalt scheduling. Test scene shading, GPU completion and presentation separately on the same long frames before changing the limiter again.

## Reuse the corners of animated spectators in the depth pass

A spectator needs two normals at a sharp edge. For example, the top face of a sleeve catches the sun differently from the side. The two sides can share a vertex in the camera depth pass if their positions and animation joints match. Position alone is unsafe because the arms, head, glasses and mouth move independently.

Capture the existing side index when the model emits each end face. For each front-row viewing direction, remap only the index buffer. Keep the original position and joint buffers, triangle order, instance count, lit normals, clothes, animation and separate sun geometry. The sector owns its depth view. Growing a stand can replace the instance buffer while the sector is still alive.

### Isolate the cost on the Intel HD Graphics 620

Use a fixed camera and sun, full Ultra effects, 1920 × 1080 and 40 riders. Alternate the old indices, the shared indices and a version with separate compact buffers over 28 rounds per view. Sum GPU elapsed queries for the animated front-row depth draws within a round, then take the median. The experiment keeps the previous spectator appearance throughout.

| View | People drawn in this pass | Old indices, ms | Shared indices, ms | Separate buffers, ms |
| --- | ---: | ---: | ---: | ---: |
| Trieste · Carso | 79 | 0.238 | 0.220 | 0.224 |
| Piani di Bobbio | 115 | 0.343 | 0.301 | 0.310 |
| Monte Zoncolan | 106 | 0.311 | 0.273 | 0.282 |
| Mende | 155 | 0.438 | 0.383 | 0.394 |
| Laruns | 81 | 0.262 | 0.239 | 0.241 |
| Paris | 82 | 0.251 | 0.228 | 0.232 |

Count distinct indices per draw, weighted by its instance count. Across the six views that total fell from 698,958 to 504,926, a 27.8% reduction. Actual shader invocations depend on the GPU cache. Comparing each remapped corner in order found identical positions and joint IDs. Both the HDR colour image and a separate image encoding the depth of the front row matched at all 12,441,600 pixel positions per comparison. The saving was 0.018–0.055 ms per frame in this pass.

### Check the visible changes separately

The updated models taper the cap at the crown, lower the band behind the ears, sweep the fringe, and shade the jersey near the arms and waist. These changes reuse existing rings. Test the fit by tracing upward from the upper skull into the cap or hair on each pose. Test every direction of the animated mesh independently from the appearance change. A pixel comparison between two different hat shapes cannot establish that the optimisation preserves depth.

### Measure frame delivery

The table compares the road and stand changes from the preceding section with the same build plus the spectator changes. Each ride used 14.5 seconds of motion at 1920 × 1080, a 30 FPS target, Ultra, full effects, 4096 shadows, sound and a field of 40. The laptop rendered to a private 60 Hz compositor. These intervals describe Chrome display events and exclude physical panel scanout. Alternate build order between stages and use identical starts.

| Ride | FPS | p95 ms | Over 50 ms | Worst ms | Within 30–37 ms | Mean game work, ms | Package throttles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | 29.84 → 29.85 | 44.93 → 47.89 | 7/432 → 16/432 | 60.4 → 65.7 | 49.5% → 49.1% | 11.37 → 12.51 | 0 → 0 |
| Piani di Bobbio | 29.86 → 29.66 | 47.16 → 45.36 | 15/432 → 11/429 | 71.6 → 59.8 | 37.0% → 39.2% | 12.22 → 11.44 | 2 → 0 |
| Monte Zoncolan | 29.65 → 29.81 | 44.86 → 47.15 | 6/429 → 11/432 | 62.2 → 64.7 | 40.8% → 44.4% | 12.07 → 12.82 | 0 → 0 |
| Laruns | 29.63 → 29.91 | 45.88 → 45.47 | 14/429 → 7/432 | 59.3 → 74.6 | 39.2% → 51.4% | 12.58 → 11.58 | 0 → 0 |
| All four | 29.75 → 29.81 | 45.53 → 46.36 | 42/1722 → 45/1725 | 71.6 → 74.6 | 41.6% → 46.0% | 12.06 → 12.09 | 0, 2, 0, 0 → 0, 0, 0, 0 |

The four rides averaged 29.81 FPS after the change. The share of intervals within 30–37 ms rose from 41.6% to 46.0%, while the number over 50 ms rose from 42 to 45. Mende and Monte Zoncolan had more long intervals when the updated build ran second. Piani di Bobbio and Laruns had fewer when it ran first. Reverse the order before attributing these differences to the code.

In a second Mende pair, the updated game ran first. The previous and updated builds recorded 5/426 and 6/430 intervals over 50 ms respectively. Across both orders the averages were 29.64 and 29.8 FPS, with 12/858 and 22/862 intervals over 50 ms. Two runs per build are too few to establish a consistent change.

The GPU saving in isolation is too small to explain full frames arriving late. Investigate what happens between camera culling and colour submission. In separate instrumented rides, the time from the first main camera draw through the end of the colour pass had a median of 3.0 ms at Mende, 3.7 ms at Piani di Bobbio and 2.8 ms in Norway. The respective 95th percentiles were 9.3, 7.8 and 6.0 ms. Those wall times include waits in the graphics driver. They do not measure shader execution time.

## Ultra at 30 FPS on integrated graphics

On a scenic stage or open world, use a spare refresh to prepare the next image. Schedule the work approximately 17 ms before the next 30 FPS deadline and stop at the existing full-resolution colour target. Submit the same final anti-aliasing pass on the next admitted animation callback. Keep only one frame pending. If the callback beats the timer, cancel it and render synchronously. A resize, pause, camera input, seek, hidden tab or disposal discards the queued work. Direct draws, uncapped riding, split-screen shots, captures and lower tiers stay synchronous.

Count **canvas submissions** and compositor intervals separately. Counting changes to the renderer frame number can double-count the scene and final pass. CPU preparation, canvas submission and physical display are three different events. This saves no geometry and adds no render target. It trades some response time for steadier frame delivery.

### Paired runs

Each row compares the v1.441.3 review build with the same route, landscape settings and full field in the new build. Times are milliseconds. The last column is the percentage of intervals between 30 and 37 ms.

| Course | FPS | p95 | Over 50 ms | Worst | 30–37 ms (%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Piani di Bobbio | 29.63 → 29.46 | 44.28 → 41.36 | 9 → 1 | 64.9 → 52.0 | 46.5 → 59.8 |
| Mende | 29.79 → 29.57 | 45.9 → 42.47 | 11 → 3 | 61.7 → 58.7 | 43.7 → 54.6 |
| Monte Zoncolan | 29.9 → 29.73 | 47.52 → 41.99 | 10 → 4 | 63.9 → 52.5 | 45.0 → 58.0 |
| Norway | 29.64 → 29.49 | 44.1 → 41.22 | 7 → 1 | 58.8 → 51.6 | 45.2 → 58.8 |
| Pooled | 29.74 → 29.56 | 45.49 → 41.79 | 37 → 9 | 64.9 → 58.7 | 45.1 → 57.8 |
| Mende, reversed order | 29.6 → 29.5 | 45.29 → 41.76 | 10 → 1 | 67.2 → 52.6 | 44.0 → 53.1 |

Chrome on the laptop's Intel HD Graphics 620, private 60 Hz Wayland compositor, fullscreen 1920 × 1080, Ultra, fixed full effects, 4096 shadow maps and sound. Each trace ran 13.7 seconds after warmup. The three races retained all 39 opponents and identical spectator inventories. Norway was a solo free ride. The paired runs alternated order. These are short renderer measurements without the React overlay or the physical panel.

The four paired runs gave 37 gaps over 50 ms in 1,625 intervals before and 9 in 1,618 after. The first Mende pair had package throttling in both runs. The last row is a separate check in reverse order and is excluded from the pooled result. The new build averaged 11.2 ms between the end of preparation and canvas submission, or 23.2 ms from the start of simulation to submission. Neither is an input latency measurement. Check response to steering and longer rides before extending this to more hardware.

Mountain faces reuse the same three terrain samples for darker gullies, pale ledges and variegated meadow. Clipping, shadow resolution, spectator counts, seasonal snow and the number of texture reads are unchanged.

## Full race interface and mountain ridges

During the road countdown the grid prepares at most one extra close rider kit per update after the field is visible. The detailed parts stay hidden until the rider enters the close group. On the older app without a road countdown, the equivalent warmup covers one special kit at initial field assembly. The render window, jersey colours and number of high-detail riders are unchanged.

The world now publishes race standings alongside the existing rider telemetry. The clock selects the closest sample to each 250 ms deadline and resets after a stall. The simulation, draft physics, live radio and camera controller still run on the game clock. Hidden diagnostic FPS updates no longer refresh the ride during normal play. The preview and visible stats panel still receive the full stream.

| Ride | Game FPS | p95 gap (ms) | Gaps over 50 ms | Worst gap (ms) | Ride UI commits |
| --- | ---: | ---: | ---: | ---: | ---: |
| Zoncolan TV | 29.39 → 29.35 | 41.2 → 40.0 | 0 → 0 | 48.4 → 48.4 | 162 → 101 |
| Mende TV | 29.26 → 29.53 | 40.7 → 41.5 | 2 → 2 | 69.8 → 69.5 | 162 → 101 |
| Zoncolan rider data | 29.71 → 29.58 | 40.7 → 40.8 | 2 → 3 | 54.5 → 54.5 | 153 → 102 |
| Zoncolan finish TV | 29.15 → 29.36 | 42.1 → 41.1 | 5 → 1 | 120.3 → 56.2 | 187 → 120 |

The first three rows compare the previous local build with the ridge, telemetry and grid changes. The final row also includes both motorbike shadow programs compiled during loading. The local guest app loads the target stage first with a fixed seed, all 39 opponents, unchanged crowds, sound enabled, summer midday, Ultra, full post, 4096 shadows and a 1920 × 1080 drawing buffer. The rider camera stays on the player with automatic cuts disabled. The two TV climbs and the data view run for 13.6 seconds each after 3.3 seconds of warmup. The last row uses a separate 16-second ride starting at 2.66 km with a lower power setting near the finishing village. The samples are short, and the laptop reported thermal throttling in some runs.

The metric is elapsed time between successive canvas submissions, measured in the full app on Intel HD Graphics 620 in a private fullscreen 60 Hz Wayland session. Chrome also displays separate interface repaints. Counting those would inflate game FPS. Physical panel cadence is unmeasured. The last column counts World3dView commits via a layout effect. Lower commit counts alone do not ensure even frame pacing.

On eight mountain stages the near and far ranges now share corners along each continuous rock face. The two sides of the crest and hard folds retain independent normals. The 17,856 triangles kept identical XYZ coordinates and winding. The meshes use 20,117 vertices instead of 53,568. Position, normal, colour and index buffers together saved 1,097,100 bytes summed across those rides. The change costs no extra draw or texture lookup. Seasonal repainting updates the existing colour buffer.

### Where the finish stutter came from

On the last section of Zoncolan a separate Chromium CPU profile put the two longest scene updates in the detailed rider constructor. A second diagnostic run logged the actual kit keys. Riders 27 and 37 in this seeded field wore the Spanish and Dutch champion kits. Each was entering the close group for the first time. The Norwegian champion was already in the opening group.

Peak preparation time within 1.25 metres of 2,674.7 and 2,686.3 metres fell from 104.8 and 90.1 ms to 22.2 and 17.4 ms. A second pass measured 24.5 and 22.0 ms. Those two intermediate runs kept all 39 opponents and four standings samples a second. Worst frame gaps were 52.0 and 91.6 ms. A separate GPU program check appeared in the shadow pass near 2,694 m. The second run is separate from the table. The profiling runs are excluded from all FPS figures.

Both of the remaining programs near 2,694 m used a back-facing directional shadow depth shader. One also had two motorbike pose targets. Preparing both using the real geometry and the sun pass settings removed both first-use program checks from the measured section in a separate WebGL diagnostic run.

The two 16-second finishes with both fixes averaged 29.36 and 29.16 FPS, with p95 gaps of 41.1 and 39.9 ms, 1 and 2 gaps over 50 ms, and worst gaps of 56.2 and 72.6 ms respectively. The table uses the first of those two runs. Keep single-run maxima and repeats when reviewing smoothness. The remaining variation needs longer tests.

## Reverse views, terrain shading and sustained TV performance

The scenic terrain is a ribbon that normally advances along +X. Looking back along a low slope can put a distant hill in front of the GPU first. Each nearer hill then shades some of the same pixels again. A depth pass resolves those surfaces before the regional paint runs. The depth mesh shares its parent's clipped index buffer, draw range and transform. It writes no colour and casts no shadow. It only runs for low reverse views on eligible painted ribbons. Reversed coastal geometry and the independently ordered coastal LOD retain their original path.

In a first test, always drawing depth before ground took the motorbike view from 6.624 to 2.400 ms for terrain, but the aerial view went from 3.381 to 3.594 ms. In the combined build, alternating the actual pass on and off on the same frozen motorbike frame measured **6.46 to 2.338 ms** for the ground including depth, across 13 paired samples after warmup. The pass stayed off on the overhead shot. Both comparisons returned identical values for all four channels at all 2,073,600 HDR pixels. These checks isolate the depth pass. Both sides include the new shading.

Valley shelter is baked from opposite elevation angles across and along the grid. It accounts for irregular spacing, leaves the road and exposed ridges alone, and persists through seasonal recolouring. It adds no texture reads or frame updates.

The TV director now checks the projected race leader before constructing a sorted classification and caches each scoring approach. Sprints follow the course profile. The next gradient uses up to 250 m and stops at the line. A course-data audit across 42 stages at 20, 30 and 45 minutes checked 132 sprint and 63 mountain approaches. The final kilometre took precedence at 32 summits. The 12 time trial combinations stayed separate. Radio advice accounts for shelter, closing speed, reserve and the gap to the finishing sprint.

### Combined laptop runs

Intel HD Graphics 620, game in local fullscreen Chromium at 1920 × 1080 and 60 Hz with the 30 FPS limiter, Ultra, full post effects, 4096 px shadows, race audio, all 39 opponents and unchanged spectator settings. The timings use game canvas submissions. A compositor update can include only UI. GPU timer queries, screenshots and pixel readbacks were outside these runs.

| Run | Seconds | Game FPS | p95 gap (ms) | Gaps over 50 ms | Worst gap (ms) | Minimum throttle count increase |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan / Before 1 | 33.8 | 23.79 | 100.8 | 65 | 343.1 | 34 |
| Zoncolan / Before 2 | 33.5 | 24.39 | 70.3 | 55 | 330.6 | 32 |
| Zoncolan / Combined | 33.4 | 29.52 | 41.3 | 3 | 59.4 | 31 |
| Mende / Combined | 16.6 | 29.77 | 41.4 | 1 | 50.4 | 11 |
| Zoncolan / 60 seconds | 60.0 | 28.96 | 39.9 | 5 | 63.4 | 168 |

The two earlier Zoncolan runs and the combined version use the same camera seed, race seed, 1,940 m entry and 323 W. The Mende test starts at 2,580 m with 360 W in rider view with the TV overlay. The combined tests wait for three CPU package samples at or below 65.5 °C, two seconds apart, before launching each browser. This is a repeatability check. The package reading includes the integrated graphics and CPU, with no separate GPU thermometer. Thermal state can differ during a run, so changes in whole-run FPS cannot be attributed entirely to rendering.

The combined Zoncolan sequence measured 29.52 FPS, 29.51 FPS, 29.5 FPS, 29.87 FPS in camera order. The hottest package sample was 93 °C. A separate one-minute run on the same climb delivered 28.96 FPS with a p95 gap of 39.9 ms, 5 gaps over 50 ms and a hottest sample of 94 °C. These runs do not establish sustained performance for a complete stage.

## Fitting sun shadows to the view and adding tension to flags

The full 4096 × 4096 depth map still clears every frame. When all four camera rays travel the same way on a light-space axis, sweep them to that edge of the map, including the margin for motion, bias and filtering. Every interior ray reaches the edge between those four projections. The other axis can now be trimmed too. The draw rectangle and caster tests use the same bounds. Keep the existing fallback for wide views, unsupported projections and small savings.

The cloth around the two ties now gathers into short folds. The folds use the same vertices for colour and depth, with local shading in the existing vertex colours. Reinforced corners and eyelets share the flag atlas. These details add no draw calls. Wind, support poles, the free end and the hanging Paris panels keep their existing behaviour.

### Coverage checks

- A synthetic sweep of 20,000 perspective views tightened 9,957 rectangles and enlarged none. All 366,050 sampled receiver and caster paths stayed covered. In the unit suite, test the four directions independently, including a caster 60 m off the visible surface and a receiver just beyond the texture edge.
- On Intel HD Graphics 620, capture the summer midday rider view on each 20-minute Giro and Tour des Régions stage at a selected route point and 55 m before the line. Place the same race group around the rider at each stop. The 38 road stages have 39 opponents and four time trials are solo. For each frozen scene compare the same new flags with unrestricted, previous and new shadows. Read the 1920 × 1080 floating-point colour buffer before post-processing. All 174,182,400 pixels matched the unrestricted reference in both variants. This checks shadow coverage at the sampled views. It does not compare the artwork to the previous flags or measure FPS over 42 full rides.
- In 26 of 84 views the new rectangle was smaller. Mean map area went from 83.55% to 79.66%. Shadow triangles stayed at 24,181,399 across the 84 views. A smaller rectangle can save raster work while vertex cost stays the same.

### GPU timing and motion

For two frozen Zoncolan shots, alternate old and new bounds in the same scene. Discard the first pair and measure the next 13 pairs using GPU timer queries around the sun pass. The motorbike shot went from 2162 × 4096 to 2162 × 2615. Median times were 1.376 and 1.361 ms. The helicopter control stayed at full coverage and measured 1.785 and 1.806 ms. Both shots matched full coverage pixel for pixel. The timing differences are small enough that this comparison cannot establish a frame-rate gain.

Separate moving tests use the fullscreen race app on a private 60 Hz display, Ultra, full effects, 1920 × 1080, the TV overlay, 40 riders, a 30 FPS target and no readbacks or timer queries. Begin each run after three package readings at or below 65.5 °C two seconds apart. Use the same race setup, watts and camera seed as the previous build. The interactive app sizes its 20-minute courses using the selected rider profile, while the review captures use the review tool’s default rider. The entries below measure time between completed game canvas submissions. Peak temperature and the minimum increase in the package throttle counter describe the shared CPU package during the sample.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Throttle count Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan / Previous | 60.0 | 28.96 | 39.9 | 5 | 63.4 | 94 | 168 |
| Zoncolan / New | 60.0 | 29.38 | 40.4 | 1 | 52.1 | 92 | 77 |
| Mende / Previous | 16.6 | 29.77 | 41.4 | 1 | 50.4 | 90 | 11 |
| Mende / New | 16.6 | 29.44 | 41.4 | 2 | 80.6 | 90 | 6 |
| Mende / Repeat | 16.6 | 29.5 | 41.0 | 1 | 52.1 | 89 | 11 |

Zoncolan used automatic TV shots from 1,940 m at 323 W. Mende used the rider camera from 2,580 m at 360 W. The two samples have different durations. Compare each against its previous version, and check long gaps as well as mean FPS. Zoncolan accepted 1,763 of 3,518 browser callbacks with the new build and 1,737 of 3,472 previously. A higher browser callback rate and less thermal throttling accompanied the higher mean FPS. The p95 gap was 0.5 ms longer. The Mende repeat still averaged slightly below the previous build. Its largest gaps were near 2.69 km on both new runs, at 2,693 m and 2,686 m respectively. The 80.6 ms interval included a 65 ms main-thread task. Only 1.1 ms went into the race simulation and 12.6 ms had elapsed by the start of rendering. No task that long recurred on the repeat. These short runs do not establish a steady 30 FPS or a consistent speedup.

## Timing after slow frames, team colours and window depth

A Mende trace recorded a 65 ms main-thread task near 2,693 m. The race simulation occupied 1.1 ms of it. A separate instrumented pass found no first-use shader program checks in that section. It did record 160 buffer allocations along the route and several slow calls while updating existing buffers. The expensive calls moved between different draws. That trace did not establish a single cause for the 65 ms task.

For the two previous Mende runs, the median cost of preparing the next frame after a draw over 18 ms was 19.2 and 19.8 ms. After a draw under 12 ms it was 9.2 and 9.1 ms. On integrated graphics with Ultra and full effects, use that relationship to give preparation a head start. Keep the existing 17 ms lead and cap the wait after presentation at 15 ms for ordinary frames. After a longer draw the cap drops by up to 5 ms, returning immediately after a quick draw. The frame limiter, simulation clock, final anti-aliasing pass, paused state and uncapped rides keep their previous behaviour.

Only update the team colour buffer when the actual float32 values in a slot change. A new occupant may have the same colour, or a rider may keep the slot and switch jerseys. Apply the same check to team cars. Seated riders with separate head meshes reuse their body colour buffer while the head can still rotate independently. Standing and close-up poses retain their own slots.

A deterministic CPU replay compared two builds over 600 frames, using a 40-rider flat race at 30 steps per second, with scripted standing, recolouring, reordering and time-trial transitions. The active matrices and colours matched exactly for all 256,555 part instances. Counting each visible colour buffer once when its version changed, including its first appearance, gave 1,451 updates before and 179 after. Their total backing sizes were 963,360 and 47,520 bytes. This counts changed colour buffers only. It does not measure total GPU traffic.

Village windows now place curtains behind the fixed frame. Each window uses the component of the view ray along the local pane axis, including on the gable. The blinds reuse the timber channel of the existing texture. The change adds shader arithmetic without adding a sample, draw, model or texture. The Mende bastide is a useful check from the rider camera at 51.4% on the 20-minute review profile.

### Full race checks

Use a private 60 Hz fullscreen session with Chromium and Intel HD Graphics 620. Set Ultra, full effects, 4096² sun shadows, a 1920 × 1080 scene and output, race audio, 40 riders, the TV overlay and the 30 FPS cap. Use a fixed start, power and camera seed. Before each run wait for three package readings at or below 65.5 °C two seconds apart. Record intervals between game canvas submissions, excluding screenshot capture and diagnostic GL wrappers. The temperature and throttle count refer to the shared CPU package.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Minimum throttle count Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 16.6 | 29.44 | 41.4 | 2 | 80.6 | 90 | 6 |
| Mende / Previous 2 | 16.6 | 29.50 | 41.0 | 1 | 52.1 | 89 | 11 |
| Mende / New 1 | 16.6 | 29.48 | 40.7 | 0 | 46.9 | 87 | 10 |
| Mende / New 2 | 16.6 | 29.65 | 41.0 | 1 | 56.2 | 92 | 8 |
| Zoncolan / Previous | 60.0 | 29.38 | 40.4 | 1 | 52.1 | 92 | 77 |
| Zoncolan / New | 60.0 | 29.43 | 41.4 | 2 | 60.3 | 92 | 31 |
| Zoncolan / Repeat | 60.0 | 29.46 | 40.8 | 2 | 54.4 | 93 | 99 |

Mende starts at 2,580 m and 360 W in rider view. In the 2,680–2,705 m interval the maximum gaps were 80.6 and 52.1 ms previously, then 43.6 and 43.7 ms. The second new run had a 56.2 ms gap earlier at 2,636.6 m.

Zoncolan starts at 1,940 m and 323 W with automatic TV cameras. Mean FPS rose slightly, but the previous sample had a lower p95 and fewer long gaps. All four new gaps over 50 ms occurred during helicopter shots. Three occurred between 2,022 and 2,031 m. The second helicopter shot is worth profiling separately. The repeated test had a higher throttle count despite the cool start. These results cover two short sections and do not establish a constant 30 FPS or a timing improvement on every camera.

## Scrolling contact shade on the climbs

### Retain the pixels already painted

The contact texture covers 192 metres with 256 texels. Moving the centre 24 metres along one axis advances exactly 32 texels. In daylight the shared landscape can slide seven eighths of the texture across, clear the uncovered strip and look up only the blocks that could paint into that strip. For horizontal steps, clear the wrapped pixels on every row. The same 256×256 texture is uploaded and sampled as before.

Keep the full repaint for a diagonal step, a jump, any local change to the set of footprints, a light transition, active lamp pools or a footprint that exceeds the block search margin. Registration and retirement still invalidate the retained pixels. See [ground contacts](../../packages/terrae-worlds/src/shared-scene/ground-contacts.ts) and its [full repaint comparison](../../packages/terrae-worlds/src/shared-scene/ground-contacts.test.ts).

The separate CPU replay used 4,600 crowd footprints and 900 trees, buildings and other marks. The previous and updated maps matched byte for byte over 512 steps, including turns, jumps and night samples. On repeated straight passes with 120 moves per pass, the median CPU time per move across 28 alternating runs fell from 0.96 to 0.16 ms. This saving applies when the grid advances. It does not apply to every frame or to the GPU cost of drawing the terrain.

### Preserve the mountain textures

A diagnostic on Monte Zoncolan held a motorbike view and the second helicopter view still. It collected 14 GPU samples per shader and view, excluding the first two from the median. Moving the texture reads earlier preserved every measured HDR pixel but changed the aerial terrain time from 4.99 to 5.02 ms. Reusing the regional samples for two other layers gave 4.95 ms and changed about 1.24 million pixels. Neither experiment shipped in this change.

The retained landscape adjustment ties cooler turf to sheltered folds, and picks out exposed ridges with fine grass marks from the existing three regional samples. TV mode reads the signed gradient from the physics grid at the head of the group on air. The director checks whether an escort is reachable before offering the wheel, avoids chasing a teammate and gives Frequent riders earlier notice of sustained gaps on steep ramps.

### Full game measurements

Use a private 60 Hz session on Intel HD Graphics 620, a 1920 × 1080 scene and output, Ultra, full effects, 4096² sun shadows, the original crowd settings, race audio, 39 opponents and one player. Use the same race seed and TV sequence. Wait for three package readings at or below 65.5 °C before launching each session. The temperature is shared by the CPU and integrated GPU. The counter shows the minimum change in recorded package throttling during the sample.

Mende starts at 2,580 m with 360 W in rider view. Monte Zoncolan starts at 1,940 m with 323 W and automatic camera cuts. Timings use intervals between game frames delivered to the canvas. A browser can also present updates to the TV overlay between game frames. The 30 FPS target is 33.3 ms per frame.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Throttle count Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 16.6 | 29.48 | 40.7 | 0 | 46.9 | 87 | 10 |
| Mende / Previous 2 | 16.6 | 29.65 | 41.0 | 1 | 56.2 | 92 | 8 |
| Mende / New 1 | 16.6 | 29.42 | 42.3 | 1 | 56.5 | 87 | 3 |
| Mende / New 2 | 16.6 | 29.40 | 41.2 | 0 | 47.8 | 87 | 10 |
| Zoncolan / Previous | 60.0 | 29.43 | 41.4 | 2 | 60.3 | 92 | 31 |
| Zoncolan / Previous 2 | 60.0 | 29.46 | 40.8 | 2 | 54.4 | 93 | 99 |
| Zoncolan / New | 60.0 | 29.39 | 40.9 | 1 | 57.2 | 94 | 96 |
| Zoncolan / Repeat | 59.9 | 29.26 | 40.6 | 1 | 69.9 | 94 | 65 |

The maximum gap in the second helicopter shot on Zoncolan fell from 60.3 and 54.4 ms to 46.5 and 44.4 ms. Across the two minutes of TV coverage, intervals above 50 ms fell from four to two. One occurred earlier in the helicopter view near 1,956 m. The worst gap increased to 69.9 ms during the motorbike shot near 2,010 m. The latter coincided with a 55 ms main-thread task and only 0.8 ms of race simulation. Both new runs reached 94 °C on the shared package and recorded throttling despite a cool start.

Each pair of Mende runs had one gap above 50 ms. The new one occurred at 2,701 m, close to the previously troublesome section. Mean FPS was slightly lower on both stages. The isolated shade refresh improvement is measurable, but the complete changes did not produce a repeatable overall frame rate gain. Two repeats cannot establish whether a particular change or thermal variation caused an individual hitch. Keep the 30 FPS target and investigate long render submissions with the laptop warm.

## Moving riders through a camera cut

### Look at the current pose

A group of cyclists can be clear of the motorbike camera but still cast shadows into the shot. Each instanced mesh stores the latest rider poses in its instance matrices. A bound calculated only when the mesh is created can be out of date almost immediately.

The [rider visibility check](../../src/components/world3d/rider-visibility.ts) takes the sphere of the current part geometry and adds 20 mm of local clearance for the ink outline. It applies the slot transform and then the world transform. A single potential intersection keeps the entire batch in its original order. Repeat the test independently for the sun. The [regression tests](../../src/components/world3d/rider-visibility.test.ts) exercise a moving group, changes of camera and the time trial bike swap.

A CPU replay exercised 600 frames with 40 riders on a synthetic straight road. It varied the gaps, poses, order and bikes across four viewing angles and a shadow camera. Of 83,329 rider mesh checks, 21,187 could skip a batch. No batch required by the 12 mm reference bound was skipped. Every tenth frame we also checked the actual vertices with outline expansion. All 31,324 rejected instances in this sample were clear of their corresponding frustum, covering 18,749,847 vertex positions. The proportion of skipped meshes depends on the shot and the spread of the group.

### Check the real lenses

For each shot, draw the same state twice with rider culling disabled and then enabled. Compare the 1920 × 1080 floating point scene before postprocessing, including shadows. The table counts triangles submitted for instanced racer meshes. GPU readback runs separately from performance tests.

| Camera | Position m | Previous | New | Previous shadow | New shadow | Changed pixels |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan / Helicopter | 1,957.4 | 186,000 | 186,000 | 111,584 | 111,584 | 0 |
| Zoncolan / Motorbike | 1,986.4 | 186,000 | 185,104 | 111,584 | 111,584 | 0 |
| Zoncolan / Second helicopter | 2,023.1 | 186,000 | 186,000 | 111,584 | 111,584 | 0 |
| Zoncolan / Drone | 2,040.3 | 186,000 | 152,272 | 111,584 | 111,584 | 0 |
| Mende / Rider view | 2,609.7 | 186,000 | 186,000 | 111,584 | 111,584 | 0 |

The drone skipped 33,728 rider triangles. A tight bunch visible in full can require every batch. Both helicopter shots and the Mende rider view illustrate this case.

### Spectators in the foreground

The [shared crowd](../../packages/terrae-worlds/src/shared-scene/spectator.ts) now shades the two shorts legs separately, using the existing rings for the hem and the folds. Sleeve and cap colours vary with a stable kit seed. The nearest faces have more definition under the brow and around the cheekbones. The change keeps crowd placement, geometry counts and texture reads intact. Matched rider views in the stage review tool use the summer preset at 6,209 m and 6,616 m on Mende, 2,840 m on Zoncolan and 5,306 m on Col du Portet. Crowd animation can advance differently between captures. These pictures compare the clothing and faces. The five frozen frames above keep the new art in both renders to isolate rider visibility.

### Full game with TV overlay

Use Intel HD Graphics 620 in a private 60 Hz session. Keep 1920 × 1080 internally and on output, Ultra, full effects, 4096² shadows, race audio, one player, 39 opponents and unchanged crowds. Start each session after three package readings at or below 65.5 °C. The temperature covers the CPU and integrated GPU together. The counter gives a lower bound on the increase in the CPU package throttle count during the timed interval. The previous runs are the preceding build with scrolling contact shade.

Mende starts at 2,580 m at 360 W in rider view. Monte Zoncolan starts at 1,940 m at 323 W with automatic TV cameras. Each interval measures consecutive canvas submissions. An update of the TV overlay alone can cause an additional browser presentation. The target is 33.3 ms per game frame.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Throttle count Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 16.6 | 29.42 | 42.3 | 1 | 56.5 | 87 | 3 |
| Mende / Previous 2 | 16.6 | 29.40 | 41.2 | 0 | 47.8 | 87 | 10 |
| Mende / New 1 | 16.5 | 29.08 | 41.7 | 4 | 99.1 | 86 | 1 |
| Mende / New 2 | 16.6 | 29.17 | 40.4 | 1 | 52.5 | 93 | 9 |
| Zoncolan / Previous 1 | 60.0 | 29.39 | 40.9 | 1 | 57.2 | 94 | 96 |
| Zoncolan / Previous 2 | 59.9 | 29.26 | 40.6 | 1 | 69.9 | 94 | 65 |
| Zoncolan / New 1 | 60.0 | 29.15 | 40.6 | 3 | 71.5 | 94 | 18 |
| Zoncolan / New 2 | 60.0 | 29.42 | 40.7 | 4 | 63.8 | 93 | 68 |

Pooling complete intervals within each stage, the renderer submitted 231.4 calls per frame on Mende compared with 260.1 before, and 148.3 on Zoncolan compared with 161.1. The p95 preparation times fell from 24.0 to 22.7 ms and from 20.4 to 20.2 ms. The frame intervals tell a different story. Mende went from 29.41 to 29.13 FPS with five gaps over 50 ms compared with one before. Zoncolan went from 29.33 to 29.28 FPS with seven such gaps compared with two. The longer tail matters more here than a small difference in the mean.

The worst Mende interval at 2,607 m lasted 99.1 ms. The longest interval within 4 m of that spot on the repeat was 42.3 ms. Around 2,700 m, the two runs had gaps of 59.1 and 52.5 ms. The render phase occupied 46.7 and 35.9 ms respectively. Race simulation took 1.0 and 0.5 ms. Both frames submitted fewer draw calls and fewer triangles than their immediate predecessors. The render phase includes time waiting on the driver. This measurement cannot tell whether the graphics processor, the driver or main thread scheduling caused the stalls. Both stages saw package throttling.

An offline replay of the eight callback traces tested whether the limiter should carry more delay forward. Increasing the maximum catch-up from 14 to 22 ms raised the mean of the per-run estimates by about 0.10 FPS, while the share of intervals in the 30 to 37 ms range fell from 63.3% to 59.1%. The replay holds browser callbacks fixed, so these estimates describe the scheduling rule only. Keep the 14 ms limit. No frame rate gain or locked 30 FPS is established by these tests.

## Preparing the roadside crowd before the camera reaches it

### Two hitches on Mende

The slowest interval on the previous build was 99.1 ms, at 2,606.91 m. Two separate diagnostics isolated the work at this point. In a Chromium trace the main thread used 33.6 ms of CPU in a 36.8 ms task at 2,606.83 m. In a V8 sample profile at 2,606.79 m, a 50.1 ms preparation included 94 samples. At least 49 samples led through the function building the front row triangle lists. A group of spectators was being prepared when the camera first picked up the stand. This work could recur on another page of the same model.

Around 2,699 m the trace instead showed 13.0 ms of CPU time during a 32.7 ms task. Several command buffer flushes took longer in wall time than in CPU time. The rest of the difference could include scheduling or driver waits. No garbage collection appeared in either measured task. Profiling adds overhead, so these captures are separate from the timed rides.

### Share immutable geometry, keep moving poses local

[Facing instances](../../src/components/world3d/facing-instances.ts) now compute each posed triangle normal once. One bit per direction records when a triangle faces away. For moving parts, intersect the masks for every pose limit. Emit indices in the original winding and order. The [scene queue](../../src/components/world3d/scenery-draws.ts) prepares this data once per supported crowd model during registration. Camera pages borrow the typed arrays and retain their own disposable attributes. The sun has its own visibility test. A scarf, moving hand, head turn or side view must still produce the original silhouette.

A change to the set of spectators in view can move a source slot without changing the destination of the same person in the camera draw. Compare the components in that slot before copying and mark separate ranges for matrices and colours. The [tests](../../src/components/world3d/facing-instances.test.ts) exercise two materials sharing a crowd, poses, camera changes, clipping, repaints and the buffers used for depth.

### Isolated CPU comparisons

Two 480-person stands using distinct materials shared one model. Repeat with cheering and clapping models. Across both cases, the old and new implementations matched byte for byte in 4,900 comparisons of indices, including depth, and visible pose and colour buffers over 60 camera changes. In the clapping case, calls to the pose function during the first camera pass went from 37,818 to zero, with 5,010 now at registration. In the cheering case they went from 3,624 to zero, with 576 at registration.

Use 28 measured trials per pose and version after four warmups, alternating order. The table gives milliseconds across both poses. Setup and first view are timed separately. The combined column uses each trial's total.

| Version | Setup median | First view median | First view p95 | Combined median | Combined p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous | 0.046 | 5.792 | 16.814 | 5.826 | 16.986 |
| Updated | 1.019 | 1.929 | 3.648 | 3.097 | 6.737 |

A second replay moved the camera for 600 frames per pose, varying stand size, position, yaw and colour. The visible buffers matched for all 488,030 submitted instances. The number of pending pose and colour updates went from 36,504 to 33,690. Their ranges totalled 18,817,752 and 16,125,460 bytes respectively. These are CPU measurements of requested updates. The graphics driver may transfer a different amount. Median cumulative processing time for the 600 frames across eight runs went from 60.4 to 65.2 ms. The reduced upload volume has a CPU cost of about 0.008 ms per frame in this replay.

### Combined game test

Use the previous build with rider culling and the updated build with shared spectator lists. For both, keep the full game, TV overlay and race audio with unchanged crowds, 39 opponents and one player, Ultra, full effects, 4096² sun shadows and 1920 × 1080 scene and output. Use the same race seed in a private 60 Hz session on Intel HD Graphics 620. Launch each run after three package readings at or below 65.5 °C. These readings cover the processor and integrated GPU together. The counter gives a lower bound for the increase in package throttling during each timed section.

Mende starts at 2,580 m at 360 W in rider view. Monte Zoncolan starts at 1,940 m at 323 W with automatic TV cameras. Each interval measures consecutive canvas submissions. The 30 FPS target is 33.3 ms. Pool only intervals within individual runs when comparing the two builds.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Throttle count Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 16.5 | 29.08 | 41.7 | 4 | 99.1 | 86 | 1 |
| Mende / Previous 2 | 16.6 | 29.17 | 40.4 | 1 | 52.5 | 93 | 9 |
| Mende / New 1 | 16.6 | 29.73 | 42.4 | 3 | 59.6 | 90 | 2 |
| Mende / New 2 | 16.6 | 29.63 | 42.5 | 1 | 72.9 | 89 | 10 |
| Zoncolan / Previous 1 | 60.0 | 29.15 | 40.6 | 3 | 71.5 | 94 | 18 |
| Zoncolan / Previous 2 | 60.0 | 29.42 | 40.7 | 4 | 63.8 | 93 | 68 |
| Zoncolan / New 1 | 60.0 | 29.33 | 41.1 | 3 | 53.2 | 92 | 32 |
| Zoncolan / New 2 | 60.0 | 26.33 | 51.6 | 79 | 261.6 | 93 | 46 |
| Zoncolan / Retest | 60.0 | 29.44 | 41.4 | 4 | 58.6 | 87 | 0 |

For the first crowd, select the frame with the most preparation work within 0.35 m of 2,606.85 m. For the village, take the longest interval within 4 m of 2,700 m. Render time here is the elapsed portion after the scene has been updated and before preparation ends. It includes any driver waits.

| Mende | First crowd m | Preparation ms | Render phase ms | Frame interval ms | Village peak ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous 1 | 2606.91 | 96.4 | 91.6 | 99.1 | 59.1 |
| Previous 2 | 2606.79 | 22.8 | 21.3 | 38.3 | 52.5 |
| New 1 | 2607.18 | 23.2 | 18.9 | 37.0 | 59.6 |
| New 2 | 2606.74 | 21.1 | 18.2 | 23.7 | 47.2 |

In all five new timed rides, both crowd models were prepared before timing began. The first Mende stand appeared at 2,606.72 m and 2,606.74 m in the two runs. Those exact frames took 11.8 and 21.1 ms to prepare, with 211 calls and 1,247,813 triangles apiece. The windows above include neighbouring frames. Over both rides Mende averaged 29.68 FPS, previously 29.13. Its worst gap fell from 99.1 to 72.9 ms, while its pooled p95 rose from 41.2 to 42.5 ms. The latter gap of 72.9 ms occurred at 2,679.6 m. The race simulation took 1.1 ms and the render phase took 43.7 ms.

Zoncolan still has an unresolved problem under sustained load. The first minute ran at 29.33 FPS. The second started at 29.56 FPS for 35 seconds, dropped to 8.54 FPS for the next nine seconds and recovered to 29.32 FPS for the remainder. Seventeen consecutive samples from 35.2 to 43.6 seconds showed about 400 MHz on all four logical CPU readings and 300 MHz on the integrated GPU. AC power remained connected. The throttle counter was unchanged during the dip. The data does not establish whether heat, power management or another limit caused it.

After an additional 122 seconds of rest, a third run started at 55 °C and averaged 29.44 FPS, with a peak sampled temperature of 87 °C and no recorded increase in the package throttle counter. The same nine seconds averaged 29.47 FPS. Across all three complete runs, including the drop, Zoncolan averaged 28.37 FPS. Keep the 30 FPS target. A sustained lock remains unverified.

## Foliage on steep roads and live TV graphics

### Canopy paint

A flat projection stretches the colour of the leaves on the sides of round crowns. At mesh construction, two passes move the existing brush coordinates on pinched triangles and limit growth along shared edges. A grove reuses the result for all placements. Authored sprays keep their own coordinates. There is no new vertex, shader pass or texture lookup.

For 35 models, restrict the comparison to nondegenerate triangles with three leaf corners. Express each triangle in a local orthonormal basis and measure the two singular values of the map from surface coordinates to paint coordinates. Weight by 3D area, counting each model once. The result describes the model library. The visible proportion varies by camera and species.

| Across 10,156 leaf triangles | Previous | Updated |
| --- | ---: | ---: |
| Stretch above 4∶1 | 22.32% | 0.84% |
| Stretch above 2∶1 | 51.72% | 33.64% |
| Maximum density above 0.9 per metre | 0.00% | 0.39% |
| Painting all 35 meshes, median | 2.48 ms | 4.19 ms |

Each model improved on the 4∶1 measure. Positions, indices, normals, vertex pigments, masks and bark coordinates matched. Very small patches became denser. Measure paint time in Node on fresh copies of the same geometries, excluding the copies themselves, in alternating order with eight warmups and 31 measurements per version. This is setup work.

### TV director

Before the foot of a short climb the lead group sometimes appeared to stand still at the left of the chart. Give the run-in a separate cached trace for up to 5 km, then switch to the climb profile at the foot. The highlighted section follows the grading interval for up to 250 m and ends at the scoring line. The countdown uses the viewer’s decimal separator.

Check the sprint and summit components at 1,240 m and 43.2 m remaining in French, English and Spanish at five viewport sizes, from 320 × 640 to 1920 × 1080. All 60 cases fit. In Chromium with GPU disabled, alternate nine batches of 360 synchronous updates of a sprint card and a live grade. The median time per update changed from 0.148 to 0.114 ms after reusing number formatters and the profile outline. This excludes browser painting. The saving is small relative to a 33.3 ms game frame.

### Combined game test

Full-screen Chromium on Intel HD Graphics 620. Use 1920 × 1080 for both scene and output, Ultra, full effects, 4096² shadows, race audio, all 39 opponents and unchanged spectators. Start each session after three package readings at or below 65.5 °C. These readings cover the processor and integrated GPU together. The previous session includes the clock drop on Zoncolan and its cooled retest.

Mende starts at 2,580 m at 360 W in rider view with the TV overlay. Zoncolan starts at 1,940 m at 323 W with automatic TV cameras. Keep the 30 FPS target. Count consecutive game submissions to the canvas within each ride. The physical panel’s scanout is unmeasured.

| Run | Seconds | FPS | p95 ms | Gaps over 50 ms | Worst ms | Peak °C | Minimum package throttle count increase |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 16.6 | 29.73 | 42.4 | 3 | 59.6 | 90 | 2 |
| Mende / Previous 2 | 16.6 | 29.63 | 42.5 | 1 | 72.9 | 89 | 10 |
| Mende / Previous control | 16.6 | 29.68 | 41.8 | 1 | 54.1 | 87 | 0 |
| Mende / New 1 | 16.6 | 28.08 | 42.3 | 6 | 330.2 | 85 | 0 |
| Mende / New 2 | 16.6 | 29.77 | 42.6 | 0 | 46.8 | 90 | 6 |
| Zoncolan / Previous 1 | 60.0 | 29.33 | 41.1 | 3 | 53.2 | 92 | 32 |
| Zoncolan / Previous 2 | 60.0 | 26.33 | 51.6 | 79 | 261.6 | 93 | 46 |
| Zoncolan / Previous retest | 60.0 | 29.44 | 41.4 | 4 | 58.6 | 87 | 0 |
| Zoncolan / New 1 | 59.9 | 27.91 | 41.9 | 24 | 347.0 | 89 | 0 |
| Zoncolan / New 2 | 60.0 | 29.61 | 42.0 | 2 | 75.3 | 89 | 0 |

| Pooled by route | FPS | p95 ms | Over 50 ms / intervals |
| --- | ---: | ---: | ---: |
| Mende / Previous | 29.68 | 42.2 | 5 / 1477 |
| Mende / New | 28.92 | 42.5 | 6 / 958 |
| Zoncolan / Previous | 28.37 | 41.9 | 86 / 5105 |
| Zoncolan / New | 28.76 | 42.0 | 26 / 3448 |

In the first updated Mende and Zoncolan rides, four and fifteen intervals respectively exceeded 100 ms. In all 19 cases the scene was ready between 110.6 and 323.6 ms before the canvas submission. The longest interval between browser animation callbacks within each gap ranged from 104.8 to 334.3 ms. Nearby samples put the GPU clock between 1000 and 1050 MHz. This differs from the previous Zoncolan incident, where the GPU fell to 300 MHz and frame preparation slowed down. These two runs had no measured package throttle count increase. Neither fact establishes the cause of the delay.

The control used the previous build in the same full-screen harness. On Mende it reached 29.68 FPS with a peak gap of 54.1 ms. The updated build then reached 29.77 FPS with a peak gap of 46.8 ms. The 95th percentile rose from 41.8 to 42.6 ms. Both updated measurements count toward the pooled result.

After about 130 seconds of rest, the Zoncolan repeat started at 54 °C. It averaged 29.61 FPS. Both intervals over 50 ms involved slower preparation. The 75.3 ms peak at 1,984.26 m included 61.6 ms preparing the scene. The 59.5 ms interval at 2,074.36 m included 36.8 ms preparing it. The two early runs and both repeats are included, with no gaps trimmed. An interrupted launch on Mende produced no completed sample and was rerun.

The first two runs showed long waits for a new browser callback. The repeats improved, but the control and repeats alone do not prove a sustained 30 FPS lock or a benefit caused by cooling. In particular, Mende’s pooled average fell from 29.68 to 28.92 FPS. Separate the wait for the next callback from the time spent drawing when diagnosing another stall. Increasing preparation lead time would not have fixed the 19 frames already waiting for presentation.

The visual check used 17 matched rider-camera pairs across Mende, Monte Zoncolan and Col du Portet, with matching distances, camera matrices and fields of view. The foliage change is most visible on the shaded umbrella pines near Mende’s summit. Five views at 22 cm intervals through the village showed no obvious abrupt change in the leaf pattern. This short sequence cannot rule out shimmer elsewhere.

## Keep the rider moving regularly between refreshes

### Which clock matters

At 30 FPS a step takes 33.3 ms. Measure three intervals separately. Rider motion follows the time between simulation starts. The game sends the final pass to the canvas once per submitted picture. Chrome’s compositor can also show changes to the interface. A browser refresh on its own does not establish that the rider moved or a picture changed.

The general `ride:perf` runner now requests a submission counter with `w3dmeasure=1` on scenic routes. Streamed real roads already have the counter. Earlier versions fell back to counting every animation callback when the counter was absent. The runner now rejects missing counters and reports skipped refreshes. In a CPU replay of 26 recorded sequences, 55,325 callbacks after initialization produced 27,698 counted intervals and 27,627 skips. A separate missing-counter test failed as expected. The full race traces below already use the submission hook.

### Timing the next preparation

Changing only the limiter’s tolerance made the tail worse in callback replays. The new schedule uses the last actual draw start plus one 30 Hz period. On each step, correct a quarter of the difference from a point 17 ms before the next presentation deadline. The original upper bound on the wait still reserves extra time after a slow scene. Leave at least 5 ms after submitting before beginning another scene. If a browser callback beats the timer, the original synchronous path cancels it. Only one prepared picture can be pending. This applies to integrated graphics on Ultra with full effects on scenic courses and open worlds.

A replay using measured preparation costs and estimating the dispatch delay of callbacks that overlapped the work was useful for selecting candidates. It cannot predict how a browser will schedule a changed GPU workload. A pilot aiming 20 ms ahead with a minimum 1 ms wait brought 84.5% of Mende’s motion intervals into the 30–37 ms band but ran at 29.21 FPS. Mean time from starting the scene to submitting it rose to 27.2 ms. The revised schedule reduced that delay to 23.4 ms.

### Two matched race comparisons

Full-screen Chromium in a private 60 Hz Wayland session on the laptop’s Intel HD Graphics 620. Use scene and output at 1920 × 1080, Ultra, full effects, 4096² sun shadows, audio, 39 opponents and one player. The graphics paths and spectator counts are unchanged. Start after three processor package readings at or below 65.5 °C. Rest at least two minutes after the preceding ride before each full minute on Monte Zoncolan.

Mende starts at 2,580 m at 360 W in rider view with the TV overlay for 16.6 seconds. Zoncolan starts at 1,940 m at 323 W with automatic camera cuts for 60 seconds. Mende ran the previous build first. Zoncolan ran the update first. Use nearest-rank percentiles. Count intervals only within rides, without trimming long gaps.

| Ride | Game FPS | Motion 30–37 ms | Motion p95 ms | Canvas 30–37 ms | Canvas p95 ms | Canvas over 50 ms | Worst ms | Mean start to submission ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende / Previous 1 | 29.69 | 68.6% | 41.1 | 54.0% | 42.0 | 1 / 493 | 56.1 | 22.4 |
| Mende / New 1 | 29.56 | 83.6% | 37.3 | 62.6% | 40.8 | 0 / 489 | 49.2 | 23.4 |
| Zoncolan / Previous 1 | 29.34 | 69.6% | 40.9 | 59.3% | 41.2 | 4 / 1758 | 69.1 | 24.1 |
| Zoncolan / New 1 | 29.34 | 83.7% | 37.8 | 64.2% | 40.3 | 2 / 1759 | 123.8 | 24.4 |
| Previous | 29.41 | 69.4% | 41.0 | 58.2% | 41.3 | 5 / 2251 | 69.1 | 23.7 |
| New | 29.39 | 83.7% | 37.7 | 63.9% | 40.5 | 2 / 2248 | 123.8 | 24.2 |

Across the paired runs, the share of rider updates in the target range rose from 69.4% to 83.7%. Chrome’s p95 interval went from 41.45 to 40.68 ms. Average game FPS changed from 29.41 to 29.39. Mean time from starting a frame to submitting it rose by about half a millisecond. These short tests show smoother motion at roughly the same throughput. A sustained 30 FPS lock is still unproven.

The updated Zoncolan run had fewer long intervals, but its worst gap increased to 123.8 ms. At 2,061.26 m, preparation began 15.6 ms after the previous submission and lasted 12.1 ms. The scene then waited 96.1 ms. The Chrome trace included a 107.1 ms gap between frame timer events, 114.5 ms between frame decisions and 125.5 ms between displayed frames. The package throttle counter did not increase during that minute. Samples near the event went from 1050 MHz to 300 MHz on the GPU. At two samples per second these cannot resolve the order of events. No long task was recorded on the page during the interval. The root cause remains open.

### Alpine free ride

Run the general tool on the laptop in a private Wayland display. The initial headless attempt timed out before the scene loaded. The new `--headed` option starts regular Chromium. The `--full` option requests full post effects, independently of `--detail ultra`. The report records both settings. A separate 12-second check with effects disabled recorded 29.8 FPS. Keep that check outside the full-effects comparisons.

The general tool’s 16-second Ultra test at 1920 × 1080 with full effects observed 422 new-frame intervals and 418 skipped refreshes. It averaged 26.3 FPS with a 41.1 ms p95, nine stalls above 100 ms and a 279.5 ms worst gap. It missed both the FPS and p95 targets. Its fixed 720p baseline warning is expected for a 1080p run.

For a separate comparison, instrument completed submissions on the same Alpine loop starting at 380 m, with a 30 FPS target, morning light, full effects and the same scene and output dimensions in a verified full-screen window. The release test build also recorded the browser’s frame events. The four samples below are in test order. All use the internal timing observer. The optional counter is the one read by the general tool.

| Scheduler | Optional counter | Game FPS | Motion 30–37 ms | Motion p95 ms | Canvas p95 ms | Worst ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Updated | On | 27.13 | 80.4% | 38.9 | 43.1 | 274.2 |
| Previous | Off | 29.56 | 74.5% | 40.0 | 41.6 | 51.9 |
| Updated repeat | On | 29.70 | 80.7% | 38.6 | 41.6 | 53.7 |
| Updated repeat | Off | 29.75 | 79.3% | 38.1 | 40.5 | 58.5 |

The optional counter advanced by 451 and 493 respectively, matching every recorded submission in each run where it was enabled. In the first run all seven gaps over 100 ms included a long wait after preparation, and the browser’s own frame signal also paused seven times. Neither repeat reproduced that pattern. The faster repeats cannot establish why those longer pauses occurred. Keep the 30 FPS target and treat the Alpine stalls as unresolved.

## Clip the horizon from the camera that draws it

A painted horizon follows the camera. Testing the whole mesh against a world-space bounding sphere kept all 360 degrees in the draw. Section bounds now enclose every point on the lower slopes as well as the crest, in roughly eight-degree spans. On each pass, transform the current camera frustum into the local frame of the moving backdrop. Repack the affected index spans only when a section enters, exits or shifts. Preserve the triangle order at the azimuth seam and between overlapping layers. Opaque land and houses write depth before the horizon, and the sky follows.

The CPU replay used 32 camera orientations and elevations for each of 46 landscape definitions with painted horizons. For each rejected triangle it checked all three vertices against the six world-space frustum planes. Every rejected triangle was outside at least one plane. The replay retained 5,196,768 of 21,784,192 triangles and skipped 76.1% of the horizon work measured by triangle count. This covers the backdrop alone. The extra culling step across the camera pans took about 5 microseconds at the median and 10 at p95. The test works from the kit definitions, before any per-world adjustments in a live ride.

A separate CPU replay exercised the moving roadside window. The full list is checked on a 160 m move or a flower repaint. The shortlisted groups use the same metre thresholds and continuous tree fades on every draw. At a Paris junction both laps still participate. Tests over 25,000 positions on each of three synthetic stages included forward moves, reversals and distant seeks. All 26.8 million visibility decisions matched a full scan. In a separate five-pass microbenchmark the median savings for 18 to 78 sectors were under two microseconds per update. Keep this result in perspective when looking at game frame times.

### The two glacial ridges

The Alpine world and the standalone Galibier course now share the indexed stage relief builder. A glacier curves between two buttresses on the valley side. The distant divide has its own wider snow cap. The footprints for ground sampling are unchanged. Existing Tour and Giro summit profiles retain their original control points. The near mesh uses 2,613 vertices for 2,688 triangles and the divide uses 448 for 576. The earlier expanded meshes used 8,256 and 1,824 vertices for 2,752 and 608 triangles. Changes of season update the colours in place.

### Laptop comparison

We tested the Intel HD Graphics 620 in a private 60 Hz Wayland session. Full-screen Chromium ran the Ultra preset at 1920 × 1080 for both the scene and output with full post effects, audio and 4096² sun shadows. The 30 FPS limiter and complete roadside crowds stayed on. Each test waited for three CPU package readings at or below 65.5 °C. Each minute-long run also had a two-minute rest before launch. The processor and GPU share a package. The frame counter measures submissions of the final image. The time between these calls includes browser scheduling. Physical panel scanout is unmeasured.

The Alpine loop uses the rider camera in morning light at 200 W, starting at 380 m. Mende uses the TV overlay in rider view from 2,580 m at 360 W. Monte Zoncolan uses automatic TV camera changes from 1,940 m at 323 W. The two races have 39 opponents and one player. The first two samples last 16.6 seconds each. The Zoncolan sample lasts 60 seconds. The instrumented builds used the same race and camera seeds. We kept all gaps and computed p95 with nearest rank.

| Ride | Frames timed | FPS | Canvas p95 (ms) | Worst (ms) | Over 50 ms | Motion p95 (ms) | Prep p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Alps • Previous | 441 | 26.63 | 43.4 | 309.5 | 11 | 41.2 | 19.9 |
| Alps • Updated | 489 | 29.47 | 41.8 | 48.0 | 0 | 38.5 | 17.9 |
| Mende • Previous | 494 | 29.84 | 41.2 | 49.7 | 0 | 37.2 | 24.4 |
| Mende • Updated | 492 | 29.71 | 41.0 | 66.4 | 2 | 37.4 | 22.8 |
| Zoncolan • Previous | 1769 | 29.5 | 41.0 | 66.9 | 1 | 37.8 | 19.6 |
| Zoncolan • Updated | 1768 | 29.49 | 40.7 | 62.5 | 5 | 37.7 | 20.3 |

### Reading the results

A steady 30 FPS gives us 33.3 ms per frame. A good mean can still hide a large delay. The motion column measures the interval between starts of consecutive frames. Prep measures the time from the start of a frame until the game has prepared the scene. The rest of the canvas interval includes the delay before preparation starts, graphics work and browser scheduling. These timestamps cannot isolate time spent on the GPU.

* **Alpine loop** — The previous run had eight gaps over 100 ms. Of the 309.5 ms worst gap, 4.2 ms went into preparation and 290.1 ms elapsed after preparation. In the updated run the longest gap was 48 ms. Earlier repeats on the old build also had smooth runs, so we need repeated samples to attribute this difference to the changes.
* **Mende** — Preparation at p95 fell from 24.4 to 22.8 ms. The two delays above 50 ms in the updated run were 50.2 and 66.4 ms. In the latter, the game spent 32.7 ms waiting to start the next frame and 33.4 ms preparing it. The average changed by less than half a percent.
* **Monte Zoncolan** — The two runs reached similar averages. The worst gap fell from 66.9 to 62.5 ms, while the count over 50 ms rose from one to five. Both worst frames occurred during the first motorcycle shot. They came 6.2 and 1.3 seconds into the shot at different distances. In the updated run the 62.5 ms interval included 9 ms of scene updates and 47 ms between the end of those updates and the completion of render preparation. The preceding frame used the same 232 draw calls and slightly more triangles yet took only 35.8 ms overall. A camera switch or high triangle count alone does not explain the spike.
* **Temperature** — The two Zoncolan runs started at 53 °C on the previous build and 54 °C on the update. Sampled package temperatures peaked at 88 and 90 °C. The package throttle counter increased twice during the updated minute, around 45.6 and 50.6 seconds in. All five long intervals occurred within the first 36 seconds. These are package readings. We do not have a separate GPU temperature.

These are single paired rides. At 1080p Ultra the two races remain close to the 30 FPS cap, with occasional missed frames. The lower backdrop triangle count has a small effect on the total scene. To investigate the remaining spikes, repeat the motorcycle shot with a trace that separates browser scheduling, scene traversal, command submission and waiting on the driver.

### Checking the images

The photo comparisons use the paused rider camera with reduced motion, separately from the moving tests. Five pairs of 1920 × 1080 captures match position, lens, light and season. Look for the near glacier from 516 m, the wider divide at 4.720 km and the side view across the valley at 7.915 km. The winter view returns to 516 m.

To check horizon clipping separately from the artwork, the test redrew the original 7,200-triangle ring over the updated scene with the same depth test, then compared the half-float colour buffers. At the near glacier in summer and winter and across the valley in evening light, zero pixels changed. The new summit shapes and rock faces intentionally differ in the before and after shots.

The TV overlay uses compact weather and companion controls. The layout check covered both connection states in three languages across eight widths from 320 to 1920 pixels. In the live Mende session we also opened the weather sheet and closed it with Escape.

## Share equipment across the peloton

### Locating the stalls

Instrumented Chromium on the Intel HD 620 measured scene preparation separately from submission to the canvas. For diagnosis only, wrap the sun pass and count calls to the renderer and WebGL buffer, texture and drawing functions. These hooks, readbacks and the extra riders for image comparisons stay out of timed builds.

On Mende the median times for building the render list, rendering shadows, drawing the colour scene and running the subsequent passes were 2.6, 2.1, 4.6 and 0.4 ms respectively. The colour phase peaked at 43.5 ms. On Zoncolan it peaked at 19.5 ms. In both tests the slow frames involved different objects. A slow call drawing a supporter sign could include driver waits or a thread being descheduled. It gives little reason to simplify the sign.

Mende had six gaps over 100 ms in the diagnostic sample. In each, a complete scene waited between 164 and 265 ms after preparation. The browser's animation callbacks also stopped arriving at their usual cadence. Time spent making the 3D scene alone cannot explain this. The combined cost of building and drawing the rider meshes is a separate target that we can reduce.

### Shared parts and separate views

Each jersey design used to require separate draw calls for every piece of equipment. Share rigid parts of identical builds across the near riders. Keep the finish on the frame and helmet independent, so a custom colour on one piece still allows pooling the others. The player, torsos, sleeves, champion stripes, bibs and time trial frames stay separate. Per-instance team dyes use their own layout. A warmup can join a group that is already visible. Only its first owner resets and disposes that group.

For each camera and the directional sun, scan the current poses backwards from the last slot. Draw through the last sphere that intersects this view, with local clearance for the ink shell. Restore the complete count immediately after each draw. The same matrices and numbers stay in the same slots. The single sun's frustum identifies the depth pass. Rendering without that frustum retains whole-batch culling.

A replay used 40 racers on a straight road for 600 frames per case. It changed spacing, ordering, posture and bikes, and tested chase, reverse, motorcycle, aerial and sun views. Compare the multiset of indexed geometry, surface type, ink width, shadow flags, transforms and instance colours. The comparison covered 1,000,722 part instances. The jersey atlas was disabled in this CPU replay. The full browser tests use the in-game atlas.

| Field | Draws before | Draws after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| Standard, high detail | 62,142 | 62,142 | 576,685,016 | 552,914,588 |
| Mixed kits, high detail | 437,143 | 239,240 | 501,021,130 | 543,288,854 |
| Mixed kits, lower detail | 437,145 | 239,240 | 397,343,510 | 432,669,182 |

The deliberately mixed field included multiple champion designs at the same time. It reduced the high-detail draw count by 45.3% but submitted 8.4% more triangles. A hidden rider in the middle can remain in a visible batch. The standard pack skipped 4.1% of its triangles with the same draw count. These figures describe rider meshes across five views. They do not predict the frame rate.

### Near the trees

Fir, spruce and larch sprays have short hanging shoots along the outer edges of the existing boughs. Each root follows the edge in three dimensions and inherits the adjacent paint coordinates. The new triangles use the existing nearby tree draw, wind, seasonal tint and distance fade. No additional pass, texture or distant geometry is needed. The vegetation tests check edge attachments, matching paint coordinates, unit normals and clearance above ground.

### Timed rides

Full-screen Chromium in a private 60 Hz Wayland session on the laptop, Ultra at 1920 × 1080 inside and out. Keep the 30 FPS cap, 4096² sun shadows, effects, full crowds and sound. Each run waits for three processor package readings at or below 65.5 °C. Both minute-long sessions have at least two minutes between rides beforehand. The previous figures are the immediately preceding build's recorded runs on this laptop. The revised runs use the same scripted inputs and measurements. Single passes are sensitive to background load and temperature.

The Alpine loop uses the rider camera at 200 W from 380 m. Mende uses the TV overlay and rider camera from 2,580 m at 360 W. Both samples last 16.6 seconds. On Monte Zoncolan, run the automatic TV director for 60 seconds from 1,940 m at 323 W. Each race has a full field of 40. Count intervals between actual game submissions to the canvas and retain every delay. Motion measures the interval between consecutive simulation starts. Prep runs from that start to the prepared frame. P95 uses nearest rank. Hardware scanout is unmeasured.

| Ride | Frames timed | FPS | Canvas p95 (ms) | Worst (ms) | Over 50 ms | Motion p95 (ms) | Prep p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Alps • Previous | 489 | 29.47 | 41.8 | 48.0 | 0 | 38.5 | 17.9 |
| Alps • Updated | 490 | 29.52 | 41.3 | 70.0 | 2 | 38.4 | 16.7 |
| Mende • Previous | 492 | 29.71 | 41.0 | 66.4 | 2 | 37.4 | 22.8 |
| Mende • Updated | 492 | 29.67 | 41.4 | 55.6 | 1 | 38.2 | 23.4 |
| Zoncolan • Previous | 1768 | 29.49 | 40.7 | 62.5 | 5 | 37.7 | 20.3 |
| Zoncolan • Updated | 1760 | 29.36 | 40.6 | 68.8 | 3 | 37.9 | 19.7 |

### Interpreting the runs

* **Mende** — One interval exceeded 50 ms, compared with two previously. The longest interval was 55.6 ms near 2,652 m. The game used 6.7 ms to update the scene and 33.0 ms in the rendering phase. Average draw calls changed from about 228 to 222. Both p95 and average FPS changed slightly for the worse.
* **Alps** — Average FPS and p95 improved slightly, but the updated sample included two hitches. At 435 m, 42.8 ms went into preparing the frame. At 486 m preparation took only 7.6 ms, then the frame waited 50.1 ms before submission. The timing data cannot assign either cause to the new tree geometry.
* **Monte Zoncolan** — The first motorcycle shot contained all three gaps over 50 ms. At 1,983 m the render phase took 40.9 ms. At 2,010 m the longest frame included 23.0 ms of updates and 29.2 ms in the render phase. The last motorcycle shot held all intervals under 44 ms. Across the minute, p95 preparation fell from 20.3 to 19.7 ms and the mean scene triangle count fell from about 808,100 to 787,800. Mean FPS fell from 29.49 to 29.36, even with fewer triangles.

The updated Zoncolan session started with a package reading of 61 °C, compared with 54 °C for the previous sample. Both peaked at 90 °C in half-second samples. The package throttle counter rose by ten during the updated minute, versus two before. The first detected increase came around 18.7 s, after the first two hitches, with no nearby increase at the last one at 22.7 s. The separate GPU temperature was unavailable. The measurements do not identify a sole cause.

The target is 33.3 ms per frame. The three averages remain near 30 FPS with occasional hitches. The two race runs had four gaps over 50 ms combined, previously seven. Both races had slightly lower average FPS, and the Alpine loop had two additional hitches. These results call for repeated measurements under similar sustained load before claiming a frame-rate improvement.

### Comparing riders in the same picture

Build the two rider sets from the same streamed positions and animation inputs in a diagnostic version of the game. One uses independent kits and whole-batch visibility. The other shares rigid equipment and trims the end of each batch. Render each into the same 1920 × 1080 half-float scene with its own sun pass before postprocessing. Keep the rest of the world, camera, crowd and light fixed. Compare all four channels. Count every differing pixel, then count the ones with an absolute channel difference above 0.003. Readbacks stall the renderer, so this version supplies no timing results.

The tables count rider draws and triangles for camera and sun together. Totals vary with the opponents near the player. A timing run can produce a slightly different formation at the same distance.

| Ride | Camera | Distance (m) | Draws before | Triangles before | Draws after | Triangles after | Changed pixels | Over 0.003 | Peak change |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende | Rider | 2609.4 | 98 | 298304 | 98 | 293038 | 0 | 0 | 0 |
| Mende | Rider | 2682.1 | 95 | 297944 | 95 | 277640 | 0 | 0 | 0 |
| Zoncolan | Helicopter | 1956.1 | 103 | 298664 | 103 | 298664 | 311 | 0 | 0.000488 |
| Zoncolan | Motorcycle | 1986.3 | 96 | 297048 | 96 | 281640 | 0 | 0 | 0 |
| Zoncolan | Motorcycle | 1999.9 | 61 | 225788 | 61 | 206754 | 0 | 0 | 0 |
| Zoncolan | Helicopter | 2023.0 | 55 | 297944 | 55 | 275010 | 0 | 0 | 0 |
| Zoncolan | Drone | 2040.3 | 47 | 263856 | 47 | 237558 | 0 | 0 | 0 |

All seven comparisons preserved the number of rider draws. Six matched exactly. In the first helicopter view, 311 of 2,073,600 pixels differed by at most 0.000489 in any channel. The biggest change in rider workload came in the drone view, with 26,298 fewer triangles. A smaller draw count requires nearby riders in different kits to share matching equipment. These seven pictures show the effect of shortening visible batches.

### Matching the Alpine views

The separate landscape comparison uses five paused rider-camera pairs with reduced motion at identical positions and lens settings. It includes both summer and winter at 516 m. The overhanging fir shoots added 3,406 triangles in that view, 3,956 on the divide, 3,668 across the valley and 622 at the bridge, with no change in draw calls.

## Reuse the unchanged part of a roadside stand

### Spectators in motion

The clapping mesh now has one continuous section through the elbow. Both parts of the arm turn around a common axis. At the bend, use the bisector of the directions to each adjacent ring and give both segments equal weight when computing the lighting normals. Mirror the triangle diagonal too. Using the same diagonal on both elbows put a crease in the left arm. The wrist radius is 37 mm so the palms just touch at the most closed pose.

A nearby clapping spectator now uses 1,208 vertices, down from 1,244, including the new gathered hair. The middle model uses 257 distinct lit vertices instead of 281, and the far one uses 162 instead of 180. The sun sees 184 unique corners instead of 192. The waving model retains its full geometry. Clapping height, skin, kit and cap choices sample different directions across the verge. When the rider passes, some spectators reach forward from a resting position. Only a free arm can do that. The sign and bell grip uses the same raised arm as before.

### Frame preparation

A shared camera draw may combine several consecutive stands. Each write now identifies the first affected spectator. Keep the cached inverse transforms up to the start of the affected 16-person run, then rebuild the remaining bounds. A missing version change report forces a complete rebuild. The camera still checks each candidate every frame. When building the nearby index, widen the camera sector by the full range of the head turn and account for the offset of the neck. Discard faces only when they face away throughout the entire sector and motion.

In a CPU replay of 515 frames with 640 people, both builds selected identical visible instances, colours and matrices in each camera group. Centre updates fell from 274,560 to 134,320. In separate tests, vary one position per frame at the indicated offset. Alternate builds in batches of 90 frames, skip three warm-up batches and use the median of the remaining eleven. This measures only the visibility and packing work in Node.

| First changed slot | Positions rebuilt before | After | Before (ms) | After (ms) |
| --- | ---: | ---: | ---: | ---: |
| 608 | 640 | 32 | 0.1535 | 0.0703 |
| 320 | 640 | 320 | 0.1582 | 0.1197 |
| 0 | 640 | 640 | 0.1620 | 0.1657 |
| No change | 0 | 0 | 0.0434 | 0.0450 |

Only partial changes showed a clear saving. Changes at the front of a page and unchanged frames were slightly slower in this sample.

### Laptop runs

Use the same 30 FPS cap, Ultra scene and output at 1920 × 1080, 4096² sun shadows, effects, full crowds and sound in a private 60 Hz session on Intel HD Graphics 620. The starts require three processor package readings at or below 65.5 °C. There is no separate GPU temperature reading. The prior runs are the recorded tests of the immediately preceding build on this laptop.

The Alpine loop uses the rider camera at 200 W from 380 m. Mende uses the TV overlay and rider camera from 2,580 m at 360 W. Each lasts 16.6 seconds. On Monte Zoncolan, run the automatic TV director for 60 seconds from 1,940 m at 323 W. Both races have 39 opponents. The table counts intervals between successive game submissions to the canvas. Motion measures successive simulation starts and preparation measures the time from the simulation start until the frame is ready. Hardware scanout is unmeasured.

| Ride | Intervals | FPS | Canvas p95 (ms) | Worst (ms) | Over 50 ms | Motion p95 (ms) | Prep p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Alps • Previous | 490 | 29.52 | 41.3 | 70.0 | 2 | 38.4 | 16.7 |
| Alps • Updated | 486 | 29.31 | 41.5 | 55.5 | 2 | 38.8 | 18.3 |
| Mende • Previous | 492 | 29.67 | 41.4 | 55.6 | 1 | 38.2 | 23.4 |
| Mende • Updated | 489 | 29.5 | 40.8 | 50.0 | 0 | 37.5 | 22.1 |
| Zoncolan • Previous | 1760 | 29.36 | 40.6 | 68.8 | 3 | 37.9 | 19.7 |
| Zoncolan • Updated | 1752 | 29.2 | 40.1 | 66.6 | 4 | 38.2 | 19.5 |

### Interpreting the samples

* **Mende** — The share of intervals in the 30 to 37 ms range rose from 58.1% to 65.0%. The slowest frame came at 2,646 m and included 7.0 ms of updates and 29.3 ms in the render phase. Average FPS slipped by 0.17. Neither timed sample recorded a package throttle increment.
* **Alpine loop** — Both runs had two gaps over 50 ms. At 484.5 m, preparation took 14.1 ms. The frame then waited 30.3 ms before submission. At 485.9 m in the previous run, preparation took 7.6 ms and the wait was 50.1 ms. The scene used 112 calls and 404,346 triangles both times, unchanged from each preceding frame. There is no landmark photo trigger in this section of the valley. Both events were also about 11.6 seconds into the sample, so the two traces alone cannot distinguish a location effect from one based on elapsed time. The later gap at 523 m in the updated run included 42.2 ms of preparation.
* **Monte Zoncolan** — One motorcycle interval, one helicopter interval and two drone intervals exceeded 50 ms. The longest came 1.65 seconds into the first motorcycle shot, at 1,985.8 m. The preceding frame and the slow one submitted the same 184 draws and 711,545 triangles. Simulation took 0.9 ms of the 9.7 ms update. The render phase took 38.8 ms, including possible waits on the driver and scheduling. There was also a 53.3 ms interval near this spot in the earlier run. The updated minute spent 67.0% of its intervals in the 30 to 37 ms range, up from 64.0%. The final two shots each stayed below 49 ms.

The updated runs started after package readings of 65 °C on the Alpine loop, 57 °C on Mende and 53 °C on Zoncolan. Their peak half-second readings within the timed windows were 87, 86 and 87 °C respectively. No package throttle increments were detected during those windows. The counter did increase outside the measurement windows, including just after Mende. These readings cannot establish the cause of the timing changes.

Pooling the three runs, the share of submission intervals between 30 and 37 ms rose from 61.9% to 64.8% and the p95 changed from 40.8 to 40.6 ms. Both builds had six intervals over 50 ms. The mean rate slipped from 29.44 to 29.27 FPS. This is a single sample per scene and build. It shows a saving in crowd geometry and partial CPU updates. It does not show a gain in average FPS or a sustained frame every 33.3 ms.

### Rider-camera checks

The paused Grand Tour review uses the same camera matrix and lens at 17 positions across three stages. Two Mende approaches had no spectators submitted in either version. All 15 other pairs kept the same spectator count and draw calls. Measure the perspective camera's lit crowd draws separately from depth and shadow draws. This counts submitted instances, including occluded spectators. The same person can appear in several pictures. The review uses its own stage preview distances. The live race timing captures are separate runs.

| Stage | Pairs with fans | Instances in either build | Draws in either build | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mende | 5 | 5,300 | 92 | 1,335,537 | 1,324,057 |
| Monte Zoncolan | 5 | 8,175 | 124 | 1,847,815 | 1,831,475 |
| Col du Portet | 5 | 3,069 | 108 | 686,397 | 680,493 |

The revised crowd used 33,724 fewer triangles across these views, a 0.87% reduction. At 2,840 m on Monte Zoncolan both versions submitted 1,713 spectator instances in 25 draws. The triangle count fell from 383,287 to 379,944. These numbers measure crowd geometry only.

An additional offline check reconstructed triangles omitted by the eight near-camera sectors. It varied clap height and spread, tested glasses and bare eyes, changed the mouth opening and swept the head across 49 yaw positions. At both vertical and horizontal limits of each camera sector, at 3 and 40 m of forward distance, all 770,536 nondegenerate facing tests pointed away. The real rider views remain the visual check for surface continuity.

## Prevent a backlog on integrated graphics

### Why one prepared frame can still leave the GPU far behind

The presenter holds just one scene for the next refresh. That bounds the number of pending colour targets. The driver can still be working through commands from many earlier scenes. On the HD Graphics 620, a developer trace of Monte Zoncolan showed nine intervals over 100 ms. Throughout most of each gap, the Chromium GPU thread was asleep in an i915 wait. At one motorcycle angle, a 339.5 ms interval included only about 6 ms of preparation. The GPU thread spent 365.7 ms inside a swap call spanning the gap, including 0.67 ms of CPU time. A wait in that function alone does not establish a driver fault or a timeout.

A separate 18.5 s probe inserted a fence before each preparation flush and counted earlier fences still outstanding. Chromium had yet to report completion of as many as 24 earlier scenes. The oldest outstanding fence was as much as 884 ms old. A browser can report completion late, so this is not a measurement of input latency. In the same window the game browser used approximately 68% of render engine time, with another 31% attributed to the chat application and compositors. The package throttle counter held steady. Cooling alone would miss this case.

### Limit work in flight

On the prepared 30 FPS path for integrated Ultra with full effects, track up to six WebGL 2 fences. With six in flight, poll only the oldest using a zero timeout. If the oldest fence is still pending, defer the next submission briefly, preserving the prepared picture and its presentation deadline. The next eligible refresh still submits the original anti-aliasing pass. This uses the existing flush without a readback, a blocking wait or another render target.

A missing or failed fence disables tracking until the presenter resets. The initial prototype also disabled tracking when a marker took too long to complete. On Mende both a single timeout and a second attempt gave up entirely before measurement started. In the revised implementation, after five nominal 60 Hz refreshes of deferral (83.3 ms), resume submitting pictures while checking the same fence. Only six markers are retained. The renderer can submit more work during this fallback, so six is not a hard limit on driver queue depth. Once a completion arrives the guard automatically becomes active again. Invalidation removes outstanding fences as well as the pending image. The GPU check runs only while riding.

A separate change keeps the selected 30 FPS clock on the paused Ultra race grid. Previously the countdown could submit an uncapped stream of expensive pictures before the rider began moving. Loading, the introductory camera, screenshots and normal pre-race detail selection remain outside this grid condition. Reset the frame clock on pause transitions so the start can draw immediately.

Short exploratory tests with limits of three and five scenes both ran without intervals over 100 ms. The longest gaps measured 86 and 73 ms, but more intervals exceeded 50 ms. Background GPU use also dropped to about 16% in those runs. With the recovery logic and around 31% background use on Mende, four markers gave 25.45 FPS with 72 intervals over 50 ms. Six markers gave 26.86 FPS with 47 such intervals and a worst interval of 69.9 ms. Neither had a gap over 100 ms. Use six as a compromise between queue depth and how much variability the browser can absorb. The following comparisons use the compiled implementation.

### Full game comparison

Test the same 30 FPS Ultra setup on the Intel HD Graphics 620 in fullscreen Chromium on a private 60 Hz Wayland output. Keep 1920 × 1080 scene and output, full effects, 4096² sun shadows and race audio. Both races have 39 opponents and one player. Use race seed 724851 and TV seed 27381 in the local benchmark build. Start Mende at 2,580 m and 360 W in rider view with the television overlay, and Monte Zoncolan at 1,940 m and 323 W with automatic camera changes. The Alpine loop is a solo ride from 380 m. Start after three package readings at or below 65.5 °C.

Measure consecutive final game submissions. The compositor can display an interface update separately or combine submissions. For a measure of how much time is lost to the longest gaps, add up the part of each interval beyond 50 ms. A single 300 ms interval contributes 250 ms and a 52 ms interval contributes 2 ms. Always inspect the 95th percentile and the number of moderate delays alongside this total.

| Scene | FPS | p95 ms | Worst ms | Over 50 ms | Over 100 ms | Total excess over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Alps, Previous | 26.79 | 44.2 | 301.7 | 12 | 9 | 1,442 ms |
| Alps, Updated | 25.80 | 56.5 | 74.9 | 71 | 0 | 418 ms |
| Mende, Previous | 27.19 | 42.3 | 313.8 | 9 | 6 | 1,179 ms |
| Mende, Updated | 28.76 | 46.6 | 68.9 | 21 | 0 | 68 ms |
| Zoncolan, Previous | 26.90 | 41.3 | 746.5 | 30 | 19 | 4,547 ms |
| Zoncolan, Updated | 28.55 | 42.7 | 76.8 | 39 | 0 | 194 ms |

The external sampler used changes in Linux DRM render time by client ID. The browser column includes the game and its own browser compositing. Other activity includes the desktop chat application and compositors. These figures are approximate and the workloads varied during each ride. Peak readings sample the shared CPU package twice a second. The throttle counter belongs to that package. It does not isolate a GPU temperature or establish what caused a pause.

| Scene | Browser | Other activity | Peak °C | Throttle increments | Worst compositor interval | Compositor gaps over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Alps, Previous | 66.8% | 32.3% | 89 | 0 | 364.9 ms | 10 |
| Alps, Updated | 65.5% | 33.1% | 87 | 0 | 91.9 ms | 0 |
| Mende, Previous | 67.0% | 31.9% | 89 | 2 | 371.0 ms | 6 |
| Mende, Updated | 72.9% | 17.3% | 84 | 0 | 68.0 ms | 0 |
| Zoncolan, Previous | 67.9% | 31.0% | 90 | 2 | 812.2 ms | 19 |
| Zoncolan, Updated | 71.7% | 16.4% | 89 | 6 | 70.4 ms | 0 |

### What changed under load

Across these three pairs, intervals longer than 100 ms fell from 34 to zero. Total time beyond 50 ms fell from 7.17 s to 0.68 s. Intervals over 50 ms rose from 51 to 131 and the combined 95th percentile rose from 42.1 to 50.1 ms. The combined rate went from 26.93 to 28.10 FPS. The solo ride lost about 1 FPS. The largest freezes were absent from the updated samples, but a sustained frame every 33.3 ms remains out of reach here.

The race comparisons had substantially less background rendering after the change. To examine overlap, divide each recording into complete one-second windows from the first submission. Group by average background render activity and count a frame interval where it ends. In a retrospective 35% to under 45% band, Zoncolan had 20 such windows in each build. Mean background shares were 41.2% and 40.1%. The previous build had seven intervals over 100 ms and the updated run had none. The 95th percentile rose from 41.6 to 52.0 ms. On the Alpine loop, six windows apiece in the same band showed five gaps over 100 ms before and none after. Mende had no updated windows in this band. These subsets have different camera positions, recent loads and thermal histories. They do not measure an isolated FPS gain.

The test harness logged WebGL sync calls in the updated runs. Each stayed at or below six outstanding markers, with completions still arriving at the end of every timed window. During Zoncolan the driver reported 1,713 completions and 229 zero-timeout checks still pending. The longest game interval in the previous minute came on a drone shot at 2,051 m. In the updated minute it was a motorcycle shot at 1,993 m. Both races kept all 39 opponents in the simulation. The renderer change leaves scene detail, crowds and materials unchanged. There was one run per course and build on this laptop. Timings include the game interface and are specific to this session.

## Checking GPU capacity before drawing a scene

The old cap of six unfinished scenes sometimes held an already prepared image while it waited for the oldest scene to finish. In an earlier set of three rides, 128 of the 131 submission gaps above 50 ms coincided with a pending GPU check more than 25 ms into the gap. These checks poll without waiting on the CPU. The expensive part was making the next presentation wait for a later refresh.

The revised presenter checks capacity before it starts a scene. An image already prepared can go to the screen on its scheduled refresh. A busy timer can retry once on a spare refresh or hand the work to the next accepted frame. A late synchronous draw counts towards the same limit. Pausing or resetting clears the retry and releases the fences. The timeout escape and fallback for missing sync support remain in place.

### What changed in the game

- The terrain builder samples the rim of broader valleys up to 60 m along the road. It uses the stronger of local and broad shelter, preserving the road and keeping the shade when grass changes season. This reuses the terrain colours and adds no rendering passes.
- The director recognises a teammate accelerating clear near the front. Regular guidance avoids chasing the wheel behind that move. Frequent guidance can call for cover after the gap reaches 12 m and holds. A spent teammate no longer suppresses recovery advice.
- On TV, summit and sprint profiles track the peloton against the front group. A separate gap stays readable when the two markers would overlap. The peloton disappears from the graphic if it is below the chart's start or the groups reunite.
- The review camera uses the first defined route when a world has no route named `loop`. Catalunya now opens on its coastal road.

The route check generated 42 stage profiles at each of 20, 30 and 45 minutes. It used controlled group positions on the actual courses, with 114 road races and 12 individual time trials. In 2,931 countdown checks, 1,932 peloton markers matched the simulated distance and 999 stayed off the chart because the group was outside the displayed section. These checks exercise course logic. Only the rides below were timed on the laptop.

### Experiment left out

We tested skipping the reflections shader in open worlds when no water was drawn. All 32 frozen 1080p views across eight worlds matched the full shader in every RGBA channel. Forcing reflections off changed 35,466 pixels across the controls. In the 19 dry views, 304 paired GPU queries after warmup measured a median of 4.91 ms with the shortcut and 4.88 ms with the original shader. The extra program offered no convincing saving on this GPU, so the existing open-world reflections remain unchanged.

### Integrated Ultra runs

Both builds used the Intel HD Graphics 620, a 1920 × 1080 scene and output, full effects, 4096² sun shadows and a 60 Hz fullscreen Chromium session. The comparison used one run per build and course, with the same seeds and power settings. Mende used a rider camera with the broadcast overlay. Monte Zoncolan used changing TV shots. Both races kept all 39 opponents and unchanged spectator density. The Alpine loop was a solo free ride.

The left value is the previous build. The right value is the update. Frame intervals use the game’s final submission to WebGL. Each frame has 33.3 ms at the target rate.

| Course | FPS | p95 (ms) | Longest (ms) | Over 50 ms | Over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alpine loop, 16.6 s | 26.24 → 28.67 | 55.9 → 44.6 | 78.1 → 68.9 | 60 → 9 | 0 → 0 |
| Mende, 16.6 s | 28.61 → 29.22 | 50.4 → 43.9 | 73.2 → 65.6 | 25 → 7 | 0 → 0 |
| Monte Zoncolan, 60 s | 28.48 → 28.97 | 42.6 → 42.8 | 61.6 → 67.5 | 52 → 25 | 0 → 0 |

Step to submission begins with the simulation update. It omits browser compositing and display latency. The mean absolute error measures how far each submission interval strays from 33.3 ms in either direction. Other GPU use is the sampled share of Intel render time for the chat app and desktop compositors. The package throttle counter can increment several times in one episode.

| Course | Step to submission (ms) | Mean absolute error (ms) | Other GPU (%) | Peak (°C) | Throttle counter increase |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alpine loop, 16.6 s | 29.6 → 22.7 | 6.89 → 4.25 | 32.1 → 17.6 | 88 → 85 | 0 → 0 |
| Mende, 16.6 s | 25.4 → 21.9 | 4.28 → 4.06 | 16.4 → 15.2 | 88 → 86 | 4 → 0 |
| Monte Zoncolan, 60 s | 27.1 → 23.6 | 3.43 → 3.65 | 16.4 → 16.6 | 87 → 93 | 0 → 30 |

The Mende pair had similar background load. It recorded fewer long intervals, although the share in the narrow 30–37 ms band fell from 60.3% to 55.2%. The Alpine loop had considerably more background activity in the older run. Camera timing, other GPU use and processor temperature all affect these samples. A warm laptop can still throttle even when a test starts cool.

On Monte Zoncolan the number of intervals over 50 ms fell from 52 to 25. The longest interval rose by 5.9 ms and the mean absolute error grew by 0.22 ms. The two samples had similar background load, but the updated minute ran hotter and showed throttling. The compositor also reported fewer gaps over 50 ms on that course, from 47 to 34.

Earlier submission does not prove lower input latency. On Monte Zoncolan the median age of the oldest GPU marker when observed complete increased from 179.6 to 196.6 ms. That age includes time until the next poll. All three courses still missed the 33.3 ms budget at the 95th percentile. A future queue change should be evaluated on simulation spacing and displayed intervals as well as mean FPS, especially after sustained load.

## Rider visibility, crowd poses and crosswinds

### Keep the visible riders together

Three.js draws a contiguous prefix of each instanced mesh. A hidden rider near the start of the buffer still costs vertex work whenever a later rider is visible. A bounding sphere around each bicycle now gives the rig a hint about draw order. It writes riders likely to be in view first, in their original order within each group. It selects the close riders before this step. The simulation order, field size and level of detail stay the same.

The hint never removes a rider. Each camera and the sun still check individual parts against their own frustum before trimming the tail. They restore the count after drawing. This keeps a bike visible on a camera cut and lets an offscreen rider cast a shadow across the road. Capped rosters, time trials and kit preparation retain their original ordering.

In a CPU replay, a simulated field of 40 changed formation, reversed order, switched bikes, stood up, changed kits and moved through four camera positions. Each setup ran for 600 frames. The check compared active part geometry, matrices, instance colours and bib assignments independent of buffer order. It also checked the omitted tails against the camera and sun. There were no mismatches.

| Rider setup | Camera triangles, previous | Camera triangles, updated | Reduction | Camera and sun reduction |
| --- | ---: | ---: | ---: | ---: |
| Detailed | 126,498,648 | 110,855,836 | 12.4% | 8.3% |
| Detailed, mixed kits | 122,754,308 | 109,163,180 | 11.1% | 7.3% |
| Standard, mixed kits | 95,877,080 | 84,509,176 | 11.9% | 7.6% |

These percentages cover the rider meshes in the replay. The draw call count stayed constant. A camera with the entire peloton in front of it has little to gain. In the mixed detailed case the median CPU time to update the rig was 0.496 ms in both versions.

### Prepare spectator poses once

Each dirty spectator pose now shares the same arithmetic for winding and inverse transforms. Exceptional transforms retain a general matrix path. A 515-frame replay of a stand with 640 people matched the previous draw assignments. When all 640 transforms changed, the median time per frame across 11 batches of 90 updates fell from 0.147 to 0.115 ms. With 320 changed it fell from 0.106 to 0.092 ms. Unchanged stands took about 0.04 ms in both builds.

The same build filters overhead branch cover at each shoot when preparing a tree species. This softens abrupt changes in shade between leaves across a grid edge with no extra mesh, texture or shader pass. The race director now uses the simulation’s position, speed and wind to locate the sheltered side of an escort before giving advice.

### Laptop comparison

On 2 January 2027 the Intel HD Graphics 620 ran seven fullscreen sessions on a private 1920 × 1080, 60 Hz Chromium display. Each session waited for three package readings at or below 65.5°C before launching. The game used Ultra, full effects, 4096 × 4096 sun shadows and a 30 FPS target. Both race scenarios used 40 riders. Monte Zoncolan used six TV shots, Mende used the rider camera with the TV overlay, and the Alpine loop was a solo ride.

The left value is the previous build. Both updated Zoncolan runs share the same reference. Intervals measure successive game submissions. The 95th percentile describes the interval that 95% of the samples met or beat. Mean absolute error is the average distance from the 33.3 ms target. The triangle count covers all rendering reported for the frame. Other GPU use estimates the render time used by the compositors and chat application.

| Course | FPS | p95 (ms) | Longest (ms) | Over 50 ms | Over 100 ms | Within 30–37 ms (%) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan, 60 s | 29.0 → 26.58 | 42.5 → 56.1 | 62.3 → 196.1 | 28 → 172 | 0 → 1 | 63.4 → 46.1 |
| Monte Zoncolan repeat, 60 s | 29.0 → 28.88 | 42.5 → 41.4 | 62.3 → 73.4 | 28 → 16 | 0 → 0 | 63.4 → 67.7 |
| Mende, 16.6 s | 29.0 → 29.05 | 45.1 → 44.1 | 68.8 → 57.6 | 11 → 11 | 0 → 0 | 60.8 → 57.8 |
| Alpine loop, 16.6 s | 26.61 → 26.08 | 54.4 → 55.1 | 68.9 → 94.1 | 48 → 48 | 0 → 0 | 43.1 → 36.3 |

| Course | Mean step to submission (ms) | Mean absolute error (ms) | Thousands of triangles per frame | Other GPU (%) | Peak °C | Throttle counter increase |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan, 60 s | 23.45 → 19.74 | 3.67 → 6.8 | 779.0 → 790.0 | 16.5 → 31.8 | 89 → 89 | 0 → 5 |
| Monte Zoncolan repeat, 60 s | 23.45 → 24.99 | 3.67 → 3.35 | 779.0 → 771.2 | 16.5 → 16.1 | 89 → 87 | 0 → 0 |
| Mende, 16.6 s | 22.43 → 22.39 | 4.09 → 4.02 | 1392.3 → 1392.3 | 15.6 → 15.7 | 88 → 91 | 2 → 5 |
| Alpine loop, 16.6 s | 19.25 → 17.92 | 6.99 → 7.65 | 394.4 → 394.8 | 31.3 → 32.3 | 92 → 87 | 1 → 0 |

The first Zoncolan comparison had very different background activity. On its longest interval of 196.1 ms, 5.2 ms elapsed before the update began, 11.3 ms went to updating and preparing the frame and 179.6 ms passed before final submission. There was a 178 ms gap in browser callbacks. This trace cannot establish the cause. The CPU package recorded throttling during the run.

With comparable background load, the repeat recorded 16 gaps above 50 ms against 28 for the previous build. The longest gap grew by 11.1 ms. The browser’s separate display trace recorded 18 gaps above 50 ms against 31, with a longest gap of 70.6 ms against 82.1 ms. A displayed frame can include a separate interface update or combine game submissions.

Mende changed little. Both versions recorded 11 intervals above 50 ms and drew about 1.39 million triangles per frame. The Alpine ride had a worse maximum and lower average FPS despite the shorter average time to submit. Its worst interval included 83.4 ms before the next update started.

The new ordering reduces wasted work when the camera splits a group. The reduction in the replay does not carry over to every shot. The evidence falls short of a consistent 30 FPS. Further comparisons should match background activity, log thermal throttling and look at the delay between callbacks alongside the time spent drawing.

## Which shadows can reach the rider’s view?

A rider behind the camera can still cast a shadow across the lane. The directional sun map also contains objects whose shadows fall entirely beyond the picture. The rectangular crop alone cannot distinguish the two.

The [receiver test](../../src/components/world3d/shadow-bounds.ts) follows each bike part’s bounding sphere away from the light. Each camera plane gives a limit on the distance along that ray. A part stays in the draw whenever there is a distance that satisfies all six limits. Leave two metres of clearance for the filter and normal bias. The camera, ink outlines, rider positions and bib assignments keep their existing paths.

Fixed [roadside instances](../../packages/terrae-worlds/src/shared-scene/tour-visibility.ts) use their world boxes and the same light direction. Apply the result before reusing a packed list. A turn can exchange two equally sized groups of trees without moving the sun map. Disable this filter for arrays of cameras and adaptive free rides that can reuse a map across frames.

### Rider replay

Three 600-frame sequences used a field of 40 riders, bike swaps, changes in formation, kit and posture, front, rear, side and aerial cameras, and the same light. Compare the posed geometry, instance colours, transforms and numbers. Independently test the light ray for every excluded part. The camera triangle counts matched and every omitted part passed the exclusion check.

| Rider setup | Camera triangles, both | Shadow triangles, previous | Shadow triangles, updated | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Detailed | 110,855,836 | 62,369,880 | 54,784,532 | 12.2% |
| Detailed, mixed kits | 109,163,180 | 64,054,680 | 55,670,452 | 13.1% |
| Standard, mixed kits | 84,509,176 | 54,281,160 | 47,094,974 | 13.2% |

### Mountain roadsides

The shared [motorhome](../../packages/terrae-worlds/src/shared-scene/tour-camper.ts) had inward-facing wheel rims on one flank. Reverse the winding when reflecting the model. The two sides now have recessed rims, alternating spokes, separate panes with sky reflections, and pitched striped awnings with scalloped edges. Removing the buried ends of the stripes reduced the total from 1,476 to 1,244 triangles per vehicle. The roof spectators now stand on the actual pitched roof beside the skylight. Their previous heights followed the terrain under the vehicle.

### Same-frame checks

On the laptop, hold the new camper model and all other geometry fixed. Render each scene on the Intel HD 620 with the old and new shadow tests at the same camera pose and compare all RGBA channels of the 1920 × 1080 HDR buffer before post-processing. The eight captures covered 16,588,800 pixel pairs. They matched exactly. These separate diagnostic draws include GPU readback, so they contribute no timing samples to the rides below.

| Ride | Camera | Position (m) | Shadow triangles before | After | Changed pixels |
| --- | --- | ---: | ---: | ---: | ---: |
| Mende | rider | 2,606 | 309,841 | 309,563 | 0 |
| Mende | rider | 2,629 | 333,243 | 333,243 | 0 |
| Mende | rider | 2,662 | 351,364 | 351,364 | 0 |
| Monte Zoncolan | helicopter | 1,955 | 521,715 | 521,715 | 0 |
| Monte Zoncolan | moto | 1,983 | 245,710 | 245,710 | 0 |
| Alpine loop | rider | 400 | 56,611 | 52,323 | 0 |
| Alpine loop | rider | 421 | 58,659 | 52,723 | 0 |
| Alpine loop | rider | 453 | 66,291 | 55,323 | 0 |

The race formations kept most parts in the shadow draw. In these five race samples only 278 triangles were skipped. On the Alpine ride the reduction ranged from 7.6% to 16.5% of the shadow pass. Both builds used the same shadow texture size and the same filter.

### Full rides on the laptop

On 2 January 2027 the Intel HD 620 ran each build in a private fullscreen Chromium session at 1920 × 1080 on a 60 Hz Wayland output. Wait for three package readings at or below 65.5°C before launch. The game used Ultra, full effects, 4096 × 4096 sun shadows, sound and the 30 FPS limit. The two races had 40 riders. The Alpine ride was solo. The updated build went first on Mende and Monte Zoncolan, and the previous one went first in the Alps.

The first value is the previous build. The second includes both the receiver test and the new camper. Frame gaps measure successive game submissions. The p95 is the interval that 95% of the samples met or beat. Mean absolute error is the average distance from the 33.3 ms target. Other GPU use is the sampled share of Intel render time attributed to compositors and the chat application.

| Course | FPS | p95 (ms) | Longest (ms) | Over 50 ms | Over 100 ms | Within 30–37 ms (%) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan, 60 s | 29.08 → 29.17 | 39.9 → 39.5 | 56.6 → 52.2 | 3 → 1 | 0 → 0 | 72.0 → 71.6 |
| Mende, 16.6 s | 29.15 → 29.35 | 40.6 → 40.1 | 54.3 → 63.9 | 1 → 1 | 0 → 0 | 65.0 → 67.7 |
| Alpine loop, 16.6 s | 29.36 → 28.64 | 41.3 → 39.9 | 59.3 → 47.9 | 1 → 0 | 0 → 0 | 58.3 → 70.5 |

| Course | Mean step to submission (ms) | Mean absolute error (ms) | Thousands of triangles per frame | Other GPU (%) | Peak °C | Throttle counter increase |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Monte Zoncolan, 60 s | 25.96 → 25.78 | 2.95 → 2.9 | 773.7 → 760.0 | 8.1 → 8.1 | 84 → 86 | 0 → 0 |
| Mende, 16.6 s | 25.36 → 24.47 | 3.24 → 3.25 | 1391.3 → 1381.0 | 7.3 → 8.4 | 83 → 86 | 0 → 0 |
| Alpine loop, 16.6 s | 24.01 → 27.94 | 3.61 → 2.94 | 395.2 → 385.8 | 8.6 → 8.5 | 87 → 81 | 0 → 0 |

The six TV shots on Monte Zoncolan had one game interval over 50 ms on the update, down from three. The browser’s separate display trace had one such interval, down from four. On Mende the longest game interval increased by 9.6 ms. The browser recorded five gaps above 50 ms against three previously. On the Alpine loop, more intervals landed within 30–37 ms even though average FPS dropped by 0.72. Its longest browser display interval increased from 62.7 to 73.8 ms. A compositor can combine game submissions or show a separate interface update.

None of the six timed rides recorded a package throttle increase. Each course has one sample per build. Small differences in camera timing, position and background load can influence the counts. The same-frame comparison isolates the shadow saving more reliably. Longer runs under sustained load are still needed to establish a consistent 30 FPS.

## Moving the trees once per vertex

### Keep the 30 FPS limiter

Replay the last six rides through the 30 Hz limiter using the browser callback arrival times, with the original first deadline in each ride. There were 10,772 callbacks and 5,430 submissions. With the original settings the replay matched every decision. Holding those callbacks fixed gives the following estimates.

| Minimum spacing | FPS | P95 interval | Gaps over 50 ms |
| --- | ---: | ---: | ---: |
| 22 ms | 29.13 | 40.1 ms | 6 |
| 23 ms | 28.95 | 40.5 ms | 24 |
| 25 ms | 28.64 | 41.0 ms | 40 |
| 27 ms | 28.14 | 42.5 ms | 77 |

Increasing the minimum spacing costs an extra refresh on some pairs of frames. Leave it at 22 ms. The callback stream itself can change in a live ride. This replay only tests the admission rule.

### Apply the gust after placement

The [tree shader](../../packages/terrae-worlds/src/shared-scene/canopy-light.ts) used to compute the position in the stand to sample wind, convert the displacement back into the tree's coordinate system and place the displaced vertex again. For a rotation with independent scales along perpendicular axes, the projection onto each axis divided by its squared length exactly undoes that placement for a direction vector.

Fold the shoots first. Keep the local height for the bend amplitude. Once the normal and colour have been applied, transform the position into the stand once and add the horizontal wind there. The rest of the vertex shader uses this position for projection, shadows, fog, cloud shade and snow. The model transform still handles moving the whole stand relative to the camera. The depth prepass uses the same vertex shader. Check the order of the Three.js shader chunks when upgrading. The [vegetation tests](../../src/ride/grove-model.test.ts) exercise both fading and solid crowns.

Fourteen older tree models on scenic courses also use the existing lower-trunk shade from the Blender trees. Spread only the buried rim, keeping every branch, triangle and leaf. The same build cancels a team pull when the order is invalidated by a split or fatigue. It leaves the player in control of their effort.

### Timed rides

Run hardware Chromium on the laptop's Intel HD Graphics 620 in a private 60 Hz fullscreen Wayland session. Keep Ultra at 1920 × 1080 inside and out, full effects, 4096² sun shadows, sound, crowds and the 30 FPS cap. Wait for three package readings at or below 65.5 °C before each launch. Use the same race and camera seeds. Ride Monte Zoncolan for one minute from 1,940 m at 323 W with automatic TV cuts. Ride Mende from 2,580 m at 360 W in rider view with the TV overlay and the Alpine loop from 380 m at 200 W in solo rider view, both for 16.6 s. Each race has 40 starters.

Measure time between game submissions, including all delays. The work column is elapsed time between simulation start and the prepared picture, including any graphics driver waits. The final column estimates other applications' share of GPU time during the ride. Neither the submission measurements nor Chromium compositor events establish physical scanout.

| Ride | Build | FPS | P95 ms | Worst ms | Over 50 ms | Mean work ms | P95 work ms | Peak °C | Throttle count increase | Other GPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Previous | 29.17 | 39.9 | 52.7 | 2 | 9.62 | 18.6 | 84 | 0 | 8.2% |
| Zoncolan | Updated | 29.40 | 39.8 | 51.5 | 3 | 9.96 | 19.9 | 91 | 42 | 8.3% |
| Zoncolan | cooling | 29.33 | 40.1 | 59.5 | 3 | 10.05 | 19.4 | 85 | 0 | 7.9% |
| Mende | Previous | 29.50 | 40.6 | 45.7 | 0 | 11.29 | 21.9 | 85 | 0 | 7.7% |
| Mende | Updated | 29.50 | 40.0 | 49.1 | 0 | 11.28 | 22.6 | 86 | 0 | 8.5% |
| Alpine loop | Previous | 29.26 | 40.7 | 45.4 | 0 | 8.26 | 15.2 | 82 | 0 | 14.5% |
| Alpine loop | Updated | 28.97 | 40.4 | 58.0 | 1 | 7.51 | 13.7 | 87 | 0 | 14.2% |

The first comparison is mixed. Mende held 29.5 FPS in both builds, with no gaps above 50 ms. The Alpine ride used less preparation time, but the updated run included a 58 ms gap near 396 m and lost 0.29 FPS. Two Alpine attempts were interrupted outside the game before they saved a sample, one on each build. Both were rerun in full after cooling.

On Zoncolan, the first updated run began at 64 °C following compilation, while the baseline began at 50 °C. These readings were taken before launching the browser. The processor package registered thermal throttling in the first updated minute. Counter increases do not indicate the duration of a slowdown. Keep both results when comparing the builds.

A repeat of the updated Zoncolan minute started at 51 °C and peaked at 85 °C during measurement. There was no recorded throttling. Its 29.33 FPS was close to both earlier runs. With a 59.5 ms worst gap and three gaps above 50 ms it does not demonstrate a sustained 30 FPS lock. These small differences in individual runs give no evidence of an overall frame rate gain. Keep the simpler shader and the full scene. The TV camera selection changes made after these measurements are outside this comparison.

### Isolating wind in the running game

Use a separate diagnostic build with both calculations in a single vertex shader. Switch between them while the camera, simulation, gust and sun are held fixed. Read the actual wind strength, direction and time back from the active program. Compare both 1920 × 1080 floating-point pictures before colour grading, with the revised bark in both. Each pair kept identical camera, shadow and foliage triangle counts. The tests included three Alpine rider views, three Mende rider views and helicopter and motorcycle views of Zoncolan.

| Route | Pairs | Foliage triangles per set, including depth | Pixels with any change | Pixels with a channel difference above 0.003 |
| --- | ---: | ---: | ---: | ---: |
| Alpine loop | 3 | 305,742 | 883,902 | 5,217 |
| Mende | 3 | 643,186 | 255,711 | 518 |
| Zoncolan | 2 | 69,214 | 367,483 | 246 |

Reordering floating-point arithmetic changes the rasterized image. For each pixel take the largest absolute difference across RGBA. The average across all 16,588,800 pixels was 0.0000246, with a peak of 2.513 in an Alpine frame. 5,981 pixels (0.036%) exceeded the 0.003 reporting threshold. These linear HDR differences are a numerical check. They do not measure perceived image quality. No diagnostic readbacks or shader switches are in the game.

## Check the player's finish separately from the approach

The rider camera can reveal errors that a wide view hides. The old celebration moved the bike along a straight tangent for several metres. On the 20-minute Zoncolan test this left a tyre 83 mm below the sloping road. Earlier finishers shared a single station at the line. Use the existing road continuation, sample both tyre contacts and keep visual run-out separate from official distance and time. On a repeated circuit, project the finish onto the rendered straight. Matching the lap length alone moved the first Paris frame by up to 4.96 m.

A CPU sweep built the route and asphalt triangles for 42 stages at 20, 30 and 45 minutes with the default race profile. It sampled 249 positions over 8.25 seconds, including the endpoints. All 62,748 tyre samples found a triangle. Maximum absolute height error fell from 125.5 mm to 3.4 mm. The largest initial frame movement was 0.157 m. These are geometry checks, separate from the live game tests.

The integrated laptop GPU ran the same seeded 40-rider field on a private 1920 × 1080 Wayland display. Ultra used full resolution, 4096 px shadows and unchanged spectator settings. The 30 FPS ride setting previously stopped applying after the line. The table separates approach submission rate from the close-up, sampled from 0.12 to 5.6 seconds after the timing event.

| Stage | Version | Approach FPS | Close-up FPS | Longest close-up frame | Close-up gaps over 100 ms | Longest compositor gap over both phases |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 29.34 | 38.02 | 353.5 ms | 6 | 381.1 ms |
| Zoncolan | After | 29.62 | 29.53 | 73.7 ms | 0 | 88.9 ms |
| Mende | Before | 29.15 | 43.52 | 328.7 ms | 5 | 364.4 ms |
| Mende | After | 29.36 | 29.58 | 98.0 ms | 0 | 110.9 ms |

The updated shots kept the avatar's ground and helmet probes inside the camera frame throughout both sampled phases. The 39 rivals had 39 distinct positions at each finish, spread over 32.2 m and 30.1 m respectively. The old build had a single longitudinal position in each case. Both pairs used independent clocks. Projection checks cannot rule out every occlusion.

One pass per build and stage is enough to confirm the tyre correction and spot long freezes. Recheck sustained performance separately. The compositor still had a gap over 100 ms on Mende. No additional throttle counts were observed during the measured windows. The laptop did register throttling while processing some captures afterwards. These numbers describe game submissions and the browser compositor on a virtual output. Physical panel scanout was not measured.

## Keep the rider visible through the ceremony

Everyone gets a finish shot, including riders outside the medals. The rider’s placing appears while they roll past the line. The three podium figures share a single mesh. Their kit colours reflect classification or team, and the backdrop uses artwork from that stage. The names follow the physical steps from left to right, with the winner in the middle. Screen readers still get first, second and third in order.

The uncapped podium could exceed 45 fps and still pause for a third of a second. After the simulation stopped, the renderer bypassed the ride’s frame preparation and timing controls. Extending those controls through the podium and results reduced the longest pauses. Each caption now mounts only at its cue.

The race records the final classification once. The rider poses use elapsed time since the crossing and leave that snapshot intact. In a separate CPU replay the same 40-rider scenario matched across 249 samples. Four blocks of 8,000 repeated updates took a median 94.7 ms before and 13.8 ms after. That saves about 0.01 ms per call. This saving alone cannot explain the long pauses.

### 1080p Ultra finish replay

Each comparison used one run per build in Chromium on the laptop’s Intel HD 620 and a private 1920 × 1080 Wayland display. The buffer matched the display. Shadows stayed at 4096 px and crowd settings were unchanged. Both tests used 20-minute courses with 39 opponents. The test harness moves each selected course into the first stage slot and starts on the last approach. That is why the results show stage one. Simulated power produced a win on Zoncolan and 40th on Mende. Zoncolan ran to the podium and Mende continued through the results transition.

| Stage | Version | Close-up fps | Podium fps | Overall fps | Frame p95 ms | Peak frame ms | Peak display gap ms | Display gaps over 100 ms | Peak package °C |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 29.77 | 45.14 | 32.63 | 41.1 | 342.0 | 321.7 | 3 | 86.0 |
| Zoncolan | After | 29.27 | 30.07 | 29.34 | 38.9 | 105.3 | 52.9 | 0 | 83.0 |
| Mende | Before | 29.98 | 46.45 | 31.71 | 40.9 | 353.4 | 365.2 | 5 | 86.0 |
| Mende | After | 29.37 | 29.72 | 29.35 | 40.1 | 70.0 | 109.4 | 1 | 85.0 |

The close-up covers the first 5.6 seconds after the rider crosses. Game frame times and browser presentation intervals measure different things. Browser updates include overlay animation. At the podium cut on Zoncolan one game frame took 105.3 ms even though no browser display interval exceeded 52.9 ms. On Mende the largest game interval was 70.0 ms and the browser paused for 109.4 ms as the podium appeared. The phase rows in the CSV exclude intervals spanning two phases. Use the overall row to catch these cuts. The two updated runs kept the avatar visible flag set and both projected points (road and helmet height) inside the frame on all 782 sampled approach and close-up draws, excluding the first 120 ms of the close-up. The projection check cannot rule out occlusion. Separate captures on Zoncolan show the slope colour change on the same camera path before the final label width and marker adjustment. The shared terrain shader preserves painted pasture on moderate slopes. The effect fades out on steep rock faces and adds no texture lookups.

Two additional overlay experiments mounted hidden labels during the fade or when the rider’s placing appeared. Long tasks of 74 ms and 63 ms coincided with those respective cues on Mende. Moving work earlier can move the hitch as well. Keep the simpler version unless repeated measurements show a real advantage. We also observed a 170.1 ms display pause on a hotter experimental run with five additional package throttle counts. After cooling, the same variant had no new counts and a 135.5 ms pause. The comparison files include both experimental runs separately.

The package throttle counter stayed flat in all four main measurement windows. The laptop also recorded some throttling outside these windows. The remaining longest display gaps are still above the 33.3 ms frame budget. These short captures test the finish transitions only. A sustained full-stage ride needs its own measurements.

## Separate the podium cut from the finish overlay

A 30 fps target allows 33.3 ms per frame. Measure the game’s submitted frames and the browser’s display intervals separately. A title can animate while the underlying 3D scene waits. Conversely, the game can submit more than one frame between browser updates. Include the gaps across scene cuts in the overall measurement. Splitting a trace into shots alone can hide the slowest frame.

The game knows the final classification before the camera leaves the rider. During the roll past the arch the renderer prepares the podium over five updates, starting one second after the line. It builds the deck, the three riders and the final buffers off camera. Skipping the ceremony completes any pending work immediately. The direct podium view still works without a roll past the line. A CPU test with 32 repetitions measured a median of 3.70 ms for the old reveal and 0.15 ms for the first animated version with preparation. The latter figure excludes preparation, which can still make an earlier frame expensive.

A salute and three head turns update only the affected positions and normals inside the shared mesh. Absolute time drives each joint from its fixed starting pose so skipping frames introduces no drift. Reduced motion keeps the original poses. When the player makes the top three, the podium releases 64 pieces of confetti in two bursts. The solid podium geometry includes the confetti, so the platform and textured panels still use two draws in the main view. This replaces 64 animated HTML elements at the cut. The paper stays hidden with reduced motion.

### Check the fonts the browser actually rendered

The HUD requested Geist and Barlow Condensed, but the bundled families had different CSS names. Chromium chose Noto Sans and Liberation Sans on the test laptop. A fresh-page fixture loaded the compiled styles and measured first layout of the placing and podium independently. Four measurements per build gave median podium layout times of 22.65 ms before and 1.80 ms with the local fonts. The corresponding placing medians were 11.30 and 2.05 ms. The fixture used software rendering. A separate GPU trace on Mende measured 46.8 and 25.3 ms of browser layout at the podium. Run-to-run variation is substantial, including in browser work outside the game loop.

In the final version the start, finish and results overlays also use CSS containment. Their bounds come from the viewport, so a change to the classification table can stay inside the panel. Test a portrait viewport and the skip control as well as a landscape display.

### Laptop replay

Chromium ran on the laptop’s Intel HD 620 in a private Wayland display. The buffer and display were both 1920 × 1080. All runs used Ultra at full quality, 4096 px shadows, unchanged crowd settings and 39 opponents. The test promotes a selected course to the first slot and starts near the finish of a 20-minute stage. Simulated power produces a win on Monte Zoncolan and last place on Mende. The former stops at the podium, the latter continues through the results panel. Both include the approach. The podium cut column shows the longest game interval ending 8.19 to 8.72 seconds after the rider crosses.

| Course | Version | Avg fps | p95 ms | Peak game ms | Podium cut ms | Peak display ms | Display gaps over 100 ms | Peak package °C | Throttle count change |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Previous version | 29.34 | 38.9 | 105.3 | 105.3 | 52.9 | 0 | 83.0 | 0 |
| Zoncolan | Animation | 28.99 | 39.1 | 82.1 | 82.1 | 97.4 | 0 | 83.0 | 0 |
| Zoncolan | Bundled fonts | 29.4 | 39.1 | 61.9 | 40.5 | 73 | 0 | 84.0 | 0 |
| Zoncolan | Containment | 29.19 | 40.6 | 91.8 | 39.5 | 119.7 | 1 | 87.0 | 0 |
| Zoncolan | Final | 28.98 | 39.8 | 55.4 | 55.4 | 95.3 | 0 | 90.0 | 0 |
| Mende | Previous version | 29.35 | 40.1 | 70.0 | 70.0 | 109.4 | 1 | 85.0 | 0 |
| Mende | Animation | 29.25 | 39.8 | 89.1 | 89.1 | 124 | 3 | 85.0 | 0 |
| Mende | Bundled fonts | 29.48 | 40.5 | 61.1 | 61.1 | 144.1 | 2 | 83.0 | 0 |
| Mende | Containment | 29.36 | 40.1 | 58.9 | 49.8 | 102.3 | 1 | 86.0 | 0 |
| Mende | Final | 29.18 | 39.6 | 59.0 | 44.3 | 96.9 | 0 | 87.0 | 0 |

The longest game interval around the cut fell on both courses. The browser still went 95.3 ms between updates at the cut on Zoncolan and 96.9 ms on Mende. Zoncolan’s previous peak was 52.9 ms, so the improvement in game timing came with a longer visible pause there. Average fps fell slightly on both courses. The slowest podium preparation step took 21.2 ms on Zoncolan and 7.3 ms on Mende, even though attaching the prepared geometry took only 0.1 ms in both runs. When profiling the next change, check the preparation frames as well as the first frame with the new camera and overlay.

Each row is one short run. The two final runs kept both projected sample points (road and helmet height) inside the camera frame with the rider enabled on 779 of 779 sampled draws on approach and in the close-up. The check excludes the first 120 ms beyond the line and cannot rule out every obstruction. The thermal counter covers each measurement window only. Throttling also occurred outside those windows. The results do not establish sustained 30 fps on entire stages.

## Pick the camera before culling the road

React changes the finish overlay when a timer expires. The renderer can already be preparing the next frame when that happens. In both original replays the first frame with the podium still used the road camera. The camera switched a frame later.

Read the field first because its provider advances the race. Read the props from the same tick, prepare the shot, then pose the rider and aim the camera. Only then update the roadside batches that use the camera position. Other renderers can still call the combined update. The first draw tagged as a podium shot now has the podium in view, including the skip path tested without any preparation frames.

The shot opens on the village before moving in for five seconds. The distance uses the vertical field of view and aspect ratio to fit all three riders. A small shift towards the player's own step also works for second or third. Reduced motion uses a fixed framing. The projection tests sample five aspect ratios, four fields of view, four player placements and eight animation times. They check selected points, including the winner’s bouquet. A projection alone cannot detect an obstruction.

### Costs around the finish

The podium labels get their layout during the fade. They remain hidden visually and from assistive technology until the reveal. The results panel now enters with a short slide from its docked edge. Check the fade separately because early layout can shift work to a different frame. On an instrumented Mende run the layout at the start of the fade took 52 ms of wall time, including only 6.1 ms of thread time. During the largest gap in the first full-slide Mende replay, the browser logged two draw and swap events between displayed frames. A short game draw alone does not guarantee a fresh picture on screen.

For comparable runs, start the 20-minute stage near the line with the same seed, in TV mode with automatic cuts. Measure both the camera change and the UI transition. The tests below ran in Chromium on the laptop’s Intel HD 620 with 1920 × 1080 output and render buffer, full Ultra, 4096 px shadows, unchanged crowd settings and 39 rivals. Simulated power produced a win on Monte Zoncolan and last place at Mende. The former stops on the podium. The latter continues through results.

| Course | Build | Avg fps | p95 game ms | Peak game ms | Fade display ms | Podium display ms | Peak display ms | Peak °C | Throttle count change |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 28.98 | 39.8 | 55.4 | 36.1 | 95.3 | 95.3 | 90.0 | 0 |
| Zoncolan | Closer view trace | 29.26 | 38.7 | 51.9 | 49.0 | 39.0 | 55.6 | 85.0 | 0 |
| Zoncolan | After | 29.17 | 39 | 51.7 | 40.0 | 55.9 | 55.9 | 83.0 | 0 |
| Mende | Before | 29.18 | 39.6 | 59.0 | 37.8 | 96.9 | 96.9 | 87.0 | 0 |
| Mende | Camera trace | 29.17 | 40.7 | 66.0 | 94.1 | 42.9 | 97.2 | 88.0 | 0 |
| Mende | Closer view | 29.23 | 39.6 | 49.8 | 52.4 | 43.2 | 72.6 | 85.0 | 0 |
| Mende | Full slide | 29.19 | 40.2 | 70.0 | 43.6 | 78.9 | 153.4 | 86.0 | 0 |
| Mende | Layer experiment | 29.45 | 40.0 | 54.6 | 38.8 | 64.0 | 117.0 | 85.0 | 0 |
| Mende | Full slide repeat | 29.13 | 39.7 | 52.9 | 36.3 | 48.9 | 142.2 | 83.0 | 0 |
| Mende | Short slide test | 29.32 | 40.8 | 81.1 | 47.1 | 63.3 | 85.6 | 84.0 | 0 |
| Mende | After | 29.32 | 40.2 | 56.4 | 39.6 | 23.4 | 139.3 | 84.0 | 0 |

The camera trace includes the updated order and early layout. The closer view adds the framing and equipment colours. The final model also has a corrected hem, more leg and forearm definition and a visible smile. Trace rows include additional instrumentation. The layer experiment asks Chromium to composite the names, fade and results separately. The samples cover the fade from 7.55 to 8.19 seconds and the podium cut from 8.19 to 8.72 seconds after crossing. Thermal counts cover the measured portion only. Throttling also occurred outside those windows.

Neither slide length consistently removed the results stall. On Mende the long animation produced gaps of 153.4 and 142.2 ms. The short animation produced 85.6 ms with a browser style override and 139.3 ms in the compiled version. The latter is worse than the previous peak of 96.9 ms. We kept the short movement for its composition. The two primary updated replays had shorter display gaps at the podium cut than the original replays. The display measurement counts overlay-only frames during the fade. A 23.4 ms display gap on Mende corresponds to a 38.9 ms peak between game submissions at the same cut.

The updated Zoncolan test used the final rider model, camera and labels. It ran before the last change to the results panel. That panel never appears within its measurement window. The separate recording uses the compiled version with the short slide. The geometry tests also cast rays from the front of the podium to verify the shirt clears the bib and the smile remains visible on all three steps.

Across the two primary updated runs, both sample points on the active rider stayed in the shot on 781 of 781 sampled frames during the approach and close-up. The close-up sample omits the first 120 ms beyond the line. The runs are short and the display gaps vary enough to require repeats. They do not prove sustained 30 fps on entire stages.

### Keep the frame limiter steady

A replay of seven unprofiled runs used 8,878 browser callbacks starting at the first accepted refresh in each trace. Starting from the next recorded deadline reproduced every admission decision, including 4,474 intervals between submissions. After changing one constraint at a time, the estimated average rose slightly. Short and long gaps both became more common.

| Limiter | Mean fps | RMS error from 33.3 ms | p99 ms | Gaps below 25 ms | Gaps above 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current, 22 ms spacing and 14 ms maximum debt | 29.26 | 4.20 | 44.9 | 134 | 16 |
| Reduce spacing to 20 ms | 29.51 | 4.87 | 46.6 | 261 | 24 |
| Reduce spacing to 18 ms | 29.76 | 5.37 | 47.0 | 350 | 27 |
| Increase maximum debt to 22 ms | 29.35 | 4.63 | 47.5 | 191 | 29 |

These estimates hold the callback times fixed. Changing the actual draw schedule can also change when the browser calls the game. Keep 22 ms minimum spacing and the existing 14 ms limit for catching up. For the remaining results hitch, profile browser raster and presentation together with the game’s work.

## Can you see your number in the bunch?

A camera projection check can pass even when another jersey completely covers the player. On the 13.9% Zoncolan approach, the projected ground and helmet stayed inside the screen on every baseline sample. Nearby racers still blocked the estimated ray to the centre of the bib in 83.2% of those samples.

Give the player room first. Within five metres, keep a passing rider on the same side until both bikes clear. Move neighbouring handlebars apart in three short passes and limit the sideways speed of corrections near the player. This acts on display positions only. It leaves timing, group membership, drafting, distances and jersey assignments alone. All 39 rivals stay in the race. In the densest groups other riders can still intersect one another.

The chase and the close TV shot allow for a following helmet. Estimate how steeply the camera needs to look down to see the rider’s number, accounting for boom length and road grade. Lift promptly and settle more slowly. Keep ground, scenery and tunnel checks in place. Reduced motion uses a fixed sight angle. A held TV view can skip the operator’s pan and lean calculations, two road tangent samples and the passing rider search.

Regular race cameras also yield to the rider on approach to their next sprint or classified climb. The lead-in is eight seconds at current speed, bounded between 30 and 160 m. Once on approach, a slower pace keeps the rider in view. Protect the next four race seconds after crossing, including when someone else has already collected the points. The existing 200 m broadcast lead-in, manual focus and opt-out controls stay in place.

### Laptop replay

| Section | Build | Avg fps | p95 game ms | Peak game ms | Peak display ms | Clear helmet % | Clear bib % | Near overlap % | Samples | Throttle count change |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 29.36 | 41.0 | 52.7 | 57.6 | 58.7 | 16.8 | 100.0 | 518 | 0 |
| Zoncolan | After | 29.4 | 39.2 | 46.7 | 52.1 | 100.0 | 100.0 | 0.0 | 518 | 0 |
| Mende | Before | 29.52 | 40.0 | 64.8 | 62.8 | 84.8 | 62.9 | 87.3 | 520 | 0 |
| Mende | After | 29.58 | 40.0 | 46.9 | 77.4 | 100.0 | 100.0 | 0.0 | 521 | 0 |
| Sprint | Before | 29.42 | 40.5 | 55.2 | 70.6 | 99.5 | 99.5 | 14.7 | 408 | 0 |
| Sprint | After | 29.2 | 39.4 | 79.4 | 55.7 | 100.0 | 100.0 | 0.0 | 403 | 7 |

The visibility test casts rays from the actual camera to four bike-local points on the player and checks for intervening helmets, shoulders, arms and torsos using spheres at the recorded competitor poses. The table gives estimates for the helmet and number. It cannot detect every pixel obstruction, including scenery, animation detail and overlays. The close spacing check counts a frame if any rival is within 1.55 m along the road and 46 cm across the nominal player lane. It flags a potential overlap. It does not simulate physical contact.

The Mende sprint visibility sample covers the TV approach and the first moments beyond the line. The chase visibility samples cover the full measurement windows. Timings use all measured submissions in each run on a private 1920 × 1080 Wayland display, with a 40-rider field, summer daylight, full Ultra resolution, 4096 px shadows, unchanged crowd settings and the 30 fps limiter. Display gaps come from Chromium’s compositor. These short, independently timed runs cannot establish sustained 30 fps over an entire stage.

All 1,442 visibility samples from the updated rides had a clear estimated path to the number. The corresponding runs improved the two chase views substantially. On the TV sprint the baseline already had a clear path for 406 of 408 samples. Positions can vary between replays. The sprint placement changed from second to third even with the same seed and input settings. No race physics or classification logic was changed.

The updated sprint had a longer worst game interval and seven package throttle increments during measurement. Mende’s chase had a longer worst display gap. All six processes recorded additional throttling outside the measurement windows, including during image and trace processing. Keep the 30 fps target and compare longer rides before drawing conclusions about sustained performance.

A separate Node replay timed the new passing and sight calculations together for each original position stream. Each trial used one pass through a recording with 39 opponents per frame. After five warm-ups, the median cost per frame over 36 trials was 2.90 µs on Mende, 4.08 µs on Zoncolan and 2.77 µs in the sprint. This measures only the additional lane and camera calculations. It excludes drawing, the race simulation and browser compositing.

## Keeping the bunch apart and the first crowd draw smooth

At the Mende town entrance, two yellow helmets occupied almost the same space. The previous steering correction only separated riders close to the player. Further ahead, several racers could aim for the same wheel and appear to ride through each other.

Use the last displayed lane of each racer as a starting point. Sort references by distance and compare wheels less than two metres apart. Share the correction over three passes and smooth lateral speed, up to 1.65 m/s. Turn the bike and its two tyre probes together, up to 6.84 degrees, so that both tyres stay on a banked road. The race still supplies the same speeds, distances, standings and draft decisions. The presentation changes no camera settings, jersey colours, field sizes, crowd levels or quality options.

### Test the same position stream twice

The CPU sweep created all 42 stages at 20, 30 and 45 minutes. The 12 individual time trial variants only had their format checked. Each of the 114 road race variants supplied a 40-rider start at 30 Hz for 360 samples, with 255 W rising to 420 W after eight seconds. Count a pair of rivals each time they are less than 55 cm apart along the road and 38 cm apart across it. This estimates the risk of torso overlap. It cannot detect every visible intersection.

| Tour | Position samples | Close pairs before | Close pairs after | Decrease |
| --- | ---: | ---: | ---: | ---: |
| Tour des Régions | 20,520 | 130,804 | 10,583 | 91.91% |
| Giro | 20,520 | 133,272 | 11,755 | 91.18% |
| Both | 41,040 | 264,076 | 22,338 | 91.54% |

Every road variant improved. No rival came within both 1.55 m along and 46 cm across the nominal player position in either run. Some riders still intersect in packed rows.

On the same recorded Mende inputs, 673 measured samples produced 3,537 close pairs before and 209 after. Abrupt changes of direction fell from 361 to 32, counting adjacent lateral speeds whose product fell below −0.09 m²/s². Replaying all 881 frames including the lead-in took 5.14 µs before and 8.33 µs after per frame for lane placement alone. These are medians of 31 alternating Node trials after six warm-ups. The extra steering costs roughly 0.0032 ms per frame in this test.

### Match the shader inputs at startup

The first front-row crowd depth draw around 3,813 m in Mende used a compact geometry without normals. Startup used the full geometry with normals. Three chose different programs and the driver spent 69.7 ms in getProgramInfoLog during the ride. Warm the same position and body-part attributes that the compact draw will use. A zero-instance mesh can share those buffers without building an extra page of spectators.

Two short WebGL traces with the updated steering isolated the warm-up change. Both submitted 217 draws and 1,094,477 triangles at the affected frame. The first front-row fan depth submission went from 72.4 to 0.2 ms of CPU time. The frame went from 89.7 to 11.0 ms for preparation and rendering. One new program link and one browser long task disappeared. This moves compilation to startup. It does not save 72 ms on every frame.

### Laptop replay at 1080p

| Section | Build | Avg fps | p95 game ms | Worst game ms | Worst display ms | Game intervals over 50 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Mende town | Before | 29.26 | 40.6 | 55.4 | 113.6 | 2 |
| Mende town | Steering only | 29.29 | 40.8 | 96.5 | 93.4 | 3 |
| Mende town | Both changes | 29.57 | 40.4 | 47.3 | 63.8 | 0 |
| Monte Zoncolan | Before | 29.40 | 39.2 | 46.7 | 52.1 | 0 |
| Monte Zoncolan | Both changes | 29.29 | 40.3 | 57.9 | 60.9 | 3 |

The rider camera used Ultra, full post-processing, 4096 px shadows, a 30 fps cap, 40 racers and summer daylight on Intel HD Graphics 620. Chromium ran on a virtual Wayland output with hardware rendering. These were separate 23 s town and 17.6 s climb samples of the 20-minute stages. The climb baseline comes from the previous pass and had less telemetry. All 1,197 updated samples kept the player framed with a clear estimated sightline to the bib. No package throttle increments occurred inside the timed windows. There were increments elsewhere during every process. The climb had three slower frames in its last five seconds. The short samples cannot establish sustained 30 fps or attribute that difference to steering.

Fullscreen and internal resolution are independent. The benchmark explicitly used a 1920 × 1080 viewport and full resolution. A separate resize test on the same renderer profile used a 2560 × 1440 display at 100% and 125% scaling. At both scales, Auto started at 1600 × 900 and Full selected 2560 × 1440. Auto dropped the scene to 1408 × 792 after simulated slow frames and kept the themed presentation canvas at 1600 × 900. The HTML HUD is separate. This sizing test gives no 1440p frame rate.

## A 1080p scene on a 1440p display

Select **3D resolution → 1080p** under scenery settings or in the live settings panel. This stores a device preference. Auto remains the default. A fixed resolution uses the effects of the chosen graphics tier, including full post-processing on Ultra. On this Intel HD 620, Auto starts at 1600 × 900 in fullscreen and can go lower. The fixed 1080p setting therefore asks this laptop to draw more pixels than Auto.

Fit the long side into 1920 pixels and the short side into 1080 pixels. Keep the same aspect ratio and respect both the device and tier limits. Smaller windows stay smaller. The existing renderers check these limits when their stage resizes, including when a window enters fullscreen. Only the scene changes size. The HTML interface stays at the browser’s display scale.

In hardware-accelerated Chromium, selecting 1080p on the French scenery screen persisted into a new race. The CSS canvas filled the 2560 × 1440 viewport at 100% desktop scaling. The scene and drawing buffer both measured 1920 × 1080. During the climb, switching to Auto and back measured 1600 × 900 and 1920 × 1080 on the same canvas. All 39 rivals stayed in the race. This check used a 60 Hz virtual Wayland output on the laptop. It did not launch a separately installed copy of the PWA or use a physical 1440p monitor.

### Why the rear of the bunch mattered

Some riders could get close to the camera while the more detailed rigs were already occupied. The lightweight riders had straight jersey panels and a single solid helmet. Rebuild the jersey around the line from hips to shoulders, keep the bib area clear, and add three rear pockets, cuffs, a reflective tab and helmet vents. The team colour comes from the same instance as before. Keep the same corner order when the rider stands, including for the shared climb animation. A fitted continuous wheel section now places the bottom of both tyres on the road.

The existing indexer can reuse more corners when the surface normals match. Sharing normals across adjacent panels of the same colour preserves material boundaries, and all the new parts use the existing draw batches.

| Lightweight rider | Original vertices | Updated vertices | Original triangles | Updated triangles |
| --- | ---: | ---: | ---: | ---: |
| Seated body and separate head | 2,425 | 1,581 | 896 | 1,390 |
| Standing | 2,688 | 1,581 | 896 | 1,390 |

These counts exclude the separately animated legs. More triangles still cost work. A separate Node test timed construction and indexing of all three meshes at 4.11 ms before and 8.82 ms after, using the median of eight alternating pairs after three warm-ups. These meshes are built when the field is created.

### Ultra replay on the Intel HD 620

All comparisons used the 1080p option on the 1440p output with full effects, 4096 px shadows, unchanged crowd settings, 40 racers, summer daylight and a 30 fps target. Before uses the original riders. Jersey adds the clothing and helmet changes. After also includes the new rims and rounder shoulders and heads. Each run started independently on the 20-minute stage. The climb sample lasted 17.6 seconds and the town sample lasted 23 seconds.

| Section | Model | Avg fps | p95 game ms | Peak game ms | Peak display ms | Game gaps over 50 ms | Throttle increments in sample |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 29.02 | 45.1 | 72.5 | 74.2 | 11 | 0 |
| Zoncolan | Jersey | 29.39 | 40.1 | 46.1 | 60.1 | 0 | 0 |
| Zoncolan | After | 29.49 | 40.4 | 48.8 | 49.7 | 0 | 0 |
| Mende | Before | 29.52 | 40.6 | 54.7 | 61 | 2 | 0 |
| Mende | Jersey | 29.33 | 40.2 | 50.0 | 50 | 0 | 0 |
| Mende | After | 29.27 | 39.3 | 80.9 | 76 | 1 | 0 |

Zoncolan’s first 1440p run recorded 178 polls where the GPU had not completed the oldest of six queued scenes. That count was zero on the two later climbs. These are polls, so several can refer to one marker. The first run also lacked the supplementary background GPU log. Its game, compositor and temperature measurements were available. The final climb had no game interval over 50 ms.

On Mende the final build improved the 95th percentile and had one long interval of 80.9 ms. At 3,910.77 m, 45.5 ms elapsed before scene rendering began, compared with a local median of 1.6 ms. Total preparation took 64.3 ms. The frame and its neighbours each submitted 196 draws. The same ten metres on the other two 1440p runs had no pre-render interval above 5.3 ms. The GPU queue never reached a busy poll on any of the three town runs. Other GPU clients were busier near the slowest step in the last run, but those counters cannot establish the cause. The trace does not identify a repeatable scene fault there.

The player stayed framed and the estimated sightline to the bib stayed clear for all 1,194 samples in the final two runs. Package throttling counters stayed level during the timed windows but increased outside them. Short runs cannot prove sustained 30 fps over a whole ride or establish a speedup from the model change alone.

## Fullscreen on a 1440p laptop and shared scenery selection

### Installed Ride app

The 1080p option caps the render buffer. Fullscreen changes the window separately. The control in the Garage and live settings requests fullscreen on the app root so the HUD, dialogs and canvas stay together. The saved resolution survives a relaunch. Fullscreen requires a user action whenever the app launches windowed. Hide the control if fullscreen is unavailable or the browser is already occupying the screen.

Verified by installing the local Ride manifest in a temporary Chromium profile and launching its standalone window on a virtual 2560 × 1440 Wayland display at 60 Hz and scale 1. Tested entry and exit in the Garage, then entry, exit and re-entry during a 40-rider race. With the window title bar, a 2560 × 1412 client produced a 1920 × 1059 scene. The full window produced a 2560 × 1440 HUD and a 1920 × 1080 canvas and post buffer on the same live canvas. The short installed Mende sample averaged 29.6 fps. Use native focus in this test. Simulated focus set the DOM fullscreen element while leaving the title bar and original window bounds intact.

### Reusing scenery selections

The camera and the sun already tested groups of 16 objects against the view. For long stands, the previous path still unpacked the results into individual instance numbers every frame. Keep the masks themselves. Recount only when a mask changes and unpack in source order only when the draw page needs a copy. A change to the receiving area of the shadows can invalidate the mask even with a stationary sun. A camera cut, transform change or replacement tile still forces the required updates. No visibility distances, crowd settings or shadow settings changed.

An isolated Node test moved a camera for 300 views across rows of boxes, comparing counts and revisions with the previous implementation. Each of three runs alternated 12 pairs and dropped three warm-up pairs. Median time fell by 28–36% for rows of 48, 35–37% for 128 and 40–41% for 512. The 12-instance results ranged from 5% slower to 3% faster. These figures measure just selection, excluding copies and rendering.

Street cars and vans now have wheel arches, circular tyres, glazed cabins, mirrors, front and rear lights, wipers and plates. Each uses one indexed model with the existing district paint and batching. The hatchback costs 748 triangles and the van costs 750. These are parked props. Riders still race on closed roads. On town passages the last two people beside a parking space have moved beyond the car.

### Ultra race comparison

The longer before and after runs used fullscreen Chromium, the Intel HD 620, a 30 fps target, the same 1080p option and 1440p output, full effects, 4096 px shadows and 39 rivals. The Zoncolan sample covered 30 seconds and Mende covered 46.5 seconds. Each built the same seeded field on the 20-minute stage. The final build included both the selection change and the new street models.

| Stage | Build | Game fps | Preparation p95 ms | Game p95 ms | Game max ms | Display max ms | Game gaps over 50 ms | Throttle increments in sample |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Zoncolan | Before | 29.38 | 20.3 | 40.8 | 58.8 | 57.3 | 3 | 5 |
| Zoncolan | After | 29.07 | 16.8 | 38.8 | 49.2 | 54.5 | 0 | 0 |
| Mende | Before | 29.07 | 19.7 | 39.7 | 54.1 | 60.9 | 1 | 0 |
| Mende | After | 29.19 | 18.2 | 39.1 | 47.2 | 52.1 | 0 | 3 |

The slowest original Mende interval included about 24.5 ms of estimated main-thread scheduling delay within 41.1 ms of preparation. Two of the three long Zoncolan intervals started with at least 40 ms between the preceding presentation and the next frame start. None of those four long intervals overlapped a recorded main-thread garbage collection during preparation. Compare renderer scheduling, frame preparation and actual presentation separately before changing scenery.

Both final samples had shorter worst intervals. The average on the climb fell slightly. The package reached 92 °C on the climb and 89 °C in town, and the throttle counter also increased outside the samples. A single pair per route cannot isolate the effect of this change or establish a sustained 30 fps for an entire stage.

## World roads and classic climbs · 2 January 2027

### Keep the decisive road intact

A short race can start closer to the finish. Shrinking a climb changes both the effort and where riders can attack. For each of the 33 new events the planner now starts at the line and works backwards using the rider's estimated speed. Save the direction and road samples so practice and the race follow the same route. Protect the entire finishing road, including its exit. A rider who needs more time than the target for that road starts at its foot and sees a longer estimate. Wind, drafting and changes of effort can still change actual finish times.

The 21 one-day races and 12 shorter stage races use 19 existing worlds. Across the 63 legs and three durations the reference rider's 189 estimated times were within three seconds of target. The largest distance between adjacent route samples was 7.9 m. The two existing Grand Tours retain their stage routes. Every calendar start in this series includes the player's team and all twelve opponent teams. Season progression and automatic delegation remain a proposal.

### Measure the road that each rider actually feels

On short ramps the previous race preview lost detail twice, first in the compact elevation profile and again in a 70 m slope window with a 20% limit. For these calendar races, build the AI slope table once from the full ride elevations. Use the same centred 25 m window as the rider, sampled every 10 m for the simulation. Keep compact previews for the menu. Physical trainer limits are unchanged.

| Climb on the 20 minute route | Previous AI peak | Rider peak | New AI peak |
| --- | ---: | ---: | ---: |
| Koppenberg | 20.00% | 22.00% | 22.00% |
| Paterberg | 18.46% | 20.30% | 20.29% |
| Mur de Huy | 17.28% | 19.00% | 18.97% |
| Via Santa Caterina | 14.96% | 16.00% | 16.00% |

Check each of the twelve climbs at all three durations after projecting the route into the game. Compare the climb length, elevation gain, direction of travel and steepest ramp. The six Belgian roads use simplified traces turned to fit their circuits. The other six use published figures and authored bends. Headings are local to the game. These are interpretations of earlier race roads, without a claim to reproduce the 2027 GPS tracks. See the world package's race-finishes.md for sources.

### Give water a source and terrain a scale

A waterfall's model origin is on the cliff. Its pool sits forward of the origin. Sampling the height under the cliff left 105 of 257 planned pools more than two metres from the terrain, with a worst offset of 83.46 m. Fit to the transformed pool centre, check the banks, and adapt the size to the slope. Across the same 257 procedural sites the largest absolute centre offset against the coarse terrain is now 0.09 m. This measures a single point on each pool. It cannot catch every visible edge or individually placed landmark. Merge rock support and the upstream channel into the existing model geometry.

Fill sparse roadside cells after reserving buildings, scenery and sightlines. Use local vegetation and an independent seed so adding a tree cannot move the rest of the scene. The placement check covered 37 worlds and nine crossings, about 3,732 km across 5,353 tiles. With the occupancy mask empty it found 81,811 candidate props. The closest candidate was 11.22 m from a road and the lowest was 0.83 m above water. Occupied cells suppress candidates during the ride.

To avoid narrow trenches where roads cut deeply into synthetic mountains, compute a broader terrain adjustment only near severe cuts. At one Patagonia sample 55 m off the road the bank rose 221 m above the road before the change and 30 m afterwards. The road elevation stayed the same.

### What the captures cover

Compare the same chase camera, weather, daylight and starting distances in the Cape, Scotland, Nepal, Bali, Norway and Patagonia. Five of the six views changed by at least 2% in the reduced comparison frames. Bali changed by 1.19%. The score measures how many pixels changed. Assess quality from the images. The twelve additional climb views use solo practice on the 30 minute courses. A separate race start checks the field and interface. These stills do not establish frame rate or exhaustive visual coverage.

The app suite passed 782 tests and the tools suite passed 103. The focused run including package-level scene tests passed 534 tests, with overlap between suites. The type check, both engine boundary checks, production and static builds, and bundle size reporting completed. Vite still warns about large chunks. In the offline road book the checks at 390 px and 1440 px covered all twelve interactive profiles, the world filter and each duration.

## Race streets and a packed mountain climb · 2 January 2027

### Give each shoe a point of contact

Keep the broad 75 cm terrain mask for the whole roadside. A 256 × 256 single-channel patch covers 32 m around the rider at 12.5 cm per sample. Project both feet from the spectator's stance and placement matrix. Redraw nearby entries from the existing spatial index on a change of 6 m cell or a local edit. Fade the result between 8 and 12 m. This adds 64 KiB of texels and a sampler to the ground and pavement shaders. It requires no individual shadow meshes.

In two frozen game frames, toggle only the close contact texture and draw again from the same camera. Monte Zoncolan at 2,453.5 m retained 207 draw calls and 1,326,212 triangles. Mende at 4,115.5 m retained 219 calls and 1,326,046 triangles. At a four-level channel threshold, the image comparison flagged 0.50% and 0.17% of the respective frames. The differences follow the supporters' shoes. The separate comparison of Mende's streets uses two moving captures at 4,118.9 m and 4,115.5 m. Use it to inspect the kerbs and paving, with 3.4 m of camera movement between images.

Fit pavement to the road slope on both sides and use its surface height when placing spectators. Keep crossings clear. The stone texture now contains plain and drain variants in one atlas so a drain need not appear on every slab. Parked cars and vans cast a broad contact shadow without contributing a window glow at night.

### Share the parts that keep their colour

The team shader recolours a vertex when every RGB channel reaches 0.98. Test rigid road parts once when adding them to a batch. Wheels and other neutral parts can skip the instance colour buffer. On the release branch, ordinary rivals and team riders with matching equipment can share these parts and their outlines. Keep paintable and prepainted parts separate even when both base colours are white. Exercise both insertion orders and check the leader's jerseys after riders split and regroup.

### Laptop replay

The release comparison used the same race seed, rider camera, broadcast HUD, sound, clear summer midday and 20-minute stage settings. The laptop's Intel HD 620 rendered a 1920 × 1080 game buffer with full Ultra effects, 4096 px shadows and a 30 fps target in a virtual 2560 × 1440 Wayland display at 60 Hz. All simulation samples retained 39 rivals. Crowd density was unchanged. Each row is a single pair of short runs with a local instrumented production build. These figures measure intervals between game frames. Browser compositing also includes HUD updates.

| Ride | Seconds | Game fps | 95th percentile ms | Longest ms | Over 50 ms | Mean draw calls | Mean triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mende, 420 W | 46.5 | 29.20 → 29.24 | 39.5 → 39.1 | 59.5 → 57.3 | 3 → 1 | 149.8 → 146.5 | 1,140,887 → 1,139,523 |
| Zoncolan, 420 W | 30 | 29.29 → 29.10 | 39.8 → 39.3 | 51.9 → 49.6 | 2 → 0 | 176.7 → 168.8 | 1,218,798 → 1,224,165 |
| Zoncolan bunch, 260 W | 20 | 28.94 → 29.51 | 38.3 → 41.3 | 45.3 → 54.4 | 0 → 2 | 275.5 → 249.3 | 1,477,725 → 1,477,870 |

At 420 W the player rides clear of the group. The package throttle counter increased by 11 in each updated 420 W run and stayed flat in the corresponding baselines. Treat the small differences in average fps with caution. The 260 W replay keeps the field together. It ran in reverse build order with no recorded throttling in either timed interval.

The packed climb needed 9.5% fewer draw calls, with a higher average frame rate and worse tail latency. The GPU process's render-engine counter averaged about 27.8 ms per game frame in both samples, including browser work. This is an estimate from Linux driver counters. GPU work overlaps the CPU.

The two new gaps above 50 ms occurred within the first four seconds of the measured bunch replay. The 54.4 ms gap included 23.0 ms between the start of scene selection and the shadow pass, against a 2.2 ms median. The 52.1 ms gap included 8.6 ms in that interval, 9.8 ms in shadow submission and 11.0 ms in the main pass. The renderer thread also spent an estimated 7.5 and 10.1 ms waiting for CPU time during the respective frame preparations. These waits overlap the phase measurements. The next useful test is to separate the visibility traversal from construction of the Three.js render list under sustained load.

### Verification

The workspace passed 782 app tests and 103 tools tests. A targeted run of five test files including the shared scenery packages passed 26 tests. The release and companion branches passed 548 and 235 focused tests respectively, with overlap between suites. The modified files passed lint. Type checking, both engine boundary checks, the production and static builds and both size reports succeeded. Vite still warns about large chunks and modules imported both statically and dynamically. The production world scene went from 744,803 to 746,477 bytes compressed with gzip.

## Paired rider sleeves and spectator fabric

On an Intel HD 620 with an i7-7500U, the fastest way to remove work from the pack here was to reuse an identical sleeve mesh. Both arms still receive independent transforms, kit colours and outlines. Hands remain separate because of the thumbs. Supporter shirts share a mipmapped 256 × 128 single-channel texture for seams, creases, hems and zip detail. The 32 KiB base level needs no extra geometry or draw pass.

The rider camera used Ultra, full 1920 × 1080 rendering and output, 4096 shadows, broadcast HUD, sound, 39 rivals, summer noon and a 30 fps target. Both versions ran with the same seeds on a virtual 2560 × 1440 60 Hz Wayland output on the laptop GPU. Each pair includes both changes.

| 20 min stage | Sample | Mean fps | Game gap p95 (ms) | Max gap (ms) | Gaps over 50 ms | Mean draws | CPU prep p95 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Zoncolan in pack | 2.35 km, 260 W, 24 s | 28.99 → 28.95 | 39.8 → 39.3 | 48 → 45.4 | 0 → 0 | 245.5 → 235.6 | 18.9 → 15.9 |
| Mende going clear | 3.79 km, 420 W, 34 s | 28.98 → 29.13 | 39.5 → 38.6 | 56.8 → 46.9 | 3 → 0 | 145.4 → 143.7 | 18.6 → 18.0 |

A separate pack trace measured about 2.1 ms median for scene traversal and 0.1 ms for sorting. Finer per-object probes perturb these timings. Render engine work stayed around 27.7 ms on Zoncolan. Batching saves submissions in a dense pack but the average frame-rate changes are within run-to-run variation. Mende had thermal throttling in the updated run. The compositor still recorded gaps up to 53.2 and 54.9 ms respectively.

With tracing off and the virtual output set to the panel's 1920 × 1080 at 60.049 Hz, the updated game averaged 29.27 fps over 35 seconds on Zoncolan and 29.41 over 34 seconds on Mende (starting at 4.096 km). Game gaps at p95 were 40.6 and 39.5 ms. Two and one intervals respectively exceeded 50 ms. These short measurements cannot establish sustained 30 fps or physical display cadence.

Frozen frames isolate the fabric change at 2398 m on Zoncolan and 4353 m on Mende. Toggling fabric kept draws and triangle counts identical within each pair. The comparison uses the real game camera. Focused rider, spectator, roadside and wind checks passed (85 tests), along with lint of the edited modules and the release TypeScript check.

## Reusing rigid house geometry for the camera depth pass

One chalet near the camera on Monte Zoncolan caused a second draw of the whole street. That extra pass fills the depth buffer to avoid shading overlapping walls more than once. Windows and joinery split vertices at their colour seams, even though all those corners stay fixed when the lights come on.

[SceneryDraws](../../src/components/world3d/scenery-draws.ts) now borrows the position index already built for sunlight on fixed facades. Scan backwards for the last house inside 45 m and stop the optional depth draw there. The street can curve back towards the camera, so a forward scan that stops at the first distant house would miss nearby walls. The colour and sun draws retain every house. The camera reuses the same instance arrays without copying or sorting them.

### Reproducing the measurement

Use the 20-minute route, rider camera, broadcast HUD, clear summer noon, 40 riders, 4096 px shadows and full Ultra effects. The laptop uses Intel HD Graphics 620. The scene and output are both 1920 × 1080 on a virtual Wayland output at 60.049 Hz with a 30 fps target. Start at 2350 m on Zoncolan at 260 W or 4096 m on Mende at 420 W.

Alternate the two paths in ABBA order. Time each depth and colour draw of the glazed buildings with WebGL timer queries. Pair adjacent frames only if the colour draws use the same models and instance counts and the original frame has a depth pass. The table shows the median of the paired differences. These are moving views, so an individual pair includes a little road motion.

| Approach | Pairs | Facade depth | Depth and colour combined |
| --- | ---: | ---: | ---: |
| Zoncolan | 211 | −0.174 ms | −0.167 ms |
| Mende | 141 | −0.048 ms | −0.011 ms |

Render the same instant twice for the image check. At 2402.76 m on Zoncolan the frame went from 1,437,477 to 1,404,477 submitted triangles. At 4313.61 m on Mende it went from 1,462,195 to 1,458,815. Both pairs of 1080p PNGs matched exactly. These two samples cover the comparison points only.

### What the player sees

Separate 28-second replays without timer queries measured the intervals between completed canvas submissions. The production candidate was the Season build. The experiment included the new depth selection. Each cell gives the original and then the experiment.

| Approach | Mean fps | 95th percentile | 99th percentile | Over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Zoncolan | 28.95 → 29.23 | 38.8 → 39.4 ms | 43.4 → 42.1 ms | 0 → 1 |
| Mende | 29.52 → 29.29 | 39.8 → 40.1 ms | 43.2 → 43.0 ms | 0 → 0 |

The isolated draw costs fell. Whole-frame results varied in both directions, with package throttling in all four replays. These samples do not establish an overall frame rate gain or a locked 30 fps. Screen presentation also depends on the compositor.

The post-processing trial kept the original shaders. Six alternative edge filters showed very small timing differences. Two of them changed three channel values by one code level across the sampled frames. Testing the colour pass separately found no consistent improvement large enough to warrant another shader variant.
