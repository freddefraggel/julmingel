import { useMemo } from 'react'
import { formatKm, MAP_REGIONS } from '../map'
import type { LatLng, MapQuestion } from '../types'
import { WorldMap, type MapPin, type MapRings } from '../ui'
import type { MapAnswerStats } from './quiz'
import './map-answers.css'

type Props = {
  question: MapQuestion
  stats: MapAnswerStats
  /** Rätt plats, när den ska visas: med poängringarna runt. */
  correct: LatLng | undefined
  /** I rättningen syns namnen på nålarna och listan över de närmaste. */
  review?: boolean
}

/** Så många av de närmaste svaren listas i rättningen. */
const CLOSEST = 5

/**
 * Admin – svaren på en kartfråga: allas nålar på kartan, och i rättningen
 * rätt plats med ringarna för 3, 2 och 1 poäng och de närmaste svaren.
 */
export function MapAnswers({ question, stats, correct, review = false }: Props) {
  const region = question.options.region
  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = stats.rows.map((r) => ({
      point: r.point,
      kind: 'answer',
      label: review ? `${r.name}${r.km !== null ? ` · ${formatKm(r.km)}` : ''}` : undefined,
    }))
    if (correct) list.push({ point: correct, kind: 'correct', label: 'Rätt plats' })
    return list
  }, [stats.rows, correct?.lat, correct?.lng, review])
  const rings = useMemo<MapRings | null>(
    () => (correct ? { center: correct, radiiKm: MAP_REGIONS[region].tiersKm } : null),
    [correct?.lat, correct?.lng, region],
  )

  return (
    <div className="map-answers">
      <WorldMap
        className="map-answers__map"
        region={region}
        pins={pins}
        rings={rings}
        fitTo={correct ? [correct] : undefined}
        label={`Karta med ${stats.answered} svar`}
      />
      <dl className="map-answers__facts">
        <div>
          <dt>Har svarat</dt>
          <dd>{stats.answered}</dd>
        </div>
        {correct && (
          <>
            <div>
              <dt>Fick poäng</dt>
              <dd>{stats.scoring}</dd>
            </div>
            <div>
              <dt>Snitt ifrån</dt>
              <dd>{stats.averageKm === null ? '–' : formatKm(stats.averageKm)}</dd>
            </div>
          </>
        )}
      </dl>
      {review && correct && stats.rows.length > 0 && (
        <ol className="map-answers__closest" aria-label="Närmast rätt plats">
          {stats.rows.slice(0, CLOSEST).map((r) => (
            <li key={r.uid}>
              <span className="map-answers__name">{r.name}</span>
              <span className="muted">{r.km === null ? '' : formatKm(r.km)}</span>
              <strong>{r.points ?? 0} p</strong>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
