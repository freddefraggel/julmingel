import { useEffect, useRef, useState } from 'react'
import {
  closeQuestion,
  openQuestion,
  openThreadQuestion,
  playSong,
  setAnsweredCount,
  setQuizIdle,
  subscribeAnswers,
  subscribeAssets,
  subscribeCorrect,
  subscribeServerTimeOffset,
} from '../data'
import { quizTiming } from '../live'
import { startMedley } from '../medley'
import { playedAfter, threadPosition } from '../thread'
import { pause as pausePlayer, pausedSongId, play, resume, songLabel, status as playbackStatus, type PlayResult } from '../player'
import { isChoiceQuestion, optionOf, type Answer, type AnswerValue, type EventConfig, type Guest, type LivePlayer, type LiveState } from '../types'
import { Button, countryName, Flag, ThreadBadge } from '../ui'
import {
  answerStats,
  CHOICES,
  mapAnswerStats,
  nextSong,
  positionLabel,
  quizControl,
  quizPlan,
  secondsLeft,
  type PlannedQuestion,
  yearAnswerStats,
} from './quiz'
import { YearAnswers } from './YearAnswers'
import { isLatLng } from '../map'
import { MapAnswers } from './MapAnswers'
import { SongDrawer } from './SongDrawer'
import { ThreadQuestionPanel } from './ThreadQuestionPanel'
import { threadQuestionStep } from './threadQuestion'
import './country-picker.css'
import './quiz.css'

type Props = {
  eventId: string
  config: EventConfig | null
  live: LiveState | null
  guests: Record<string, Guest> | null
  disabled: boolean
  save: (write: () => Promise<void>) => Promise<boolean>
}

/** Vad gästerna ser i varje läge, så att admin vet vad som händer på mobilerna. */
/**
 * Admin – musikquizet (quizkolumnen i docs/design/AdminKontroll.dc.html), i två
 * steg: *Spela låt* startar låten utan fråga och tid, *Visa fråga* startar tiden.
 */
export function QuizPanel({ eventId, config, live, guests, disabled, save }: Props) {
  const plan = quizPlan(config)
  const quiz = live?.quiz
  const state = quiz?.state ?? 'idle'
  // Svar finns bara för en fråga som har visats.
  const shownId = state === 'open' || state === 'closed' ? quiz?.qId : undefined

  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [correct, setCorrect] = useState<Record<string, AnswerValue>>({})
  const [assets, setAssets] = useState<Record<string, string>>({})
  const [offset, setOffset] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [showCorrect, setShowCorrect] = useState(false)
  const [playback, setPlayback] = useState<PlayResult | null>(null)
  const closing = useRef<string | null>(null)

  useEffect(() => {
    const unsubscribers = [
      subscribeCorrect(eventId, setCorrect),
      subscribeAssets(eventId, setAssets),
      subscribeServerTimeOffset(setOffset),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [eventId])

  useEffect(() => {
    setShowCorrect(false)
    if (!shownId) {
      setAnswers({})
      return
    }
    return subscribeAnswers(eventId, shownId, setAnswers)
  }, [eventId, shownId])

  // Sekunderna kvar räknas mot serverns tid. Klockan här är bara visning.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])

  const timing = quizTiming(live)
  const left = state === 'open' && timing ? secondsLeft(timing.openedAt, timing.durationMs, now + offset) : null
  const control = quizControl(plan, quiz, left, pausedSongId(live?.player))
  const current = control.current
  const stats = answerStats(answers, guests)
  const guestCount = guests ? Object.keys(guests).length : 0
  const right = current ? correct[current.qId] : undefined
  // Röd tråd (#176): efter sista frågan, bara när eventet har en tråd.
  const threadStep = threadQuestionStep(config, plan, quiz, live?.thread)
  const primaryWaits = threadStep !== 'ready' && control.primary.kind === 'wait'

  // Tiden är ute: admin-enheten stänger frågan, en gång per visning.
  useEffect(() => {
    if (state !== 'open' || left !== 0 || !quiz?.qId || !timing) return
    const key = `${quiz.qId}:${timing.openedAt}`
    if (closing.current === key) return
    closing.current = key
    closeQuestion(eventId).catch(() => {
      closing.current = null
    })
  }, [eventId, state, left, quiz?.qId, timing])

  // Gästerna får inte läsa varandras svar, så admin skriver bara antalet till live/answered.
  const shown = live?.answered
  useEffect(() => {
    if (!shownId || !guests) return
    if (shown?.qId === shownId && shown.count === stats.answered && shown.total === guestCount) return
    setAnsweredCount(eventId, { qId: shownId, count: stats.answered, total: guestCount }).catch(() => {})
  }, [eventId, shownId, guests, stats.answered, guestCount, shown?.qId, shown?.count, shown?.total])

  /**
   * Röd tråd: `live/thread/played` efter *Spela låt* (aldrig lägre än nu, så
   * omspelning ändrar inget). Ingen trådlåt eller ingen tråd → inget femte
   * argument, och playSong skriver exakt som förut.
   */
  function threadArg(songId: string): [number] | [] {
    const played = playedAfter(config, songId, live?.thread?.played)
    return played === null ? [] : [played]
  }

  async function onPrimary() {
    if (threadStep === 'ready' && config?.thread) {
      // Specen: standard 120 s.
      const durationMs = config.thread.durationMs > 0 ? config.thread.durationMs : 120_000
      const played = live?.thread?.played ?? 0
      // Visa Röd tråd-frågan: tiden startar i serverns tid, och trådmedleyt börjar spela.
      await save(async () => {
        await openThreadQuestion(eventId, durationMs, played)
        startMedley(eventId, config)
      })
      return
    }
    const action = control.primary
    if (action.kind === 'play') {
      const target = action.target
      // Spela låt: live/quiz och live/player/request i samma update(), sedan utför valt läge kommandot.
      await save(async () => {
        setPlayback(
          await play(eventId, target.cue, {
            config: config?.player,
            write: (request) => playSong(eventId, target.cue.songId, target.qId, request, ...threadArg(target.cue.songId)),
          }),
        )
      })
    } else if (action.kind === 'resume') {
      const target = action.target
      // Spela vidare: samma låt fortsätter där den pausades, i samma update() som live/quiz.
      await save(async () => {
        setPlayback(
          await resume(eventId, target.cue, {
            config: config?.player,
            write: (request) => playSong(eventId, target.cue.songId, target.qId, request, ...threadArg(target.cue.songId)),
          }),
        )
      })
    } else if (action.kind === 'open') {
      const target = action.target
      await save(() => openQuestion(eventId, target.qId, target.cue.songId, target.durationMs))
    }
  }

  async function onSide() {
    const side = control.side
    if (!side || !current) return
    if (side.kind === 'close') {
      await save(() => closeQuestion(eventId))
    } else if (side.kind === 'skip') {
      const following = nextSong(plan, current)
      if (following) await save(() => setQuizIdle(eventId, following.qId))
    } else {
      // Pausa: låten stannar, och quizet fortsätter med samma låt när admin trycker på Spela låt igen.
      const resume = control.primary.kind === 'wait' ? current : control.primary.target
      await pausePlayer(eventId, config?.player, current.cue.songId).catch(() => {})
      await save(() => setQuizIdle(eventId, resume.qId))
    }
  }

  async function replay() {
    if (current) setPlayback(await play(eventId, current.cue, { config: config?.player }).catch(() => null))
  }

  if (threadStep === 'open') {
    return (
      <ThreadQuestionPanel
        eventId={eventId}
        config={config}
        live={live}
        guests={guests}
        questionCount={plan.length}
        disabled={disabled}
        save={save}
      />
    )
  }

  if (plan.length === 0) {
    return (
      <p className="muted">
        Inga quizfrågor än. Lägg till låtar och frågor under <em>Förbered kvällen</em>.
      </p>
    )
  }

  const shownQuestion = shownId !== undefined && current?.qId === shownId
  const label = current ? positionLabel(current) : 'Klart'
  const thread = threadPosition(config, current?.cue.songId)
  const status = [shownQuestion ? `Svar: ${stats.answered} / ${guestCount}` : null].filter(Boolean)

  return (
    <div className="quiz-panel">
      <div className="quiz-panel__tools">
        <SongDrawer
          config={config}
          plan={plan}
          current={current}
          state={state}
          disabled={disabled}
          // Hoppa hit (testning): quizet står still på låtens första fråga, och Spela låt N startar den.
          onJump={(qId) => void save(() => setQuizIdle(eventId, qId))}
        />
      </div>
      <div className="quiz-panel__main">
        {current && (
          <>
            <div className="quiz-panel__status">
              <span className="quiz-panel__label">
                <span className="eyebrow eyebrow--gold">{label}</span>
                {thread && <ThreadBadge n={thread.n} total={thread.total} />}
              </span>
              {(status.length > 0 || left !== null) && (
                <span className="muted">
                  {status.join(' · ')}
                  {left !== null && (
                    <>
                      {status.length > 0 && ' · '}
                      <strong className="quiz-panel__left">{left === 0 ? 'Tiden är ute' : `${left} s kvar`}</strong>
                    </>
                  )}
                </span>
              )}
            </div>
            <h3 className="quiz-panel__question">{current.question.text}</h3>
            {shownQuestion && current.question.answerType === 'map' ? (
              <MapAnswers
                question={current.question}
                stats={mapAnswerStats(answers, guests, showCorrect ? right : undefined)}
                correct={showCorrect && isLatLng(right) ? right : undefined}
              />
            ) : shownQuestion && current.question.answerType === 'year' ? (
              <YearAnswers
                range={current.question.options}
                stats={yearAnswerStats(answers, guests, current.question.options, right)}
                correct={typeof right === 'number' ? right : undefined}
              />
            ) : shownQuestion ? (
              <ul className="quiz-answers" aria-label="Svar">
                {CHOICES.map((choice) => {
                  const isRight = showCorrect && right === choice
                  const option = optionOf(current.question, choice)
                  return (
                    <li key={choice} className={`quiz-answer${isRight ? ' quiz-answer--right' : ''}`}>
                      <span className="quiz-answer__meta">
                        {choice}
                        {isRight ? ' · rätt' : ''} · {stats.counts[choice]} svar
                      </span>
                      {current.question.answerType === 'image' ? (
                        assets[option] ? (
                          <img className="quiz-answer__image" src={assets[option]} alt={`Svar ${choice}`} />
                        ) : (
                          <span className="muted">Bild saknas</span>
                        )
                      ) : current.question.answerType === 'flag' ? (
                        <span className="quiz-answer__country">
                          <Flag code={option} />
                          <span className="quiz-answer__text">{countryName(option)}</span>
                        </span>
                      ) : (
                        <span className="quiz-answer__text">{option}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </>
        )}

        <Playback current={current} state={state} playback={playback} player={live?.player} onReplay={replay} />

        <div className="quiz-panel__actions">
          {shownQuestion && (isChoiceQuestion(current?.question) || current?.question.answerType === 'map') && (
            <Button variant="secondary" size="large" onClick={() => setShowCorrect((v) => !v)} aria-pressed={showCorrect}>
              {showCorrect ? 'Dölj rätt svar' : 'Visa rätt svar'}
            </Button>
          )}
          <Button
            size="large"
            className={`quiz-panel__next${primaryWaits ? ' quiz-panel__next--wait' : ''}`}
            disabled={disabled || primaryWaits}
            onClick={() => void onPrimary()}
          >
            {threadStep === 'ready' ? 'Visa Röd tråd-frågan' : control.primary.label}
          </Button>
        </div>
        <div className="quiz-panel__secondary">
          {control.side && (
            <Button variant="secondary" size="small" disabled={disabled} onClick={() => void onSide()}>
              {control.side.label}
            </Button>
          )}
        </div>
      </div>

      <aside className="quiz-panel__side">
        <section aria-label="Härnäst">
          <span className="eyebrow">Härnäst</span>
          <ol className="quiz-next">
            {upcoming(plan, current).map((p) => (
              <li key={p.qId} className="quiz-next__item">
                <span className="quiz-next__tag">{positionLabel(p)}</span>
                <span className="quiz-next__text">{p.question.text}</span>
              </li>
            ))}
            {isLastSong(plan, current) && (
              <li className="quiz-next__item quiz-next__item--end">
                <span className="quiz-next__text">Slut på quizet</span>
              </li>
            )}
          </ol>
          {upcoming(plan, current).length === 0 && !isLastSong(plan, current) && (
            <p className="muted">Inga fler frågor om den här låten. Nästa fråga kommer med en ny låt.</p>
          )}
        </section>
        {shownQuestion && (
          <section aria-label="Väntar på svar">
            <span className="eyebrow">Väntar på svar</span>
            {stats.waiting.length === 0 ? (
              <p className="muted">Alla har svarat.</p>
            ) : (
              <ul className="quiz-waiting">
                {stats.waiting.map((name, i) => (
                  <li key={`${name}-${i}`} className="chip">
                    {name}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </aside>
    </div>
  )
}

/** Resten av frågorna om samma låt, efter den som visas eller ska visas. */
function upcoming(plan: readonly PlannedQuestion[], current: PlannedQuestion | null): PlannedQuestion[] {
  if (!current) return []
  return plan.slice(current.overall).filter((p) => p.cue.songId === current.cue.songId)
}

/** Sant när frågan gäller kvällens sista låt, så att Härnäst kan visa att quizet tar slut efter den. */
function isLastSong(plan: readonly PlannedQuestion[], current: PlannedQuestion | null): boolean {
  return !!current && plan[plan.length - 1]?.cue.songId === current.cue.songId
}

type PlaybackProps = {
  current: PlannedQuestion | null
  state: string
  playback: PlayResult | null
  /** live/player: Sonos-bryggans kvittens för kommandon som skickats dit. */
  player: LivePlayer | undefined
  onReplay: () => void
}

/** Vad som spelar, eller vad admin ska starta i reservläget. */
function Playback({ current, state, playback, player, onReplay }: PlaybackProps) {
  if (!current) return null
  const cue = current.cue
  const result = playback?.cue.songId === cue.songId ? playback : null
  const started = state !== 'idle'
  // Sonos: kommandot är skickat; bryggan kvitterar i live/player/status.
  const sentId = result?.kind === 'sent' ? result.requestId : null
  const sonos = sentId ? playbackStatus(player) : null
  const sonosError = sonos?.kind === 'done' && sonos.request.id === sentId && sonos.status.state === 'error' ? sonos.status.error : null
  const sonosWaiting = sonos?.kind === 'waiting' && sonos.request.id === sentId
  return (
    <div className="quiz-playback">
      <div className="quiz-playback__text">
        {!started ? (
          <strong>
            <span className="muted">Nästa låt · </span>
            {songLabel(cue)}
          </strong>
        ) : result?.kind === 'manual' ? (
          <>
            <strong>{result.instruction}</strong>
            {result.reason && <span className="muted">Spotify: {result.reason}</span>}
          </>
        ) : sonosError ? (
          <>
            <strong>
              <span className="muted">Sonos · </span>
              {songLabel(cue)}
            </strong>
            <span className="muted">Sonos: {sonosError}</span>
          </>
        ) : sonosWaiting ? (
          <strong>
            <span className="muted">Skickat till Sonos · </span>
            {songLabel(cue)}
          </strong>
        ) : (
          <strong>
            <span className="muted">Spelar · </span>
            {songLabel(cue)}
          </strong>
        )}
      </div>
      {started && (
        <Button variant="secondary" size="small" onClick={onReplay}>
          Spela igen
        </Button>
      )}
    </div>
  )
}
