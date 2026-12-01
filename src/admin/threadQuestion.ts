// Röd tråd-frågan hos admin (#176): när den kan visas, nedräkningen och
// räknarna. Rena funktioner utan Firebase, så att de kan testas.
import { hasThread } from '../thread'
import type { EventConfig, Guest, LiveThread, QuestionTiming, ThreadAnswer } from '../types'
import type { PlannedQuestion } from './quiz'

/**
 * Var tråd-frågan står:
 * - `none`: ingen tråd, eller quizet är inte klart (kontrollpanelen är som förut)
 * - `ready`: sista frågan är stängd och tråd-frågan har inte visats → *Visa Röd tråd-frågan*
 * - `open`: tråd-frågan är öppen
 * - `done`: stängd eller rättad (rättningsvyn, #178)
 */
export type ThreadQuestionStep = 'none' | 'ready' | 'open' | 'done'

export function threadQuestionStep(
  config: Pick<EventConfig, 'songs' | 'thread'> | null | undefined,
  plan: readonly PlannedQuestion[],
  quiz: { state: string; qId?: string } | null | undefined,
  thread: LiveThread | null | undefined,
): ThreadQuestionStep {
  if (!hasThread(config)) return 'none'
  if (thread?.state === 'open') return 'open'
  if (thread?.state === 'closed' || thread?.state === 'graded') return 'done'
  const last = plan[plan.length - 1]
  return last && quiz?.state === 'closed' && quiz.qId === last.qId ? 'ready' : 'none'
}

/** Tråd-frågans tider, om den har visats (`openedAt` och `durationMs` finns). */
export function threadTiming(thread: LiveThread | null | undefined): QuestionTiming | null {
  if (!thread || typeof thread.openedAt !== 'number' || typeof thread.durationMs !== 'number') return null
  return { openedAt: thread.openedAt, durationMs: thread.durationMs }
}

export type ThreadAnswerStats = {
  /** Har låst sitt svar. */
  locked: number
  /** Har skrivit ett utkast men inte låst. */
  written: number
  /** Ingen post, eller tom text. */
  empty: number
}

/** Antal låsta, skrivna och utan svar. Bara gäster som finns räknas, och varje gäst räknas en gång. */
export function threadAnswerStats(
  answers: Record<string, ThreadAnswer> | null | undefined,
  guests: Record<string, Guest> | null | undefined,
): ThreadAnswerStats {
  const stats: ThreadAnswerStats = { locked: 0, written: 0, empty: 0 }
  for (const uid of Object.keys(guests ?? {})) {
    const answer = answers?.[uid]
    if (answer?.locked) stats.locked += 1
    else if (typeof answer?.text === 'string' && answer.text.trim() !== '') stats.written += 1
    else stats.empty += 1
  }
  return stats
}

/** ”1:12” av hela sekunder. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
