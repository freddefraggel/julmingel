import { useEffect, useMemo, useState } from 'react'
import { closeThreadQuestion, saveThreadGrades, subscribeThreadAnswers, subscribeThreadGrades, subscribeThreadSecret } from '../data'
import { groupThreadAnswers, threadGradesToSave, threadGradingOpen } from '../thread'
import type { Guest, LiveState, ThreadAnswer, ThreadGrade, ThreadSecret } from '../types'
import { Button } from '../ui'
import './thread-grading.css'

type Props = {
  eventId: string
  live: LiveState | null
  guests: Record<string, Guest> | null
  /** `reveal/thread` finns: steget `thread` har visats och rättningen är låst (#180). */
  revealed?: boolean
  disabled: boolean
  save: (write: () => Promise<void>) => Promise<boolean>
}

const GRADES: readonly { grade: ThreadGrade; label: string }[] = [
  { grade: 'right', label: 'Rätt' },
  { grade: 'partial', label: 'Delvis' },
  { grade: 'wrong', label: 'Fel' },
]

const answersLabel = (n: number) => `${n} svar`
const lockedLabel = (n: number) => (n === 1 ? '1 låst' : `${n} låsta`)

/**
 * Admin – rätta Röd tråd när frågan stängs (canvasen *Röd tråd*,
 * AdminRatta.dc.html). Visas när `live/thread/state` är `closed`. När tråden är
 * rättad (`graded`) visas en sammanfattning med *Ändra rättningen*, tills
 * steget `thread` visas.
 */
export function ThreadGrading({ eventId, live, guests, revealed = false, disabled, save }: Props) {
  const [answers, setAnswers] = useState<Record<string, ThreadAnswer>>({})
  const [secret, setSecret] = useState<ThreadSecret | null>(null)
  const [saved, setSaved] = useState<Record<string, ThreadGrade>>({})
  // Admins val i den här rättningen; null = valet är borttaget.
  const [chosen, setChosen] = useState<Record<string, ThreadGrade | null>>({})

  useEffect(() => {
    const unsubscribers = [
      subscribeThreadAnswers(eventId, setAnswers),
      subscribeThreadSecret(eventId, setSecret),
      subscribeThreadGrades(eventId, setSaved),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId])

  const state = live?.thread?.state
  const groups = useMemo(() => groupThreadAnswers(answers, secret), [answers, secret])
  if (state !== 'closed' && state !== 'graded') return null

  const grades: Record<string, ThreadGrade | null> = { ...saved, ...chosen }
  const gradeOf = (key: string) => grades[key] ?? null
  const auto = groups.filter((g) => g.auto)
  const empty = groups.find((g) => g.key === '_tom')
  const toGrade = groups.filter((g) => !g.auto && g.key !== '_tom')
  const answered = groups.reduce((sum, g) => sum + (g.key === '_tom' ? 0 : g.count), 0)
  const answeredGroups = auto.length + toGrade.length
  const withoutAnswer = (empty?.count ?? 0) + (guests ? Object.keys(guests).filter((uid) => !answers[uid]).length : 0)
  const left = toGrade.filter((g) => !gradeOf(g.key)).length
  const autoCount = auto.reduce((sum, g) => sum + g.count, 0)
  const rightCount = autoCount + toGrade.reduce((sum, g) => sum + (gradeOf(g.key) === 'right' ? g.count : 0), 0)
  const partialCount = toGrade.reduce((sum, g) => sum + (gradeOf(g.key) === 'partial' ? g.count : 0), 0)

  function choose(key: string, grade: ThreadGrade) {
    setChosen((current) => ({ ...current, [key]: gradeOf(key) === grade ? null : grade }))
  }

  if (state === 'graded') {
    const open = threadGradingOpen(live, revealed)
    return (
      <section className="card thread-grading thread-grading--done" aria-label="Röd tråd">
        <div className="thread-grading__done-text">
          <strong>Röd tråd är rättad</strong>
          <span className="muted">
            {rightCount} rätt · {partialCount} delvis
            {open ? '' : ' · rättningen är låst eftersom tråden har visats'}
          </span>
        </div>
        {open && (
          <Button
            variant="secondary"
            size="small"
            disabled={disabled}
            onClick={() => {
              setChosen({})
              void save(() => closeThreadQuestion(eventId))
            }}
          >
            Ändra rättningen
          </Button>
        )}
      </section>
    )
  }

  return (
    <section className="card thread-grading" aria-label="Rätta Röd tråd">
      <div className="thread-grading__header">
        <div>
          <span className="eyebrow thread-grading__eyebrow">
            Frågan stängd · {answersLabel(answered)} i {answeredGroups} {answeredGroups === 1 ? 'grupp' : 'grupper'}
          </span>
          <h2 className="thread-grading__title">Rätta Röd tråd</h2>
        </div>
        {secret?.answer && (
          <div className="thread-grading__answer">
            <span className="muted">Facit</span>
            <strong>{secret.answer}</strong>
          </div>
        )}
      </div>

      {auto.length > 0 && (
        <div className="thread-grading__auto">
          <span className="thread-grading__auto-title">Rätt automatiskt · {answersLabel(autoCount)}</span>
          <ul className="thread-grading__auto-list">
            {auto.map((g) => (
              <li key={g.key} className="chip">
                {g.text} · {g.count}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="thread-grading__progress">
        <strong>Att rätta</strong>
        <span className="muted">
          {toGrade.length === 0
            ? 'Inga grupper att rätta'
            : left
              ? `${left} av ${toGrade.length} grupper kvar`
              : 'Alla grupper rättade'}
        </span>
      </div>

      <ul className="thread-grading__groups">
        {toGrade.map((g) => {
          const grade = gradeOf(g.key)
          return (
            <li key={g.key} className={`thread-group${grade ? ' thread-group--graded' : ''}`}>
              <div className="thread-group__text">
                <span className="thread-group__answer">”{g.text}”</span>
                <span className="muted thread-group__meta">
                  {answersLabel(g.count)}
                  {g.locked > 0 && ` · ${lockedLabel(g.locked)}`}
                </span>
              </div>
              <div role="group" aria-label={`Rätta ${g.text}`} className="thread-group__grades">
                {GRADES.map((option) => (
                  <button
                    key={option.grade}
                    type="button"
                    className={`thread-grade thread-grade--${option.grade}`}
                    aria-pressed={grade === option.grade}
                    disabled={disabled}
                    onClick={() => choose(g.key, option.grade)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>

      {withoutAnswer > 0 && (
        <div className="thread-grading__empty muted">
          <span>
            Utan svar · {withoutAnswer} {withoutAnswer === 1 ? 'gäst' : 'gäster'}
          </span>
          <span>0 p</span>
        </div>
      )}

      <div className="thread-grading__footer">
        <span className="muted">
          {rightCount} rätt · {partialCount} delvis{left ? ' · ej rättade räknas som Fel' : ''}
        </span>
        <Button disabled={disabled || !secret} onClick={() => void save(() => saveThreadGrades(eventId, threadGradesToSave(groups, grades)))}>
          Klar – räkna poäng
        </Button>
      </div>
    </section>
  )
}
