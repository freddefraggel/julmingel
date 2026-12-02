import { describe, expect, it } from 'vitest'
import { newSong, type DraftSong } from './preparation'
import {
  newThreadDraft,
  parseMedleySeconds,
  parseThreadSeconds,
  threadConfigAfter,
  threadProblems,
  threadSecretAfter,
  threadSongRemovals,
  threadWarnings,
  toThreadDraft,
  toThreadPayload,
  type ThreadDraft,
} from './threadPrep'

const songs: DraftSong[] = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ ...newSong(`s${i}`), title: `Song ${i}`, artist: `Artist ${i}` }))
const draft = (ids: string[], patch: Partial<ThreadDraft> = {}): ThreadDraft => ({ ...newThreadDraft(), answer: 'Färg', songIds: ids, ...patch })

describe('Medley från: egen starttid per trådlåt', () => {
  it('sparas i ms bara för valda låtar med ifylld tid, och kommer tillbaka som m:ss', () => {
    const payload = toThreadPayload(songs, draft(['s2', 's4'], { medleyStarts: { s2: '1:05', s4: '', s6: '0:30' } }))
    expect(payload.config.startMs).toEqual({ s2: 65_000 })
    expect(toThreadDraft(payload.config, payload.secret)?.medleyStarts).toEqual({ s2: '1:05' })
    expect(toThreadPayload(songs, draft(['s2'])).config).not.toHaveProperty('startMs')
  })

  it('en tid som inte går att läsa ger ett fel', () => {
    expect(threadProblems(songs, draft(['s2'], { medleyStarts: { s2: 'abc' } }), { s2: true })).toContain(
      'Låt 2: ”Medley från” ska vara minuter:sekunder, t.ex. 1:05.',
    )
  })

  it('en borttagen låts starttid tas bort med låten', () => {
    const thread = { songIds: { s2: true as const, s4: true as const }, durationMs: 1, medleyMs: 1, startMs: { s2: 1_000, s4: 2_000 } }
    expect(threadConfigAfter(thread, { s2: {} })).toEqual({ songIds: { s2: true }, durationMs: 1, medleyMs: 1, startMs: { s2: 1_000 } })
  })
})

describe('Röd tråd på Förbered kvällen', () => {
  it('standardtiderna är 120 s och 10 s', () => {
    expect(newThreadDraft()).toMatchObject({ seconds: '120', medleySeconds: '10' })
    expect(toThreadPayload(songs, draft(['s2'])).config).toEqual({ songIds: { s2: true }, durationMs: 120_000, medleyMs: 10_000 })
  })

  it('tiderna tolkas som hela sekunder, med eller utan ”s”', () => {
    expect(parseThreadSeconds('90 s')).toBe(90)
    expect(parseThreadSeconds('5')).toBeNull()
    expect(parseThreadSeconds('1,5')).toBeNull()
    expect(parseMedleySeconds('12s')).toBe(12)
    expect(parseMedleySeconds('61')).toBeNull()
  })

  it('varningar: antal, första och sista låten, två i rad', () => {
    expect(threadWarnings(songs, draft(['s2', 's4', 's6', 's7']))).toEqual({ count: null, first: false, last: false, adjacent: [[6, 7]] })
    expect(threadWarnings(songs, draft(['s1', 's8', 's3']))).toEqual({ count: 'few', first: true, last: true, adjacent: [] })
    expect(threadWarnings(songs, draft(['s2', 's3', 's4', 's5', 's6', 's7', 's1'])).count).toBe('many')
    expect(threadWarnings(songs, draft(['s2', 's4', 's6', 's3', 's5', 's7'])).count).toBeNull()
    // En låt som inte finns i quizet räknas inte.
    expect(threadWarnings(songs, draft(['s2', 's4', 's6', 'borta'])).count).toBe('few')
    expect(threadWarnings([], draft([]))).toEqual({ count: 'few', first: false, last: false, adjacent: [] })
  })

  it('payload: bara valda låtar som finns, titlar trimmade och godkända svar numrerade', () => {
    const d = draft(['s5', 's2', 'borta'], {
      answer: ' En färg i titeln ',
      accepted: [' färg ', '', 'färger'],
      titles: { s2: ' Blue – Elvis ', s3: 'inte vald' },
    })
    expect(toThreadPayload(songs, d)).toEqual({
      config: { songIds: { s2: true, s5: true }, durationMs: 120_000, medleyMs: 10_000 },
      secret: { answer: 'En färg i titeln', accepted: { a1: 'färg', a2: 'färger' }, titles: { s2: 'Blue – Elvis', s5: 'Song 5 – Artist 5' } },
    })
    // Utan godkända svar och titlar skrivs bara facit.
    const bare = [{ ...newSong('x') }]
    expect(toThreadPayload(bare, draft(['x'])).secret).toEqual({ answer: 'Färg' })
  })

  it('toThreadDraft läser tillbaka det som sparades', () => {
    const d = draft(['s2', 's5'], { accepted: Array.from({ length: 11 }, (_, i) => `svar ${i + 1}`), seconds: '90', medleySeconds: '15' })
    const { config, secret } = toThreadPayload(songs, d)
    const back = toThreadDraft(config, secret)!
    expect(back.accepted).toEqual(d.accepted)
    expect(back).toMatchObject({ answer: 'Färg', seconds: '90', medleySeconds: '15' })
    expect(toThreadPayload(songs, back)).toEqual({ config, secret })
    expect(toThreadDraft(undefined, null)).toBeNull()
  })

  it('problem som hindrar att tråden sparas', () => {
    const saved = { s2: { order: 2, spotifyUri: 'u' }, s4: { order: 4, spotifyUri: 'u' } }
    expect(threadProblems(songs, draft(['s2', 's4']), saved)).toEqual([])
    expect(threadProblems(songs, draft(['s2', 's3']), saved)).toEqual(['Spara kvällen först, så att alla låtar i tråden finns sparade.'])
    expect(threadProblems(songs, draft([], { answer: ' ', seconds: 'x', medleySeconds: '' }), saved)).toEqual([
      'Skriv den röda tråden (facit).',
      'Välj minst en låt i tråden.',
      'Tid för tråd-frågan ska vara 10–600 sekunder.',
      'Trådmedleyt ska vara 3–60 sekunder per låt.',
    ])
  })

  it('borttagna låtar tas bort ur tråden med egna sökvägar, och bara de', () => {
    const thread = { songIds: { s2: true as const, s4: true as const, s6: true as const }, durationMs: 120_000, medleyMs: 10_000 }
    const kept = { s1: {}, s2: {}, s6: {} }
    expect(threadSongRemovals(thread, kept)).toEqual({ 'config/thread/songIds/s4': null, 'config/thread/startMs/s4': null, 'secret/thread/titles/s4': null })
    expect(threadSongRemovals(thread, { s2: {}, s4: {}, s6: {} })).toEqual({})
    expect(threadSongRemovals(undefined, kept)).toEqual({})
    expect(threadConfigAfter(thread, kept)).toEqual({ ...thread, songIds: { s2: true, s6: true } })
    expect(threadConfigAfter(undefined, kept)).toBeUndefined()
    const secret = { answer: 'Färg', titles: { s2: 'a', s4: 'b' } }
    expect(threadSecretAfter(secret, kept)).toEqual({ answer: 'Färg', titles: { s2: 'a' } })
    expect(threadSecretAfter(secret, {})).toEqual({ answer: 'Färg' })
    expect(threadSecretAfter(null, kept)).toBeNull()
  })
})
