// "Try a sample": the Route Check on a route we built ourselves, for a visitor without a file.
// The line is our own (config/check-sample.gpx, built by backend/scripts/build-check-sample.mjs
// from the curated Alpe d'Huez sides plus one routed valley leg, OpenStreetMap data), with
// heights, so the card shows "The file says" too. It loads as its own small chunk, only when
// asked for, and goes through the same check as a dropped file. Labelled as a sample on the
// card, counted as check_sample (not check_started)

/** The sample's file name: how a check knows it is the sample (also after a login round trip) */
export const SAMPLE_FILE_NAME = 'rideplanner-sample-alpe-d-huez.gpx'

export function isSampleFile(name: string | undefined): boolean {
  return name === SAMPLE_FILE_NAME
}

const samples = import.meta.glob<string>('../config/check-sample*.gpx', { query: '?raw', import: 'default' })
const load = samples['../config/check-sample.gpx']
export const hasSample = Boolean(load)

/** The sample as a file, read like any dropped GPX */
export async function loadSampleFile(): Promise<File> {
  if (!load) throw new Error('No sample route installed')
  const text = await load()
  return new File([text], SAMPLE_FILE_NAME, { type: 'application/gpx+xml' })
}
