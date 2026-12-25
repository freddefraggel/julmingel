import { useMemo } from 'react'
import { distanceKm, formatKm, isLatLng, MAP_REGIONS } from '../map'
import { pointsFor } from '../scoring'
import type { Answer, LatLng, MapQuestion } from '../types'
import { Stars, WorldMap, type MapPin, type MapRings } from '../ui'
import './review-map.css'

type Props = {
  question: MapQuestion
  /** undefined medan svaret laddas, null om gästen inte svarade. */
  answer: Answer | null | undefined
  right: LatLng
  /** Stjärnorna gästen fick, eller null (inga poäng eller inga tider). */
  stars?: number | null
}

/**
 * Rättning av en kartfråga: rätt plats och gästens nål på kartan, ringarna
 * för 3, 2 och 1 poäng, avståndet och poängen. Andras nålar syns bara hos admin.
 */
export function ReviewMap({ question, answer, right, stars = null }: Props) {
  const region = question.options.region
  const mine = isLatLng(answer?.choice) ? answer.choice : null
  const km = mine ? distanceKm(mine, right) : null
  const points = mine ? pointsFor(mine, { ...right, region }) : 0
  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = [{ point: right, kind: 'correct', label: 'Rätt plats' }]
    if (mine) list.push({ point: mine, kind: 'mine', label: 'Du' })
    return list
  }, [right.lat, right.lng, mine?.lat, mine?.lng])
  const rings = useMemo<MapRings>(() => ({ center: right, radiiKm: MAP_REGIONS[region].tiersKm }), [right.lat, right.lng, region])
  const fitTo = useMemo(() => (mine ? [right, mine] : [right]), [right.lat, right.lng, mine?.lat, mine?.lng])

  return (
    <div className="review-map">
      {answer !== undefined && (
        <p className="review-map__mine" role="status">
          {km === null ? (
            'Du svarade inte på den här.'
          ) : (
            <>
              Din nål var <strong>{formatKm(km)}</strong> från rätt plats.
            </>
          )}
        </p>
      )}

      <WorldMap className="review-map__map" region={region} pins={pins} rings={rings} fitTo={fitTo} label="Karta med rätt plats och din nål" />

      {answer !== undefined && (
        <p className={`review-year__points${points > 0 ? ' review-year__points--scored' : ''}`}>
          {points > 0 ? `+${points} p` : '0 p'}
          {stars !== null && <Stars count={stars} label={`${stars} av 3 snabbhetsstjärnor`} />}
        </p>
      )}
    </div>
  )
}
