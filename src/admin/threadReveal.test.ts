import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, Guest } from '../types'
import { showThreadStep } from './threadReveal'

vi.mock('../data', () => ({
  loadThreadRevealInput: vi.fn(),
  writeThreadReveal: vi.fn(() => Promise.resolve()),
  setWrapupStep: vi.fn(() => Promise.resolve()),
}))

const mocked = vi.mocked(data)
const song = (order: number) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20 })
// Fem trådlåtar (s2–s6) bland sju.
const config: Pick<EventConfig, 'songs' | 'thread'> = {
  songs: { s1: song(1), s2: song(2), s3: song(3), s4: song(4), s5: song(5), s6: song(6), s7: song(7) },
  thread: { songIds: { s2: true, s3: true, s4: true, s5: true, s6: true }, durationMs: 120_000, medleyMs: 10_000 },
}
const guest = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'glogg', joinedAt: 1 })
const guests = { u1: guest('Anna'), u2: guest('Bertil'), u3: guest('Cecilia'), u4: guest('David'), u5: guest('Eva') }

beforeEach(() => {
  vi.clearAllMocks()
  mocked.loadThreadRevealInput.mockResolvedValue({
    secret: { answer: 'En färg i titeln', accepted: { a: 'färger' }, titles: { s2: 'Blue Christmas – Elvis Presley', s7: 'Last Christmas – Wham!' } },
    answers: {
      u1: { text: 'Färger i titeln', at: 1, locked: true, playedAtLock: 3 },
      u2: { text: 'färger', at: 1 },
      u3: { text: 'Julklassiker', at: 1, locked: true, playedAtLock: 1 },
      u4: { text: 'Vinter', at: 1 },
      // u5 svarade inte.
    },
    grades: { 'färger i titeln': 'right', färger: 'right', julklassiker: 'partial', vinter: 'wrong' },
  })
})

describe('steget thread (#180)', () => {
  it('skriver reveal/thread och results/thread för alla gäster, och sätter steget efteråt', async () => {
    await showThreadStep('demo', config, guests)
    expect(mocked.writeThreadReveal).toHaveBeenCalledWith(
      'demo',
      {
        answer: 'En färg i titeln',
        titles: { s2: 'Blue Christmas – Elvis Presley' },
        stats: { right: 2, lockedRight: 1 },
      },
      {
        u1: { grade: 'right', bonus: 2, points: 6 },
        u2: { grade: 'right', bonus: 0, points: 4 },
        u3: { grade: 'partial', bonus: 0, points: 2 },
        u4: { grade: 'wrong', bonus: 0, points: 0 },
        u5: { grade: 'wrong', bonus: 0, points: 0 },
      },
    )
    expect(mocked.setWrapupStep).toHaveBeenCalledWith('demo', 'thread')
    expect(mocked.writeThreadReveal.mock.invocationCallOrder[0]).toBeLessThan(mocked.setWrapupStep.mock.invocationCallOrder[0]!)
  })

  it('utan facit skrivs inget och steget sätts inte', async () => {
    mocked.loadThreadRevealInput.mockResolvedValue({ secret: null, answers: {}, grades: {} })
    await expect(showThreadStep('demo', config, guests)).rejects.toThrow()
    expect(mocked.writeThreadReveal).not.toHaveBeenCalled()
    expect(mocked.setWrapupStep).not.toHaveBeenCalled()
  })

  it('om skrivningen nekas sätts inte steget', async () => {
    mocked.writeThreadReveal.mockRejectedValueOnce(new Error('PERMISSION_DENIED'))
    await expect(showThreadStep('demo', config, guests)).rejects.toThrow()
    expect(mocked.setWrapupStep).not.toHaveBeenCalled()
  })
})
