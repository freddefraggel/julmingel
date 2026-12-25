import { describe, expect, it } from 'vitest'
import { distanceKm, formatKm, isLatLng, MAP_REGIONS, pointsForDistance, regionOf, roundLatLng, tiersText } from './map'
import { maxPointsFor, pointsFor, score } from './scoring'
import type { MapCorrect, MapRegion } from './types'

const STOCKHOLM = { lat: 59.3293, lng: 18.0686 }
const GOTEBORG = { lat: 57.7089, lng: 11.9746 }
const LONDON = { lat: 51.5074, lng: -0.1278 }
const SAAS_FEE = { lat: 46.1081, lng: 7.9283 }

describe('avstånd', () => {
  it('räknar storcirkelavståndet i km', () => {
    expect(distanceKm(STOCKHOLM, STOCKHOLM)).toBe(0)
    expect(distanceKm(STOCKHOLM, GOTEBORG)).toBeCloseTo(398, -1)
    expect(distanceKm(STOCKHOLM, LONDON)).toBeCloseTo(1434, -1)
    // Över datumgränsen: Fiji till Samoa är ungefär 1 150 km, inte ett varv runt jorden.
    expect(distanceKm({ lat: -17.7, lng: 178.1 }, { lat: -13.8, lng: -171.8 })).toBeLessThan(1200)
  })

  it('formaterar avstånd på svenska', () => {
    expect(formatKm(0.4)).toBe('under 1 km')
    expect(formatKm(42.4)).toBe('42 km')
    expect(formatKm(1434)).toBe(`1${'\u00a0'}430 km`)
  })
})

describe('poäng efter avstånd', () => {
  it.each(Object.entries(MAP_REGIONS) as [MapRegion, (typeof MAP_REGIONS)[MapRegion]][])('%s: 3, 2, 1 och 0 p vid stegen', (region, info) => {
    const [three, two, one] = info.tiersKm
    expect(pointsForDistance(0, region)).toBe(3)
    expect(pointsForDistance(three, region)).toBe(3)
    expect(pointsForDistance(three + 0.1, region)).toBe(2)
    expect(pointsForDistance(two, region)).toBe(2)
    expect(pointsForDistance(two + 0.1, region)).toBe(1)
    expect(pointsForDistance(one, region)).toBe(1)
    expect(pointsForDistance(one + 0.1, region)).toBe(0)
  })

  it('världen: 500, 1 500 och 3 000 km', () => {
    expect(MAP_REGIONS.world.tiersKm).toEqual([500, 1500, 3000])
    expect(tiersText('world')).toBe(`3 p inom 500 km · 2 p inom 1${'\u00a0'}500 km · 1 p inom 3${'\u00a0'}000 km`)
  })

  it('negativa eller ogiltiga avstånd ger 0', () => {
    expect(pointsForDistance(Number.NaN, 'world')).toBe(0)
    expect(pointsForDistance(-1, 'world')).toBe(0)
  })
})

describe('pointsFor med kartfacit', () => {
  const right: MapCorrect = { ...SAAS_FEE, region: 'europe' }

  it('ger poäng efter kartbitens steg', () => {
    expect(pointsFor(SAAS_FEE, right)).toBe(3)
    // Bern ligger ungefär 100 km bort: inom 150 km på Europakartan.
    expect(pointsFor({ lat: 46.948, lng: 7.4474 }, right)).toBe(3)
    // London ligger ungefär 870 km bort: utanför 800 km på Europakartan, men 2 p på världskartan.
    expect(pointsFor(LONDON, right)).toBe(0)
    expect(pointsFor(LONDON, { ...SAAS_FEE, region: 'world' })).toBe(2)
  })

  it('facit utan kartbit räknas som Världen', () => {
    expect(pointsFor(LONDON, SAAS_FEE)).toBe(2)
    expect(regionOf(SAAS_FEE)).toBe('world')
    expect(regionOf({ ...SAAS_FEE, region: 'mars' })).toBe('world')
  })

  it('svar av fel sort ger 0', () => {
    expect(pointsFor('A', right)).toBe(0)
    expect(pointsFor(1984, right)).toBe(0)
    expect(pointsFor(null, right)).toBe(0)
    expect(pointsFor({ lat: 200, lng: 0 }, right)).toBe(0)
    // En punkt på en årtals- eller bokstavsfråga ger inte heller poäng.
    expect(pointsFor(SAAS_FEE, 1984)).toBe(0)
    expect(pointsFor(SAAS_FEE, 'A')).toBe(0)
  })

  it('maxpoäng är 3', () => {
    expect(maxPointsFor(right)).toBe(3)
  })

  it('ger stjärnor i topplistan när svaret ger poäng', () => {
    const timing = { openedAt: 0, durationMs: 40_000 }
    const rows = score(
      { q1: { anna: { choice: SAAS_FEE, at: 1_000 }, bo: { choice: LONDON, at: 1_000 } } },
      { q1: right },
      { q1: timing },
      { anna: { name: 'Anna' }, bo: { name: 'Bo' } },
    )
    expect(rows.map((r) => [r.name, r.points, r.stars])).toEqual([
      ['Anna', 3, 3],
      ['Bo', 0, 0],
    ])
  })
})

describe('punkter', () => {
  it('känner igen giltiga punkter', () => {
    expect(isLatLng(STOCKHOLM)).toBe(true)
    expect(isLatLng({ lat: 90, lng: -180 })).toBe(true)
    expect(isLatLng({ lat: 91, lng: 0 })).toBe(false)
    expect(isLatLng({ lat: 0, lng: 181 })).toBe(false)
    expect(isLatLng({ lat: '59', lng: 18 })).toBe(false)
    expect(isLatLng('A')).toBe(false)
    expect(isLatLng(null)).toBe(false)
  })

  it('avrundar till fyra decimaler och lägger longituden inom −180…180', () => {
    expect(roundLatLng({ lat: 59.329312345, lng: 18.068581 })).toEqual({ lat: 59.3293, lng: 18.0686 })
    expect(roundLatLng({ lat: 10, lng: 190 })).toEqual({ lat: 10, lng: -170 })
    expect(roundLatLng({ lat: 95, lng: -200 })).toEqual({ lat: 90, lng: 160 })
  })
})
