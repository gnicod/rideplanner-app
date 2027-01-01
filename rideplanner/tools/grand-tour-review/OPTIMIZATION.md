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
