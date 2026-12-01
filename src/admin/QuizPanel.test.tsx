import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import * as spotify from '../spotify'
import type { Answer, EventConfig, Guest, LiveState } from '../types'
import { QuizPanel } from './QuizPanel'

vi.mock('../data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  openQuestion: vi.fn(),
  playSong: vi.fn(),
  closeQuestion: vi.fn(),
  setQuizIdle: vi.fn(),
  setAnsweredCount: vi.fn(),
  subscribeAnswers: vi.fn(),
  subscribeAssets: vi.fn(),
  subscribeCorrect: vi.fn(),
  subscribeServerTimeOffset: vi.fn(),
}))

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  startSong: vi.fn(),
  replaySong: vi.fn(),
  pause: vi.fn(),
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

let pushAnswers: (answers: Record<string, Answer>) => void
const save = vi.fn(async (write: () => Promise<void>) => {
  await write()
  return true
})

function renderPanel(live: LiveState) {
  return render(<QuizPanel eventId="demo" config={config} live={live} guests={guests} disabled={false} save={save} />)
}

/** En öppen fråga, öppnad vid servertid 95 000. Mobilens klocka står på 100 000 och servern ligger 5 s före. */
const open = (qId: string, extra: Partial<LiveState> = {}): LiveState => ({
  stage: 'evening',
  quiz: { state: 'open', songId: qId === 'q3' ? 's2' : 's1', qId, openedAt: 95_000, durationMs: qId === 'q3' ? 20_000 : 30_000 },
  ...extra,
})

const primary = () => screen.getByRole('button', { name: /^(Spela låt \d|Visa fråga|Fråga \d|Alla frågor)/ })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(100_000)
  mocked.openQuestion.mockResolvedValue()
  mocked.playSong.mockResolvedValue()
  mocked.closeQuestion.mockResolvedValue()
  mocked.setQuizIdle.mockResolvedValue()
  mocked.setAnsweredCount.mockResolvedValue()
  mocked.subscribeAnswers.mockImplementation((_e, _q, callback) => {
    pushAnswers = callback
    callback({})
    return () => {}
  })
  mocked.subscribeAssets.mockImplementation((_e, callback) => {
    callback({})
    return () => {}
  })
  mocked.subscribeCorrect.mockImplementation((_e, callback) => {
    callback({ q1: 'B', q2: 'A', q3: 'C' })
    return () => {}
  })
  mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
    callback(5_000)
    return () => {}
  })
  mockedSpotify.startSong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
  mockedSpotify.replaySong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Musikquizet hos admin: Spela låt, sedan Visa fråga', () => {
  it('idle: Spela låt 1 startar låten utan fråga och utan tid', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'idle' } })
    expect(screen.getByText('Låt 1 · fråga 1 av 2')).toBeInTheDocument()
    expect(screen.getByText('Last Christmas – Wham!')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Svar' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    expect(mocked.playSong).toHaveBeenCalledWith('demo', 's1', 'q1', expect.objectContaining({ id: 'r1', action: 'play', songId: 's1', startMs: 30_000 }))
    expect(mocked.openQuestion).not.toHaveBeenCalled()
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's1', startMs: 30_000 })
  })

  it('playing: Visa fråga 1 startar tiden, och låten startas inte igen', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })
    // Bara position och fråga: inga förklarande texter medan quizet är igång.
    expect(screen.getByText('Låt 1 · fråga 1 av 2')).toBeInTheDocument()
    expect(screen.queryByText(/Visas när du trycker/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Gästerna ser/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Totalt fråga/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Visa fråga 1' }))
    await waitFor(() => expect(mocked.openQuestion).toHaveBeenCalledWith('demo', 'q1', 's1', 30_000))
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('open: knappen är avstängd och visar sekunderna kvar mot serverns tid', () => {
    renderPanel(open('q1'))
    expect(primary()).toBeDisabled()
    expect(primary()).toHaveTextContent('Fråga 1 är öppen · 20 s kvar')
    expect(screen.getByText('Låt 1 · fråga 1 av 2')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vilket år släpptes låten?' })).toBeInTheDocument()
    act(() => pushAnswers({ u1: { choice: 'B', at: 96_000 }, u3: { choice: 'A', at: 97_000 } }))
    expect(screen.getByText(/Svar: 2 \/ 3/)).toBeInTheDocument()
    const answers = within(screen.getByRole('list', { name: 'Svar' })).getAllByRole('listitem')
    expect(answers.map((a) => a.textContent)).toEqual(['A · 1 svar1984', 'B · 1 svar1994', 'C · 0 svar2003', 'D · 0 svar2011'])
    expect(within(screen.getByRole('region', { name: 'Väntar på svar' })).getByText('Bo')).toBeInTheDocument()
  })

  it('stänger frågan när tiden är ute, en gång', async () => {
    renderPanel(open('q1'))
    act(() => vi.advanceTimersByTime(21_000))
    await waitFor(() => expect(mocked.closeQuestion).toHaveBeenCalledWith('demo'))
    act(() => vi.advanceTimersByTime(2_000))
    expect(mocked.closeQuestion).toHaveBeenCalledTimes(1)
  })

  it('Stäng frågan nu stänger direkt', async () => {
    renderPanel(open('q1'))
    fireEvent.click(screen.getByRole('button', { name: 'Stäng frågan nu' }))
    await waitFor(() => expect(mocked.closeQuestion).toHaveBeenCalledWith('demo'))
  })

  it('closed: nästa fråga på samma låt visas direkt, utan att låten startas om', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'closed', songId: 's1', qId: 'q1', openedAt: 60_000, durationMs: 30_000 } })
    fireEvent.click(screen.getByRole('button', { name: 'Visa fråga 2 · samma låt' }))
    await waitFor(() => expect(mocked.openQuestion).toHaveBeenCalledWith('demo', 'q2', 's1', 30_000))
    expect(mocked.playSong).not.toHaveBeenCalled()
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('closed på sista frågan till en låt: Spela låt 2', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'closed', songId: 's1', qId: 'q2', openedAt: 60_000, durationMs: 30_000 } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 2' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalledWith('demo', 's2', 'q3', expect.objectContaining({ action: 'play', songId: 's2' })))
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's2' })
  })

  it('efter sista frågan är quizet klart', () => {
    renderPanel({ stage: 'evening', quiz: { state: 'closed', songId: 's2', qId: 'q3', openedAt: 60_000, durationMs: 20_000 } })
    expect(primary()).toBeDisabled()
    expect(primary()).toHaveTextContent('Alla frågor klara – starta rättningen när ni vill')
  })

  it('Pausa låten stannar och fortsätter med samma låt sedan', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pausa låten' }))
    await waitFor(() => expect(mocked.setQuizIdle).toHaveBeenCalledWith('demo', 'q1'))
  })

  it('Hoppa över låten går till första frågan på nästa låt', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'idle', qId: 'q1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hoppa över låten' }))
    await waitFor(() => expect(mocked.setQuizIdle).toHaveBeenCalledWith('demo', 'q3'))
  })

  it('idle med qId fortsätter där quizet pausades', () => {
    renderPanel({ stage: 'evening', quiz: { state: 'idle', qId: 'q3' } })
    expect(screen.getByRole('button', { name: 'Spela låt 2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hoppa över låten' })).not.toBeInTheDocument()
  })

  it('visar rätt svar först när admin ber om det', () => {
    renderPanel(open('q1'))
    expect(screen.queryByText(/· rätt ·/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Visa rätt svar' }))
    expect(screen.getByText('B · rätt · 0 svar')).toBeInTheDocument()
  })

  it('visar vad som spelar, eller instruktionen i reservläget', async () => {
    mockedSpotify.startSong.mockImplementation(async (cue) => ({
      kind: 'manual',
      cue,
      instruction: 'Starta låt 2 – Jingle Bells från 0:00',
      reason: 'Ingen Spotify-enhet vald.',
    }))
    const { rerender } = renderPanel({ stage: 'evening', quiz: { state: 'idle', qId: 'q3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 2' }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    rerender(
      <QuizPanel
        eventId="demo"
        config={config}
        live={{ stage: 'evening', quiz: { state: 'playing', songId: 's2', qId: 'q3' } }}
        guests={guests}
        disabled={false}
        save={save}
      />,
    )
    expect(await screen.findByText('Starta låt 2 – Jingle Bells från 0:00')).toBeInTheDocument()
    expect(screen.getByText('Spotify: Ingen Spotify-enhet vald.')).toBeInTheDocument()
  })

  it('Härnäst visar bara resten av frågorna om samma låt', () => {
    renderPanel(open('q1'))
    const items = within(screen.getByRole('region', { name: 'Härnäst' })).getAllByRole('listitem')
    expect(items.map((i) => i.textContent)).toEqual(['Låt 1 · fråga 2 av 2Vem sjunger?'])
  })

  it('Härnäst: sista frågan om en låt säger det, och på sista låten syns att quizet tar slut', () => {
    renderPanel(open('q2'))
    const next = screen.getByRole('region', { name: 'Härnäst' })
    expect(within(next).queryAllByRole('listitem')).toHaveLength(0)
    expect(within(next).getByText('Inga fler frågor om den här låten. Nästa fråga kommer med en ny låt.')).toBeInTheDocument()
    cleanup()
    renderPanel(open('q3'))
    const last = within(screen.getByRole('region', { name: 'Härnäst' })).getAllByRole('listitem')
    expect(last.map((i) => i.textContent)).toEqual(['Slut på quizet'])
  })

  it('skriver antalet svar till live/answered åt gästerna, men inte vilka svar', () => {
    renderPanel(open('q1'))
    expect(mocked.setAnsweredCount).toHaveBeenLastCalledWith('demo', { qId: 'q1', count: 0, total: 3 })
    act(() => pushAnswers({ u1: { choice: 'B', at: 96_000 }, u2: { choice: 'C', at: 97_000 } }))
    expect(mocked.setAnsweredCount).toHaveBeenLastCalledWith('demo', { qId: 'q1', count: 2, total: 3 })
  })

  it('skriver inte om live/answered när det redan stämmer, och inget medan låten bara spelar', () => {
    renderPanel(open('q1', { answered: { qId: 'q1', count: 0, total: 3 } }))
    expect(mocked.setAnsweredCount).not.toHaveBeenCalled()
    cleanup()
    renderPanel({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })
    expect(mocked.setAnsweredCount).not.toHaveBeenCalled()
  })

  it('Spela igen startar om låten från början', async () => {
    renderPanel(open('q2'))
    fireEvent.click(screen.getByRole('button', { name: 'Spela igen' }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalled())
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's1' })
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', expect.objectContaining({ action: 'play', songId: 's1' }))
    await waitFor(() => expect(document.querySelector('.quiz-playback__text')).toHaveTextContent('Spelar · Last Christmas – Wham!'))
  })
})

describe('Årtalsfråga hos admin medan den är öppen', () => {
  const yearConfig: EventConfig = {
    ...config,
    questions: {
      y1: { songId: 's1', order: 1, text: 'Vilket år kom låten?', answerType: 'year', options: { min: 1980, max: 1990 } },
    },
  }

  function renderYear() {
    mocked.subscribeCorrect.mockImplementation((_e, callback) => {
      callback({ y1: 1984 })
      return () => {}
    })
    return render(
      <QuizPanel
        eventId="demo"
        config={yearConfig}
        live={{ stage: 'evening', quiz: { state: 'open', songId: 's1', qId: 'y1', openedAt: 95_000, durationMs: 30_000 } }}
        guests={guests}
        disabled={false}
        save={save}
      />,
    )
  }

  const tile = (name: string) => screen.getByText(name).closest('.year-answers__tile')

  it('visar en stapel per år som uppdateras när svaren kommer', () => {
    renderYear()
    const bars = screen.getByRole('list', { name: 'Svar per år' })
    expect(within(bars).getAllByRole('listitem')).toHaveLength(11)
    expect(within(bars).getByLabelText('1984: 0 svar')).toBeInTheDocument()
    act(() => pushAnswers({ u1: { choice: 1984, at: 96_000 }, u2: { choice: 1984, at: 97_000 }, u3: { choice: 1987, at: 97_000 } }))
    expect(within(bars).getByLabelText('1984: 2 svar')).toHaveTextContent('2')
    expect(within(bars).getByLabelText('1987: 1 svar')).toBeInTheDocument()
    expect(screen.getByText(/Svar: 3 \/ 3/)).toBeInTheDocument()
    expect(mocked.setAnsweredCount).toHaveBeenLastCalledWith('demo', { qId: 'y1', count: 3, total: 3 })
  })

  it('markerar rätt år och ±1/±2 i guldnyanser', () => {
    renderYear()
    const bars = screen.getByRole('list', { name: 'Svar per år' })
    expect(within(bars).getByLabelText('1984: 0 svar')).toHaveClass('year-answers__bar--d0')
    expect(within(bars).getByLabelText('1983: 0 svar')).toHaveClass('year-answers__bar--d1')
    expect(within(bars).getByLabelText('1986: 0 svar')).toHaveClass('year-answers__bar--d2')
    expect(within(bars).getByLabelText('1987: 0 svar')).toHaveClass('year-answers__bar')
    expect(within(bars).getByLabelText('1987: 0 svar')).not.toHaveClass('year-answers__bar--d2')
    // Inga A–D-svar och ingen knapp för att visa rätt svar.
    expect(screen.queryByRole('list', { name: 'Svar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Visa rätt svar' })).not.toBeInTheDocument()
  })

  it('rutorna: exakt rätt, får poäng och snittgissning', () => {
    renderYear()
    act(() => pushAnswers({ u1: { choice: 1984, at: 96_000 }, u2: { choice: 1986, at: 97_000 }, u3: { choice: 1990, at: 97_000 } }))
    expect(tile('Exakt rätt')).toHaveTextContent('Exakt rätt1 gäst')
    expect(tile('Får poäng (±2 år)')).toHaveTextContent('2 gäster')
    expect(tile('Snittgissning')).toHaveTextContent('1987')
  })
})

describe('Musikquizet i Sonos-läget (#148)', () => {
  const sonosConfig: EventConfig = { ...config, player: { mode: 'sonos', sonosRoom: 'Tv-rum', volume: 20 } }
  const renderSonos = (live: LiveState) =>
    render(<QuizPanel eventId="demo" config={sonosConfig} live={live} guests={guests} disabled={false} save={save} />)

  it('Spela låt skriver live/quiz och kommandot i samma update, och Spotify rörs inte', async () => {
    renderSonos({ stage: 'evening', quiz: { state: 'idle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() =>
      expect(mocked.playSong).toHaveBeenCalledWith('demo', 's1', 'q1', expect.objectContaining({ id: 'r1', action: 'play', songId: 's1', startMs: 30_000 })),
    )
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('visar att kommandot väntar på Sonos, och bryggans fel när det kommer', async () => {
    const { rerender } = renderSonos({ stage: 'evening', quiz: { state: 'idle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    const request = { id: 'r1', action: 'play' as const, songId: 's1', at: 1 }
    const playing: LiveState = { stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' }, player: { request } }
    rerender(<QuizPanel eventId="demo" config={sonosConfig} live={playing} guests={guests} disabled={false} save={save} />)
    await waitFor(() => expect(document.querySelector('.quiz-playback__text')).toHaveTextContent('Skickat till Sonos · Last Christmas'))
    const failed: LiveState = { ...playing, player: { request, status: { state: 'error', requestId: 'r1', error: 'Hittar inget Sonos-rum som heter Tv-rum.' } } }
    rerender(<QuizPanel eventId="demo" config={sonosConfig} live={failed} guests={guests} disabled={false} save={save} />)
    expect(document.querySelector('.quiz-playback__text')).toHaveTextContent('Sonos: Hittar inget Sonos-rum som heter Tv-rum.')
    const ok: LiveState = { ...playing, player: { request, status: { state: 'playing', songId: 's1', requestId: 'r1' } } }
    rerender(<QuizPanel eventId="demo" config={sonosConfig} live={ok} guests={guests} disabled={false} save={save} />)
    expect(document.querySelector('.quiz-playback__text')).toHaveTextContent('Spelar · Last Christmas')
  })

  it('Pausa skickar pause till bryggan', async () => {
    renderSonos({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pausa låten' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r1', action: 'pause', songId: 's1' }))
    expect(mockedSpotify.pause).not.toHaveBeenCalled()
  })
})

describe('Spela vidare efter Pausa låten (#167)', () => {
  it('en pausad låt: huvudknappen spelar vidare i stället för att börja om', async () => {
    const sonosConfig: EventConfig = { ...config, player: { mode: 'sonos', sonosRoom: 'Tv-rum' } }
    const request = { id: 'r0', action: 'pause' as const, songId: 's1', at: 1 }
    const live: LiveState = {
      stage: 'evening',
      quiz: { state: 'idle', qId: 'q1' },
      player: { request, status: { state: 'paused', songId: 's1', requestId: 'r0' } },
    }
    render(<QuizPanel eventId="demo" config={sonosConfig} live={live} guests={guests} disabled={false} save={save} />)
    fireEvent.click(screen.getByRole('button', { name: 'Spela vidare · låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalledWith('demo', 's1', 'q1', { id: 'r1', action: 'resume', songId: 's1' }))
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })
})

describe('Röd tråd: Spela låt skriver live/thread/played (#174)', () => {
  // Tre låtar, där s1 och s3 ingår i tråden. Frågan q4 gäller s3.
  const threadConfig: EventConfig = {
    ...config,
    songs: { ...config.songs, s3: { order: 3, spotifyUri: TRACK, title: 'Red Red Wine', startMs: 0, secondsPerQuestion: 20 } },
    questions: { ...config.questions, q4: { songId: 's3', order: 4, text: 'Vem sjunger?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } } },
    thread: { songIds: { s1: true, s3: true }, durationMs: 120_000, medleyMs: 10_000 },
  }
  const renderThread = (live: LiveState, cfg: EventConfig = threadConfig) =>
    render(<QuizPanel eventId="demo" config={cfg} live={live} guests={guests} disabled={false} save={save} />)
  const lastPlay = () => mocked.playSong.mock.calls.at(-1)!

  it('utan tråd: playSong får inget femte argument, och ingen etikett visas', async () => {
    renderPanel({ stage: 'evening', quiz: { state: 'idle' } })
    expect(screen.queryByText(/Röd tråd/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()).toHaveLength(4)
  })

  it('i ordning: första trådlåten ger 1, nästa ger 2', async () => {
    renderThread({ stage: 'evening', quiz: { state: 'idle' } })
    expect(screen.getByText('Röd tråd 1/2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()).toEqual(['demo', 's1', 'q1', expect.objectContaining({ action: 'play', songId: 's1' }), 1])
    cleanup()
    mocked.playSong.mockClear()
    renderThread({ stage: 'evening', quiz: { state: 'idle', qId: 'q4' }, thread: { played: 1 } })
    expect(screen.getByText('Röd tråd 2/2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 3' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()).toEqual(['demo', 's3', 'q4', expect.objectContaining({ songId: 's3' }), 2])
  })

  it('en låt utanför tråden skriver inget played', async () => {
    renderThread({ stage: 'evening', quiz: { state: 'idle', qId: 'q3' }, thread: { played: 1 } })
    expect(screen.queryByText(/Röd tråd/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 2' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()).toHaveLength(4)
  })

  it('överhoppad trådlåt: den senare trådlåten räknar med den hoppade', async () => {
    renderThread({ stage: 'evening', quiz: { state: 'idle', qId: 'q4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 3' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()[4]).toBe(2)
  })

  it('omspelning av en tidigare trådlåt sänker inte played', async () => {
    renderThread({ stage: 'evening', quiz: { state: 'idle', qId: 'q1' }, thread: { played: 2 } })
    fireEvent.click(screen.getByRole('button', { name: 'Spela låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()[4]).toBe(2)
  })

  it('Spela vidare på en pausad trådlåt sänker inte heller played', async () => {
    const request = { id: 'r0', action: 'pause' as const, songId: 's1', at: 1 }
    renderThread(
      {
        stage: 'evening',
        quiz: { state: 'idle', qId: 'q1' },
        player: { request, status: { state: 'paused', songId: 's1', requestId: 'r0' } },
        thread: { played: 2 },
      },
      { ...threadConfig, player: { mode: 'sonos', sonosRoom: 'Tv-rum' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Spela vidare · låt 1' }))
    await waitFor(() => expect(mocked.playSong).toHaveBeenCalled())
    expect(lastPlay()).toEqual(['demo', 's1', 'q1', { id: 'r1', action: 'resume', songId: 's1' }, 2])
  })
})
