/**
 * `?debug=1` in the URL turns on small readouts for us and for testers (which routing server
 * answered, how long it took). Never for riders: nothing shown behind it is a rider feature
 */
export function isDebug(search: string = typeof window === 'undefined' ? '' : window.location.search): boolean {
  return new URLSearchParams(search).get('debug') === '1'
}
