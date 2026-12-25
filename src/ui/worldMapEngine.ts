// Kartan bakom WorldMap: Leaflet med land- och gränslinjer från world-atlas och
// de större sjöarna (Natural Earth, public domain). Inga kartbrickor och ingen karttjänst – allt
// följer med bygget. Laddas med import() först när en kartfråga visas, så att
// kvällar utan kartfrågor inte hämtar varken Leaflet eller kartdatan.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { feature, mesh } from 'topojson-client'
import type { FeatureCollection, MultiLineString, Position } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
// Som en egen fil i bygget (?url), som hämtas när kartan visas första gången.
import countriesUrl from 'world-atlas/countries-50m.json?url'
// Sjöarna, byggda med scripts/build-lakes.mjs.
import lakesUrl from '../assets/lakes-50m.json?url'
import { MAP_REGIONS } from '../map'
import type { LatLng, MapRegion } from '../types'

export type MapPin = {
  point: LatLng
  /** `mine` = gästens nål, `correct` = rätt plats, `answer` = någon annans svar (rättningen hos admin). */
  kind: 'mine' | 'correct' | 'answer'
  /** Visas när man trycker på nålen, t.ex. lagets namn. */
  label?: string
}

export type MapRings = { center: LatLng; radiiKm: readonly number[] }

export type MapView = {
  setPins: (pins: readonly MapPin[]) => void
  setRings: (rings: MapRings | null) => void
  /**
   * Zoomar så att alla punkter och den yttersta poängringen syns, eller till
   * kartbiten om det inte finns något att visa. En ensam punkt utan ringar
   * flyttar bara kartan dit om punkten inte syns.
   */
  fit: (points: readonly LatLng[]) => void
  destroy: () => void
}

type Options = {
  region: MapRegion
  onPick?: (point: LatLng) => void
}

/** Färgerna från tokens.css. Canvas kan inte läsa CSS-variabler, så de läses en gång här. */
function colors(element: HTMLElement) {
  const style = getComputedStyle(element)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    land: read('--color-surface-2', 'gray'),
    border: read('--color-border', 'black'),
    coast: read('--color-text-faint', 'black'),
    gold: read('--color-gold', 'gold'),
    mine: read('--color-rose', 'salmon'),
    answer: read('--color-text-muted', 'white'),
    outline: read('--color-bg', 'black'),
  }
}

type CountriesTopology = Topology<{ countries: GeometryCollection }>
type Geometry = { land: FeatureCollection; borders: MultiLineString; lakes: FeatureCollection }

type Ring = Position[]
const jumps = (ring: Ring) => ring.some((p, i) => i > 0 && Math.abs(p[0]! - ring[i - 1]![0]!) > 180)

/**
 * Kartdatan är gjord för en jordglob: ringar som går över datumgränsen (t.ex.
 * Ryssland och Fiji) hoppar från 180° till −180°, vilket blir ett streck tvärs
 * över en platt karta. Sådana ringar flyttas österut, så att de fortsätter
 * förbi 180°. Antarktis, som går runt hela polen, lämnas som den är.
 */
function unwrapRing(ring: Ring): Ring {
  if (!jumps(ring) || ring.some((p) => p[1]! < -85)) return ring
  return ring.map(([lng, lat]) => [lng! < 0 ? lng! + 360 : lng!, lat!])
}

function unwrapLand(collection: FeatureCollection): FeatureCollection {
  return {
    ...collection,
    features: collection.features.map((f) => {
      const g = f.geometry
      if (g?.type === 'Polygon') return { ...f, geometry: { ...g, coordinates: g.coordinates.map(unwrapRing) } }
      if (g?.type === 'MultiPolygon') return { ...f, geometry: { ...g, coordinates: g.coordinates.map((poly) => poly.map(unwrapRing)) } }
      return f
    }),
  }
}

/** Gränslinjer som går över datumgränsen delas där, i stället för att dras tvärs över kartan. */
function splitLines(lines: MultiLineString): MultiLineString {
  const out: Position[][] = []
  for (const line of lines.coordinates) {
    let part: Position[] = []
    line.forEach((p, i) => {
      if (i > 0 && Math.abs(p[0]! - line[i - 1]![0]!) > 180) {
        if (part.length > 1) out.push(part)
        part = []
      }
      part.push(p)
    })
    if (part.length > 1) out.push(part)
  }
  return { ...lines, coordinates: out }
}

// Samma geometri för alla kartor på sidan; hämtas en gång.
let geometry: Promise<Geometry> | null = null

function fetchJson<T>(url: string): Promise<T> {
  return fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Kartan kunde inte hämtas (${res.status})`)
    return res.json() as Promise<T>
  })
}

/** Hämtar land, gränser och sjöar. Misslyckas hämtningen provas den igen nästa gång. */
export function loadGeometry(): Promise<Geometry> {
  geometry ??= Promise.all([fetchJson<CountriesTopology>(countriesUrl), fetchJson<FeatureCollection>(lakesUrl)])
    .then(([topology, lakes]) => ({
      land: unwrapLand(feature(topology, topology.objects.countries)),
      borders: splitLines(mesh(topology, topology.objects.countries, (a, b) => a !== b)),
      lakes,
    }))
    .catch((error: unknown) => {
      geometry = null
      throw error
    })
  return geometry
}

const toBounds = (region: MapRegion) => L.latLngBounds(MAP_REGIONS[region].bounds)

/** Skapar kartan i `element`. Land, gränser och sjöar måste vara hämtade (loadGeometry). */
export function createMap(element: HTMLElement, { land, borders, lakes }: Geometry, { region, onPick }: Options): MapView {
  const c = colors(element)
  const map = L.map(element, {
    preferCanvas: true,
    attributionControl: false,
    zoomControl: true,
    zoomSnap: 0.25,
    minZoom: 1,
    maxZoom: 12,
    maxBounds: L.latLngBounds([[-85, -200], [85, 200]]),
    maxBoundsViscosity: 0.8,
    worldCopyJump: false,
    // Ett tryck med fingret ska sätta nålen direkt, inte vänta på dubbeltryck.
    doubleClickZoom: false,
    // Kartan sitter ofta mitt på en lång sida: scrollhjulet ska scrolla sidan tills man har klickat i kartan.
    scrollWheelZoom: false,
  })
  map.fitBounds(toBounds(region), { animate: false })
  map.on('click focus', () => map.scrollWheelZoom.enable())
  map.on('mouseout blur', () => map.scrollWheelZoom.disable())

  L.geoJSON(land, {
    interactive: false,
    style: { fillColor: c.land, fillOpacity: 1, color: c.coast, weight: 0.8 },
  }).addTo(map)
  L.geoJSON(borders, { interactive: false, style: { color: c.border, weight: 0.8, fill: false } }).addTo(map)
  // Sjöarna i havets färg, efter gränserna så att gränslinjerna inte syns över vattnet.
  L.geoJSON(lakes, {
    interactive: false,
    style: { fillColor: c.outline, fillOpacity: 1, color: c.coast, weight: 0.6 },
  }).addTo(map)

  const ringLayer = L.layerGroup().addTo(map)
  let currentRings: MapRings | null = null
  const pinLayer = L.layerGroup().addTo(map)

  if (onPick) {
    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng.wrap()
      onPick({ lat, lng })
    })
  }

  const pinStyle = (kind: MapPin['kind']): L.CircleMarkerOptions => {
    if (kind === 'correct') return { radius: 9, color: c.outline, weight: 2, fillColor: c.gold, fillOpacity: 1 }
    if (kind === 'mine') return { radius: 9, color: c.outline, weight: 2, fillColor: c.mine, fillOpacity: 1 }
    return { radius: 6, color: c.outline, weight: 1.5, fillColor: c.answer, fillOpacity: 0.9 }
  }

  return {
    setPins(pins) {
      pinLayer.clearLayers()
      // Rätt plats och gästens egen nål ritas sist, ovanpå de andras.
      const order = { answer: 0, mine: 1, correct: 2 }
      for (const pin of [...pins].sort((a, b) => order[a.kind] - order[b.kind])) {
        const marker = L.circleMarker([pin.point.lat, pin.point.lng], { ...pinStyle(pin.kind), interactive: !!pin.label })
        if (pin.label) marker.bindTooltip(pin.label, { direction: 'top', offset: [0, -8] })
        marker.addTo(pinLayer)
      }
    },
    setRings(rings) {
      ringLayer.clearLayers()
      currentRings = rings
      if (!rings) return
      // Störst först, så att de mindre ringarna hamnar ovanpå.
      ;[...rings.radiiKm]
        .sort((a, b) => b - a)
        .forEach((km, i, all) => {
          L.circle([rings.center.lat, rings.center.lng], {
            radius: km * 1000,
            interactive: false,
            color: c.gold,
            weight: 1.5,
            opacity: 0.9,
            fillColor: c.gold,
            fillOpacity: 0.08 + (0.1 * i) / Math.max(1, all.length - 1),
          }).addTo(ringLayer)
        })
    },
    fit(points) {
      const bounds = L.latLngBounds([])
      points.forEach((p) => bounds.extend([p.lat, p.lng]))
      // Med poängringar ska hela den yttersta ringen synas, så att man ser hur nära man var.
      if (currentRings && currentRings.radiiKm.length > 0) {
        const outer = Math.max(...currentRings.radiiKm)
        bounds.extend(L.latLng(currentRings.center.lat, currentRings.center.lng).toBounds(outer * 2000))
      }
      if (!bounds.isValid()) {
        map.fitBounds(toBounds(region))
        return
      }
      // En ensam punkt utan ringar (admins rätta plats): flytta bara dit om den inte syns, och behåll zoomen.
      if (points.length === 1 && !currentRings) {
        if (!map.getBounds().contains(bounds)) map.panTo(bounds.getCenter(), { animate: false })
        return
      }
      map.fitBounds(bounds.pad(0.15), { maxZoom: 9, animate: false })
    },
    destroy() {
      map.remove()
    },
  }
}
