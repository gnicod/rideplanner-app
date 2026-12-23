/**
 * User-Agent sent to every third-party API. Node's fetch sends `User-Agent: node`, which
 * overpass-api.de answers with 406, and public OSM services ask clients to identify themselves
 */
export const DEFAULT_USER_AGENT = 'RidePlanner/1.0'

export const USER_AGENT_HEADERS: Record<string, string> = { 'User-Agent': DEFAULT_USER_AGENT }
