import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as data from '../data'
import * as spotify from '../spotify'
import type { Preparation } from '../data'
import PrepareEvening from './PrepareEvening'

// Låtinfo hämtas från Spotify när en länk klistras in; här svarar ingen.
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
  setGloggImage: vi.fn(),
  subscribeAssets: vi.fn(),
  removeAsset: vi.fn(),
  saveAsset: vi.fn(),
  touchEventIndex: vi.fn(() => Promise.resolve()),
}))

const mocked = vi.mocked(data)

const preparation: Preparation = {
  config: {
    name: 'Julmingel',
    joinOpen: true,
    gloggs: {
      g1: { class: 'vanlig', name: 'Röd', description: 'Kanel' },
      g2: { class: 'vanlig', name: 'Vit', description: '', imageId: 'i2' },
      g3: { class: 'alkfri', name: 'Äpple', description: '' },
    },
    criteria: { c1: { name: 'Julkänsla', order: 1, lowIsGood: false } },
  },
  joinCode: 'glogg',
  numbers: { vanlig: { '1': 'g1', '2': 'g2' }, alkfri: { '1': 'g3' } },
  correct: null,
  stage: 'lobby',
}

async function open(prep: Preparation = preparation) {
  mocked.loadPreparation.mockResolvedValue(prep)
  render(
    <MemoryRouter initialEntries={['/admin/forbered?e=demo']}>
      <PrepareEvening />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Glögger' })
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Spara' }))
const savedChanges = () => mocked.savePreparation.mock.calls[0]![1] as Record<string, unknown>

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  mocked.subscribeAssets.mockReturnValue(() => {})
  mocked.savePreparation.mockResolvedValue()
  mocked.removeAsset.mockResolvedValue()
  let n = 0
  mocked.newConfigId.mockImplementation((_e, kind) => `ny-${kind}-${++n}`)
})

afterEach(cleanup)

describe('Förbered kvällen', () => {
  it('ber admin välja kväll när ingen är vald', () => {
    render(
      <MemoryRouter initialEntries={['/admin/forbered']}>
        <PrepareEvening />
      </MemoryRouter>,
    )
    expect(screen.getByText('Välj först vilken kväll du vill förbereda.')).toBeInTheDocument()
    expect(mocked.loadPreparation).not.toHaveBeenCalled()
  })

  it('visar glöggerna i serveringsordning per klass, med antal i flikarna', async () => {
    await open()
    expect(screen.getByLabelText('Namn på glögg 1')).toHaveValue('Röd')
    expect(screen.getByLabelText('Namn på glögg 2')).toHaveValue('Vit')
    fireEvent.click(screen.getByRole('tab', { name: 'Alkoholfri · 1' }))
    expect(screen.getByLabelText('Namn på glögg 1')).toHaveValue('Äpple')
    expect(screen.queryByLabelText('Namn på glögg 2')).not.toBeInTheDocument()
  })

  it('Spara är avstängt tills något ändras', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Spara' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Namn'), { target: { value: 'Glöggkväll' } })
    expect(screen.getByText('Osparade ändringar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Spara' })).toBeEnabled()
  })

  it('byter ordning och sparar numren bara i secret/', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Flytta ned glögg 1' }))
    expect(screen.getByLabelText('Namn på glögg 1')).toHaveValue('Vit')
    save()
    expect(await screen.findByText('Sparat')).toBeInTheDocument()
    expect(mocked.savePreparation).toHaveBeenCalledWith('demo', expect.any(Object))
    const changes = savedChanges()
    expect(changes['secret/numbers']).toEqual({ vanlig: { '1': 'g2', '2': 'g1' }, alkfri: { '1': 'g3' } })
    expect(changes['config/gloggs']).toEqual({
      g1: { class: 'vanlig', name: 'Röd', description: 'Kanel' },
      g2: { class: 'vanlig', name: 'Vit', description: '', imageId: 'i2' },
      g3: { class: 'alkfri', name: 'Äpple', description: '' },
    })
    expect(screen.getByRole('button', { name: 'Spara' })).toBeDisabled()
  })

  it('lägger till en glögg med slumpat id i vald klass', async () => {
    await open()
    fireEvent.click(screen.getByRole('tab', { name: 'Alkoholfri · 1' }))
    fireEvent.click(within(screen.getByRole('heading', { name: 'Glögger' }).closest('.card')!).getByRole('button', { name: '+ Lägg till' }))
    fireEvent.change(screen.getByLabelText('Namn på glögg 2'), { target: { value: 'Svartvinbär' } })
    expect(screen.getByRole('tab', { name: 'Alkoholfri · 2' })).toBeInTheDocument()
    save()
    await screen.findByText('Sparat')
    expect(savedChanges()['secret/numbers']).toEqual({ vanlig: { '1': 'g1', '2': 'g2' }, alkfri: { '1': 'g3', '2': 'ny-gloggs-1' } })
  })

  it('tar bort en glögg och dess bild när admin sparar', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort glögg 2' }))
    save()
    await screen.findByText('Sparat')
    expect(savedChanges()['config/gloggs']).not.toHaveProperty('g2')
    expect(mocked.removeAsset).toHaveBeenCalledWith('demo', 'i2')
  })

  it('lägger till, flaggar och sorterar kriterier', async () => {
    await open()
    fireEvent.click(within(screen.getByRole('heading', { name: 'Ranka på (1–5)' }).closest('.card')!).getByRole('button', { name: '+ Lägg till' }))
    fireEvent.change(screen.getByLabelText('Namn på kriterium 2'), { target: { value: 'Sliskighet' } })
    fireEvent.click(screen.getAllByLabelText('lågt = bra')[1]!)
    fireEvent.click(screen.getByRole('button', { name: 'Flytta upp Sliskighet' }))
    save()
    await screen.findByText('Sparat')
    expect(savedChanges()['config/criteria']).toEqual({
      'ny-criteria-1': { name: 'Sliskighet', order: 1, lowIsGood: true },
      c1: { name: 'Julkänsla', order: 2, lowIsGood: false },
    })
  })

  it('sparar inte när något saknas och säger vad', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Kod i QR-länken'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Namn på glögg 2'), { target: { value: ' ' } })
    save()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Kvällen behöver en kod till QR-länken.')
    expect(alert).toHaveTextContent('Vanlig glögg 2 saknar namn.')
    expect(mocked.savePreparation).not.toHaveBeenCalled()
  })

  it('sparar kvällens namn och kod', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Namn'), { target: { value: ' Glöggkväll ' } })
    fireEvent.change(screen.getByLabelText('Kod i QR-länken'), { target: { value: 'tomte' } })
    save()
    await screen.findByText('Sparat')
    expect(savedChanges()).toMatchObject({ 'config/name': 'Glöggkväll', 'secret/joinCode': 'tomte' })
    expect(mocked.touchEventIndex).toHaveBeenCalledWith('demo', 'Glöggkväll')
  })

  it('säger till när sparandet misslyckas', async () => {
    mocked.savePreparation.mockRejectedValue(new Error('offline'))
    await open()
    fireEvent.change(screen.getByLabelText('Namn'), { target: { value: 'Glöggkväll' } })
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent('Kunde inte spara')
  })

  it('varnar för att byta ordning när provningen har börjat', async () => {
    await open({ ...preparation, stage: 'evening' })
    expect(screen.getByRole('note')).toHaveTextContent('Provningen har börjat')
  })

  it('säger till när kvällen inte kan hämtas', async () => {
    mocked.loadPreparation.mockRejectedValue(new Error('permission_denied'))
    render(
      <MemoryRouter initialEntries={['/admin/forbered?e=demo']}>
        <PrepareEvening />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Kunde inte hämta kvällen ”demo”')
  })
})

describe('Förvalda kriterier', () => {
  it('en kväll utan kriterier får designens kriterier, som sparas med Spara', async () => {
    await open({ ...preparation, config: { ...preparation.config!, criteria: undefined } })
    const names = ['Julkänsla', 'Mysfaktor', 'Doft', 'Sliskighet', 'Kvalmighet', 'Påtår?']
    names.forEach((name, i) => expect(screen.getByLabelText(`Namn på kriterium ${i + 1}`)).toHaveValue(name))
    expect(screen.getAllByLabelText('lågt = bra').map((box) => (box as HTMLInputElement).checked)).toEqual([
      false, false, false, true, true, false,
    ])
    expect(screen.getByText('Osparade ändringar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort Påtår?' }))
    save()
    await screen.findByText('Sparat')
    const criteria = savedChanges()['config/criteria'] as Record<string, { name: string; order: number }>
    expect(Object.values(criteria).map((c) => [c.name, c.order])).toEqual([
      ['Julkänsla', 1],
      ['Mysfaktor', 2],
      ['Doft', 3],
      ['Sliskighet', 4],
      ['Kvalmighet', 5],
    ])
  })
})

describe('Musikquiz', () => {
  const TRACK = 'spotify:track:2FRnf9qhLbvw8fu4IBXx78'
  const withQuiz: Preparation = {
    ...preparation,
    config: {
      ...preparation.config!,
      songs: { s1: { order: 1, spotifyUri: TRACK, title: 'Last Christmas', startMs: 30_000, secondsPerQuestion: 30 } },
      questions: {
        q1: { songId: 's1', order: 1, text: 'Årtal?', answerType: 'text', options: { A: '1984', B: '1985', C: '1986', D: '1987' } },
      },
    },
    correct: { q1: 'A' },
  }

  const quiz = () => screen.getByRole('heading', { name: /^Musikquiz/ }).closest('.card') as HTMLElement

  describe('Förhandsvisa som gäst', () => {
    it('visar frågan som gästen ser den, med osparade ändringar, och skriver inget', async () => {
      await open(withQuiz)
      fireEvent.change(screen.getByLabelText('Fråga'), { target: { value: 'Vilket år kom låten?' } })
      fireEvent.click(within(quiz()).getByRole('button', { name: 'Förhandsvisa som gäst' }))
      const dialog = screen.getByRole('dialog', { name: 'Förhandsvisning som gäst' })
      expect(within(dialog).getByText('Inget sparas, och gästerna ser inget.')).toBeInTheDocument()
      expect(within(dialog).getByRole('heading', { name: 'Vilket år kom låten?' })).toBeInTheDocument()
      expect(within(dialog).getByText('Låt 1 · fråga 1 av 1')).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: 'B: 1985' }))
      expect(within(dialog).getByRole('button', { name: 'B: 1985' })).toHaveAttribute('aria-pressed', 'true')
      expect(mocked.savePreparation).not.toHaveBeenCalled()
    })

    it('flikarna visar Lyssna noga och Tiden är ute, och Stäng och Escape stänger', async () => {
      await open(withQuiz)
      fireEvent.click(within(quiz()).getByRole('button', { name: 'Förhandsvisa som gäst' }))
      const dialog = screen.getByRole('dialog', { name: 'Förhandsvisning som gäst' })
      fireEvent.click(within(dialog).getByRole('tab', { name: 'Lyssna noga' }))
      expect(within(dialog).getByRole('heading', { name: 'Lyssna noga …' })).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('tab', { name: 'Tiden är ute' }))
      expect(within(dialog).getByRole('heading', { name: 'Tiden är ute!' })).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Stäng förhandsvisningen' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent.click(within(quiz()).getByRole('button', { name: 'Förhandsvisa som gäst' }))
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('bildfråga: bilderna visas som hos gästen', async () => {
      mocked.subscribeAssets.mockImplementation((_e, callback) => {
        callback({ i1: 'data:image/webp;base64,AAA', i2: 'data:image/webp;base64,BBB', i3: 'data:image/webp;base64,CCC', i4: 'data:image/webp;base64,DDD' })
        return () => {}
      })
      await open({
        ...withQuiz,
        config: {
          ...withQuiz.config!,
          questions: { q1: { songId: 's1', order: 1, text: 'Vilken film?', answerType: 'image', options: { A: 'i1', B: 'i2', C: 'i3', D: 'i4' } } },
        },
      })
      fireEvent.click(within(quiz()).getByRole('button', { name: 'Förhandsvisa som gäst' }))
      const dialog = screen.getByRole('dialog', { name: 'Förhandsvisning som gäst' })
      const images = dialog.querySelectorAll('.quiz-option__image img')
      expect([...images].map((img) => img.getAttribute('src'))).toEqual([
        'data:image/webp;base64,AAA',
        'data:image/webp;base64,BBB',
        'data:image/webp;base64,CCC',
        'data:image/webp;base64,DDD',
      ])
    })
  })

  it('Lyssna spelar låten från Starta vid, och Pausa pausar', async () => {
    const mockedSpotify = vi.mocked(spotify)
    mockedSpotify.startSong.mockImplementation(async (cue) => ({ kind: 'played', cue }))
    localStorage.setItem('spotify.device', 'vardagsrum')
    await open(withQuiz)
    fireEvent.click(within(quiz()).getByRole('button', { name: /Lyssna från 0:30/ }))
    await within(quiz()).findByRole('button', { name: /Pausa/ })
    expect(mockedSpotify.startSong.mock.calls[0]![0]).toMatchObject({ songId: 's1', number: 1, spotifyUri: TRACK, startMs: 30_000, title: 'Last Christmas' })
    expect(mockedSpotify.startSong.mock.calls[0]![2]).toBe('vardagsrum')
    expect(mocked.sendPlayerRequest).toHaveBeenCalledWith('demo', expect.objectContaining({ action: 'play', songId: 's1', startMs: 30_000 }))
    fireEvent.click(within(quiz()).getByRole('button', { name: /Pausa/ }))
    expect(within(quiz()).getByRole('button', { name: /Lyssna från 0:30/ })).toBeInTheDocument()
    await waitFor(() => expect(mocked.sendPlayerRequest).toHaveBeenLastCalledWith('demo', expect.objectContaining({ action: 'pause' })))
  })

  it('Lyssna säger varför det inte går, t.ex. utan inloggning', async () => {
    vi.mocked(spotify).startSong.mockImplementation(async (cue) => ({
      kind: 'manual',
      cue,
      instruction: 'Starta låt 1',
      reason: 'Inte inloggad mot Spotify.',
    }))
    await open(withQuiz)
    fireEvent.click(within(quiz()).getByRole('button', { name: /Lyssna från/ }))
    expect(await within(quiz()).findByRole('alert')).toHaveTextContent('Inte inloggad mot Spotify.')
  })

  it('Lyssna går inte utan giltig Spotify-länk', async () => {
    await open(withQuiz)
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: 'inte en länk' } })
    expect(within(quiz()).getByRole('button', { name: /Lyssna från/ })).toBeDisabled()
  })

  it('visar översikten och den valda låtens fält', async () => {
    await open(withQuiz)
    expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 1 fråga · max 2 p' })).toBeInTheDocument()
    expect(screen.getByLabelText('Spotify-länk')).toHaveValue(TRACK)
    expect(screen.getByLabelText('Starta vid')).toHaveValue('0:30')
    expect(screen.getByLabelText('Svar A är rätt')).toBeChecked()
    expect(screen.getByLabelText('Svar B')).toHaveValue('1985')
  })

  it('lägger till en låt med en fråga och sparar facit bara i secret/correct', async () => {
    await open()
    fireEvent.click(within(quiz()).getByRole('button', { name: '+ Ny låt' }))
    fireEvent.change(screen.getByLabelText('Spotify-länk'), {
      target: { value: 'https://open.spotify.com/track/2FRnf9qhLbvw8fu4IBXx78?si=x' },
    })
    fireEvent.change(screen.getByLabelText('Starta vid'), { target: { value: '0:45' } })
    fireEvent.change(screen.getByLabelText('Fråga'), { target: { value: 'Vilket år?' } })
    for (const [choice, text] of [['A', '1983'], ['B', '1984'], ['C', '1985'], ['D', '1986']]) {
      fireEvent.change(screen.getByLabelText(`Svar ${choice}`), { target: { value: text } })
    }
    fireEvent.click(screen.getByLabelText('Svar B är rätt'))
    expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 1 fråga · max 2 p' })).toBeInTheDocument()
    save()
    await screen.findByText('Sparat')
    const changes = savedChanges()
    expect(changes['config/songs']).toEqual({
      'ny-songs-1': { order: 1, spotifyUri: TRACK, startMs: 45_000, secondsPerQuestion: 30 },
    })
    expect(changes['config/questions']).toEqual({
      'ny-questions-2': {
        songId: 'ny-songs-1',
        order: 1,
        text: 'Vilket år?',
        answerType: 'text',
        options: { A: '1983', B: '1984', C: '1985', D: '1986' },
      },
    })
    expect(changes['secret/correct']).toEqual({ 'ny-questions-2': 'B' })
  })

  it('kräver rätt svar och giltig länk innan den sparar', async () => {
    await open()
    fireEvent.click(within(quiz()).getByRole('button', { name: '+ Ny låt' }))
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: 'last christmas' } })
    expect(screen.getByLabelText('Spotify-länk')).toHaveAttribute('aria-invalid', 'true')
    save()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Låt 1: Spotify-länken ska se ut som')
    expect(alert).toHaveTextContent('Fråga 1: tryck på det rätta svaret.')
    expect(mocked.savePreparation).not.toHaveBeenCalled()
  })

  it('lägger till fler frågor till samma låt, numrerade över hela quizet', async () => {
    await open(withQuiz)
    fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
    expect(screen.getByRole('tab', { name: 'Fråga 2', selected: true })).toBeInTheDocument()
    expect(screen.getByLabelText('Fråga')).toHaveValue('')
    fireEvent.click(screen.getByRole('tab', { name: /Fråga 1/ }))
    expect(screen.getByLabelText('Fråga')).toHaveValue('Årtal?')
    expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 2 frågor · max 4 p' })).toBeInTheDocument()
  })

  it('byter svarstyp till Bild och visar bildfält per svar', async () => {
    await open(withQuiz)
    fireEvent.click(screen.getByRole('button', { name: 'Bild (A–D)' }))
    expect(screen.getByRole('button', { name: 'Bild (A–D)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Bildlänk för svar A')).toBeInTheDocument()
    expect(screen.queryByLabelText('Svar A')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Text (A–D)' }))
    expect(screen.getByLabelText('Svar A')).toHaveValue('1984')
  })

  it('Flagga: välj land per svar i en sökbar lista, och spara landskoderna', async () => {
    await open(withQuiz)
    fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Flagga' }))
    expect(screen.getByRole('button', { name: 'Flagga' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Fråga'), { target: { value: 'Vilket land kommer Abba från?' } })
    const countries = { A: 'Sverige', B: 'norge', C: 'Danmark', D: 'Finland' } as const
    for (const [choice, name] of Object.entries(countries)) {
      fireEvent.change(screen.getByLabelText(`Svar ${choice}`), { target: { value: name } })
    }
    expect(screen.getByLabelText('Svar B')).not.toHaveAttribute('aria-invalid')
    fireEvent.click(screen.getByLabelText('Svar A är rätt'))
    save()
    await screen.findByText('Sparat')
    expect((savedChanges()['config/questions'] as Record<string, unknown>)['ny-questions-1']).toEqual({
      songId: 's1',
      order: 2,
      text: 'Vilket land kommer Abba från?',
      answerType: 'flag',
      options: { A: 'SE', B: 'NO', C: 'DK', D: 'FI' },
    })
    expect((savedChanges()['secret/correct'] as Record<string, unknown>)['ny-questions-1']).toBe('A')
  })

  it('Flagga: ett namn som inte är ett land markeras och går inte att spara', async () => {
    await open(withQuiz)
    fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Flagga' }))
    fireEvent.change(screen.getByLabelText('Svar A'), { target: { value: 'Narnia' } })
    expect(screen.getByLabelText('Svar A')).toHaveAttribute('aria-invalid', 'true')
  })

  describe('Årtal', () => {
    const withYear: Preparation = {
      ...withQuiz,
      config: {
        ...withQuiz.config!,
        questions: {
          ...withQuiz.config!.questions,
          q2: { songId: 's1', order: 2, text: 'Vilket år kom låten?', answerType: 'year', options: { min: 1975, max: 1995 } },
        },
      },
      correct: { q1: 'A', q2: 1984 },
    }

    const fillYears = (min: string, max: string, correct: string) => {
      fireEvent.change(screen.getByLabelText('Tidslinjen börjar'), { target: { value: min } })
      fireEvent.change(screen.getByLabelText('Tidslinjen slutar'), { target: { value: max } })
      fireEvent.change(screen.getByLabelText('Rätt år'), { target: { value: correct } })
    }

    const loginSpotify = () =>
      localStorage.setItem('spotify.token', JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 60_000 }))

    it('inloggad mot Spotify: rätt år hämtas från låten, och tidslinjen blir 15 år före och efter', async () => {
      loginSpotify()
      vi.mocked(spotify.getTrackInfo).mockResolvedValue({ title: 'Last Christmas', artist: 'Wham!', year: 1984 })
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      await waitFor(() => expect(screen.getByLabelText('Rätt år')).toHaveValue('1984'))
      expect(spotify.getTrackInfo).toHaveBeenCalledWith(TRACK)
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('1969')
      expect(screen.getByLabelText('Tidslinjen slutar')).toHaveValue('1999')
      expect(screen.getByText(/albumets utgivningsår/)).toHaveTextContent('Spotify: 1984')
      expect(screen.getByRole('region', { name: 'Förhandsvisning' })).toHaveTextContent('31 år på tidslinjen')
      // Admin ändrar rätt år: Använd 1984 tar tillbaka Spotifys år.
      fireEvent.change(screen.getByLabelText('Rätt år'), { target: { value: '1986' } })
      fireEvent.click(screen.getByRole('button', { name: 'Använd 1984' }))
      expect(screen.getByLabelText('Rätt år')).toHaveValue('1984')
    })

    it('rätt år redan ifyllt: Spotifys år skriver inte över det, men tidslinjen fylls i som riktiga värden', async () => {
      loginSpotify()
      let resolve: (info: { title: string; artist: string; year: number }) => void = () => {}
      vi.mocked(spotify.getTrackInfo).mockReturnValue(new Promise((r) => (resolve = r)))
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      // Admin hinner skriva ett eget år innan Spotify svarar.
      fireEvent.change(screen.getByLabelText('Rätt år'), { target: { value: '1990' } })
      await act(async () => resolve({ title: 'Last Christmas', artist: 'Wham!', year: 1984 }))
      expect(screen.getByLabelText('Rätt år')).toHaveValue('1990')
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('1975')
      expect(screen.getByLabelText('Tidslinjen slutar')).toHaveValue('2005')
    })

    it('inte inloggad: säger var man loggar in för att hämta året', async () => {
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      expect(screen.getByText('Logga in mot Spotify i rutan Spotify nedan, så hämtas året från låten.')).toBeInTheDocument()
      expect(spotify.getTrackInfo).not.toHaveBeenCalled()
    })

    it('skriver admin rätt år själv förifylls tidslinjen med 15 år före och efter när fältet lämnas', async () => {
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      fireEvent.change(screen.getByLabelText('Rätt år'), { target: { value: '1984' } })
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('')
      fireEvent.blur(screen.getByLabelText('Rätt år'))
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('1969')
      expect(screen.getByLabelText('Tidslinjen slutar')).toHaveValue('1999')
      // En tidslinje som admin redan har fyllt i ändras inte.
      fireEvent.change(screen.getByLabelText('Tidslinjen börjar'), { target: { value: '1975' } })
      fireEvent.change(screen.getByLabelText('Rätt år'), { target: { value: '1985' } })
      fireEvent.blur(screen.getByLabelText('Rätt år'))
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('1975')
    })

    it('skapar en årtalsfråga med förhandsvisning och sparar rätt år bara i secret/correct', async () => {
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: '+ Fråga till låten' }))
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      expect(screen.getByRole('button', { name: 'Årtal' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByLabelText('Svar A')).not.toBeInTheDocument()
      fireEvent.change(screen.getByLabelText('Fråga'), { target: { value: 'Vilket år kom låten?' } })
      fillYears('1975', '1995', '1984')

      const preview = screen.getByRole('region', { name: 'Förhandsvisning' })
      expect(preview).toHaveTextContent('21 år på tidslinjen')
      expect(preview).toHaveTextContent('Gästerna ser bara tidslinjen – inte var rätt år ligger. Flytta gärna början eller slutet några år, så att rätt år inte hamnar mitt på.')
      expect(preview.querySelector('.year-timeline--scored')).not.toBeNull()
      expect(preview.querySelector('.year-timeline__label--highlight')).toHaveTextContent('1984')
      expect(screen.getByText('Poäng: 3 för exakt år, 2 för ett år ifrån, 1 för två år ifrån.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 2 frågor · max 5 p' })).toBeInTheDocument()

      save()
      await screen.findByText('Sparat')
      const changes = savedChanges()
      expect((changes['config/questions'] as Record<string, unknown>)['ny-questions-1']).toEqual({
        songId: 's1',
        order: 2,
        text: 'Vilket år kom låten?',
        answerType: 'year',
        options: { min: 1975, max: 1995 },
      })
      expect(changes['secret/correct']).toEqual({ q1: 'A', 'ny-questions-1': 1984 })
      expect(JSON.stringify((changes['config/questions'] as Record<string, unknown>)['ny-questions-1'])).not.toMatch(/1984/)
    })

    it('visar en sparad årtalsfråga och sparar ändringar', async () => {
      await open(withYear)
      fireEvent.click(screen.getByRole('tab', { name: /Fråga 2/ }))
      expect(screen.getByRole('button', { name: 'Årtal' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveValue('1975')
      expect(screen.getByLabelText('Tidslinjen slutar')).toHaveValue('1995')
      expect(screen.getByLabelText('Rätt år')).toHaveValue('1984')
      expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 2 frågor · max 5 p' })).toBeInTheDocument()
      fillYears('1980', '2000', '1990')
      expect(screen.getByRole('region', { name: 'Förhandsvisning' })).toHaveTextContent('21 år på tidslinjen')
      save()
      await screen.findByText('Sparat')
      const changes = savedChanges()
      expect((changes['config/questions'] as Record<string, { options: unknown }>).q2!.options).toEqual({ min: 1980, max: 2000 })
      expect(changes['secret/correct']).toEqual({ q1: 'A', q2: 1990 })
    })

    it('tar bort en årtalsfråga, och facit försvinner med den', async () => {
      await open(withYear)
      fireEvent.click(screen.getByRole('tab', { name: /Fråga 2/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Ta bort fråga 2' }))
      expect(screen.getByRole('heading', { name: 'Musikquiz · 1 låt · 1 fråga · max 2 p' })).toBeInTheDocument()
      save()
      await screen.findByText('Sparat')
      expect(Object.keys(savedChanges()['config/questions'] as object)).toEqual(['q1'])
      expect(savedChanges()['secret/correct']).toEqual({ q1: 'A' })
    })

    it('sparar inte ogiltiga år', async () => {
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      fillYears('1995', '1975', '1984')
      expect(screen.getByLabelText('Tidslinjen börjar')).toHaveAttribute('aria-invalid', 'true')
      expect(screen.getByRole('region', { name: 'Förhandsvisning' })).toHaveTextContent('Tidslinjen måste börja före den slutar.')
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Fråga 1: tidslinjen måste börja före den slutar.')
      fillYears('1975', '1995', '19,5')
      expect(screen.getByLabelText('Rätt år')).toHaveAttribute('aria-invalid', 'true')
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Fråga 1: rätt år ska vara ett helt år, t.ex. 1984.')
      fillYears('1975', '1995', '2001')
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Fråga 1: rätt år måste ligga på tidslinjen, mellan 1975 och 1995.')
      expect(mocked.savePreparation).not.toHaveBeenCalled()
    })

    it('behåller svaren A–D när admin byter till Årtal och tillbaka', async () => {
      await open(withQuiz)
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      fillYears('1975', '1995', '1984')
      fireEvent.click(screen.getByRole('button', { name: 'Text (A–D)' }))
      expect(screen.getByLabelText('Svar A')).toHaveValue('1984')
      expect(screen.getByLabelText('Svar A är rätt')).toBeChecked()
      fireEvent.click(screen.getByRole('button', { name: 'Årtal' }))
      expect(screen.getByLabelText('Rätt år')).toHaveValue('1984')
    })
  })

  it('tar bort en låt med dess frågor', async () => {
    await open(withQuiz)
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort låt 1' }))
    expect(screen.getByRole('heading', { name: 'Musikquiz · 0 låtar · 0 frågor · max 0 p' })).toBeInTheDocument()
    save()
    await screen.findByText('Sparat')
    expect(savedChanges()).toMatchObject({ 'config/songs': {}, 'config/questions': {}, 'secret/correct': {} })
  })
})

describe('Låtinfo från Spotify-länken', () => {
  const link = 'https://open.spotify.com/track/2FRnf9qhLbvw8fu4IBXx78?si=x'

  it('fyller i titel och artist när en ny länk klistras in', async () => {
    vi.mocked(spotify.getTrackInfo).mockResolvedValue({ title: 'Last Christmas', artist: 'Wham!', year: 1984 })
    await open()
    fireEvent.click(within(screen.getByRole('heading', { name: /^Musikquiz/ }).closest('.card') as HTMLElement).getByRole('button', { name: '+ Ny låt' }))
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: link } })
    expect(spotify.getTrackInfo).toHaveBeenCalledWith('spotify:track:2FRnf9qhLbvw8fu4IBXx78')
    await waitFor(() => expect(screen.getByLabelText('Titel (för reservläget)')).toHaveValue('Last Christmas'))
    expect(screen.getByLabelText('Artist')).toHaveValue('Wham!')
    // Låtlistan visar titeln i stället för Låt 1.
    expect(screen.getByRole('button', { name: /Last Christmas/ })).toBeInTheDocument()
  })

  it('skriver aldrig över det admin har skrivit', async () => {
    vi.mocked(spotify.getTrackInfo).mockResolvedValue({ title: 'Last Christmas', artist: 'Wham!', year: 1984 })
    await open()
    fireEvent.click(within(screen.getByRole('heading', { name: /^Musikquiz/ }).closest('.card') as HTMLElement).getByRole('button', { name: '+ Ny låt' }))
    fireEvent.change(screen.getByLabelText('Titel (för reservläget)'), { target: { value: 'Min titel' } })
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: link } })
    await waitFor(() => expect(screen.getByLabelText('Artist')).toHaveValue('Wham!'))
    expect(screen.getByLabelText('Titel (för reservläget)')).toHaveValue('Min titel')
  })

  it('gör inget med en ogiltig länk, eller när inget gick att hämta', async () => {
    await open()
    fireEvent.click(within(screen.getByRole('heading', { name: /^Musikquiz/ }).closest('.card') as HTMLElement).getByRole('button', { name: '+ Ny låt' }))
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: 'last christmas' } })
    expect(spotify.getTrackInfo).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Spotify-länk'), { target: { value: link } })
    await waitFor(() => expect(spotify.getTrackInfo).toHaveBeenCalled())
    expect(screen.getByLabelText('Titel (för reservläget)')).toHaveValue('')
  })
})

describe('Uppspelning', () => {
  it('visar kortet Uppspelning med tre val, och ett val sparas direkt i config/player', async () => {
    await open()
    const card = screen.getByRole('heading', { name: 'Uppspelning' }).closest('.card') as HTMLElement
    const modes = within(card).getByRole('radiogroup', { name: 'Spela via' })
    // Inget val sparat: enhetens val gäller, alltså Spotify, som före #148.
    expect(within(modes).getByRole('radio', { name: /Spotify/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(card).getByRole('button', { name: 'Logga in med Spotify' })).toBeInTheDocument()
    fireEvent.click(within(modes).getByRole('radio', { name: /Manuellt/ }))
    await waitFor(() => expect(mocked.savePlayerConfig).toHaveBeenCalledWith('demo', { mode: 'manual' }))
  })
})
