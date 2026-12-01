import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import * as medley from '../medley'
import type { EventConfig, Guest, LiveState, ThreadAnswer } from '../types'
import { QuizPanel } from './QuizPanel'

vi.mock('../data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  openQuestion: vi.fn(),
  playSong: vi.fn(),
  closeQuestion: vi.fn(),
  setQuizIdle: vi.fn(),
  setAnsweredCount: vi.fn(() => Promise.resolve()),
  subscribeAnswers: vi.fn(() => () => {}),
  subscribeAssets: vi.fn(() => () => {}),
  subscribeCorrect: vi.fn(() => () => {}),
  subscribeServerTimeOffset: vi.fn(),
  openThreadQuestion: vi.fn(),
  setThreadDuration: vi.fn(),
  closeThreadQuestion: vi.fn(),
  subscribeThreadAnswers: vi.fn(),
}))

vi.mock('../medley', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../medley')>()),
  startMedley: vi.fn(() => null),
}))

const mocked = vi.mocked(data)
const mockedMedley = vi.mocked(medley)

const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const config: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: {
    s1: { order: 1, spotifyUri: TRACK, title: 'Blue Christmas', startMs: 0, secondsPerQuestion: 30 },
    s2: { order: 2, spotifyUri: TRACK, title: 'White Christmas', startMs: 0, secondsPerQuestion: 20 },
  },
  questions: {
    q1: { songId: 's1', order: 1, text: 'Vem sjunger?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
    q2: { songId: 's2', order: 2, text: 'Vilket år?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
  },
}
const threadConfig: EventConfig = { ...config, thread: { songIds: { s1: true, s2: true }, durationMs: 120_000, medleyMs: 10_000 } }
const guest = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'k', joinedAt: 1 })
const guests = { u1: guest('Anna'), u2: guest('Bo'), u3: guest('Cia'), u4: guest('Dan') }

const save = vi.fn(async (write: () => Promise<void>) => {
  await write()
  return true
})

const lastClosed: LiveState = { stage: 'evening', quiz: { state: 'closed', songId: 's2', qId: 'q2', openedAt: 1, durationMs: 20_000 } }
/** Öppnad vid servertid 95 000 med 120 s. Mobilens klocka står på 100 000 och servern ligger 5 s före, så 110 s är kvar. */
const threadOpen = (extra: Partial<NonNullable<LiveState['thread']>> = {}): LiveState => ({
  ...lastClosed,
  thread: { state: 'open', openedAt: 95_000, durationMs: 120_000, played: 2, ...extra },
})

function renderPanel(live: LiveState, cfg: EventConfig = threadConfig) {
  return render(<QuizPanel eventId="demo" config={cfg} live={live} guests={guests} disabled={false} save={save} />)
}

let pushAnswers: (answers: Record<string, ThreadAnswer>) => void

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(100_000)
  mocked.openThreadQuestion.mockResolvedValue()
  mocked.setThreadDuration.mockResolvedValue()
  mocked.closeThreadQuestion.mockResolvedValue()
  mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
    callback(5_000)
    return () => {}
  })
  mocked.subscribeThreadAnswers.mockImplementation((_e, callback) => {
    pushAnswers = callback
    callback({})
    return () => {}
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Visa Röd tråd-frågan i kontrollpanelen', () => {
  it('utan tråd: sista frågan stängd ser ut som förut, ingen trådknapp', () => {
    renderPanel(lastClosed, config)
    expect(screen.getByRole('button', { name: 'Alla frågor klara – starta rättningen när ni vill' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Visa Röd tråd-frågan' })).not.toBeInTheDocument()
  })

  it('med tråd: knappen visas inte före sista frågan', () => {
    renderPanel({ stage: 'evening', quiz: { state: 'closed', songId: 's1', qId: 'q1', openedAt: 1, durationMs: 30_000 } })
    expect(screen.queryByRole('button', { name: 'Visa Röd tråd-frågan' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spela låt 2' })).toBeInTheDocument()
  })

  it('med tråd: knappen visas när sista frågan är stängd, och öppnar frågan och startar medleyt', async () => {
    renderPanel({ ...lastClosed, thread: { played: 2 } })
    fireEvent.click(screen.getByRole('button', { name: 'Visa Röd tråd-frågan' }))
    await waitFor(() => expect(mocked.openThreadQuestion).toHaveBeenCalledWith('demo', 120_000, 2))
    expect(mockedMedley.startMedley).toHaveBeenCalledWith('demo', threadConfig)
    expect(mocked.openThreadQuestion.mock.invocationCallOrder[0]!).toBeLessThan(mockedMedley.startMedley.mock.invocationCallOrder[0]!)
  })

  it('played saknas räknas som 0', async () => {
    renderPanel(lastClosed)
    fireEvent.click(screen.getByRole('button', { name: 'Visa Röd tråd-frågan' }))
    await waitFor(() => expect(mocked.openThreadQuestion).toHaveBeenCalledWith('demo', 120_000, 0))
  })

  it('medleyt startas inte om skrivningen misslyckas', async () => {
    mocked.openThreadQuestion.mockRejectedValue(new Error('nekad'))
    const failing = vi.fn(async (write: () => Promise<void>) => {
      await write().catch(() => {})
      return false
    })
    render(<QuizPanel eventId="demo" config={threadConfig} live={lastClosed} guests={guests} disabled={false} save={failing} />)
    fireEvent.click(screen.getByRole('button', { name: 'Visa Röd tråd-frågan' }))
    await waitFor(() => expect(mocked.openThreadQuestion).toHaveBeenCalled())
    expect(mockedMedley.startMedley).not.toHaveBeenCalled()
  })

  it('stängd tråd-fråga: ingen trådknapp och ingen pågående vy (rättningen tar över)', () => {
    renderPanel({ ...lastClosed, thread: { state: 'closed', openedAt: 95_000, durationMs: 120_000 } })
    expect(screen.queryByRole('button', { name: 'Visa Röd tråd-frågan' })).not.toBeInTheDocument()
    expect(screen.queryByText('Röd tråd-frågan är öppen')).not.toBeInTheDocument()
  })
})

describe('Tråd-frågan pågår', () => {
  it('nedräkning mot serverns tid och medleyt', () => {
    renderPanel(threadOpen())
    expect(screen.getByRole('heading', { name: 'Röd tråd-frågan är öppen' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('1:50')
    expect(screen.getByRole('timer')).toHaveTextContent('kvar av 2:00')
    expect(screen.getByText('Kontrollpanel · Quiz klart · 2 av 2 frågor')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Trådmedley' })).toBeInTheDocument()
  })

  it('+30 s ökar durationMs', async () => {
    renderPanel(threadOpen())
    fireEvent.click(screen.getByRole('button', { name: '+30 s' }))
    await waitFor(() => expect(mocked.setThreadDuration).toHaveBeenCalledWith('demo', 150_000))
  })

  it('Stäng och rätta tråden sätter state = closed', async () => {
    renderPanel(threadOpen())
    fireEvent.click(screen.getByRole('button', { name: 'Stäng och rätta tråden' }))
    await waitFor(() => expect(mocked.closeThreadQuestion).toHaveBeenCalledWith('demo'))
  })

  it('räknar låsta, skrivna och utan svar', () => {
    renderPanel(threadOpen())
    act(() =>
      pushAnswers({
        u1: { text: 'Färger', at: 1, locked: true, playedAtLock: 1 },
        u2: { text: 'Jul', at: 1 },
        u3: { text: '', at: 1 },
      }),
    )
    const stats = within(screen.getByRole('list', { name: 'Svar på tråd-frågan' }))
    expect(stats.getByText('låste tidigt').previousSibling).toHaveTextContent('1')
    expect(stats.getByText('har skrivit nu').previousSibling).toHaveTextContent('1')
    expect(stats.getByText('inget svar än').previousSibling).toHaveTextContent('2')
  })

  it('stängs av sig själv när tiden är ute, en gång', async () => {
    renderPanel(threadOpen({ durationMs: 6_000 }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })
    expect(mocked.closeThreadQuestion).toHaveBeenCalledTimes(1)
    expect(mocked.closeThreadQuestion).toHaveBeenCalledWith('demo')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(mocked.closeThreadQuestion).toHaveBeenCalledTimes(1)
  })
})
