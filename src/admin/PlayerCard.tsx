import { useEffect, useId, useRef, useState } from 'react'
import { savePlayerConfig, subscribeLivePlayer, subscribePlayerConfig } from '../data'
import { pause, play, playerMode, songLabel, type SongCue } from '../player'
import { isLoggedIn } from '../spotify'
import type { LivePlayer, PlayerConfig, PlayerMode } from '../types'
import { Button, Card } from '../ui'
import { SpotifySetup } from './SpotifySetup'
import './player-card.css'

/** Låten som Spela 5 s använder när kvällen inte har några låtar än. */
export const FALLBACK_TEST_CUE: SongCue = {
  songId: 'test',
  number: 1,
  spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78',
  startMs: 45_000,
  title: 'Last Christmas',
  artist: 'Wham!',
}

/** Så länge kortet väntar på att Sonos-bryggan ska kvittera Spela 5 s. */
export const TEST_TIMEOUT_MS = 10_000
/** Hur länge testlåten spelar. */
export const TEST_PLAY_MS = 5_000

const MODES: { value: PlayerMode; label: string }[] = [
  { value: 'sonos', label: 'Sonos' },
  { value: 'spotify', label: 'Spotify' },
  { value: 'manual', label: 'Manuellt' },
]

/** Om ett val är redo, med en kort text: ”Bryggan ansluten · 3 rum”, ”Inloggad · MacBook vald”. */
export function readiness(mode: PlayerMode, config: PlayerConfig, live: LivePlayer, spotifyLoggedIn: boolean): { ready: boolean; text: string } {
  if (mode === 'sonos') {
    const bridge = live.bridge
    if (!bridge?.online) return { ready: false, text: 'Bryggan offline' }
    const rooms = bridge.rooms?.length ?? 0
    if (!config.sonosRoom) return { ready: false, text: `Bryggan ansluten · ${rooms} rum · välj rum` }
    return { ready: true, text: `Bryggan ansluten · ${rooms} rum · ${config.sonosRoom}` }
  }
  if (mode === 'spotify') {
    if (!spotifyLoggedIn) return { ready: false, text: 'Inte inloggad' }
    if (!config.spotifyDeviceId) return { ready: false, text: 'Inloggad · ingen enhet vald' }
    return { ready: true, text: `Inloggad · ${config.spotifyDeviceName ?? 'enhet'} vald` }
  }
  return { ready: true, text: 'Du startar låtarna för hand' }
}

type Test =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'waiting'; requestId: string; place: string }
  | { kind: 'ok'; text: string }
  | { kind: 'error'; text: string }

type Props = {
  eventId: string
  /** Kvällens första låt, för Spela 5 s. Saknas den används Last Christmas. */
  testCue?: SongCue | null
  /** Sidan som Spotify-inloggningen kommer tillbaka till. */
  returnHash?: string
  /** Utan eget kort, t.ex. i uppspelningsmenyn (#150). */
  bare?: boolean
}

/**
 * Kortet Uppspelning (#149): Sonos, Spotify eller Manuellt, med redo-status per
 * val och det som behövs för att bli redo. Valen skrivs direkt till
 * config/player. Spela 5 s testar vald variant hela vägen. Samma komponent
 * används i uppspelningsmenyn i kontrollpanelen.
 */
export function PlayerCard({ eventId, testCue, returnHash = '#/admin/forbered', bare = false }: Props) {
  const roomId = useId()
  const volumeId = useId()
  const [config, setConfig] = useState<PlayerConfig | null>(null)
  const [live, setLive] = useState<LivePlayer>({})
  const [volume, setVolume] = useState<number | null>(null)
  const [test, setTest] = useState<Test>({ kind: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const volumeTimer = useRef<number | undefined>(undefined)
  const stopTimer = useRef<number | undefined>(undefined)

  useEffect(() => subscribePlayerConfig(eventId, setConfig), [eventId])
  useEffect(() => subscribeLivePlayer(eventId, setLive), [eventId])
  useEffect(() => () => {
    window.clearTimeout(volumeTimer.current)
    window.clearTimeout(stopTimer.current)
  }, [])

  const current = config ?? {}
  const mode = playerMode(config)
  const loggedIn = isLoggedIn()
  const shownVolume = volume ?? current.volume ?? 20

  async function save(changes: Partial<PlayerConfig>) {
    setError(null)
    try {
      await savePlayerConfig(eventId, changes)
    } catch {
      setError('Kunde inte spara valet. Kontrollera nätet och att kontot är admin.')
    }
  }

  function changeVolume(next: number) {
    setVolume(next)
    window.clearTimeout(volumeTimer.current)
    volumeTimer.current = window.setTimeout(() => void save({ volume: next }), 400)
  }

  // Sonos: vänta på bryggans kvittens för Spela 5 s.
  useEffect(() => {
    if (test.kind !== 'waiting') return
    const status = live.status
    if (status?.requestId === test.requestId) {
      if (status.state === 'error') setTest({ kind: 'error', text: `Sonos: ${status.error ?? 'okänt fel'}` })
      else {
        setTest({ kind: 'ok', text: `Spelar i ${test.place} ✓ Pausar om 5 s.` })
        stopTimer.current = window.setTimeout(() => void pause(eventId, { ...current, mode }).catch(() => {}), TEST_PLAY_MS)
      }
      return
    }
    const timer = window.setTimeout(
      () => setTest({ kind: 'error', text: 'Sonos svarar inte. Kör bryggan (npm run bridge) på datorn hemma?' }),
      TEST_TIMEOUT_MS,
    )
    return () => window.clearTimeout(timer)
    // current och mode är desamma under testet.
  }, [test, live.status, eventId])

  async function runTest() {
    window.clearTimeout(stopTimer.current)
    setTest({ kind: 'running' })
    const cue = testCue ?? FALLBACK_TEST_CUE
    const used = { ...current, mode }
    try {
      const result = await play(eventId, cue, { config: used })
      if (result.kind === 'sent') setTest({ kind: 'waiting', requestId: result.requestId, place: used.sonosRoom ?? 'Sonos' })
      else if (result.kind === 'manual')
        setTest(
          mode === 'manual'
            ? { kind: 'ok', text: `Manuellt: ${result.instruction}. Inget spelas av appen.` }
            : { kind: 'error', text: `Spotify: ${result.reason ?? result.instruction}` },
        )
      else {
        setTest({ kind: 'ok', text: `Spelar på ${used.spotifyDeviceName ?? 'Spotify'} ✓ Pausar om 5 s.` })
        stopTimer.current = window.setTimeout(() => void pause(eventId, used).catch(() => {}), TEST_PLAY_MS)
      }
    } catch {
      setTest({ kind: 'error', text: 'Kunde inte skicka kommandot. Kontrollera nätet.' })
    }
  }

  const rooms = live.bridge?.rooms ?? []
  const roomOptions = current.sonosRoom && !rooms.includes(current.sonosRoom) ? [current.sonosRoom, ...rooms] : rooms

  const content = (
    <>
      <div className="player-card__head">
        <h2>Uppspelning</h2>
        {!config?.mode && config !== null && <span className="prepare__hint">Inget val sparat för kvällen – enhetens val gäller.</span>}
      </div>

      <div className="player-card__modes" role="radiogroup" aria-label="Spela via">
        {MODES.map((m) => {
          const state = readiness(m.value, current, live, loggedIn)
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              className={`player-card__mode${mode === m.value ? ' player-card__mode--on' : ''}`}
              onClick={() => {
                setTest({ kind: 'idle' })
                void save({ mode: m.value })
              }}
            >
              <span className="player-card__mode-name">{m.label}</span>
              <span className={`player-card__ready${state.ready ? ' player-card__ready--ok' : ''}`}>{state.text}</span>
            </button>
          )
        })}
      </div>

      {mode === 'sonos' && (
        <div className="player-card__section">
          {!live.bridge?.online && (
            <p className="prepare__hint" role="status">
              Starta bryggan på en dator på samma wifi som Sonos: <code>npm run bridge</code> (se <code>bridge/.env.example</code>).
            </p>
          )}
          <div className="player-card__row">
            <label className="prepare__field" htmlFor={roomId}>
              <span>Rum</span>
              <select
                id={roomId}
                className="input"
                value={current.sonosRoom ?? ''}
                disabled={roomOptions.length === 0}
                onChange={(e) => void save({ sonosRoom: e.target.value })}
              >
                {!current.sonosRoom && <option value="">{roomOptions.length ? 'Välj rum' : 'Inga rum (bryggan offline)'}</option>}
                {roomOptions.map((room) => (
                  <option key={room} value={room}>
                    {room}
                    {rooms.includes(room) ? '' : ' (syns inte nu)'}
                  </option>
                ))}
              </select>
            </label>
            <label className="prepare__field player-card__volume" htmlFor={volumeId}>
              <span>Grundvolym · {shownVolume}</span>
              <input id={volumeId} type="range" min={0} max={100} step={1} value={shownVolume} onChange={(e) => changeVolume(Number(e.target.value))} />
            </label>
          </div>
        </div>
      )}

      {mode === 'spotify' && (
        <div className="player-card__section">
          <SpotifySetup
            embedded
            returnHash={returnHash}
            selectedDeviceId={current.spotifyDeviceId}
            onDevice={(device) => void save(device ? { spotifyDeviceId: device.id, spotifyDeviceName: device.name } : { spotifyDeviceId: '', spotifyDeviceName: '' })}
          />
        </div>
      )}

      {mode === 'manual' && (
        <p className="muted player-card__section">
          Du startar låtarna själv från en färdig spellista. Kontrollpanelen säger vilken låt och från var, t.ex. ”Starta låt 2 – Last Christmas från
          0:45”.
        </p>
      )}

      <div className="player-card__test">
        <Button variant="secondary" size="small" disabled={test.kind === 'running' || test.kind === 'waiting'} onClick={() => void runTest()}>
          {test.kind === 'running' || test.kind === 'waiting' ? 'Testar …' : 'Spela 5 s'}
        </Button>
        <span className="prepare__hint">{songLabel(testCue ?? FALLBACK_TEST_CUE)}</span>
        {(test.kind === 'ok' || test.kind === 'error') && (
          <p role={test.kind === 'error' ? 'alert' : 'status'} className={test.kind === 'error' ? 'form-error' : 'player-card__ok'}>
            {test.text}
          </p>
        )}
        {test.kind === 'waiting' && (
          <p role="status" className="prepare__hint">
            Väntar på Sonos …
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </>
  )

  if (bare) return <div className="player-card player-card--bare">{content}</div>
  return <Card className="prepare__card player-card">{content}</Card>
}
