import type { StageRaceDuration } from './world-stage-races'
import type { Heading } from '../../packages/terrae-worlds'
import { useMemo, useSyncExternalStore } from 'react'

// The ride app's router: the URL hash (#/, #/route/<id>, #/race/new, #/race/<id>,
// #/race/<id>/stage/<n>, #/progress, #/garage, #/whats-new, #/free). A hash keeps every screen on the one page nginx and the
// service worker serve (/ride/index.html), and keeps ?ff= in the query.

export const menuPages = ['ride', 'train', 'rider', 'profile', 'devices', 'bike', 'passport', 'settings', 'scenery', 'preferences', 'connections', 'goals', 'readiness'] as const
export type MenuPage = typeof menuPages[number]

export type RideRoute =
  | { name: 'home'; page?: MenuPage | 'worlds' | 'routes' | 'coach' | 'workouts' | 'races' | 'season' | 'raceCalendar' | 'raceTours' | 'ucr' | 'ucrTeams' | 'palmares' | 'rivals' | 'progress' | 'activities' | 'training' | 'recovery' | 'performance' }
  | { name: 'route'; id: string; fromRace?: string; start?: Heading }
  | { name: 'scenic'; id: string; race?: boolean }
  | { name: 'raceNew'; tour?: string; minutes?: StageRaceDuration; preset?: 'world-icons' | 'dreamscapes' | 'catalunya' | 'jura' | 'tdf'; scenic?: string; calendar?: string; calendarYear?: number }
  | { name: 'race'; id: string }
  | { name: 'seasonStage' }
  | { name: 'stage'; id: string; n: number }
  | { name: 'ucrRider'; id: string }
  | { name: 'garage' }
  | { name: 'whatsNew' }
  | { name: 'around'; start?: string }
  | { name: 'free' }
  | { name: 'strava'; id: string }

export function parseHash(hash: string): RideRoute {
  const h = hash.replace(/^#/, '')
  if (h === '/races/season' || h === '/races/season/') return { name: 'home', page: 'season' }
  if (h === '/races/season/ride') return { name: 'seasonStage' }
  for (const page of menuPages) {
    if (h === '/' + page || h === '/' + page + '/') return { name: 'home', page }
  }
  if (/^\/(?:history|progress)\/?$/.test(h)) return { name: 'home', page: 'progress' }
  for (const page of ['training', 'recovery', 'performance'] as const) {
    if (h === '/progress/' + page || h === '/progress/' + page + '/') return { name: 'home', page }
  }
  if (/^\/progress\/activities\/?$/.test(h)) return { name: 'home', page: 'activities' }
  if (/^\/coach\/?$/.test(h)) return { name: 'home', page: 'coach' }
  if (h === '/workouts' || h === '/workouts/') return { name: 'home', page: 'workouts' }
  if (h === '/worlds' || h === '/worlds/') return { name: 'home', page: 'worlds' }
  if (h === '/setup') return { name: 'garage' }
  if (h === '/routes' || h === '/races' || h === '/races/') {
    return { name: 'home', page: h === '/routes' ? 'routes' : 'races' }
  }
  if (/^\/races\/tours\/?$/.test(h)) return { name: 'home', page: 'raceTours' }
  if (/^\/races\/calendar\/?$/.test(h)) return { name: 'home', page: 'raceCalendar' }
  if (/^\/races\/rivals\/?$/.test(h)) return { name: 'home', page: 'rivals' }
  if (/^\/races\/ucr\/?$/.test(h)) return { name: 'home', page: 'ucr' }
  if (/^\/ucr\/teams\/?$/.test(h)) return { name: 'home', page: 'ucrTeams' }
  if (/^\/ucr\/palmares\/?$/.test(h)) return { name: 'home', page: 'palmares' }
  const ucrRider = h.match(/^\/ucr\/rider\/([^/?#]+)\/?$/)
  if (ucrRider) return { name: 'ucrRider', id: decodeURIComponent(ucrRider[1]) }
  if (h === '/ucr' || h === '/ucr/') return { name: 'home', page: 'ucr' }
  const strava = h.match(/^\/strava(?:\/(ride-\d{10,16}-[a-z0-9]{1,10}))?$/)
  if (strava) return { name: 'strava', id: strava[1] ?? '' }
  const around = h.match(/^\/around(?:\/([a-z]+))?\/?$/)
  if (around) return { name:'around', start:around[1] }
  const custom = h.match(/^\/route\/(world-[a-z-]+-free)\?(.+)$/)
  if (custom) {
    const query = new URLSearchParams(custom[2])
    const road = query.get('road')
    const s = Number(query.get('s'))
    const dir = Number(query.get('dir'))
    if (road && Number.isFinite(s) && s > 0 && (dir === 1 || dir === -1)) {
      return { name: 'route', id: custom[1], start: { road, s, dir } }
    }
    return { name: 'route', id: custom[1] }
  }
  let m = h.match(/^\/route\/([^/?#]+)\/?$/)
  if (m) return { name: 'route', id: decodeURIComponent(m[1]) }
  m = h.match(/^\/tour\/([a-z0-9-]+)\/?(?:\?(.+))?$/)
  if (m) {
    const minutes = Number(new URLSearchParams(m[2]).get('minutes'))
    if (minutes === 20 || minutes === 30 || minutes === 45) return { name: 'raceNew', tour: m[1], minutes }
    return { name: 'raceNew', tour: m[1] }
  }
  m = h.match(/^\/race\/([^/?#]+)\/practice\/([^/?#]+)\/?$/)
  if (m) return { name: 'route', id: decodeURIComponent(m[2]), fromRace: decodeURIComponent(m[1]) }
  m = h.match(/^\/scenic\/([^/?#]+)\/?(\?race=1)?$/)
  if (m) return { name: 'scenic', id: decodeURIComponent(m[1]), ...(m[2] ? { race: true } : {}) }
  m = h.match(/^\/race\/new\/?(?:\?(.+))?$/)
  if (m) {
    const q = m[1] ? new URLSearchParams(m[1]) : null
    const preset = q?.get('preset')
    const scenic = q?.get('scenic')
    const calendar = q?.get('calendar')
    const minutes = Number(q?.get('minutes'))
    const yearRaw = Number(q?.get('year'))
    const calendarYear = Number.isInteger(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100 ? yearRaw : undefined
    return {
      name: 'raceNew',
      ...(preset === 'world-icons' || preset === 'dreamscapes' || preset === 'catalunya' || preset === 'jura' || preset === 'tdf' ? { preset } : {}),
      ...(scenic ? { scenic } : {}),
      ...(calendar ? { calendar } : {}),
      ...(calendar && (minutes === 20 || minutes === 30 || minutes === 45) ? { minutes } : {}),
      ...(calendarYear !== undefined ? { calendarYear } : {}),
    }
  }
  if (/^\/garage\/?$/.test(h)) return { name: 'garage' }
  if (/^\/whats-new\/?$/.test(h)) return { name: 'whatsNew' }
  if (/^\/free\/?$/.test(h)) return { name: 'free' }
  m = h.match(/^\/race\/([^/?#]+)\/stage\/(\d+)\/?$/)
  if (m) return { name: 'stage', id: decodeURIComponent(m[1]), n: Number(m[2]) }
  m = h.match(/^\/race\/([^/?#]+)\/?$/)
  if (m) return { name: 'race', id: decodeURIComponent(m[1]) }
  return { name: 'home' }
}

export function hrefFor(route: RideRoute): string {
  switch (route.name) {
    case 'route': {
      if (route.fromRace) return `#/race/${encodeURIComponent(route.fromRace)}/practice/${encodeURIComponent(route.id)}`
      const path = `#/route/${encodeURIComponent(route.id)}`
      if (!route.start) return path
      const { road, s, dir } = route.start
      return path + '?' + new URLSearchParams({ road, s: String(s), dir: String(dir) })
    }
    case 'scenic': return `#/scenic/${encodeURIComponent(route.id)}${route.race ? '?race=1' : ''}`
    case 'raceNew':
      if (route.tour) return `#/tour/${route.tour}` + (route.minutes ? `?minutes=${route.minutes}` : '')
      if (route.calendar) {
        const y = route.calendarYear ? `&year=${route.calendarYear}` : ''
        const length = route.minutes ? '&minutes=' + route.minutes : ''
        return `#/race/new?calendar=${encodeURIComponent(route.calendar)}${y}${length}`
      }
      if (route.preset) return `#/race/new?preset=${route.preset}`
      if (route.scenic) return `#/race/new?scenic=${encodeURIComponent(route.scenic)}`
      return '#/race/new'
    case 'garage': return '#/garage'
    case 'whatsNew': return '#/whats-new'
    case 'around': return '#/around' + (route.start ? '/' + route.start : '')
    case 'strava': return '#/strava/' + route.id
    case 'free': return '#/free'
    case 'race': return `#/race/${encodeURIComponent(route.id)}`
    case 'seasonStage': return '#/races/season/ride'
    case 'stage': return `#/race/${encodeURIComponent(route.id)}/stage/${route.n}`
    case 'ucrRider': return `#/ucr/rider/${encodeURIComponent(route.id)}`
    case 'home':
      if (route.page === 'raceTours') return '#/races/tours'
      if (route.page === 'season') return '#/races/season'
      if (route.page === 'raceCalendar') return '#/races/calendar'
      if (route.page === 'ucrTeams') return '#/ucr/teams'
      if (route.page === 'palmares') return '#/ucr/palmares'
      if (route.page === 'rivals') return '#/races/rivals'
      return route.page && ['activities', 'training', 'recovery', 'performance'].includes(route.page)
        ? '#/progress/' + route.page : route.page ? `#/${route.page}` : '#/'
  }
}

export function navigate(route: RideRoute): void {
  window.location.hash = hrefFor(route)
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const read = () => window.location.hash

export function useHashRoute(): RideRoute {
  const hash = useSyncExternalStore(subscribe, read, () => '')
  return useMemo(() => parseHash(hash), [hash])
}
