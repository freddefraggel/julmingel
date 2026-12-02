// Trådmedley (#177): admin-enheten spelar trådlåtarna i följd efter sista frågan.
//
// Ett vanligt live/player/request (play, songId, startMs) per trådlåt via
// src/player.ts, `config/thread/medleyMs` mellan låtarna och stop efter sista.
// Sonos-bryggan och Spotify-läget behöver ingen ändring: i Spotify-läget gör
// player.ts själv anropet, precis som för Spela låt.
//
// Medleyt lever i modulen, inte i en komponent, så att det fortsätter spela när
// admin byter vy (kontrollpanelen → rättningen). Ett medley per event:
//
//   startMedley(eventId, config)  spelar från första trådlåten (och om från början)
//   medleyFor(eventId)            medleyt som pågår, eller null
//   stopMedley(eventId)           avbryter och skickar stop
//
// Timern mellan låtarna går på enhetens klocka. Den styr bara uppspelningen,
// aldrig poäng eller stjärnor.

import { pause, play, resume, songCues, stop, type PlayResult, type SongCue } from './player'
import { threadSongIds } from './thread'
import type { EventConfig, PlayerConfig } from './types'

/** Tid per låt när `config/thread/medleyMs` saknas (specen: standard 10 s). */
export const DEFAULT_MEDLEY_MS = 10_000

export type MedleyState =
  /** Inte startat. */
  | { kind: 'idle'; total: number }
  /** Spelar låt `index` (0-baserat). `endsAt` är när nästa låt startar, på enhetens klocka. */
  | { kind: 'playing'; index: number; total: number; songId: string; endsAt: number; result: PlayResult | null }
  /** Pausad på låt `index` med `remainingMs` kvar av låtens tid. */
  | { kind: 'paused'; index: number; total: number; songId: string; remainingMs: number; result: PlayResult | null }
  /** Sista låten är spelad och stop skickat. */
  | { kind: 'done'; total: number }

export type MedleyOptions = {
  /** `config/player`: kvällens läge (Sonos, Spotify eller manuellt). */
  player: PlayerConfig | null | undefined
  /** Tid per låt, `config/thread/medleyMs`. */
  medleyMs: number
}

/**
 * Medleyt som tillståndsmaskin: idle → playing ⇄ paused → done. Varje övergång
 * skickar högst ett kommando via src/player.ts. Spela igen går från alla lägen.
 */
export class Medley {
  readonly eventId: string
  readonly cues: readonly SongCue[]
  readonly medleyMs: number
  private player: PlayerConfig | null | undefined
  private state: MedleyState
  private timer: ReturnType<typeof setTimeout> | null = null
  /** Räknas upp vid varje övergång, så att ett sent svar från play() inte startar en gammal timer. */
  private generation = 0
  private listeners = new Set<() => void>()

  constructor(eventId: string, cues: readonly SongCue[], { player, medleyMs }: MedleyOptions) {
    this.eventId = eventId
    this.cues = cues
    this.player = player
    this.medleyMs = medleyMs > 0 ? medleyMs : DEFAULT_MEDLEY_MS
    this.state = { kind: 'idle', total: cues.length }
  }

  getState = (): MedleyState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Spelar från första låten. Används också för Spela medleyt igen. */
  start(): Promise<void> {
    return this.playIndex(0)
  }

  /** Pausar låten och timern. Gör inget om medleyt inte spelar. */
  async pause(): Promise<void> {
    const s = this.state
    if (s.kind !== 'playing') return
    this.clearTimer()
    this.generation++
    const remainingMs = Math.max(0, Math.min(this.medleyMs, s.endsAt - Date.now()))
    this.set({ kind: 'paused', index: s.index, total: s.total, songId: s.songId, remainingMs, result: s.result })
    await pause(this.eventId, this.player, s.songId).catch(() => {})
  }

  /** Fortsätter en pausad låt där den stannade, med resten av låtens tid. */
  async resume(): Promise<void> {
    const s = this.state
    if (s.kind !== 'paused') return
    const generation = ++this.generation
    this.set({ kind: 'playing', index: s.index, total: s.total, songId: s.songId, endsAt: Date.now() + s.remainingMs, result: s.result })
    const result = await resume(this.eventId, this.cues[s.index]!, { config: this.player }).catch(() => null)
    if (generation !== this.generation) return
    this.schedule(generation, s.remainingMs, result)
  }

  /** Nästa låt direkt. På sista låten avslutas medleyt med stop. */
  next(): Promise<void> {
    const s = this.state
    if (s.kind !== 'playing' && s.kind !== 'paused') return Promise.resolve()
    return s.index + 1 < this.cues.length ? this.playIndex(s.index + 1) : this.finish()
  }

  /** Avbryter medleyt och skickar stop. */
  async stop(): Promise<void> {
    const s = this.state
    this.cancel()
    this.set({ kind: 'idle', total: this.cues.length })
    if (s.kind === 'playing' || s.kind === 'paused') await stop(this.eventId, this.player).catch(() => {})
  }

  /** Stänger timern utan att skicka något. */
  cancel(): void {
    this.clearTimer()
    this.generation++
  }

  private async playIndex(index: number): Promise<void> {
    const cue = this.cues[index]
    if (!cue) return this.finish()
    this.clearTimer()
    const generation = ++this.generation
    this.set({ kind: 'playing', index, total: this.cues.length, songId: cue.songId, endsAt: Date.now() + this.medleyMs, result: null })
    const result = await play(this.eventId, cue, { config: this.player }).catch(() => null)
    if (generation !== this.generation) return
    // Låtens tid räknas från att kommandot är skickat.
    this.schedule(generation, this.medleyMs, result)
  }

  private schedule(generation: number, ms: number, result: PlayResult | null) {
    const s = this.state
    if (s.kind !== 'playing') return
    this.set({ ...s, endsAt: Date.now() + ms, result })
    this.timer = setTimeout(() => {
      this.timer = null
      if (generation === this.generation) void this.next()
    }, ms)
  }

  private async finish(): Promise<void> {
    this.cancel()
    this.set({ kind: 'done', total: this.cues.length })
    await stop(this.eventId, this.player).catch(() => {})
  }

  private clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  private set(state: MedleyState) {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

/** Trådlåtarna som cues i quizets ordning, numrerade som i spellistan. */
export function medleyCues(config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined): SongCue[] {
  const all = songCues(config?.songs)
  const starts = config?.thread?.startMs ?? {}
  // Medleyt kan börja på ett annat ställe i låten än quizet (config/thread/startMs).
  return threadSongIds(config).flatMap((sId) =>
    all.filter((cue) => cue.songId === sId).map((cue) => (typeof starts[sId] === 'number' ? { ...cue, startMs: starts[sId] } : cue)),
  )
}

// ── Ett medley per event, delat mellan vyerna ───────────────────────────────

const medleys = new Map<string, Medley>()
const registryListeners = new Set<() => void>()

function notifyRegistry() {
  registryListeners.forEach((listener) => listener())
}

/** Medleyt som har startats för eventet, eller null. */
export function medleyFor(eventId: string): Medley | null {
  return medleys.get(eventId) ?? null
}

/** Lyssnar på när ett medley startas eller tas bort (inte på dess låtbyten; använd Medley.subscribe). */
export function subscribeMedleys(listener: () => void): () => void {
  registryListeners.add(listener)
  return () => {
    registryListeners.delete(listener)
  }
}

/**
 * Startar trådmedleyt från första trådlåten med kvällens läge och
 * `config/thread/medleyMs`. Ett medley som redan pågår ersätts (Spela medleyt
 * igen). Gör inget och ger null om eventet inte har någon tråd.
 */
export function startMedley(eventId: string, config: Pick<EventConfig, 'songs' | 'thread' | 'player'> | null | undefined): Medley | null {
  const cues = medleyCues(config)
  if (cues.length === 0) return null
  medleys.get(eventId)?.cancel()
  const medley = new Medley(eventId, cues, { player: config?.player, medleyMs: config?.thread?.medleyMs ?? DEFAULT_MEDLEY_MS })
  medleys.set(eventId, medley)
  notifyRegistry()
  void medley.start()
  return medley
}

/** Avbryter medleyt (stop om det spelar) och glömmer det. */
export async function stopMedley(eventId: string): Promise<void> {
  const medley = medleys.get(eventId)
  if (!medley) return
  medleys.delete(eventId)
  notifyRegistry()
  await medley.stop()
}
