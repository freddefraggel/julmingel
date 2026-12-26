import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, EventResults, EventReveal, Guess } from '../types'
import { Leaderboard, sortedRows } from './Leaderboard'

vi.mock('../data', () => ({
  subscribeResults: vi.fn(),
  subscribeReveal: vi.fn(),
  subscribeOwnGuess: vi.fn(),
}))

const mocked = vi.mocked(data)
const config: EventConfig = {
  name: 'Test',
  joinOpen: false,
  gloggs: {
    g1: { class: 'vanlig', name: 'Portvinsglögg', description: '' },
    g2: { class: 'vanlig', name: 'Vit glögg', description: '' },
    g3: { class: 'alkfri', name: 'Äppelglögg', description: '' },
  },
}
const entry = (name: string, rank: number, points: number) => ({ name, rank, points, stars: 0 })

let pushResults: (results: EventResults) => void
let reveal: EventReveal
let guess: Guess | null

beforeEach(() => {
  vi.resetAllMocks()
  reveal = {}
  guess = null
  mocked.subscribeResults.mockImplementation((_e, callback) => {
    pushResults = callback
    callback({})
    return () => {}
  })
  mocked.subscribeReveal.mockImplementation((_e, callback) => {
    callback(reveal)
    return () => {}
  })
  mocked.subscribeOwnGuess.mockImplementation((_e, _u, callback) => {
    callback(guess)
    return () => {}
  })
})

afterEach(cleanup)

const names = () =>
  within(within(screen.getByRole('region', { name: 'Musikquiz' })).getByRole('list'))
    .getAllByRole('listitem')
    .map((li) => li.textContent)

describe('Topplistan på mobilen', () => {
  it('väntar tills avslöjandet börjar', () => {
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={null} final={false} />)
    expect(screen.getByRole('heading', { name: 'Snart dags!' })).toBeInTheDocument()
    expect(screen.getByText(/Håll i glöggen/)).toBeInTheDocument()
  })

  it('utan glöggprovning nämns ingen glögg, inte ens om det finns glöggresultat', () => {
    const quizOnly = { ...config, tasting: false }
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={quizOnly} step={null} final={false} />)
    expect(screen.getByText('Quizledaren avslöjar topplistan. Håll i hatten.')).toBeInTheDocument()
    cleanup()

    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={quizOnly} step={4} final />)
    act(() => pushResults({ leaderboard: { u5: entry('Eva', 1, 2) }, gloggOfEvening: { vanlig: { gId: 'g1', avg: 4 } } }))
    expect(screen.queryByRole('region', { name: 'Glöggprovning' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Musikquiz' })).toBeInTheDocument()
  })

  it('visar plats 5 och nedåt med topp 4 som frågetecken, och följer stegen', () => {
    const { rerender } = render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={0} final={false} />)
    act(() => pushResults({ leaderboard: { u5: entry('Eva', 5, 2), u6: entry('Fia', 6, 1) } }))
    expect(names()).toEqual(['1?', '2?', '3?', '4?', '5Eva · du2 p0', '6Fia1 p0'])
    expect(screen.getByRole('listitem', { current: true })).toHaveTextContent('Eva')
    rerender(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={1} final={false} />)
    act(() => pushResults({ leaderboard: { u4: entry('Dan', 4, 3), u5: entry('Eva', 5, 2), u6: entry('Fia', 6, 1) } }))
    expect(names()).toEqual(['1?', '2?', '3?', '4Dan3 p0', '5Eva · du2 p0', '6Fia1 p0'])
  })

  it('efter sista steget: avsnitten Glöggprovning och Musikquiz', () => {
    reveal = { numbers: { vanlig: { '1': 'g2', '2': 'g1' }, alkfri: { '1': 'g3' } } }
    guess = { map: { '1': 'g2', '2': 'g1' }, locked: true }
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={4} final={false} />)
    act(() =>
      pushResults({
        leaderboard: { u1: entry('Anna', 1, 9), u5: entry('Eva', 2, 2) },
        gloggOfEvening: { vanlig: { gId: 'g1', avg: 4.6 }, alkfri: { gId: 'g3', avg: 4.83 } },
      }),
    )
    const tasting = screen.getByRole('region', { name: 'Glöggprovning' })
    expect(within(tasting).getByRole('heading', { name: 'Glöggprovning' })).toBeInTheDocument()
    // Vinnaren i båda klasserna, tydligt och utan glöggens nummer.
    expect(within(tasting).getByRole('listitem', { name: 'Vinnare vanlig: Portvinsglögg, snitt 4,6 av 5' })).toHaveTextContent('VanligVinnarePortvinsglögg4,6av 5')
    expect(within(tasting).getByRole('listitem', { name: 'Vinnare alkoholfri: Äppelglögg, snitt 4,8 av 5' })).toBeInTheDocument()
    expect(tasting).not.toHaveTextContent(/nr \d · snitt/)
    expect(tasting).toHaveTextContent('Gissa glöggen')
    expect(tasting).toHaveTextContent('Du gissade 2 av 2 rätt – snyggt!')
    expect(within(screen.getByRole('region', { name: 'Musikquiz' })).getByRole('heading', { name: 'Musikquiz' })).toBeInTheDocument()
    expect(names()).toEqual(['1Anna9 p0', '2Eva · du2 p0'])
  })

  it('Alla glögger: hela listan per klass, högst snitt först', () => {
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={4} final />)
    act(() =>
      pushResults({
        leaderboard: { u5: entry('Eva', 1, 2) },
        gloggOfEvening: { vanlig: { gId: 'g1', avg: 4.6 } },
        gloggRanking: { vanlig: { g2: 3.25, g1: 4.6 }, alkfri: { g3: 4.83 } },
      }),
    )
    const vanlig = screen.getByRole('region', { name: 'Alla glögger vanlig' })
    expect(within(vanlig).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Portvinsglögg4,6', '2' + (config.gloggs?.g2?.name ?? '') + '3,3'])
    expect(screen.getByRole('region', { name: 'Alla glögger alkoholfri' })).toHaveTextContent('Äppelglögg4,8')
  })

  it('Kvällens glögg visar båda klasserna för alla, också en klass utan betyg', () => {
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={4} final />)
    act(() => pushResults({ leaderboard: { u5: entry('Eva', 1, 2) }, gloggOfEvening: { vanlig: { gId: 'g1', avg: 4 } } }))
    const tasting = screen.getByRole('region', { name: 'Glöggprovning' })
    expect(tasting).toHaveTextContent('AlkoholfriInga betyg')
  })

  it('facit för Gissa glöggen visar varje nummer, rätt glögg och vad gästen gissade', () => {
    reveal = { numbers: { vanlig: { '1': 'g2', '2': 'g1' } } }
    guess = { map: { '1': 'g1', '2': 'g2' }, locked: true }
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={4} final />)
    act(() => pushResults({ leaderboard: { u5: entry('Eva', 1, 2) }, gloggOfEvening: { vanlig: { gId: 'g1', avg: 4 } } }))
    expect(screen.getByText('Du gissade 0 av 2 rätt.')).toBeInTheDocument()
    const facit = screen.getByText('Visa facit').closest('details')!
    expect(within(facit).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'nr 1Vit glögg · du gissade PortvinsglöggFel',
      'nr 2Portvinsglögg · du gissade Vit glöggFel',
    ])
  })

  it('visar stjärnorna bredvid poängen', () => {
    render(<Leaderboard eventId="demo" uid="u5" guestClass="vanlig" config={config} step={4} final />)
    act(() => pushResults({ leaderboard: { u1: { name: 'Anna', rank: 1, points: 9, stars: 7 }, u5: { name: 'Eva', rank: 2, points: 2, stars: 1 } } }))
    expect(names()).toEqual(['1Anna9 p7', '2Eva · du2 p1'])
    expect(screen.getByLabelText('7 stjärnor')).toBeInTheDocument()
    expect(screen.getByLabelText('1 stjärna')).toBeInTheDocument()
  })

  it('sortedRows: placering, sedan poäng, stjärnor och namn', () => {
    expect(
      sortedRows({ a: entry('Örjan', 2, 3), b: entry('Åsa', 2, 3), c: entry('Bo', 1, 5) }).map((r) => r.name),
    ).toEqual(['Bo', 'Åsa', 'Örjan'])
  })
})
