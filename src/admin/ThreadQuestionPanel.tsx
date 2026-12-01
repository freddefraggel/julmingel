import { useEffect, useRef, useState } from 'react'
import { closeThreadQuestion, setThreadDuration, subscribeServerTimeOffset, subscribeThreadAnswers } from '../data'
import type { EventConfig, Guest, LiveState, ThreadAnswer } from '../types'
import { Button } from '../ui'
import { MedleyControls } from './MedleyControls'
import { secondsLeft } from './quiz'
import { formatClock, threadAnswerStats, threadTiming } from './threadQuestion'
import './thread-question.css'

type Props = {
  eventId: string
  config: EventConfig | null
  live: LiveState | null
  guests: Record<string, Guest> | null
  /** Antal frågor i quizet, för raden överst. */
  questionCount: number
  disabled: boolean
  save: (write: () => Promise<void>) => Promise<boolean>
}

/** Förlängningen med *+30 s*. */
export const THREAD_EXTEND_MS = 30_000

/**
 * Admin – tråd-frågan pågår (#176, artboard AdminLive.dc.html): nedräkning mot
 * serverns tid, trådmedleyt, antal låsta, skrivna och utan svar, *+30 s* och
 * *Stäng och rätta tråden*. När tiden är ute stänger admin-enheten frågan, som
 * för quizfrågorna; rättningsvyn tar sedan över (#178).
 */
export function ThreadQuestionPanel({ eventId, config, live, guests, questionCount, disabled, save }: Props) {
  const [answers, setAnswers] = useState<Record<string, ThreadAnswer>>({})
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const closing = useRef<number | null>(null)

  useEffect(() => {
    const unsubscribers = [subscribeThreadAnswers(eventId, setAnswers), subscribeServerTimeOffset(setOffset)]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId])

  // Sekunderna kvar räknas mot serverns tid. Klockan här är bara visning.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])

  const thread = live?.thread
  const timing = threadTiming(thread)
  const left = thread?.state === 'open' && timing ? secondsLeft(timing.openedAt, timing.durationMs, now + offset) : null
  const stats = threadAnswerStats(answers, guests)

  // Tiden är ute: admin-enheten stänger tråd-frågan, en gång per visning.
  useEffect(() => {
    if (thread?.state !== 'open' || left !== 0 || !timing) return
    if (closing.current === timing.openedAt) return
    closing.current = timing.openedAt
    closeThreadQuestion(eventId).catch(() => {
      closing.current = null
    })
  }, [eventId, thread?.state, left, timing])

  async function extend() {
    if (!timing) return
    await save(() => setThreadDuration(eventId, timing.durationMs + THREAD_EXTEND_MS))
  }

  return (
    <div className="thread-question">
      <div className="thread-question__head">
        <div>
          <span className="eyebrow">Kontrollpanel · Quiz klart · {questionCount} av {questionCount} frågor</span>
          <h3 className="thread-question__title">
            <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M3 22c4-10 8-10 10-4s6 6 8-2 6-8 8-4" />
            </svg>
            Röd tråd-frågan är öppen
          </h3>
        </div>
        {left !== null && timing && (
          <div className="thread-question__clock" role="timer" aria-label={left === 0 ? 'Tiden är ute' : `${left} sekunder kvar`}>
            <strong>{left === 0 ? 'Tiden är ute' : formatClock(left)}</strong>
            <span className="muted">kvar av {formatClock(timing.durationMs / 1000)}</span>
          </div>
        )}
      </div>

      <MedleyControls eventId={eventId} config={config} />

      <ul className="thread-question__stats" aria-label="Svar på tråd-frågan">
        <li>
          <strong className="thread-question__count thread-question__count--locked">{stats.locked}</strong>
          <span className="muted">låste tidigt</span>
        </li>
        <li>
          <strong className="thread-question__count thread-question__count--written">{stats.written}</strong>
          <span className="muted">har skrivit nu</span>
        </li>
        <li>
          <strong className="thread-question__count">{stats.empty}</strong>
          <span className="muted">inget svar än</span>
        </li>
      </ul>

      <p className="muted thread-question__note">
        Gästerna ser inte varandras svar. Svaren grupperas när du stänger frågan – det tar ungefär en halv minut att rätta.
      </p>

      <div className="thread-question__actions">
        <Button variant="secondary" size="large" disabled={disabled || !timing} onClick={() => void extend()}>
          +30 s
        </Button>
        <Button size="large" disabled={disabled} onClick={() => void save(() => closeThreadQuestion(eventId))}>
          Stäng och rätta tråden
        </Button>
      </div>
    </div>
  )
}
