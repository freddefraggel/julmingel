import { describe, expect, it } from 'vitest'
import { threadPoints } from './scoring'
import { hasThread, lockBonus, normalizeThreadAnswer, playedAfter, threadGradeKey, threadPosition, threadSongIds } from './thread'
import type { EventConfig } from './types'

const song = (order: number) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20 })
const config: Pick<EventConfig, 'songs' | 'thread'> = {
  songs: { s1: song(1), s2: song(2), s3: song(3), s4: song(4), s5: song(5), s6: song(6), s7: song(7) },
  // s9 finns inte bland låtarna och räknas inte.
  thread: { songIds: { s6: true, s2: true, s4: true, s9: true }, durationMs: 120_000, medleyMs: 10_000 },
}

describe('Röd tråd: trådlåtarna', () => {
  it('i quizets ordning, utan låtar som saknas', () => {
    expect(threadSongIds(config)).toEqual(['s2', 's4', 's6'])
    expect(hasThread(config)).toBe(true)
  })

  it('utan config/thread finns ingen tråd', () => {
    expect(threadSongIds({ songs: config.songs })).toEqual([])
    expect(hasThread({ songs: config.songs })).toBe(false)
    expect(hasThread(null)).toBe(false)
    expect(threadPosition({ songs: config.songs }, 's2')).toBeNull()
  })

  it('Röd tråd n/N', () => {
    expect(threadPosition(config, 's4')).toEqual({ n: 2, total: 3 })
    expect(threadPosition(config, 's3')).toBeNull()
  })

  it('played: i ordning, överhoppad och omspelad låt; aldrig lägre', () => {
    expect(playedAfter(config, 's2', undefined)).toBe(1)
    expect(playedAfter(config, 's6', 1)).toBe(3) // s4 hoppades över
    expect(playedAfter(config, 's2', 3)).toBe(3) // spelas om
    expect(playedAfter(config, 's3', 1)).toBeNull() // inte en trådlåt
  })

  it('låsbonus: +1 per ospelad trådlåt, högst 3', () => {
    expect([0, 1, 2, 3, 4, 5].map((played) => lockBonus(5, played))).toEqual([3, 3, 3, 2, 1, 0])
    expect(lockBonus(5, undefined)).toBe(3)
  })
})

describe('Röd tråd: normalisering', () => {
  it('gemener, NFKC, skiljetecken bort, blanksteg ihop', () => {
    expect(normalizeThreadAnswer('  En FÄRG i   titeln! ')).toBe('en färg i titeln')
    expect(normalizeThreadAnswer('Färg—i "titeln".')).toBe('färg i titeln')
    expect(normalizeThreadAnswer('ﬁrst')).toBe('first')
  })

  it('nyckeln för rättningen är giltig i databasen; tom text blir _tom', () => {
    expect(threadGradeKey('a.b#c$d[e]f/g')).toBe('a b c d e f g')
    expect(threadGradeKey('  !? ')).toBe('_tom')
    expect(threadGradeKey(undefined)).toBe('_tom')
  })
})

describe('threadPoints', () => {
  it('Rätt 4 p, plus låsbonus om låst; Delvis 2 p utan bonus; Fel och inget svar 0', () => {
    expect(threadPoints('right', {}, 5)).toEqual({ points: 4, bonus: 0 })
    expect(threadPoints('right', { locked: true, playedAtLock: 2 }, 5)).toEqual({ points: 7, bonus: 3 })
    expect(threadPoints('right', { locked: true, playedAtLock: 4 }, 5)).toEqual({ points: 5, bonus: 1 })
    expect(threadPoints('partial', { locked: true, playedAtLock: 0 }, 5)).toEqual({ points: 2, bonus: 0 })
    expect(threadPoints('wrong', { locked: true, playedAtLock: 0 }, 5)).toEqual({ points: 0, bonus: 0 })
    expect(threadPoints(undefined, null, 5)).toEqual({ points: 0, bonus: 0 })
  })
})
