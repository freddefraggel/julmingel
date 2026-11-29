import { pointsFor } from '../scoring'
import type { Answer, YearQuestion } from '../types'
import { Stars, YearTimeline, type YearMarker } from '../ui'
import './review-year.css'

/** ”ett år ifrån”, ”två år ifrån”, ”5 år ifrån”; exakt rätt år blir ”exakt rätt”. */
export function yearsOffText(off: number): string {
  if (off === 0) return 'exakt rätt'
  if (off === 1) return 'ett år ifrån'
  if (off === 2) return 'två år ifrån'
  return `${off} år ifrån`
}

type Props = {
  question: YearQuestion
  /** undefined medan svaret laddas, null om gästen inte svarade. */
  answer: Answer | null | undefined
  right: number
  /** Stjärnorna gästen fick, eller null (inga poäng eller inga tider). */
  stars?: number | null
}

/**
 * 7a. Rättning av en årtalsfråga (design: *Gäst – rättning*): rätt år stort,
 * gästens svar, tidslinjen med poängfälten 3/2/1 runt rätt år och poängen.
 *
 * Stjärnorna räknas från frågans tider, som admin kopierar till reveal/times
 * i rättningen (#142). Snittet bland gästerna kräver andras svar och syns bara
 * hos admin.
 */
export function ReviewYear({ question, answer, right, stars = null }: Props) {
  const { min, max } = question.options
  const mine = typeof answer?.choice === 'number' ? answer.choice : null
  const points = mine === null ? 0 : pointsFor(mine, right)
  const markers: YearMarker[] = []
  if (mine !== null) markers.push({ year: mine, kind: 'mine', label: 'Du' })
  markers.push({ year: right, kind: 'correct', label: 'Rätt' })

  return (
    <div className="review-year">
      <div className="review-year__card">
        <span className="review-year__eyebrow">Rätt svar</span>
        <strong className="review-year__year">{right}</strong>
        {answer !== undefined && (
          <p className="review-year__mine" role="status">
            {mine === null ? (
              'Du svarade inte på den här.'
            ) : (
              <>
                Du svarade <strong>{mine}</strong> – {yearsOffText(Math.abs(mine - right))}
              </>
            )}
          </p>
        )}
      </div>

      <YearTimeline min={min} max={max} bands={{ year: right, variant: 'scored' }} markers={markers} />

      {answer !== undefined && (
        <p className={`review-year__points${points > 0 ? ' review-year__points--scored' : ''}`}>
          {points > 0 ? `+${points} p` : '0 p'}
          {stars !== null && <Stars count={stars} label={`${stars} av 3 snabbhetsstjärnor`} />}
        </p>
      )}
    </div>
  )
}
