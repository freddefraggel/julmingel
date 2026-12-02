import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import { stopMedley } from '../medley'
import * as spotify from '../spotify'
import type { Preparation } from '../data'
import type { Question, Song, ThreadConfig, ThreadSecret } from '../types'
import PrepareEvening from './PrepareEvening'

// Kortet Röd tråd på Förbered kvällen (#173), med sidan runt omkring.

vi.mock('../spotify', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../spotify')>()),
  getTrackInfo: vi.fn(() => Promise.resolve(null)),
  startSong: vi.fn(),
  pause: vi.fn(() => Promise.resolve()),
}))

vi.mock('../data', () => ({
  savePlayerConfig: vi.fn(() => Promise.resolve()),
  subscribePlayerConfig: vi.fn(() => () => {}),
  subscribeLivePlayer: vi.fn(() => () => {}),
  newPlayerRequestId: vi.fn(() => 'r1'),
  sendPlayerRequest: vi.fn(() => Promise.resolve()),
  writePlayerStatus: vi.fn(() => Promise.resolve()),
  loadPreparation: vi.fn(),
  newConfigId: vi.fn(),
  savePreparation: vi.fn(),
  saveThread: vi.fn(),
  removeThread: vi.fn(),
  setGloggImage: vi.fn(),
  subscribeAssets: vi.fn(),
  removeAsset: vi.fn(),
  saveAsset: vi.fn(),
  touchEventIndex: vi.fn(() => Promise.resolve()),
}))

const mocked = vi.mocked(data)
const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'

/** Nio låtar med en fråga var (2 p), alltså max 18 p utan tråd. */
function prep(thread?: { config: ThreadConfig; secret: ThreadSecret }): Preparation {
  const songs: Record<string, Song> = {}
  const questions: Record<string, Question> = {}
  const correct: Record<string, 'A'> = {}
  for (let i = 1; i <= 9; i++) {
    songs[`s${i}`] = { order: i, spotifyUri: TRACK, title: `Song ${i}`, artist: `Artist ${i}`, startMs: 0, secondsPerQuestion: 30 }
    questions[`q${i}`] = { songId: `s${i}`, order: i, text: `Fråga ${i}?`, answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } }
    correct[`q${i}`] = 'A'
  }
  return {
    config: {
      name: 'Julmingel',
      joinOpen: false,
      criteria: { c1: { name: 'Julkänsla', order: 1, lowIsGood: false } },
      songs,
      questions,
      ...(thread ? { thread: thread.config } : {}),
    },
    joinCode: 'glogg',
    numbers: null,
    correct,
    stage: 'lobby',
    thread: thread?.secret ?? null,
  }
}

const savedThread = (ids: string[]) => ({
  config: { songIds: Object.fromEntries(ids.map((id) => [id, true as const])), durationMs: 120_000, medleyMs: 10_000 },
  secret: {
    answer: 'En färg i titeln',
    accepted: { a1: 'färg i titeln' },
    titles: Object.fromEntries(ids.map((id) => [id, `Titel ${id}`])),
  },
})

async function open(p: Preparation) {
  mocked.loadPreparation.mockResolvedValue(p)
  render(
    <MemoryRouter initialEntries={['/admin/forbered?e=demo']}>
      <PrepareEvening />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Glögger' })
}

const card = () => screen.getByRole('heading', { name: 'Röd tråd' }).closest('.card') as HTMLElement
const quizHeading = () => screen.getByRole('heading', { name: /^Musikquiz/ })
const song = (n: number) => within(card()).getByRole('checkbox', { name: new RegExp(`Song ${n} – Artist ${n}$`) })
const warnings = () => within(card()).queryAllByRole('note').map((n) => n.textContent)

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  mocked.subscribeAssets.mockReturnValue(() => {})
  mocked.savePreparation.mockResolvedValue()
  mocked.saveThread.mockResolvedValue()
  mocked.removeThread.mockResolvedValue()
  mocked.removeAsset.mockResolvedValue()
  mocked.touchEventIndex.mockResolvedValue()
  let n = 0
  mocked.newConfigId.mockImplementation((_e, kind) => `ny-${kind}-${++n}`)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Röd tråd på Förbered kvällen', () => {
  it('utan tråd: inget formulär, maxpoängen utan tråd och inget skrivs', async () => {
    await open(prep())
    expect(quizHeading()).toHaveTextContent('Musikquiz · 9 låtar · 9 frågor · max 18 p')
    expect(within(card()).getByRole('button', { name: '+ Lägg till röd tråd' })).toBeInTheDocument()
    expect(within(card()).queryByRole('button', { name: 'Spara tråden' })).not.toBeInTheDocument()
    expect(mocked.saveThread).not.toHaveBeenCalled()
    expect(mocked.removeThread).not.toHaveBeenCalled()
  })

  it('lägger till en tråd och sparar bara config/thread och secret/thread', async () => {
    await open(prep())
    fireEvent.click(within(card()).getByRole('button', { name: '+ Lägg till röd tråd' }))
    expect(within(card()).getByText(/kvällens max 18 \+ 7 = 25 p/)).toBeInTheDocument()

    fireEvent.change(within(card()).getByLabelText('Den röda tråden (facit, visas vid avslöjandet)'), {
      target: { value: ' En färg i titeln ' },
    })
    const accepted = within(card()).getByLabelText(/^Godkända svar/)
    fireEvent.change(accepted, { target: { value: 'färg i titeln' } })
    fireEvent.keyDown(accepted, { key: 'Enter' })
    fireEvent.change(accepted, { target: { value: 'färger' } })
    fireEvent.keyDown(accepted, { key: 'Enter' })
    fireEvent.change(accepted, { target: { value: 'fel' } })
    fireEvent.keyDown(accepted, { key: 'Enter' })
    fireEvent.click(within(card()).getByRole('button', { name: 'Ta bort fel' }))

    for (const n of [2, 4, 6, 8]) fireEvent.click(song(n))
    expect(warnings()).toEqual([])
    expect(within(card()).getByText('4 av 9 valda · rekommenderat 4–6')).toBeInTheDocument()

    expect(within(card()).getByLabelText('Titel vid avslöjandet för låt 2')).toHaveValue('Song 2 – Artist 2')
    fireEvent.change(within(card()).getByLabelText('Titel vid avslöjandet för låt 2'), { target: { value: 'Blue Christmas – Elvis' } })
    expect(within(card()).getByLabelText('Tid för tråd-frågan (sekunder)')).toHaveValue('120')
    expect(within(card()).getByLabelText('Trådmedley, sekunder per låt')).toHaveValue('10')
    fireEvent.change(within(card()).getByLabelText('Tid för tråd-frågan (sekunder)'), { target: { value: '90 s' } })
    fireEvent.change(within(card()).getByLabelText('Trådmedley, sekunder per låt'), { target: { value: '12' } })

    fireEvent.click(within(card()).getByRole('button', { name: 'Spara tråden' }))
    expect(await within(card()).findByText('Tråden är sparad')).toBeInTheDocument()
    expect(mocked.saveThread).toHaveBeenCalledWith(
      'demo',
      { songIds: { s2: true, s4: true, s6: true, s8: true }, durationMs: 90_000, medleyMs: 12_000 },
      {
        answer: 'En färg i titeln',
        accepted: { a1: 'färg i titeln', a2: 'färger' },
        titles: { s2: 'Blue Christmas – Elvis', s4: 'Song 4 – Artist 4', s6: 'Song 6 – Artist 6', s8: 'Song 8 – Artist 8' },
      },
    )
    expect(mocked.savePreparation).not.toHaveBeenCalled()
    expect(quizHeading()).toHaveTextContent('max 25 p')
    expect(within(card()).getByRole('button', { name: 'Spara tråden' })).toBeDisabled()
  })

  it('varnar för färre än 4 låtar, första och sista låten och två trådlåtar i rad', async () => {
    await open(prep(savedThread(['s1', 's2', 's9'])))
    expect(quizHeading()).toHaveTextContent('max 25 p')
    expect(warnings()).toEqual([
      'Färre än 4 låtar i tråden',
      'Quizets första och sista låt ingår i tråden',
      'Två trådlåtar i rad: låt 1 och 2',
    ])
    fireEvent.click(song(1))
    fireEvent.click(song(3))
    expect(warnings()).toEqual(['Färre än 4 låtar i tråden', 'Quizets sista låt ingår i tråden', 'Två trådlåtar i rad: låt 2 och 3'])
    for (const n of [5, 7, 8, 9]) fireEvent.click(song(n))
    // s2, s3, s5, s7, s8: fem låtar, sista låten borttagen.
    expect(warnings()).toEqual(['Två trådlåtar i rad: låt 2 och 3, låt 7 och 8'])
    for (const n of [4, 6]) fireEvent.click(song(n))
    expect(warnings()).toContain('Fler än 6 låtar i tråden')
  })

  it('varningarna hindrar inte att tråden sparas', async () => {
    await open(prep(savedThread(['s4', 's6', 's8'])))
    fireEvent.click(song(1))
    fireEvent.click(within(card()).getByRole('button', { name: 'Spara tråden' }))
    await within(card()).findByText('Tråden är sparad')
    expect(mocked.saveThread.mock.calls[0]![1].songIds).toEqual({ s1: true, s4: true, s6: true, s8: true })
  })

  it('sparar inte utan facit, låtar eller giltiga tider och säger vad', async () => {
    await open(prep())
    fireEvent.click(within(card()).getByRole('button', { name: '+ Lägg till röd tråd' }))
    fireEvent.change(within(card()).getByLabelText('Tid för tråd-frågan (sekunder)'), { target: { value: 'två minuter' } })
    fireEvent.change(within(card()).getByLabelText('Trådmedley, sekunder per låt'), { target: { value: '0' } })
    fireEvent.click(within(card()).getByRole('button', { name: 'Spara tråden' }))
    const alert = within(card()).getByRole('alert')
    expect(alert).toHaveTextContent('Skriv den röda tråden (facit).')
    expect(alert).toHaveTextContent('Välj minst en låt i tråden.')
    expect(alert).toHaveTextContent('Tid för tråd-frågan ska vara 10–600 sekunder.')
    expect(alert).toHaveTextContent('Trådmedleyt ska vara 3–60 sekunder per låt.')
    expect(mocked.saveThread).not.toHaveBeenCalled()
  })

  it('en osparad låt kan inte ingå i en sparad tråd', async () => {
    await open(prep(savedThread(['s2', 's4', 's6', 's8'])))
    fireEvent.click(screen.getByRole('button', { name: '+ Ny låt' }))
    fireEvent.click(within(card()).getByRole('checkbox', { name: /Låt 10$/ }))
    fireEvent.click(within(card()).getByRole('button', { name: 'Spara tråden' }))
    expect(within(card()).getByRole('alert')).toHaveTextContent('Spara kvällen först, så att alla låtar i tråden finns sparade.')
    expect(mocked.saveThread).not.toHaveBeenCalled()
  })

  it('Ta bort tråden tar bort config/thread och secret/thread och maxpoängen blir som förut', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await open(prep(savedThread(['s2', 's4', 's6', 's8'])))
    expect(within(card()).getByLabelText('Den röda tråden (facit, visas vid avslöjandet)')).toHaveValue('En färg i titeln')
    expect(within(card()).getByLabelText('Titel vid avslöjandet för låt 4')).toHaveValue('Titel s4')
    fireEvent.click(within(card()).getByRole('button', { name: 'Ta bort tråden' }))
    expect(confirm).toHaveBeenCalled()
    expect(await within(card()).findByText('Tråden är borttagen.')).toBeInTheDocument()
    expect(mocked.removeThread).toHaveBeenCalledWith('demo')
    expect(mocked.saveThread).not.toHaveBeenCalled()
    expect(mocked.savePreparation).not.toHaveBeenCalled()
    expect(quizHeading()).toHaveTextContent('max 18 p')
    expect(within(card()).getByRole('button', { name: '+ Lägg till röd tråd' })).toBeInTheDocument()
  })

  it('Ta bort tråden gör inget om admin ångrar sig', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await open(prep(savedThread(['s2', 's4', 's6', 's8'])))
    fireEvent.click(within(card()).getByRole('button', { name: 'Ta bort tråden' }))
    expect(mocked.removeThread).not.toHaveBeenCalled()
    expect(quizHeading()).toHaveTextContent('max 25 p')
  })

  it('Spara kvällen rör inte tråden när inga trådlåtar tas bort', async () => {
    await open(prep(savedThread(['s2', 's4', 's6', 's8'])))
    fireEvent.change(screen.getByLabelText('Namn'), { target: { value: 'Glöggkväll' } })
    fireEvent.click(screen.getByRole('button', { name: 'Spara' }))
    await screen.findByText('Sparat')
    const changes = mocked.savePreparation.mock.calls[0]![1]
    expect(Object.keys(changes).filter((k) => k.includes('thread'))).toEqual([])
    expect(Object.keys(changes)).not.toContain('config')
    expect(Object.keys(changes)).not.toContain('secret')
  })

  it('Spara kvällen tar bort en borttagen låt ur tråden i samma update()', async () => {
    await open(prep(savedThread(['s2', 's4', 's6', 's8'])))
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort låt 4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Spara' }))
    await screen.findByText('Sparat')
    expect(mocked.savePreparation).toHaveBeenCalledTimes(1)
    const changes = mocked.savePreparation.mock.calls[0]![1]
    expect(changes['config/songs']).not.toHaveProperty('s4')
    expect(Object.fromEntries(Object.entries(changes).filter(([k]) => k.includes('thread')))).toEqual({
      'config/thread/songIds/s4': null,
      'config/thread/startMs/s4': null,
      'secret/thread/titles/s4': null,
    })
    expect(Object.keys(changes)).not.toContain('config')
    expect(Object.keys(changes)).not.toContain('secret')
    // Tråden finns kvar med tre låtar, och maxpoängen har tråden med.
    expect(quizHeading()).toHaveTextContent('Musikquiz · 8 låtar · 8 frågor · max 23 p')
    await waitFor(() => expect(warnings()).toContain('Färre än 4 låtar i tråden'))
    expect(mocked.saveThread).not.toHaveBeenCalled()
  })

  it('Testa medleyt spelar trådlåtarna med starttiderna i formuläret, också osparade', async () => {
    await open(prep(savedThread(['s2', 's4'])))
    fireEvent.change(within(card()).getByLabelText('Medley från, låt 2'), { target: { value: '1:05' } })
    fireEvent.click(within(card()).getByRole('button', { name: 'Testa medleyt' }))
    await waitFor(() => expect(vi.mocked(spotify.startSong)).toHaveBeenCalled())
    // Första trådlåten (s2) startar på 1:05 från formuläret, inte på låtens vanliga starttid.
    expect(vi.mocked(spotify.startSong).mock.calls[0]![0]).toMatchObject({ songId: 's2', startMs: 65_000 })
    await stopMedley('demo')
  })
})
