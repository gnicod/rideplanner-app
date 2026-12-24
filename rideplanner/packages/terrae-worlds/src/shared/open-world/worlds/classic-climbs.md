# Belgian Classics profiles

The ride uses a single set of heights for each climb in free rides, stages and
races. The distances, mean grades and steepest ramps below are calibration
targets. The terrain survey supplies the shape between them. The geographic
positions of the climbs within each world and the connecting roads are fictional.

| Climb | Length | Mean | Peak | Centre of peak in the simulation |
| --- | ---: | ---: | ---: | ---: |
| Côte de Stockeu | 1,100 m | 12.5% | 20% | 684 m |
| Côte de La Redoute | 1,600 m | 9.4% | 20% | 1,144 m |
| Mur de Huy | 1,300 m | 9.6% | 19% | 916 m |
| Koppenberg | 600 m | 11.6% | 22% | 296 m |
| Oude Kwaremont | 2,200 m | 4% | 11.6% | 836 m |
| Paterberg | 360 m | 12.9% | 20.3% | 244 m |

## Race references

- [Liège–Bastogne–Liège 2026](https://www.liege-bastogne-liege.be/en/stage-1)
  gives the lengths, mean grades and summit altitudes for Stockeu at the
  Merckx monument and La Redoute at the race turn. Peak references are
  [Stockeu, page 20](https://www.velo-liberte.be/wp-content/uploads/2025/05/CYCLO_PVTT_2025001.pdf#page=20)
  and [the 1.6 km La Redoute ascent](https://de.wikipedia.org/wiki/L%C3%BCttich%E2%80%93Bastogne%E2%80%93L%C3%BCttich_2025).
- [La Flèche Wallonne 2026](https://www.la-fleche-wallonne.be/en/stage-1)
  lists 9.6% for the first two passes and 10% for the finish. We use 9.6%
  and 19% as in the [detailed Mur de Huy profile](https://cdn.cyclingstage.com/images/la-fleche-wallonne/2021/mur-de-huy.jpg).
- [Ronde van Vlaanderen 2026, men's roadbook, pages 26–27](https://www.rondevanvlaanderen.be/en/files/6e6ffc6a-2e8b-11f1-9f83-0050569301fd/1775131181#page=26)
  gives lengths, mean and maximum grades, and cobbled distances. The final
  1,500 m of Oude Kwaremont are cobbled.

## Survey and calibration

Roads © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under ODbL. The signed way IDs in classic-climbs.ts give the order and
direction used on 2026-12-24. Sample along the uphill centreline. Use the
first 1,600 m of La Redoute and the first 1,300 m at Huy. On the Koppenberg
start at the low point 50 m into the trace, after the approach.

- [Service public de Wallonie (SPW), Relief de la Wallonie, Modèle numérique de terrain 2021–2022](https://geodata.wallonie.be/id/a004e570-99d6-4fe5-b83d-49b774409278)
  (2024-01-23). In EPSG:3812, take a sample every 2 m from the
  [0.5 m raster](https://geoservices.wallonie.be/arcgis/rest/services/RELIEF/WALLONIE_MNT_2021_2022/MapServer).
- [Digitaal Vlaanderen, Digitaal Hoogtemodel Vlaanderen II, DTM, raster, 1 m](https://metadata.vlaanderen.be/srv/api/records/f52b1a13-86bc-4b64-8256-88cc0d1a8735).
  In EPSG:31370, interpolate bilinearly at 1 m intervals from DHMVII_DTM_1m
  on the [DHMV coverage service](https://geo.api.vlaanderen.be/DHMV/wcs?service=WCS&request=GetCapabilities).

Rescale distance to the race length and relative LiDAR heights to the race
rise (length times mean grade). Interpolate every 4 m. Fit interval grades
in percent by minimizing the sum of squared elevation residuals in metres
plus 0.085 times the sum of squared grade differences. Limit changes to
1.09 percentage points per step. Allow the dip of up to −2% on the
Kwaremont. Hold the peak over eight steps around the steepest sustained
32 m of the survey so the 25 m riding window reaches the target. Round to
basis points and allocate any remainder to the largest fractional parts,
keeping the exact total rise.

Summit heights anchor the profiles vertically. Race figures are rounded,
and LiDAR measures terrain. The resulting ramps are a reconstruction,
with no claim of survey accuracy at every metre. The regression tests in
src/lib/free-ride/classics.test.ts exercise the ride projection, grade
window, length, peak position, mean, cobbles and junctions.
