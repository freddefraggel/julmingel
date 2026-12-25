import { describe, expect, it } from 'vitest'
import type { EventConfig, Guest } from '../types'
import { answerStats, formatYearsOff, mapAnswerStats, nextSong, positionLabel, quizControl, quizPlan, secondsLeft, yearAnswerStats } from './quiz'

const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const options = { A: 'a', B: 'b', C: 'c', D: 'd' }

const quizConfig: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: {
    s2: { order: 2, spotifyUri: TRACK, title: 'Last Christmas', startMs: 0, secondsPerQuestion: 20 },
    s1: { order: 1, spotifyUri: TRACK, startMs: 30_000, secondsPerQuestion: 30 },
  },
  questions: {
    q3: { songId: 's2', order: 3, text: 'Artist?', answerType: 'text', options },
    q1: { songId: 's1', order: 1, text: 'Årtal?', answerType: 'text', options },
    q2: { songId: 's1', order: 2, text: 'Film?', answerType: 'text', options },
    qx: { songId: 'borta', order: 4, text: 'Hoppas över', answerType: 'text', options },
  },
}

describe('quizPlan', () => {
  const plan = quizPlan(quizConfig)

  it('ordnar frågorna efter låtarna och inom låten', () => {
    expect(plan.map((p) => [p.qId, p.cue.number, p.inSong, p.songCount, p.overall, p.startsSong, p.durationMs])).toEqual([
      ['q1', 1, 1, 2, 1, true, 30_000],
      ['q2', 1, 2, 2, 2, false, 30_000],
      ['q3', 2, 1, 1, 3, true, 20_000],
    ])
    expect(positionLabel(plan[1]!)).toBe('Låt 1 · fråga 2 av 2')
  })

  it('tom utan låtar', () => {
    expect(quizPlan(null)).toEqual([])
  })
})

describe('answerStats', () => {
  const guests: Record<string, Guest> = {
    u1: { name: 'Örjan', class: 'vanlig', joinCode: 'k', joinedAt: 1 },
    u2: { name: 'Anna', class: 'vanlig', joinCode: 'k', joinedAt: 1 },
    u3: { name: 'Åsa', class: 'alkfri', joinCode: 'k', joinedAt: 1 },
    u4: { name: 'Bo', class: 'alkfri', joinCode: 'k', joinedAt: 1 },
  }

  it('räknar svaren per alternativ och listar dem som inte har svarat', () => {
    const stats = answerStats({ u1: { choice: 'B', at: 1 }, u4: { choice: 'B', at: 2 }, borta: { choice: 'A', at: 3 } }, guests)
    expect(stats).toEqual({ counts: { A: 0, B: 2, C: 0, D: 0 }, answered: 2, waiting: ['Anna', 'Åsa'] })
  })

  it('klarar att inget har kommit än', () => {
    expect(answerStats(undefined, null)).toEqual({ counts: { A: 0, B: 0, C: 0, D: 0 }, answered: 0, waiting: [] })
  })
})

describe('secondsLeft', () => {
  it('räknar hela sekunder uppåt och aldrig under noll', () => {
    expect(secondsLeft(1000, 30_000, 1000)).toBe(30)
    expect(secondsLeft(1000, 30_000, 1001)).toBe(30)
    expect(secondsLeft(1000, 30_000, 30_500)).toBe(1)
    expect(secondsLeft(1000, 30_000, 31_000)).toBe(0)
    expect(secondsLeft(1000, 30_000, 99_000)).toBe(0)
  })
})

describe('quizControl: huvudknappen följer läget', () => {
  const plan = quizPlan(quizConfig)
  const control = (quiz: { state: string; qId?: string } | null, left: number | null = null) => quizControl(plan, quiz, left)

  it('idle utan qId: Spela låt 1, med Hoppa över låten', () => {
    const c = control({ state: 'idle' })
    expect(c.primary).toMatchObject({ kind: 'play', label: 'Spela låt 1' })
    expect(c.primary.kind === 'play' && c.primary.target.qId).toBe('q1')
    expect(c.side).toEqual({ kind: 'skip', label: 'Hoppa över låten' })
    expect(control(null).primary.label).toBe('Spela låt 1')
  })

  it('playing: Visa fråga N, med Pausa låten', () => {
    const c = control({ state: 'playing', qId: 'q1' })
    expect(c.primary).toMatchObject({ kind: 'open', label: 'Visa fråga 1' })
    expect(c.side?.label).toBe('Pausa låten')
    expect(c.later).toBe('Sedan: fråga 2 – Film?')
  })

  it('open: avstängd med sekunderna kvar, och Stäng frågan nu', () => {
    const c = control({ state: 'open', qId: 'q2' }, 18)
    expect(c.primary).toEqual({ kind: 'wait', label: 'Fråga 2 är öppen · 18 s kvar' })
    expect(c.side?.kind).toBe('close')
  })

  it('closed: samma låt, ny låt, eller klart', () => {
    expect(control({ state: 'closed', qId: 'q1' }).primary).toMatchObject({ kind: 'open', label: 'Visa fråga 2 · samma låt' })
    expect(control({ state: 'closed', qId: 'q2' }).primary).toMatchObject({ kind: 'play', label: 'Spela låt 2' })
    const last = control({ state: 'closed', qId: 'q3' })
    expect(last.primary).toEqual({ kind: 'wait', label: 'Alla frågor klara – starta rättningen när ni vill' })
    expect(last.side).toBeNull()
  })

  it('idle med qId fortsätter där quizet stannade; sista låten går inte att hoppa över', () => {
    const c = control({ state: 'idle', qId: 'q3' })
    expect(c.primary).toMatchObject({ kind: 'play', label: 'Spela låt 2' })
    expect(c.side).toBeNull()
    expect(c.later).toBe('Sista frågan')
  })

  it('nextSong ger första frågan på nästa låt', () => {
    expect(nextSong(plan, plan[0]!)?.qId).toBe('q3')
    expect(nextSong(plan, plan[2]!)).toBeNull()
  })
})

describe('yearAnswerStats', () => {
  const guest = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'k', joinedAt: 1 })
  const guests: Record<string, Guest> = { u1: guest('Anna'), u2: guest('Bo'), u3: guest('Cia'), u4: guest('Dan'), u5: guest('Eva') }
  const range = { min: 1980, max: 1990 }
  const answers = {
    u1: { choice: 1984, at: 1 },
    u2: { choice: 1984, at: 2 },
    u3: { choice: 1983, at: 3 },
    u4: { choice: 1990, at: 4 },
    // Finns inte bland gästerna: räknas inte.
    borta: { choice: 1984, at: 5 },
  }

  it('räknar svaren per år, ett värde per år på tidslinjen', () => {
    const stats = yearAnswerStats(answers, guests, range, 1984)
    expect(stats.bars).toHaveLength(11)
    expect(stats.bars.filter((b) => b.count > 0).map((b) => [b.year, b.count])).toEqual([
      [1983, 1],
      [1984, 2],
      [1990, 1],
    ])
    expect(stats.bars.slice(2, 7).map((b) => b.distance)).toEqual([2, 1, 0, 1, 2])
    expect(stats.top).toBe(2)
    expect(stats.answered).toBe(4)
  })

  it('exakt rätt, får poäng (±2 år) och snitt', () => {
    const stats = yearAnswerStats(answers, guests, range, 1984)
    expect(stats.exact).toBe(2)
    expect(stats.scoring).toBe(3)
    // (1984 + 1984 + 1983 + 1990) / 4 = 1985,25
    expect(stats.averageYear).toBe(1985)
    // (0 + 0 + 1 + 6) / 4
    expect(stats.averageOff).toBe(1.75)
  })

  it('år utanför tidslinjen hamnar i kanten, A–D-svar räknas inte', () => {
    const stats = yearAnswerStats({ u1: { choice: 1970, at: 1 }, u2: { choice: 'A', at: 1 } }, guests, range, 1984)
    expect(stats.bars[0]).toEqual({ year: 1980, count: 1, distance: 4 })
    expect(stats.answered).toBe(1)
  })

  it('klarar att inget har kommit än och att facit saknas', () => {
    const stats = yearAnswerStats(undefined, null, range, undefined)
    expect(stats).toMatchObject({ top: 0, answered: 0, exact: 0, scoring: 0, averageYear: null, averageOff: null })
    expect(stats.bars.every((b) => b.count === 0 && b.distance === null)).toBe(true)
  })

  it('answerStats räknar årtalssvar som svarade', () => {
    expect(answerStats(answers, guests)).toMatchObject({ answered: 4, waiting: ['Eva'] })
  })

  it('formatYearsOff skriver en decimal med komma', () => {
    expect(formatYearsOff(4.2)).toBe('4,2 år ifrån')
    expect(formatYearsOff(1.75)).toBe('1,8 år ifrån')
    expect(formatYearsOff(2)).toBe('2 år ifrån')
  })
})

describe('quizControl: Spela vidare (#167)', () => {
  it('en pausad låt spelas vidare i stället för att börja om, men inte en annan låt', () => {
    const plan = quizPlan(quizConfig)
    const first = plan[0]!
    const paused = quizControl(plan, { state: 'idle', qId: first.qId }, null, first.cue.songId)
    expect(paused.primary).toMatchObject({ kind: 'resume', label: `Spela vidare · låt ${first.cue.number}` })
    const other = quizControl(plan, { state: 'idle', qId: first.qId }, null, 'en-annan-låt')
    expect(other.primary.kind).toBe('play')
    expect(quizControl(plan, { state: 'idle', qId: first.qId }, null).primary.kind).toBe('play')
  })
})

describe('mapAnswerStats', () => {
  const person = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'k', joinedAt: 0 })
  const guests: Record<string, Guest> = { u1: person('Anna'), u2: person('Bo'), u3: person('Cia') }
  const SAAS_FEE = { lat: 46.1081, lng: 7.9283 }
  const answers = {
    u1: { choice: { lat: 51.5074, lng: -0.1278 }, at: 1 }, // London, ungefär 870 km
    u2: { choice: { lat: 46.948, lng: 7.4474 }, at: 1 }, // Bern, ungefär 100 km
    u3: { choice: 'A' as const, at: 1 },
    borta: { choice: SAAS_FEE, at: 1 },
  }

  it('listar svaren närmast först med avstånd och poäng', () => {
    const stats = mapAnswerStats(answers, guests, { ...SAAS_FEE, region: 'europe' })
    expect(stats.rows.map((r) => [r.name, r.points])).toEqual([
      ['Bo', 3],
      ['Anna', 0],
    ])
    expect(stats.answered).toBe(2)
    expect(stats.scoring).toBe(1)
    expect(stats.averageKm).toBeGreaterThan(400)
  })

  it('utan facit: nålarna i namnordning, inga avstånd', () => {
    const stats = mapAnswerStats(answers, guests, undefined)
    expect(stats.rows.map((r) => [r.name, r.km])).toEqual([
      ['Anna', null],
      ['Bo', null],
    ])
    expect(stats.averageKm).toBeNull()
  })

  it('räknar kartsvar som svarade i answerStats', () => {
    expect(answerStats(answers, guests)).toMatchObject({ answered: 3, waiting: [] })
  })
})
