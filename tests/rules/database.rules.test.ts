import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { get, ref, serverTimestamp, set, update } from 'firebase/database'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createChanges } from '../../src/admin/events'
import { resetChanges, stageChanges, wrapupStepChanges } from '../../src/live'

const E = 'events/test'
let env: RulesTestEnvironment

/** Porten som emulators:exec startade databasemulatorn på, annars 9000 som i firebase.json. */
function emulatorPort(): number {
  return Number(process.env.FIREBASE_DATABASE_EMULATOR_HOST?.split(':').pop()) || 9000
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    // Eget projekt-id, så att testerna aldrig skriver i samma databas som npm run dev använder.
    projectId: 'demo-julmingel-rules',
    database: { rules: readFileSync('database.rules.json', 'utf8'), host: '127.0.0.1', port: emulatorPort() },
  })
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearDatabase()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await set(ref(ctx.database(), '/'), {
      admins: { admin: true },
      events: {
        test: {
          config: {
            name: 'Test',
            joinOpen: true,
            criteria: { c1: { name: 'Smak', order: 1, lowIsGood: false } },
            gloggs: { g1: { class: 'vanlig', name: 'A', description: '' } },
          },
          secret: { joinCode: 'hemlig', correct: { q1: 'B' }, numbers: { vanlig: { 1: 'g1' } } },
          live: { stage: 'evening', quiz: { state: 'open', songId: 's1', qId: 'q1', openedAt: Date.now(), durationMs: 60_000 } },
          guests: { anna: { name: 'Anna', class: 'vanlig', joinCode: 'hemlig', joinedAt: 1 } },
        },
      },
    })
  })
})

const db = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database()

function join(uid: string, joinCode: string) {
  return set(ref(db(uid), `${E}/guests/${uid}`), {
    name: 'Bertil',
    class: 'vanlig',
    joinCode,
    joinedAt: serverTimestamp(),
  })
}

/** Läser utan regler, för att kontrollera vad som sparats. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- testdata
async function read(path: string): Promise<any> {
  let value: unknown
  await env.withSecurityRulesDisabled(async (ctx) => {
    value = (await get(ref(ctx.database(), path))).val()
  })
  return value
}

async function setLive(live: object) {
  await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/live`), live))
}

describe('registrering', () => {
  it('släpper in en gäst med rätt kod', async () => {
    await assertSucceeds(join('bertil', 'hemlig'))
  })

  it('nekar en gäst utan rätt kod', async () => {
    await assertFails(join('bertil', 'fel'))
  })

  it('nekar när registreringen är stängd', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/config/joinOpen`), false))
    await assertFails(join('bertil', 'hemlig'))
  })

  it('inloggad användare får läsa kvällens namn innan hen har gått med', async () => {
    await assertSucceeds(get(ref(db('bertil'), `${E}/config/name`)))
    await assertFails(get(ref(db(), `${E}/config/name`)))
  })

  it('inloggad användare får läsa om kvällen har glöggprovning; admin skriver bara true eller false', async () => {
    await assertSucceeds(get(ref(db('bertil'), `${E}/config/tasting`)))
    await assertFails(get(ref(db(), `${E}/config/tasting`)))
    await assertSucceeds(set(ref(db('admin'), `${E}/config/tasting`), false))
    await assertFails(set(ref(db('admin'), `${E}/config/tasting`), 'nej'))
    await assertFails(set(ref(db('anna'), `${E}/config/tasting`), true))
  })

  it('inloggad användare får läsa om registreringen är öppen, men inte resten av config', async () => {
    await assertSucceeds(get(ref(db('bertil'), `${E}/config/joinOpen`)))
    await assertFails(get(ref(db('bertil'), `${E}/config`)))
    await assertFails(get(ref(db(), `${E}/config/joinOpen`)))
  })

  it('gäst får läsa sin egen post', async () => {
    await assertSucceeds(get(ref(db('anna'), `${E}/guests/anna`)))
  })

  it('gäst kan inte registrera sig två gånger', async () => {
    await assertSucceeds(join('bertil', 'hemlig'))
    await assertFails(join('bertil', 'hemlig'))
  })

  it('nekar för långt namn', async () => {
    await assertFails(
      set(ref(db('bertil'), `${E}/guests/bertil`), { name: 'x'.repeat(31), class: 'vanlig', joinCode: 'hemlig', joinedAt: serverTimestamp() }),
    )
  })

  it('nekar att registrera någon annan', async () => {
    await assertFails(
      set(ref(db('bertil'), `${E}/guests/cecilia`), { name: 'C', class: 'vanlig', joinCode: 'hemlig', joinedAt: serverTimestamp() }),
    )
  })
})

describe('läsning', () => {
  it('gäst får läsa config och live', async () => {
    await assertSucceeds(get(ref(db('anna'), `${E}/config`)))
    await assertSucceeds(get(ref(db('anna'), `${E}/live`)))
  })

  it('gäst får inte läsa secret/', async () => {
    await assertFails(get(ref(db('anna'), `${E}/secret`)))
    await assertFails(get(ref(db('anna'), `${E}/secret/correct`)))
  })

  it('gäst får inte läsa andra gäster', async () => {
    await assertFails(get(ref(db('anna'), `${E}/guests`)))
  })

  it('okänd användare får inte läsa något', async () => {
    await assertFails(get(ref(db(), `${E}/config`)))
    await assertFails(get(ref(db('okand'), `${E}/live`)))
  })

  it('admin får läsa allt i eventet', async () => {
    await assertSucceeds(get(ref(db('admin'), E)))
  })

  it('ingen får läsa /admins', async () => {
    await assertFails(get(ref(db('admin'), 'admins')))
  })
})

describe('svar i quizet', () => {
  const answer = (q: string, choice = 'A') => set(ref(db('anna'), `${E}/answers/${q}/anna`), { choice, at: serverTimestamp() })

  it('godkänner svar på den öppna frågan', async () => {
    await assertSucceeds(answer('q1'))
  })

  it('nekar svar på fel fråga', async () => {
    await assertFails(answer('q2'))
  })

  it('nekar svar efter sluttiden', async () => {
    await setLive({ stage: 'evening', quiz: { state: 'open', songId: 's1', qId: 'q1', openedAt: Date.now() - 120_000, durationMs: 60_000 } })
    await assertFails(answer('q1'))
  })

  it('nekar tidsstämpel från klientens klocka', async () => {
    await assertFails(set(ref(db('anna'), `${E}/answers/q1/anna`), { choice: 'A', at: Date.now() }))
  })

  it('admin ser alla svar live, gästen bara sitt eget', async () => {
    await assertSucceeds(answer('q1'))
    await assertSucceeds(get(ref(db('admin'), `${E}/answers/q1`)))
    await assertSucceeds(get(ref(db('anna'), `${E}/answers/q1/anna`)))
    await assertFails(get(ref(db('anna'), `${E}/answers/q1`)))
  })

  it('admin skriver antalet svar till live/answered, gäster läser men skriver inte', async () => {
    const answered = { qId: 'q1', count: 3, total: 5 }
    await assertSucceeds(set(ref(db('admin'), `${E}/live/answered`), answered))
    await assertSucceeds(get(ref(db('anna'), `${E}/live/answered`)))
    await assertFails(set(ref(db('anna'), `${E}/live/answered`), { ...answered, count: 5 }))
  })

  it('nekar ogiltigt svarsalternativ', async () => {
    await assertFails(answer('q1', 'E'))
  })
})

describe('frågetider i secret/quizTimes', () => {
  // Samma skrivning som openQuestion() i src/data/quiz.ts
  const open = (uid: string, live: object, timing: object) =>
    update(ref(db(uid), E), { 'live/quiz': live, 'secret/quizTimes/q2': timing })
  const timing = () => ({ openedAt: serverTimestamp(), durationMs: 20_000 })

  it('admin öppnar en fråga och sparar tiden i samma anrop', async () => {
    await assertSucceeds(open('admin', { state: 'open', songId: 's1', qId: 'q2', ...timing() }, timing()))
    const saved = await read(E)
    expect(saved.secret.quizTimes.q2).toEqual({ openedAt: saved.live.quiz.openedAt, durationMs: 20_000 })
  })

  it('nekar live/quiz utan matchande tid i secret/quizTimes', async () => {
    await assertFails(set(ref(db('admin'), `${E}/live/quiz`), { state: 'open', songId: 's1', qId: 'q2', ...timing() }))
    await assertFails(open('admin', { state: 'open', songId: 's1', qId: 'q2', openedAt: serverTimestamp(), durationMs: 30_000 }, timing()))
  })

  it('nekar starttid från klientens klocka', async () => {
    const t = { openedAt: Date.now(), durationMs: 20_000 }
    await assertFails(open('admin', { state: 'open', songId: 's1', qId: 'q2', ...t }, t))
  })

  it('godkänner att admin skriver om secret/ med befintliga tider', async () => {
    await assertSucceeds(open('admin', { state: 'open', songId: 's1', qId: 'q2', ...timing() }, timing()))
    const secret = await read(`${E}/secret`)
    await assertSucceeds(set(ref(db('admin'), `${E}/secret`), secret))
  })

  it('Spela låt behöver inga tider; Visa fråga utan tider nekas', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/live/quiz`), { state: 'playing', songId: 's1', qId: 'q2' }))
    await assertSucceeds(set(ref(db('admin'), `${E}/live/quiz/state`), 'closed'))
    await assertFails(set(ref(db('admin'), `${E}/live/quiz`), { state: 'open', songId: 's1', qId: 'q2' }))
    await assertFails(set(ref(db('admin'), `${E}/live/quiz`), { state: 'paus', songId: 's1', qId: 'q2' }))
  })

  it('gäst får varken läsa eller skriva tiderna', async () => {
    await assertFails(get(ref(db('anna'), `${E}/secret/quizTimes`)))
    await assertFails(open('anna', { state: 'open', songId: 's1', qId: 'q2', ...timing() }, timing()))
  })
})

describe('betyg och gissningar', () => {
  it('godkänner betyg 1–5 under glöggprovningen', async () => {
    await setLive({ stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } })
    await assertSucceeds(set(ref(db('anna'), `${E}/ratings/anna/1/c1`), 4))
  })

  it('nekar betyg utanför fasen, utanför 1–5 och på nummer som inte finns', async () => {
    await assertFails(set(ref(db('anna'), `${E}/ratings/anna/1/c1`), 4))
    await setLive({ stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } })
    await assertFails(set(ref(db('anna'), `${E}/ratings/anna/1/c1`), 6))
    await assertFails(set(ref(db('anna'), `${E}/ratings/anna/9/c1`), 3))
  })

  it('sparar ett nummers betyg i ett anrop, som saveRatings(), men inte på okända kriterier', async () => {
    await setLive({ stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } })
    await assertSucceeds(update(ref(db('anna'), `${E}/ratings/anna/1`), { c1: 4 }))
    await assertFails(update(ref(db('anna'), `${E}/ratings/anna/1`), { c1: 4, okänd: 3 }))
    await assertFails(update(ref(db('anna'), `${E}/ratings/bertil/1`), { c1: 4 }))
  })

  it('gissningar sparas olåsta under gissningen, med glögger som finns, och inte utanför fasen', async () => {
    const guesses = ref(db('anna'), `${E}/guesses/anna`)
    await assertFails(set(guesses, { map: { 1: 'g1' }, locked: false }))
    await setLive({ stage: 'wrapup', wrapup: { step: 'guess' } })
    await assertSucceeds(set(guesses, { map: { 1: 'g1' }, locked: false }))
    await assertFails(set(guesses, { map: { 1: 'finns-inte' }, locked: false }))
    await assertFails(set(ref(db('anna'), `${E}/guesses/bertil`), { map: { 1: 'g1' }, locked: false }))
  })

  it('gissningar sparas olåsta medan provningen i gästens klass är öppen (#99), men inte låsta', async () => {
    const guesses = ref(db('anna'), `${E}/guesses/anna`)
    await setLive({ stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } })
    await assertSucceeds(set(guesses, { map: { 1: 'g1' }, locked: false }))
    await assertSucceeds(set(guesses, { locked: false }))
    await assertFails(set(guesses, { map: { 1: 'g1' }, locked: true }))
    await assertFails(set(guesses, { map: { 1: 'finns-inte' }, locked: false }))
  })

  it('gissning nekas när provningen bara är öppen i den andra klassen', async () => {
    await setLive({ stage: 'evening', tasting: { vanlig: { open: false, serving: 1, next: null }, alkfri: { open: true, serving: 1, next: null } } })
    await assertFails(set(ref(db('anna'), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: false }))
  })

  it('en låst gissning går inte att ändra under provningen heller', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: true }))
    await setLive({ stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } })
    await assertFails(set(ref(db('anna'), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: false }))
  })

  it('admin kopierar frågans tider till reveal/times i rättningen, gäster läser men skriver inte (#142)', async () => {
    const times = { openedAt: 100_000, durationMs: 20_000 }
    await assertSucceeds(update(ref(db('admin'), E), { 'live/wrapup/qId': 'q1', 'reveal/correct/q1': 'B', 'reveal/times/q1': times }))
    await assertSucceeds(get(ref(db('anna'), `${E}/reveal/times/q1`)))
    await assertFails(set(ref(db('anna'), `${E}/reveal/times/q1`), times))
  })

  it('admin avslöjar glöggordningen i reveal/numbers, gäster läser men skriver inte', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/reveal/numbers`), { vanlig: { 1: 'g1' } }))
    await assertSucceeds(get(ref(db('anna'), `${E}/reveal/numbers`)))
    await assertFails(set(ref(db('anna'), `${E}/reveal/numbers`), { vanlig: { 1: 'g1' } }))
  })

  it('låsta gissningar kan inte ändras', async () => {
    await setLive({ stage: 'wrapup', wrapup: { step: 'guess' } })
    const guesses = ref(db('anna'), `${E}/guesses/anna`)
    await assertSucceeds(set(guesses, { map: { 1: 'g1' }, locked: true }))
    await assertFails(update(guesses, { locked: false }))
  })
})

describe('anteckningar', () => {
  const open = { stage: 'evening', tasting: { vanlig: { open: true, serving: 1, next: null } } }

  it('gästen skriver, ändrar och tar bort sin anteckning medan provningen är öppen, och läser den', async () => {
    await setLive(open)
    const note = ref(db('anna'), `${E}/notes/anna/1`)
    await assertSucceeds(set(note, 'kanel, för söt'))
    await assertSucceeds(set(note, 'kanel'))
    await assertSucceeds(get(ref(db('anna'), `${E}/notes/anna`)))
    await assertSucceeds(set(note, null))
    expect(await read(`${E}/notes/anna`)).toBeNull()
  })

  it('nekar att läsa någon annans anteckning, men admin får', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/notes/anna/1`), 'kanel'))
    await join('bertil', 'hemlig')
    await assertFails(get(ref(db('bertil'), `${E}/notes/anna`)))
    await assertFails(get(ref(db('bertil'), `${E}/notes`)))
    await assertSucceeds(get(ref(db('admin'), `${E}/notes/anna`)))
  })

  it('nekar 501 tecken men godkänner 500', async () => {
    await setLive(open)
    const note = ref(db('anna'), `${E}/notes/anna/1`)
    await assertFails(set(note, 'x'.repeat(501)))
    await assertSucceeds(set(note, 'x'.repeat(500)))
  })

  it('nekar att skriva när provningen är stängd, annat än text och i någon annans anteckningar', async () => {
    const note = ref(db('anna'), `${E}/notes/anna/1`)
    await assertFails(set(note, 'kanel'))
    await setLive({ stage: 'evening', tasting: { vanlig: { open: false, serving: 1, next: null } } })
    await assertFails(set(note, 'kanel'))
    await setLive(open)
    await assertFails(set(note, 42))
    await assertFails(set(ref(db('anna'), `${E}/notes/bertil/1`), 'kanel'))
  })

  it('admin tar bort anteckningarna vid klassbyte och när en gäst tas bort', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/notes/anna`), { 1: 'kanel' }))
    await assertSucceeds(update(ref(db('admin'), E), { 'guests/anna/class': 'alkfri', 'ratings/anna': null, 'notes/anna': null, 'guesses/anna': null }))
    await assertSucceeds(update(ref(db('admin'), E), { 'guests/anna': null, 'ratings/anna': null, 'notes/anna': null, 'guesses/anna': null }))
  })
})

describe('admin styr kvällen', () => {
  it('admin byter läge, öppnar provningen och stänger registreringen', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/live/stage`), 'evening'))
    await assertSucceeds(set(ref(db('admin'), `${E}/live/tasting/vanlig/open`), true))
    await assertSucceeds(set(ref(db('admin'), `${E}/live/wrapup`), { step: 'reveal', revealStep: 2 }))
    await assertSucceeds(set(ref(db('admin'), `${E}/config/joinOpen`), false))
  })

  it('admin går till steget Röd tråd i rättningen (wrapupStepChanges)', async () => {
    await assertSucceeds(update(ref(db('admin'), E), wrapupStepChanges('thread')))
    await assertSucceeds(set(ref(db('admin'), `${E}/live/wrapup/step`), 'thread'))
  })

  it('nekar okända lägen, även för admin', async () => {
    await assertFails(set(ref(db('admin'), `${E}/live/stage`), 'quiz'))
    await assertFails(set(ref(db('admin'), `${E}/live/tasting/stark/open`), true))
    await assertFails(set(ref(db('admin'), `${E}/live/tasting/vanlig/open`), 'ja'))
    await assertFails(set(ref(db('admin'), `${E}/live/wrapup/step`), 'quiz'))
    await assertFails(set(ref(db('admin'), `${E}/live/wrapup/revealStep`), 5))
  })

  it('gäst får inte byta läge eller öppna registreringen', async () => {
    await assertFails(set(ref(db('anna'), `${E}/live/stage`), 'done'))
    await assertFails(set(ref(db('anna'), `${E}/config/joinOpen`), true))
  })

  it('admin byter klass och tar bort betygen i samma skrivning', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/ratings/anna`), { 1: { c1: 4 } }))
    await assertSucceeds(update(ref(db('admin'), E), { 'guests/anna/class': 'alkfri', 'ratings/anna': null }))
  })

  it('admin kan byta klass även när kvällens kod har ändrats', async () => {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/secret/joinCode`), 'ny-kod'))
    await assertSucceeds(update(ref(db('admin'), E), { 'guests/anna/class': 'alkfri', 'ratings/anna': null }))
  })

  it('gäst får inte byta sin egen klass', async () => {
    await assertFails(set(ref(db('anna'), `${E}/guests/anna/class`), 'alkfri'))
  })

  it('admin tar bort en dubblett med svar och betyg', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), E), { 'ratings/anna': { 1: { c1: 4 } }, 'answers/q1/anna': { choice: 'A', at: 1 } }),
    )
    await assertSucceeds(
      update(ref(db('admin'), E), { 'guests/anna': null, 'ratings/anna': null, 'answers/q1/anna': null, 'guesses/anna': null }),
    )
  })
})

describe('bilder', () => {
  const webp = 'data:image/webp;base64,UklGRg=='

  it('admin får spara komprimerade bilder och länkar, gäster får läsa dem', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/assets/i1`), webp))
    await assertSucceeds(set(ref(db('admin'), `${E}/assets/i2`), 'https://example.com/glogg.jpg'))
    await assertSucceeds(get(ref(db('anna'), `${E}/assets`)))
  })

  it('nekar annat än bilder, för stora bilder och gäster som skriver', async () => {
    await assertFails(set(ref(db('admin'), `${E}/assets/i1`), 'http://example.com/glogg.jpg'))
    await assertFails(set(ref(db('admin'), `${E}/assets/i1`), { src: webp }))
    await assertFails(set(ref(db('admin'), `${E}/assets/i1`), webp + 'A'.repeat(200_000)))
    await assertFails(set(ref(db('anna'), `${E}/assets/i1`), webp))
    await assertFails(get(ref(db(), `${E}/assets`)))
  })
})

describe('topplistan', () => {
  const full = { a: { points: 3, stars: 6, rank: 1, name: 'Anna' }, e: { points: 0, stars: 0, rank: 5, name: 'Eva' } }

  it('hela listan i secret/leaderboard går inte att läsa för gäster, results/ går', async () => {
    await assertSucceeds(
      update(ref(db('admin'), E), {
        'secret/leaderboard': full,
        'results/leaderboard': { e: full.e },
        'live/reveal': { step: 0 },
      }),
    )
    await assertFails(get(ref(db('anna'), `${E}/secret/leaderboard`)))
    await assertSucceeds(get(ref(db('anna'), `${E}/results/leaderboard`)))
  })

  it('gäst får inte skriva topplistan eller Kvällens glögg', async () => {
    await assertFails(set(ref(db('anna'), `${E}/results/leaderboard/anna`), full.a))
    await assertFails(set(ref(db('anna'), `${E}/results/gloggOfEvening/vanlig`), { gId: 'g1', avg: 5 }))
  })
})

describe('rättningen', () => {
  // Samma skrivning som showReview() i src/data/quiz.ts
  const review = { 'live/review': { qId: 'q1' }, 'reveal/correct/q1': 'B' }

  it('admin visar en fråga och kopierar rätt svar till reveal/, som gäster får läsa', async () => {
    await assertSucceeds(update(ref(db('admin'), E), review))
    await assertSucceeds(get(ref(db('anna'), `${E}/reveal/correct`)))
  })

  it('gäst får inte avslöja rätt svar själv', async () => {
    await assertFails(update(ref(db('anna'), E), review))
    await assertFails(set(ref(db('anna'), `${E}/reveal/correct/q1`), 'B'))
  })
})

describe('glöggprovningen', () => {
  const state = { serving: 2, next: 3 }

  it('admin serverar per klass och gäster ser det', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/live/tasting/vanlig`), state))
    await assertSucceeds(get(ref(db('anna'), `${E}/live/tasting`)))
  })

  it('gäst får inte byta glögg eller läsa andras betyg', async () => {
    await assertFails(set(ref(db('anna'), `${E}/live/tasting/vanlig`), state))
    await assertFails(get(ref(db('anna'), `${E}/ratings`)))
  })
})

describe('förbered kvällen', () => {
  // Samma skrivning som savePreparation() med toPayload() i src/admin/preparation.ts
  const changes = {
    'config/name': 'Glöggkväll',
    'config/gloggs': { g1: { class: 'vanlig', name: 'A', description: '' }, g2: { class: 'vanlig', name: 'B', description: '' } },
    'config/criteria': { c1: { name: 'Smak', order: 1, lowIsGood: false } },
    'config/songs': { s1: { order: 1, spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78', startMs: 30_000, secondsPerQuestion: 30 } },
    'config/questions': {
      q1: { songId: 's1', order: 1, text: 'Årtal?', answerType: 'text', options: { A: '1984', B: '1985', C: '1986', D: '1987' } },
    },
    'secret/numbers': { vanlig: { 1: 'g2', 2: 'g1' }, alkfri: {} },
    'secret/correct': { q1: 'A' },
    'secret/joinCode': 'tomte',
  }

  it('admin sparar glögger, kriterier, nummer och kod i ett anrop', async () => {
    await assertSucceeds(update(ref(db('admin'), E), changes))
  })

  it('gäst får inte spara och inte läsa numren eller facit', async () => {
    await assertFails(update(ref(db('anna'), E), changes))
    await assertFails(get(ref(db('anna'), `${E}/secret/numbers`)))
    await assertFails(get(ref(db('anna'), `${E}/secret/correct`)))
  })

  it('gäst får läsa frågorna, som inte innehåller facit', async () => {
    await assertSucceeds(update(ref(db('admin'), E), changes))
    await assertSucceeds(get(ref(db('anna'), `${E}/config/questions`)))
  })
})

// Hela regelverket enligt docs/spec.md (#23): det som inte redan täcks ovan.
describe('fullständiga regler', () => {
  async function seed(path: string, value: unknown) {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/${path}`), value))
  }

  describe('bara admin skriver kvällen', () => {
    const areas = ['config/name', 'secret/joinCode', 'live/stage', 'reveal/correct/q1', 'results/leaderboard/anna', 'assets/i1']

    it.each(areas)('gäst får inte skriva %s', async (path) => {
      await assertFails(set(ref(db('anna'), `${E}/${path}`), 'x'))
    })

    it('ingen inloggning: inga skrivningar alls, inte heller som gäst', async () => {
      for (const path of [...areas, 'guests/okand', 'answers/q1/okand', 'ratings/okand/1/c1', 'guesses/okand']) {
        await assertFails(set(ref(db(), `${E}/${path}`), 'x'))
      }
    })

    it('ingen får skriva /admins, inte ens en admin', async () => {
      await assertFails(set(ref(db('admin'), 'admins/anna'), true))
      await assertFails(set(ref(db('anna'), 'admins/anna'), true))
    })

    it('ett inloggat konto som inte står under /admins är inte admin', async () => {
      await assertFails(set(ref(db('okand'), `${E}/live/stage`), 'done'))
      await assertFails(get(ref(db('okand'), `${E}/secret`)))
    })

    it('gäst får inte läsa reveal/ eller results/ utan att ha gått med', async () => {
      await assertFails(get(ref(db('okand'), `${E}/reveal`)))
      await assertFails(get(ref(db('okand'), `${E}/results`)))
      await assertSucceeds(get(ref(db('anna'), `${E}/results`)))
    })
  })

  describe('guests', () => {
    const base = { name: 'Bertil', class: 'vanlig', joinCode: 'hemlig', joinedAt: serverTimestamp() }

    it('nekar tomt namn, okänd klass, extra fält och tid från klientens klocka', async () => {
      await assertFails(set(ref(db('bertil'), `${E}/guests/bertil`), { ...base, name: '' }))
      await assertFails(set(ref(db('bertil'), `${E}/guests/bertil`), { ...base, class: 'stark' }))
      await assertFails(set(ref(db('bertil'), `${E}/guests/bertil`), { ...base, admin: true }))
      await assertFails(set(ref(db('bertil'), `${E}/guests/bertil`), { ...base, joinedAt: Date.now() }))
      await assertSucceeds(set(ref(db('bertil'), `${E}/guests/bertil`), base))
    })

    it('gäst kan inte byta namn eller ta bort sig själv', async () => {
      await assertFails(set(ref(db('anna'), `${E}/guests/anna/name`), 'Admin'))
      await assertFails(set(ref(db('anna'), `${E}/guests/anna`), null))
    })
  })

  describe('answers', () => {
    it('nekar svar från någon som inte har gått med', async () => {
      await assertFails(set(ref(db('okand'), `${E}/answers/q1/okand`), { choice: 'A', at: serverTimestamp() }))
    })

    it('nekar extra fält och svar utanför quizfasen', async () => {
      await assertFails(set(ref(db('anna'), `${E}/answers/q1/anna`), { choice: 'A', at: serverTimestamp(), stars: 3 }))
      await setLive({ stage: 'evening', quiz: { state: 'closed', songId: 's1', qId: 'q1', openedAt: Date.now(), durationMs: 60_000 } })
      await assertFails(set(ref(db('anna'), `${E}/answers/q1/anna`), { choice: 'A', at: serverTimestamp() }))
    })
  })

  describe('kartfrågor', () => {
    const answer = (qId: string, choice: unknown) =>
      set(ref(db('anna'), `${E}/answers/${qId}/anna`), { choice, at: serverTimestamp() })
    const openQuestion = (qId: string) =>
      setLive({ stage: 'evening', quiz: { state: 'open', songId: 's1', qId, openedAt: Date.now(), durationMs: 60_000 } })

    beforeEach(async () => {
      await seed('config/questions', {
        q1: { songId: 's1', order: 1, text: 'Vem sjunger?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
        q4: { songId: 's1', order: 2, text: 'Var spelades videon in?', answerType: 'map', options: { region: 'europe' } },
      })
    })

    it('godkänner en punkt, också i kanterna', async () => {
      await openQuestion('q4')
      await assertSucceeds(answer('q4', { lat: 46.1081, lng: 7.9283 }))
      await assertSucceeds(answer('q4', { lat: -90, lng: -180 }))
      await assertSucceeds(answer('q4', { lat: 90, lng: 180 }))
    })

    it('nekar punkter utanför jorden, text och extra fält', async () => {
      await openQuestion('q4')
      await assertFails(answer('q4', { lat: 91, lng: 0 }))
      await assertFails(answer('q4', { lat: 0, lng: -181 }))
      await assertFails(answer('q4', { lat: '46', lng: 7 }))
      await assertFails(answer('q4', { lat: 46 }))
      await assertFails(answer('q4', { lat: 46, lng: 7, region: 'europe' }))
    })

    it('nekar en bokstav eller ett år på en kartfråga', async () => {
      await openQuestion('q4')
      await assertFails(answer('q4', 'A'))
      await assertFails(answer('q4', 1984))
    })

    it('nekar en punkt på en vanlig fråga', async () => {
      await openQuestion('q1')
      await assertFails(answer('q1', { lat: 46, lng: 7 }))
      await assertSucceeds(answer('q1', 'C'))
    })
  })

  describe('årtalsfrågor', () => {
    const answer = (qId: string, choice: unknown) =>
      set(ref(db('anna'), `${E}/answers/${qId}/anna`), { choice, at: serverTimestamp() })
    const openQuestion = (qId: string) =>
      setLive({ stage: 'evening', quiz: { state: 'open', songId: 's1', qId, openedAt: Date.now(), durationMs: 60_000 } })

    beforeEach(async () => {
      await seed('config/questions', {
        q1: { songId: 's1', order: 1, text: 'Vem sjunger?', answerType: 'text', options: { A: 'a', B: 'b', C: 'c', D: 'd' } },
        q2: { songId: 's1', order: 2, text: 'Vilket år?', answerType: 'year', options: { min: 1970, max: 2020 } },
      })
      await seed('secret/correct/q2', 1984)
    })

    it('godkänner ett helt år på tidslinjen, också ändpunkterna', async () => {
      await openQuestion('q2')
      await assertSucceeds(answer('q2', 1984))
      await assertSucceeds(answer('q2', 1970))
      await assertSucceeds(answer('q2', 2020))
    })

    it('nekar ett årtal utanför tidslinjen', async () => {
      await openQuestion('q2')
      await assertFails(answer('q2', 1969))
      await assertFails(answer('q2', 2021))
    })

    it('nekar ett årtal med decimaler', async () => {
      await openQuestion('q2')
      await assertFails(answer('q2', 1984.5))
    })

    it('nekar en bokstav på en årtalsfråga', async () => {
      await openQuestion('q2')
      await assertFails(answer('q2', 'A'))
      await assertFails(answer('q2', '1984'))
    })

    it('nekar ett årtal på en vanlig fråga, men godkänner en bokstav', async () => {
      await openQuestion('q1')
      await assertFails(answer('q1', 1984))
      await assertSucceeds(answer('q1', 'B'))
    })

    it('flaggfråga: svaret är en bokstav A–D, inte ett år eller en landskod', async () => {
      await seed('config/questions/q3', {
        songId: 's1',
        order: 3,
        text: 'Vilket land?',
        answerType: 'flag',
        options: { A: 'SE', B: 'NO', C: 'DK', D: 'FI' },
      })
      await openQuestion('q3')
      await assertFails(answer('q3', 1984))
      await assertFails(answer('q3', 'SE'))
      await assertSucceeds(answer('q3', 'C'))
    })

    it('admin sparar facit som heltal och visar det i rättningen; gäster läser inte secret', async () => {
      await assertSucceeds(set(ref(db('admin'), `${E}/secret/correct/q2`), 1985))
      await assertSucceeds(update(ref(db('admin'), E), { 'live/wrapup/qId': 'q2', 'reveal/correct/q2': 1985 }))
      expect(await read(`${E}/reveal/correct/q2`)).toBe(1985)
      await assertFails(get(ref(db('anna'), `${E}/secret/correct`)))
    })
  })

  describe('ratings', () => {
    beforeEach(async () => {
      await setLive({
        stage: 'evening',
        tasting: { vanlig: { open: true, serving: 1, next: null }, alkfri: { open: true, serving: 1, next: null } },
      })
    })

    it('nekar decimaltal och nummer som inte finns i gästens klass', async () => {
      await assertFails(set(ref(db('anna'), `${E}/ratings/anna/1/c1`), 3.5))
      await seed('guests/cecilia', { name: 'Cecilia', class: 'alkfri', joinCode: 'hemlig', joinedAt: 1 })
      // Nummer 1 finns bara i vanlig.
      await assertFails(set(ref(db('cecilia'), `${E}/ratings/cecilia/1/c1`), 4))
    })

    it('nekar betyg från någon som inte har gått med', async () => {
      await assertFails(set(ref(db('okand'), `${E}/ratings/okand/1/c1`), 4))
    })
  })

  describe('guesses', () => {
    beforeEach(async () => {
      await setLive({ stage: 'wrapup', wrapup: { step: 'guess' } })
      await seed('config/gloggs/g2', { class: 'alkfri', name: 'Äpple', description: '' })
    })

    it('nekar glögger från den andra klassen och nummer som inte finns i klassen', async () => {
      const guesses = ref(db('anna'), `${E}/guesses/anna`)
      await assertFails(set(guesses, { map: { 1: 'g2' }, locked: false }))
      await assertFails(set(guesses, { map: { 7: 'g1' }, locked: false }))
      await assertSucceeds(set(guesses, { map: { 1: 'g1' }, locked: false }))
    })

    it('nekar extra fält och gissningar från någon som inte har gått med', async () => {
      await assertFails(set(ref(db('anna'), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: false, score: 6 }))
      await assertFails(set(ref(db('okand'), `${E}/guesses/okand`), { map: {}, locked: false }))
    })

    it('en låst gissning kan inte tas bort', async () => {
      await assertSucceeds(set(ref(db('anna'), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: true }))
      await assertFails(set(ref(db('anna'), `${E}/guesses/anna`), null))
    })
  })
})

describe('tre oberoende lägen', () => {
  const answer = () => set(ref(db('anna'), `${E}/answers/q1/anna`), { choice: 'A', at: serverTimestamp() })
  const rate = () => set(ref(db('anna'), `${E}/ratings/anna/1/c1`), 4)

  it('Pausa låten och Hoppa över låten (idle med qId) godkänns utan tider, och tar inte emot svar', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/live/quiz`), { state: 'idle', qId: 'q1' }))
    await assertFails(answer())
  })

  it('nekar svar medan låten spelar men frågan inte visats', async () => {
    await setLive({ stage: 'evening', quiz: { state: 'playing', songId: 's1', qId: 'q1' } })
    await assertFails(answer())
  })

  it('godkänner rankning medan en fråga är öppen, och svar samtidigt', async () => {
    await setLive({
      stage: 'evening',
      tasting: { vanlig: { open: true, serving: 1, next: null } },
      quiz: { state: 'open', songId: 's1', qId: 'q1', openedAt: Date.now(), durationMs: 60_000 },
    })
    await assertSucceeds(rate())
    await assertSucceeds(answer())
  })

  it('rankningen följer gästens egen klass', async () => {
    await setLive({
      stage: 'evening',
      tasting: { vanlig: { open: false, serving: 1, next: null }, alkfri: { open: true, serving: 1, next: null } },
    })
    await assertFails(rate())
  })

  it.each(['lobby', 'evening', 'wrapup', 'done'] as const)('lägesknappen %s (stageChanges) godkänns', async (stage) => {
    const live = { stage: 'evening' as const, quiz: { state: 'open' as const, qId: 'q1', openedAt: Date.now(), durationMs: 60_000 } }
    await assertSucceeds(update(ref(db('admin'), E), stageChanges(stage, live)))
  })

  it.each(['review', 'guess', 'reveal', 'done'] as const)('stegfliken %s (wrapupStepChanges) godkänns', async (step) => {
    await assertSucceeds(update(ref(db('admin'), E), wrapupStepChanges(step)))
  })

  it('gissningen kräver steget guess, inte bara att kvällen är i avslutningen', async () => {
    await setLive({ stage: 'wrapup', wrapup: { step: 'review' } })
    await assertFails(set(ref(db('anna'), `${E}/guesses/anna`), { map: { 1: 'g1' }, locked: false }))
  })
})

describe('nollställ kvällen', () => {
  it('admin tar bort kvällens resultat i ett anrop, och förberedelserna finns kvar', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), E), {
        'ratings/anna': { 1: { c1: 4 } },
        'notes/anna': { 1: 'kanel' },
        'answers/q1/anna': { choice: 'A', at: 1 },
        'results/leaderboard/anna': { points: 1, stars: 3, rank: 1, name: 'Anna' },
        'secret/quizTimes/q1': { openedAt: 1, durationMs: 20_000 },
      }),
    )
    await assertSucceeds(update(ref(db('admin'), E), resetChanges(false)))
    const after = await read(E)
    expect(after.ratings).toBeUndefined()
    expect(after.notes).toBeUndefined()
    expect(after.answers).toBeUndefined()
    expect(after.results).toBeUndefined()
    expect(after.live).toBeUndefined()
    expect(after.secret.quizTimes).toBeUndefined()
    expect(after.secret.joinCode).toBe('hemlig')
    expect(after.secret.correct).toEqual({ q1: 'B' })
    expect(after.config.name).toBe('Test')
    expect(after.guests.anna).toBeDefined()
  })

  it('med gästerna tas även guests/ bort', async () => {
    await assertSucceeds(update(ref(db('admin'), E), resetChanges(true)))
    expect((await read(E)).guests).toBeUndefined()
  })

  it('gäster får inte nollställa kvällen', async () => {
    await assertFails(update(ref(db('anna'), E), resetChanges(false)))
  })
})

describe('kvällar', () => {
  it('admin läser och skriver registret, gäster och okända får inte', async () => {
    await assertSucceeds(set(ref(db('admin'), 'eventIndex/test'), { name: 'Test', updatedAt: serverTimestamp() }))
    await assertSucceeds(get(ref(db('admin'), 'eventIndex')))
    await assertFails(get(ref(db('anna'), 'eventIndex')))
    await assertFails(set(ref(db('anna'), 'eventIndex/test'), { name: 'Hack' }))
    await assertFails(get(ref(db(), 'eventIndex')))
  })

  it('registret tar bara emot giltiga id och ett namn', async () => {
    await assertFails(set(ref(db('admin'), 'eventIndex/Ogiltigt Id'), { name: 'X' }))
    await assertFails(set(ref(db('admin'), 'eventIndex/ok-id'), { updatedAt: 1 }))
  })

  it('admin skapar en ny kväll med kopierade förberedelser i ett anrop från roten', async () => {
    const source = await read(E)
    const changes = createChanges(
      { eventId: 'ny-kvall', name: 'Ny kväll', joinCode: 'ny-kod' },
      { config: source.config, assets: null, numbers: source.secret.numbers, correct: source.secret.correct },
      1,
    )
    await assertSucceeds(update(ref(db('admin')), changes))
    const created = await read('events/ny-kvall')
    expect(created.config.name).toBe('Ny kväll')
    expect(created.config.joinOpen).toBe(false)
    expect(created.secret).toEqual({ joinCode: 'ny-kod', numbers: source.secret.numbers, correct: source.secret.correct })
    expect(created.guests).toBeUndefined()
  })

  it('gäster får inte skapa kvällar', async () => {
    const changes = createChanges({ eventId: 'hack', name: 'Hack', joinCode: 'x' }, null, 1)
    await assertFails(update(ref(db('anna')), changes))
  })
})

describe('Sonos-bryggan och uppspelningen (#145)', () => {
  const request = { id: 'r1', action: 'play', songId: 's1', startMs: 45_000, at: 1 }

  beforeEach(async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), '/'), {
        'bridges/brygga': true,
        [`${E}/config/songs`]: { s1: { order: 1, spotifyUri: 'spotify:track:2FRnf9qhLbvw8fu4IBXx78', startMs: 45_000, secondsPerQuestion: 20 } },
        [`${E}/config/player`]: { mode: 'sonos', sonosRoom: 'Tv-rum', volume: 20 },
        [`${E}/live/player/request`]: request,
        [`${E}/answers/q1/anna`]: { choice: 'A', at: 1 },
      }),
    )
  })

  it('bryggan läser config/songs, config/player och live/player', async () => {
    await assertSucceeds(get(ref(db('brygga'), `${E}/config/songs`)))
    await assertSucceeds(get(ref(db('brygga'), `${E}/config/player`)))
    await assertSucceeds(get(ref(db('brygga'), `${E}/live/player`)))
  })

  it('bryggan nekas läsa secret/, answers/, guests/ och resten av kvällen', async () => {
    await assertFails(get(ref(db('brygga'), `${E}/secret`)))
    await assertFails(get(ref(db('brygga'), `${E}/answers`)))
    await assertFails(get(ref(db('brygga'), `${E}/guests`)))
    await assertFails(get(ref(db('brygga'), `${E}/config/questions`)))
    await assertFails(get(ref(db('brygga'), `${E}/live/quiz`)))
    await assertFails(get(ref(db('brygga'), E)))
  })

  it('bryggan skriver live/player/bridge och live/player/status', async () => {
    await assertSucceeds(set(ref(db('brygga'), `${E}/live/player/bridge`), { online: true, rooms: ['Tv-rum', 'Kök'], lastSeen: serverTimestamp() }))
    await assertSucceeds(update(ref(db('brygga'), `${E}/live/player/bridge`), { online: false }))
    await assertSucceeds(set(ref(db('brygga'), `${E}/live/player/status`), { state: 'playing', songId: 's1', requestId: 'r1' }))
    await assertSucceeds(set(ref(db('brygga'), `${E}/live/player/status`), { state: 'error', requestId: 'r1', error: 'Hittar inget rum som heter Tv-rum.' }))
    await assertFails(set(ref(db('brygga'), `${E}/live/player/status`), { state: 'dansar', requestId: 'r1' }))
  })

  it('bryggan nekas skriva live/player/request, live/quiz och config/player', async () => {
    await assertFails(set(ref(db('brygga'), `${E}/live/player/request`), { ...request, id: 'r2' }))
    await assertFails(set(ref(db('brygga'), `${E}/live/quiz`), { state: 'idle' }))
    await assertFails(set(ref(db('brygga'), `${E}/config/player/mode`), 'spotify'))
  })

  it('en gäst nekas skriva live/player, men läser den som resten av live/', async () => {
    await assertFails(set(ref(db('anna'), `${E}/live/player/request`), { ...request, id: 'r3' }))
    await assertFails(set(ref(db('anna'), `${E}/live/player/status`), { state: 'paused', requestId: 'r1' }))
    await assertFails(set(ref(db('anna'), `${E}/live/player/bridge`), { online: false }))
    await assertSucceeds(get(ref(db('anna'), `${E}/live/player`)))
  })

  it('admin skriver hela live/player och config/player, och Spela låt i samma update som live/quiz', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/config/player`), { mode: 'spotify', spotifyDeviceId: 'd1', spotifyDeviceName: 'MacBook', volume: 30 }))
    await assertSucceeds(
      update(ref(db('admin'), E), {
        'live/quiz': { state: 'playing', songId: 's1', qId: 'q1' },
        'live/player/request': { id: 'r4', action: 'play', songId: 's1', startMs: 45_000, at: serverTimestamp() },
      }),
    )
    await assertSucceeds(set(ref(db('admin'), `${E}/live/player/status`), { state: 'playing', songId: 's1', requestId: 'r4' }))
    await assertSucceeds(set(ref(db('admin'), `${E}/live/player/bridge`), { online: false }))
  })

  it('admin skickar resume (Spela vidare, #167)', async () => {
    await assertSucceeds(set(ref(db('admin'), `${E}/live/player/request`), { id: 'r6', action: 'resume', songId: 's1', at: serverTimestamp() }))
  })

  it('ogiltiga värden nekas även för admin', async () => {
    await assertFails(set(ref(db('admin'), `${E}/config/player/mode`), 'kassett'))
    await assertFails(set(ref(db('admin'), `${E}/config/player/volume`), 120))
    await assertFails(set(ref(db('admin'), `${E}/live/player/request`), { id: 'r5', action: 'spola', at: 1 }))
    await assertFails(set(ref(db('admin'), `${E}/live/player/request`), { action: 'play', at: 1 }))
  })

  it('/bridges går varken att läsa eller skriva, inte ens för admin', async () => {
    await assertFails(get(ref(db('admin'), 'bridges')))
    await assertFails(set(ref(db('admin'), 'bridges/ny'), true))
    await assertFails(get(ref(db('brygga'), 'bridges/brygga')))
  })
})

describe('Röd tråd: threadAnswers', () => {
  const THREAD = { songIds: ['s1', 's2', 's3', 's4'], durationMs: 120_000, medleyMs: 10_000 }
  const path = (uid = 'anna') => `${E}/threadAnswers/${uid}`
  // Samma skrivningar som saveThreadDraft() och lockThreadAnswer() i src/data/thread.ts
  const draft = (text: string, uid = 'anna', owner = uid) => set(ref(db(uid), path(owner)), { text, at: serverTimestamp() })
  const lock = (text: string, playedAtLock: number, uid = 'anna') =>
    set(ref(db(uid), path(uid)), { text, at: serverTimestamp(), locked: true, playedAtLock })

  async function setThreadConfig(config: object | null = THREAD) {
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), `${E}/config/thread`), config))
  }

  beforeEach(async () => {
    await setThreadConfig()
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), `${E}/secret`), {
        thread: { answer: 'En färg i titeln', accepted: ['färg'], titles: { s1: 'Blue Christmas' } },
        threadGrades: { farg: 'right' },
      }),
    )
  })

  it('godkänner utkast före tråd-frågan', async () => {
    await assertSucceeds(draft('Färger'))
    await assertSucceeds(draft('Färger i titeln'))
    expect((await read(path())).text).toBe('Färger i titeln')
  })

  it('godkänner utkast medan tråd-frågan är öppen', async () => {
    await setLive({ stage: 'evening', thread: { state: 'open', openedAt: Date.now(), durationMs: 120_000, played: 4 } })
    await assertSucceeds(draft('Färger'))
  })

  it('godkänner låsning med rätt playedAtLock', async () => {
    await setLive({ stage: 'evening', thread: { played: 2 } })
    await assertSucceeds(lock('Färger', 2))
    expect(await read(path())).toMatchObject({ locked: true, playedAtLock: 2 })
  })

  it('godkänner låsning med playedAtLock 0 när live/thread/played saknas', async () => {
    await assertSucceeds(lock('Färger', 0))
  })

  it('nekar låsning med fel playedAtLock', async () => {
    await setLive({ stage: 'evening', thread: { played: 2 } })
    await assertFails(lock('Färger', 1))
    await assertFails(lock('Färger', 3))
    await setLive({ stage: 'evening' })
    await assertFails(lock('Färger', 1))
  })

  it('nekar skrivning efter sluttiden', async () => {
    await setLive({ stage: 'evening', thread: { state: 'open', openedAt: Date.now() - 200_000, durationMs: 120_000, played: 4 } })
    await assertFails(draft('Färger'))
    await assertFails(lock('Färger', 4))
  })

  it('nekar skrivning när tråd-frågan är stängd eller rättad', async () => {
    await setLive({ stage: 'evening', thread: { state: 'closed', openedAt: Date.now(), durationMs: 120_000, played: 4 } })
    await assertFails(draft('Färger'))
    await setLive({ stage: 'evening', thread: { state: 'graded', openedAt: Date.now(), durationMs: 120_000, played: 4 } })
    await assertFails(draft('Färger'))
  })

  it('nekar alla skrivningar efter låsning', async () => {
    await assertSucceeds(lock('Färger', 0))
    await assertFails(draft('Något annat'))
    await assertFails(lock('Något annat', 0))
    await assertFails(set(ref(db('anna'), path()), null))
  })

  it('nekar skrivning utan config/thread', async () => {
    await setThreadConfig(null)
    await assertFails(draft('Färger'))
    await assertFails(lock('Färger', 0))
  })

  it('nekar text över 80 tecken', async () => {
    await assertSucceeds(draft('x'.repeat(80)))
    await assertFails(draft('x'.repeat(81)))
  })

  it('nekar tom text vid låsning, men godkänner tomt utkast', async () => {
    await assertFails(lock('', 0))
    await assertSucceeds(draft(''))
  })

  it('nekar tidsstämpel från klientens klocka', async () => {
    await assertFails(set(ref(db('anna'), path()), { text: 'Färger', at: Date.now() }))
  })

  it('nekar skrivning i någon annans post', async () => {
    await assertFails(draft('Färger', 'anna', 'bertil'))
  })

  it('nekar skrivning när kvällen inte pågår', async () => {
    for (const stage of ['lobby', 'wrapup', 'done']) {
      await setLive({ stage })
      await assertFails(draft('Färger'))
    }
  })

  it('gäst läser sin egen post men inte andras, och inte secret/thread eller secret/threadGrades', async () => {
    await assertSucceeds(draft('Färger'))
    await env.withSecurityRulesDisabled((ctx) => set(ref(ctx.database(), path('bertil')), { text: 'Jul', at: 1 }))
    await assertSucceeds(get(ref(db('anna'), path())))
    await assertFails(get(ref(db('anna'), path('bertil'))))
    await assertFails(get(ref(db('anna'), `${E}/threadAnswers`)))
    await assertFails(get(ref(db('anna'), `${E}/secret/thread`)))
    await assertFails(get(ref(db('anna'), `${E}/secret/threadGrades`)))
  })

  it('gäst läser config/thread, live/thread, reveal/thread och results/thread', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      update(ref(ctx.database(), E), {
        'live/thread': { state: 'open', openedAt: Date.now(), durationMs: 120_000, played: 4 },
        'reveal/thread': { answer: 'En färg i titeln', titles: { s1: 'Blue Christmas' } },
        'results/thread/anna': { points: 4 },
      }),
    )
    for (const p of ['config/thread', 'live/thread', 'reveal/thread', 'results/thread']) {
      await assertSucceeds(get(ref(db('anna'), `${E}/${p}`)))
      await assertFails(get(ref(db('okand'), `${E}/${p}`)))
    }
  })

  it('admin läser alla trådsvar och skriver secret/thread och secret/threadGrades', async () => {
    await assertSucceeds(draft('Färger'))
    await assertSucceeds(get(ref(db('admin'), `${E}/threadAnswers`)))
    await assertSucceeds(set(ref(db('admin'), `${E}/secret/threadGrades`), { farg: 'partial', _tom: 'wrong' }))
    await assertSucceeds(get(ref(db('admin'), `${E}/secret/thread`)))
  })
})
