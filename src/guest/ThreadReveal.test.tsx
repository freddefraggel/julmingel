import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, EventResults, EventReveal, Guest, LiveState, ThreadAnswer, ThreadResult } from '../types'
import { GuestLive } from './GuestLive'
import { ThreadReveal } from './ThreadReveal'

vi.mock('../data', () => ({
  subscribeServerTimeOffset: vi.fn(() => () => {}),
  subscribeOwnAnswer: vi.fn(() => () => {}),
  subscribeResults: vi.fn(),
  subscribeReveal: vi.fn(),
  subscribeOwnThreadAnswer: vi.fn(),
  subscribeOwnGuess: vi.fn(() => () => {}),
  subscribeLive: vi.fn(),
  subscribeConfig: vi.fn(),
  subscribeOwnGuest: vi.fn(),
  subscribeOwnRatings: vi.fn(),
  subscribeNotes: vi.fn(() => () => {}),
  subscribeAssets: vi.fn(),
}))

const mocked = vi.mocked(data)
const anna: Guest = { name: 'Anna', class: 'vanlig', joinCode: 'k', joinedAt: 1 }
const song = (order: number, title?: string, artist?: string) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20, title, artist })
// Fem trådlåtar: låt 2, 5, 7, 9 och 11.
const config: EventConfig = {
  name: 'Test',
  joinOpen: false,
  songs: {
    a: song(1),
    blue: song(2),
    b: song(3),
    c: song(4),
    white: song(5),
    d: song(6),
    purple: song(7),
    e: song(8),
    red: song(9),
    f: song(10),
    yellow: song(11, 'Yellow', 'Coldplay'),
  },
  thread: { songIds: { yellow: true, red: true, purple: true, white: true, blue: true }, durationMs: 120_000, medleyMs: 10_000 },
}
const threadReveal = {
  answer: 'En färg i titeln',
  titles: {
    blue: 'Blue Christmas – Elvis Presley',
    white: 'White Christmas – Bing Crosby',
    purple: 'Purple Rain – Prince',
    red: 'Red Red Wine – UB40',
  },
  stats: { right: 15, lockedRight: 4 },
}

let pushReveal: (reveal: EventReveal) => void
let pushResults: (results: EventResults) => void
let pushAnswer: (answer: ThreadAnswer | null) => void

beforeEach(() => {
  vi.clearAllMocks()
  mocked.subscribeReveal.mockImplementation((_e, callback) => {
    pushReveal = callback
    return () => {}
  })
  mocked.subscribeResults.mockImplementation((_e, callback) => {
    pushResults = callback
    return () => {}
  })
  mocked.subscribeOwnThreadAnswer.mockImplementation((_e, _u, callback) => {
    pushAnswer = callback
    return () => {}
  })
})

afterEach(cleanup)

/** 30 gäster i results/thread, varav u1 är den här gästen. */
function results(own: ThreadResult): EventResults {
  const thread: NonNullable<EventResults['thread']> = { u1: own }
  for (let i = 2; i <= 30; i++) thread[`u${i}`] = { grade: 'wrong', bonus: 0, points: 0 }
  return { thread }
}

describe('Röd tråd avslöjas hos gästen (#180)', () => {
  it('väntar tills reveal/thread finns', () => {
    render(<ThreadReveal eventId="demo" uid="u1" config={config} />)
    act(() => pushReveal({}))
    expect(screen.getByRole('heading', { name: 'Tråden avslöjas snart' })).toBeInTheDocument()
    expect(screen.queryByText('En färg i titeln')).not.toBeInTheDocument()
  })

  it('sidan visas, men tråden står som ? ? ? tills admin trycker Avslöja tråden', () => {
    render(<ThreadReveal eventId="demo" uid="u1" config={config} />)
    const { answer: _, ...withoutAnswer } = threadReveal
    act(() => {
      pushReveal({ thread: withoutAnswer })
      pushResults(results({ grade: 'right', bonus: 2, points: 6 }))
    })
    expect(screen.getByRole('status')).toHaveTextContent('Tråden avslöjas strax')
    expect(screen.queryByText('En färg i titeln')).not.toBeInTheDocument()
    expect(screen.getByText('Purple Rain')).toBeInTheDocument()
    act(() => pushReveal({ thread: threadReveal }))
    expect(screen.getByRole('heading', { name: 'En färg i titeln' })).toBeInTheDocument()
  })

  it('visar tråden, trådlåtarna med titel i quizets ordning, svaret och poängen med låsbonus', () => {
    render(<ThreadReveal eventId="demo" uid="u1" config={config} />)
    act(() => {
      pushReveal({ thread: threadReveal })
      pushResults(results({ grade: 'right', bonus: 2, points: 6 }))
      pushAnswer({ text: 'Färger i titeln', at: 1, locked: true, playedAtLock: 3 })
    })
    expect(screen.getByRole('heading', { name: 'En färg i titeln' })).toBeInTheDocument()

    const songs = within(screen.getByRole('list', { name: 'Trådlåtarna' })).getAllByRole('listitem')
    expect(songs.map((li) => li.textContent)).toEqual([
      'Låt 2Blue ChristmasElvis Presley',
      'Låt 5White ChristmasBing Crosby',
      'Låt 7Purple RainPrince',
      'Låt 9Red Red WineUB40',
      // Ingen titel i reveal/thread: låtens titel i config.
      'Låt 11YellowColdplay',
    ])

    const mine = screen.getByRole('region', { name: 'Ditt svar' })
    expect(within(mine).getByText('Rätt')).toBeInTheDocument()
    expect(within(mine).getByText('”Färger i titeln”')).toBeInTheDocument()
    expect(within(mine).getByText('Rätt tråd').nextSibling).toHaveTextContent('4 p')
    expect(within(mine).getByText('Låst efter 3 av 5 trådlåtar').nextSibling).toHaveTextContent('+2 p')
    expect(within(mine).getByText('Totalt').nextSibling).toHaveTextContent('6 p')
    expect(screen.getByText('15 av 30 hittade tråden · 4 låste tidigt och hade rätt')).toBeInTheDocument()
  })

  it('Delvis ger 2 p utan låsbonus, även om svaret var låst', () => {
    render(<ThreadReveal eventId="demo" uid="u1" config={config} />)
    act(() => {
      pushReveal({ thread: threadReveal })
      pushResults(results({ grade: 'partial', bonus: 0, points: 2 }))
      pushAnswer({ text: 'Julklassiker', at: 1, locked: true, playedAtLock: 1 })
    })
    const mine = screen.getByRole('region', { name: 'Ditt svar' })
    expect(within(mine).getByText('Delvis')).toBeInTheDocument()
    expect(within(mine).getByText('Delvis rätt').nextSibling).toHaveTextContent('2 p')
    expect(within(mine).queryByText(/Låst efter/)).not.toBeInTheDocument()
    expect(within(mine).getByText('Totalt').nextSibling).toHaveTextContent('2 p')
  })

  it('utan svar: Fel och 0 p', () => {
    render(<ThreadReveal eventId="demo" uid="u1" config={config} />)
    act(() => {
      pushReveal({ thread: threadReveal })
      pushResults(results({ grade: 'wrong', bonus: 0, points: 0 }))
      pushAnswer(null)
    })
    const mine = screen.getByRole('region', { name: 'Ditt svar' })
    expect(within(mine).getByText('Fel')).toBeInTheDocument()
    expect(within(mine).getByText('Du svarade inte på tråden.')).toBeInTheDocument()
    expect(within(mine).getByText('Totalt').nextSibling).toHaveTextContent('0 p')
  })

  it('mobilen visar avslöjandet när steget thread väljs', () => {
    let pushLive: (live: LiveState | null) => void = () => {}
    mocked.subscribeLive.mockImplementation((_e, callback) => {
      pushLive = callback
      return () => {}
    })
    mocked.subscribeConfig.mockImplementation((_e, callback) => {
      callback(config)
      return () => {}
    })
    mocked.subscribeOwnGuest.mockImplementation((_e, _u, callback) => {
      callback(anna)
      return () => {}
    })
    mocked.subscribeOwnRatings.mockImplementation((_e, _u, callback) => {
      callback({})
      return () => {}
    })
    mocked.subscribeAssets.mockImplementation((_e, callback) => {
    callback({})
    return () => {}
  })
    render(<GuestLive eventId="demo" uid="u1" guest={anna} />)
    act(() => pushLive({ stage: 'wrapup', wrapup: { step: 'guess' } }))
    expect(mocked.subscribeOwnThreadAnswer).not.toHaveBeenCalled()

    act(() => pushLive({ stage: 'wrapup', wrapup: { step: 'thread' } }))
    act(() => {
      pushReveal({ thread: threadReveal })
      pushResults(results({ grade: 'right', bonus: 0, points: 4 }))
      pushAnswer({ text: 'färger', at: 1 })
    })
    expect(screen.getByRole('heading', { name: 'En färg i titeln' })).toBeInTheDocument()
    expect(mocked.subscribeOwnThreadAnswer).toHaveBeenCalledWith('demo', 'u1', expect.any(Function))
  })
})
