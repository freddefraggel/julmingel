import { describe, expect, it } from 'vitest'
import { DEFAULT_SPAN, suggestRange } from './YearQuestion'

describe('suggestRange', () => {
  it('30 år med rätt år 5–25 år från början, efter slumpen', () => {
    expect(suggestRange(1984, () => 0)).toEqual({ min: 1979, max: 2009 })
    expect(suggestRange(1984, () => 0.5)).toEqual({ min: 1969, max: 1999 })
    expect(suggestRange(1984, () => 0.9999)).toEqual({ min: 1959, max: 1989 })
  })

  it('rätt år hamnar aldrig närmare kanten än 5 år, och tidslinjen är alltid 30 år', () => {
    for (let i = 0; i <= 100; i++) {
      const { min, max } = suggestRange(1984, () => i / 100)
      expect(max - min).toBe(DEFAULT_SPAN)
      expect(1984 - min).toBeGreaterThanOrEqual(5)
      expect(max - 1984).toBeGreaterThanOrEqual(5)
    }
  })
})
