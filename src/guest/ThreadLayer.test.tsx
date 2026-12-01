import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, LiveState, ThreadAnswer } from '../types'
import { THREAD_DRAFT_DELAY_MS, useThreadLayer } from './ThreadLayer'

vi.mock('../data', () => ({
  subscribeServerTimeOffset: vi.fn(),
  subscribeOwnThreadAnswer: vi.fn(),
  saveThreadDraft: vi.fn(),
}))

const mocked = vi.mocked(data)

const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const song = (order: number, title: string) => ({ order, spotifyUri: TRACK, title, startMs: 0, secondsPerQuestion: 30 })
const config: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: { s1: song(1, 'A'), s2: song(2, 'B'), s3: song(3, 'C'), s4: song(4, 'D'), s5: song(5, 'E') },
  thread: { songIds: { s2: true, s4: true, s5: true }, durationMs: 120_000, medleyMs: 10_000 },
}

/** Öppnad vid servertid 95 000 med 120 s; mobilen står på 100 000 och servern ligger 5 s före. */
const live = (thread: LiveState['thread'], stage: LiveState['stage'] = 'evening'): LiveState => ({ stage, thread })
const open = live({ state: 'open', openedAt: 95_000, durationMs: 120_000, played: 1 })

function Harness({ live: state, cfg = config }: { live: LiveState | null; cfg?: EventConfig | null }) {
  const thread = useThreadLayer({ eventId: 'demo', uid: 'u1', config: cfg, live: state })
  return (
    <>
      <span data-testid="open">{String(thread.open)}</span>
      {thread.layer}
    </>
  )
}

let pushOwn: (answer: ThreadAnswer | null) => void

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(100_000)
  mocked.saveThreadDraft.mockResolvedValue()
  mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
    callback(5_000)
    return () => {}
  })
  mocked.subscribeOwnThreadAnswer.mockImplementation((_e, _u, callback) => {
    pushOwn = callback
    callback({ text: 'En färg i varje titel', at: 1 })
    return () => {}
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Röd tråd-frågan hos gästen', () => {
  it('visas inte förrän live/thread/state är open', () => {
    render(<Harness live={live({ played: 2 })} />)
    expect(screen.getByTestId('open')).toHaveTextContent('false')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('visas inte utan tråd i config, även om live säger open', () => {
    const { thread: _thread, ...noThread } = config
    render(<Harness live={open} cfg={noThread} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('öppen: lager med frågan, trådlåtarnas nummer och förifyllt utkast', () => {
    render(<Harness live={open} />)
    const dialog = screen.getByRole('dialog', { name: 'Röd tråd-frågan' })
    expect(dialog).toHaveTextContent('Vad är den röda tråden?')
    expect(dialog).toHaveTextContent('Vad har låt 2, 4 och 5 gemensamt?')
    expect(dialog).toHaveTextContent('10 s från varje låt')
    // Glöggkopp-timern mot serverns tid: 110 s kvar.
    expect(screen.getByRole('img', { name: '110 sekunder kvar' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Ditt svar' })).toHaveValue('En färg i varje titel')
    expect(screen.getByRole('status')).toHaveTextContent('Sparat – du kan ändra tills tiden är ute')
  })

  it('sparar utkastet med fördröjning, bara det senaste', async () => {
    render(<Harness live={open} />)
    const field = screen.getByRole('textbox', { name: 'Ditt svar' })
    fireEvent.change(field, { target: { value: 'Färger' } })
    fireEvent.change(field, { target: { value: 'Färger i titeln' } })
    expect(mocked.saveThreadDraft).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(THREAD_DRAFT_DELAY_MS)
    })
    expect(mocked.saveThreadDraft).toHaveBeenCalledTimes(1)
    expect(mocked.saveThreadDraft).toHaveBeenCalledWith('demo', 'u1', 'Färger i titeln')
    // Ett eko från databasen skriver inte över det gästen skriver.
    act(() => pushOwn({ text: 'Färger', at: 2 }))
    expect(field).toHaveValue('Färger i titeln')
  })

  it('tomt fält: utan svar blir det 0 p', () => {
    mocked.subscribeOwnThreadAnswer.mockImplementation((_e, _u, callback) => {
      callback(null)
      return () => {}
    })
    render(<Harness live={open} />)
    expect(screen.getByRole('textbox', { name: 'Ditt svar' })).toHaveValue('')
    expect(screen.getByRole('status')).toHaveTextContent('Inget svar än – utan svar blir det 0 p')
  })

  it('låst svar visas skrivskyddat, med bonusen', () => {
    mocked.subscribeOwnThreadAnswer.mockImplementation((_e, _u, callback) => {
      callback({ text: 'Färger i titeln', at: 1, locked: true, playedAtLock: 1 })
      return () => {}
    })
    render(<Harness live={open} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Du låste efter 1 trådlåt')
    expect(dialog).toHaveTextContent('”Färger i titeln”')
    expect(dialog).toHaveTextContent('Rätt ger 6 p (4 + 2 i bonus).')
    expect(mocked.saveThreadDraft).not.toHaveBeenCalled()
  })

  it('försvinner när tiden är ute, räknat mot serverns tid', async () => {
    render(<Harness live={live({ state: 'open', openedAt: 95_000, durationMs: 12_000 })} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_500)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('försvinner när admin stänger frågan', () => {
    const { rerender } = render(<Harness live={open} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    rerender(<Harness live={live({ state: 'closed', openedAt: 95_000, durationMs: 120_000 })} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
