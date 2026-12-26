import { useEffect, useState } from 'react'
import { subscribeOwnGuess, subscribeResults, subscribeReveal } from '../data'
import type { EventConfig, EventResults, EventReveal, Guess, GuestClass, LeaderboardEntry } from '../types'
import { hasTasting } from '../live'
import { Garland } from '../ui'
import { BackButton } from './BackButton'
import { cleanMap, guessScore } from './Guess'
import { rankGloggs } from '../scoring'

const TOP = 4
const CLASSES: readonly GuestClass[] = ['vanlig', 'alkfri']
const CLASS_LABEL: Record<GuestClass, string> = { vanlig: 'Vanlig', alkfri: 'Alkoholfri' }
const byName = new Intl.Collator('sv').compare

type Row = LeaderboardEntry & { uid: string }

/** Raderna i results/leaderboard i placeringsordning. */
export function sortedRows(leaderboard: EventResults['leaderboard']): Row[] {
  return Object.entries(leaderboard ?? {})
    .map(([uid, e]) => ({ uid, ...e }))
    .sort((a, b) => a.rank - b.rank || b.points - a.points || b.stars - a.stars || byName(a.name ?? '', b.name ?? ''))
}

type Props = {
  eventId: string
  uid: string
  guestClass: GuestClass
  config: EventConfig | null
  /** `live/reveal/step`, eller null när avslöjandet inte har börjat. */
  step: number | null
  /** Efter kvällen: hela listan, Kvällens glögg och Dina gissningar. */
  final: boolean
  onBack?: () => void
}

/**
 * 7b. Topplistan avslöjas och 7c. Topplista. Mobilen visar bara det som admin
 * har skrivit till results/, så topp 4 dyker upp i samma takt som hos admin.
 */
export function Leaderboard({ eventId, uid, guestClass, config, step, final, onBack }: Props) {
  const [results, setResults] = useState<EventResults>({})
  const [reveal, setReveal] = useState<EventReveal>({})
  const [guess, setGuess] = useState<Guess | null>(null)

  useEffect(() => {
    const unsubscribers = [
      subscribeResults(eventId, setResults),
      subscribeReveal(eventId, setReveal),
      subscribeOwnGuess(eventId, uid, setGuess),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId, uid])

  const rows = sortedRows(results.leaderboard)
  const done = final || step === TOP
  const hidden = step === null || done ? 0 : TOP - step
  const revealedNumbers = reveal.numbers?.[guestClass] ? cleanMap(reveal.numbers[guestClass]) : null
  const guessed = revealedNumbers && guess ? guessScore(cleanMap(guess.map), revealedNumbers) : null

  return (
    <main className="page guest-page leaderboard">
      <Garland />
      {onBack && <BackButton onClick={onBack} />}
      <div className="leaderboard__head">
        <span className="eyebrow eyebrow--gold">{done ? 'Kvällens resultat' : 'Musikquiz'}</span>
        <h1>Topplista</h1>
        <div className="candy" aria-hidden="true" />
      </div>

      {done && hasTasting(config) && (results.gloggOfEvening || results.gloggRanking || guessed) && (
        <section className="card leaderboard__section" aria-label="Glöggprovning">
          <h2>Glöggprovning</h2>
          {results.gloggOfEvening && (
            <div className="leaderboard__part">
              <span className="eyebrow">Kvällens glögg</span>
              <ul className="leaderboard__winners">
                {CLASSES.map((c) => {
                  const winner = results.gloggOfEvening?.[c]
                  // Båda klasserna visas för alla gäster, också en klass utan betyg.
                  const hasGloggs = Object.values(config?.gloggs ?? {}).some((g) => g.class === c)
                  if (!winner && !hasGloggs) return null
                  if (!winner) {
                    return (
                      <li key={c} className="leaderboard__winner">
                        <span className="leaderboard__class">{CLASS_LABEL[c]}</span>
                        <span className="muted">Inga betyg</span>
                      </li>
                    )
                  }
                  const name = config?.gloggs?.[winner.gId]?.name ?? 'Okänd glögg'
                  const avg = winner.avg.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
                  return (
                    <li key={c} className="leaderboard__winner leaderboard__winner--won" aria-label={`Vinnare ${CLASS_LABEL[c].toLowerCase()}: ${name}, snitt ${avg} av 5`}>
                      <span className="leaderboard__winner-top">
                        <span className="leaderboard__class">{CLASS_LABEL[c]}</span>
                        <span className="chip chip--gold leaderboard__crown">
                          <TrophyIcon />
                          Vinnare
                        </span>
                      </span>
                      <span className="leaderboard__winner-body">
                        <strong className="leaderboard__winner-name">{name}</strong>
                        <span className="leaderboard__score">
                          <b>{avg}</b>
                          <span>av 5</span>
                        </span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {results.gloggRanking && (
            <div className="leaderboard__part">
              <span className="eyebrow">Alla glögger</span>
              {CLASSES.map((c) => {
                const ranked = rankGloggs(results.gloggRanking?.[c])
                if (ranked.length === 0) return null
                return (
                  <section key={c} className="leaderboard__ranking" aria-label={`Alla glögger ${CLASS_LABEL[c].toLowerCase()}`}>
                    <span className="leaderboard__class">{CLASS_LABEL[c]}</span>
                    <ol className="leaderboard__ranking-list">
                      {ranked.map((g, i) => (
                        <li key={g.gId} className={`leaderboard__ranking-row${i === 0 ? ' leaderboard__ranking-row--first' : ''}`}>
                          <span className="leaderboard__ranking-place">{i + 1}</span>
                          <span className="leaderboard__ranking-name">{config?.gloggs?.[g.gId]?.name ?? 'Okänd glögg'}</span>
                          <span className="leaderboard__ranking-avg">
                            {g.avg.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )
              })}
            </div>
          )}
          {guessed && revealedNumbers && (
            <div className="leaderboard__part">
              <span className="eyebrow">Gissa glöggen</span>
              <p className="leaderboard__guess">
                Du gissade {guessed.right} av {guessed.total} rätt
                {guessed.total > 0 && guessed.right / guessed.total >= 0.5 ? ' – snyggt!' : '.'}
              </p>
              <details className="leaderboard__facit">
                <summary>Visa facit</summary>
                <ol>
                  {Object.keys(revealedNumbers)
                    .sort((a, b) => Number(a) - Number(b))
                    .map((n) => {
                      const right = revealedNumbers[n]
                      const mine = cleanMap(guess?.map)[n]
                      const nameOf = (gId: string | undefined) => (gId ? (config?.gloggs?.[gId]?.name ?? 'Okänd glögg') : '–')
                      return (
                        <li key={n} className={mine === right ? 'leaderboard__facit-row--right' : 'leaderboard__facit-row--wrong'}>
                          <span className="leaderboard__facit-number">nr {n}</span>
                          <span>
                            <strong>{nameOf(right)}</strong>
                            {mine !== right && <span className="muted"> · du gissade {nameOf(mine)}</span>}
                          </span>
                          <span className="leaderboard__facit-mark">{mine === right ? 'Rätt' : 'Fel'}</span>
                        </li>
                      )
                    })}
                </ol>
              </details>
            </div>
          )}
        </section>
      )}

      {step === null && rows.length === 0 ? (
        <div className="quiz-wait">
          <h2>Snart dags!</h2>
          <p className="muted">Quizledaren avslöjar topplistan.{hasTasting(config) ? ' Håll i glöggen.' : ' Håll i hatten.'}</p>
        </div>
      ) : (
        <section className="card leaderboard__section" aria-label="Musikquiz">
          <h2>Musikquiz</h2>
          <ol className="leaderboard__list">
            {Array.from({ length: hidden }, (_, i) => (
              <li key={`hidden-${i}`} className="leaderboard__row leaderboard__row--hidden">
                <span className="leaderboard__pos">{i + 1}</span>
                <span className="leaderboard__name">?</span>
              </li>
            ))}
            {rows.map((row) => {
              const classes = ['leaderboard__row']
              if (row.rank <= TOP) classes.push('leaderboard__row--top')
              if (row.rank === 1) classes.push('leaderboard__row--winner')
              if (row.uid === uid) classes.push('leaderboard__row--me')
              return (
                <li key={row.uid} className={classes.join(' ')} aria-current={row.uid === uid ? 'true' : undefined}>
                  <span className="leaderboard__pos">{row.rank}</span>
                  <span className="leaderboard__name">
                    {row.name}
                    {row.uid === uid && <span className="leaderboard__you"> · du</span>}
                  </span>
                  <span className="leaderboard__points">{row.points} p</span>
                  <span className="leaderboard__stars" aria-label={row.stars === 1 ? '1 stjärna' : `${row.stars} stjärnor`}>
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24">
                      <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" fill="currentColor" />
                    </svg>
                    {row.stars}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </main>
  )
}

/** Liten pokal i Vinnare-etiketten. */
function TrophyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
      <path d="M17 6h3a3 3 0 0 1-3 4M7 6H4a3 3 0 0 0 3 4" />
    </svg>
  )
}
