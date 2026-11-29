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
