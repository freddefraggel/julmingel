import { describe, expect, it } from 'vitest'
import fixture from './fixtures/befintligt-event.json'
import { score, threadResults, threadScoreInput, type QuizConfig, type ThreadScoreInput } from './scoring'
import type { Answer, AnswerValue, EventConfig, ThreadAnswer, ThreadGrade } from './types'

/** #179: score() med Röd tråd. */

const guests = { u1: { name: 'Anna' } }
const grades: Record<string, ThreadGrade> = { 'en färg i titeln': 'right', färger: 'partial', julmat: 'wrong' }

/** Trådpoängen för en gäst med `answer`, av 5 trådlåtar, via score(). */
function threadScore(answer: ThreadAnswer | undefined, g: Record<string, ThreadGrade> = grades) {
  const thread: ThreadScoreInput = { total: 5, answers: answer ? { u1: answer } : {}, grades: g }
  const [row] = score({}, {}, {}, guests, thread)
  return { points: row!.points, stars: row!.stars, result: threadResults(thread, guests).u1 }
}

const right = (extra: Partial<ThreadAnswer> = {}): ThreadAnswer => ({ text: 'En färg i titeln!', at: 1, ...extra })

describe('score() med Röd tråd', () => {
  it('Rätt utan låsning ger 4 p och inga stjärnor', () => {
    expect(threadScore(right())).toEqual({ points: 4, stars: 0, result: { grade: 'right', bonus: 0, points: 4 } })
  })

  it.each([
    [0, 7, 3],
    [2, 7, 3],
    [3, 6, 2],
    [4, 5, 1],
    [5, 4, 0],
  ])('Rätt, låst efter %s spelade av 5, ger %s p (bonus %s)', (played, points, bonus) => {
    expect(threadScore(right({ locked: true, playedAtLock: played }))).toEqual({
      points,
      stars: 0,
      result: { grade: 'right', bonus, points },
    })
  })

  it('Delvis ger 2 p, och låst Delvis ger ingen bonus', () => {
    expect(threadScore({ text: 'Färger', at: 1 }).points).toBe(2)
    expect(threadScore({ text: 'färger.', at: 1, locked: true, playedAtLock: 0 })).toEqual({
      points: 2,
      stars: 0,
      result: { grade: 'partial', bonus: 0, points: 2 },
    })
  })

  it('Fel, inget svar, tom text och ej rättad grupp ger 0 p', () => {
    expect(threadScore({ text: 'Julmat', at: 1, locked: true, playedAtLock: 0 }).result).toEqual({ grade: 'wrong', bonus: 0, points: 0 })
    expect(threadScore(undefined).result).toEqual({ grade: 'wrong', bonus: 0, points: 0 })
    expect(threadScore({ text: '  ?! ', at: 1 }).result).toEqual({ grade: 'wrong', bonus: 0, points: 0 })
    expect(threadScore({ text: 'Okänd grupp', at: 1, locked: true, playedAtLock: 0 }).points).toBe(0)
    expect(threadScore(right(), {}).points).toBe(0)
  })

  it('tom text följer rättningen av gruppen _tom', () => {
    expect(threadScore({ text: '', at: 1 }, { _tom: 'partial' }).points).toBe(2)
  })

  it('trådpoängen läggs till quizpoängen och påverkar ordningen', () => {
    const timing = { openedAt: 0, durationMs: 20_000 }
    const answers = { q1: { u1: { choice: 'A', at: 1_000 }, u2: { choice: 'B', at: 1_000 } } } as Record<string, Record<string, Answer>>
    const two = { u1: { name: 'Anna' }, u2: { name: 'Bo' } }
    const thread: ThreadScoreInput = { total: 5, answers: { u2: right(), ghost: right() }, grades }
    const rows = score(answers, { q1: 'A' }, { q1: timing }, two, thread)
    expect(rows.map(({ uid, points, stars, rank }) => ({ uid, points, stars, rank }))).toEqual([
      { uid: 'u2', points: 4, stars: 0, rank: 1 },
      { uid: 'u1', points: 2, stars: 3, rank: 2 },
    ])
    expect(Object.keys(threadResults(thread, two))).toEqual(['u1', 'u2'])
  })
})

describe('threadScoreInput', () => {
  const songs = { s1: { order: 1 }, s2: { order: 2 } } as unknown as EventConfig['songs']
  it('N är antalet trådlåtar som finns', () => {
    const config = { songs, thread: { songIds: { s1: true, s2: true, borta: true }, durationMs: 1, medleyMs: 1 } } as Pick<EventConfig, 'songs' | 'thread'>
    expect(threadScoreInput(config, { u1: right() }, grades)).toEqual({ total: 2, answers: { u1: right() }, grades })
  })
  it('utan tråd blir det ingen indata', () => {
    expect(threadScoreInput({ songs }, {}, {})).toBeUndefined()
    expect(threadScoreInput(null, {}, {})).toBeUndefined()
  })
})

describe('det befintliga eventet påverkas inte av tråden (#170)', () => {
  const correct = fixture.secret.correct as Record<string, AnswerValue>
  const quizTimes = fixture.secret.quizTimes as QuizConfig
  const answers = fixture.answers as Record<string, Record<string, Answer>>
  const config = fixture.config as unknown as EventConfig
  const without = score(answers, correct, quizTimes, fixture.guests)

  it('thread: undefined ger samma lista', () => {
    expect(score(answers, correct, quizTimes, fixture.guests, undefined)).toEqual(without)
    expect(score(answers, correct, quizTimes, fixture.guests, threadScoreInput(config, {}, {}))).toEqual(without)
  })

  it('en tråd utan svar ger samma lista', () => {
    expect(score(answers, correct, quizTimes, fixture.guests, { total: 5, answers: {}, grades: {} })).toEqual(without)
    expect(score(answers, correct, quizTimes, fixture.guests, { total: 5, answers: undefined, grades: grades })).toEqual(without)
  })
})
