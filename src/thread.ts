// Röd tråd (#171): rena hjälpfunktioner som delas av admin och gäst.
// Poängen räknas i src/scoring.ts (threadPoints).
import type { EventConfig, ThreadConfig } from './types'

/** Trådlåtarnas id i quizets ordning (`config/songs/{sId}/order`). Låtar som inte finns hoppas över. */
export function threadSongIds(config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined): string[] {
  const songs = config?.songs ?? {}
  return Object.keys(config?.thread?.songIds ?? {})
    .filter((sId) => songs[sId])
    .sort((a, b) => songs[a]!.order - songs[b]!.order || (a < b ? -1 : 1))
}

/** Om eventet har en tråd. Saknas `config/thread`, eller har den inga låtar, finns ingen tråd. */
export function hasThread(config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined): config is Pick<EventConfig, 'songs'> & { thread: ThreadConfig } {
  return threadSongIds(config).length > 0
}

/** ”Röd tråd n/N” för en låt: n är platsen bland trådlåtarna, N antalet. Null om låten inte ingår. */
export function threadPosition(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  songId: string | null | undefined,
): { n: number; total: number } | null {
  const ids = threadSongIds(config)
  const index = songId ? ids.indexOf(songId) : -1
  return index < 0 ? null : { n: index + 1, total: ids.length }
}

/**
 * `live/thread/played` efter *Spela låt* på `songId`: antalet trådlåtar med
 * `order` till och med den spelade låten, men aldrig lägre än nuvarande värde.
 * Null om låten inte är en trådlåt (då skrivs inget).
 */
export function playedAfter(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  songId: string,
  current: number | null | undefined,
): number | null {
  const position = threadPosition(config, songId)
  return position ? Math.max(current ?? 0, position.n) : null
}

/** Låsbonusen: +1 p per trådlåt som inte har spelats, högst +3. Ges bara vid Rätt. */
export function lockBonus(total: number, played: number | null | undefined): number {
  return Math.max(0, Math.min(3, total - (played ?? 0)))
}

/** Normaliserar ett trådsvar: NFKC, gemener, skiljetecken och symboler bort, blanksteg ihopslagna. */
export function normalizeThreadAnswer(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('sv')
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

/** Nyckeln i `secret/threadGrades`: den normaliserade texten, eller `_tom` för tom text. Innehåller inga tecken som databasen förbjuder i nycklar. */
export function threadGradeKey(text: string | null | undefined): string {
  return normalizeThreadAnswer(text) || '_tom'
}
