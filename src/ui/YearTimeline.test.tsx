import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { decadeLabels, middleYear, YearTimeline, yearPosition, yearTicks } from './YearTimeline'

afterEach(cleanup)

describe('tidslinjen för årtal', () => {
  it('ett streck per år upp till 30 år, långa streck för decennier och ändpunkter', () => {
    const ticks = yearTicks(1975, 1995)
    expect(ticks).toHaveLength(21)
    expect(ticks.filter((t) => t.size === 'big').map((t) => t.year)).toEqual([1975, 1980, 1990, 1995])
    expect(ticks.find((t) => t.year === 1985)?.size).toBe('five')
    expect(ticks.find((t) => t.year === 1984)?.size).toBe('small')
  })

  it('vart femte år när tidslinjen täcker fler än 30 år, ändpunkterna kvar', () => {
    const ticks = yearTicks(1961, 2003)
    expect(ticks.map((t) => t.year)).toEqual([1961, 1965, 1970, 1975, 1980, 1985, 1990, 1995, 2000, 2003])
  })

  it('läge i procent, med år utanför tidslinjen i kanten', () => {
    expect(yearPosition(1975, 1995, 1975)).toBe(0)
    expect(yearPosition(1975, 1995, 1985)).toBe(50)
    expect(yearPosition(1975, 1995, 1995)).toBe(100)
    expect(yearPosition(1975, 1995, 1900)).toBe(0)
    expect(yearPosition(1975, 1995, 2100)).toBe(100)
  })

  it('mitten och decennier', () => {
    expect(middleYear(1975, 1995)).toBe(1985)
    expect(middleYear(1975, 1994)).toBe(1985)
    expect(decadeLabels(1975, 1995)).toEqual([1980, 1990])
    expect(decadeLabels(1980, 2000)).toEqual([1990])
  })

  it('ritar fält, poängetiketter och markörer', () => {
    const { container } = render(
      <YearTimeline
        min={1975}
        max={1995}
        bands={{ year: 1984, variant: 'scored' }}
        markers={[
          { year: 1983, kind: 'mine', label: 'Du' },
          { year: 1984, kind: 'correct', label: 'Rätt' },
        ]}
      />,
    )
    expect(container.querySelectorAll('.year-timeline__band')).toHaveLength(3)
    expect(container.querySelector('.year-timeline__points')?.textContent).toBe('1 p2 p3 p2 p1 p')
    expect(container.querySelector('.year-timeline__marker--mine')).toHaveTextContent('Du')
    expect(container.querySelector('.year-timeline__marker--correct')).toHaveStyle({ left: '45%' })
    expect(container.querySelector('.year-timeline__labels')?.textContent).toBe('19751995')
  })
})
