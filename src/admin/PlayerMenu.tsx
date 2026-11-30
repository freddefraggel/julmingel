import { useEffect, useRef, useState } from 'react'
import { savePlayerConfig, subscribeServerTimeOffset } from '../data'
import { pause, pausedSongId, play, playerMode, resume, songCues, status as playbackStatus, stop, type SongCue } from '../player'
import { isLoggedIn } from '../spotify'
import type { EventConfig, LivePlayer, LiveState, PlayerConfig, PlayerMode, PlayerRequest } from '../types'
import { Button } from '../ui'
import { PlayerCard, readiness } from './PlayerCard'
import './player-menu.css'

/** Kvitteras ett kommando inte inom så här lång tid visas ”Sonos svarar inte”. */
export const ACK_TIMEOUT_MS = 3_000
/** Äldre kommandon än så här räknas inte: de hör till ett tidigare försök. */
const STALE_MS = 120_000

const MODE_NAME: Record<PlayerMode, string> = { sonos: 'Sonos', spotify: 'Spotify', manual: 'Manuellt' }

/** Sidhuvudets text: ”Sonos · Vardagsrum · spelar låt 2”, ”Spotify · MacBook · pausad”. */
export function playerSummary(mode: PlayerMode, config: PlayerConfig, live: LivePlayer, songs: EventConfig['songs']): string {
  if (mode === 'manual') return 'Manuellt · du startar låtarna'
  const place = mode === 'sonos' ? (config.sonosRoom ?? 'inget rum') : (config.spotifyDeviceName ?? 'ingen enhet')
  if (mode === 'sonos' && !live.bridge?.online) return `Sonos · ${place} · bryggan offline`
  const current = playbackStatus(live)
  let state = 'redo'
  if (current.kind === 'waiting') state = 'väntar på svar'
  if (current.kind === 'done') {
    const s = current.status
    const number = songCues(songs).find((c) => c.songId === s.songId)?.number
    state =
      s.state === 'playing'
        ? number
          ? `spelar låt ${number}`
          : 'spelar'
        : s.state === 'paused'
          ? 'pausad'
          : s.state === 'stopped'
            ? 'stoppad'
            : 'fel'
  }
  return `${MODE_NAME[mode]} · ${place} · ${state}`
}

/** Låten i ett kommando, för Försök igen: kvällens låt, annars länken i kommandot. */
function cueFor(request: PlayerRequest, songs: EventConfig['songs']): SongCue | null {
  const cue = songCues(songs).find((c) => c.songId === request.songId)
  if (cue) return { ...cue, startMs: request.startMs ?? cue.startMs }
  if (!request.spotifyUri) return null
  return { songId: request.songId ?? 'test', number: 1, spotifyUri: request.spotifyUri, startMs: request.startMs ?? 0 }
}

type Props = {
  eventId: string
  config: EventConfig | null
  live: LiveState | null
}

/**
 * Uppspelningsmenyn i kontrollpanelens sidhuvud (#150): vald variant, rum
 * eller enhet och status hela kvällen. Ett tryck öppnar hela kortet
 * Uppspelning (PlayerCard) plus Pausa och Spela låten igen. Kvitteras ett
 * kommando inte inom 3 s visas ”Sonos svarar inte” med Försök igen och byte
 * till en variant som är redo.
 */
export function PlayerMenu({ eventId, config, live }: Props) {
  const [open, setOpen] = useState(false)
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => subscribeServerTimeOffset(setOffset), [])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [])

  // Stäng menyn med Escape eller ett klick utanför.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const player = config?.player ?? {}
  const livePlayer = live?.player ?? {}
  const mode = playerMode(config?.player)
  const songs = config?.songs
  const summary = playerSummary(mode, player, livePlayer, songs)
  const current = playbackStatus(livePlayer)
  const loggedIn = isLoggedIn()

  // Ett kommando som inte har kvitterats inom 3 s. Manuellt läge kvitterar aldrig, och gamla kommandon räknas inte.
  const age = current.kind === 'waiting' ? now + offset - current.request.at : 0
  const unanswered = mode !== 'manual' && current.kind === 'waiting' && age > ACK_TIMEOUT_MS && age < STALE_MS
  const failed = current.kind === 'done' && current.status.state === 'error' && now + offset - current.request.at < STALE_MS
  const problem = unanswered || failed

  const nowSongId = live?.quiz?.songId ?? (current.kind === 'done' ? current.status.songId : null) ?? undefined
  const nowCue = songCues(songs).find((c) => c.songId === nowSongId) ?? null

  async function resend(target: PlayerConfig) {
    if (current.kind === 'idle') return
    const request = current.request
    setBusy(true)
    try {
      if (request.action === 'play') {
        const cue = cueFor(request, songs)
        if (cue) await play(eventId, cue, { config: target, options: { positionMs: cue.startMs } })
      } else if (request.action === 'resume') {
        const cue = cueFor(request, songs)
        if (cue) await resume(eventId, cue, { config: target })
      } else if (request.action === 'pause') await pause(eventId, target, request.songId)
      else await stop(eventId, target)
    } catch {
      // Syns som nytt problem i menyn.
    }
    setBusy(false)
  }

  async function switchTo(next: PlayerMode) {
    const target = { ...player, mode: next }
    await savePlayerConfig(eventId, { mode: next }).catch(() => {})
    await resend(target)
  }

  const canSwitch = (m: PlayerMode) => m !== mode && readiness(m, player, livePlayer, loggedIn).ready

  return (
    <div className="player-menu" ref={root}>
      <button
        type="button"
        className={`player-menu__summary${problem ? ' player-menu__summary--problem' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <span>{summary}</span>
      </button>

      {problem && (
        <div className="player-menu__problem" role="alert">
          <strong>
            {failed && current.kind === 'done'
              ? `${MODE_NAME[mode]}: ${current.status.error ?? 'något gick fel'}`
              : `${MODE_NAME[mode]} svarar inte`}
          </strong>
          <div className="player-menu__actions">
            <Button size="small" variant="secondary" disabled={busy} onClick={() => void resend(player)}>
              Försök igen
            </Button>
            {canSwitch('spotify') && (
              <Button size="small" variant="secondary" disabled={busy} onClick={() => void switchTo('spotify')}>
                Byt till Spotify
              </Button>
            )}
            {canSwitch('sonos') && (
              <Button size="small" variant="secondary" disabled={busy} onClick={() => void switchTo('sonos')}>
                Byt till Sonos
              </Button>
            )}
            {mode !== 'manual' && (
              <Button size="small" variant="secondary" disabled={busy} onClick={() => void switchTo('manual')}>
                Byt till manuellt
              </Button>
            )}
          </div>
        </div>
      )}

      {open && (
        <div className="player-menu__panel" role="dialog" aria-label="Uppspelning">
          <div className="player-menu__now">
            <span className="muted">{nowCue ? `Låt ${nowCue.number}${nowCue.title ? ` – ${nowCue.title}` : ''}` : 'Ingen låt spelas'}</span>
            <div className="player-menu__actions">
              {nowCue && pausedSongId(livePlayer) === nowCue.songId ? (
                <Button size="small" variant="secondary" disabled={busy} onClick={() => void resume(eventId, nowCue, { config: player }).catch(() => {})}>
                  Spela vidare
                </Button>
              ) : (
                <Button size="small" variant="secondary" disabled={busy || !nowCue} onClick={() => void pause(eventId, player, nowCue?.songId).catch(() => {})}>
                  Pausa
                </Button>
              )}
              <Button
                size="small"
                variant="secondary"
                disabled={busy || !nowCue}
                onClick={() => nowCue && void play(eventId, nowCue, { config: player }).catch(() => {})}
              >
                Spela låten igen
              </Button>
            </div>
          </div>
          <PlayerCard eventId={eventId} testCue={songCues(songs)[0] ?? null} returnHash="#/admin" bare />
          <p className="prepare__hint">Byte av rum eller enhet gäller från nästa Spela låt; en låt som spelas flyttas inte.</p>
        </div>
      )}
    </div>
  )
}
