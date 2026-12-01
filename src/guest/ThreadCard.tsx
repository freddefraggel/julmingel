import { useEffect, useId, useRef, useState } from 'react'
import { lockThreadAnswer, saveThreadDraft, subscribeOwnThreadAnswer, subscribeServerTimeOffset } from '../data'
import { hasThread, lockBonus, threadSongIds } from '../thread'
import { THREAD_ANSWER_MAX_LENGTH, type EventConfig, type LiveState, type LiveThread, type ThreadAnswer } from '../types'
import { Button } from '../ui'
import './thread-card.css'

type Props = {
  eventId: string
  uid: string
  config: EventConfig | null
  live: LiveState | null
}

/** Utkastet sparas så här länge efter senaste tangenttryck, som anteckningarna. */
export const THREAD_SAVE_DELAY_MS = 600
/** Rätt svar ger alltid så här många poäng, plus låsbonusen. */
const RIGHT_POINTS = 4

/**
 * Röd tråd-kortet på gästens startsida (#175). Visas bara när kvällen har en
 * tråd och pågår (`live/stage === 'evening'`), eftersom reglerna bara tar emot
 * utkast och låsning då. I rättningen visas tråden i steget `thread` i stället.
 */
export function ThreadCard({ eventId, uid, config, live }: Props) {
  if (!hasThread(config) || live?.stage !== 'evening') return null
  const ids = threadSongIds(config)
  return <ThreadCardBody eventId={eventId} uid={uid} config={config as EventConfig} ids={ids} thread={live.thread} />
}

type BodyProps = { eventId: string; uid: string; config: EventConfig; ids: string[]; thread: LiveThread | undefined }

type Status = { kind: 'idle' } | { kind: 'saved' } | { kind: 'error'; message: string }

function ThreadCardBody({ eventId, uid, config, ids, thread }: BodyProps) {
  // undefined tills första beskedet har kommit.
  const [answer, setAnswer] = useState<ThreadAnswer | null | undefined>(undefined)
  // Text som gästen skriver men som inte är sparad än.
  const [draft, setDraft] = useState<string | undefined>(undefined)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const timer = useRef<number | undefined>(undefined)
  const [confirming, setConfirming] = useState(false)
  const [locking, setLocking] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const fieldId = useId()
  const closed = useThreadClosed(thread)

  useEffect(() => subscribeOwnThreadAnswer(eventId, uid, setAnswer, () => setAnswer(null)), [eventId, uid])

  // Lämnar gästen sidan med ett utkast som väntar: spara det direkt.
  useEffect(
    () => () => {
      if (timer.current === undefined) return
      window.clearTimeout(timer.current)
      timer.current = undefined
      const text = draftRef.current
      if (text !== undefined) void saveThreadDraft(eventId, uid, text).catch(() => {})
    },
    [eventId, uid],
  )

  const total = ids.length
  const played = Math.min(total, thread?.played ?? 0)
  const bonus = lockBonus(total, played)
  const locked = answer?.locked === true
  const text = locked ? answer.text : (draft ?? answer?.text ?? '')
  const empty = text.trim() === ''

  async function store(value: string) {
    window.clearTimeout(timer.current)
    timer.current = undefined
    try {
      await saveThreadDraft(eventId, uid, value)
      // Utkastet behövs inte längre, om gästen inte har skrivit mer under tiden.
      setDraft((d) => (d === value ? undefined : d))
      setStatus({ kind: 'saved' })
    } catch {
      setStatus({ kind: 'error', message: 'Kunde inte spara gissningen. Tråd-frågan kan vara stängd.' })
    }
  }

  function change(value: string) {
    const next = value.slice(0, THREAD_ANSWER_MAX_LENGTH)
    setDraft(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void store(next), THREAD_SAVE_DELAY_MS)
  }

  function flush() {
    const value = draftRef.current
    if (value !== undefined && timer.current !== undefined) void store(value)
  }

  async function lock() {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setLocking(true)
    try {
      await lockThreadAnswer(eventId, uid, text.trim(), thread?.played ?? 0)
      setDraft(undefined)
      setConfirming(false)
      setStatus({ kind: 'idle' })
    } catch {
      setStatus({ kind: 'error', message: 'Kunde inte låsa svaret. Försök igen, eller fråga värden.' })
    } finally {
      setLocking(false)
    }
  }

  const songNumbers = songNumbersById(config)
  const lockedAt = Math.min(total, answer?.playedAtLock ?? 0)

  return (
    // Del av Musikquiz-kortet på Hem, inte ett eget kort: tråden hör till quizet.
    <section className="thread-card" aria-labelledby={`${fieldId}-h`}>
      <div className="thread-card__head">
        <ThreadIcon />
        <h3 id={`${fieldId}-h`} className="thread-card__title">
          Röd tråd
        </h3>
        <span className="thread-card__count">
          {played} av {total} spelade
        </span>
      </div>
      <p className="thread-card__intro">
        {total} av kvällens låtar har något gemensamt. Vad är det? Frågan kommer efter sista frågan – men lås tidigt för bonus.
      </p>

      <ol className="thread-card__dots" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-label="Trådlåtar">
        {ids.map((sId, i) => (
          <li key={sId} className={`thread-card__dot${i < played ? ' thread-card__dot--played' : ''}`}>
            <span className="thread-card__bar" aria-hidden="true" />
            <span className="thread-card__song">
              Låt {songNumbers[sId]}
              {i < played && <span className="visually-hidden"> (spelad)</span>}
            </span>
          </li>
        ))}
      </ol>

      {answer === undefined ? null : locked ? (
        <div className="thread-card__box">
          <span className="thread-card__locked">
            <LockIcon />
            Låst efter {lockedAt} {lockedAt === 1 ? 'trådlåt' : 'trådlåtar'}
          </span>
          <span className="thread-card__answer">”{answer.text}”</span>
          <span className="thread-card__note">
            Rätt ger <strong>{RIGHT_POINTS + lockBonus(total, lockedAt)} p</strong>. Svaret avslöjas sist i rättningen.
          </span>
        </div>
      ) : closed ? (
        <div className="thread-card__box">
          <span className="thread-card__note">Tråd-frågan är stängd</span>
          <span className="thread-card__answer">{empty ? 'Inget svar' : `”${text}”`}</span>
          {!empty && (
            <span className="thread-card__note">
              Rätt ger <strong>{RIGHT_POINTS} p</strong>. Svaret avslöjas sist i rättningen.
            </span>
          )}
        </div>
      ) : confirming ? (
        <div className="thread-card__box">
          <span className="thread-card__note">Du låser</span>
          <span className="thread-card__answer">”{text.trim()}”</span>
          <p className="thread-card__confirm">
            Har du rätt får du{' '}
            <strong>
              {RIGHT_POINTS} + {bonus} p
            </strong>
            . Du kan inte ändra efteråt – inte heller när tråd-frågan visas.
          </p>
          {status.kind === 'error' && (
            <span className="thread-card__error" role="alert">
              {status.message}
            </span>
          )}
          <div className="thread-card__choices">
            <Button variant="secondary" size="small" onClick={() => setConfirming(false)} disabled={locking}>
              Vänta lite
            </Button>
            <Button size="small" onClick={() => void lock()} disabled={locking}>
              Lås svaret
            </Button>
          </div>
        </div>
      ) : (
        <>
          <label className="thread-card__label" htmlFor={fieldId}>
            Din gissning
          </label>
          <textarea
            id={fieldId}
            className="input thread-card__input"
            rows={2}
            maxLength={THREAD_ANSWER_MAX_LENGTH}
            placeholder="T.ex. ”alla är covers”"
            value={text}
            onChange={(e) => change(e.target.value)}
            onBlur={flush}
          />
          <div className="thread-card__row">
            {status.kind === 'error' ? (
              <span className="thread-card__error" role="alert">
                {status.message}
              </span>
            ) : (
              <span className="thread-card__status" role="status">
                {draft !== undefined ? 'Sparas …' : empty ? 'Ingen gissning än' : 'Sparat utkast'}
              </span>
            )}
            <Button
              size="small"
              className="thread-card__lock"
              disabled={empty}
              onClick={() => {
                flush()
                setStatus({ kind: 'idle' })
                setConfirming(true)
              }}
            >
              <LockIcon />
              Lås · +{bonus} p
            </Button>
          </div>
          <span className="thread-card__hint">Gissningen sparas medan du skriver. Bara du ser den tills tråden avslöjas.</span>
        </>
      )}
    </section>
  )
}

/**
 * Om tråd-frågan har stängts: `closed`/`graded`, eller öppen men sluttiden
 * passerad i serverns tid. Klockan och serverns tid följs bara medan frågan är öppen.
 */
function useThreadClosed(thread: LiveThread | undefined): boolean {
  const state = thread?.state
  const end = state === 'open' && typeof thread?.openedAt === 'number' && typeof thread?.durationMs === 'number' ? thread.openedAt + thread.durationMs : null
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => (end === null ? undefined : subscribeServerTimeOffset(setOffset)), [end])
  useEffect(() => {
    if (end === null) return
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [end])

  if (state === 'closed' || state === 'graded') return true
  return end !== null && now + offset > end
}

/** Låtens nummer i quizet (1, 2, …) efter `order`, per låt-id. */
function songNumbersById(config: EventConfig): Record<string, number> {
  const songs = config.songs ?? {}
  return Object.fromEntries(
    Object.keys(songs)
      .sort((a, b) => songs[a]!.order - songs[b]!.order || (a < b ? -1 : 1))
      .map((sId, i) => [sId, i + 1]),
  )
}

function ThreadIcon() {
  return (
    <svg className="thread-card__icon" aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M3 22c4-10 8-10 10-4s6 6 8-2 6-8 8-4" />
      <circle cx="3" cy="22" r="1.6" fill="currentColor" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}
