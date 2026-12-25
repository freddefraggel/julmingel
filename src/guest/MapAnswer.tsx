import { useMemo, useState } from 'react'
import { roundLatLng, tiersText } from '../map'
import type { LatLng, MapQuestion } from '../types'
import { WorldMap, type MapPin } from '../ui'
import './map-answer.css'

type Props = {
  question: MapQuestion
  /** Gästens sparade punkt, eller null. */
  saved: LatLng | null
  /** Skickar svaret. Anropas bara medan frågan är öppen (komponenten visas bara då). */
  onSave: (point: LatLng) => Promise<void>
  error: string | null
}

/**
 * Kartfrågan på gästens mobil: kartan utan namn, zoom med två fingrar och en
 * nål där gästen trycker. Varje tryck sparar svaret, så att det senaste gäller
 * när tiden är ute. Gästen ser aldrig rätt plats, bara poängstegen.
 */
export function MapAnswer({ question, saved, onSave, error }: Props) {
  // Nålen visas direkt när gästen trycker, innan svaret har sparats.
  const [placed, setPlaced] = useState<LatLng | null>(null)
  const point = placed ?? saved
  const pins = useMemo<MapPin[]>(() => (point ? [{ point, kind: 'mine' }] : []), [point?.lat, point?.lng])
  const isSaved = !!saved && !!point && saved.lat === point.lat && saved.lng === point.lng

  return (
    <div className="map-answer">
      <WorldMap
        className="map-answer__map"
        region={question.options.region}
        pins={pins}
        label="Karta: tryck där du tror att platsen ligger"
        onPick={(picked) => {
          const rounded = roundLatLng(picked)
          setPlaced(rounded)
          void onSave(rounded)
        }}
      />
      <p className="map-answer__points muted">{tiersText(question.options.region)}</p>
      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : (
        <p className={`map-answer__status${isSaved ? ' map-answer__status--saved' : ''}`} role="status">
          {isSaved ? (
            <>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5 9-10" />
              </svg>
              Sparat – tryck igen för att flytta nålen
            </>
          ) : point ? (
            'Sparar …'
          ) : (
            'Zooma med två fingrar och tryck där du tror att platsen ligger.'
          )}
        </p>
      )}
    </div>
  )
}
