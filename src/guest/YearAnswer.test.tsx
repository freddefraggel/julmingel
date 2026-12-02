import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { YearQuestion } from '../types'
import { YEAR_SAVE_DELAY_MS, YearAnswer } from './YearAnswer'

const question: YearQuestion = {
  songId: 's1',
  order: 1,
  text: 'Vilket år kom låten?',
  answerType: 'year',
  options: { min: 1975, max: 1995 },
}

let onSave: ReturnType<typeof vi.fn<(year: number) => Promise<void>>>

function renderYear(saved: number | null = null, q: YearQuestion = question) {
  return render(<YearAnswer question={q} saved={saved} onSave={onSave} error={null} />)
}

const value = () => screen.getByText('Ditt svar').previousElementSibling!.textContent

/** Tidslinjen är 200 px bred med vänsterkanten vid x = 0. */
function trackAt200px() {
  const track = screen.getByTestId('year-track')
  track.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 72, right: 200, bottom: 72, x: 0, y: 0, toJSON: () => ({}) })
  return track
}

beforeEach(() => {
  vi.useFakeTimers()
  onSave = vi.fn(() => Promise.resolve())
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Årtalsfrågan på gästens mobil', () => {
  it('börjar på tidslinjens första år (min), med årtal vid ändarna och poängrutorna', () => {
    renderYear()
    expect(value()).toBe('1975')
    expect(screen.getByLabelText('Välj årtal')).toHaveValue('1975')
    // Inget sparas förrän gästen trycker, drar eller använder −/+.
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Ett år tidigare' })).toBeDisabled()
    expect(screen.getAllByText('1975').length).toBeGreaterThan(0)
    expect(screen.getByText('1995')).toBeInTheDocument()
    expect(screen.getByLabelText('Poäng')).toHaveTextContent('3 pExakt rätt2 p1 år ifrån1 p2 år ifrån')
  })

  it('börjar på gästens sparade svar efter en omladdning, och visar Sparat', () => {
    renderYear(1990)
    expect(value()).toBe('1990')
    expect(screen.getByRole('status')).toHaveTextContent('Sparat – du kan ändra tills tiden är ute')
  })

  it('följer det sparade svaret när det kommer in efter att sidan visats', () => {
    const { rerender } = renderYear(null)
    rerender(<YearAnswer question={question} saved={1980} onSave={onSave} error={null} />)
    expect(value()).toBe('1980')
  })

  it('− och + ändrar ett år och sparar direkt', () => {
    renderYear()
    fireEvent.click(screen.getByRole('button', { name: 'Ett år senare' }))
    expect(value()).toBe('1976')
    expect(onSave).toHaveBeenLastCalledWith(1976)
    fireEvent.click(screen.getByRole('button', { name: 'Ett år senare' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ett år tidigare' }))
    expect(onSave).toHaveBeenLastCalledWith(1976)
    expect(onSave).toHaveBeenCalledTimes(3)
  })

  it('stannar vid tidslinjens ändar', () => {
    renderYear(1995)
    expect(screen.getByRole('button', { name: 'Ett år senare' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Ett år senare' }))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('medan gästen drar sparas det senaste året minst var 300:e ms', () => {
    renderYear()
    const range = screen.getByLabelText('Välj årtal')
    fireEvent.change(range, { target: { value: '1980' } })
    act(() => vi.advanceTimersByTime(200))
    fireEvent.change(range, { target: { value: '1982' } })
    act(() => vi.advanceTimersByTime(99))
    expect(onSave).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(1982)
    // Fortsatt dragning: nästa sparning senast 300 ms senare, med det senaste året.
    fireEvent.change(range, { target: { value: '1983' } })
    fireEvent.change(range, { target: { value: '1984' } })
    act(() => vi.advanceTimersByTime(YEAR_SAVE_DELAY_MS))
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSave).toHaveBeenLastCalledWith(1984)
  })

  it('när gästen släpper fingret sparas året direkt', () => {
    renderYear()
    const track = trackAt200px()
    fireEvent.pointerDown(track, { clientX: 0, pointerId: 1 })
    fireEvent.pointerMove(track, { clientX: 40, pointerId: 1 })
    fireEvent.pointerUp(track, { pointerId: 1 })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(1979)
    act(() => vi.advanceTimersByTime(1_000))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('trycka och dra var som helst på tidslinjen väljer år där fingret är', () => {
    renderYear()
    const track = trackAt200px()
    fireEvent.pointerDown(track, { clientX: 0, pointerId: 1 })
    expect(value()).toBe('1975')
    fireEvent.pointerMove(track, { clientX: 100, pointerId: 1 })
    expect(value()).toBe('1985')
    fireEvent.pointerMove(track, { clientX: 500, pointerId: 1 })
    expect(value()).toBe('1995')
    fireEvent.pointerUp(track, { pointerId: 1 })
    // Utan nedtryckt finger händer inget.
    fireEvent.pointerMove(track, { clientX: 0, pointerId: 1 })
    expect(value()).toBe('1995')
    act(() => vi.advanceTimersByTime(YEAR_SAVE_DELAY_MS))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(1995)
  })

  it('tar tiden slut medan gästen drar skickas det senaste året ändå, en gång (reglerna nekar det om det är för sent)', () => {
    const { unmount } = renderYear()
    fireEvent.change(screen.getByLabelText('Välj årtal'), { target: { value: '1980' } })
    unmount()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(1980)
    act(() => vi.advanceTimersByTime(1_000))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('inget väntar: inget skickas när komponenten försvinner', () => {
    const { unmount } = renderYear(1985)
    unmount()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('skickar inte samma år igen', () => {
    renderYear(1985)
    fireEvent.change(screen.getByLabelText('Välj årtal'), { target: { value: '1985' } })
    act(() => vi.advanceTimersByTime(YEAR_SAVE_DELAY_MS))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('bred tidslinje: ett streck vart femte år', () => {
    const { container } = renderYear(null, { ...question, options: { min: 1950, max: 2020 } })
    expect(container.querySelectorAll('.year-timeline__tick')).toHaveLength(15)
    expect(value()).toBe('1950')
  })

  it('visar felet när svaret inte kom fram', () => {
    render(<YearAnswer question={question} saved={null} onSave={onSave} error="Svaret kom inte fram. Tiden kan vara ute." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Svaret kom inte fram')
  })
})
