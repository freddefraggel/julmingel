import { useEffect, type CSSProperties, useState, useSyncExternalStore } from 'react'
import { medleyCues, medleyFor, startMedley, subscribeMedleys, DEFAULT_MEDLEY_MS, type Medley, type MedleyState } from '../medley'
import { playerMode } from '../player'
import type { EventConfig, PlayerMode } from '../types'
import { Button } from '../ui'
import './medley.css'

type Props = {
  eventId: string
  config: Pick<EventConfig, 'songs' | 'thread' | 'player'> | null
  /** Texten på startknappen, t.ex. *Testa medleyt* på Förbered kvällen. */
  startLabel?: string
}

const MODE_NAME: Record<PlayerMode, string> = { sonos: 'Sonos', spotify: 'Spotify', manual: 'Manuellt' }
const IDLE: () => null = () => null
const NO_SUBSCRIBE = () => () => {}

/**
 * Trådmedleyt (#177, artboard AdminLive.dc.html): trådlåtarna med den som
 * spelar markerad, och Pausa, Nästa låt och Spela medleyt igen. Medleyt lever i
 * src/medley.ts, så kontrollerna visar samma medley i kontrollpanelen och i
 * rättningen. Visas bara när eventet har en tråd.
 */
export function MedleyControls({ eventId, config, startLabel = 'Spela medleyt igen' }: Props) {
  const medley = useSyncExternalStore(subscribeMedleys, () => medleyFor(eventId))
  const state = useSyncExternalStore<MedleyState | null>(medley?.subscribe ?? NO_SUBSCRIBE, medley?.getState ?? IDLE)
  const now = useNow(state?.kind === 'playing')

  // Låtarna från medleyt som pågår; annars från config, så att listan syns innan det startas.
  const cues = medley?.cues ?? medleyCues(config)
  if (cues.length === 0) return null

  const medleyMs = medley?.medleyMs ?? (config?.thread?.medleyMs || DEFAULT_MEDLEY_MS)
  const mode = playerMode(config?.player)
  const place = mode === 'sonos' ? config?.player?.sonosRoom : mode === 'spotify' ? config?.player?.spotifyDeviceName : undefined
  const index = state?.kind === 'playing' || state?.kind === 'paused' ? state.index : -1
  const result = state?.kind === 'playing' || state?.kind === 'paused' ? state.result : null

  return (
    <section className="medley" aria-label="Trådmedley">
      <div className="medley__head">
        <strong>{['Trådmedley', MODE_NAME[mode], place].filter(Boolean).join(' · ')}</strong>
        <span className="medley__status" role="status">
          {Math.round(medleyMs / 1000)} s per låt · {statusText(state, cues.length)}
        </span>
      </div>
      <ol className="medley__songs" style={{ '--medley-count': cues.length } as CSSProperties}>
        {cues.map((cue, i) => {
          const progress = i < index || state?.kind === 'done' ? 1 : i === index ? songProgress(state, medleyMs, now) : 0
          return (
            <li key={cue.songId} className="medley__song" aria-current={i === index ? 'true' : undefined}>
              <span className="medley__number">Låt {cue.number}</span>
              <span className="medley__title">{cue.title || `Låt ${cue.number}`}</span>
              <span className="medley__bar" aria-hidden="true">
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </span>
            </li>
          )
        })}
      </ol>
      {result?.kind === 'manual' && <p className="medley__manual muted">{result.reason ? `${result.reason} ${result.instruction}` : result.instruction}</p>}
      <div className="medley__actions">
        <Button variant="secondary" size="small" disabled={!medley || (state?.kind !== 'playing' && state?.kind !== 'paused')} onClick={() => void togglePause(medley)}>
          {state?.kind === 'paused' ? 'Fortsätt' : 'Pausa'}
        </Button>
        <Button variant="secondary" size="small" disabled={!medley || (state?.kind !== 'playing' && state?.kind !== 'paused')} onClick={() => void medley?.next()}>
          Nästa låt
        </Button>
        <Button variant="secondary" size="small" onClick={() => startMedley(eventId, config)}>
          {startLabel}
        </Button>
      </div>
    </section>
  )
}

function togglePause(medley: Medley | null) {
  if (!medley) return
  return medley.getState().kind === 'paused' ? medley.resume() : medley.pause()
}

function statusText(state: MedleyState | null, total: number): string {
  if (!state || state.kind === 'idle') return 'inte startat'
  if (state.kind === 'done') return 'klart'
  return `${state.kind === 'paused' ? 'pausad på' : 'spelar'} ${state.index + 1} av ${total}`
}

/** Hur långt låten har kommit, 0–1, på enhetens klocka. */
function songProgress(state: MedleyState | null, medleyMs: number, now: number): number {
  if (state?.kind === 'paused') return 1 - state.remainingMs / medleyMs
  if (state?.kind === 'playing') return Math.max(0, Math.min(1, 1 - (state.endsAt - now) / medleyMs))
  return 0
}

/** Enhetens klocka, uppdaterad två gånger i sekunden medan medleyt spelar. Bara för förloppsstapeln. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [running])
  return now
}
