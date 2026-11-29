// Fyller Firebase Emulator Suite med ett testevent och ett admin-konto,
// så att appen går att prova lokalt. Rör aldrig det riktiga projektet.
//
//   Admin:  admin@julmingel.test / julmingel   (bara i emulatorn)
//           http://127.0.0.1:5173/julmingel/#/admin?e=demo
//   Brygga: brygga@julmingel.test / julmingel  (Sonos-bryggans konto, uid i /bridges)
//   Gäst:   http://127.0.0.1:5173/julmingel/#/?e=demo&k=glogg

// Standardinstansen, som database.rules.json gäller för.
const NAMESPACE = 'demo-glogg-mingel-default-rtdb'
// Samma portar som npm run dev, eller de som firebase emulators:exec anger.
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`
const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000'}`
const ADMIN = { email: 'admin@julmingel.test', password: 'julmingel' }
const BRIDGE = { email: 'brygga@julmingel.test', password: 'julmingel' }
const EVENT_ID = 'demo'

async function waitFor(url, label) {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  throw new Error(`${label} svarar inte på ${url}`)
}

async function identity(method, account) {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...account, returnSecureToken: true }),
  })
  return { ok: res.ok, body: await res.json() }
}

/** Skapar kontot i Auth-emulatorn, eller loggar in om det redan finns. */
async function accountUid(account) {
  const signUp = await identity('signUp', account)
  if (signUp.ok) return signUp.body.localId
  const signIn = await identity('signInWithPassword', account)
  if (signIn.ok) return signIn.body.localId
  throw new Error(`Kunde inte skapa kontot ${account.email}: ${JSON.stringify(signUp.body)}`)
}

async function put(path, value) {
  const res = await fetch(`${DB}/${path}.json?ns=${NAMESPACE}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify(value),
  })
  if (!res.ok) throw new Error(`Kunde inte skriva ${path}: ${res.status} ${await res.text()}`)
}

const demoEvent = {
  config: {
    name: 'Glöggmingel (test)',
    joinOpen: true,
    criteria: {
      c1: { name: 'Smak', order: 1, lowIsGood: false },
      c2: { name: 'Doft', order: 2, lowIsGood: false },
      c3: { name: 'Sötma', order: 3, lowIsGood: true },
    },
    gloggs: {
      g1: { class: 'vanlig', name: 'Klassisk rödvinsglögg', description: 'Kanel, nejlika och apelsin.' },
      g2: { class: 'vanlig', name: 'Vit glögg', description: 'Vitt vin, kardemumma och ingefära.' },
      g3: { class: 'vanlig', name: 'Starkvinsglögg', description: 'Portvin och russin.' },
      g4: { class: 'alkfri', name: 'Svartvinbärsglögg', description: 'Alkoholfri, med svartvinbär.' },
      g5: { class: 'alkfri', name: 'Äppelglögg', description: 'Alkoholfri, med äpple och kanel.' },
    },
  },
  secret: {
    joinCode: 'glogg',
    numbers: {
      vanlig: { 1: 'g2', 2: 'g1', 3: 'g3' },
      alkfri: { 1: 'g5', 2: 'g4' },
    },
  },
  live: {
    stage: 'lobby',
    tasting: {
      vanlig: { open: false, serving: null, next: null },
      alkfri: { open: false, serving: null, next: null },
    },
    quiz: { state: 'idle' },
  },
}

await waitFor(AUTH, 'Auth-emulatorn')
await waitFor(DB, 'Databasemulatorn')
const uid = await accountUid(ADMIN)
await put(`admins/${uid}`, true)
// Sonos-bryggans konto (#145): bara i /bridges, inte admin.
await put(`bridges/${await accountUid(BRIDGE)}`, true)
await put(`events/${EVENT_ID}`, demoEvent)
await put(`eventIndex/${EVENT_ID}`, { name: demoEvent.config.name, updatedAt: Date.now() })

console.log(`Emulatorn är fylld med testdata.
  Admin: ${ADMIN.email} / ${ADMIN.password}
         http://127.0.0.1:5173/julmingel/#/admin?e=${EVENT_ID}
  Brygga: ${BRIDGE.email} / ${BRIDGE.password} (Sonos-bryggan)
  Gäst:  http://127.0.0.1:5173/julmingel/#/?e=${EVENT_ID}&k=${demoEvent.secret.joinCode}
  Appens databas i översikten: http://127.0.0.1:4000/database/${NAMESPACE}/data`)
