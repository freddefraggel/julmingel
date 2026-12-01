import { useEffect, useState } from 'react'
import { revealNumber, subscribeAllGuesses, subscribeNumbers, subscribeReveal } from '../data'
import type { EventConfig, EventReveal, EventSecret, Guess, Guest, GuestClass } from '../types'
import { Button } from '../ui'
import { CLASS_LABEL, CLASSES } from './preparation'
import { tastingRows } from './tasting'
import './quiz.css'
import './tasting.css'

type Props = {
  eventId: string
  config: EventConfig | null
  guests: Record<string, Guest> | null
  disabled: boolean
  save: (write: () => Promise<void>) => Promise<boolean>
}

/**
 * Admin – Gissa glöggen: hur många som har låst sina gissningar, och
 * glöggordningen som avslöjas en glögg i taget per klass
 * (secret/numbers/{class}/{number} → reveal/numbers/{class}/{number}).
 */
export function GuessPanel({ eventId, config, guests, disabled, save }: Props) {
  const [guesses, setGuesses] = useState<Record<string, Guess>>({})
  const [numbers, setNumbers] = useState<NonNullable<EventSecret['numbers']> | null>(null)
  const [reveal, setReveal] = useState<EventReveal>({})

  useEffect(() => {
    const unsubscribers = [
      subscribeAllGuesses(eventId, setGuesses),
      subscribeNumbers(eventId, setNumbers),
      subscribeReveal(eventId, setReveal),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId])

  const uids = Object.keys(guests ?? {})
  const locked = uids.filter((uid) => guesses[uid]?.locked === true).length
  const started = uids.filter((uid) => guesses[uid] && !guesses[uid]!.locked).length
  const shown = (c: GuestClass, number: string) => !!reveal.numbers?.[c]?.[number]
  const anyRevealed = CLASSES.some((c) => Object.values(reveal.numbers?.[c] ?? {}).some(Boolean))
  const allRevealed =
    !!numbers && CLASSES.every((c) => Object.keys(numbers[c] ?? {}).every((n) => shown(c, n)))

  function onReveal(c: GuestClass, number: string, gId: string) {
    const waiting = uids.length - locked
    // Bara inför första glöggen: gissningarna stängs när något har avslöjats.
    if (!anyRevealed && waiting > 0 && !window.confirm(`${waiting} ${waiting === 1 ? 'gäst har' : 'gäster har'} inte låst sina gissningar. Avslöja ändå?`)) return
    void save(() => revealNumber(eventId, c, number, gId))
  }

  return (
    <div className="guess-panel">
      <div className="guess-panel__count">
        <strong>
          {locked} av {uids.length} har låst sina gissningar
        </strong>
        {started > 0 && <span className="muted">{started} håller på</span>}
      </div>
      <div className="guess-panel__bar" aria-hidden="true">
        <div style={{ width: `${uids.length ? (locked / uids.length) * 100 : 0}%` }} />
      </div>

      {allRevealed ? (
        <p className="quiz-panel__done">Glöggordningen är avslöjad. Gästerna ser hur många de gissade rätt.</p>
      ) : (
        <p className="muted">Avslöja en glögg i taget. Gästerna ser direkt om de gissade rätt på den.</p>
      )}

      <div className="guess-panel__order">
        {CLASSES.map((c) => {
          const rows = tastingRows(numbers?.[c], config?.gloggs, undefined)
          if (rows.length === 0) return null
          const next = rows.find((r) => !shown(c, String(r.number)))
          return (
            <section key={c} aria-label={`Glöggordning ${CLASS_LABEL[c].toLowerCase()}`}>
              <span className="eyebrow">{CLASS_LABEL[c]}</span>
              <ol className="tasting-order__list">
                {rows.map((r) => (
                  <li
                    key={r.number}
                    className={`tasting-order__row${shown(c, String(r.number)) ? ' tasting-order__row--revealed' : ''}`}
                  >
                    <span className="tasting-order__number">{r.number}</span>
                    <span className="tasting-order__name">{r.name}</span>
                    {shown(c, String(r.number)) && <span className="chip chip--green">Avslöjad</span>}
                  </li>
                ))}
              </ol>
              {next && (
                <Button disabled={disabled} onClick={() => onReveal(c, String(next.number), next.gId)}>
                  Avslöja nr {next.number}
                </Button>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
