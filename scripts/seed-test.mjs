// Skriver testkvällen i scripts/testkvall.json till /events/testkvall, med en
// rad i /eventIndex så att den syns under Alla kvällar.
//
//   npm run seed:test             Firebase-emulatorn (standard). Skapar admin-kontot om det saknas.
//   npm run seed:test -- --prod   Det riktiga projektet i .firebaserc, via din firebase-inloggning
//                                 (samma som deploy:rules). Frågar först; --yes hoppar över frågan.
//
//   Admin:  #/admin/forbered?e=testkvall   (i emulatorn: admin@julmingel.test / julmingel)
//   Gäst:   #/?e=testkvall&k=testglogg
//
// Hela /events/testkvall skrivs om, också betyg, svar och gäster från en tidigare körning.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'

const EVENT_ID = 'testkvall'
const event = JSON.parse(readFileSync(new URL('./testkvall.json', import.meta.url), 'utf8'))
const index = { name: event.config.name, updatedAt: Date.now() }

const args = process.argv.slice(2)
const prod = args.includes('--prod')
const yes = args.includes('--yes')

if (prod) await seedProd()
else await seedEmulator()

async function seedProd() {
  const project = JSON.parse(readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8')).projects?.default
  console.log(`Skriver /events/${EVENT_ID} och /eventIndex/${EVENT_ID} i det RIKTIGA projektet ${project}.`)
  console.log('Allt som redan finns under kvällen skrivs över.')
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await rl.question('Fortsätt? (j/N) ')
    rl.close()
    if (!/^j(a)?$/i.test(answer.trim())) {
      console.log('Avbrutet.')
      return
    }
  }
  // En uppdatering på roten med två sökvägar: kvällen ersätts, indexraden läggs till.
  const dir = mkdtempSync(join(tmpdir(), 'julmingel-'))
  const file = join(dir, 'testkvall-update.json')
  writeFileSync(file, JSON.stringify({ [`events/${EVENT_ID}`]: event, [`eventIndex/${EVENT_ID}`]: index }))
  try {
    const result = spawnSync('npx', ['firebase', 'database:update', '/', file, '--project', project, '--force'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    if (result.status !== 0) process.exit(result.status ?? 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(`Klart. Förbered kvällen: https://freddefraggel.github.io/julmingel/#/admin/forbered?e=${EVENT_ID}`)
}

async function seedEmulator() {
  // Standardinstansen, som database.rules.json gäller för (se scripts/seed-emulator.mjs).
  const NAMESPACE = 'demo-glogg-mingel-default-rtdb'
  // Samma portar som npm run dev, eller de som firebase emulators:exec anger.
  const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`
  const DB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000'}`
  const ADMIN = { email: 'admin@julmingel.test', password: 'julmingel' }

  async function reachable(url, label) {
    try {
      await fetch(url)
    } catch {
      throw new Error(`${label} svarar inte på ${url}. Starta emulatorerna först, t.ex. med npm run dev.`)
    }
  }

  async function identity(method) {
    const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...ADMIN, returnSecureToken: true }),
    })
    return { ok: res.ok, body: await res.json() }
  }

  async function put(path, value) {
    const res = await fetch(`${DB}/${path}.json?ns=${NAMESPACE}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify(value),
    })
    if (!res.ok) throw new Error(`Kunde inte skriva ${path}: ${res.status} ${await res.text()}`)
  }

  await reachable(AUTH, 'Auth-emulatorn')
  await reachable(DB, 'Databasemulatorn')
  const signIn = await identity('signInWithPassword')
  const account = signIn.ok ? signIn : await identity('signUp')
  if (!account.ok) throw new Error(`Kunde inte skapa admin-kontot: ${JSON.stringify(account.body)}`)
  await put(`admins/${account.body.localId}`, true)
  await put(`events/${EVENT_ID}`, event)
  await put(`eventIndex/${EVENT_ID}`, index)
  console.log(`Testkvällen finns i emulatorn: ${Object.keys(event.config.questions).length} frågor, ${Object.keys(event.config.gloggs).length} glögger.`)
  console.log(`  Förbered: http://127.0.0.1:5173/julmingel/#/admin/forbered?e=${EVENT_ID}  (${ADMIN.email} / ${ADMIN.password})`)
  console.log(`  Gäst:     http://127.0.0.1:5173/julmingel/#/?e=${EVENT_ID}&k=${event.secret.joinCode}`)
}
