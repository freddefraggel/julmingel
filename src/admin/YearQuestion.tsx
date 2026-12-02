import { useEffect, useState } from 'react'
import { getTrackInfo, isLoggedIn } from '../spotify'
import { YearTimeline } from '../ui'
import { parseYear, yearRange, type DraftQuestion } from './preparation'
import './year-question.css'

type Props = {
  question: DraftQuestion
  onChange: (change: (q: DraftQuestion) => DraftQuestion) => void
  /** Låtens Spotify-länk som `spotify:track:<id>`, eller null om den saknas eller är fel. */
  spotifyUri?: string | null
}

type SpotifyYear =
  | { kind: 'none' }
  | { kind: 'logged-out' }
  | { kind: 'loading' }
  | { kind: 'found'; year: number }
  | { kind: 'missing' }

/** Tidslinjen förifylls med så här många år före och efter rätt år. */
export const DEFAULT_YEARS_AROUND = 15

/** Förvald tidslinje: 15 år före och 15 år efter rätt år. */
export function suggestRange(year: number): { min: number; max: number } {
  return { min: year - DEFAULT_YEARS_AROUND, max: year + DEFAULT_YEARS_AROUND }
}

/** Fyller i tidslinjen runt rätt år, om början och slut är tomma. */
function withDefaultRange(q: DraftQuestion, year: number): DraftQuestion {
  if (q.yearMin.trim() || q.yearMax.trim()) return q
  const range = suggestRange(year)
  return { ...q, yearMin: String(range.min), yearMax: String(range.max) }
}

// Ett anrop per låt, också när frågan visas igen.
const yearCache = new Map<string, Promise<number | null>>()
function spotifyYear(uri: string): Promise<number | null> {
  let cached = yearCache.get(uri)
  if (!cached) {
    cached = getTrackInfo(uri).then((info) => info?.year ?? null)
    yearCache.set(uri, cached)
    // Inget år (t.ex. utloggad eller nätfel): prova igen nästa gång.
    void cached.then((year) => {
      if (year === null) yearCache.delete(uri)
    })
  }
  return cached
}

type YearField = 'yearMin' | 'yearMax' | 'yearCorrect'

/**
 * Årtalsfrågan på Förbered kvällen (#111): tidslinjens början och slut, rätt
 * år och en förhandsvisning med poängfälten. Felen visas som röd ram här och
 * som text när admin sparar (problems i preparation.ts).
 */
export function YearQuestion({ question, onChange, spotifyUri = null }: Props) {
  const [spotify, setSpotify] = useState<SpotifyYear>({ kind: 'none' })

  // Året från Spotify (#124): fyller i Rätt år om det är tomt, och föreslår en tidslinje om den är tom.
  useEffect(() => {
    if (!spotifyUri) {
      setSpotify({ kind: 'none' })
      return
    }
    if (!isLoggedIn()) {
      setSpotify({ kind: 'logged-out' })
      return
    }
    let active = true
    setSpotify({ kind: 'loading' })
    void spotifyYear(spotifyUri).then((year) => {
      if (!active) return
      setSpotify(year === null ? { kind: 'missing' } : { kind: 'found', year })
      if (year === null) return
      // Riktiga värden, inte exempeltext: rätt år om det är tomt, och tidslinjen runt
      // rätt år om den är tom (runt admins eget år om det redan är ifyllt).
      onChange((q) => {
        const filled = q.yearCorrect.trim() ? q : { ...q, yearCorrect: String(year) }
        return withDefaultRange(filled, parseYear(filled.yearCorrect) ?? year)
      })
    })
    return () => {
      active = false
    }
    // onChange skrivs om vid varje rendering men gäller samma fråga.
  }, [spotifyUri])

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
        onBlur={() => {
          // Rätt år ifyllt och ingen tidslinje: förifyll 15 år före och efter.
          if (key !== 'yearCorrect') return
          onChange((q) => {
            const year = parseYear(q.yearCorrect)
            return year === null ? q : withDefaultRange(q, year)
          })
        }}
      />
    </label>
  )
  const filled = (key: YearField) => question[key].trim() !== ''

  return (
    <div className="year-question">
      <div className="year-question__fields">
        {field('yearMin', 'Tidslinjen börjar', 'ÅÅÅÅ', (filled('yearMin') && min === null) || badRange)}
        {field('yearMax', 'Tidslinjen slutar', 'ÅÅÅÅ', (filled('yearMax') && max === null) || badRange)}
        {field('yearCorrect', 'Rätt år', 'ÅÅÅÅ', (filled('yearCorrect') && correct === null) || outside)}
      </div>

      {spotify.kind !== 'none' && (
        <p className="year-question__spotify" role="status">
          {spotify.kind === 'logged-out' && 'Logga in mot Spotify i rutan Spotify nedan, så hämtas året från låten.'}
          {spotify.kind === 'loading' && 'Hämtar året från Spotify …'}
          {spotify.kind === 'missing' && 'Spotify har inget år för låten.'}
          {spotify.kind === 'found' && (
            <>
              <span>
                Spotify: <strong>{spotify.year}</strong> (albumets utgivningsår). Samlingsalbum och nyutgåvor kan ge ett senare år –
                kontrollera.
              </span>
              {correct !== spotify.year && (
                <button
                  type="button"
                  className="year-question__use"
                  onClick={() => onChange((q) => withDefaultRange({ ...q, yearCorrect: String(spotify.year) }, spotify.year))}
                >
                  Använd {spotify.year}
                </button>
              )}
            </>
          )}
        </p>
      )}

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
          Gästerna ser bara tidslinjen – inte var rätt år ligger. Flytta gärna början eller slutet några år, så att rätt år inte hamnar mitt på.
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
