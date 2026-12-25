import { useMemo } from 'react'
import { MAP_REGION_ORDER, MAP_REGIONS, roundLatLng, tiersText } from '../map'
import { WorldMap, type MapPin } from '../ui'
import { mapPoint, type DraftQuestion } from './preparation'
import './map-question.css'

type Props = {
  question: DraftQuestion
  onChange: (change: (q: DraftQuestion) => DraftQuestion) => void
}

type MapField = 'mapLat' | 'mapLng'

/**
 * Kartfrågan på Förbered kvällen: kartbiten som gästerna ser från början och
 * rätt plats. Admin klickar på kartan eller skriver in latitud och longitud.
 * Felen visas som text när admin sparar (problems i preparation.ts).
 */
export function MapQuestion({ question, onChange }: Props) {
  const point = mapPoint(question)
  const region = question.mapRegion
  const pins = useMemo<MapPin[]>(() => (point ? [{ point, kind: 'correct' }] : []), [point?.lat, point?.lng])

  const field = (key: MapField, label: string, placeholder: string) => {
    const filled = question[key].trim() !== ''
    return (
      <label className="prepare__field map-question__field">
        <span>{label}</span>
        <input
          className="input"
          inputMode="decimal"
          placeholder={placeholder}
          value={question[key]}
          aria-invalid={(filled && !point && (key === 'mapLat' ? question.mapLng : question.mapLat).trim() !== '') || undefined}
          onChange={(e) => {
            const value = e.target.value
            onChange((q) => ({ ...q, [key]: value }))
          }}
        />
      </label>
    )
  }

  return (
    <div className="map-question">
      <div className="map-question__head">
        <span className="question-editor__label">Kartbit</span>
        <div role="group" aria-label="Kartbit" className="toggle">
          {MAP_REGION_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              className="toggle__option"
              aria-pressed={region === r}
              onClick={() => onChange((q) => ({ ...q, mapRegion: r }))}
            >
              {MAP_REGIONS[r].label}
            </button>
          ))}
        </div>
      </div>

      <WorldMap
        className="map-question__map"
        region={region}
        pins={pins}
        fitTo={point ? [point] : undefined}
        label="Karta: klicka där rätt plats ligger"
        onPick={(picked) => {
          const rounded = roundLatLng(picked)
          onChange((q) => ({ ...q, mapLat: String(rounded.lat), mapLng: String(rounded.lng) }))
        }}
      />

      <div className="map-question__fields">
        {field('mapLat', 'Latitud', 't.ex. 46.1081')}
        {field('mapLng', 'Longitud', 't.ex. 7.9283')}
      </div>

      <p className="year-question__points">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16.5v.5" />
        </svg>
        Poäng ({MAP_REGIONS[region].label}): {tiersText(region)}.
      </p>
      <span className="prepare__hint">
        Klicka på kartan där rätt plats ligger, eller skriv in latitud och longitud. Gästerna ser kartan utan namn, och rätt plats
        sparas bara där de inte kan läsa den.
      </span>
    </div>
  )
}
