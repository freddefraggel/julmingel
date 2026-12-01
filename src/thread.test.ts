import { describe, expect, it } from 'vitest'
import { threadPoints } from './scoring'
import {
  canStartWrapup,
  groupThreadAnswers,
  hasThread,
  lockBonus,
  normalizeThreadAnswer,
  playedAfter,
  splitThreadTitle,
  threadGradeKey,
  threadGradesToSave,
  threadGradingOpen,
  threadPosition,
  threadRevealOf,
  threadSongIds,
} from './thread'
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

describe('rättningen av tråden (#178)', () => {
  const secret = { answer: 'En färg i titeln', accepted: { a: 'färg i titeln', b: 'Färger!' } }

  it('grupperar svar som blir lika efter normalisering, med antal och antal låsta', () => {
    const groups = groupThreadAnswers(
      {
        u1: { text: 'Julklassiker' },
        u2: { text: 'julklassiker!', locked: true },
        u3: { text: '  Julklassiker ' },
        u4: { text: 'Färg i titeln', locked: true },
        u5: { text: 'färg i  titeln.' },
        u6: { text: '' },
        u7: { text: ' ?! ', locked: true },
        u8: { text: 'Vinter' },
      },
      secret,
    )
    expect(groups).toEqual([
      { key: 'julklassiker', text: 'Julklassiker', count: 3, locked: 1, auto: false },
      { key: '_tom', text: '', count: 2, locked: 1, auto: false },
      { key: 'färg i titeln', text: 'Färg i titeln', count: 2, locked: 1, auto: true },
      { key: 'vinter', text: 'Vinter', count: 1, locked: 0, auto: false },
    ])
  })

  it('facit och godkända formuleringar blir Rätt automatiskt, men aldrig tomma svar', () => {
    const groups = groupThreadAnswers(
      { u1: { text: 'färger' }, u2: { text: 'EN FÄRG I TITELN' }, u3: { text: '' } },
      { answer: '', accepted: { a: 'färger', b: '' } },
    )
    expect(groups.map((g) => [g.key, g.auto])).toEqual([
      ['_tom', false],
      ['en färg i titeln', false],
      ['färger', true],
    ])
    expect(groupThreadAnswers({ u1: { text: 'En färg i titeln' } }, secret)[0]!.auto).toBe(true)
    expect(groupThreadAnswers(null, null)).toEqual([])
  })

  it('sparar alla grupper: automatiska Rätt, tomma och ej rättade Fel', () => {
    const groups = groupThreadAnswers(
      { u1: { text: 'färger' }, u2: { text: 'vinter' }, u3: { text: 'covers' }, u4: { text: 'x' }, u5: { text: '' } },
      secret,
    )
    expect(threadGradesToSave(groups, { vinter: 'partial', covers: null, färger: 'wrong', _tom: 'right' })).toEqual({
      färger: 'right',
      vinter: 'partial',
      covers: 'wrong',
      x: 'wrong',
      _tom: 'wrong',
    })
  })

  it('rättningen kan ändras tills steget thread visas', () => {
    expect(threadGradingOpen({ stage: 'evening' })).toBe(true)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'review' } })).toBe(true)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'guess' } })).toBe(true)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'thread' } })).toBe(false)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'reveal' } })).toBe(false)
    expect(threadGradingOpen({ stage: 'done' })).toBe(false)
  })

  it('när reveal/thread finns är rättningen låst för gott, även i ett tidigare steg (#180)', () => {
    expect(threadGradingOpen({ stage: 'evening' }, true)).toBe(false)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'review' } }, true)).toBe(false)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'guess' } }, true)).toBe(false)
    expect(threadGradingOpen({ stage: 'wrapup', wrapup: { step: 'guess' } }, false)).toBe(true)
  })

  it('rättningsläget startas utan tråd som förut, med tråd först när den är rättad', () => {
    expect(canStartWrapup({ songs: config.songs }, { thread: undefined })).toBe(true)
    expect(canStartWrapup(null, null)).toBe(true)
    expect(canStartWrapup(config, null)).toBe(false)
    expect(canStartWrapup(config, { thread: { state: 'open' } })).toBe(false)
    expect(canStartWrapup(config, { thread: { state: 'closed' } })).toBe(false)
    expect(canStartWrapup(config, { thread: { state: 'graded' } })).toBe(true)
  })
})

describe('avslöjandet av tråden (#180)', () => {
  const secret = {
    answer: 'En färg i titeln',
    accepted: { a: 'färger' },
    titles: { s2: 'Blue Christmas – Elvis Presley', s4: '  ', s6: 'Purple Rain – Prince', s3: 'Inte en trådlåt' },
  }

  it('facit, titlar för trådlåtarna och stats: rätt och låsta med rätt', () => {
    const answers = { u1: { locked: true as const }, u2: {}, u3: { locked: true as const }, u4: { locked: true as const } }
    const results = {
      u1: { grade: 'right' as const },
      u2: { grade: 'right' as const },
      u3: { grade: 'partial' as const },
      u4: { grade: 'wrong' as const },
      u5: { grade: 'wrong' as const },
    }
    expect(threadRevealOf(config, secret, answers, results)).toEqual({
      answer: 'En färg i titeln',
      titles: { s2: 'Blue Christmas – Elvis Presley', s6: 'Purple Rain – Prince' },
      stats: { right: 2, lockedRight: 1 },
    })
  })

  it('utan titlar och utan gäster blir det inga titlar och inga rätt', () => {
    const reveal = threadRevealOf(config, { answer: 'X' }, null, {})
    expect(reveal).toEqual({ answer: 'X', stats: { right: 0, lockedRight: 0 } })
    expect(reveal).not.toHaveProperty('titles')
  })

  it('delar titel och artist vid tankstrecket', () => {
    expect(splitThreadTitle('Blue Christmas – Elvis Presley')).toEqual({ title: 'Blue Christmas', artist: 'Elvis Presley' })
    expect(splitThreadTitle('Yellow')).toEqual({ title: 'Yellow', artist: null })
  })
})