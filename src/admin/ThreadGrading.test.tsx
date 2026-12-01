import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { Guest, LiveState, ThreadAnswer, ThreadGrade, ThreadSecret } from '../types'
import { ThreadGrading } from './ThreadGrading'

vi.mock('../data', () => ({
  subscribeThreadAnswers: vi.fn(),
  subscribeThreadSecret: vi.fn(),
  subscribeThreadGrades: vi.fn(),
  saveThreadGrades: vi.fn(),
  closeThreadQuestion: vi.fn(),
}))

const mocked = vi.mocked(data)

const secret: ThreadSecret = { answer: 'En färg i titeln', accepted: { a: 'färg i titeln', b: 'färger' } }

// 30 svar: varianter av samma svar med olika skiljetecken och skiftläge, tomma och låsta.
const texts: [string, number, number][] = [
  // [text, antal, varav låsta]
  ['Färg i titeln', 4, 2],
  ['färg i titeln!', 3, 1],
  ['Färger', 3, 1],
  ['FÄRGER.', 2, 0],
  ['Alla har färger', 2, 1],
  ['alla har färger!!', 1, 0],
  ['Julklassiker', 3, 1],
  ['julklassiker', 1, 0],
  ['Vinter', 2, 0],
  ['Prince', 1, 1],
  ['Färgglada titlar', 2, 1],
  ['Covers', 2, 1],
  ['Blått och vitt', 1, 0],
  ['', 2, 0],
  ['  ?  ', 1, 1],
]

function makeAnswers(): Record<string, ThreadAnswer> {
  const answers: Record<string, ThreadAnswer> = {}
  let n = 0
  for (const [text, count, locked] of texts) {
    for (let i = 0; i < count; i++) {
      n++
      answers[`u${n}`] = i < locked ? { text, at: n, locked: true, playedAtLock: 1 } : { text, at: n }
    }
  }
  return answers
}

function feed(answers: Record<string, ThreadAnswer>, grades: Record<string, ThreadGrade> = {}) {
  mocked.subscribeThreadAnswers.mockImplementation((_e, callback) => {
    callback(answers)
    return () => {}
  })
  mocked.subscribeThreadSecret.mockImplementation((_e, callback) => {
    callback(secret)
    return () => {}
  })
  mocked.subscribeThreadGrades.mockImplementation((_e, callback) => {
    callback(grades)
    return () => {}
  })
}

const save = async (write: () => Promise<void>) => {
  await write()
  return true
}

function renderGrading(live: LiveState, guests: Record<string, Guest> | null = null) {
  render(<ThreadGrading eventId="demo" live={live} guests={guests} disabled={false} save={save} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocked.saveThreadGrades.mockResolvedValue(undefined)
  mocked.closeThreadQuestion.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe('rätta Röd tråd', () => {
  it('30 svar grupperas och rättas på under en minut', async () => {
    const answers = makeAnswers()
    expect(Object.keys(answers)).toHaveLength(30)
    feed(answers)
    const started = performance.now()
    renderGrading({ stage: 'evening', thread: { state: 'closed' } })

    const view = screen.getByRole('region', { name: 'Rätta Röd tråd' })
    // 27 svar med text: 2 automatiska grupper och 7 att rätta; 3 tomma.
    expect(view).toHaveTextContent('Frågan stängd · 27 svar i 9 grupper')
    expect(view).toHaveTextContent('Facit')
    expect(view).toHaveTextContent('En färg i titeln')
    expect(view).toHaveTextContent('Rätt automatiskt · 12 svar')
    expect(view).toHaveTextContent('Färg i titeln · 7')
    expect(view).toHaveTextContent('Färger · 5')
    expect(view).toHaveTextContent('Utan svar · 3 gäster')
    expect(view).toHaveTextContent('7 av 7 grupper kvar')

    const groups = within(view).getAllByRole('group')
    // Flest svar först; den vanligaste stavningen visas.
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      'Rätta Julklassiker',
      'Rätta Alla har färger',
      'Rätta Covers',
      'Rätta Färgglada titlar',
      'Rätta Vinter',
      'Rätta Blått och vitt',
      'Rätta Prince',
    ])
    expect(view).toHaveTextContent('”Julklassiker”4 svar · 1 låst')
    expect(view).toHaveTextContent('”Alla har färger”3 svar · 1 låst')

    // Fyra klick: resten räknas som Fel.
    const grade = (name: string, label: string) =>
      fireEvent.click(within(screen.getByRole('group', { name: `Rätta ${name}` })).getByRole('button', { name: label }))
    grade('Alla har färger', 'Rätt')
    grade('Färgglada titlar', 'Delvis')
    grade('Julklassiker', 'Fel')
    grade('Covers', 'Rätt')
    // Ändrar sig: ett andra klick tar bort valet.
    grade('Covers', 'Rätt')
    grade('Blått och vitt', 'Delvis')

    expect(within(screen.getByRole('group', { name: 'Rätta Alla har färger' })).getByRole('button', { name: 'Rätt' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(view).toHaveTextContent('3 av 7 grupper kvar')
    expect(view).toHaveTextContent('15 rätt · 3 delvis · ej rättade räknas som Fel')

    fireEvent.click(screen.getByRole('button', { name: 'Klar – räkna poäng' }))
    await waitFor(() => expect(mocked.saveThreadGrades).toHaveBeenCalledTimes(1))
    expect(mocked.saveThreadGrades).toHaveBeenCalledWith('demo', {
      'färg i titeln': 'right',
      färger: 'right',
      'alla har färger': 'right',
      'färgglada titlar': 'partial',
      'blått och vitt': 'partial',
      julklassiker: 'wrong',
      vinter: 'wrong',
      covers: 'wrong',
      prince: 'wrong',
      _tom: 'wrong',
    })
    expect(performance.now() - started).toBeLessThan(60_000)
  })

  it('räknar gäster utan svar och visar rättade val från en tidigare rättning', () => {
    feed({ u1: { text: 'Vinter', at: 1 }, u2: { text: 'Covers', at: 2, locked: true } }, { vinter: 'partial', covers: 'wrong' })
    const guest = (name: string): Guest => ({ name, class: 'vanlig', joinCode: 'glogg', joinedAt: 1 })
    renderGrading({ stage: 'evening', thread: { state: 'closed' } }, { u1: guest('A'), u2: guest('B'), u3: guest('C') })
    expect(screen.getByText('Utan svar · 1 gäst')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Rätta Vinter' })).getByRole('button', { name: 'Delvis' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByText('Alla grupper rättade')).toBeInTheDocument()
  })

  it('visas inte innan tråd-frågan har stängts', () => {
    feed(makeAnswers())
    renderGrading({ stage: 'evening', thread: { state: 'open' } })
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('rättad: Ändra rättningen öppnar rättningen igen, tills steget thread visas', async () => {
    feed(makeAnswers(), { 'färg i titeln': 'right', färger: 'right', vinter: 'partial' })
    renderGrading({ stage: 'wrapup', wrapup: { step: 'review' }, thread: { state: 'graded' } })
    const done = screen.getByRole('region', { name: 'Röd tråd' })
    expect(done).toHaveTextContent('Röd tråd är rättad')
    expect(done).toHaveTextContent('12 rätt · 2 delvis')
    fireEvent.click(screen.getByRole('button', { name: 'Ändra rättningen' }))
    await waitFor(() => expect(mocked.closeThreadQuestion).toHaveBeenCalledWith('demo'))
    cleanup()

    renderGrading({ stage: 'wrapup', wrapup: { step: 'thread' }, thread: { state: 'graded' } })
    expect(screen.queryByRole('button', { name: 'Ändra rättningen' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Röd tråd' })).toHaveTextContent('rättningen är låst')
  })
})
