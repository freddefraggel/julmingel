// Röd tråd (#171): rena hjälpfunktioner som delas av admin och gäst.
// Poängen räknas i src/scoring.ts (threadPoints).
import type { EventConfig, LiveState, ThreadAnswer, ThreadConfig, ThreadGrade, ThreadResult, ThreadReveal, ThreadSecret } from './types'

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

/** En svarsgrupp i rättningen (#178): lika svar efter normalisering. */
export type ThreadAnswerGroup = {
  /** Nyckeln i `secret/threadGrades` (`threadGradeKey`). */
  key: string
  /** En representativ originaltext: den vanligaste stavningen i gruppen. Tom för `_tom`. */
  text: string
  count: number
  locked: number
  /** Matchar facit eller en godkänd formulering, och blir Rätt automatiskt. */
  auto: boolean
}

/**
 * Grupperar trådsvaren för rättningen. Grupperna sorteras efter antal svar och
 * sedan text. Tomma svar hamnar i gruppen `_tom`, som aldrig blir Rätt automatiskt.
 */
export function groupThreadAnswers(
  answers: Record<string, Pick<ThreadAnswer, 'text' | 'locked'>> | null | undefined,
  secret: Pick<ThreadSecret, 'answer' | 'accepted'> | null | undefined,
): ThreadAnswerGroup[] {
  const acceptedKeys = new Set(
    [secret?.answer, ...Object.values(secret?.accepted ?? {})].map(normalizeThreadAnswer).filter((key) => key !== ''),
  )
  const groups = new Map<string, { count: number; locked: number; spellings: Map<string, number> }>()
  for (const answer of Object.values(answers ?? {})) {
    const key = threadGradeKey(answer?.text)
    const group = groups.get(key) ?? { count: 0, locked: 0, spellings: new Map<string, number>() }
    group.count++
    if (answer?.locked) group.locked++
    const spelling = (answer?.text ?? '').trim().replace(/\s+/gu, ' ')
    group.spellings.set(spelling, (group.spellings.get(spelling) ?? 0) + 1)
    groups.set(key, group)
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      text: [...group.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'))[0]![0],
      count: group.count,
      locked: group.locked,
      auto: key !== '_tom' && acceptedKeys.has(key),
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'sv'))
}

/** Rättningen som sparas: automatiska grupper Rätt, `_tom` och ej rättade Fel. */
export function threadGradesToSave(
  groups: readonly ThreadAnswerGroup[],
  chosen: Record<string, ThreadGrade | null | undefined>,
): Record<string, ThreadGrade> {
  const grades: Record<string, ThreadGrade> = {}
  for (const group of groups) {
    grades[group.key] = group.auto ? 'right' : group.key === '_tom' ? 'wrong' : (chosen[group.key] ?? 'wrong')
  }
  return grades
}

/**
 * Om rättningen av tråden fortfarande får ändras: tills steget `thread` har
 * visats. När `reveal/thread` finns (`revealed`, #180) är rättningen låst för
 * gott, även om admin går tillbaka till ett tidigare steg. Steget `thread`,
 * `reveal` och kvällen klar låser den också.
 */
export function threadGradingOpen(live: Pick<LiveState, 'stage' | 'wrapup'> | null | undefined, revealed = false): boolean {
  if (revealed) return false
  if (live?.stage === 'done') return false
  if (live?.stage !== 'wrapup') return true
  const step = live.wrapup?.step
  return step !== 'thread' && step !== 'reveal'
}

/** Om rättningsläget får startas: utan tråd alltid, med tråd först när tråden är rättad. */
export function canStartWrapup(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  live: Pick<LiveState, 'thread'> | null | undefined,
): boolean {
  return !hasThread(config) || live?.thread?.state === 'graded'
}

/**
 * `reveal/thread` i steget `thread` (#180): facit och trådlåtarnas titlar från
 * `secret/thread`, och `stats` räknat på resultatet per gäst. `right` är antalet
 * gäster med Rätt, `lockedRight` hur många av dem som hade låst. Titlar för
 * låtar som inte är trådlåtar, eller tomma titlar, kommer inte med.
 */
export function threadRevealOf(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  secret: Pick<ThreadSecret, 'answer' | 'titles'>,
  answers: Record<string, Pick<ThreadAnswer, 'locked'>> | null | undefined,
  results: Record<string, Pick<ThreadResult, 'grade'>>,
): ThreadReveal {
  const titles: Record<string, string> = {}
  for (const sId of threadSongIds(config)) {
    const title = secret.titles?.[sId]?.trim()
    if (title) titles[sId] = title
  }
  const right = Object.keys(results).filter((uid) => results[uid]!.grade === 'right')
  const reveal: ThreadReveal = {
    answer: secret.answer,
    stats: { right: right.length, lockedRight: right.filter((uid) => answers?.[uid]?.locked === true).length },
  }
  if (Object.keys(titles).length > 0) reveal.titles = titles
  return reveal
}

/** ”Blue Christmas – Elvis Presley” → titel och artist. Utan tankstreck blir hela texten titel. */
export function splitThreadTitle(text: string): { title: string; artist: string | null } {
  const at = text.lastIndexOf(' – ')
  if (at < 0) return { title: text.trim(), artist: null }
  return { title: text.slice(0, at).trim(), artist: text.slice(at + 3).trim() || null }
}