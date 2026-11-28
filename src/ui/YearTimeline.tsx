import type { ReactNode } from 'react'

/**
 * Tidslinjen i årtalsfrågor (#111–#113), gemensam för gästens svar, rättningen
 * och förhandsvisningen på Förbered kvällen. Ren presentation: värden och
 * markörer kommer från den som använder den.
 */

export type YearTick = { year: number; size: 'big' | 'five' | 'small' }

/** Ett streck per år, eller vart femte år när tidslinjen täcker fler än 30 år. Långa streck för decennier och ändpunkter. */
export function yearTicks(min: number, max: number): YearTick[] {
  const dense = max - min > 30
  const ticks: YearTick[] = []
  for (let year = min; year <= max; year++) {
    const five = year % 5 === 0
    if (dense && !five && year !== min && year !== max) continue
    const big = year % 10 === 0 || year === min || year === max
    ticks.push({ year, size: big ? 'big' : five ? 'five' : 'small' })
  }
  return ticks
}

/** Läget för ett år på tidslinjen, 0–100 (procent). Utanför tidslinjen hamnar det i kanten. */
export function yearPosition(min: number, max: number, year: number): number {
  const span = Math.max(1, max - min)
  return ((Math.min(max, Math.max(min, year)) - min) / span) * 100
}

/** Mitten av tidslinjen, gästens startvärde. */
export function middleYear(min: number, max: number): number {
  return Math.round((min + max) / 2)
}

/** Decennier att skriva ut under en bred tidslinje, utan ändpunkterna. */
export function decadeLabels(min: number, max: number): number[] {
  const labels: number[] = []
  for (let year = Math.ceil((min + 1) / 10) * 10; year < max; year += 10) labels.push(year)
  return labels
}

export type YearMarker = {
  year: number
  /** `selected`: gästens val medan frågan är öppen. `mine`: gästens svar i rättningen. `correct`: rätt år. */
  kind: 'selected' | 'mine' | 'correct'
  label?: string
}

type Props = {
  min: number
  max: number
  /**
   * Guldfält runt ett år. `around`: ±1 och ±2 runt valt år (gästen ser vilka
   * år som ger poäng). `scored`: 3/2/1 runt rätt år, med etiketterna 1 p … 1 p.
   */
  bands?: { year: number; variant: 'around' | 'scored' }
  markers?: YearMarker[]
  /** Visa årtal under tidslinjen: ändpunkterna, och decennier om `decades`. */
  labels?: 'ends' | 'decades'
  /** År som skrivs i guld bland etiketterna, t.ex. rätt år i förhandsvisningen. */
  highlight?: number
  /** T.ex. ett osynligt `<input type="range">` över tidslinjen. */
  children?: ReactNode
  className?: string
}

export function YearTimeline({ min, max, bands, markers = [], labels = 'ends', highlight, children, className }: Props) {
  const pos = (year: number) => `${yearPosition(min, max, year)}%`
  const band = (year: number, radius: number, level: string) => {
    const left = yearPosition(min, max, year - radius)
    const right = yearPosition(min, max, year + radius)
    return <div className={`year-timeline__band year-timeline__band--${level}`} style={{ left: `${left}%`, width: `${right - left}%` }} />
  }
  const scored = bands?.variant === 'scored'

  return (
    <div className={`year-timeline${scored ? ' year-timeline--scored' : ''}${className ? ` ${className}` : ''}`}>
      <div className="year-timeline__track" aria-hidden="true">
        <div className="year-timeline__line" />
        {bands && (
          <>
            {band(bands.year, 2, 'outer')}
            {band(bands.year, 1, 'inner')}
            {scored && band(bands.year, 0, 'exact')}
          </>
        )}
        {scored && bands && (
          <div
            className="year-timeline__points"
            style={{
              left: `${yearPosition(min, max, bands.year - 2.5)}%`,
              width: `${yearPosition(min, max, bands.year + 2.5) - yearPosition(min, max, bands.year - 2.5)}%`,
            }}
          >
            <span>1 p</span>
            <span>2 p</span>
            <span>3 p</span>
            <span>2 p</span>
            <span>1 p</span>
          </div>
        )}
        {yearTicks(min, max).map((t) => (
          <div key={t.year} className={`year-timeline__tick year-timeline__tick--${t.size}`} style={{ left: pos(t.year) }} />
        ))}
        {markers.map((m) => (
          <div key={`${m.kind}-${m.year}`} className={`year-timeline__marker year-timeline__marker--${m.kind}`} style={{ left: pos(m.year) }}>
            {m.label && <span className="year-timeline__marker-label">{m.label}</span>}
          </div>
        ))}
      </div>
      {children}
      {labels && (
        <div className="year-timeline__labels" aria-hidden="true">
          <span style={{ left: '0%' }} className="year-timeline__label--start">
            {min}
          </span>
          {labels === 'decades' &&
            decadeLabels(min, max).map((year) => (
              <span key={year} style={{ left: pos(year) }}>
                {year}
              </span>
            ))}
          {highlight !== undefined && highlight > min && highlight < max && (
            <span style={{ left: pos(highlight) }} className="year-timeline__label--highlight">
              {highlight}
            </span>
          )}
          <span style={{ left: '100%' }} className="year-timeline__label--end">
            {max}
          </span>
        </div>
      )}
    </div>
  )
}
