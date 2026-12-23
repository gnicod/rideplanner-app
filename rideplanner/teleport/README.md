# Terrae road explorer

From the Rideplanner frontend directory run `npm run world:teleport` and open
http://localhost:5189/. This standalone Vite entry runs the packaged V2 engine
and cycling plugin. It does not start a workout or write to an account.

Zoom or click anywhere on the world map. The globe button returns to the
overview. The URL hash stores the map position, for example
http://localhost:5189/#15/41.40424/2.14120. The six regression locations
are shortcuts. **Go to map centre** picks the point at the centre of the view.

Near an inland lake, the demo opens in drone view. Switch to **Chase** to
follow the rider. A link with `?ride` starts at the map centre. Add
`&camera=drone` or `&camera=chase` to force a particular view, for example
http://localhost:5189/?ride&camera=drone#13/45.74409/5.88795.

The demo tries to start a ride on a mapped road within about 600 m. With
no suitable route it opens a pitched MapLibre terrain preview instead. Drag
to explore, then press **Map** or Escape to pick another point. A V2 ride
starts paused and can take a minute to build in dense cities. Drag to look
around, scroll to zoom, switch cameras, change the light or toggle rain.
**Ride** applies 230 W on an automatically generated route of about 3 km.

Internet access is required. The basemap uses OpenFreeMap. The loopback server
prefers existing Rideplanner test tiles in `~/.cache/rideplanner-tiles`
(override with `RIDEPLANNER_TILE_CACHE`). For missing roads it builds a preview
graph from OpenFreeMap transportation geometry. Elevation comes from Mapzen
Terrarium on AWS. Tile providers receive requests for the areas being viewed.
Optional high-resolution and vegetation layers still depend on local coverage.
The preview approximates junctions, access and one-way rules. Use it for
rendering tests only. Coordinates beyond Web Mercator coverage are unavailable.

With Playwright installed in e2e and the server running, use
`node e2e/scripts/teleport.mjs` to check all six centres, or append zero-based
indices for specific ones. Use `node e2e/scripts/teleport.mjs --world` for
the ocean, Lac du Bourget, Barcelona and San Francisco. Run `npx tsc -p teleport` for type checking.

Use `?ride&camera=chase&start=190#16.1/47.129847/5.688098` to open the
Étrepigney junction. The optional `start` distance is in metres along the
initial ride. Subsequent map clicks start at zero. The magenta centre line
follows the selected route through gaps in the white shoulder markings.

### Road placement checks

These starts cover Étrepigney and nine randomly sampled rural roads. The
route can change as the upstream tiles change. Check the magenta guide in
chase view and switch to drone view to see the whole junction.

| Start | What to check |
| --- | --- |
| [Étrepigney](http://localhost:5189/?ride&camera=chase&start=175#16.1/47.129847/5.688098) | Roundabout and the descent around 318 m |
| [Norway](http://localhost:5189/?ride&camera=chase#16/61.709542/9.40295) | Switchback in the first 20 m and short links at 849 m and 1563 m |
| [Japan](http://localhost:5189/?ride&camera=chase&start=1030#16/36.240293/137.833405) | Track joining the main road |
| [Australia](http://localhost:5189/?ride&camera=chase&start=990#16/-36.747292/146.970479) | Narrow tracks at different heights |
| [New Zealand](http://localhost:5189/?ride&camera=drone&start=920#16/-44.489147/169.952332) | Long mapped segments and bends |
| [Tuscany](http://localhost:5189/?ride&camera=chase&start=2440#16/43.196495/11.602222) | Turn on a narrow track |
| [Chile](http://localhost:5189/?ride&camera=drone#16/-40.319804/-72.463911) | Road placement along long curves |
| [Spain](http://localhost:5189/?ride&camera=chase#16/42.709013/-0.790887) | Early bends and elevation changes |
| [Kenya](http://localhost:5189/?ride&camera=chase#16/-0.631664/36.427467) | Sloping rural roads |
| [Vermont](http://localhost:5189/?ride&camera=drone#16/44.379277/-72.77347) | Road continuity across tiles |
| [Rio de Janeiro](http://localhost:5189/?ride&camera=chase&start=2010#16/-22.965/-43.18) | Tunnel entrances near 2033 m and 2358 m, wheel contact and guide continuity |
| [Tokyo](http://localhost:5189/?ride&camera=chase&start=2600#16/35.6827/139.761) | Bridge clearance above the lower road |
