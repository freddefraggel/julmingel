import { YearTimeline } from '../ui'
import { parseYear, yearRange, type DraftQuestion } from './preparation'
import './year-question.css'

type Props = {
  question: DraftQuestion
  onChange: (change: (q: DraftQuestion) => DraftQuestion) => void
}

type YearField = 'yearMin' | 'yearMax' | 'yearCorrect'

/**
 * Årtalsfrågan på Förbered kvällen (#111): tidslinjens början och slut, rätt
 * år och en förhandsvisning med poängfälten. Felen visas som röd ram här och
 * som text när admin sparar (problems i preparation.ts).
 */
export function YearQuestion({ question, onChange }: Props) {
  const min = parseYear(question.yearMin)
  const max = parseYear(question.yearMax)
  const correct = parseYear(question.yearCorrect)
  const range = yearRange(question)
  const badRange = min !== null && max !== null && min >= max
  const outside = !badRange && min !== null && max !== null && correct !== null && (correct < min || correct > max)

  const field = (key: YearField, label: string, placeholder: string, invalid: boolean) => (
    <label className={`prepare__field year-question__field${key === 'yearCorrect' ? ' year-question__field--correct' : ''}`}>
      <span>{label}</span>
      <input
        className="input"
        inputMode="numeric"
        placeholder={placeholder}
        value={question[key]}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          const value = e.target.value
          onChange((q) => ({ ...q, [key]: value }))
        }}
      />
    </label>
  )
  const filled = (key: YearField) => question[key].trim() !== ''

  return (
    <div className="year-question">
      <div className="year-question__fields">
        {field('yearMin', 'Tidslinjen börjar', '1975', (filled('yearMin') && min === null) || badRange)}
        {field('yearMax', 'Tidslinjen slutar', '1995', (filled('yearMax') && max === null) || badRange)}
        {field('yearCorrect', 'Rätt år', '1984', (filled('yearCorrect') && correct === null) || outside)}
      </div>

      <section className="year-question__preview" aria-label="Förhandsvisning">
        <div className="year-question__preview-head">
          <span className="year-question__preview-title">Förhandsvisning</span>
          {range && <span>{range.max - range.min + 1} år på tidslinjen</span>}
        </div>
        {range ? (
          <YearTimeline
            min={range.min}
            max={range.max}
            bands={{ year: range.correct, variant: 'scored' }}
            labels="decades"
            highlight={range.correct}
          />
        ) : (
          <p className="year-question__empty">
            {badRange
              ? 'Tidslinjen måste börja före den slutar.'
              : outside
                ? 'Rätt år måste ligga på tidslinjen.'
                : 'Fyll i hela år för början, slut och rätt år, så visas tidslinjen här.'}
          </p>
        )}
        <p className="year-question__tip">
          Gästerna ser bara tidslinjen – inte var rätt år ligger. Lägg gärna rätt år en bit från mitten.
        </p>
      </section>

      <p className="year-question__points">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16.5v.5" />
        </svg>
        Poäng: 3 för exakt år, 2 för ett år ifrån, 1 för två år ifrån.
      </p>
      <span className="prepare__hint">Rätt år sparas bara där gästerna inte kan läsa det.</span>
    </div>
  )
}
