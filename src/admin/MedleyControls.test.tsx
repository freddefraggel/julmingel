import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import { medleyFor, startMedley, stopMedley } from '../medley'
import * as spotify from '../spotify'
import type { EventConfig } from '../types'
import { MedleyControls } from './MedleyControls'

// Spela aldrig på riktiga högtalare: både Firebase och Spotify är mockade.
vi.mock('../data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
}))

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  startSong: vi.fn(),
  pause: vi.fn(() => Promise.resolve()),
  resume: vi.fn(() => Promise.resolve()),
  isLoggedIn: vi.fn(() => true),
}))

const mocked = vi.mocked(data)
const mockedSpotify = vi.mocked(spotify)
const URI = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'

const config: Pick<EventConfig, 'songs' | 'thread' | 'player'> = {
  songs: {
    s1: { order: 1, spotifyUri: URI, title: 'Last Christmas', startMs: 0, secondsPerQuestion: 30 },
    s2: { order: 2, spotifyUri: URI, title: 'Blue Christmas', startMs: 20_000, secondsPerQuestion: 30 },
    s3: { order: 3, spotifyUri: URI, title: 'Purple Rain', startMs: 0, secondsPerQuestion: 30 },
  },
  thread: { songIds: { s2: true, s3: true }, durationMs: 120_000, medleyMs: 8_000 },
  player: { mode: 'sonos', sonosRoom: 'Vardagsrum' },
}

function actions() {
  return mocked.sendPlayerRequest.mock.calls.map(([, r]) => [r.action, r.songId])
}

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await vi.advanceTimersByTimeAsync(0)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mockedSpotify.startSong.mockImplementation(async (c) => ({ kind: 'played', cue: c }))
})

afterEach(async () => {
  cleanup()
  await stopMedley('demo')
  vi.useRealTimers()
})

describe('MedleyControls', () => {
  it('visar trådlåtarna och läget innan medleyt har startat', () => {
    render(<MedleyControls eventId="demo" config={config} />)
    const songs = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(songs.map((li) => li.textContent)).toEqual(['Låt 2Blue Christmas', 'Låt 3Purple Rain'])
    expect(screen.getByText('Trådmedley · Sonos · Vardagsrum')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · inte startat')
    expect(screen.getByRole('button', { name: 'Pausa' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Nästa låt' }).hasAttribute('disabled')).toBe(true)
  })

  it('utan tråd visas ingenting', () => {
    const { container } = render(<MedleyControls eventId="demo" config={{ songs: config.songs }} />)
    expect(container.innerHTML).toBe('')
  })

  it('följer ett medley som startats någon annanstans (startMedley från kontrollpanelen)', async () => {
    render(<MedleyControls eventId="demo" config={config} />)
    await act(async () => {
      startMedley('demo', config)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · spelar 1 av 2')
    expect(screen.getAllByRole('listitem')[0]!.getAttribute('aria-current')).toBe('true')

    await act(() => vi.advanceTimersByTimeAsync(8_000))
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · spelar 2 av 2')
    await act(() => vi.advanceTimersByTimeAsync(8_000))
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · klart')
    expect(actions()).toEqual([
      ['play', 's2'],
      ['play', 's3'],
      ['stop', undefined],
    ])
  })

  it('Pausa, Fortsätt, Nästa låt och Spela medleyt igen', async () => {
    render(<MedleyControls eventId="demo" config={config} />)
    await click('Spela medleyt igen')
    expect(medleyFor('demo')).not.toBeNull()

    await click('Pausa')
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · pausad på 1 av 2')
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(actions()).toEqual([
      ['play', 's2'],
      ['pause', 's2'],
    ])

    await click('Fortsätt')
    await click('Nästa låt')
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · spelar 2 av 2')
    await click('Nästa låt')
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · klart')

    await click('Spela medleyt igen')
    expect(screen.getByRole('status').textContent).toBe('8 s per låt · spelar 1 av 2')
    expect(actions()).toEqual([
      ['play', 's2'],
      ['pause', 's2'],
      ['resume', 's2'],
      ['play', 's3'],
      ['stop', undefined],
      ['play', 's2'],
    ])
  })

  it('Spotify-läget: admin-enheten spelar och pausar själv via player.ts', async () => {
    const spotifyConfig = { ...config, player: { mode: 'spotify' as const, spotifyDeviceId: 'dev1', spotifyDeviceName: 'MacBook' } }
    render(<MedleyControls eventId="demo" config={spotifyConfig} />)
    expect(screen.getByText('Trådmedley · Spotify · MacBook')).toBeTruthy()
    await click('Spela medleyt igen')
    expect(mockedSpotify.startSong).toHaveBeenCalledWith(expect.objectContaining({ songId: 's2' }), expect.objectContaining({ positionMs: 20_000 }), 'dev1')
    await click('Pausa')
    expect(mockedSpotify.pause).toHaveBeenCalledWith('dev1')
  })
})
