import { useEffect, useRef, useState, type ReactNode } from 'react'
import { saveThreadDraft, subscribeOwnThreadAnswer, subscribeServerTimeOffset } from '../data'
import { hasThread, lockBonus, threadSongIds } from '../thread'
import { THREAD_ANSWER_MAX_LENGTH, type EventConfig, type LiveState, type QuestionTiming, type ThreadAnswer } from '../types'
import { CupTimer, Garland } from '../ui'
import './thread-layer.css'

/** Fördröjningen innan ett utkast sparas, som för anteckningarna. */
export const THREAD_DRAFT_DELAY_MS = 600

type Props = {
  eventId: string
  uid: string
  config: EventConfig | null
  live: LiveState | null
}

/**
 * Röd tråd-frågan som lager över gästens sida (#176), som en quizfråga. Lagret
 * visas medan `live/thread/state` är `open` och tiden inte är ute, räknat mot
 * serverns tid, och försvinner av sig självt när tiden är ute eller admin
 * stänger frågan. Sidan under ligger kvar.
 */
export function useThreadLayer({ eventId, uid, config, live }: Props): { open: boolean; layer: ReactNode } {
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const thread = live?.stage !== 'done' ? live?.thread : undefined
  const active = thread?.state === 'open' && hasThread(config)

  useEffect(() => (active ? subscribeServerTimeOffset(setOffset) : undefined), [active])
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [active])

  const timing: QuestionTiming | null =
    typeof thread?.openedAt === 'number' && typeof thread.durationMs === 'number' ? { openedAt: thread.openedAt, durationMs: thread.durationMs } : null
  const msLeft = timing ? timing.openedAt + timing.durationMs - (now + offset) : 0
  const open = active && !!timing && msLeft > 0

  const layer =
    open && timing ? (
      <div className="quiz-layer" role="dialog" aria-modal="true" aria-label="Röd tråd-frågan">
        <ThreadQuestion eventId={eventId} uid={uid} config={config} timing={timing} msLeft={msLeft} />
      </div>
    ) : null
  return { open, layer }
}

type QuestionProps = {
  eventId: string
  uid: string
  config: EventConfig | null
  timing: QuestionTiming
  msLeft: number
}

/** Låtarnas nummer i quizet (1, 2, …) för trådlåtarna, i `order`. Titlarna visas inte. */
function threadSongNumbers(config: EventConfig | null): number[] {
  const order = Object.entries(config?.songs ?? {})
    .sort(([a, x], [b, y]) => x.order - y.order || (a < b ? -1 : 1))
    .map(([id]) => id)
  return threadSongIds(config).map((sId) => order.indexOf(sId) + 1)
}

/** ”2, 5, 7, 9 och 11” */
function listNumbers(numbers: number[]): string {
  if (numbers.length <= 1) return numbers.join('')
  return `${numbers.slice(0, -1).join(', ')} och ${numbers[numbers.length - 1]}`
}

/** Artboarden TradFragan.dc.html: förifyllt utkast, eller det låsta svaret skrivskyddat. */
function ThreadQuestion({ eventId, uid, config, timing, msLeft }: QuestionProps) {
  const [answer, setAnswer] = useState<ThreadAnswer | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  // Gästen har skrivit: då skrivs fältet inte över av utkastet från databasen.
  const typed = useRef(false)
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; text: string } | null>(null)

  useEffect(
    () =>
      subscribeOwnThreadAnswer(eventId, uid, (value) => {
        setAnswer(value)
        setLoaded(true)
        if (!typed.current) setText(value?.text ?? '')
      }),
    [eventId, uid],
  )

  // Ett utkast som väntar sparas när lagret stängs.
  useEffect(
    () => () => {
      const waiting = pending.current
      if (!waiting) return
      clearTimeout(waiting.timer)
      pending.current = null
      saveThreadDraft(eventId, uid, waiting.text).catch(() => {})
    },
    [eventId, uid],
  )

  function onType(value: string) {
    const next = value.slice(0, THREAD_ANSWER_MAX_LENGTH)
    typed.current = true
    setText(next)
    setSaving(true)
    if (pending.current) clearTimeout(pending.current.timer)
    const timer = setTimeout(() => {
      pending.current = null
      saveThreadDraft(eventId, uid, next)
        .then(() => setError(false))
        .catch(() => setError(true))
        .finally(() => setSaving(false))
    }, THREAD_DRAFT_DELAY_MS)
    pending.current = { timer, text: next }
  }

  const numbers = threadSongNumbers(config)
  const total = numbers.length
  const medleySeconds = Math.round((config?.thread?.medleyMs || 10_000) / 1000)
  const locked = answer?.locked === true

  return (
    <main className="page guest-page thread-layer">
      <Garland />
      <div className="thread-layer__head">
        <span className="thread-layer__eyebrow">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <path d="M3 22c4-10 8-10 10-4s6 6 8-2 6-8 8-4" />
          </svg>
          Röd tråd · Sista frågan
        </span>
        <CupTimer secondsLeft={msLeft / 1000} totalSeconds={timing.durationMs / 1000} />
      </div>

      <h1 className="thread-layer__title">Vad är den röda tråden?</h1>
      <p className="thread-layer__lead">
        Vad har låt {listNumbers(numbers)} gemensamt? Lyssna på trådmedleyt medan du skriver.
      </p>

      <div className="thread-layer__medley">
        <span className="thread-layer__note" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </span>
        <span>
          <strong>Trådmedley spelas</strong>
          <span className="muted">{medleySeconds} s från varje låt</span>
        </span>
      </div>

      {!loaded ? null : locked ? (
        <div className="thread-layer__locked">
          <span className="thread-layer__locked-head">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            Du låste efter {answer.playedAtLock ?? 0} {answer.playedAtLock === 1 ? 'trådlåt' : 'trådlåtar'}
          </span>
          <strong className="thread-layer__locked-text">”{answer.text}”</strong>
          <span className="muted">
            <LockedPoints bonus={lockBonus(total, answer.playedAtLock)} /> Luta dig tillbaka och njut av medleyt.
          </span>
        </div>
      ) : (
        <>
          <label htmlFor="thread-answer" className="thread-layer__label">
            Ditt svar
          </label>
          <textarea
            id="thread-answer"
            className="thread-layer__input"
            rows={3}
            maxLength={THREAD_ANSWER_MAX_LENGTH}
            placeholder="Skriv kort – t.ex. ”alla är covers”"
            value={text}
            onChange={(e) => onType(e.target.value)}
          />
          {error ? (
            <p role="alert" className="form-error">
              Svaret sparades inte. Tiden kan vara ute.
            </p>
          ) : (
            <p className="thread-layer__saved" role="status">
              {saving ? 'Sparar …' : text.trim() ? 'Sparat – du kan ändra tills tiden är ute' : 'Inget svar än – utan svar blir det 0 p'}
            </p>
          )}
        </>
      )}

      <div className="thread-layer__points">
        <div>
          <strong>4 p</strong>
          <span className="muted">Rätt</span>
        </div>
        <div>
          <strong>2 p</strong>
          <span className="muted">Nästan rätt</span>
        </div>
      </div>
    </main>
  )
}

function LockedPoints({ bonus }: { bonus: number }) {
  return bonus > 0 ? (
    <>
      Rätt ger <strong className="thread-layer__gold">{4 + bonus} p</strong> (4 + {bonus} i bonus).
    </>
  ) : (
    <>
      Rätt ger <strong className="thread-layer__gold">4 p</strong>.
    </>
  )
}
