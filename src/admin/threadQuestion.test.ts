import { describe, expect, it } from 'vitest'
import type { EventConfig, Guest } from '../types'
import { quizPlan } from './quiz'
import { formatClock, threadAnswerStats, threadQuestionStep, threadTiming } from './threadQuestion'

const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const base: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: {
    s1: { order: 1, spotifyUri: TRACK, title: 'A', startMs: 0, secondsPerQuestion: 30 },
    s2: { order: 2, spotifyUri: TRACK, title: 'B', startMs: 0, secondsPerQuestion: 30 },
  },
  questions: {
    q1: { songId: 's1', order: 1, text: 'Fråga 1', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
    q2: { songId: 's2', order: 2, text: 'Fråga 2', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
  },
}
const withThread: EventConfig = { ...base, thread: { songIds: { s1: true, s2: true }, durationMs: 120_000, medleyMs: 10_000 } }

describe('threadQuestionStep', () => {
  it('utan tråd: alltid none, även när sista frågan är stängd', () => {
    expect(threadQuestionStep(base, quizPlan(base), { state: 'closed', qId: 'q2' }, undefined)).toBe('none')
    expect(threadQuestionStep(base, quizPlan(base), { state: 'closed', qId: 'q2' }, { state: 'open' })).toBe('none')
  })

  it('en tråd utan låtar räknas som ingen tråd', () => {
    const empty = { ...base, thread: { songIds: { gone: true as const }, durationMs: 1, medleyMs: 1 } }
    expect(threadQuestionStep(empty, quizPlan(empty), { state: 'closed', qId: 'q2' }, undefined)).toBe('none')
  })

  it('ready först när sista frågan är stängd och tråd-frågan inte har visats', () => {
    const plan = quizPlan(withThread)
    expect(threadQuestionStep(withThread, plan, { state: 'closed', qId: 'q1' }, undefined)).toBe('none')
    expect(threadQuestionStep(withThread, plan, { state: 'open', qId: 'q2' }, undefined)).toBe('none')
    expect(threadQuestionStep(withThread, plan, { state: 'closed', qId: 'q2' }, undefined)).toBe('ready')
    expect(threadQuestionStep(withThread, plan, { state: 'closed', qId: 'q2' }, { played: 2 })).toBe('ready')
  })

  it('open, closed och graded från live/thread', () => {
    const plan = quizPlan(withThread)
    const quiz = { state: 'closed', qId: 'q2' }
    expect(threadQuestionStep(withThread, plan, quiz, { state: 'open' })).toBe('open')
    expect(threadQuestionStep(withThread, plan, quiz, { state: 'closed' })).toBe('done')
    expect(threadQuestionStep(withThread, plan, quiz, { state: 'graded' })).toBe('done')
  })
})

describe('threadAnswerStats', () => {
  const guest = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'k', joinedAt: 1 })
  const guests = { u1: guest('A'), u2: guest('B'), u3: guest('C'), u4: guest('D'), u5: guest('E') }

  it('låsta, skrivna och utan svar (ingen post eller tom text), bara gäster som finns', () => {
    expect(
      threadAnswerStats(
        {
          u1: { text: 'Färger', at: 1, locked: true, playedAtLock: 2 },
          u2: { text: 'Jul', at: 1 },
          u3: { text: '   ', at: 1 },
          borta: { text: 'x', at: 1 },
        },
        guests,
      ),
    ).toEqual({ locked: 1, written: 1, empty: 3 })
  })

  it('utan gäster: noll överallt', () => {
    expect(threadAnswerStats({}, null)).toEqual({ locked: 0, written: 0, empty: 0 })
  })
})

describe('threadTiming och formatClock', () => {
  it('tiderna bara när båda finns', () => {
    expect(threadTiming({ state: 'open', openedAt: 5, durationMs: 10 })).toEqual({ openedAt: 5, durationMs: 10 })
    expect(threadTiming({ state: 'open', durationMs: 10 })).toBeNull()
    expect(threadTiming(undefined)).toBeNull()
  })

  it('m:ss', () => {
    expect(formatClock(72)).toBe('1:12')
    expect(formatClock(120)).toBe('2:00')
    expect(formatClock(9.2)).toBe('0:10')
    expect(formatClock(-3)).toBe('0:00')
  })
})
