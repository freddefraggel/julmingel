import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig } from '../types'
import { ThreadRevealPanel } from './ThreadRevealPanel'

vi.mock('../data', () => ({
  revealThreadAnswer: vi.fn(() => Promise.resolve()),
  subscribeThreadSecret: vi.fn(),
}))
vi.mock('./MedleyControls', () => ({ MedleyControls: () => null }))

const mocked = vi.mocked(data)
const song = (order: number) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20 })
const config: EventConfig = {
  name: 'Test',
  joinOpen: false,
  songs: { s1: song(1), s2: song(2) },
  thread: { songIds: { s1: true, s2: true }, durationMs: 120_000, medleyMs: 10_000 },
}
const stats = { right: 1, lockedRight: 0 }

beforeEach(() => {
  vi.clearAllMocks()
  mocked.subscribeThreadSecret.mockImplementation((_e, callback) => {
    callback({ answer: 'Jullåtar' })
    return () => {}
  })
})

afterEach(cleanup)

describe('Avslöja tråden (admin)', () => {
  it('svaret väntar på admin: knappen skriver reveal/thread/answer', async () => {
    render(<ThreadRevealPanel eventId="demo" config={config} reveal={{ stats }} guests={{}} />)
    expect(screen.queryByRole('heading', { name: 'Jullåtar' })).not.toBeInTheDocument()
    expect(screen.getByText(/Facit: Jullåtar – syns bara här/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Avslöja tråden' }))
    await waitFor(() => expect(mocked.revealThreadAnswer).toHaveBeenCalledWith('demo', 'Jullåtar'))
  })

  it('när svaret är avslöjat visas det, utan knapp', () => {
    render(<ThreadRevealPanel eventId="demo" config={config} reveal={{ answer: 'Jullåtar', stats }} guests={{}} />)
    expect(screen.getByRole('heading', { name: 'Jullåtar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Avslöja tråden' })).not.toBeInTheDocument()
  })
})
