import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import * as spotify from '../spotify'
import type { EventConfig, LivePlayer, LiveState } from '../types'
import { PlayerMenu, playerSummary } from './PlayerMenu'

vi.mock('../data', () => ({
  savePlayerConfig: vi.fn(() => Promise.resolve()),
  subscribeServerTimeOffset: vi.fn((callback: (offset: number) => void) => {
    callback(0)
    return () => {}
  }),
  newPlayerRequestId: vi.fn(() => 'r2'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  subscribePlayerConfig: vi.fn(() => () => {}),
  subscribeLivePlayer: vi.fn(() => () => {}),
}))

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  isLoggedIn: vi.fn(() => false),
  startSong: vi.fn(),
  pause: vi.fn(() => Promise.resolve()),
  getDevices: vi.fn(() => Promise.resolve([])),
}))

const mocked = vi.mocked(data)
const mockedSpotify = vi.mocked(spotify)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const songs: EventConfig['songs'] = {
  s1: { order: 1, spotifyUri: TRACK, title: 'Last Christmas', startMs: 0, secondsPerQuestion: 20 },
  s2: { order: 2, spotifyUri: TRACK, title: 'Jingle Bells', startMs: 45_000, secondsPerQuestion: 20 },
}
const config = (player: EventConfig['player']): EventConfig => ({ name: 'Test', joinOpen: false, songs, player })
const online = { online: true, rooms: ['Kök', 'Tv-rum'] }
const NOW = 100_000

function renderMenu(c: EventConfig, player: LivePlayer, quizSongId?: string) {
  const live: LiveState = { stage: 'evening', player, ...(quizSongId ? { quiz: { state: 'playing', songId: quizSongId, qId: 'q1' } } : {}) }
  return render(<PlayerMenu eventId="demo" config={c} live={live} />)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(NOW)
  mockedSpotify.isLoggedIn.mockReturnValue(false)
  mockedSpotify.startSong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('playerSummary: sidhuvudets text', () => {
  it('variant, rum eller enhet och status', () => {
    const request = { id: 'r1', action: 'play' as const, songId: 's2', at: 1 }
    expect(playerSummary('sonos', { sonosRoom: 'Vardagsrum' }, { bridge: online, request, status: { state: 'playing', songId: 's2', requestId: 'r1' } }, songs)).toBe(
      'Sonos · Vardagsrum · spelar låt 2',
    )
    expect(playerSummary('spotify', { spotifyDeviceName: 'MacBook' }, { request, status: { state: 'paused', requestId: 'r1' } }, songs)).toBe('Spotify · MacBook · pausad')
    expect(playerSummary('sonos', { sonosRoom: 'Kök' }, {}, songs)).toBe('Sonos · Kök · bryggan offline')
    expect(playerSummary('sonos', { sonosRoom: 'Kök' }, { bridge: online, request }, songs)).toBe('Sonos · Kök · väntar på svar')
    expect(playerSummary('spotify', {}, {}, songs)).toBe('Spotify · ingen enhet · redo')
    expect(playerSummary('manual', {}, {}, songs)).toBe('Manuellt · du startar låtarna')
  })
})

describe('uppspelningsmenyn', () => {
  it('ett tryck öppnar hela kortet Uppspelning med Pausa och Spela låten igen; Escape stänger', async () => {
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Tv-rum' }), { bridge: online }, 's2')
    fireEvent.click(screen.getByRole('button', { name: /Sonos · Tv-rum · redo/ }))
    const menu = screen.getByRole('dialog', { name: 'Uppspelning' })
    expect(within(menu).getByRole('radiogroup', { name: 'Spela via' })).toBeInTheDocument()
    expect(within(menu).getByText('Låt 2 – Jingle Bells')).toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('button', { name: 'Pausa' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r2', action: 'pause', songId: 's2' }))
    fireEvent.click(within(menu).getByRole('button', { name: 'Spela låten igen' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenLastCalledWith('demo', expect.objectContaining({ action: 'play', songId: 's2', startMs: 45_000 })))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('kvitteras inte kommandot inom 3 s: Sonos svarar inte, med Försök igen och Byt till manuellt', async () => {
    const request = { id: 'r1', action: 'play' as const, songId: 's2', startMs: 45_000, at: NOW - 1_000 }
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Tv-rum' }), { bridge: online, request }, 's2')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => vi.advanceTimersByTime(2_600))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Sonos svarar inte')
    // Spotify är inte redo (inte inloggad), så det erbjuds inte.
    expect(within(alert).queryByRole('button', { name: 'Byt till Spotify' })).not.toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: 'Försök igen' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', expect.objectContaining({ id: 'r2', action: 'play', songId: 's2', startMs: 45_000 })))
    // Knapparna är avstängda medan Försök igen pågår: vänta tills de går att trycka på igen,
    // annars ignoreras klicket när maskinen är långsam (föll i CI).
    const manual = await waitFor(() => {
      const button = within(screen.getByRole('alert')).getByRole('button', { name: 'Byt till manuellt' })
      expect(button).toBeEnabled()
      return button
    })
    fireEvent.click(manual)
    await waitFor(() => expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { mode: 'manual' }))
  })

  it('Byt till Spotify erbjuds när Spotify är redo, och spelar om låten där', async () => {
    mockedSpotify.isLoggedIn.mockReturnValue(true)
    const request = { id: 'r1', action: 'play' as const, songId: 's2', startMs: 45_000, at: NOW - 5_000 }
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Tv-rum', spotifyDeviceId: 'mac', spotifyDeviceName: 'MacBook' }), { bridge: online, request }, 's2')
    const alert = screen.getByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Byt till Spotify' }))
    await waitFor(() => expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { mode: 'spotify' }))
    await waitFor(() => expect(mockedSpotify.startSong).toHaveBeenCalledWith(expect.objectContaining({ songId: 's2' }), { positionMs: 45_000 }, 'mac'))
  })

  it('bryggans fel visas med samma val', () => {
    const request = { id: 'r1', action: 'play' as const, songId: 's1', at: NOW - 1_000 }
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Garaget' }), {
      bridge: online,
      request,
      status: { state: 'error', requestId: 'r1', error: 'Hittar inget Sonos-rum som heter Garaget.' },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Sonos: Hittar inget Sonos-rum som heter Garaget.')
  })

  it('manuellt läge och gamla kommandon ger ingen varning', async () => {
    const request = { id: 'r1', action: 'play' as const, songId: 's1', at: NOW - 10_000 }
    renderMenu(config({ mode: 'manual' }), { request })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    cleanup()
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Kök' }), { bridge: online, request: { ...request, at: NOW - 600_000 } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Pausa blir Spela vidare (#167)', () => {
  it('när låten är pausad visar menyn Spela vidare, som fortsätter låten', async () => {
    const request = { id: 'r1', action: 'pause' as const, songId: 's2', at: NOW - 1_000 }
    renderMenu(config({ mode: 'sonos', sonosRoom: 'Tv-rum' }), { bridge: online, request, status: { state: 'paused', songId: 's2', requestId: 'r1' } }, 's2')
    fireEvent.click(screen.getByRole('button', { name: /Sonos · Tv-rum · pausad/ }))
    const menu = screen.getByRole('dialog', { name: 'Uppspelning' })
    expect(within(menu).queryByRole('button', { name: 'Pausa' })).not.toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('button', { name: 'Spela vidare' }))
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r2', action: 'resume', songId: 's2' }))
  })
})
