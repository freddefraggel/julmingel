import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import type { EventConfig, EventSecret, LiveState } from '../types'
import PrepareEvening from './PrepareEvening'
import { problems, toDraft, toPayload } from './preparation'
import { quizControl, quizPlan } from './quiz'

/**
 * Testkvällen i scripts/testkvall.json (npm run seed:test, #135): stämmer den
 * med typerna, går den att öppna och spara på Förbered kvällen, och går quizet
 * att stega igenom?
 */

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  getTrackInfo: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../data', () => ({
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  savePlayerConfig: vi.fn(() => Promise.resolve()),
  subscribePlayerConfig: vi.fn(() => () => {}),
  subscribeLivePlayer: vi.fn(() => () => {}),
  loadPreparation: vi.fn(),
  newConfigId: vi.fn(),
  savePreparation: vi.fn(() => Promise.resolve()),
  setGloggImage: vi.fn(),
  subscribeAssets: vi.fn(),
  removeAsset: vi.fn(),
  saveAsset: vi.fn(),
  touchEventIndex: vi.fn(() => Promise.resolve()),
}))

type TestEvent = { config: EventConfig; assets: Record<string, string>; secret: EventSecret; live: LiveState }
const event = JSON.parse(readFileSync(join(import.meta.dirname, '../../scripts/testkvall.json'), 'utf8')) as TestEvent
const saved = { config: event.config, joinCode: event.secret.joinCode, numbers: event.secret.numbers ?? null, correct: event.secret.correct ?? null }

afterEach(cleanup)

describe('testkvällen (scripts/testkvall.json)', () => {
  it('har det som beskrivs: 10 frågor till 6 låtar, 5 glögger, koden testglogg', () => {
    expect(Object.keys(event.config.questions!)).toHaveLength(10)
    expect(Object.keys(event.config.songs!)).toHaveLength(6)
    expect(Object.keys(event.config.gloggs!)).toHaveLength(5)
    expect(event.secret.joinCode).toBe('testglogg')
    const types = Object.values(event.config.questions!).map((q) => q.answerType)
    expect(new Set(types)).toEqual(new Set(['text', 'image', 'year']))
  })

  it('bilderna är WebP-data-URL:er, och alla bilder som glögger och bildsvar pekar på finns', () => {
    for (const url of Object.values(event.assets)) expect(url).toMatch(/^data:image\/webp;base64,UklGR/)
    const used = [
      ...Object.values(event.config.gloggs!).map((g) => g.imageId),
      ...Object.values(event.config.questions!).flatMap((q) => (q.answerType === 'image' ? Object.values(q.options) : [])),
    ]
    for (const id of used) expect(event.assets).toHaveProperty([id!])
  })

  it('Förbered kvällen: inga fel att rätta, och att spara ger samma frågor, låtar och facit tillbaka', () => {
    const draft = toDraft(saved, 'testkvall')
    expect(problems(draft)).toEqual([])
    const payload = toPayload(draft)
    expect(payload['config/questions']).toEqual(event.config.questions)
    expect(payload['config/songs']).toEqual(event.config.songs)
    expect(payload['secret/correct']).toEqual(event.secret.correct)
    expect(payload['secret/joinCode']).toBe('testglogg')
  })

  it('Förbered kvällen öppnar kvällen med alla låtar och visar maxpoängen', async () => {
    vi.mocked(data.loadPreparation).mockResolvedValue({ ...saved, stage: 'lobby' })
    vi.mocked(data.subscribeAssets).mockImplementation((_e, callback) => {
      callback(event.assets)
      return () => {}
    })
    render(
      <MemoryRouter initialEntries={['/admin/forbered?e=testkvall']}>
        <PrepareEvening />
      </MemoryRouter>,
    )
    // 6 frågor A–D à 2 p och 4 årtal à 3 p.
    expect(await screen.findByRole('heading', { name: 'Musikquiz · 6 låtar · 10 frågor · max 24 p' })).toBeInTheDocument()
    const songs = within(screen.getByRole('list', { name: 'Låtar i spelordning' })).getAllByRole('listitem')
    expect(songs.map((li) => li.querySelector('.song-list__name')?.textContent)).toEqual([
      'Last Christmas',
      'All I Want for Christmas Is You',
      "Rockin' Around The Christmas Tree",
      'Feliz Navidad',
      'Jingle Bell Rock',
      "It's Beginning to Look a Lot like Christmas",
    ])
    // Bilderna kommer fram: glöggernas och bildsvarens bilder ligger i kvällens assets.
    fireEvent.click(screen.getByRole('button', { name: /Feliz Navidad/ }))
    await waitFor(() => expect(document.querySelectorAll('.answer--image img').length).toBeGreaterThan(0))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('quizet går att stega igenom alla tio frågor, med en Spela låt per låt', () => {
    const plan = quizPlan(event.config)
    expect(plan.map((p) => p.qId)).toEqual(['q01', 'q02', 'q03', 'q04', 'q05', 'q06', 'q07', 'q08', 'q09', 'q10'])
    let quiz: { state: string; qId?: string } = event.live.quiz!
    const shown: string[] = []
    let plays = 0
    for (let step = 0; step < 40; step++) {
      const control = quizControl(plan, quiz, quiz.state === 'open' ? 10 : null)
      const action = control.primary
      if (action.kind === 'play') {
        plays += 1
        quiz = { state: 'playing', qId: action.target.qId }
      } else if (action.kind === 'open') {
        shown.push(action.target.qId)
        quiz = { state: 'open', qId: action.target.qId }
      } else if (quiz.state === 'open') {
        // Tiden är ute: kontrollpanelen stänger frågan.
        quiz = { state: 'closed', qId: quiz.qId }
      } else {
        expect(action.label).toBe('Alla frågor klara – starta rättningen när ni vill')
        break
      }
    }
    expect(shown).toEqual(plan.map((p) => p.qId))
    expect(plays).toBe(6)
  })
})
