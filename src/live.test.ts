import { describe, expect, it } from 'vitest'
import { hasTasting, quizTiming, stageChanges, stageIndex, WRAPUP_STEPS, wrapupStepChanges, wrapupSteps } from './live'

describe('stageChanges', () => {
  it('innan start och kvällen pågår skriver bara läget', () => {
    expect(stageChanges('lobby', null)).toEqual({ 'live/stage': 'lobby' })
    expect(stageChanges('evening', { stage: 'lobby' })).toEqual({ 'live/stage': 'evening' })
    expect(stageChanges('done', { stage: 'wrapup' })).toEqual({ 'live/stage': 'done' })
  })

  it('rättning och avslöjande stänger provningen och en låt eller fråga som pågår', () => {
    expect(stageChanges('wrapup', { stage: 'evening', quiz: { state: 'open', qId: 'q1', openedAt: 1, durationMs: 2 } })).toEqual({
      'live/stage': 'wrapup',
      'live/wrapup/step': 'review',
      'live/tasting/vanlig/open': false,
      'live/tasting/alkfri/open': false,
      'live/quiz/state': 'closed',
    })
    expect(stageChanges('wrapup', { stage: 'evening', quiz: { state: 'closed', qId: 'q1' } })).not.toHaveProperty('live/quiz/state')
  })

  it('behåller steget om admin går tillbaka till avslutningen', () => {
    expect(stageChanges('wrapup', { stage: 'evening', wrapup: { step: 'reveal' } })).toMatchObject({ 'live/wrapup/step': 'reveal' })
  })
})

describe('wrapupStepChanges och stageIndex', () => {
  it('ett steg sätter också läget, och Klart sätter done', () => {
    expect(wrapupStepChanges('guess')).toEqual({ 'live/stage': 'wrapup', 'live/wrapup/step': 'guess' })
    expect(wrapupStepChanges('done')).toEqual({ 'live/stage': 'done' })
  })

  it('stageIndex: klart räknas som avslutningen', () => {
    expect([undefined, 'lobby', 'evening', 'wrapup', 'done'].map((s) => stageIndex(s as never))).toEqual([-1, 0, 1, 2, 2])
  })
})

describe('quizTiming', () => {
  it('ger tiderna bara när frågan har visats', () => {
    expect(quizTiming({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })).toBeNull()
    expect(quizTiming({ stage: 'evening', quiz: { state: 'open', qId: 'q1', openedAt: 5, durationMs: 20 } })).toEqual({
      openedAt: 5,
      durationMs: 20,
    })
    expect(quizTiming(null)).toBeNull()
  })
})

describe('wrapupSteps (#180)', () => {
  const song = (order: number) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20 })

  it('utan tråd: guess → reveal som förut', () => {
    expect(wrapupSteps({ songs: { s1: song(1) } })).toBe(WRAPUP_STEPS)
    expect(wrapupSteps(null).map((s) => s.step)).toEqual(['review', 'guess', 'reveal', 'done'])
  })

  it('med tråd: steget thread mellan guess och reveal', () => {
    const steps = wrapupSteps({ songs: { s1: song(1) }, thread: { songIds: { s1: true }, durationMs: 1, medleyMs: 1 } })
    expect(steps.map((s) => s.step)).toEqual(['review', 'guess', 'thread', 'reveal', 'done'])
    expect(steps.find((s) => s.step === 'thread')?.label).toBe('Röd tråd')
    expect(WRAPUP_STEPS.map((s) => s.step)).toEqual(['review', 'guess', 'reveal', 'done'])
  })
})

describe('hasTasting', () => {
  it('bara config/tasting = false stänger av provningen', () => {
    expect(hasTasting(null)).toBe(true)
    expect(hasTasting({})).toBe(true)
    expect(hasTasting({ tasting: true })).toBe(true)
    expect(hasTasting({ tasting: false })).toBe(false)
  })

  it('utan provning: inget Gissa glöggen i avslutningen, med eller utan tråd', () => {
    const song = { order: 1, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20 }
    expect(wrapupSteps({ tasting: false }).map((s) => s.step)).toEqual(['review', 'reveal', 'done'])
    const thread = { songIds: { s1: true as const }, durationMs: 1, medleyMs: 1 }
    expect(wrapupSteps({ tasting: false, songs: { s1: song }, thread }).map((s) => s.step)).toEqual(['review', 'thread', 'reveal', 'done'])
  })
})
