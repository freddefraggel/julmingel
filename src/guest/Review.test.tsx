import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { Answer, EventConfig, EventReveal } from '../types'
import { earnedStars, pointsSoFar, Review, songTitle, starsSoFar, verdictText } from './Review'
import { yearsOffText } from './ReviewYear'

vi.mock('../data', () => ({
  subscribeReveal: vi.fn(),
  subscribeOwnAnswer: vi.fn(),
}))

const mocked = vi.mocked(data)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'

const config: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: { s1: { order: 1, spotifyUri: TRACK, title: 'Last Christmas', artist: 'Wham!', startMs: 0, secondsPerQuestion: 20 } },
  questions: {
    q1: { songId: 's1', order: 1, text: 'Vilket år släpptes låten?', answerType: 'text', options: { A: '1984', B: '1994', C: '2003', D: '2011' } },
    q2: { songId: 's1', order: 2, text: 'Vem sjunger?', answerType: 'text', options: { A: 'Wham!', B: 'ABBA', C: 'Toto', D: 'Queen' } },
    q3: { songId: 's1', order: 3, text: 'Inte rättad än', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
  },
}

const own: Record<string, Answer | null> = { q1: { choice: 'A', at: 1 }, q2: { choice: 'A', at: 2 }, q3: { choice: 'C', at: 3 } }
let pushReveal: (reveal: EventReveal) => void

beforeEach(() => {
  vi.resetAllMocks()
  mocked.subscribeReveal.mockImplementation((_e, callback) => {
    pushReveal = callback
    callback({ correct: { q1: 'B', q2: 'A' } })
    return () => {}
  })
  mocked.subscribeOwnAnswer.mockImplementation((_e, qId, _u, callback) => {
    callback(own[qId] ?? null)
    return () => {}
  })
})

afterEach(cleanup)

describe('Rättning på mobilen', () => {
  it('visar rätt svar och gästens eget svar', () => {
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    expect(screen.getByText('Låt 1 · fråga 1 av 3')).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Svar' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['A1984Ditt svar', 'B1994Rätt svar', 'C2003', 'D2011'])
    expect(screen.getByRole('status')).toHaveTextContent('Nära! Ingen poäng på den här.')
  })

  it('flaggfråga: flaggor med landsnamn, rätt land och gästens svar', () => {
    const withFlag: EventConfig = {
      ...config,
      questions: {
        f1: { songId: 's1', order: 1, text: 'Vilket land?', answerType: 'flag', options: { A: 'SE', B: 'NO', C: 'DK', D: 'FI' } },
      },
    }
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { f1: 'C' } })
      return () => {}
    })
    mocked.subscribeOwnAnswer.mockImplementation((_e, _q, _u, callback) => {
      callback({ choice: 'A', at: 1 })
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={withFlag} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'f1' } }} />)
    const options = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(options).toEqual(['ASverigeDitt svar', 'BNorge', 'CDanmarkRätt svar', 'DFinland'])
  })

  it('Röd tråd-ikonen står vid trådlåtar, mellan staplarna och låtnamnet, och inte annars', () => {
    const withThread: EventConfig = { ...config, thread: { songIds: { s1: true }, durationMs: 120_000, medleyMs: 10_000 } }
    const { container } = render(<Review eventId="demo" uid="u1" config={withThread} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    const song = container.querySelector('.review__song')!
    expect([...song.children].map((c) => c.className)).toEqual(['quiz-bar__eq', 'review__thread', 'review__song-title'])
    expect(within(song as HTMLElement).getByText('Röd tråd')).toBeInTheDocument()
    cleanup()
    const plain = render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    expect(plain.container.querySelector('.review__thread')).toBeNull()
  })

  it('visar stjärnorna gästen fick bredvid poängen, när svaret var rätt', () => {
    // Gästen svarade vid 1, frågan öppnades vid 0 och var öppen i 20 s: nästan all tid kvar.
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { q1: 'B', q2: 'A' }, times: { q2: { openedAt: 0, durationMs: 20_000 } } })
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } }} />)
    const verdict = screen.getByRole('status')
    expect(verdict).toHaveTextContent('Rätt! +2 poäng.')
    expect(within(verdict).getByRole('img', { name: '3 av 3 snabbhetsstjärnor' })).toBeInTheDocument()
  })

  it('Dina poäng hittills visar också stjärnorna hittills', () => {
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { q1: 'B', q2: 'A' }, times: { q2: { openedAt: 0, durationMs: 20_000 } } })
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } }} />)
    expect(screen.getByLabelText('3 stjärnor')).toHaveTextContent('★ 3')
  })

  it('starsSoFar: summan för rättade frågor med tider, bara för svar som ger poäng', () => {
    const times = { q1: { openedAt: 0, durationMs: 20_000 }, q2: { openedAt: 0, durationMs: 20_000 } }
    const answers = { q1: { choice: 'B' as const, at: 1_000 }, q2: { choice: 'A' as const, at: 12_000 }, q3: { choice: 'C' as const, at: 1_000 } }
    expect(starsSoFar({ q1: 'B', q2: 'A', q3: 'D' }, answers, times)).toBe(4)
    expect(starsSoFar({ q1: 'B' }, answers, undefined)).toBe(0)
  })

  it('inga stjärnor vid fel svar, eller när tiderna saknas', () => {
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { q1: 'B', q2: 'A' }, times: { q1: { openedAt: 0, durationMs: 20_000 } } })
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    expect(within(screen.getByRole('status')).queryByRole('img')).not.toBeInTheDocument()
  })

  it('earnedStars: bara för svar som ger poäng, efter tiden kvar', () => {
    const timing = { openedAt: 0, durationMs: 20_000 }
    expect(earnedStars({ choice: 'A', at: 1_000 }, 'A', timing)).toBe(3)
    expect(earnedStars({ choice: 'A', at: 12_000 }, 'A', timing)).toBe(1)
    expect(earnedStars({ choice: 'B', at: 1_000 }, 'A', timing)).toBeNull()
    expect(earnedStars({ choice: 1983, at: 1_000 }, 1984, timing)).toBe(3)
    expect(earnedStars({ choice: 1990, at: 1_000 }, 1984, timing)).toBeNull()
    expect(earnedStars({ choice: 'A', at: 1_000 }, 'A', undefined)).toBeNull()
    expect(earnedStars(null, 'A', timing)).toBeNull()
  })

  it('säger Rätt när gästen hade rätt', () => {
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } }} />)
    expect(screen.getByText('Rätt · ditt svar')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Rätt! +2 poäng.')
  })

  it('räknar poängen bara bland frågorna som har rättats', () => {
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } }} />)
    expect(screen.getByText('2 p')).toBeInTheDocument()
    act(() => pushReveal({ correct: { q1: 'B', q2: 'A', q3: 'C' } }))
    expect(screen.getByText('4 p')).toBeInTheDocument()
  })

  it('säger till när gästen inte svarade', () => {
    mocked.subscribeOwnAnswer.mockImplementation((_e, _q, _u, callback) => {
      callback(null)
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Du svarade inte på den här.')
    expect(screen.getByText('0 p')).toBeInTheDocument()
  })

  it('väntar innan första frågan visas, och visar inte rätt svar innan det är kopierat till reveal/', () => {
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q3' } }} />)
    expect(screen.getByRole('heading', { name: 'Rättningen börjar snart' })).toBeInTheDocument()
    expect(screen.queryByText('Rätt svar')).not.toBeInTheDocument()
  })

  it('visar vilken låt det var: titel och artist', () => {
    render(<Review eventId="demo" uid="u1" config={config} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} />)
    expect(screen.getByText('Last Christmas – Wham!')).toBeInTheDocument()
  })

  it('songTitle: titel och artist, bara titel, eller Låt N', () => {
    const song = (title?: string, artist?: string) =>
      ({ name: 'T', joinOpen: true, songs: { s1: { order: 1, spotifyUri: TRACK, title, artist, startMs: 0, secondsPerQuestion: 20 } } }) as EventConfig
    expect(songTitle(song('Last Christmas', 'Wham!'), 's1', 2)).toBe('Last Christmas – Wham!')
    expect(songTitle(song('Last Christmas'), 's1', 2)).toBe('Last Christmas')
    expect(songTitle(song(undefined, 'Wham!'), 's1', 2)).toBe('Låt 2')
    expect(songTitle(null, 's1', 0)).toBe('Låt ?')
  })

  it('verdictText: 2 p för rätt på A–D, och 3/2/1 p för årtal', () => {
    expect(verdictText({ choice: 'A', at: 1 }, 'A')).toBe('Rätt! +2 poäng.')
    expect(verdictText({ choice: 'B', at: 1 }, 'A')).toBe('Nära! Ingen poäng på den här.')
    expect(verdictText(null, 'A')).toBe('Du svarade inte på den här.')
    expect(verdictText({ choice: 1984, at: 1 }, 1984)).toBe('Rätt! +3 poäng.')
    expect(verdictText({ choice: 1983, at: 1 }, 1984)).toBe('1 år ifrån – +2 poäng.')
    expect(verdictText({ choice: 1986, at: 1 }, 1984)).toBe('2 år ifrån – +1 poäng.')
    expect(verdictText({ choice: 1990, at: 1 }, 1984)).toBe('Nära! Ingen poäng på den här.')
  })

  it('pointsSoFar räknar årtal som topplistan', () => {
    expect(pointsSoFar({ q1: 'B', q2: 1984 }, { q1: { choice: 'B', at: 1 }, q2: { choice: 1985, at: 1 } })).toBe(4)
  })

  it('pointsSoFar', () => {
    expect(pointsSoFar({ q1: 'B', q2: 'A' }, { q1: { choice: 'B', at: 1 }, q2: null })).toBe(2)
    expect(pointsSoFar(undefined, {})).toBe(0)
  })
})

describe('Rättning av en årtalsfråga på mobilen', () => {
  const yearConfig: EventConfig = {
    ...config,
    questions: {
      y1: { songId: 's1', order: 1, text: 'Vilket år kom låten?', answerType: 'year', options: { min: 1975, max: 1995 } },
      q2: { songId: 's1', order: 2, text: 'Vem sjunger?', answerType: 'text', options: { A: 'Wham!', B: 'ABBA', C: 'Toto', D: 'Queen' } },
    },
  }
  const live = { stage: 'wrapup', wrapup: { step: 'review', qId: 'y1' } } as const

  function answerWith(answer: Answer | null) {
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { y1: 1984, q2: 'A' } })
      return () => {}
    })
    mocked.subscribeOwnAnswer.mockImplementation((_e, qId, _u, callback) => {
      callback(qId === 'y1' ? answer : { choice: 'A', at: 2 })
      return () => {}
    })
  }

  it('årtal: stjärnorna syns bredvid poängen', () => {
    mocked.subscribeReveal.mockImplementation((_e, callback) => {
      callback({ correct: { y1: 1984, q2: 'A' }, times: { y1: { openedAt: 0, durationMs: 20_000 } } })
      return () => {}
    })
    mocked.subscribeOwnAnswer.mockImplementation((_e, qId, _u, callback) => {
      callback(qId === 'y1' ? { choice: 1983, at: 8_000 } : null)
      return () => {}
    })
    render(<Review eventId="demo" uid="u1" config={yearConfig} live={live} />)
    expect(screen.getByRole('img', { name: '2 av 3 snabbhetsstjärnor' })).toBeInTheDocument()
  })

  it('visar rätt år stort, gästens svar och poängen', () => {
    answerWith({ choice: 1983, at: 1 })
    const { container } = render(<Review eventId="demo" uid="u1" config={yearConfig} live={live} />)
    expect(screen.getByText('Rätt svar')).toBeInTheDocument()
    expect(screen.getByText('1984')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Du svarade 1983 – ett år ifrån')
    expect(screen.getByText('+2 p')).toBeInTheDocument()
    // Poäng hittills: 2 p på årtalet och 2 p på A–D-frågan.
    expect(screen.getByText('4 p')).toBeInTheDocument()
    // Inga A–D-alternativ, men tidslinjen med poängfälten och markörerna Du och Rätt.
    expect(screen.queryByRole('list', { name: 'Svar' })).not.toBeInTheDocument()
    expect(container.querySelector('.year-timeline--scored')).not.toBeNull()
    expect(container.querySelector('.year-timeline__marker--mine')).toHaveTextContent('Du')
    expect(container.querySelector('.year-timeline__marker--correct')).toHaveTextContent('Rätt')
    expect(container.querySelector('.year-timeline__points')).toHaveTextContent('1 p2 p3 p2 p1 p')
  })

  it('exakt rätt ger +3 p, och för långt ifrån ger 0 p', () => {
    answerWith({ choice: 1984, at: 1 })
    render(<Review eventId="demo" uid="u1" config={yearConfig} live={live} />)
    expect(screen.getByRole('status')).toHaveTextContent('Du svarade 1984 – exakt rätt')
    expect(screen.getByText('+3 p')).toBeInTheDocument()
    cleanup()
    answerWith({ choice: 1990, at: 1 })
    render(<Review eventId="demo" uid="u1" config={yearConfig} live={live} />)
    expect(screen.getByRole('status')).toHaveTextContent('Du svarade 1990 – 6 år ifrån')
    expect(screen.getByText('0 p')).toBeInTheDocument()
  })

  it('säger till när gästen inte svarade, utan Du-markör', () => {
    answerWith(null)
    const { container } = render(<Review eventId="demo" uid="u1" config={yearConfig} live={live} />)
    expect(screen.getByRole('status')).toHaveTextContent('Du svarade inte på den här.')
    expect(screen.getByText('0 p')).toBeInTheDocument()
    expect(container.querySelector('.year-timeline__marker--mine')).toBeNull()
  })

  it('yearsOffText', () => {
    expect([0, 1, 2, 7].map(yearsOffText)).toEqual(['exakt rätt', 'ett år ifrån', 'två år ifrån', '7 år ifrån'])
  })
})
