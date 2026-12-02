import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import { stopMedley } from '../medley'
import * as spotify from '../spotify'
import type { Answer, Choice, EventConfig, Guest, LiveState } from '../types'
import { ReviewPanel } from './ReviewPanel'

vi.mock('../data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  getQuizTimes: vi.fn(() => Promise.resolve({})),
  showReview: vi.fn(),
  subscribeAnswers: vi.fn(),
  subscribeAssets: vi.fn(),
  subscribeCorrect: vi.fn(),
}))

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  replaySong: vi.fn(),
  startSong: vi.fn(),
}))

const mocked = vi.mocked(data)
const mockedSpotify = vi.mocked(spotify)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'

const config: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: {
    s1: { order: 1, spotifyUri: TRACK, title: 'Last Christmas', artist: 'Wham!', startMs: 30_000, secondsPerQuestion: 30 },
    s2: { order: 2, spotifyUri: TRACK, title: 'Jingle Bells', startMs: 0, secondsPerQuestion: 20 },
  },
  questions: {
    q1: { songId: 's1', order: 1, text: 'Vilket år släpptes låten?', answerType: 'text', options: { A: '1984', B: '1994', C: '2003', D: '2011' } },
    q2: { songId: 's1', order: 2, text: 'Vem sjunger?', answerType: 'text', options: { A: 'Wham!', B: 'ABBA', C: 'Toto', D: 'Queen' } },
    q3: { songId: 's2', order: 3, text: 'Vad heter låten?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
  },
}
const guests: Record<string, Guest> = {
  u1: { name: 'Anna', class: 'vanlig', joinCode: 'k', joinedAt: 1 },
  u2: { name: 'Bo', class: 'vanlig', joinCode: 'k', joinedAt: 2 },
  u3: { name: 'Cia', class: 'alkfri', joinCode: 'k', joinedAt: 3 },
}

let pushCorrect: (correct: Record<string, Choice>) => void
let pushAnswers: (answers: Record<string, Answer>) => void
const save = vi.fn(async (write: () => Promise<void>) => {
  await write()
  return true
})

function renderPanel(live: LiveState) {
  return render(<ReviewPanel eventId="demo" config={config} live={live} guests={guests} disabled={false} save={save} />)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocked.showReview.mockResolvedValue()
  mocked.getQuizTimes.mockResolvedValue({})
  mocked.subscribeCorrect.mockImplementation((_e, callback) => {
    pushCorrect = callback
    callback({ q1: 'B', q2: 'A', q3: 'C' })
    return () => {}
  })
  mocked.subscribeAnswers.mockImplementation((_e, _q, callback) => {
    pushAnswers = callback
    callback({})
    return () => {}
  })
  mocked.subscribeAssets.mockImplementation((_e, callback) => {
    callback({})
    return () => {}
  })
  mockedSpotify.replaySong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
  mockedSpotify.startSong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
})

afterEach(cleanup)

describe('Rättning hos admin', () => {
  it('kopierar också frågans tider till reveal/, så att gästen ser sina stjärnor', async () => {
    const timing = { openedAt: 100_000, durationMs: 20_000 }
    mocked.getQuizTimes.mockResolvedValue({ q1: timing })
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review' } })
    await waitFor(() => expect(mocked.getQuizTimes).toHaveBeenCalledWith('demo'))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /Börja med fråga 1/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenCalledWith('demo', 'q1', 'B', timing))
  })

  it('börjar med fråga 1 och kopierar rätt svar till reveal/ i samma anrop', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review' } })
    expect(screen.getByText('Rättningen har inte börjat')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Börja med fråga 1/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenCalledWith('demo', 'q1', 'B', undefined))
  })

  it('visar hur många som hade rätt och svarsfördelningen', () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } })
    act(() => pushAnswers({ u1: { choice: 'B', at: 1 }, u2: { choice: 'A', at: 2 }, u3: { choice: 'B', at: 3 } }))
    expect(screen.getByText('Låt 1 · fråga 1 av 2 · totalt 1 av 3')).toBeInTheDocument()
    expect(screen.getByText('2 av 3 hade rätt')).toBeInTheDocument()
    const rows = within(screen.getByRole('list', { name: 'Svarsfördelning' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['A19841 svar', 'B19942 svar · rätt', 'C20030 svar', 'D20110 svar'])
  })

  it('bläddrar med Föregående och Nästa, och direkt i listan', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Föregående' }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenLastCalledWith('demo', 'q1', 'B', undefined))
    expect(screen.getByRole('button', { name: /Nästa fråga/ })).toHaveTextContent('Ny låt: Jingle Bells')
    fireEvent.click(screen.getByRole('button', { name: /Nästa fråga/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenLastCalledWith('demo', 'q3', 'C', undefined))
    const nav = screen.getByRole('navigation', { name: 'Alla frågor' })
    expect(within(nav).getByRole('button', { name: 'Fråga 2' })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(within(nav).getByRole('button', { name: 'Fråga 1' }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenLastCalledWith('demo', 'q1', 'B', undefined))
  })

  it('kan inte visa en fråga som saknar rätt svar', () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review' } })
    act(() => pushCorrect({ q1: 'B' }))
    expect(screen.getByRole('button', { name: 'Fråga 2, saknar rätt svar' })).toBeDisabled()
  })

  it('efter sista frågan pekar den vidare', () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q3' } })
    expect(screen.getByText(/Sista frågan är rättad/)).toBeInTheDocument()
  })

  it('en ny låt börjar spela av sig själv, 30 sekunder in med fade-in', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } })
    fireEvent.click(screen.getByRole('button', { name: /Nästa fråga/ }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's2' })
    expect(mockedSpotify.startSong.mock.calls[0]![1]).toEqual({ positionMs: 30_000, fadeInMs: 1_500 })
  })

  it('nästa fråga på samma låt startar inte om låten', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } })
    fireEvent.click(screen.getByRole('button', { name: /Nästa fråga/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenCalledWith('demo', 'q2', 'A', undefined))
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('första frågan i rättningen startar låten', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review' } })
    fireEvent.click(screen.getByRole('button', { name: /Börja med fråga 1/ }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's1' })
  })

  it('Spela låten igen spelar frågans låt', async () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q2' } })
    expect(screen.getByText('Spelar från 0:30')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låten igen' }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's1' })
    expect(mockedSpotify.startSong.mock.calls[0]![1]).toEqual({ positionMs: 30_000, fadeInMs: 1_500 })
  })
})

describe('Rättning av årtalsfrågor hos admin', () => {
  const yearConfig: EventConfig = {
    ...config,
    questions: {
      q1: config.questions!.q1!,
      y1: { songId: 's1', order: 2, text: 'Vilket år kom låten?', answerType: 'year', options: { min: 1980, max: 1990 } },
      q3: config.questions!.q3!,
      y2: { songId: 's2', order: 4, text: 'Vilket år spelades den in?', answerType: 'year', options: { min: 1950, max: 2000 } },
    },
  }

  function renderYear(live: LiveState) {
    mocked.subscribeCorrect.mockImplementation((_e, callback) => {
      callback({ q1: 'B', y1: 1984, q3: 'C', y2: 1957 })
      return () => {}
    })
    return render(<ReviewPanel eventId="demo" config={yearConfig} live={live} guests={guests} disabled={false} save={save} />)
  }

  it('visar rätt år, fördelningen och hur många som fick poäng', () => {
    renderYear({ stage: 'wrapup', wrapup: { step: 'review', qId: 'y1' } })
    act(() => pushAnswers({ u1: { choice: 1984, at: 1 }, u2: { choice: 1982, at: 2 }, u3: { choice: 1989, at: 3 } }))
    expect(screen.getByText('2 av 3 fick poäng')).toBeInTheDocument()
    expect(screen.getByText('Rätt år:')).toHaveTextContent('Rätt år: 1984')
    const bars = screen.getByRole('list', { name: 'Svar per år' })
    expect(within(bars).getByLabelText('1984: 1 svar')).toHaveClass('year-answers__bar--d0')
    expect(within(bars).getByLabelText('1982: 1 svar')).toHaveClass('year-answers__bar--d2')
    expect(screen.getByText('Exakt rätt').closest('.year-answers__tile')).toHaveTextContent('1 gäst')
    // (0 + 2 + 5) / 3 = 2,33…
    expect(screen.getByText('Gästerna i snitt').closest('.year-answers__tile')).toHaveTextContent('2,3 år ifrån')
    expect(screen.queryByRole('list', { name: 'Svarsfördelning' })).not.toBeInTheDocument()
  })

  it('går igenom årtalsfrågorna i ordning med de vanliga frågorna', async () => {
    renderYear({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } })
    fireEvent.click(screen.getByRole('button', { name: /Nästa fråga/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenLastCalledWith('demo', 'y1', 1984, undefined))
    cleanup()
    renderYear({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q3' } })
    fireEvent.click(screen.getByRole('button', { name: /Nästa fråga/ }))
    await waitFor(() => expect(mocked.showReview).toHaveBeenLastCalledWith('demo', 'y2', 1957, undefined))
    const nav = screen.getByRole('navigation', { name: 'Alla frågor' })
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['1', '2', '3', '4'])
    expect(within(nav).getByRole('button', { name: 'Fråga 2' })).toBeEnabled()
  })
})

describe('Röd tråd i rättningen (#177)', () => {
  it('utan tråd visas inget medley', () => {
    renderPanel({ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } })
    expect(screen.queryByRole('region', { name: 'Trådmedley' })).toBeNull()
  })

  it('med tråd finns medleyt med Pausa, Nästa låt och Spela medleyt igen', async () => {
    const withThread: EventConfig = { ...config, player: { mode: 'sonos' }, thread: { songIds: { s1: true, s2: true }, durationMs: 120_000, medleyMs: 10_000 } }
    render(<ReviewPanel eventId="medley-review" config={withThread} live={{ stage: 'wrapup', wrapup: { step: 'review', qId: 'q1' } }} guests={guests} disabled={false} save={save} />)
    const medley = screen.getByRole('region', { name: 'Trådmedley' })
    // Medleyt ligger under Föregående och Nästa fråga.
    const nextButton = screen.getByRole('button', { name: /Nästa fråga/ })
    expect(nextButton.compareDocumentPosition(medley) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(medley).getByRole('button', { name: 'Pausa' })).toBeDisabled()
    expect(within(medley).getByRole('button', { name: 'Nästa låt' })).toBeDisabled()
    fireEvent.click(within(medley).getByRole('button', { name: 'Spela medleyt igen' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('medley-review', expect.objectContaining({ action: 'play', songId: 's1', startMs: 30_000 })))
    await waitFor(() => expect(within(medley).getByRole('button', { name: 'Pausa' })).toBeEnabled())
    fireEvent.click(within(medley).getByRole('button', { name: 'Pausa' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenLastCalledWith('medley-review', expect.objectContaining({ action: 'pause', songId: 's1' })))
    await act(() => stopMedley('medley-review'))
  })
})
