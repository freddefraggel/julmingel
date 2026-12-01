import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, LiveState } from '../types'
import { Quiz } from './Quiz'

vi.mock('../data', () => ({
  sendAnswer: vi.fn(),
  subscribeOwnAnswer: vi.fn(),
  subscribeServerTimeOffset: vi.fn(),
}))

const mocked = vi.mocked(data)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const question = (songId: string, order: number) =>
  ({ songId, order, text: `Fråga om ${songId}`, answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } }) as const

// Fyra låtar, där låt 2 och låt 4 ingår i tråden.
const base: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: {
    s1: { order: 1, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 },
    s2: { order: 2, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 },
    s3: { order: 3, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 },
    s4: { order: 4, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 },
  },
  questions: { q1: question('s1', 1), q2: question('s2', 2), q3: question('s3', 3), q4: question('s4', 4) },
}
const withThread: EventConfig = { ...base, thread: { songIds: { s2: true, s4: true }, durationMs: 120_000, medleyMs: 10_000 } }

const OPENED = 100_000
const playing = (n: number, extra: Partial<LiveState> = {}): LiveState => ({
  stage: 'evening',
  quiz: { state: 'playing', songId: `s${n}`, qId: `q${n}` },
  ...extra,
})
const open = (n: number): LiveState => ({
  stage: 'evening',
  quiz: { state: 'open', songId: `s${n}`, qId: `q${n}`, openedAt: OPENED, durationMs: 20_000 },
})

const renderQuiz = (config: EventConfig, live: LiveState) => render(<Quiz eventId="demo" uid="u1" config={config} live={live} />)

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(OPENED + 2_000)
  mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
    callback(0)
    return () => {}
  })
  mocked.subscribeOwnAnswer.mockImplementation((_e, _q, _u, callback) => {
    callback(null)
    return () => {}
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Röd tråd n/N hos gästen (#174)', () => {
  it('första trådlåten: etiketten, texten om Röda tråden och raden med ett ”?” kvar', () => {
    renderQuiz(withThread, playing(2))
    expect(screen.getByRole('heading', { name: 'Lyssna noga …' })).toBeInTheDocument()
    expect(screen.getByText('Röd tråd 1/2')).toBeInTheDocument()
    expect(screen.getByText(/Den här låten ingår i/)).toBeInTheDocument()
    expect(screen.queryByText('Frågan kommer strax.')).not.toBeInTheDocument()
    const row = screen.getByRole('region', { name: 'Trådlåtar hittills' })
    expect(within(row).getByText('1 kvar efter den här')).toBeInTheDocument()
    const songs = within(row).getAllByRole('listitem')
    expect(songs.map((li) => li.textContent)).toEqual(['Låt 2', '?'])
    expect(songs[0]).toHaveAttribute('aria-current', 'true')
  })

  it('sista trådlåten efter en spelad: båda låtnumren och ingen kvar', () => {
    renderQuiz(withThread, playing(4, { thread: { played: 1 } }))
    expect(screen.getByText('Röd tråd 2/2')).toBeInTheDocument()
    const row = screen.getByRole('region', { name: 'Trådlåtar hittills' })
    expect(within(row).getByText('Sista trådlåten')).toBeInTheDocument()
    const songs = within(row).getAllByRole('listitem')
    expect(songs.map((li) => li.textContent)).toEqual(['Låt 2', 'Låt 4'])
    expect(songs[1]).toHaveAttribute('aria-current', 'true')
  })

  it('omspelning av en tidigare trådlåt visar de redan spelade', () => {
    renderQuiz(withThread, playing(2, { thread: { played: 2 } }))
    expect(screen.getByText('Röd tråd 1/2')).toBeInTheDocument()
    const songs = within(screen.getByRole('region', { name: 'Trådlåtar hittills' })).getAllByRole('listitem')
    expect(songs.map((li) => li.textContent)).toEqual(['Låt 2', 'Låt 4'])
    expect(songs[0]).toHaveAttribute('aria-current', 'true')
  })

  it('frågan och Tiden är ute för en trådlåt har etiketten', () => {
    renderQuiz(withThread, open(2))
    expect(screen.getByRole('heading', { name: 'Fråga om s2' })).toBeInTheDocument()
    expect(screen.getByText('Röd tråd 1/2')).toBeInTheDocument()
    cleanup()
    vi.setSystemTime(OPENED + 30_000)
    renderQuiz(withThread, open(4))
    expect(screen.getByRole('heading', { name: 'Tiden är ute!' })).toBeInTheDocument()
    expect(screen.getByText('Röd tråd 2/2')).toBeInTheDocument()
  })

  it('en låt utanför tråden har ingen etikett och ingen rad', () => {
    renderQuiz(withThread, playing(3, { thread: { played: 1 } }))
    expect(screen.queryByText(/Röd tråd/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Trådlåtar hittills' })).not.toBeInTheDocument()
    expect(screen.getByText('Frågan kommer strax.')).toBeInTheDocument()
    cleanup()
    renderQuiz(withThread, open(3))
    expect(screen.queryByText(/Röd tråd/)).not.toBeInTheDocument()
  })

  it('utan config/thread syns ingenting av tråden', () => {
    renderQuiz(base, playing(2))
    expect(screen.queryByText(/Röd tråd|Röda tråden/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Trådlåtar hittills' })).not.toBeInTheDocument()
    cleanup()
    renderQuiz(base, open(2))
    expect(screen.queryByText(/Röd tråd/)).not.toBeInTheDocument()
  })
})
