import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from './data'
import { medleyCues, medleyFor, startMedley, stopMedley, Medley } from './medley'
import * as spotify from './spotify'
import type { EventConfig, PlayerConfig, PlayerRequest } from './types'

// Spela aldrig på riktiga högtalare: både Firebase och Spotify är mockade.
vi.mock('./data', () => ({
  newPlayerRequestId: vi.fn(),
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
const URI = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'

const config: Pick<EventConfig, 'songs' | 'thread' | 'player'> = {
  songs: {
    s1: { order: 1, spotifyUri: URI, title: 'Last Christmas', startMs: 0, secondsPerQuestion: 30 },
    s2: { order: 2, spotifyUri: URI, title: 'Blue Christmas', startMs: 20_000, secondsPerQuestion: 30 },
    s3: { order: 3, spotifyUri: URI, title: 'Jingle Bells', startMs: 0, secondsPerQuestion: 30 },
    s4: { order: 4, spotifyUri: URI, title: 'Purple Rain', startMs: 45_000, secondsPerQuestion: 30 },
    s5: { order: 5, spotifyUri: URI, title: 'Red Red Wine', startMs: 5_000, secondsPerQuestion: 30 },
  },
  // Ordningen i objektet spelar ingen roll; medleyt följer quizets ordning.
  thread: { songIds: { s5: true, s2: true, s4: true }, durationMs: 120_000, medleyMs: 10_000 },
  player: { mode: 'sonos', sonosRoom: 'Vardagsrum' },
}

const SONOS: PlayerConfig = { mode: 'sonos', sonosRoom: 'Vardagsrum' }
const SPOTIFY: PlayerConfig = { mode: 'spotify', spotifyDeviceId: 'dev1' }

/** Kommandona som har skickats till live/player/request, utan id. */
function requests(): Omit<PlayerRequest, 'id' | 'at' | 'spotifyUri'>[] {
  return mocked.sendPlayerRequest.mock.calls.map(([, r]) => {
    const { id: _id, spotifyUri: _uri, ...rest } = r
    return rest
  })
}

function medley(player: PlayerConfig) {
  return new Medley('demo', medleyCues(config), { player, medleyMs: 10_000 })
}

let nextId = 0
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  nextId = 0
  mocked.newPlayerRequestId.mockImplementation(() => `r${++nextId}`)
  mockedSpotify.startSong.mockImplementation(async (c) => ({ kind: 'played', cue: c }))
})

afterEach(async () => {
  await stopMedley('demo')
  vi.useRealTimers()
})

describe('medleyCues', () => {
  it('trådlåtarna i quizets ordning, numrerade som i spellistan', () => {
    expect(medleyCues(config).map((c) => [c.songId, c.number, c.startMs])).toEqual([
      ['s2', 2, 20_000],
      ['s4', 4, 45_000],
      ['s5', 5, 5_000],
    ])
  })

  it('medleyts egen starttid (config/thread/startMs) gäller före låtens vanliga', () => {
    const withStarts = { ...config, thread: { ...config.thread!, startMs: { s4: 90_000 } } }
    expect(medleyCues(withStarts).map((c) => [c.songId, c.startMs])).toEqual([
      ['s2', 20_000],
      ['s4', 90_000],
      ['s5', 5_000],
    ])
  })

  it('ingen tråd ger inga låtar', () => {
    expect(medleyCues({ songs: config.songs })).toEqual([])
    expect(medleyCues(null)).toEqual([])
  })
})

describe.each([
  ['Sonos', SONOS],
  ['Spotify', SPOTIFY],
])('Medley i %s-läget', (name, player) => {
  it('spelar trådlåtarna i ordning med medleyMs mellan och stop efter sista', async () => {
    const m = medley(player)
    await m.start()
    expect(requests()).toEqual([{ action: 'play', songId: 's2', startMs: 20_000 }])
    expect(m.getState()).toMatchObject({ kind: 'playing', index: 0, total: 3, songId: 's2' })

    await vi.advanceTimersByTimeAsync(9_999)
    expect(requests()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(requests()[1]).toEqual({ action: 'play', songId: 's4', startMs: 45_000 })
    expect(m.getState()).toMatchObject({ kind: 'playing', index: 1 })

    await vi.advanceTimersByTimeAsync(10_000)
    expect(requests()[2]).toEqual({ action: 'play', songId: 's5', startMs: 5_000 })

    await vi.advanceTimersByTimeAsync(10_000)
    expect(requests()).toEqual([
      { action: 'play', songId: 's2', startMs: 20_000 },
      { action: 'play', songId: 's4', startMs: 45_000 },
      { action: 'play', songId: 's5', startMs: 5_000 },
      { action: 'stop' },
    ])
    expect(m.getState()).toEqual({ kind: 'done', total: 3 })

    // Inget mer händer efter stop.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(requests()).toHaveLength(4)

    if (name === 'Spotify') {
      // Admin-enheten spelar själv via Spotify, i samma ordning, och pausar vid stop.
      expect(mockedSpotify.startSong.mock.calls.map(([c, o, d]) => [c.songId, o?.positionMs, d])).toEqual([
        ['s2', 20_000, 'dev1'],
        ['s4', 45_000, 'dev1'],
        ['s5', 5_000, 'dev1'],
      ])
      expect(mockedSpotify.pause).toHaveBeenCalledTimes(1)
    } else {
      // Sonos: bara kommandon; bryggan utför dem.
      expect(mockedSpotify.startSong).not.toHaveBeenCalled()
      expect(mockedSpotify.pause).not.toHaveBeenCalled()
    }
  })

  it('Pausa mitt i pausar låten och timern; Fortsätt spelar vidare med resten av tiden', async () => {
    const m = medley(player)
    await m.start()
    await vi.advanceTimersByTimeAsync(4_000)
    await m.pause()
    expect(requests()[1]).toEqual({ action: 'pause', songId: 's2' })
    expect(m.getState()).toMatchObject({ kind: 'paused', index: 0, remainingMs: 6_000 })

    // Pausad: ingen nästa låt, hur länge det än dröjer.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(requests()).toHaveLength(2)

    await m.resume()
    expect(requests()[2]).toEqual({ action: 'resume', songId: 's2' })
    expect(m.getState()).toMatchObject({ kind: 'playing', index: 0 })
    await vi.advanceTimersByTimeAsync(5_999)
    expect(requests()).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(requests()[3]).toEqual({ action: 'play', songId: 's4', startMs: 45_000 })

    if (name === 'Spotify') {
      expect(mockedSpotify.pause).toHaveBeenCalledWith('dev1')
      expect(mockedSpotify.resume).toHaveBeenCalledWith('dev1')
    }
  })

  it('Nästa låt mitt i hoppar direkt och startar om låtens tid; på sista låten stop', async () => {
    const m = medley(player)
    await m.start()
    await vi.advanceTimersByTimeAsync(3_000)
    await m.next()
    expect(requests()[1]).toEqual({ action: 'play', songId: 's4', startMs: 45_000 })

    // Den gamla timern är borta: nästa låt kommer 10 s efter Nästa låt, inte 7 s.
    await vi.advanceTimersByTimeAsync(7_000)
    expect(requests()).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(requests()[2]).toEqual({ action: 'play', songId: 's5', startMs: 5_000 })

    await m.next()
    expect(requests()[3]).toEqual({ action: 'stop' })
    expect(m.getState().kind).toBe('done')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(requests()).toHaveLength(4)
  })

  it('Nästa låt när medleyt är pausat spelar nästa låt', async () => {
    const m = medley(player)
    await m.start()
    await m.pause()
    await m.next()
    expect(requests().map((r) => r.action)).toEqual(['play', 'pause', 'play'])
    expect(m.getState()).toMatchObject({ kind: 'playing', index: 1, songId: 's4' })
  })

  it('Spela medleyt igen börjar om från första låten, mitt i eller efter sista', async () => {
    const m = medley(player)
    await m.start()
    await vi.advanceTimersByTimeAsync(15_000)
    await m.start()
    expect(requests().slice(-1)).toEqual([{ action: 'play', songId: 's2', startMs: 20_000 }])
    // Timern från låt 2 är borta.
    await vi.advanceTimersByTimeAsync(9_999)
    expect(requests()).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(30_001)
    expect(m.getState().kind).toBe('done')

    mocked.sendPlayerRequest.mockClear()
    await m.start()
    expect(requests()).toEqual([{ action: 'play', songId: 's2', startMs: 20_000 }])
    expect(m.getState()).toMatchObject({ kind: 'playing', index: 0 })
  })
})

describe('Medley', () => {
  it('Pausa och Nästa låt gör inget innan medleyt har startat eller när det är klart', async () => {
    const m = medley(SONOS)
    await m.pause()
    await m.next()
    await m.resume()
    expect(requests()).toEqual([])
    expect(m.getState()).toEqual({ kind: 'idle', total: 3 })
  })

  it('ett sent svar från play() startar ingen gammal timer efter Nästa låt', async () => {
    let release: () => void = () => {}
    mocked.sendPlayerRequest.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
    const m = medley(SONOS)
    const first = m.start()
    await m.next()
    release()
    await first
    await vi.advanceTimersByTimeAsync(10_000)
    // s2 (sent), s4 (Nästa låt), sedan s5 efter s4:s tid – inte två låtbyten.
    expect(requests().map((r) => r.songId)).toEqual(['s2', 's4', 's5'])
  })

  it('subscribe meddelar varje låtbyte', async () => {
    const m = medley(SONOS)
    const listener = vi.fn()
    m.subscribe(listener)
    await m.start()
    expect(listener).toHaveBeenCalled()
  })
})

describe('startMedley', () => {
  it('startar trådmedleyt med kvällens läge och medleyMs, och ett nytt ersätter det gamla', async () => {
    const first = startMedley('demo', config)
    await vi.advanceTimersByTimeAsync(0)
    expect(medleyFor('demo')).toBe(first)
    expect(requests()).toEqual([{ action: 'play', songId: 's2', startMs: 20_000 }])

    await vi.advanceTimersByTimeAsync(5_000)
    const second = startMedley('demo', config)
    await vi.advanceTimersByTimeAsync(0)
    expect(medleyFor('demo')).toBe(second)
    expect(first?.getState()).toMatchObject({ kind: 'playing', index: 0 })

    // Bara det nya medleyt går vidare.
    await vi.advanceTimersByTimeAsync(10_000)
    expect(requests().map((r) => r.songId)).toEqual(['s2', 's2', 's4'])
  })

  it('utan tråd: gör inget', () => {
    expect(startMedley('demo', { songs: config.songs })).toBeNull()
    expect(medleyFor('demo')).toBeNull()
    expect(requests()).toEqual([])
  })

  it('stopMedley skickar stop och glömmer medleyt', async () => {
    startMedley('demo', config)
    await vi.advanceTimersByTimeAsync(0)
    await stopMedley('demo')
    expect(requests().map((r) => r.action)).toEqual(['play', 'stop'])
    expect(medleyFor('demo')).toBeNull()
  })
})

describe('kodstruktur', () => {
  it('medleyt spelar bara via src/player.ts, aldrig src/spotify.ts eller Firebase direkt', () => {
    const source = readFileSync(join(import.meta.dirname, 'medley.ts'), 'utf8')
    expect(source).toMatch(/from '\.\/player'/)
    expect(source).not.toMatch(/from '\.\/spotify'/)
    expect(source).not.toMatch(/from '\.\/data'|firebase/)
  })
})
