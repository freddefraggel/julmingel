import { describe, expect, it } from 'vitest'
import fixture from './fixtures/befintligt-event.json'
import { maxPointsFor, score, toLeaderboard, type QuizConfig } from './scoring'
import type { Answer, AnswerValue, EventConfig } from './types'

/**
 * #170: skyddar det upplagda eventet inför Röd tråd. Fixturen är en anonymiserad
 * kopia av eventet (frågetyper, ordning, tidslinjer och tider är kvar; texter och
 * facit är utbytta, svaren påhittade). Snapshoten är dagens resultat och ska vara
 * oförändrad efter varje Röd tråd-issue.
 */
const config = fixture.config as unknown as EventConfig
const correct = fixture.secret.correct as Record<string, AnswerValue>
const quizTimes = fixture.secret.quizTimes as QuizConfig
const answers = fixture.answers as Record<string, Record<string, Answer>>
const guests = fixture.guests

describe('score() mot det befintliga eventet (#170)', () => {
  it('fixturen har eventets struktur', () => {
    const types = Object.values(config.questions ?? {}).map((q) => q.answerType ?? 'text')
    expect(types).toHaveLength(49)
    expect(new Set(types)).toEqual(new Set(['text', 'year', 'image', 'flag']))
    expect(Object.keys(config.songs ?? {})).toHaveLength(19)
  })

  it('topplistan är som före Röd tråd', () => {
    const rows = score(answers, correct, quizTimes, guests)
    expect(rows.map((r) => r.uid)).not.toContain('g13')
    expect(rows).toMatchSnapshot()
    expect(toLeaderboard(rows)).toMatchSnapshot()
  })

  it('kvällens maxpoäng är som före Röd tråd', () => {
    expect(Object.values(correct).reduce<number>((sum, c) => sum + maxPointsFor(c), 0)).toMatchSnapshot()
  })
})
