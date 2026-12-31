import { MathUtils } from 'three'

const { smoothstep: smooth } = MathUtils

type Point = { x: number; z: number }
type Summit = Point & { y: number }

// One fold line for the pasture surface and the boundary with bare rock.
function pastureSpur(east: number, north: number) {
  return Math.sin(east / 143 + north / 250) + 0.48 * Math.cos(east / 66 - north / 135)
}

// u and d measure distance along and across the road. Use them for the
// verge and terrace. Point and crest are in the same fixed map frame.
export function tourmaletGround(
  crest: Summit,
  point: Point,
  u: number,
  d: number,
  road: number,
  base: number,
) {
  const w = Math.abs(d)
  if (d < -6 && w < 2400) {
    // The road turns nearly perpendicular to the row axis below the
    // Géant. Sample the distant shoulder in map metres so it does not
    // fold up with the road or inherit the gradient on the descent.
    const far = smooth(w, 85, 360)
    const reach = 1 - smooth(Math.abs(u), 220 + 680 * far, 408 + 1200 * far)
    if (reach > 0) {
      const edge = 10 + 16 * (1 - smooth(Math.abs(u), 24, 61))
      const hollow = Math.min(154, Math.max(0, w - edge)) * (0.53 + 0.13 * Math.sin(0.024 * u + 0.018 * d))
      let y = road - 0.16 - hollow
      if (far > 0) {
        const east = point.x - crest.x
        const north = crest.z - point.z
        const spur = pastureSpur(east, north)
        const ridge = Math.sin(east / 275 - 0.72) + 0.3 * Math.cos(east / 78)
        const pasture = smooth(north, 90, 860) * (175 + 40 * spur)
        const summit = smooth(north, 540, 1530) * (193 + 77 * ridge)
        y += far * (crest.y - 78 + pasture + summit - y)
      }
      return base + reach * (1 - smooth(w, 1520, 2400)) * (y - base)
    }
  }
  if (d > 7 && d < 990) {
    // The road cuts almost straight down the grid at the east exit.
    // Set the distant bank in the same frame as the pasture, then
    // meet the verge at the local gradient of the road.
    const far = smooth(d, 105, 480)
    const k =
      Math.max(smooth(u, 13, 36), smooth(d, 27, 74) * smooth(u, -208 - 430 * far, -87)) *
      (1 - smooth(u, 169, 308 + 490 * far)) *
      (1 - smooth(d, 420, 990))
    if (k > 0) {
      const east = point.x - crest.x
      const south = point.z - crest.z
      // Beyond 10 m the rows run parallel to Z. Only cos(1.41)
      // of that length goes across the bank on the east tangent.
      const run = Math.min(d, 10) - 7 + Math.max(0, d - 10) * 0.16
      const near = road - 0.15 + run * (0.5 + 0.055 * Math.cos(south / 14)) - Math.max(0, d - 10) * 0.085
      const rib = Math.cos(east / 24 + south / 48) + 0.55 * Math.cos(east / 13 - south / 22)
      const bank = crest.y - 5 + (54 - east) * 0.38 + 2 * rib + Math.max(0, south - 180) * 0.22
      const hillside = near + smooth(d, 12, 45) * (bank - near)
      return base + k * (hillside - base)
    }
  }
  return base
}

export function tourmaletColour(crest: Summit, point: Point, u: number, d: number) {
  const w = Math.abs(d)
  if (d < -150 && d >= -1450 && Math.abs(point.x - crest.x) < 1210) {
    const east = point.x - crest.x
    const north = crest.z - point.z
    const spur = pastureSpur(east, north)
    if (north > 1100 + 145 * spur) return spur > 0 ? '#75797a' : '#636773'
    return spur > 0.64 ? '#85ab48' : spur < -0.8 ? '#2e6241' : '#508735'
  }
  if (w >= 4.2 && w <= 990 && Math.abs(u) < (w > 150 ? 912 : 345)) {
    // High summer pasture in the Bastan valley. Keep the compacted
    // summit forecourt and broken ribs of schist in the steep cut.
    if (w < 6 || (d > 0 && Math.abs(u) < 18 && w < 24)) return '#99958c'
    const rib = Math.sin(0.094 * u + 0.049 * d) + 0.61 * Math.cos(0.21 * u - 0.11 * d)
    if (d > 28 && d < 165 && rib > 0.78) return rib > 1.24 ? '#706e68' : '#98957f'
    if (w > 150) {
      const fold = Math.sin(0.014 * u - 0.007 * d) + 0.52 * Math.cos(0.033 * u + 0.018 * d)
      return fold > 1.17 ? '#788579' : fold > 0.34 ? '#669944' : fold < -0.75 ? '#245735' : '#487e36'
    }
    return rib > 0.29 ? '#58a542' : rib < -0.75 ? '#286638' : '#358638'
  }
}
