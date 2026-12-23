# Alpine broadcast review

Run `npm run dev -- --port 5276` from the web app. Open
[the moving prototype](http://localhost:5276/tools/alpine/) or
[the original](http://localhost:5276/tools/alpine/?w3dalpine=0).
Use `?paused&m=165` for the still. The review page uses the game's scenic
renderer on Col de la Faucille with a scripted group, summer midday lighting,
medium detail, and post-processing disabled. It leaves out the HUD.

For actual gameplay add `w3dalpine=1` to the query before the URL hash
and start a Col de la Faucille stage. The flag is scoped to the scenic
Faucille course. Live rider positions and jerseys come from the race.
The closer framing applies to landscape chase cameras. The low detail tier
uses one detailed opponent instead of three.

## Measuring

With Chrome and the e2e Playwright dependency installed, start Vite as above and run

```sh
node tools/alpine/measure.mjs /tmp/alpine
```

This saves stills and JSON samples in before, after, after, before order.
Each world is disposed before the next loads. The script waits for the chase
lens to settle, captures a paused frame, then unpauses, skips 30 frames and
samples 180 animation-frame intervals plus Three.js draw calls and triangles.
Use `FRAMES`, `M`, or `ORIGIN` to override the sample count, starting metres
or Vite origin. Check the GPU string in the output. The frame intervals include
browser scheduling and system contention. They do not measure isolated GPU time.

## Edge smoothing and motion

The themed scene already uses FXAA. On the alpine course, high and ultra
also request up to four samples per pixel on the scene target. Set
`w3dmsaa=0` to disable those extra samples. Medium opts in with
`w3dmsaa=1`. Low retains its original sampling and epic keeps the engine's
own settings. Compare the medium modes with the same race fixture using

```sh
FRAMES=150 node tools/alpine/measure.mjs /tmp/alpine-aa after after-msaa after-msaa2 after2
```

The moving screenshots show the group after the timing window. The
`distance` field reports the camera's distance from the player's bike in
metres. A steady close chase stays near five metres as the rider speeds up.

## Tossa de Mar and roadside audio

Open [the coast](http://localhost:5276/tools/alpine/?stage=tossa&m=134)
and click once to enable the ride audio. The group around 178 m is on the
village pavement. Use `w3dcoast=0` for the original framing and scenery.
For actual gameplay add `w3dcoast=1` before the URL hash on Tossa de Mar.
On both prototype courses the Crowd slider controls applause and cheers.
The flag, hillside and street changes are specific to the coast.

```sh
STAGE=tossa M=165 FRAMES=100 node tools/alpine/measure.mjs /tmp/tossa
```

The timing script leaves sound locked to isolate the renderer. To check the
audio, ride past the group, pause, then repeat with Crowd at zero.

## Spatial supporter calls

On the Tossa fixture click the canvas shortly after starting at 134 m. Listen
on headphones for a right-side “Vamos, vamos” near 178 m. The listener follows
the rider's heading, including in drone or TV views. The Tossa and Faucille groups use
one in three clusters. Race finishes also select two people behind opposite
barriers. A switch on the Crowd slider affects the voice and the applause.

The game loads a short mono MP3 when an audible caller comes within 38 m.
The recordings in `src/lib/audio/supporters` are original synthetic speech.
Spanish and Italian courses alternate local calls with occasional French.
Elsewhere some groups call in French and others only applaud. Web Audio
performs the spatial processing. A missing recording leaves applause intact.

## Passo Gardena

Open `/tools/alpine/?stage=gardena&m=21` and click the canvas for audio.
Look for the tricolour on the right at 50 m (“Vai, vai!”), then listen
for the second voice on the left at 178 m (“Forza! Dai, dai!”). Each
Gardena group has a caller. The route preview uses
`/ride/?w3dalpine=1#/route/tour-gardena`.

Run `STAGE=gardena FRAMES=150 node tools/alpine/measure.mjs /tmp/gardena before after after2 before2`
with the fixture server running to compare the original and broadcast scenes.

## Costa del Maresme

Open `/tools/alpine/?stage=maresme&m=21` and click the canvas for sound.
The first call comes from the shops on the right, the next from the
promenade on the left. Compare both views at 123 m with
`STAGE=maresme M=123 FRAMES=150 node tools/alpine/measure.mjs /tmp/maresme before after after2 before2`.
The app preview uses `/ride/?w3dcoast=1#/route/tour-maresme`.

## Uluru and the Jura vineyards

- Use `/tools/alpine/?stage=uluru&m=21` or `/ride/?w3doutback=1#/route/tour-uluru`.
- Use `/tools/alpine/?stage=revermont&m=1510` or
  `/ride/?w3djura=1&w3dstartM=1510#/route/world-jura-revermont`.
  This loads the Jura road network and the Revermont route, starting near Château-Chalon.
  The fixture skips the opening aerial shot so that both captures start on the road.

Click for sound. For measurements run the Maresme command with
`STAGE=uluru M=118` or `STAGE=revermont M=1510`, using separate output directories.

## Norway · Fjord Road

Open `/tools/alpine/?stage=norway&m=2206` and click for sound. The corresponding app route is
`/ride/?w3dfjord=1&w3dstartM=2206#/route/world-norway-valley`.
Past the church, look right toward the harbour between 2.35 and 2.42 km.
The ferry follows a continuous circuit, so its position depends on elapsed ride time.

Run `STAGE=norway M=2280 FRAMES=150 node tools/alpine/measure.mjs /tmp/norway before after after2 before2`
for a comparison on the church approach.

## Whole catalog

Use `/ride/?w3dbroadcast=1#/route/world-tuscany-loop` or put the same query before
the hash on any scenic stage or open world. Existing stage flags still work.
The review page takes a complete world course ID or a short tour stage name,
for example `?stage=world-tuscany-loop&m=168` or `?stage=galibier&m=35`.
These names also work with the STAGE environment variable in measure.mjs.

For the cherry avenue and Mount Fuji use `?stage=japan&m=398` or
`/ride/?w3dbroadcast=1&w3dstartM=398#/route/world-japan-valley`.
Run `STAGE=japan M=420 FRAMES=150 node tools/alpine/measure.mjs /tmp/fuji`
for the first group on the avenue.
