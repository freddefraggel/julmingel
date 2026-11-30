import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from './data'
import { pause, pausedSongId, play, playerMode, resume, status, stop } from './player'
import * as spotify from './spotify'
import type { SongCue } from './spotify'

vi.mock('./data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
}))

vi.mock('./spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./spotify')>()),
  startSong: vi.fn(),
  pause: vi.fn(() => Promise.resolve()),
  resume: vi.fn(() => Promise.resolve()),
  isLoggedIn: vi.fn(() => true),
}))

const mocked = vi.mocked(data)
const mockedSpotify = vi.mocked(spotify)
const cue: SongCue = { songId: 's2', number: 2, spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78', startMs: 45_000, title: 'Last Christmas' }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockedSpotify.startSong.mockImplementation(async (c) => ({ kind: 'played', cue: c }))
})

describe('playerMode', () => {
  it('kvällens val i config/player/mode gäller', () => {
    expect(playerMode({ mode: 'sonos' })).toBe('sonos')
    expect(playerMode({ mode: 'manual' })).toBe('manual')
  })

  it('utan val: enhetens läge som före #148, inte Sonos, så att upplagda kvällar fungerar som förut', () => {
    expect(playerMode(undefined)).toBe('spotify')
    expect(playerMode({})).toBe('spotify')
    localStorage.setItem('spotify.mode', 'manual')
    expect(playerMode(null)).toBe('manual')
  })
})

describe('play', () => {
  it('Sonos: skriver bara kommandot; bryggan utför det och kvitterar', async () => {
    const result = await play('demo', cue, { config: { mode: 'sonos', sonosRoom: 'Tv-rum' } })
    expect(result).toEqual({ kind: 'sent', cue, requestId: 'r1' })
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r1', action: 'play', songId: 's2', spotifyUri: cue.spotifyUri, startMs: 45_000 })
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
    expect(mocked.writePlayerStatus).not.toHaveBeenCalled()
  })

  it('Spela låt skickar kommandot genom write, så att live/quiz och live/player/request skrivs i samma update()', async () => {
    const write = vi.fn(() => Promise.resolve())
    await play('demo', cue, { config: { mode: 'sonos' }, write })
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', action: 'play', songId: 's2' }))
    expect(mocked.sendPlayerRequest).not.toHaveBeenCalled()
  })

  it('Spotify: admin-enheten spelar på kvällens enhet och kvitterar själv', async () => {
    const result = await play('demo', cue, { config: { mode: 'spotify', spotifyDeviceId: 'macbook' } })
    expect(result).toEqual({ kind: 'played', cue })
    expect(mockedSpotify.startSong).toHaveBeenCalledWith(cue, { positionMs: 45_000 }, 'macbook')
    expect(mocked.writePlayerStatus).toHaveBeenCalledWith('demo', { state: 'playing', songId: 's2', requestId: 'r1' })
  })

  it('Spotify: går det inte att spela kvitteras felet, och kontrollpanelen får instruktionen', async () => {
    mockedSpotify.startSong.mockImplementation(async (c) => ({ kind: 'manual', cue: c, instruction: 'Starta låt 2', reason: 'Ingen Spotify-enhet vald.' }))
    const result = await play('demo', cue, { config: { mode: 'spotify' } })
    expect(result).toMatchObject({ kind: 'manual', reason: 'Ingen Spotify-enhet vald.' })
    expect(mocked.writePlayerStatus).toHaveBeenCalledWith('demo', { state: 'error', songId: 's2', requestId: 'r1', error: 'Ingen Spotify-enhet vald.' })
  })

  it('Manuellt: instruktionen med starttiden, och kommandot skrivs ändå', async () => {
    const result = await play('demo', cue, { config: { mode: 'manual' } })
    expect(result).toEqual({ kind: 'manual', cue, instruction: 'Starta låt 2 – Last Christmas från 0:45' })
    expect(mocked.sendPlayerRequest).toHaveBeenCalled()
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('rättningen: 0:30 och fade-in gäller i alla lägen', async () => {
    await play('demo', cue, { config: { mode: 'sonos' }, options: { positionMs: 30_000, fadeInMs: 1_500 } })
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', expect.objectContaining({ startMs: 30_000 }))
    await play('demo', cue, { config: { mode: 'spotify', spotifyDeviceId: 'd' }, options: { positionMs: 30_000, fadeInMs: 1_500 } })
    expect(mockedSpotify.startSong).toHaveBeenCalledWith(cue, { positionMs: 30_000, fadeInMs: 1_500 }, 'd')
  })
})

describe('pause och stop', () => {
  it('Sonos: bara kommandot', async () => {
    await pause('demo', { mode: 'sonos' }, 's2')
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r1', action: 'pause', songId: 's2' })
    expect(mockedSpotify.pause).not.toHaveBeenCalled()
  })

  it('Spotify: pausar på kvällens enhet och kvitterar', async () => {
    await pause('demo', { mode: 'spotify', spotifyDeviceId: 'macbook' }, 's2')
    expect(mockedSpotify.pause).toHaveBeenCalledWith('macbook')
    expect(mocked.writePlayerStatus).toHaveBeenCalledWith('demo', { state: 'paused', songId: 's2', requestId: 'r1' })
    await stop('demo', { mode: 'spotify', spotifyDeviceId: 'macbook' })
    expect(mocked.sendPlayerRequest).toHaveBeenLastCalledWith('demo', { id: 'r1', action: 'stop' })
    expect(mocked.writePlayerStatus).toHaveBeenLastCalledWith('demo', { state: 'stopped', songId: null, requestId: 'r1' })
  })
})

describe('resume: Spela vidare (#167)', () => {
  it('Sonos: bara kommandot resume', async () => {
    expect(await resume('demo', cue, { config: { mode: 'sonos' } })).toEqual({ kind: 'sent', cue, requestId: 'r1' })
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', { id: 'r1', action: 'resume', songId: 's2' })
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
  })

  it('Spotify: fortsätter på kvällens enhet utan att starta om låten, och kvitterar', async () => {
    expect(await resume('demo', cue, { config: { mode: 'spotify', spotifyDeviceId: 'mac' } })).toEqual({ kind: 'played', cue })
    expect(mockedSpotify.resume).toHaveBeenCalledWith('mac')
    expect(mockedSpotify.startSong).not.toHaveBeenCalled()
    expect(mocked.writePlayerStatus).toHaveBeenCalledWith('demo', { state: 'playing', songId: 's2', requestId: 'r1' })
  })

  it('Manuellt: instruktion att fortsätta för hand; write används för samma update som live/quiz', async () => {
    const write = vi.fn(() => Promise.resolve())
    expect(await resume('demo', cue, { config: { mode: 'manual' }, write })).toEqual({
      kind: 'manual',
      cue,
      instruction: 'Fortsätt låt 2 – Last Christmas där den pausades',
    })
    expect(write).toHaveBeenCalledWith({ id: 'r1', action: 'resume', songId: 's2' })
  })

  it('pausedSongId: låten som status säger är pausad', () => {
    const request = { id: 'r1', action: 'pause' as const, songId: 's2', at: 1 }
    expect(pausedSongId({ request, status: { state: 'paused', songId: 's2', requestId: 'r1' } })).toBe('s2')
    expect(pausedSongId({ request, status: { state: 'playing', songId: 's2', requestId: 'r1' } })).toBeNull()
    expect(pausedSongId({ request })).toBeNull()
  })
})

describe('status', () => {
  const request = { id: 'r1', action: 'play' as const, songId: 's2', at: 1 }
  it('inget kommando, väntar på kvittens, eller kvitterat', () => {
    expect(status(undefined)).toEqual({ kind: 'idle' })
    expect(status({ request })).toEqual({ kind: 'waiting', request })
    expect(status({ request, status: { state: 'playing', requestId: 'r0' } })).toEqual({ kind: 'waiting', request })
    const done = { state: 'playing' as const, songId: 's2', requestId: 'r1' }
    expect(status({ request, status: done })).toEqual({ kind: 'done', request, status: done })
  })
})

describe('kodstruktur', () => {
  it('kontrollpanelen och rättningen spelar bara via src/player.ts, aldrig src/spotify.ts direkt', () => {
    for (const file of ['admin/QuizPanel.tsx', 'admin/ReviewPanel.tsx']) {
      const source = readFileSync(join(import.meta.dirname, file), 'utf8')
      expect(source, file).not.toMatch(/from '\.\.\/spotify'/)
      expect(source, file).toMatch(/from '\.\.\/player'/)
    }
  })
})
