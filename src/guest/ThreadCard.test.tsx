import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, LiveState, ThreadAnswer } from '../types'
import { ThreadCard } from './ThreadCard'

vi.mock('../data', () => ({
  subscribeOwnThreadAnswer: vi.fn(),
  saveThreadDraft: vi.fn(() => Promise.resolve()),
  lockThreadAnswer: vi.fn(() => Promise.resolve()),
  subscribeServerTimeOffset: vi.fn(() => () => {}),
}))

const mocked = vi.mocked(data)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const song = (order: number) => ({ order, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 })

const noThread: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: { s1: song(1), s2: song(2), s3: song(3), s4: song(4), s5: song(5), s6: song(6), s7: song(7) },
}
// Fem trådlåtar: låt 2, 3, 4, 5 och 6.
const config: EventConfig = {
  ...noThread,
  thread: { songIds: { s2: true, s3: true, s4: true, s5: true, s6: true }, durationMs: 120_000, medleyMs: 10_000 },
}

let emit: (answer: ThreadAnswer | null) => void = () => {}

function card(live: LiveState | null, cfg: EventConfig | null = config, answer: ThreadAnswer | null = null) {
  const view = render(<ThreadCard eventId="demo" uid="u1" config={cfg} live={live} />)
  act(() => emit(answer))
  return view
}

const region = () => screen.getByRole('region', { name: 'Röd tråd' })
const field = () => screen.getByRole('textbox', { name: 'Din gissning' })
const lockButton = () => screen.getByRole('button', { name: /^Lås ·/ })

beforeEach(() => {
  mocked.subscribeOwnThreadAnswer.mockImplementation((_e, _u, callback) => {
    emit = callback
    return () => {}
  })
  mocked.saveThreadDraft.mockResolvedValue()
  mocked.lockThreadAnswer.mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('Röd tråd-kortet', () => {
  it('visas inte utan tråd, och prenumererar då inte på något', () => {
    card({ stage: 'evening' }, noThread)
    expect(screen.queryByRole('region', { name: 'Röd tråd' })).not.toBeInTheDocument()
    expect(mocked.subscribeOwnThreadAnswer).not.toHaveBeenCalled()
  })

  it('visas bara medan kvällen pågår', () => {
    for (const stage of ['lobby', 'wrapup', 'done'] as const) {
      card({ stage })
      expect(screen.queryByRole('region', { name: 'Röd tråd' })).not.toBeInTheDocument()
      cleanup()
    }
    card({ stage: 'evening' })
    expect(region()).toBeInTheDocument()
  })

  it('visar spelade trådlåtar och låtarnas nummer i quizet', () => {
    card({ stage: 'evening', thread: { played: 2 } })
    expect(within(region()).getByText('2 av 5 spelade')).toBeInTheDocument()
    const items = within(region()).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual(['Låt 2 (spelad)', 'Låt 3 (spelad)', 'Låt 4', 'Låt 5', 'Låt 6'])
  })

  it('bonusen i knappen följer live/thread/played', () => {
    const view = card({ stage: 'evening' }, config, { text: 'färg', at: 1 })
    expect(lockButton()).toHaveTextContent('Lås · +3 p')
    for (const [played, bonus] of [[2, 3], [3, 2], [4, 1], [5, 0]] as const) {
      view.rerender(<ThreadCard eventId="demo" uid="u1" config={config} live={{ stage: 'evening', thread: { played } }} />)
      expect(lockButton()).toHaveTextContent(`Lås · +${bonus} p`)
    }
  })

  it('Lås går inte att trycka utan gissning', () => {
    card({ stage: 'evening' })
    expect(lockButton()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Ingen gissning än')
  })

  it('omladdning visar det sparade utkastet', () => {
    card({ stage: 'evening' }, config, { text: 'Färger i titeln', at: 1 })
    expect(field()).toHaveValue('Färger i titeln')
    expect(screen.getByRole('status')).toHaveTextContent('Sparat utkast')
  })

  it('omladdning visar det låsta svaret, utan fält att ändra i', () => {
    card({ stage: 'evening', thread: { played: 3 } }, config, { text: 'Färger i titeln', at: 1, locked: true, playedAtLock: 1 })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(within(region()).getByText('”Färger i titeln”')).toBeInTheDocument()
    expect(within(region()).getByText('Låst efter 1 trådlåt')).toBeInTheDocument()
    // Bonusen räknas från låsningen, inte från hur många som spelats nu.
    expect(region()).toHaveTextContent('Rätt ger 7 p')
  })
})

describe('Utkast', () => {
  beforeEach(() => vi.useFakeTimers())

  it('sparas 600 ms efter senaste tangenttryck, inte före', async () => {
    card({ stage: 'evening' })
    fireEvent.change(field(), { target: { value: 'fär' } })
    act(() => vi.advanceTimersByTime(400))
    fireEvent.change(field(), { target: { value: 'färg' } })
    act(() => vi.advanceTimersByTime(599))
    expect(mocked.saveThreadDraft).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Sparas …')
    await act(async () => vi.advanceTimersByTime(1))
    expect(mocked.saveThreadDraft).toHaveBeenCalledTimes(1)
    expect(mocked.saveThreadDraft).toHaveBeenCalledWith('demo', 'u1', 'färg')
  })

  it('sparas direkt när fältet tappar fokus, en gång', async () => {
    card({ stage: 'evening' })
    fireEvent.change(field(), { target: { value: 'covers' } })
    await act(async () => fireEvent.blur(field()))
    expect(mocked.saveThreadDraft).toHaveBeenCalledWith('demo', 'u1', 'covers')
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(mocked.saveThreadDraft).toHaveBeenCalledTimes(1)
  })

  it('sparas när kortet försvinner med ett utkast som väntar', () => {
    const view = card({ stage: 'evening' })
    fireEvent.change(field(), { target: { value: 'jul' } })
    view.unmount()
    expect(mocked.saveThreadDraft).toHaveBeenCalledWith('demo', 'u1', 'jul')
  })

  it('visar ett fel om utkastet nekas', async () => {
    mocked.saveThreadDraft.mockRejectedValue(new Error('PERMISSION_DENIED'))
    card({ stage: 'evening' })
    fireEvent.change(field(), { target: { value: 'jul' } })
    await act(async () => vi.advanceTimersByTime(600))
    expect(screen.getByRole('alert')).toHaveTextContent('Kunde inte spara gissningen')
  })
})

describe('Låsning', () => {
  it('frågar en gång till och låser med nuvarande played', async () => {
    card({ stage: 'evening', thread: { played: 3 } }, config, { text: 'Färger i titeln ', at: 1 })
    fireEvent.click(lockButton())
    expect(mocked.lockThreadAnswer).not.toHaveBeenCalled()
    expect(region()).toHaveTextContent('Du låser')
    expect(region()).toHaveTextContent('Har du rätt får du 4 + 2 p')

    fireEvent.click(screen.getByRole('button', { name: 'Vänta lite' }))
    expect(field()).toHaveValue('Färger i titeln ')

    fireEvent.click(lockButton())
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lås svaret' })))
    expect(mocked.lockThreadAnswer).toHaveBeenCalledWith('demo', 'u1', 'Färger i titeln', 3)
  })

  it('låser med 0 när inga trådlåtar har spelats', async () => {
    card({ stage: 'evening' }, config, { text: 'jul', at: 1 })
    fireEvent.click(lockButton())
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lås svaret' })))
    expect(mocked.lockThreadAnswer).toHaveBeenCalledWith('demo', 'u1', 'jul', 0)
  })

  it('visar ett fel om låsningen nekas', async () => {
    mocked.lockThreadAnswer.mockRejectedValue(new Error('PERMISSION_DENIED'))
    card({ stage: 'evening' }, config, { text: 'jul', at: 1 })
    fireEvent.click(lockButton())
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lås svaret' })))
    expect(screen.getByRole('alert')).toHaveTextContent('Kunde inte låsa svaret')
  })
})

describe('När tråd-frågan stängs', () => {
  it('blir svaret skrivskyddat när frågan är stängd eller rättad', () => {
    for (const state of ['closed', 'graded'] as const) {
      card({ stage: 'evening', thread: { played: 5, state } }, config, { text: 'jul', at: 1 })
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      expect(region()).toHaveTextContent('Tråd-frågan är stängd')
      expect(region()).toHaveTextContent('”jul”')
      cleanup()
    }
  })

  it('går att skriva medan frågan är öppen, men inte efter sluttiden i serverns tid', () => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    let setOffset: (offset: number) => void = () => {}
    mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
      setOffset = callback
      return () => {}
    })
    card({ stage: 'evening', thread: { played: 5, state: 'open', openedAt: 50_000, durationMs: 60_000 } }, config, { text: 'jul', at: 1 })
    expect(field()).toHaveValue('jul')
    // Klientens klocka säger att det är tid kvar, men servern ligger 20 s före.
    act(() => setOffset(20_000))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(region()).toHaveTextContent('Tråd-frågan är stängd')
  })

  it('stängs när tiden går ut', () => {
    vi.useFakeTimers()
    vi.setSystemTime(100_000)
    card({ stage: 'evening', thread: { played: 5, state: 'open', openedAt: 50_000, durationMs: 55_000 } }, config, { text: 'jul', at: 1 })
    expect(field()).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(6_000))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})
