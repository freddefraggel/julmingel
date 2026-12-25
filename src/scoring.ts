// Alla beräkningar: poäng, stjärnor, topplista och Kvällens glögg.
// Rena funktioner utan Firebase-beroenden, så att de kan enhetstestas.
import type {
  Answer,
  AnswerValue,
  Criterion,
  GloggNumber,
  GloggOfEvening,
  Guest,
  GuestClass,
  GuestRatings,
  LeaderboardEntry,
  EventConfig,
  QuestionTiming,
  ThreadAnswer,
  ThreadGrade,
  ThreadResult,
} from './types'
import { distanceKm, isLatLng, MAP_POINTS, pointsForDistance, regionOf } from './map'
import { lockBonus, threadGradeKey, threadSongIds } from './thread'

/** qId → när frågan öppnades och hur länge den var öppen, från `secret/quizTimes`. */
export type QuizConfig = Record<string, QuestionTiming>

/** En rad i topplistan, sorterad. */
export type ScoreRow = LeaderboardEntry & {
  uid: string
  name: string
}

/**
 * Stjärnor för ett rätt svar, efter hur stor del av tiden som var kvar:
 * > 0,75 → 3, > 0,50 → 2, > 0,25 → 1, annars 0.
 * Räknas i heltal (kvar · 4 jämfört med durationMs · n) så att gränserna blir exakta.
 */
export function starsFor(at: number, timing: QuestionTiming): number {
  const { openedAt, durationMs } = timing
  if (!(durationMs > 0)) return 0
  const remaining4 = (openedAt + durationMs - at) * 4
  if (remaining4 > durationMs * 3) return 3
  if (remaining4 > durationMs * 2) return 2
  if (remaining4 > durationMs) return 1
  return 0
}

const byName = new Intl.Collator('sv').compare

/** Poäng för rätt svar på en fråga med A–D (text eller bild). */
export const CHOICE_POINTS = 2
/** Poäng för exakt rätt år; ett poäng mindre per år ifrån. */
export const YEAR_POINTS = 3

/**
 * Poäng för ett svar (#109):
 * - A–D: 2 för rätt svar, annars 0.
 * - Årtal (facit är ett heltal): max(0, 3 − |svar − facit|), alltså 3 för
 *   exakt rätt år, 2 för ett år ifrån, 1 för två år ifrån och annars 0.
 * - Karta (facit är en punkt med kartbit): 3, 2 eller 1 efter avståndet till
 *   rätt plats, med kartbitens steg i src/map.ts. Längre bort ger 0.
 * Inget svar, eller ett svar av fel sort, ger 0.
 */
export function pointsFor(choice: AnswerValue | null | undefined, correct: AnswerValue): number {
  if (typeof correct === 'number') {
    if (typeof choice !== 'number') return 0
    return Math.max(0, YEAR_POINTS - Math.abs(choice - correct))
  }
  if (typeof correct === 'object') {
    if (!isLatLng(correct) || !isLatLng(choice)) return 0
    return pointsForDistance(distanceKm(choice, correct), regionOf(correct))
  }
  return choice === correct ? CHOICE_POINTS : 0
}

/** Högsta möjliga poäng på en fråga, efter facit. */
export function maxPointsFor(correct: AnswerValue): number {
  if (typeof correct === 'number') return YEAR_POINTS
  if (typeof correct === 'object') return MAP_POINTS
  return CHOICE_POINTS
}

/**
 * Räknar poäng och stjärnor för alla gäster och sorterar topplistan.
 *
 * - Poäng per svar enligt `pointsFor`: 2 för rätt på A–D, 3/2/1 för årtal.
 * - Stjärnor för alla svar som ger poäng, också årtal som är 1–2 år fel.
 * - Sortering: poäng, stjärnor, namn. Lika poäng och lika stjärnor ger delad
 *   placering (1, 1, 3, …).
 * - Alla i `guests` kommer med, även de som inte svarat. Den som svarat utan
 *   att finnas bland gästerna (t.ex. borttagen dubblett) räknas inte.
 * - Frågor utan facit eller utan tidpunkt hoppas över. Frågetypen syns på
 *   facit: ett heltal är ett årtal, en punkt är en karta, en bokstav är A–D.
 * - Röd tråd (#179), valfri: trådpoängen enligt `threadResults` läggs till
 *   `points` men ger inga stjärnor. Utan `thread` blir listan som förut.
 */
export function score(
  answers: Record<string, Record<string, Answer>> | undefined,
  correct: Record<string, AnswerValue> | undefined,
  quizConfig: QuizConfig,
  guests: Record<string, Pick<Guest, 'name'>> | undefined,
  thread?: ThreadScoreInput,
): ScoreRow[] {
  const totals = new Map<string, { points: number; stars: number }>()
  for (const uid of Object.keys(guests ?? {})) totals.set(uid, { points: 0, stars: 0 })

  for (const [qId, byUid] of Object.entries(answers ?? {})) {
    const right = correct?.[qId]
    const timing = quizConfig[qId]
    if (right === undefined || right === null || !timing) continue
    for (const [uid, answer] of Object.entries(byUid ?? {})) {
      const total = totals.get(uid)
      if (!total || !answer) continue
      const points = pointsFor(answer.choice, right)
      if (points === 0) continue
      total.points += points
      total.stars += starsFor(answer.at, timing)
    }
  }

  if (thread) {
    for (const [uid, result] of Object.entries(threadResults(thread, guests))) {
      totals.get(uid)!.points += result.points
    }
  }

  const rows = [...totals].map(([uid, t]) => ({ uid, name: guests?.[uid]?.name ?? '', ...t, rank: 0 }))
  rows.sort((a, b) => b.points - a.points || b.stars - a.stars || byName(a.name, b.name) || (a.uid < b.uid ? -1 : 1))
  rows.forEach((row, i) => {
    const prev = rows[i - 1]
    row.rank = prev && prev.points === row.points && prev.stars === row.stars ? prev.rank : i + 1
  })
  return rows
}

/** Topplistan i formen som skrivs till `results/leaderboard` och `secret/leaderboard`. */
export function toLeaderboard(rows: ScoreRow[]): Record<string, LeaderboardEntry> {
  return Object.fromEntries(rows.map(({ uid, points, stars, rank, name }) => [uid, { points, stars, rank, name }]))
}

/**
 * Kvällens glögg per klass: snittet av alla betyg på alla kriterier, där
 * kriterier med `lowIsGood` räknas som 6 − värdet. Högst snitt vinner.
 *
 * Ett betyg räknas i gästens nuvarande klass. Betyg på kriterier som inte
 * finns, nummer utan glögg och värden utanför 1–5 räknas inte. Vid lika snitt
 * vinner lägst gId, så resultatet blir detsamma varje gång. En klass utan
 * betyg saknas i svaret.
 */
export function gloggOfEvening(
  ratings: Record<string, GuestRatings> | undefined,
  guests: Record<string, Pick<Guest, 'class'>> | undefined,
  criteria: Record<string, Pick<Criterion, 'lowIsGood'>> | undefined,
  numbers: Partial<Record<GuestClass, Record<GloggNumber, string>>> | undefined,
): Partial<Record<GuestClass, GloggOfEvening>> {
  const result: Partial<Record<GuestClass, GloggOfEvening>> = {}
  for (const [cls, averages] of Object.entries(gloggAverages(ratings, guests, criteria, numbers)) as [GuestClass, Record<string, number>][]) {
    const best = rankGloggs(averages)[0]
    if (best) result[cls] = best
  }
  return result
}

/**
 * Hela glögglistan: snittet per glögg och klass, räknat som Kvällens glögg.
 * Skrivs till `results/gloggRanking/{class}/{gId}` så att gästerna ser alla glögger.
 */
export function gloggAverages(
  ratings: Record<string, GuestRatings> | undefined,
  guests: Record<string, Pick<Guest, 'class'>> | undefined,
  criteria: Record<string, Pick<Criterion, 'lowIsGood'>> | undefined,
  numbers: Partial<Record<GuestClass, Record<GloggNumber, string>>> | undefined,
): Partial<Record<GuestClass, Record<string, number>>> {
  const sums = new Map<GuestClass, Map<string, { sum: number; count: number }>>()

  for (const [uid, byNumber] of Object.entries(ratings ?? {})) {
    const cls = guests?.[uid]?.class
    if (!cls) continue
    for (const [number, byCriterion] of Object.entries(byNumber ?? {})) {
      const gId = numbers?.[cls]?.[number]
      if (!gId) continue
      for (const [cId, value] of Object.entries(byCriterion ?? {})) {
        const criterion = criteria?.[cId]
        if (!criterion || !Number.isInteger(value) || value < 1 || value > 5) continue
        const perGlogg = sums.get(cls) ?? new Map()
        sums.set(cls, perGlogg)
        const s = perGlogg.get(gId) ?? { sum: 0, count: 0 }
        s.sum += criterion.lowIsGood ? 6 - value : value
        s.count += 1
        perGlogg.set(gId, s)
      }
    }
  }

  const result: Partial<Record<GuestClass, Record<string, number>>> = {}
  for (const [cls, perGlogg] of sums) {
    result[cls] = Object.fromEntries([...perGlogg].map(([gId, { sum, count }]) => [gId, sum / count]))
  }
  return result
}

/** Glöggerna efter snitt, högst först; lika snitt sorteras på gId (samma vinnare som Kvällens glögg). */
export function rankGloggs(averages: Record<string, number> | null | undefined): GloggOfEvening[] {
  return Object.entries(averages ?? {})
    .map(([gId, avg]) => ({ gId, avg }))
    .sort((a, b) => b.avg - a.avg || (a.gId < b.gId ? -1 : 1))
}

/**
 * Röd tråd (#171): poängen för en gäst. Rätt 4 p, plus låsbonusen
 * min(3, N − playedAtLock) om gästen låste; Delvis 2 p; Fel eller inget svar 0 p.
 * Tråden ger inga stjärnor.
 */
export function threadPoints(
  grade: ThreadGrade | null | undefined,
  answer: Pick<ThreadAnswer, 'locked' | 'playedAtLock'> | null | undefined,
  total: number,
): { points: number; bonus: number } {
  if (grade === 'partial') return { points: 2, bonus: 0 }
  if (grade !== 'right') return { points: 0, bonus: 0 }
  const bonus = answer?.locked ? lockBonus(total, answer.playedAtLock) : 0
  return { points: 4 + bonus, bonus }
}

/**
 * Röd tråd till `score()` (#179): antalet trådlåtar N, gästernas svar
 * (`threadAnswers`) och rättningen (`secret/threadGrades`).
 */
export type ThreadScoreInput = {
  total: number
  answers: Record<string, ThreadAnswer> | null | undefined
  grades: Record<string, ThreadGrade> | null | undefined
}

/**
 * Indata till `score()` för ett event med tråd, eller undefined om eventet
 * saknar tråd. N är antalet trådlåtar enligt `threadSongIds`.
 */
export function threadScoreInput(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  answers: Record<string, ThreadAnswer> | null | undefined,
  grades: Record<string, ThreadGrade> | null | undefined,
): ThreadScoreInput | undefined {
  const total = threadSongIds(config).length
  return total > 0 ? { total, answers, grades } : undefined
}

/**
 * Röd tråd per gäst (#179), i formen för `results/thread`. Gästens svarsgrupp
 * hittas med `threadGradeKey`; inget svar eller en grupp som inte är rättad
 * räknas som Fel. Bara gäster i `guests` kommer med.
 */
export function threadResults(
  thread: ThreadScoreInput,
  guests: Record<string, unknown> | null | undefined,
): Record<string, ThreadResult> {
  const result: Record<string, ThreadResult> = {}
  for (const uid of Object.keys(guests ?? {})) {
    const answer = thread.answers?.[uid]
    const grade: ThreadGrade = (answer && thread.grades?.[threadGradeKey(answer.text)]) || 'wrong'
    const { points, bonus } = threadPoints(grade, answer, thread.total)
    result[uid] = { grade, bonus, points }
  }
  return result
}
