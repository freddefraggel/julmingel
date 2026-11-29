// Spike (#144): hittar Sonos-rummen, visar vad som spelas och kan spela en
// Spotify-låt från rätt sekund. Rör inget i Firebase.
//
//   node bridge/spike.mjs                       listar rummen och vad som spelas (inget ljud)
//   node bridge/spike.mjs play <rum> <spotify:track:…> <startMs> [volym]
//                                                spelar låten i rummet från startMs, tre gånger i rad
//
// Sonos vill ha Spotify-låtar som x-sonos-spotify:spotify%3atrack%3a<id>?sid=…&sn=…,
// där sid (tjänst-id) och sn (kontonummer) skiljer sig mellan hem. Spela en
// Spotify-låt från Sonos-appen och kör skriptet utan argument, så skrivs de ut.

import { AsyncDeviceDiscovery } from 'sonos'

const [, , command, roomName, trackUri, startArg, volumeArg] = process.argv

async function rooms() {
  const discovery = new AsyncDeviceDiscovery()
  const any = await discovery.discover({ timeout: 5000 })
  const groups = await any.getAllGroups()
  return groups.map((g) => ({ name: g.Name, coordinator: g.CoordinatorDevice(), members: g.ZoneGroupMember.map((m) => m.ZoneName) }))
}

/** sid och sn ur en Sonos-URI för en Spotify-låt, eller null. */
function spotifyParams(uri) {
  if (!uri || !uri.startsWith('x-sonos-spotify:')) return null
  const query = new URLSearchParams(uri.split('?')[1] ?? '')
  return { sid: query.get('sid'), sn: query.get('sn'), flags: query.get('flags') }
}

async function list() {
  const all = await rooms()
  console.log(`Hittade ${all.length} rum:`)
  for (const room of all) {
    const c = room.coordinator
    const state = await c.getCurrentState().catch(() => '?')
    const track = await c.currentTrack().catch(() => null)
    const volume = await c.getVolume().catch(() => '?')
    console.log(`- ${room.name} (${c.host}) · ${state} · volym ${volume}${room.members.length > 1 ? ` · grupp: ${room.members.join(', ')}` : ''}`)
    if (track) {
      console.log(`    ${track.artist ?? ''} – ${track.title ?? ''}`)
      console.log(`    uri: ${track.uri ?? ''}`)
      const params = spotifyParams(track.uri)
      if (params) console.log(`    Spotify i Sonos: sid=${params.sid} sn=${params.sn}${params.flags ? ` flags=${params.flags}` : ''}`)
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForPlaying(device, timeoutMs = 8000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if ((await device.getCurrentState()) === 'playing') return true
    await sleep(200)
  }
  return false
}

async function play() {
  const sid = process.env.SONOS_SPOTIFY_SID
  const sn = process.env.SONOS_SPOTIFY_SN
  if (!sid || !sn) throw new Error('Sätt SONOS_SPOTIFY_SID och SONOS_SPOTIFY_SN (kör skriptet utan argument medan en Spotify-låt spelas från Sonos-appen).')
  const startMs = Number(startArg ?? 0)
  const volume = Number(volumeArg ?? 15)
  const room = (await rooms()).find((r) => r.name.toLowerCase() === String(roomName).toLowerCase())
  if (!room) throw new Error(`Hittar inget rum som heter ${roomName}.`)
  const device = room.coordinator
  const id = String(trackUri).replace(/^spotify:track:/, '')
  const uri = `x-sonos-spotify:spotify%3atrack%3a${id}?sid=${sid}&flags=8224&sn=${sn}`
  const metadata = `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><item id="00032020spotify%3atrack%3a${id}" restricted="true"><dc:title></dc:title><upnp:class>object.item.audioItem.musicTrack</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">SA_RINCON${Number(sid) * 256 + 7}_X_#Svc${Number(sid) * 256 + 7}-0-Token</desc></item></DIDL-Lite>`

  for (let round = 1; round <= 3; round++) {
    const t0 = Date.now()
    await device.setVolume(0)
    await device.flush()
    await device.queue({ uri, metadata })
    await device.selectQueue()
    await device.play()
    const playing = await waitForPlaying(device)
    if (!playing) throw new Error('Rummet började aldrig spela.')
    await device.seek(Math.round(startMs / 1000))
    // Tona upp på ungefär 1 s.
    for (let v = 1; v <= 5; v++) {
      await device.setVolume(Math.round((volume * v) / 5))
      await sleep(200)
    }
    await sleep(800)
    const position = await device.currentTrack().then((t) => t.position)
    console.log(`Omgång ${round}: spelar i ${room.name}, position ${position} s (mål ${Math.round(startMs / 1000)} s), ${Date.now() - t0} ms från kommando till uppton.`)
    await sleep(3000)
    await device.pause()
    await sleep(1000)
  }
}

try {
  if (command === 'play') await play()
  else await list()
  process.exit(0)
} catch (e) {
  console.error('Fel:', e.message)
  process.exit(1)
}
