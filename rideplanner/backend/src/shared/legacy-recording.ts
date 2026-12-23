// v1.374.0 (dc800f1) first introduced finished_trainer. Before it the only native
// ride writer was the sensor recorder. Slider rides never started it. Restore
// generated UUID suffixes instead of the recorder's five base-36 characters.
export const FIRST_MARKED_BUILD = Date.parse('2026-12-22T01:43:10Z')

export function legacyRecorder(id: string, route: string, start: number, saved: number) {
  return start > 0 && start <= saved && saved < FIRST_MARKED_BUILD &&
    /^ride-\d{13}-[a-z0-9]{5}$/.test(id) && id.split('-')[1] === String(start) &&
    (route === 'around-world-v1' || /^[1-9]\d*:\d+:[a-z0-9]{1,7}$/.test(route))
}
