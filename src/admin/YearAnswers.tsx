import type { YearRange } from '../types'
import { YearTimeline, yearPosition } from '../ui'
import { formatYearsOff, type YearAnswerStats, type YearBar } from './quiz'
import './quiz-year.css'

type Props = {
  range: YearRange
  stats: YearAnswerStats
  /** Rätt år, om det finns. Visas bara hos admin. */
  correct: number | undefined
  /** I rättningen visas också hur långt ifrån gästerna var i snitt. */
  showAverageOff?: boolean
}

/** Högsta stapeln i pixlar. */
const BAR_MAX = 160

const guestsText = (n: number) => (n === 1 ? '1 gäst' : `${n} gäster`)

function barClass(bar: YearBar): string {
  if (bar.distance === null || bar.distance > 2) return 'year-answers__bar'
  return `year-answers__bar year-answers__bar--d${bar.distance}`
}

/**
 * Admin – svaren på en årtalsfråga (docs/design: *Admin – svar i realtid*):
 * en stapel per år ovanför tidslinjen, rätt år och ±1/±2 i guldnyanser, och
 * rutor med exakt rätt, får poäng och snittgissning.
 */
export function YearAnswers({ range, stats, correct, showAverageOff = false }: Props) {
  const { min, max } = range
  const spacing = 100 / Math.max(1, max - min)
  const width = `min(${(spacing * 0.75).toFixed(3)}%, 28px)`
  const hasCorrect = correct !== undefined

  return (
    <div className="year-answers">
      <div className="year-answers__chart">
        <ul className="year-answers__bars" aria-label="Svar per år">
          {stats.bars.map((bar) => (
            <li
              key={bar.year}
              className={barClass(bar)}
              aria-label={`${bar.year}: ${bar.count} svar`}
              style={{ left: `${yearPosition(min, max, bar.year)}%`, width }}
            >
              {bar.count > 0 && <span className="year-answers__count">{bar.count}</span>}
              <span
                className="year-answers__fill"
                style={{ height: bar.count > 0 && stats.top > 0 ? `${Math.round((bar.count / stats.top) * BAR_MAX)}px` : '2px' }}
              />
            </li>
          ))}
        </ul>
        <YearTimeline
          min={min}
          max={max}
          bands={hasCorrect ? { year: correct, variant: 'scored' } : undefined}
          markers={hasCorrect ? [{ year: correct, kind: 'correct', label: 'Rätt' }] : []}
          labels="decades"
          highlight={correct}
        />
      </div>

      <dl className="year-answers__tiles">
        <div className="year-answers__tile">
          <dt>Exakt rätt</dt>
          <dd className="year-answers__value--gold">{hasCorrect ? guestsText(stats.exact) : '–'}</dd>
        </div>
        <div className="year-answers__tile">
          <dt>Får poäng (±2 år)</dt>
          <dd>{hasCorrect ? guestsText(stats.scoring) : '–'}</dd>
        </div>
        <div className="year-answers__tile">
          <dt>Snittgissning</dt>
          <dd>{stats.averageYear ?? '–'}</dd>
        </div>
        {showAverageOff && (
          <div className="year-answers__tile">
            <dt>Gästerna i snitt</dt>
            <dd>{stats.averageOff === null ? '–' : formatYearsOff(stats.averageOff)}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}
