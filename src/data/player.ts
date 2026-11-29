import { push, ref, serverTimestamp, set, update } from 'firebase/database'
import type { LivePlayer, PlayerConfig, PlayerRequest, PlayerStatus } from '../types'
import { eventPath, subscribe, type OnError } from './db'
import { firebase } from './firebase'

/** Ett nytt unikt id för ett uppspelningskommando (push-id). Inget skrivs. */
export function newPlayerRequestId(eventId: string): string {
  return push(ref(firebase().db, eventPath(eventId, 'live', 'player', 'request'))).key!
}

/** Kommandot som skrivs, med serverns tid i `at`. */
export function playerRequestValue(request: Omit<PlayerRequest, 'at'>): Record<string, unknown> {
  const value: Record<string, unknown> = { id: request.id, action: request.action, at: serverTimestamp() }
  if (request.songId) value.songId = request.songId
  if (request.spotifyUri) value.spotifyUri = request.spotifyUri
  if (request.startMs !== undefined) value.startMs = request.startMs
  return value
}

/** Skriver live/player/request, t.ex. Pausa eller Spela låten igen. */
export function sendPlayerRequest(eventId: string, request: Omit<PlayerRequest, 'at'>): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'player', 'request')), playerRequestValue(request))
}

/** Spotify-läget: admin-enheten kvitterar kommandot själv i live/player/status. */
export function writePlayerStatus(eventId: string, status: PlayerStatus): Promise<void> {
  const value: Record<string, unknown> = { state: status.state, requestId: status.requestId }
  if (status.songId) value.songId = status.songId
  if (status.error) value.error = status.error
  return set(ref(firebase().db, eventPath(eventId, 'live', 'player', 'status')), value)
}

/** config/player, eller {} om inget är valt. */
export function subscribePlayerConfig(eventId: string, callback: (config: PlayerConfig) => void, onError?: OnError): () => void {
  return subscribe<PlayerConfig>(eventPath(eventId, 'config', 'player'), (config) => callback(config ?? {}), onError)
}

/** Ändrar valen i config/player, t.ex. läge, rum eller enhet. */
export function savePlayerConfig(eventId: string, changes: Partial<PlayerConfig>): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId, 'config', 'player')), changes)
}

/** live/player: senaste kommandot, dess status och Sonos-bryggan, eller {}. */
export function subscribeLivePlayer(eventId: string, callback: (player: LivePlayer) => void, onError?: OnError): () => void {
  return subscribe<LivePlayer>(eventPath(eventId, 'live', 'player'), (player) => callback(player ?? {}), onError)
}
