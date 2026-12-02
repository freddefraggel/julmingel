import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import type { YearQuestion } from '../types'
import { YearTimeline } from '../ui'
import './year-answer.css'

/** Medan gästen drar sparas svaret minst så här ofta, så att det sparade svaret aldrig ligger mer än så efter. */
export const YEAR_SAVE_DELAY_MS = 300

type Props = {
  question: YearQuestion
  /** Gästens sparade år, eller null. */
  saved: number | null
  /** Skickar svaret. Anropas bara medan frågan är öppen (komponenten visas bara då). */
  onSave: (year: number) => Promise<void>
  error: string | null
}

/**
 * Årtalsfrågan på gästens mobil (#112): tidslinje från `options.min` till
 * `options.max`, stort valt år, −/+ och guldfält för ±1 och ±2 år. Gästen ser
 * aldrig rätt år, bara vilka år runt sitt eget val som skulle ge poäng.
 *
 * Tidslinjen läser själv var fingret är (pointer-händelser), så att man kan
 * trycka och dra var som helst, också på iPhone där ett vanligt reglage bara
 * går att dra i knoppen. Ett osynligt `input type="range"` finns kvar för
 * tangentbord och skärmläsare.
 */
export function YearAnswer({ question, saved, onSave, error }: Props) {
  const { min, max } = question.options
  const clamp = (y: number) => Math.min(max, Math.max(min, Math.round(y)))
  // Förvalt år: tidslinjens första år (min).
  const [year, setYear] = useState(() => clamp(saved ?? min))
  // Har gästen rört tidslinjen? Annars följer valet det sparade svaret när det kommer in.
  const touched = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  // Året som gästen har dragit till men som inte är skickat än.
  const pending = useRef<number | null>(null)
  const lastSent = useRef<number | null>(saved)
  const save = useRef(onSave)
  save.current = onSave
  const dragging = useRef(false)
  const rangeId = useId()

  useEffect(() => {
    if (saved !== null) lastSent.current = saved
    if (saved !== null && !touched.current) setYear(clamp(saved))
    // clamp ändras bara med frågan, som har sin egen komponent.
  }, [saved])

  function send(y: number) {
    window.clearTimeout(timer.current)
    timer.current = undefined
    pending.current = null
    if (y === lastSent.current) return
    lastSent.current = y
    void save.current(y)
  }

  /** Skickar året som väntar, om något väntar. */
  function flush() {
    if (pending.current !== null) send(pending.current)
  }

  // Tiden är ute (eller frågan byts) medan gästen drar: skicka det senaste året ändå.
  // Stjärnorna räknas från när svaret sparades, och databasreglerna nekar det om tiden redan har gått ut (#127).
  useEffect(() => () => flush(), [])

  function slide(y: number) {
    const next = clamp(y)
    touched.current = true
    setYear(next)
    pending.current = next
    // Medan gästen drar: spara minst var 300:e ms, inte först när fingret står still.
    timer.current ??= window.setTimeout(flush, YEAR_SAVE_DELAY_MS)
  }

  function step(delta: number) {
    const next = clamp(year + delta)
    touched.current = true
    setYear(next)
    send(next)
  }

  function yearAt(e: PointerEvent<HTMLDivElement>): number {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5
    return min + Math.min(1, Math.max(0, ratio)) * (max - min)
  }

  const isSaved = saved !== null && saved === year

  return (
    <div className="year-answer">
      <div className="year-answer__pick">
        <button type="button" className="year-answer__step" aria-label="Ett år tidigare" disabled={year <= min} onClick={() => step(-1)}>
          −
        </button>
        <div className="year-answer__value">
          <strong aria-live="polite">{year}</strong>
          <span className="muted">Ditt svar</span>
        </div>
        <button type="button" className="year-answer__step" aria-label="Ett år senare" disabled={year >= max} onClick={() => step(1)}>
          +
        </button>
      </div>

      <div
        className="year-answer__timeline"
        data-testid="year-track"
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture?.(e.pointerId)
          slide(yearAt(e))
        }}
        onPointerMove={(e) => {
          if (dragging.current) slide(yearAt(e))
        }}
        onPointerUp={() => {
          dragging.current = false
          flush()
        }}
        onPointerCancel={() => {
          dragging.current = false
          flush()
        }}
      >
        <YearTimeline min={min} max={max} bands={{ year, variant: 'around' }} markers={[{ year, kind: 'selected' }]}>
          <label htmlFor={rangeId} className="visually-hidden">
            Välj årtal
          </label>
          <input
            id={rangeId}
            className="year-answer__range"
            type="range"
            min={min}
            max={max}
            step={1}
            value={year}
            onChange={(e) => slide(Number(e.target.value))}
          />
        </YearTimeline>
      </div>

      <div className="year-answer__points" aria-label="Poäng">
        <div>
          <strong>3 p</strong>
          <span>Exakt rätt</span>
        </div>
        <div>
          <strong>2 p</strong>
          <span>1 år ifrån</span>
        </div>
        <div>
          <strong>1 p</strong>
          <span>2 år ifrån</span>
        </div>
      </div>

      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : (
        <p className={`year-answer__status${isSaved ? ' year-answer__status--saved' : ''}`} role="status">
          {isSaved ? (
            <>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5 9-10" />
              </svg>
              Sparat – du kan ändra tills tiden är ute
            </>
          ) : (
            'Dra på tidslinjen eller finjustera med knapparna.'
          )}
        </p>
      )}
    </div>
  )
}
