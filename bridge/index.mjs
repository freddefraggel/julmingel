// Sonos-bryggan (#146): lyssnar på live/player/request i Firebase och styr
// Sonos över det lokala nätet. Startas med `npm run bridge`; konfiguration i
// bridge/.env (se bridge/.env.example). Ingen port öppnas: bryggan ansluter
// utåt till Firebase och inåt till Sonos.

import { readFileSync, existsSync } from 'node:fs'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, onDisconnect, onValue, ref, serverTimestamp, set, update } from 'firebase/database'
import { bridgeSettings, decide, parseEnv, sonosErrorText } from './logic.mjs'
import { createSonos } from './sonos.mjs'

const envFile = new URL('./.env', import.meta.url)
const env = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}), ...process.env }
const need = (key) => {
  if (!env[key]) {
    console.error(`Saknar ${key} i bridge/.env (se bridge/.env.example).`)
    process.exit(1)
  }
  return env[key]
}

const settings = bridgeSettings(env, process.argv.slice(2))
const emulator = settings.emulator
if (!settings.eventId) {
  console.error('Ange kvällen: npm run bridge -- --event glogg2026, eller EVENT_ID i bridge/.env.')
  process.exit(1)
}
const EVENT_ID = settings.eventId
if (!settings.email || !settings.password) {
  console.error('Saknar BRIDGE_EMAIL och BRIDGE_PASSWORD i bridge/.env (bryggans konto, se bridge/.env.example).')
  process.exit(1)
}
const PROJECT = emulator ? 'demo-glogg-mingel' : need('FIREBASE_PROJECT_ID')
const app = initializeApp(
  emulator
    ? { apiKey: 'demo-api-key', projectId: PROJECT, databaseURL: `http://127.0.0.1:9000?ns=${PROJECT}-default-rtdb` }
    : {
        apiKey: need('FIREBASE_API_KEY'),
        authDomain: need('FIREBASE_AUTH_DOMAIN'),
        databaseURL: need('FIREBASE_DATABASE_URL'),
        projectId: PROJECT,
        appId: env.FIREBASE_APP_ID,
      },
)
const auth = getAuth(app)
const db = getDatabase(app)
if (emulator) {
  const [authHost, dbHost] = [env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099', env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000']
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
  const [host, port] = dbHost.split(':')
  connectDatabaseEmulator(db, host, Number(port))
}

const log = (...args) => console.log(new Date().toLocaleTimeString('sv-SE'), ...args)
const event = (path) => ref(db, `events/${EVENT_ID}/${path}`)

const sonos = createSonos({ host: env.SONOS_HOST || undefined, sid: env.SONOS_SPOTIFY_SID, sn: env.SONOS_SPOTIFY_SN, log })

await signInWithEmailAndPassword(auth, settings.email, settings.password)
log(`Inloggad som brygga för kvällen ${EVENT_ID}${emulator ? ' (emulatorn)' : ''}.`)

// Läget och uppgifterna som bryggan behöver.
let offset = 0
let player = {}
let songs = {}
let statusRequestId = null
let handledId = null
// Rummet där senaste låten startade. Byte av rum gäller från nästa Spela låt (#163):
// pausa, stoppa och volym går till rummet där låten faktiskt spelar.
let playingRoom = null
// Medan ett kommando körs (t.ex. uppton) ändras inte volymen utifrån.
let busy = false
onValue(ref(db, '.info/serverTimeOffset'), (s) => (offset = s.val() ?? 0))
let playerLoaded = false
onValue(event('config/player'), (s) => {
  const next = s.val() ?? {}
  // Första värdet vid start är ingen ändring: bryggan rör inte volymen bara för att den startar.
  const changed = playerLoaded && typeof next.volume === 'number' && next.volume !== player.volume
  playerLoaded = true
  player = next
  if (changed && next.mode === 'sonos' && !busy) void followVolume(next.volume)
})

/**
 * Grundvolymen ändras medan en låt spelar: ändra volymen i rummet där den
 * spelar (#163). Efter en omstart vet bryggan inte det, och tar då det valda
 * rummet (#165). Volymen ändras bara i ett rum som faktiskt spelar.
 */
async function followVolume(volume) {
  const room = playingRoom ?? player.sonosRoom
  if (!room) return
  try {
    if (!(await sonos.isPlaying(room))) return
    await sonos.setVolume(room, volume)
    log(`Volym ${volume} i ${room}.`)
  } catch (e) {
    log('Kunde inte ändra volymen:', e.message)
  }
}
onValue(event('config/songs'), (s) => (songs = s.val() ?? {}))
onValue(event('live/player/status'), (s) => (statusRequestId = s.val()?.requestId ?? null))

// Bryggans egen status: online med rumlistan, och offline så fort anslutningen bryts.
const bridgeRef = event('live/player/bridge')
let rooms = []
async function announce() {
  try {
    rooms = await sonos.rooms()
  } catch (e) {
    log('Hittar inga Sonos-rum:', e.message)
  }
  await set(bridgeRef, { online: true, rooms, lastSeen: serverTimestamp() })
}
onValue(ref(db, '.info/connected'), async (s) => {
  if (s.val() !== true) return
  await onDisconnect(bridgeRef).update({ online: false })
  await announce()
  log(`Online. Rum: ${rooms.join(', ') || 'inga'}.`)
})
setInterval(() => void announce().catch(() => {}), 60_000)

// Kommandon: varje id körs en gång, gamla ignoreras, och inget görs utanför Sonos-läget.
let queue = Promise.resolve()
onValue(event('live/player/request'), (snapshot) => {
  const request = snapshot.val()
  const verdict = decide(request, { handledId, statusRequestId, mode: player.mode, serverNow: Date.now() + offset })
  if (verdict === 'none' || verdict === 'done') return
  handledId = request.id
  if (verdict === 'mode') return log(`Läget är ${player.mode ?? 'inte valt'}, inte sonos: rör inte Sonos (${request.action}).`)
  if (verdict === 'old') return log(`Ignorerar gammalt kommando ${request.action} (${request.id}).`)
  // Ett fel i ett kommando får aldrig stoppa kön för nästa.
  queue = queue.then(() => run(request)).catch((e) => log('Fel i kommandot:', e.message))
})


async function run(request) {
  busy = true
  try {
    await execute(request)
  } finally {
    busy = false
  }
}

async function execute(request) {
  const room = request.action === 'play' ? player.sonosRoom : (playingRoom ?? player.sonosRoom)
  const song = request.songId ? songs[request.songId] : null
  log(`Kör ${request.action}${song ? ` ${song.title ?? request.songId}` : ''} i ${room ?? '?'}.`)
  let status
  try {
    if (!room) throw new Error('Inget Sonos-rum är valt. Välj rum under Uppspelning.')
    if (request.action === 'play') {
      // Kommandot kan ha med låtens länk (Spela 5 s, provlyssning av en osparad låt); annars kvällens låtlista.
      const spotifyUri = request.spotifyUri ?? song?.spotifyUri
      if (!spotifyUri) throw new Error('Hittar inte låten i kvällens låtlista.')
      await sonos.play({ room, spotifyUri, startMs: request.startMs ?? song?.startMs ?? 0, volume: player.volume ?? 20 })
      playingRoom = room
      status = { state: 'playing', songId: request.songId ?? null }
    } else if (request.action === 'resume') {
      await sonos.resume(room)
      playingRoom = room
      status = { state: 'playing', songId: request.songId ?? null }
    } else if (request.action === 'pause') {
      await sonos.pause(room)
      // Pausad låt: rummet gäller fortfarande för paus och stopp; volymen följer bara när rummet spelar.
      status = { state: 'paused', songId: request.songId ?? null }
    } else {
      await sonos.stop(room)
      playingRoom = null
      status = { state: 'stopped', songId: null }
    }
  } catch (e) {
    const text = sonosErrorText(e.message)
    log('Fel:', text)
    status = { state: 'error', songId: request.songId ?? null, error: text }
  }
  // Firebase tar inte emot undefined; tomma fält skrivs inte.
  const value = Object.fromEntries(Object.entries({ ...status, requestId: request.id }).filter(([, v]) => v !== undefined && v !== null))
  try {
    await set(event('live/player/status'), value)
  } catch (e) {
    log('Kunde inte skriva status:', e.message)
  }
}

process.on('SIGINT', async () => {
  log('Stänger bryggan.')
  await update(bridgeRef, { online: false }).catch(() => {})
  process.exit(0)
})
