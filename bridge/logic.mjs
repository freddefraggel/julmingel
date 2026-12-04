// Rena beslut för Sonos-bryggan (#146), utan Firebase och Sonos, så att de går att testa.

/** Kommandon äldre än så här körs inte: en omstartad brygga spelar inte upp gamla tryck. */
export const MAX_AGE_MS = 15_000

/**
 * Ska bryggan köra kommandot i live/player/request?
 *
 * - `none`: inget giltigt kommando
 * - `done`: redan kört (samma id som förra gången, eller som status redan kvitterar)
 * - `mode`: läget är inte "sonos", så bryggan rör inte Sonos
 * - `old`: äldre än 15 s enligt serverns klocka
 * - `run`: kör det
 */
export function decide(request, { handledId, statusRequestId, mode, serverNow }) {
  if (!request || typeof request.id !== 'string' || !request.action) return 'none'
  if (request.id === handledId || request.id === statusRequestId) return 'done'
  if (mode !== 'sonos') return 'mode'
  if (typeof request.at !== 'number' || serverNow - request.at > MAX_AGE_MS) return 'old'
  return 'run'
}

/** UPnP-felkoden i ett Sonos-fel (t.ex. 701), eller null. */
export function upnpErrorCode(message) {
  const code = /<errorCode>(\d+)<\/errorCode>/.exec(String(message ?? ''))?.[1]
  return code ? Number(code) : null
}

/** 701 betyder att övergången inte går just nu, t.ex. pausa ett rum där inget spelar. */
export const NOTHING_PLAYING = 701

const UPNP_TEXT = {
  701: 'Det går inte just nu – inget spelar i rummet.',
  714: 'Sonos hittar inte låten. Är Spotify kopplat i Sonos-appen, och stämmer sid och sn i bridge/.env?',
  800: 'Sonos är upptaget. Försök igen.',
  804: 'Sonos hittar inte låten via Spotify.',
}

/**
 * Ett Sonos-fel som begriplig text i live/player/status (#163), i stället för
 * Sonos råa SOAP-svar. Okända koder blir ”Sonos-fel (kod 712).”
 */
export function sonosErrorText(message) {
  const text = String(message ?? '')
  const code = upnpErrorCode(text)
  if (code !== null) return UPNP_TEXT[code] ?? `Sonos-fel (kod ${code}).`
  if (/<s:Envelope|upnp/i.test(text)) return 'Sonos svarade med ett fel.'
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

/** Emulatorns bryggkonto, som npm run dev skapar (scripts/seed-emulator.mjs). */
export const EMULATOR_BRIDGE = { email: 'brygga@julmingel.test', password: 'julmingel' }

/**
 * Bryggans inställningar från bridge/.env och kommandoraden (#159), så att
 * ingenting behöver ändras i .env för att byta kväll eller köra mot emulatorn:
 *
 *   --emulator      emulatorn med emulatorns bryggkonto; kvällen blir testkvall om inget annat anges
 *   --event <id>    kvällen, före EVENT_ID i .env
 *
 * FIREBASE_EMULATOR=true i .env (eller miljön) fungerar som förut.
 */
export function bridgeSettings(env, argv = []) {
  const flag = (name) => argv.includes(`--${name}`)
  const value = (name) => {
    const i = argv.indexOf(`--${name}`)
    if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
    const eq = argv.find((a) => a.startsWith(`--${name}=`))
    return eq ? eq.slice(name.length + 3) : undefined
  }
  const emulatorFlag = flag('emulator')
  const emulator = emulatorFlag || env.FIREBASE_EMULATOR === 'true'
  // Med --emulator gäller emulatorns konto och testkvällen, så att inget i .env (riktiga databasen) behöver ändras.
  const account = emulatorFlag
    ? EMULATOR_BRIDGE
    : { email: env.BRIDGE_EMAIL ?? (emulator ? EMULATOR_BRIDGE.email : undefined), password: env.BRIDGE_PASSWORD ?? (emulator ? EMULATOR_BRIDGE.password : undefined) }
  const defaultEvent = emulatorFlag ? 'testkvall' : (env.EVENT_ID ?? (emulator ? 'testkvall' : undefined))
  return { emulator, eventId: value('event') ?? defaultEvent, ...account }
}

/** Läser en .env-fil: KEY=VALUE per rad, # för kommentarer, valfria citattecken. */
export function parseEnv(text) {
  const env = {}
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (!match || line.trimStart().startsWith('#')) continue
    let value = match[2]
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
    env[match[1]] = value
  }
  return env
}

/** Volymstegen i en uppton på ungefär 1 s (5 steg à 200 ms), till och med målvolymen. */
export function fadeSteps(volume, steps = 5) {
  const target = Math.max(0, Math.min(100, Math.round(volume)))
  return Array.from({ length: steps }, (_, i) => Math.round((target * (i + 1)) / steps))
}

/** Sonos vill ha Spotify-låtar som x-sonos-spotify:spotify%3atrack%3a<id>?sid=…&flags=8224&sn=… (se #144). */
export function sonosSpotifyUri(spotifyUri, sid, sn) {
  const id = /^spotify:track:([A-Za-z0-9]{22})$/.exec(spotifyUri ?? '')?.[1]
  if (!id) return null
  return `x-sonos-spotify:spotify%3atrack%3a${id}?sid=${sid}&flags=8224&sn=${sn}`
}

/** DIDL-metadata som Sonos behöver för att hitta låten via Spotify-kontot i Sonos-appen. */
export function sonosSpotifyMetadata(spotifyUri, sid) {
  const id = /^spotify:track:([A-Za-z0-9]{22})$/.exec(spotifyUri ?? '')?.[1]
  if (!id) return ''
  const service = Number(sid) * 256 + 7
  return `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><item id="00032020spotify%3atrack%3a${id}" restricted="true"><dc:title></dc:title><upnp:class>object.item.audioItem.musicTrack</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">SA_RINCON${service}_X_#Svc${service}-0-Token</desc></item></DIDL-Lite>`
}

/**
 * Var quizlåten läggs (#229): spelar Sonos från sin egen kö läggs den direkt
 * efter spåret som spelar, så att kvällens spellista ligger kvar och fortsätter
 * efter quizlåten. Låten som spelade hoppas över. Är kön tom, eller spelar
 * Sonos något annat (Spotify Connect, radio, linjeingång), ersätts kön som förut.
 *
 * @param {{ currentUri?: string, nrTracks?: number|string, track?: number|string }} info
 *   CurrentURI och NrTracks från GetMediaInfo, Track från GetPositionInfo.
 * @returns {{ mode: 'insert', position: number } | { mode: 'replace' }}
 */
export function queuePlan({ currentUri, nrTracks, track } = {}) {
  const tracks = Number(nrTracks)
  const current = Number(track)
  if (!String(currentUri ?? '').startsWith('x-rincon-queue:') || !(tracks > 0)) return { mode: 'replace' }
  return { mode: 'insert', position: Math.min(Math.max(current, 0), tracks) + 1 }
}
