import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { Answer, EventConfig, LatLng, LiveState } from '../types'
import { Quiz } from './Quiz'
import { ReviewMap } from './ReviewMap'

vi.mock('../data', () => ({
  sendAnswer: vi.fn(),
  subscribeOwnAnswer: vi.fn(),
  subscribeServerTimeOffset: vi.fn(),
}))

// Leaflet behöver en riktig webbläsare. Låtsaskartan visar nålarna som text och har en knapp som "trycker" på Saas-Fee.
vi.mock('../ui/WorldMap', () => ({
  WorldMap: ({ pins = [], onPick, label }: { pins?: { kind: string; point: LatLng }[]; onPick?: (p: LatLng) => void; label: string }) => (
    <div aria-label={label}>
      {pins.map((p) => (
        <span key={`${p.kind}${p.point.lat}`}>{`${p.kind}:${p.point.lat},${p.point.lng}`}</span>
      ))}
      {onPick && (
        <button type="button" onClick={() => onPick({ lat: 46.108123456, lng: 7.928312 })}>
          Tryck på kartan
        </button>
      )}
    </div>
  ),
}))

const mocked = vi.mocked(data)
const SAAS_FEE = { lat: 46.1081, lng: 7.9283 }

const config: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: { s1: { order: 1, spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78', startMs: 0, secondsPerQuestion: 20 } },
  questions: {
    qm: { songId: 's1', order: 1, text: 'Var spelades videon in?', answerType: 'map', options: { region: 'europe' } },
  },
}

const OPENED = 100_000
const live = (state: 'open' | 'closed' = 'open'): LiveState => ({
  stage: 'evening',
  quiz: { state, songId: 's1', qId: 'qm', openedAt: OPENED, durationMs: 20_000 },
})

let pushAnswer: (answer: Answer | null) => void

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(OPENED + 2_000)
  mocked.subscribeServerTimeOffset.mockImplementation((callback) => {
    callback(0)
    return () => {}
  })
  mocked.subscribeOwnAnswer.mockImplementation((_e, _q, _u, callback) => {
    pushAnswer = callback
    callback(null)
    return () => {}
  })
  mocked.sendAnswer.mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('kartfrågan hos gästen', () => {
  it('visar kartan och poängstegen för kartbiten', () => {
    render(<Quiz eventId="demo" uid="u1" config={config} live={live()} />)
    expect(screen.getByRole('heading', { name: 'Var spelades videon in?' })).toBeInTheDocument()
    expect(screen.getByLabelText('Karta: tryck där du tror att platsen ligger')).toBeInTheDocument()
    expect(screen.getByText(/3 p inom 150 km/)).toBeInTheDocument()
    expect(screen.getByText('Zooma med två fingrar och tryck där du tror att platsen ligger.')).toBeInTheDocument()
  })

  it('ett tryck sätter nålen och skickar punkten avrundad', async () => {
    render(<Quiz eventId="demo" uid="u1" config={config} live={live()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tryck på kartan' }))
    })
    expect(mocked.sendAnswer).toHaveBeenCalledWith('demo', 'qm', 'u1', SAAS_FEE)
    expect(screen.getByText('mine:46.1081,7.9283')).toBeInTheDocument()

    act(() => pushAnswer({ choice: SAAS_FEE, at: OPENED + 3_000 }))
    expect(screen.getByText(/Sparat – tryck igen för att flytta nålen/)).toBeInTheDocument()
  })

  it('när tiden är ute visas att nålen är låst', () => {
    render(<Quiz eventId="demo" uid="u1" config={config} live={live('closed')} />)
    act(() => pushAnswer({ choice: SAAS_FEE, at: OPENED + 3_000 }))
    expect(screen.getByText('Din nål på kartan')).toBeInTheDocument()
    expect(screen.getByText(/om svaret ger poäng/)).toBeInTheDocument()
  })
})

describe('rättning av en kartfråga', () => {
  const question = config.questions!.qm as Extract<NonNullable<EventConfig['questions']>[string], { answerType: 'map' }>

  it('visar avståndet, poängen och båda nålarna', () => {
    // Bern ligger ungefär 100 km från Saas-Fee: 3 p på Europakartan.
    render(<ReviewMap question={question} answer={{ choice: { lat: 46.948, lng: 7.4474 }, at: 1 }} right={SAAS_FEE} stars={2} />)
    expect(screen.getByText(/km/).closest('p')).toHaveTextContent(/Din nål var \d{2,3} km från rätt plats\./)
    expect(screen.getByText('+3 p')).toBeInTheDocument()
    expect(screen.getByText('correct:46.1081,7.9283')).toBeInTheDocument()
    expect(screen.getByText('mine:46.948,7.4474')).toBeInTheDocument()
  })

  it('utan svar blir det 0 p', () => {
    render(<ReviewMap question={question} answer={null} right={SAAS_FEE} />)
    expect(screen.getByText('Du svarade inte på den här.')).toBeInTheDocument()
    expect(screen.getByText('0 p')).toBeInTheDocument()
  })
})
