import { useEffect, useState } from 'react'
import { subscribeOwnAnswer, subscribeReveal } from '../data'
import { optionOf, type Answer, type AnswerValue, type Choice, type EventConfig, type EventReveal, type LiveState, type QuestionTiming } from '../types'
import { maxPointsFor, pointsFor, starsFor } from '../scoring'
import { countryName, Flag, Garland, Stars } from '../ui'
import { useAsset } from './assets'
import './flags.css'
import { questionPosition } from './Quiz'
import { distanceKm, formatKm, isLatLng } from '../map'
import { ReviewMap } from './ReviewMap'
import { ReviewYear } from './ReviewYear'
import { ThreadIcon } from './ThreadIcon'
import { threadPosition } from '../thread'

const CHOICES: readonly Choice[] = ['A', 'B', 'C', 'D']

type Props = {
  eventId: string
  uid: string
  config: EventConfig | null
  live: LiveState
}

/** Gästens egna svar på frågorna, qId → svar. Gästen får bara läsa sina egna. */
function useOwnAnswers(eventId: string, uid: string, qIds: readonly string[]): Record<string, Answer | null> {
  const [answers, setAnswers] = useState<Record<string, Answer | null>>({})
  const key = [...qIds].sort().join(',')
  useEffect(() => {
    const ids = key ? key.split(',') : []
    const unsubscribers = ids.map((qId) =>
      subscribeOwnAnswer(eventId, qId, uid, (answer) => setAnswers((a) => ({ ...a, [qId]: answer }))),
    )
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId, uid, key])
  return answers
}

/**
 * Låten som frågan gäller: ”Last Christmas – Wham!”. Visas bara i rättningen,
 * så att inget avslöjas under quizet. Saknas titel blir det ”Låt N”.
 */
export function songTitle(config: EventConfig | null, songId: string, songNumber: number): string {
  const song = config?.songs?.[songId]
  const title = song?.title?.trim()
  if (!title) return `Låt ${songNumber > 0 ? songNumber : '?'}`
  const artist = song?.artist?.trim()
  return artist ? `${title} – ${artist}` : title
}

/** Poäng hittills bland frågorna som har rättats, samma regler som topplistan (`pointsFor`). */
export function pointsSoFar(correct: Record<string, AnswerValue> | undefined, answers: Record<string, Answer | null>): number {
  return Object.entries(correct ?? {}).reduce((sum, [qId, right]) => sum + pointsFor(answers[qId]?.choice, right), 0)
}

/**
 * Stjärnorna gästen fick på frågan (#142), med samma regler som topplistan:
 * bara för svar som ger poäng, efter hur mycket tid som var kvar. Null när det
 * inte blev några poäng, eller när tiderna saknas (t.ex. äldre rättning).
 */
export function earnedStars(answer: Answer | null | undefined, right: AnswerValue, timing: QuestionTiming | undefined): number | null {
  if (!answer || !timing || pointsFor(answer.choice, right) === 0) return null
  return starsFor(answer.at, timing)
}

/** Stjärnorna hittills: summan av earnedStars för de frågor som har rättats (reveal/correct och reveal/times). */
export function starsSoFar(
  correct: Record<string, AnswerValue> | undefined,
  answers: Record<string, Answer | null>,
  times: Record<string, QuestionTiming> | undefined,
): number {
  return Object.entries(correct ?? {}).reduce((sum, [qId, right]) => sum + (earnedStars(answers[qId], right, times?.[qId]) ?? 0), 0)
}

/** Texten under rättningen: vad svaret gav. */
export function verdictText(answer: Answer | null, right: AnswerValue): string {
  if (!answer) return 'Du svarade inte på den här.'
  const points = pointsFor(answer.choice, right)
  if (points === maxPointsFor(right)) return `Rätt! +${points} poäng.`
  if (points > 0 && typeof right === 'number' && typeof answer.choice === 'number') {
    const off = Math.abs(answer.choice - right)
    return `${off} år ifrån – +${points} poäng.`
  }
  if (points > 0 && isLatLng(right) && isLatLng(answer.choice)) {
    return `${formatKm(distanceKm(answer.choice, right))} ifrån – +${points} poäng.`
  }
  return 'Nära! Ingen poäng på den här.'
}

/** 7a. Rättning: rätt svar, gästens eget svar och poängen hittills. */
export function Review({ eventId, uid, config, live }: Props) {
  const [reveal, setReveal] = useState<EventReveal>({})
  useEffect(() => subscribeReveal(eventId, setReveal), [eventId])

  const qId = live.wrapup?.qId
  const answers = useOwnAnswers(eventId, uid, Object.keys(reveal.correct ?? {}))
  const position = qId ? questionPosition(config, qId) : null
  const right = qId ? reveal.correct?.[qId] : undefined
  const points = pointsSoFar(reveal.correct, answers)
  const stars = starsSoFar(reveal.correct, answers, reveal.times)

  return (
    <main className="page guest-page review">
      <Garland />
      <div className="quiz__head">
        <span className="eyebrow eyebrow--gold">Rättning</span>
        {position && <span className="quiz__position">{position.label}</span>}
      </div>

      {!position || right === undefined || right === null || !qId ? (
        <div className="quiz-wait">
          <h1>Rättningen börjar snart</h1>
          <p className="muted">Quizledaren går igenom frågorna en i taget. Rätt svar visas här.</p>
        </div>
      ) : (
        <>
          <div className="review__song">
            <span className="quiz-bar__eq" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            {/* Röd tråd: bara ikonen, på trådlåtarna. */}
            {threadPosition(config, position.question.songId) && (
              <span className="review__thread" title="Röd tråd">
                <ThreadIcon width={26} />
                <span className="visually-hidden">Röd tråd</span>
              </span>
            )}
            <strong className="review__song-title">{songTitle(config, position.question.songId, position.songNumber)}</strong>
          </div>
          <h1 className="quiz-question">{position.question.text}</h1>
          {position.question.answerType === 'map' && isLatLng(right) ? (
            <ReviewMap question={position.question} answer={answers[qId]} right={right} stars={earnedStars(answers[qId], right, reveal.times?.[qId])} />
          ) : position.question.answerType === 'year' && typeof right === 'number' ? (
            <ReviewYear question={position.question} answer={answers[qId]} right={right} stars={earnedStars(answers[qId], right, reveal.times?.[qId])} />
          ) : (
            <>
              <ul className="review-options" aria-label="Svar">
                {CHOICES.map((choice) => (
                  <ReviewOption
                    key={choice}
                    choice={choice}
                    value={optionOf(position.question, choice)}
                    image={position.question.answerType === 'image'}
                    flag={position.question.answerType === 'flag'}
                    right={choice === right}
                    mine={answers[qId]?.choice === choice}
                  />
                ))}
              </ul>
              <Verdict answer={answers[qId]} right={right} stars={earnedStars(answers[qId], right, reveal.times?.[qId])} />
            </>
          )}
        </>
      )}

      <div className="quiz__spacer" />
      <div className="review__points">
        <span className="muted">Dina poäng hittills</span>
        <span className="review__totals">
          <strong>{points} p</strong>
          <span className="review__stars" aria-label={`${stars} ${stars === 1 ? 'stjärna' : 'stjärnor'}`}>
            <span aria-hidden="true">★</span> {stars}
          </span>
        </span>
      </div>
    </main>
  )
}

type OptionProps = { choice: Choice; value: string; image: boolean; flag?: boolean; right: boolean; mine: boolean }

function ReviewOption({ choice, value, image, flag = false, right, mine }: OptionProps) {
  const src = useAsset(image ? value : undefined)
  const classes = ['review-option']
  if (right) classes.push('review-option--right')
  else if (mine) classes.push('review-option--mine')
  const tag = right && mine ? 'Rätt · ditt svar' : right ? 'Rätt svar' : mine ? 'Ditt svar' : null
  return (
    <li className={classes.join(' ')}>
      <span className="review-option__letter">{choice}</span>
      {flag ? (
        <>
          <span className="review-option__flag">
            <Flag code={value} />
          </span>
          <span className="review-option__text">{countryName(value)}</span>
        </>
      ) : image ? (
        src ? (
          <img className="review-option__image" src={src} alt={`Svar ${choice}`} />
        ) : (
          <span className="review-option__text muted">Bild {choice}</span>
        )
      ) : (
        <span className="review-option__text">{value}</span>
      )}
      {tag && <span className="review-option__tag">{tag}</span>}
    </li>
  )
}

function Verdict({ answer, right, stars }: { answer: Answer | null | undefined; right: AnswerValue; stars: number | null }) {
  if (answer === undefined) return null
  const text = verdictText(answer, right)
  return (
    <p className={`review__verdict${answer && pointsFor(answer.choice, right) > 0 ? ' review__verdict--right' : ''}`} role="status">
      {text}
      {stars !== null && <Stars count={stars} label={`${stars} av 3 snabbhetsstjärnor`} />}
    </p>
  )
}
