/** One road of the answer: node indexes into `ids`/`c`, and what the free ride reads */
export interface RoadWay {
  id: number
  /** Indexes into the answer's node arrays, in way order */
  n: number[]
  /** highway=* */
  k: string
  name?: string
  ref?: string
  surface?: string
  /** For a bike: 1 forward only, -1 backward only (absent: both ways) */
  ow?: 1 | -1
  /** Part of a roundabout */
  rb?: 1
  /** bridge=* (not 'no'): the way is a bridge, straight between its end nodes */
  br?: 1
  /** tunnel=* (not 'no', building_passage included): the way is a tunnel */
  tu?: 1
  /** layer=* when it parses as a number (vertical order at crossings) */
  layer?: number
}

export interface RoadsGraph {
  z: number
  x: number
  y: number
  /** OSM node ids */
  ids: number[]
  /** Node positions, flat [lng, lat, lng, lat, ...] in micro-degrees (integers) */
  c: number[]
  ways: RoadWay[]
}
