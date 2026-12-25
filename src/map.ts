// Kartfrågan: kartbitarna, avstånd och poäng efter avstånd.
// Rena funktioner utan Firebase och utan kartbibliotek, så att de kan testas och
// användas av poängräkningen.
import type { LatLng, MapRegion } from './types'

/** [[syd, väst], [nord, öst]] i grader. */
export type MapBounds = [[number, number], [number, number]]

export type MapRegionInfo = {
  label: string
  /** Området som kartan visar från början. */
  bounds: MapBounds
  /** Avstånd i km för 3, 2 och 1 poäng. Längre bort ger 0. */
  tiersKm: readonly [number, number, number]
}

export const MAP_REGIONS: Record<MapRegion, MapRegionInfo> = {
  world: { label: 'Världen', bounds: [[-58, -180], [78, 180]], tiersKm: [500, 1500, 3000] },
  europe: { label: 'Europa', bounds: [[34, -25], [71.5, 45]], tiersKm: [150, 400, 800] },
  nordic: { label: 'Norden', bounds: [[54, 4], [71.5, 32]], tiersKm: [75, 200, 400] },
  sweden: { label: 'Sverige', bounds: [[55, 10.5], [69.2, 24.3]], tiersKm: [25, 75, 150] },
}

export const MAP_REGION_ORDER: readonly MapRegion[] = ['world', 'europe', 'nordic', 'sweden']

/** Högsta poängen på en kartfråga, samma som för årtal. */
export const MAP_POINTS = 3

export function isMapRegion(value: unknown): value is MapRegion {
  return typeof value === 'string' && value in MAP_REGIONS
}

/** Sant för en giltig punkt: lat −90…90 och lng −180…180. */
export function isLatLng(value: unknown): value is LatLng {
  if (!value || typeof value !== 'object') return false
  const { lat, lng } = value as Record<string, unknown>
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

/** Kartbiten i ett facit, eller Världen om den saknas. */
export function regionOf(value: unknown): MapRegion {
  const region = value && typeof value === 'object' ? (value as { region?: unknown }).region : undefined
  return isMapRegion(region) ? region : 'world'
}

/** Jordens medelradie i km. */
const EARTH_RADIUS_KM = 6371

/** Storcirkelavståndet mellan två punkter i km (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Poäng för ett avstånd på en kartbit: 3, 2 eller 1 inom stegen, annars 0. */
export function pointsForDistance(km: number, region: MapRegion): number {
  const [three, two, one] = MAP_REGIONS[region].tiersKm
  if (!(km >= 0)) return 0
  if (km <= three) return 3
  if (km <= two) return 2
  if (km <= one) return 1
  return 0
}

/** Avrundar till 4 decimaler (ungefär 10 m), som svaren sparas. Longituden hålls inom −180…180. */
export function roundLatLng(point: LatLng): LatLng {
  const round = (n: number) => Math.round(n * 10_000) / 10_000
  const lng = ((((point.lng + 180) % 360) + 360) % 360) - 180
  return { lat: round(Math.min(90, Math.max(-90, point.lat))), lng: round(lng) }
}

/** ”120 km”, ”1 450 km”, eller ”under 1 km”, med svenska tusentalsavgränsare. */
export function formatKm(km: number): string {
  if (km < 1) return 'under 1 km'
  const rounded = km < 100 ? Math.round(km) : Math.round(km / 10) * 10
  return `${rounded.toLocaleString('sv-SE')} km`
}

/** ”3 p inom 500 km · 2 p inom 1 500 km · 1 p inom 3 000 km” */
export function tiersText(region: MapRegion): string {
  const [three, two, one] = MAP_REGIONS[region].tiersKm
  return `3 p inom ${formatKm(three)} · 2 p inom ${formatKm(two)} · 1 p inom ${formatKm(one)}`
}
