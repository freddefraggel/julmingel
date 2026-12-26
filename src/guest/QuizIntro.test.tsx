import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EventConfig } from '../types'
import { QuizIntro } from './QuizIntro'

const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
const base: EventConfig = {
  name: 'Test',
  joinOpen: true,
  songs: { s1: { order: 1, spotifyUri: TRACK, startMs: 0, secondsPerQuestion: 20 } },
  questions: {
    q1: { songId: 's1', order: 1, text: 'Artist?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
  },
}

afterEach(cleanup)

describe('exempel på en quizfråga', () => {
  it('visar en exempelfråga och förklarar nedräkningen, stjärnorna och svaren', () => {
    render(<QuizIntro config={base} onBack={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Så går en fråga till' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Exempelfråga' })).toHaveTextContent('Vem sjunger låten?')
    expect(screen.getByText('Nedräkningen.')).toBeInTheDocument()
    expect(screen.getByText('Stjärnor för snabbhet.')).toBeInTheDocument()
    expect(screen.getByText('Tryck på ett svar.')).toBeInTheDocument()
    expect(screen.getByText('Rätt svar ger 2 poäng.')).toBeInTheDocument()
    // Inget i exemplet går att trycka på – bara Tillbaka.
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Tillbaka'])
  })

  it('tar bara med årtal, karta och Röd tråd när kvällen har sådana frågor', () => {
    render(<QuizIntro config={base} onBack={vi.fn()} />)
    expect(screen.queryByText('Årtalsfrågor:')).not.toBeInTheDocument()
    expect(screen.queryByText('Kartfrågor:')).not.toBeInTheDocument()
    expect(screen.queryByText('Röd tråd:')).not.toBeInTheDocument()
    cleanup()

    const all: EventConfig = {
      ...base,
      questions: {
        ...base.questions,
        q2: { songId: 's1', order: 2, text: 'År?', answerType: 'year', options: { min: 1970, max: 1990 } },
        q3: { songId: 's1', order: 3, text: 'Var?', answerType: 'map', options: { region: 'europe' } },
      },
    }
    render(<QuizIntro config={all} onBack={vi.fn()} />)
    expect(screen.getByText('Årtalsfrågor:')).toBeInTheDocument()
    expect(screen.getByText('Kartfrågor:')).toBeInTheDocument()
  })

  it('Tillbaka går till startsidan', () => {
    const onBack = vi.fn()
    render(<QuizIntro config={base} onBack={onBack} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tillbaka' }))
    expect(onBack).toHaveBeenCalled()
  })
})
