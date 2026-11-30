// Uppspelning (#148): en yta – play, pause, stop och status – med tre lägen.
//
//   sonos    admin skriver bara live/player/request; Sonos-bryggan (bridge/) utför det
//            och skriver live/player/status
//   spotify  admin-enheten utför kommandot mot Spotify Web API (src/spotify.ts) och
//            skriver live/player/status själv
//   manual   admin startar låten för hand: ”Starta låt 2 – Last Christmas från 0:45”
//
// Admin skriver alltid live/player/request, så att kontrollpanelen ser likadan ut
// oavsett läge. Admin-vyerna anropar bara den här filen för uppspelning, aldrig
// src/spotify.ts direkt.

import { newPlayerRequestId, sendPlayerRequest, writePlayerStatus } from './data'
import {
  getDeviceId,
  getPlaybackMode,
  isLoggedIn,
  manualInstruction,
  pause as spotifyPause,
  resume as spotifyResume,
  startSong,
  type SongCue,
  type StartOptions,
} from './spotify'
import type { LivePlayer, PlayerAction, PlayerConfig, PlayerMode, PlayerRequest, PlayerStatus } from './types'

export { formatPosition, REVIEW_PLAYBACK, songCues, songLabel, type SongCue, type StartOptions } from './spotify'

/**
 * Kvällens läge. Saknas config/player/mode används valet på admin-enheten som
 * före #148 (Spotify eller reservläget), så att en kväll som redan är upplagd
 * inte plötsligt försöker spela via Sonos. Specen säger Sonos som standard;
 * det gäller så fort admin väljer det i kortet Uppspelning.
 */
export function playerMode(config: PlayerConfig | null | undefined): PlayerMode {
  if (config?.mode) return config.mode
  return getPlaybackMode() === 'manual' ? 'manual' : 'spotify'
}

/** Resultatet av ett kommando, som kontrollpanelen visar. */
export type PlayResult =
  /** Spotify spelar låten. */
  | { kind: 'played'; cue: SongCue }
  /** Kommandot är skickat till Sonos-bryggan; status kommer i live/player/status. */
  | { kind: 'sent'; cue: SongCue; requestId: string }
  /** Admin startar låten för hand. `reason` är satt om appen försökte spela men inte kunde. */
  | { kind: 'manual'; cue: SongCue; instruction: string; reason?: string }

type PlayOptions = {
  config: PlayerConfig | null | undefined
  /** Var i låten uppspelningen börjar och fade-in (Spotify), t.ex. 0:30 i rättningen. */
  options?: StartOptions
  /**
   * Skriver kommandot. Spela låt i quizet skickar med en funktion som skriver
   * live/quiz och live/player/request i samma update(); annars skrivs bara kommandot.
   */
  write?: (request: Omit<PlayerRequest, 'at'>) => Promise<void>
}

/** Spelar låten i kvällens läge. Kastar bara om kommandot inte gick att skriva till Firebase. */
export async function play(eventId: string, cue: SongCue, { config, options, write }: PlayOptions): Promise<PlayResult> {
  const mode = playerMode(config)
  const startMs = options?.positionMs ?? cue.startMs
  const request = { id: newPlayerRequestId(eventId), action: 'play' as const, songId: cue.songId, spotifyUri: cue.spotifyUri, startMs }
  await (write ?? ((r) => sendPlayerRequest(eventId, r)))(request)

  if (mode === 'sonos') return { kind: 'sent', cue, requestId: request.id }
  if (mode === 'manual') return { kind: 'manual', cue, instruction: manualInstruction(cue, startMs) }

  const result = await startSong(cue, { ...options, positionMs: startMs }, config?.spotifyDeviceId ?? getDeviceId() ?? '')
  await writePlayerStatus(
    eventId,
    result.kind === 'played'
      ? { state: 'playing', songId: cue.songId, requestId: request.id }
      : { state: 'error', songId: cue.songId, requestId: request.id, error: result.reason ?? result.instruction },
  ).catch(() => {})
  return result
}

/**
 * Spela vidare (#167): fortsätter en pausad låt där den stannade, utan att
 * starta om den. Som play skickar Spela låt i quizet med `write`, så att
 * live/quiz och kommandot skrivs i samma update().
 */
export async function resume(eventId: string, cue: SongCue, { config, write }: Omit<PlayOptions, 'options'>): Promise<PlayResult> {
  const mode = playerMode(config)
  const request = { id: newPlayerRequestId(eventId), action: 'resume' as const, songId: cue.songId }
  await (write ?? ((r) => sendPlayerRequest(eventId, r)))(request)
  if (mode === 'sonos') return { kind: 'sent', cue, requestId: request.id }
  const title = cue.title ? ` – ${cue.title}` : ''
  if (mode === 'manual') return { kind: 'manual', cue, instruction: `Fortsätt låt ${cue.number}${title} där den pausades` }
  const deviceId = config?.spotifyDeviceId ?? getDeviceId()
  try {
    if (!isLoggedIn() || !deviceId) throw new Error(!isLoggedIn() ? 'Inte inloggad mot Spotify.' : 'Ingen Spotify-enhet vald.')
    await spotifyResume(deviceId)
    await writePlayerStatus(eventId, { state: 'playing', songId: cue.songId, requestId: request.id }).catch(() => {})
    return { kind: 'played', cue }
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'Spotify svarade inte.'
    await writePlayerStatus(eventId, { state: 'error', songId: cue.songId, requestId: request.id, error: reason }).catch(() => {})
    return { kind: 'manual', cue, instruction: `Fortsätt låt ${cue.number}${title} där den pausades`, reason }
  }
}

/** Låten som är pausad (live/player/status), eller null. Då kan den spelas vidare i stället för att börja om. */
export function pausedSongId(live: LivePlayer | null | undefined): string | null {
  const current = status(live)
  return current.kind === 'done' && current.status.state === 'paused' ? (current.status.songId ?? null) : null
}

/** Pausar låten. Spela vidare fortsätter där den stannade. */
export function pause(eventId: string, config: PlayerConfig | null | undefined, songId?: string): Promise<void> {
  return command(eventId, config, 'pause', songId)
}

/** Stoppar låten. */
export function stop(eventId: string, config: PlayerConfig | null | undefined): Promise<void> {
  return command(eventId, config, 'stop')
}

async function command(eventId: string, config: PlayerConfig | null | undefined, action: Exclude<PlayerAction, 'play'>, songId?: string) {
  const mode = playerMode(config)
  const id = newPlayerRequestId(eventId)
  await sendPlayerRequest(eventId, { id, action, ...(songId ? { songId } : {}) })
  if (mode !== 'spotify') return
  // Spotify: admin-enheten pausar själv. Kastar aldrig; quizet går vidare ändå.
  const deviceId = config?.spotifyDeviceId ?? getDeviceId()
  let status: PlayerStatus = { state: action === 'pause' ? 'paused' : 'stopped', songId: songId ?? null, requestId: id }
  if (isLoggedIn() && deviceId) {
    try {
      await spotifyPause(deviceId)
    } catch (e) {
      status = { state: 'error', songId: songId ?? null, requestId: id, error: e instanceof Error ? e.message : 'Spotify svarade inte.' }
    }
  }
  await writePlayerStatus(eventId, status).catch(() => {})
}

/** Vad uppspelningen gör, för kontrollpanelen: status för senaste kommandot och om det väntar på svar. */
export type PlaybackStatus =
  | { kind: 'idle' }
  | { kind: 'waiting'; request: PlayerRequest }
  | { kind: 'done'; request: PlayerRequest; status: PlayerStatus }

/** status(): läser live/player. Ett kommando utan kvittens med samma id väntar fortfarande på svar. */
export function status(live: LivePlayer | null | undefined): PlaybackStatus {
  const request = live?.request
  if (!request) return { kind: 'idle' }
  if (live?.status?.requestId === request.id) return { kind: 'done', request, status: live.status }
  return { kind: 'waiting', request }
}
