import type { ReactNode } from 'react'
import { MAP_POINTS } from '../map'
import { CHOICE_POINTS, YEAR_POINTS } from '../scoring'
import { hasThread } from '../thread'
import type { EventConfig } from '../types'
import { CupTimer, Garland, Stars } from '../ui'
import { BackButton } from './BackButton'
import './quiz-intro.css'

type Props = {
  config: EventConfig | null
  onBack: () => void
}

/** En numrerad markering i exempelfrågan, samma nummer som i listan under. */
function Mark({ n }: { n: number }) {
  return (
    <span className="quiz-intro__mark" aria-hidden="true">
      {n}
    </span>
  )
}

/**
 * Exempel på en quizfråga: en stillbild med nedräkningen, stjärnorna och
 * svaren markerade, och vad de betyder. Gästen öppnar den från startsidan
 * (länken *Exempel*), så att värden kan förklara quizet innan det börjar.
 * Inget går att trycka på, och inga svar skickas.
 */
export function QuizIntro({ config, onBack }: Props) {
  const types = new Set(Object.values(config?.questions ?? {}).map((q) => q.answerType))
  const points: ReactNode[] = [<>Rätt svar ger {CHOICE_POINTS} poäng.</>]
  if (types.has('year')) {
    points.push(
      <>
        <strong>Årtalsfrågor:</strong> dra på tidslinjen. {YEAR_POINTS} p för rätt år, 2 p om du är ett år fel och 1 p om du är två år fel.
      </>,
    )
  }
  if (types.has('map')) {
    points.push(
      <>
        <strong>Kartfrågor:</strong> zooma och tryck där du tror att platsen ligger. {MAP_POINTS}, 2 eller 1 p – ju närmare, desto mer.
      </>,
    )
  }
  if (hasThread(config)) {
    points.push(
      <>
        <strong>Röd tråd:</strong> några av låtarna har något gemensamt. Gissa vad när du vill under kvällen – lås gissningen tidigt för bonuspoäng.
      </>,
    )
  }

  return (
    <main className="page guest-page quiz quiz-intro">
      <Garland />
      <BackButton onClick={onBack} />
      <div className="quiz-intro__head">
        <span className="eyebrow eyebrow--gold">Musikquiz</span>
        <h1>Så går en fråga till</h1>
      </div>
      <p className="quiz-intro__lead">
        Först spelas låten. Lyssna noga – frågan dyker upp här när quizledaren visar den. Så här ser en fråga ut:
      </p>

      <div className="quiz-intro__example" aria-label="Exempelfråga" role="img">
        <span className="quiz-intro__tag">Exempel</span>
        <div className="quiz-bar">
          <span className="quiz-bar__eq" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </span>
          <span className="quiz-bar__text">Låten spelas nu</span>
          <CupTimer secondsLeft={14} totalSeconds={20} />
          <Mark n={1} />
        </div>
        <div className="quiz-stars">
          <span className="muted">Svara snabbt för fler stjärnor</span>
          <span className="quiz-intro__stars">
            <Stars count={2} label="2 av 3 snabbhetsstjärnor kvar" />
            <Mark n={2} />
          </span>
        </div>
        <h2 className="quiz-question">Vem sjunger låten?</h2>
        <div className="quiz-intro__options">
          <div className="quiz-options">
            {(
              [
                ['A', 'ABBA'],
                ['B', 'Wham!'],
                ['C', 'Queen'],
                ['D', 'Toto'],
              ] as const
            ).map(([letter, name]) => (
              <div key={letter} className={`quiz-option${letter === 'B' ? ' quiz-option--pressed' : ''}`}>
                <span className="quiz-option__letter">{letter}</span>
                <span className="quiz-option__text">{name}</span>
              </div>
            ))}
          </div>
          <Mark n={3} />
        </div>
      </div>

      <ol className="quiz-intro__list">
        <li>
          <Mark n={1} />
          <span>
            <strong>Nedräkningen.</strong> Glöggkoppen töms och sekunderna räknas ned. När koppen är tom är tiden ute.
          </span>
        </li>
        <li>
          <Mark n={2} />
          <span>
            <strong>Stjärnor för snabbhet.</strong> Svarar du snabbt får du 3 stjärnor, sedan 2 och 1 medan tiden går. Stjärnorna
            räknas bara på svar som ger poäng, och avgör när poängen är lika.
          </span>
        </li>
        <li>
          <Mark n={3} />
          <span>
            <strong>Tryck på ett svar.</strong> Du kan byta tills tiden är ute – det sista svaret gäller.
          </span>
        </li>
        <li>
          <span className="quiz-intro__mark quiz-intro__mark--plain" aria-hidden="true">
            p
          </span>
          <span>
            <strong>Poäng.</strong> {points.map((p, i) => (
              <span key={i} className="quiz-intro__point">
                {p}
              </span>
            ))}
          </span>
        </li>
      </ol>
      <p className="quiz-intro__foot muted">Poängen och rätt svar visas i rättningen efter quizet.</p>
    </main>
  )
}
