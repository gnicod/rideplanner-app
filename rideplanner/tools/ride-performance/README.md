# Measure a moving ride

Run on a computer with hardware WebGL support. Install the application and e2e dependencies, then serve a production build on port 5173. From the application directory run

    npm run ride:perf -- --url http://localhost:5173 --report alps australia

These two worlds use bundled scenery. For real roads, supply your own GPX fixtures under `tools/shots` and configure the world data services. Keep personal tracks and reports out of Git.

The runner requests 1280 × 720, medium detail and a 90-second sample. Use `--seconds 30` for a shorter check. Add `--detail ultra --size 1920x1080 --adaptive` to measure a tier the way a rider sees it; the report then flags the size as not comparable with the 720p baseline. Compare the same device, browser and route after loading. The default targets are at least 30 fps, a 95th percentile frame time of 33.3 ms or less and no frame over 100 ms. Browser timing includes main thread delays. Check the reported resolution and streaming holds before comparing results.

For a laptop run with a visible Chromium window and full post-processing, use

    npm run ride:perf -- --headed --detail ultra --full --size 1920x1080 --seconds 60 --report alps

Use `--headed` when headless Chromium cannot start hardware WebGL. The
default fixed test disables post-processing. `--full` keeps the full effects
and `--adaptive` lets the game adjust them. The 720p comparison warning
still applies at 1080p. Generate new baseline reports with the same detail,
post-processing, size and browser mode before comparing times.

The runner counts a refresh only when the canvas frame counter changes.
On scenic courses it requests `w3dmeasure=1` to count completed submissions.
Real roads already publish the counter. `skippedRefreshes` reports callbacks
with no new frame. A missing counter fails the sample. This measures frames
observed at browser callbacks. Use compositor tracing for display timing.

## Real-road review

Use a connected test installation with Playwright storage state in
`RIDE_STORAGE_STATE`. Keep that file private and outside the checkout.
Set `RIDE_GPX_DIR` to a directory containing `k-stelvio.gpx`,
`ventoux-bedoin.gpx`, `check-sample.gpx` (Alpe d’Huez), and
`city-tibidabo.gpx`. Choose an empty output directory per build and run.

    npm run ride:perf -- --review /tmp/roads --blobs off
    npm run ride:perf -- --review /tmp/evening --light dusk --weather rain stelvio alpe
    npm run ride:perf -- --review /tmp/moving --motion stelvio

The default set contains eleven reference views plus two views at 21.7 km.
The fixed camera uses offsets of (50, 150, −230) and (0, 10, 10) metres.
Motion captures use accelerated playback and write WebM, per-frame JSON and
an SVG of the GPX, matched centre and wheel paths. Inspect missing data,
the actual renderer and whether the backend served baked cells before
comparing runs. Omit `--blobs off` to use the installation’s normal cell source.

## Timing

    npm run ride:perf -- --warm --report --output /tmp/warm.json ventoux stelvio tibidabo

Repeat without `--warm` in a fresh browser for startup measurements.
Warm runs settle the stream, render twenty frames, then start the ride.
The report separates startup holds from holds during the warm sample.
Alternate builds three times on the same idle machine. Use separate
output paths and compare medians only at matching resolution and quality.
