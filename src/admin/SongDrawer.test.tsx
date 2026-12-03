import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EventConfig } from '../types'
import { quizPlan } from './quiz'
import { SongDrawer, songOverview } from './SongDrawer'

const song = (order: number, title: string, artist: string) => ({ order, spotifyUri: 'spotify:track:x', startMs: 0, secondsPerQuestion: 20, title, artist })
const q = (songId: string, order: number) => ({ songId, order, text: `Fråga ${order}`, answerType: 'text' as const, options: { A: 'a', B: 'b', C: 'c', D: 'd' } })
const config: EventConfig = {
  name: 'Test',
  joinOpen: false,
  songs: { s1: song(1, 'Last Christmas', 'Wham!'), s2: song(2, 'Feliz Navidad', 'José Feliciano'), s3: song(3, 'Jingle Bell Rock', 'Bobby Helms') },
  questions: { q1: q('s1', 1), q2: q('s1', 2), q3: q('s2', 3), q4: q('s3', 4) },
  thread: { songIds: { s2: true, s3: true }, durationMs: 120_000, medleyMs: 10_000 },
}
const plan = quizPlan(config)
const at = (qId: string) => plan.find((p) => p.qId === qId)!

afterEach(cleanup)

describe('songOverview', () => {
  it('spelade, nu och kommande, med antal frågor per låt', () => {
    const rows = songOverview(plan, at('q3'), 'open')
    expect(rows.map((r) => [r.cue.songId, r.questions, r.status])).toEqual([
      ['s1', 2, 'played'],
      ['s2', 1, 'now'],
      ['s3', 1, 'later'],
    ])
  })

  it('innan låten har startats står den näst på tur', () => {
    expect(songOverview(plan, at('q1'), 'idle').map((r) => r.status)).toEqual(['next', 'later', 'later'])
  })

  it('alla frågor klara: allt är spelat', () => {
    expect(songOverview(plan, null, 'closed').map((r) => r.status)).toEqual(['played', 'played', 'played'])
  })
})

describe('Låtlista (admin)', () => {
  it('fälls ut med alla titlar och status, och stängs med Escape', () => {
    render(<SongDrawer config={config} plan={plan} current={at('q3')} state="playing" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Låtlista' }))
    const drawer = screen.getByRole('dialog', { name: 'Låtlista' })
    expect(drawer).toHaveTextContent('1 av 3 spelade')
    const items = within(drawer).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Last Christmas – Wham!')
    expect(items[0]).toHaveTextContent('2 frågor')
    expect(items[0]).toHaveTextContent('Spelad')
    expect(items[1]).toHaveTextContent('Feliz Navidad – José Feliciano')
    expect(items[1]).toHaveTextContent('Nu')
    expect(items[1]).toHaveTextContent('Röd tråd 1/2')
    expect(items[1]).toHaveAttribute('aria-current', 'true')
    expect(items[2]).toHaveTextContent('Jingle Bell Rock – Bobby Helms')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Hoppa hit', () => {
  it('ställer quizet på låtens första fråga och stänger listan', () => {
    const onJump = vi.fn()
    render(<SongDrawer config={config} plan={plan} current={at('q1')} state="playing" onJump={onJump} />)
    fireEvent.click(screen.getByRole('button', { name: 'Låtlista' }))
    // Låten som spelas nu kan man inte hoppa till.
    expect(screen.queryByRole('button', { name: 'Hoppa till låt 1' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hoppa till låt 3' }))
    expect(onJump).toHaveBeenCalledWith('q4')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('frågar först när en fråga är öppen', () => {
    const onJump = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<SongDrawer config={config} plan={plan} current={at('q3')} state="open" onJump={onJump} />)
    fireEvent.click(screen.getByRole('button', { name: 'Låtlista' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hoppa till låt 1' }))
    expect(confirm).toHaveBeenCalledWith('En fråga är öppen. Hoppa till låt 1 ändå?')
    expect(onJump).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('utan onJump finns inga hoppknappar', () => {
    render(<SongDrawer config={config} plan={plan} current={at('q3')} state="playing" />)
    fireEvent.click(screen.getByRole('button', { name: 'Låtlista' }))
    expect(screen.queryByRole('button', { name: /Hoppa till/ })).not.toBeInTheDocument()
  })
})
