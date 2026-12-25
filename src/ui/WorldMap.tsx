import { useEffect, useRef, useState } from 'react'
import type { LatLng, MapRegion } from '../types'
import type { MapPin, MapRings, MapView } from './worldMapEngine'
import './world-map.css'

export type { MapPin, MapRings } from './worldMapEngine'

type Props = {
  /** Kartbiten som visas från början. */
  region: MapRegion
  pins?: readonly MapPin[]
  /** Poängringarna runt rätt plats, i rättningen. */
  rings?: MapRings | null
  /** Ett tryck på kartan. Utan den går det bara att zooma och flytta. */
  onPick?: (point: LatLng) => void
  /** Zoomar in så att de här punkterna syns när kartan har laddats, t.ex. rätt plats och gästens nål. */
  fitTo?: readonly LatLng[]
  label: string
  className?: string
}

type Status = 'loading' | 'ready' | 'error'

/**
 * Världskartan i kartfrågan: land- och gränslinjer utan namn, zoom med två
 * fingrar och nålar. Leaflet och kartdatan laddas först när kartan visas
 * (./worldMapEngine), så att kvällar utan kartfrågor inte påverkas.
 */
export function WorldMap({ region, pins = [], rings = null, onPick, fitTo, label, className }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const view = useRef<MapView | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [attempt, setAttempt] = useState(0)
  const pick = useRef(onPick)
  pick.current = onPick
  const latest = useRef({ pins, rings, fitTo })
  latest.current = { pins, rings, fitTo }
  const picks = !!onPick

  useEffect(() => {
    let active = true
    setStatus('loading')
    import('./worldMapEngine')
      .then(async (engine) => {
        const geometry = await engine.loadGeometry()
        if (!active || !element.current) return
        const created = engine.createMap(element.current, geometry, {
          region,
          onPick: picks ? (point) => pick.current?.(point) : undefined,
        })
        view.current = created
        created.setPins(latest.current.pins)
        created.setRings(latest.current.rings)
        if (latest.current.fitTo?.length) created.fit(latest.current.fitTo)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
      view.current?.destroy()
      view.current = null
    }
  }, [region, picks, attempt])

  useEffect(() => {
    view.current?.setPins(pins)
  }, [pins, status])

  useEffect(() => {
    view.current?.setRings(rings)
  }, [rings, status])

  // Zooma om när punkterna ändras, t.ex. när gästens svar eller rätt plats har laddats efter kartan.
  const fitKey = fitTo?.map((p) => `${p.lat},${p.lng}`).join(';') ?? ''
  const ringKey = rings ? `${rings.center.lat},${rings.center.lng}` : ''
  useEffect(() => {
    if (status === 'ready' && fitKey) view.current?.fit(latest.current.fitTo ?? [])
  }, [fitKey, ringKey, status])

  return (
    <div className={`world-map${className ? ` ${className}` : ''}`}>
      <div ref={element} className="world-map__canvas" role="application" aria-label={label} />
      {status === 'loading' && (
        <p className="world-map__status" role="status">
          Kartan laddas …
        </p>
      )}
      {status === 'error' && (
        <div className="world-map__status" role="alert">
          <p>Kartan kunde inte laddas.</p>
          <button type="button" className="world-map__retry" onClick={() => setAttempt((n) => n + 1)}>
            Försök igen
          </button>
        </div>
      )}
    </div>
  )
}
