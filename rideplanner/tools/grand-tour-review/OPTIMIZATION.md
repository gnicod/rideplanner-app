# What we learned optimizing the Tour and Giro rides

**Keep the game uncapped by default.** On the Intel HD Graphics 620 laptop, a 30 fps limiter lowered the average frame rate and left the slow frames on the climbs largely unchanged. We kept the full crowd, live audio, rider group, shadows and effects. The strongest lead is GPU time. At Monte Zoncolan we measured 27.46 ms of GPU work per frame against a 16.7 ms target.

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

**Next experiment.** Break the large `scene/other` bucket down by material and geometry, then compare it with the cost of full-screen grading at fixed resolution. Check p95 on crowded climbs and the finish straight before accepting an improvement. Keep the same rider view, spectators, shadow quality and weather throughout.
