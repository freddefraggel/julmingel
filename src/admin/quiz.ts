// Musikquizet hos admin: frågornas ordning, vad som kommer härnäst och svaren.
// Rena funktioner utan Firebase, så att de kan testas.
import { distanceKm, isLatLng } from '../map'
import { pointsFor } from '../scoring'
import { songCues, type SongCue } from '../spotify'
import type { Answer, AnswerValue, Choice, EventConfig, Guest, LatLng, Question, YearRange } from '../types'

export const CHOICES: readonly Choice[] = ['A', 'B', 'C', 'D']

/** En fråga på sin plats i quizet. */
export type PlannedQuestion = {
  qId: string
  question: Question
  cue: SongCue
  /** 1-baserat inom låten och i hela quizet. */
  inSong: number
  songCount: number
  overall: number
  /** Första frågan på låten: då startas låten. */
  startsSong: boolean
  durationMs: number
}

/**
 * Alla frågor i spelordning: låtarna i `order`, frågorna i `order` inom låten.
 * Frågor till en låt som inte finns hoppas över.
 */
export function quizPlan(config: EventConfig | null | undefined): PlannedQuestion[] {
  const cues = songCues(config?.songs)
  const questions = Object.entries(config?.questions ?? {}).sort(
    ([a, x], [b, y]) => x.order - y.order || (a < b ? -1 : 1),
  )
  const plan: PlannedQuestion[] = []
  for (const cue of cues) {
    const song = config!.songs![cue.songId]!
    const own = questions.filter(([, q]) => q.songId === cue.songId)
    own.forEach(([qId, question], i) => {
      plan.push({
        qId,
        question,
        cue,
        inSong: i + 1,
        songCount: own.length,
        overall: plan.length + 1,
        startsSong: i === 0,
        durationMs: Math.max(1, song.secondsPerQuestion) * 1000,
      })
    })
  }
  return plan
}

/** ”Låt 2 · fråga 1 av 3” */
export function positionLabel(p: PlannedQuestion): string {
  return `Låt ${p.cue.number} · fråga ${p.inSong} av ${p.songCount}`
}

export type AnswerStats = {
  counts: Record<Choice, number>
  answered: number
  /** Namnen på gästerna som inte har svarat, i bokstavsordning. */
  waiting: string[]
}

/** Fördelningen av svaren och vilka som inte har svarat. Bara gäster som finns räknas. */
export function answerStats(answers: Record<string, Answer> | null | undefined, guests: Record<string, Guest> | null | undefined): AnswerStats {
  const counts: Record<Choice, number> = { A: 0, B: 0, C: 0, D: 0 }
  let answered = 0
  const waiting: string[] = []
  for (const [uid, guest] of Object.entries(guests ?? {})) {
    const choice = answers?.[uid]?.choice
    if (typeof choice === 'string' && choice in counts) {
      counts[choice] += 1
      answered += 1
    } else if (typeof choice === 'number' || isLatLng(choice)) {
      // Årtals- och kartfrågor: fördelningen räknas i yearAnswerStats och mapAnswerStats.
      answered += 1
    } else {
      waiting.push(guest.name)
    }
  }
  waiting.sort(new Intl.Collator('sv').compare)
  return { counts, answered, waiting }
}

/** Hela sekunder kvar till `openedAt + durationMs` i serverns tid, aldrig under 0. */
export function secondsLeft(openedAt: number, durationMs: number, serverNow: number): number {
  return Math.max(0, Math.ceil((openedAt + durationMs - serverNow) / 1000))
}

/** Vad huvudknappen gör: starta en låt, visa en fråga, eller inget (frågan är öppen eller quizet är klart). */
export type QuizAction =
  | { kind: 'play'; target: PlannedQuestion; label: string }
  /** Spela vidare (#167): låten är pausad och fortsätter där den stannade. */
  | { kind: 'resume'; target: PlannedQuestion; label: string }
  | { kind: 'open'; target: PlannedQuestion; label: string }
  | { kind: 'wait'; label: string }

/** Sidoknappen: pausa eller hoppa över låten, eller stänga en öppen fråga. */
export type QuizSide = { kind: 'pause' | 'skip' | 'close'; label: string } | null

export type QuizControl = {
  /** Frågan som admin ser just nu: den som visas, eller nästa att visa. */
  current: PlannedQuestion | null
  primary: QuizAction
  side: QuizSide
  /** ”Sedan: fråga 5 – Vem sjunger?” */
  later: string
}

/** Första frågan på låten efter `p`, eller null om det var sista låten. */
export function nextSong(plan: readonly PlannedQuestion[], p: PlannedQuestion): PlannedQuestion | null {
  return plan.find((q) => q.overall > p.overall && q.startsSong) ?? null
}

const playAction = (target: PlannedQuestion): QuizAction => ({ kind: 'play', target, label: `Spela låt ${target.cue.number}` })

/**
 * Huvudknappen i quizet, efter läget i `live/quiz`:
 * - `idle` → *Spela låt N* (låten startar, ingen fråga, ingen tid)
 * - `playing` → *Visa fråga N* (tiden startar)
 * - `open` → avstängd *Fråga N är öppen · 18 s kvar*, med *Stäng frågan nu* bredvid
 * - `closed` → *Visa fråga N+1 · samma låt*, *Spela låt M* eller klart
 *
 * I läget `idle` pekar `qId` på frågan som quizet fortsätter med; saknas den börjar quizet från början.
 */
export function quizControl(
  plan: readonly PlannedQuestion[],
  quiz: { state: string; qId?: string } | null | undefined,
  secondsLeft: number | null,
  /** Låten som är pausad (live/player/status), så att den kan spelas vidare i stället för att börja om. */
  pausedSongId: string | null = null,
): QuizControl {
  const find = (qId: string | undefined) => plan.find((p) => p.qId === qId) ?? null
  const state = quiz?.state ?? 'idle'
  const at = find(quiz?.qId)
  const done: QuizAction = { kind: 'wait', label: 'Alla frågor klara – starta rättningen när ni vill' }
  // overall är 1-baserat, så plan[p.overall] är frågan efter p.
  const after = (p: PlannedQuestion | null) => (p ? (plan[p.overall] ?? null) : null)

  const laterFrom = (p: PlannedQuestion | null): string => {
    const next = after(p)
    if (!next) return 'Sista frågan'
    if (!next.startsSong) return `Sedan: fråga ${next.overall} – ${next.question.text}`
    const count = plan.filter((q) => q.cue.songId === next.cue.songId).length
    return `Sedan: låt ${next.cue.number} (${count === 1 ? '1 fråga' : `${count} frågor`})`
  }

  if (state === 'playing' && at) {
    return {
      current: at,
      primary: { kind: 'open', target: at, label: `Visa fråga ${at.overall}` },
      side: { kind: 'pause', label: 'Pausa låten' },
      later: laterFrom(at),
    }
  }
  if (state === 'open' && at) {
    const left = secondsLeft === null ? '' : ` · ${secondsLeft} s kvar`
    return {
      current: at,
      primary: { kind: 'wait', label: `Fråga ${at.overall} är öppen${left}` },
      side: { kind: 'close', label: 'Stäng frågan nu' },
      later: laterFrom(at),
    }
  }
  if (state === 'closed' && at) {
    const next = after(at)
    const primary: QuizAction = !next
      ? done
      : next.startsSong
        ? playAction(next)
        : { kind: 'open', target: next, label: `Visa fråga ${next.overall} · samma låt` }
    return { current: at, primary, side: next ? { kind: 'pause', label: 'Pausa låten' } : null, later: laterFrom(next) }
  }
  // idle: fortsätt där quizet pausades, annars från början.
  const target = at ?? plan[0] ?? null
  if (!target) return { current: null, primary: done, side: null, later: 'Sista frågan' }
  const resumes = pausedSongId !== null && target.cue.songId === pausedSongId
  return {
    current: target,
    primary: resumes ? { kind: 'resume', target, label: `Spela vidare · låt ${target.cue.number}` } : playAction(target),
    side: nextSong(plan, target) ? { kind: 'skip', label: 'Hoppa över låten' } : null,
    later: laterFrom(target),
  }
}

/** Ett år i fördelningen. `distance` är antal år från rätt år, null utan facit. */
export type YearBar = { year: number; count: number; distance: number | null }

export type YearAnswerStats = {
  /** Ett värde per år från `min` till `max`. */
  bars: YearBar[]
  /** Flest svar på ett och samma år, för att skala staplarna. */
  top: number
  answered: number
  /** Svarade exakt rätt år. */
  exact: number
  /** Inom ±2 år, alltså får poäng. */
  scoring: number
  /** Snittet av gissningarna, avrundat till helt år. Null utan svar. */
  averageYear: number | null
  /** Hur många år ifrån gästerna var i snitt. Null utan svar eller facit. */
  averageOff: number | null
}

/**
 * Fördelningen av svaren på en årtalsfråga: antal per år, hur många som
 * hade exakt rätt och fick poäng (±2 år), och snittgissningen. Bara gäster
 * som finns räknas, och år utanför tidslinjen hamnar i kanten.
 */
export function yearAnswerStats(
  answers: Record<string, Answer> | null | undefined,
  guests: Record<string, Guest> | null | undefined,
  range: YearRange,
  correct: AnswerValue | null | undefined,
): YearAnswerStats {
  const min = Math.min(range.min, range.max)
  const max = Math.max(range.min, range.max)
  const right = typeof correct === 'number' ? correct : null
  const bars: YearBar[] = []
  for (let year = min; year <= max; year++) bars.push({ year, count: 0, distance: right === null ? null : Math.abs(year - right) })

  let answered = 0
  let exact = 0
  let scoring = 0
  let sum = 0
  let offSum = 0
  for (const uid of Object.keys(guests ?? {})) {
    const choice = answers?.[uid]?.choice
    if (typeof choice !== 'number' || !Number.isFinite(choice)) continue
    const year = Math.min(max, Math.max(min, Math.round(choice)))
    bars[year - min]!.count += 1
    answered += 1
    sum += choice
    if (right !== null) {
      const off = Math.abs(choice - right)
      offSum += off
      if (off === 0) exact += 1
      if (pointsFor(choice, right) > 0) scoring += 1
    }
  }

  return {
    bars,
    top: bars.reduce((most, bar) => Math.max(most, bar.count), 0),
    answered,
    exact,
    scoring,
    averageYear: answered ? Math.round(sum / answered) : null,
    averageOff: answered && right !== null ? offSum / answered : null,
  }
}

/** ”4,2 år ifrån”, med en decimal och svenskt decimaltecken. */
export function formatYearsOff(off: number): string {
  const rounded = Math.round(off * 10) / 10
  return `${rounded.toLocaleString('sv-SE', { maximumFractionDigits: 1 })} år ifrån`
}

/** Ett svar på en kartfråga. `km` och `points` är null utan facit. */
export type MapAnswerRow = { uid: string; name: string; point: LatLng; km: number | null; points: number | null }

export type MapAnswerStats = {
  /** Svaren, närmast först när facit finns, annars i namnordning. */
  rows: MapAnswerRow[]
  answered: number
  /** Fick poäng. */
  scoring: number
  /** Hur långt ifrån gästerna var i snitt, i km. Null utan svar eller facit. */
  averageKm: number | null
}

/**
 * Svaren på en kartfråga: var gästerna satte nålen, hur långt ifrån rätt plats
 * de var och hur många som fick poäng. Bara gäster som finns räknas.
 */
export function mapAnswerStats(
  answers: Record<string, Answer> | null | undefined,
  guests: Record<string, Guest> | null | undefined,
  correct: AnswerValue | null | undefined,
): MapAnswerStats {
  const right = isLatLng(correct) ? correct : null
  const rows: MapAnswerRow[] = []
  for (const [uid, guest] of Object.entries(guests ?? {})) {
    const choice = answers?.[uid]?.choice
    if (!isLatLng(choice)) continue
    rows.push({
      uid,
      name: guest.name,
      point: choice,
      km: right ? distanceKm(choice, right) : null,
      points: right ? pointsFor(choice, correct!) : null,
    })
  }
  const byName = new Intl.Collator('sv').compare
  rows.sort((a, b) => (a.km ?? 0) - (b.km ?? 0) || byName(a.name, b.name))
  const answered = rows.length
  return {
    rows,
    answered,
    scoring: rows.filter((r) => (r.points ?? 0) > 0).length,
    averageKm: answered && right ? rows.reduce((sum, r) => sum + (r.km ?? 0), 0) / answered : null,
  }
}
