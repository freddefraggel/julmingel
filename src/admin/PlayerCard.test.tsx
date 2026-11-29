import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { LivePlayer, PlayerConfig } from '../types'
import * as spotify from '../spotify'
import { PlayerCard, readiness, TEST_PLAY_MS, TEST_TIMEOUT_MS } from './PlayerCard'

vi.mock('../data', () => ({
  subscribePlayerConfig: vi.fn(),
  subscribeLivePlayer: vi.fn(),
  savePlayerConfig: vi.fn(() => Promise.resolve()),
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
}))

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  startSong: vi.fn(),
  pause: vi.fn(() => Promise.resolve()),
  getDevices: vi.fn(() => Promise.resolve([])),
  isLoggedIn: vi.fn(() => false),
}))

const mocked = vi.mocked(data)
const mockedSpotify = vi.mocked(spotify)
let pushConfig: (config: PlayerConfig) => void
let pushLive: (live: LivePlayer) => void
const cue = { songId: 's1', number: 1, spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78', startMs: 45_000, title: 'Last Christmas', artist: 'Wham!' }

function renderCard(config: PlayerConfig, live: LivePlayer = {}) {
  mocked.subscribePlayerConfig.mockImplementation((_e, callback) => {
    pushConfig = callback
    callback(config)
    return () => {}
  })
  mocked.subscribeLivePlayer.mockImplementation((_e, callback) => {
    pushLive = callback
    callback(live)
    return () => {}
  })
  return render(<PlayerCard eventId="demo" testCue={cue} />)
}

const online: LivePlayer = { bridge: { online: true, rooms: ['Kök', 'Tv-rum', 'Vardagsrum'] } }

beforeEach(() => {
  vi.clearAllMocks()
  mockedSpotify.isLoggedIn.mockReturnValue(false)
  mockedSpotify.startSong.mockImplementation(async (c) => ({ kind: 'played', cue: c }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('readiness: redo-status per val', () => {
  it('Sonos: offline, välj rum, eller ansluten med rum', () => {
    expect(readiness('sonos', {}, {}, false)).toEqual({ ready: false, text: 'Bryggan offline' })
    expect(readiness('sonos', {}, online, false)).toEqual({ ready: false, text: 'Bryggan ansluten · 3 rum · välj rum' })
    expect(readiness('sonos', { sonosRoom: 'Tv-rum' }, online, false)).toEqual({ ready: true, text: 'Bryggan ansluten · 3 rum · Tv-rum' })
  })

  it('Spotify: inte inloggad, ingen enhet, eller inloggad med enhet', () => {
    expect(readiness('spotify', {}, {}, false).text).toBe('Inte inloggad')
    expect(readiness('spotify', {}, {}, true).text).toBe('Inloggad · ingen enhet vald')
    expect(readiness('spotify', { spotifyDeviceId: 'd', spotifyDeviceName: 'MacBook' }, {}, true)).toEqual({ ready: true, text: 'Inloggad · MacBook vald' })
  })

  it('Manuellt är alltid redo', () => {
    expect(readiness('manual', {}, {}, false).ready).toBe(true)
  })
})

describe('kortet Uppspelning', () => {
  it('tre val med redo-status, och ett val sparas direkt', async () => {
    renderCard({ mode: 'sonos', sonosRoom: 'Tv-rum', volume: 20 }, online)
    const modes = screen.getByRole('radiogroup', { name: 'Spela via' })
    expect(within(modes).getByRole('radio', { name: /Sonos/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(modes).getByRole('radio', { name: /Sonos/ })).toHaveTextContent('Bryggan ansluten · 3 rum · Tv-rum')
    expect(within(modes).getByRole('radio', { name: /Spotify/ })).toHaveTextContent('Inte inloggad')
    fireEvent.click(within(modes).getByRole('radio', { name: /Spotify/ }))
    await waitFor(() => expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { mode: 'spotify' }))
  })

  it('Sonos: rum ur bryggans lista och grundvolym sparas', async () => {
    vi.useFakeTimers()
    renderCard({ mode: 'sonos', volume: 20 }, online)
    fireEvent.change(screen.getByLabelText('Rum'), { target: { value: 'Kök' } })
    expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { sonosRoom: 'Kök' })
    fireEvent.change(screen.getByLabelText(/Grundvolym/), { target: { value: '35' } })
    expect(screen.getByText('Grundvolym · 35')).toBeInTheDocument()
    await act(async () => vi.advanceTimersByTime(400))
    expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { volume: 35 })
  })

  it('Sonos offline: säger hur bryggan startas', () => {
    renderCard({ mode: 'sonos' }, {})
    expect(screen.getByText(/Starta bryggan på en dator på samma wifi som Sonos/)).toBeInTheDocument()
    expect(screen.getByLabelText('Rum')).toBeDisabled()
  })

  it('Spela 5 s i Sonos-läget: väntar på bryggan, visar resultatet och pausar efter 5 s', async () => {
    vi.useFakeTimers()
    renderCard({ mode: 'sonos', sonosRoom: 'Tv-rum', volume: 20 }, online)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Spela 5 s' })))
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', expect.objectContaining({ action: 'play', spotifyUri: cue.spotifyUri, startMs: 45_000 }))
    expect(screen.getByText('Väntar på Sonos …')).toBeInTheDocument()
    act(() => pushLive({ ...online, request: { id: 'r1', action: 'play', at: 1 }, status: { state: 'playing', songId: 's1', requestId: 'r1' } }))
    expect(screen.getByRole('status')).toHaveTextContent('Spelar i Tv-rum ✓')
    await act(async () => vi.advanceTimersByTime(TEST_PLAY_MS))
    expect(mocked.sendPlayerRequest).toHaveBeenLastCalledWith('demo', expect.objectContaining({ action: 'pause' }))
  })

  it('Spela 5 s i Sonos-läget: bryggans fel och tystnad syns', async () => {
    vi.useFakeTimers()
    mocked.newPlayerRequestId.mockReturnValueOnce('r1').mockReturnValueOnce('r2')
    renderCard({ mode: 'sonos', sonosRoom: 'Tv-rum' }, online)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Spela 5 s' })))
    act(() => pushLive({ ...online, status: { state: 'error', requestId: 'r1', error: 'Sonos hittar inte låten via Spotify.' } }))
    expect(screen.getByRole('alert')).toHaveTextContent('Sonos: Sonos hittar inte låten via Spotify.')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Spela 5 s' })))
    await act(async () => vi.advanceTimersByTime(TEST_TIMEOUT_MS))
    expect(screen.getByRole('alert')).toHaveTextContent('Sonos svarar inte')
  })

  it('Spela 5 s i Spotify-läget: spelar på vald enhet och pausar efter 5 s', async () => {
    vi.useFakeTimers()
    mockedSpotify.isLoggedIn.mockReturnValue(true)
    renderCard({ mode: 'spotify', spotifyDeviceId: 'mac', spotifyDeviceName: 'MacBook' })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Spela 5 s' })))
    expect(mockedSpotify.startSong).toHaveBeenCalledWith(cue, { positionMs: 45_000 }, 'mac')
    expect(screen.getByText(/Spelar på MacBook ✓/)).toBeInTheDocument()
    await act(async () => vi.advanceTimersByTime(TEST_PLAY_MS))
    expect(mockedSpotify.pause).toHaveBeenCalledWith('mac')
  })

  it('utan sparat val gäller enhetens val, och kortet säger det', () => {
    renderCard({})
    expect(screen.getByText(/Inget val sparat för kvällen/)).toBeInTheDocument()
    act(() => pushConfig({ mode: 'manual' }))
    expect(screen.queryByText(/Inget val sparat för kvällen/)).not.toBeInTheDocument()
  })
})
