import { useEffect, useState } from 'react'
import { subscribeOwnThreadAnswer, subscribeResults, subscribeReveal } from '../data'
import { splitThreadTitle, threadSongIds } from '../thread'
import type { EventConfig, ThreadAnswer, ThreadGrade, ThreadResult, ThreadReveal as ThreadRevealData } from '../types'
import { Garland } from '../ui'
import { songTitle } from './Review'
import './thread-reveal.css'

type Props = {
  eventId: string
  uid: string
  config: EventConfig | null
}

const GRADE_LABEL: Record<ThreadGrade, string> = { right: 'Rätt', partial: 'Delvis', wrong: 'Fel' }
const BASE_LABEL: Record<ThreadGrade, string> = { right: 'Rätt tråd', partial: 'Delvis rätt', wrong: 'Rätt tråd' }

/** Trådens slinga från artboarden. */
export function ThreadIcon({ width = 32 }: { width?: number }) {
  return (
    <svg className="thread-icon" width={width} height={(width * 22) / 32} viewBox="0 0 32 22" fill="none" aria-hidden="true">
      <path d="M2 16c4-10 8-10 10-4s6 6 8-2 6-8 10-4" pathLength={1} />
    </svg>
  )
}

/**
 * Trådlåtarna i quizets ordning, med ”Låt n” (platsen bland alla låtar) och
 * titeln från `reveal/thread/titles`. Saknas titeln där används låtens titel i
 * config, eller ”Låt n”. Delas av gästens och admins vy.
 */
export function ThreadSongList({ config, titles }: { config: EventConfig | null; titles: Record<string, string> | undefined }) {
  const order = Object.entries(config?.songs ?? {})
    .sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b))
    .map(([id]) => id)
  const ids = threadSongIds(config)
  if (ids.length === 0) return null
  return (
    <ol className="thread-reveal-songs" aria-label="Trådlåtarna">
      {ids.map((sId) => {
        const n = order.indexOf(sId) + 1
        const { title, artist } = splitThreadTitle(titles?.[sId] ?? songTitle(config, sId, n))
        return (
          <li key={sId} className="thread-reveal-songs__song">
            <span className="thread-reveal-songs__number">Låt {n}</span>
            <span className="thread-reveal-songs__title">{title}</span>
            {artist && <span className="thread-reveal-songs__artist">{artist}</span>}
          </li>
        )
      })}
    </ol>
  )
}

/** ”15 av 30 hittade tråden · 4 låste tidigt och hade rätt” */
export function threadStatsText(stats: ThreadRevealData['stats'], guestCount: number): string {
  const locked = stats.lockedRight === 1 ? '1 låste tidigt och hade rätt' : `${stats.lockedRight} låste tidigt och hade rätt`
  return `${stats.right} av ${guestCount} hittade tråden · ${locked}`
}

/**
 * Röd tråd avslöjas (#180, artboard Avslojande.dc.html): steget `thread` i
 * rättningen. Tråden och titlarna kommer från `reveal/thread`, poängen från
 * `results/thread/{uid}` och svaret från gästens egen `threadAnswers/{uid}`.
 * Inget av det finns i databasen innan admin väljer steget.
 */
export function ThreadReveal({ eventId, uid, config }: Props) {
  const [reveal, setReveal] = useState<ThreadRevealData | null>(null)
  const [results, setResults] = useState<Record<string, ThreadResult>>({})
  // undefined medan svaret hämtas; null utan svar.
  const [answer, setAnswer] = useState<ThreadAnswer | null | undefined>(undefined)

  useEffect(() => {
    const unsubscribers = [
      subscribeReveal(eventId, (r) => setReveal(r.thread ?? null)),
      subscribeResults(eventId, (r) => setResults(r.thread ?? {})),
      subscribeOwnThreadAnswer(eventId, uid, setAnswer),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId, uid])

  if (!reveal) {
    return (
      <main className="page guest-page thread-reveal">
        <Garland />
        <span className="eyebrow eyebrow--gold">Rättning · Röd tråd</span>
        <div className="quiz-wait">
          <h1>Tråden avslöjas snart</h1>
          <p className="muted">Quizledaren visar den röda tråden här.</p>
        </div>
      </main>
    )
  }

  const result = results[uid]
  const grade: ThreadGrade = result?.grade ?? 'wrong'
  const bonus = result?.bonus ?? 0
  const points = result?.points ?? 0
  const total = threadSongIds(config).length
  const text = answer?.text?.trim()

  return (
    <main className="page guest-page thread-reveal">
      <span className="eyebrow thread-reveal__eyebrow">Rättning · Sista avslöjandet</span>

      <div className="thread-reveal__answer">
        <ThreadIcon width={56} />
        <span className="thread-reveal__lead">Den röda tråden var</span>
        {reveal.answer ? (
          <h1 className="thread-reveal__title">{reveal.answer}</h1>
        ) : (
          <span className="thread-reveal__title thread-reveal__title--waiting" role="status">
            <span aria-hidden="true">? ? ?</span>
            <span className="visually-hidden">Tråden avslöjas strax</span>
          </span>
        )}
      </div>

      <ThreadSongList config={config} titles={reveal.titles} />

      {answer !== undefined && (
        <section className={`thread-result thread-result--${grade}`} aria-label="Ditt svar">
          <div className="thread-result__head">
            <span className="muted">Ditt svar</span>
            <span className="thread-result__grade">{GRADE_LABEL[grade]}</span>
          </div>
          {text ? (
            <div className="thread-result__text">”{text}”</div>
          ) : (
            <div className="thread-result__text thread-result__text--empty">Du svarade inte på tråden.</div>
          )}
          <dl className="thread-result__points">
            <div>
              <dt>{BASE_LABEL[grade]}</dt>
              <dd>{points - bonus} p</dd>
            </div>
            {answer?.locked && grade === 'right' && (
              <div>
                <dt>
                  Låst efter {answer.playedAtLock ?? 0} av {total} trådlåtar
                </dt>
                <dd>+{bonus} p</dd>
              </div>
            )}
            <div className="thread-result__total">
              <dt>Totalt</dt>
              <dd>{points} p</dd>
            </div>
          </dl>
        </section>
      )}

      <p className="thread-reveal__stats muted">{threadStatsText(reveal.stats, Object.keys(results).length)}</p>
    </main>
  )
}
