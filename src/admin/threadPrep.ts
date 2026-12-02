// Röd tråd på Förbered kvällen (#173): utkastet i kortet och hur det blir
// till config/thread och secret/thread. Rena funktioner utan Firebase.
import type { ThreadConfig, ThreadSecret } from '../types'
import { formatStart, parseStart, type DraftSong } from './preparation'

/** Standardtider från specen: 120 s för tråd-frågan, 10 s per låt i medleyt. */
export const DEFAULT_THREAD_SECONDS = 120
export const DEFAULT_MEDLEY_SECONDS = 10

/** Rekommenderat antal trådlåtar. */
export const THREAD_MIN_SONGS = 4
export const THREAD_MAX_SONGS = 6

/** Det tråden kan ge som mest: Rätt 4 p plus låsbonus högst +3 (threadPoints i src/scoring.ts). */
export const THREAD_MAX_POINTS = 4 + 3

/** Det admin redigerar i kortet Röd tråd. */
export type ThreadDraft = {
  /** Facit, t.ex. ”En färg i titeln”. */
  answer: string
  /** Godkända formuleringar, i den ordning admin lade till dem. */
  accepted: string[]
  /** Valda trådlåtar. Ordningen spelar ingen roll; quizets ordning gäller. */
  songIds: string[]
  /** sId → titel som visas vid avslöjandet. Sparas bara för valda låtar. */
  titles: Record<string, string>
  /** Tid för tråd-frågan i sekunder, som text i fältet. */
  seconds: string
  /** Sekunder per låt i medleyt, som text i fältet. */
  medleySeconds: string
  /** sId → var låten börjar i medleyt, m:ss som text. Tomt = låtens vanliga starttid. */
  medleyStarts: Record<string, string>
}

/** Ett tomt utkast med specens standardtider. */
export function newThreadDraft(): ThreadDraft {
  return {
    answer: '',
    accepted: [],
    songIds: [],
    titles: {},
    seconds: String(DEFAULT_THREAD_SECONDS),
    medleySeconds: String(DEFAULT_MEDLEY_SECONDS),
    medleyStarts: {},
  }
}

/** Utkastet för en sparad tråd, eller null om eventet inte har någon. */
export function toThreadDraft(config: ThreadConfig | null | undefined, secret: ThreadSecret | null | undefined): ThreadDraft | null {
  if (!config && !secret) return null
  const accepted = Object.entries(secret?.accepted ?? {})
    .sort(([a], [b]) => a.localeCompare(b, 'sv', { numeric: true }))
    .map(([, text]) => text)
  return {
    answer: secret?.answer ?? '',
    accepted,
    songIds: Object.keys(config?.songIds ?? {}),
    titles: { ...(secret?.titles ?? {}) },
    seconds: String(config?.durationMs ? Math.round(config.durationMs / 1000) : DEFAULT_THREAD_SECONDS),
    medleySeconds: String(config?.medleyMs ? Math.round(config.medleyMs / 1000) : DEFAULT_MEDLEY_SECONDS),
    medleyStarts: Object.fromEntries(Object.entries(config?.startMs ?? {}).map(([sId, ms]) => [sId, formatStart(ms)])),
  }
}

/** Heltal sekunder i [min, max], med eller utan ” s” efter. Annat → null. */
function parseWholeSeconds(text: string, min: number, max: number): number | null {
  const t = text.trim().replace(/\s*s$/, '')
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= min && n <= max ? n : null
}

/** Tid för tråd-frågan: 10–600 s. */
export const parseThreadSeconds = (text: string) => parseWholeSeconds(text, 10, 600)
/** Sekunder per låt i medleyt: 3–60 s. */
export const parseMedleySeconds = (text: string) => parseWholeSeconds(text, 3, 60)

/** Valda låtar som finns i quizet, i quizets ordning. */
export function selectedSongs(songs: readonly DraftSong[], draft: ThreadDraft): DraftSong[] {
  const chosen = new Set(draft.songIds)
  return songs.filter((s) => chosen.has(s.songId))
}

/** Låtens namn i listan: ”Titel – Artist”, eller ”Låt n” när titel saknas. */
export function songLabel(song: DraftSong, index: number): string {
  const title = song.title.trim()
  const artist = song.artist.trim()
  if (title && artist) return `${title} – ${artist}`
  return title || `Låt ${index + 1}`
}

/** Förslaget till titel vid avslöjandet: ”Titel – Artist” från låten. */
export function suggestedTitle(song: DraftSong): string {
  const title = song.title.trim()
  const artist = song.artist.trim()
  return title && artist ? `${title} – ${artist}` : title
}

export type ThreadWarnings = {
  /** Färre än 4 eller fler än 6 valda låtar, annars null. */
  count: 'few' | 'many' | null
  /** Quizets första och/eller sista låt ingår. */
  first: boolean
  last: boolean
  /** Par av trådlåtar som ligger i rad, som låtnummer i quizet (1, 2, …). */
  adjacent: [number, number][]
}

/** Varningarna i kortet. De hindrar inte att tråden sparas. */
export function threadWarnings(songs: readonly DraftSong[], draft: ThreadDraft): ThreadWarnings {
  const chosen = new Set(draft.songIds)
  const picked = songs.map((s) => chosen.has(s.songId))
  const n = picked.filter(Boolean).length
  const adjacent: [number, number][] = []
  for (let i = 1; i < picked.length; i++) if (picked[i - 1] && picked[i]) adjacent.push([i, i + 1])
  return {
    count: n < THREAD_MIN_SONGS ? 'few' : n > THREAD_MAX_SONGS ? 'many' : null,
    first: picked.length > 0 && picked[0] === true,
    last: picked.length > 0 && picked[picked.length - 1] === true,
    adjacent,
  }
}

/**
 * Det som måste rättas innan tråden kan sparas. `savedSongs` är låtarna som
 * finns i databasen: en trådlåt måste vara sparad, annars pekar tråden på en
 * låt som inte finns.
 */
export function threadProblems(
  songs: readonly DraftSong[],
  draft: ThreadDraft,
  savedSongs: Record<string, unknown> | undefined,
): string[] {
  const list: string[] = []
  const picked = selectedSongs(songs, draft)
  if (!draft.answer.trim()) list.push('Skriv den röda tråden (facit).')
  if (picked.length === 0) list.push('Välj minst en låt i tråden.')
  if (picked.some((s) => !savedSongs?.[s.songId])) list.push('Spara kvällen först, så att alla låtar i tråden finns sparade.')
  if (parseThreadSeconds(draft.seconds) === null) list.push('Tid för tråd-frågan ska vara 10–600 sekunder.')
  if (parseMedleySeconds(draft.medleySeconds) === null) list.push('Trådmedleyt ska vara 3–60 sekunder per låt.')
  picked.forEach((s) => {
    const text = draft.medleyStarts[s.songId]?.trim()
    if (text && parseStart(text) === null) list.push(`Låt ${songs.indexOf(s) + 1}: ”Medley från” ska vara minuter:sekunder, t.ex. 1:05.`)
  })
  return list
}

/** config/thread och secret/thread för utkastet. Tider i ms, texter trimmade. */
export function toThreadPayload(songs: readonly DraftSong[], draft: ThreadDraft): { config: ThreadConfig; secret: ThreadSecret } {
  const picked = selectedSongs(songs, draft)
  const songIds: Record<string, true> = {}
  const titles: Record<string, string> = {}
  const startMs: Record<string, number> = {}
  for (const s of picked) {
    songIds[s.songId] = true
    const start = draft.medleyStarts[s.songId]?.trim() ? parseStart(draft.medleyStarts[s.songId]!) : null
    if (start !== null) startMs[s.songId] = start
    const title = (draft.titles[s.songId] ?? suggestedTitle(s)).trim()
    if (title) titles[s.songId] = title
  }
  const accepted: Record<string, string> = {}
  let k = 0
  for (const text of draft.accepted) {
    const t = text.trim()
    if (t) accepted[`a${++k}`] = t
  }
  const secret: ThreadSecret = { answer: draft.answer.trim() }
  if (k > 0) secret.accepted = accepted
  if (Object.keys(titles).length > 0) secret.titles = titles
  return {
    config: {
      songIds,
      durationMs: (parseThreadSeconds(draft.seconds) ?? DEFAULT_THREAD_SECONDS) * 1000,
      medleyMs: (parseMedleySeconds(draft.medleySeconds) ?? DEFAULT_MEDLEY_SECONDS) * 1000,
      ...(Object.keys(startMs).length > 0 ? { startMs } : {}),
    },
    secret,
  }
}

/**
 * Skrivningarna som tar bort låtar ur tråden när de tas bort ur config/songs,
 * så att de kan läggas i samma update() som resten av Förbered kvällen.
 * Bara de borttagna låtarnas egna sökvägar skrivs; resten av tråden rörs inte.
 */
export function threadSongRemovals(
  thread: ThreadConfig | null | undefined,
  songs: Record<string, unknown>,
): Record<string, null> {
  const changes: Record<string, null> = {}
  for (const sId of Object.keys(thread?.songIds ?? {})) {
    if (songs[sId]) continue
    changes[`config/thread/songIds/${sId}`] = null
    changes[`config/thread/startMs/${sId}`] = null
    changes[`secret/thread/titles/${sId}`] = null
  }
  return changes
}

/** config/thread efter threadSongRemovals, som den blir i databasen. */
export function threadConfigAfter(thread: ThreadConfig | null | undefined, songs: Record<string, unknown>): ThreadConfig | undefined {
  if (!thread) return undefined
  const songIds = Object.fromEntries(Object.keys(thread.songIds ?? {}).filter((sId) => songs[sId]).map((sId) => [sId, true as const]))
  // Utan låtar finns ingen tråd (hasThread), men tiderna ligger kvar tills admin tar bort tråden.
  if (!thread.startMs) return { ...thread, songIds }
  const startMs = Object.fromEntries(Object.entries(thread.startMs).filter(([sId]) => songs[sId]))
  const { startMs: _, ...rest } = thread
  return Object.keys(startMs).length > 0 ? { ...rest, songIds, startMs } : { ...rest, songIds }
}

/** secret/thread efter threadSongRemovals. */
export function threadSecretAfter(secret: ThreadSecret | null | undefined, songs: Record<string, unknown>): ThreadSecret | null {
  if (!secret?.titles) return secret ?? null
  const titles = Object.fromEntries(Object.entries(secret.titles).filter(([sId]) => songs[sId]))
  const { titles: _, ...rest } = secret
  return Object.keys(titles).length > 0 ? { ...rest, titles } : rest
}
