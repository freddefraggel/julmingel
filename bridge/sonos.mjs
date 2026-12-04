// Sonos över det lokala nätet med paketet `sonos` (npm, MIT).
import { DeviceDiscovery, Sonos } from 'sonos'
import { fadeSteps, NOTHING_PLAYING, queuePlan, sonosSpotifyMetadata, sonosSpotifyUri, upnpErrorCode } from './logic.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Kör en paus eller ett stopp; 701 (inget att pausa eller stoppa) räknas som klart. */
async function quiet(action) {
  try {
    await action()
  } catch (e) {
    if (upnpErrorCode(e?.message) !== NOTHING_PLAYING) throw e
  }
}

/** Väntar tills enheten spelar, högst 8 s. */
/** Var quizlåten ska läggas i rummets kö (#229). Går det inte att läsa ersätts kön som förut. */
async function currentQueuePlan(device) {
  try {
    const av = device.avTransportService()
    const [media, position] = await Promise.all([av.GetMediaInfo(), av.GetPositionInfo()])
    return queuePlan({ currentUri: media?.CurrentURI, nrTracks: media?.NrTracks, track: position?.Track })
  } catch {
    return { mode: 'replace' }
  }
}

async function waitForPlaying(device, message) {
  const start = Date.now()
  while ((await device.getCurrentState()) !== 'playing') {
    if (Date.now() - start > 8000) throw new Error(message)
    await sleep(150)
  }
}

/**
 * Styr kvällens Sonos-rum. Varje rum styrs via sin gruppkoordinator, så att
 * en grupperad högtalare spelar med resten av gruppen.
 */
export function createSonos({ host, sid, sn, log = () => {} }) {
  /** Alla Sonos-enheter som svarar på nätet inom några sekunder. */
  function discover(timeout = 3000) {
    return new Promise((resolve, reject) => {
      const found = []
      const search = DeviceDiscovery({ timeout }, (device) => found.push(device))
      search.on('timeout', () => resolve(found))
      search.on('error', reject)
    })
  }

  /**
   * Alla grupper, med rumsnamn och koordinator. Varje enhet tillfrågas, eftersom
   * en enhet bara känner till grupperna i sitt eget Sonos-system: den som svarar
   * först kan höra till ett annat system (#147). Grupperna slås ihop på id.
   */
  async function fetchGroups() {
    const devices = host ? [new Sonos(host)] : await discover()
    const byId = new Map()
    for (const device of devices) {
      const list = await device.getAllGroups().catch(() => [])
      for (const g of list) if (!byId.has(g.ID)) byId.set(g.ID, { name: g.Name, coordinator: g.CoordinatorDevice() })
    }
    return [...byId.values()]
  }

  // Grupperna sparas en minut, så att Spela låt inte väntar på en ny sökning varje gång.
  let cache = null
  async function groups({ fresh = false } = {}) {
    if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.groups
    cache = { at: Date.now(), groups: await fetchGroups() }
    return cache.groups
  }

  const matches = (g, wanted) => g.name.toLowerCase() === wanted || g.name.toLowerCase().split(' + ').includes(wanted)

  /** Gruppkoordinatorn för ett rum. Ett rum i en grupp hittas på gruppens namn eller på sitt eget. */
  async function coordinator(room) {
    const wanted = String(room).toLowerCase()
    let all = await groups()
    let hit = all.find((g) => matches(g, wanted))
    if (!hit) {
      all = await groups({ fresh: true })
      hit = all.find((g) => matches(g, wanted))
    }
    if (!hit) throw new Error(`Hittar inget Sonos-rum som heter ${room}. Finns: ${all.map((g) => g.name).join(', ') || 'inga'}.`)
    return hit.coordinator
  }

  return {
    sid,
    sn,
    log,
    coordinator,
    /** Rummens namn, sorterade. */
    async rooms() {
      return (await groups({ fresh: true })).map((g) => g.name).sort((a, b) => a.localeCompare(b, 'sv'))
    },
    /**
     * Spelar en Spotify-låt i rummet från startMs (#147), utan att låtens början hörs:
     * volym 0 → lägg låten i kön → spela den → vänta på PLAYING → hoppa till
     * startMs → tona upp till volume på ungefär 1 s.
     *
     * Kön (#229): spelar Sonos från sin egen kö läggs quizlåten direkt efter
     * spåret som spelar och spelas i stället för det, så att resten av kön ligger
     * kvar och fortsätter efter quizlåten. Annars ersätts kön som förut.
     */
    async play({ room, spotifyUri, startMs = 0, volume = 20 }) {
      if (!sid || !sn) throw new Error('SONOS_SPOTIFY_SID och SONOS_SPOTIFY_SN saknas i bridge/.env.')
      const uri = sonosSpotifyUri(spotifyUri, sid, sn)
      if (!uri) throw new Error(`Låten har ingen giltig Spotify-länk (${spotifyUri ?? 'saknas'}).`)
      const device = await coordinator(room)
      const plan = await currentQueuePlan(device)
      await device.setVolume(0)
      if (plan.mode === 'replace') await device.flush()
      let queued
      try {
        queued = await device.queue({ uri, metadata: sonosSpotifyMetadata(spotifyUri, sid) }, plan.mode === 'insert' ? plan.position : 0)
      } catch (e) {
        throw new Error(`Sonos hittar inte låten via Spotify. Är Spotify kopplat i Sonos-appen? (${e.message})`)
      }
      await device.selectQueue()
      if (plan.mode === 'insert') {
        // Hoppa till quizlåten; spåret som spelade hoppas över, resten av kön ligger kvar.
        await device.selectTrack(Number(queued?.FirstTrackNumberEnqueued) || plan.position)
      }
      await device.play()
      await waitForPlaying(device, 'Sonos började aldrig spela låten.')
      if (startMs > 0) {
        await device.seek(Math.round(startMs / 1000))
        // Efter hoppet säger Sonos en stund att den byter läge; tona upp först när den spelar igen.
        await waitForPlaying(device, 'Sonos spelade inte vidare efter hoppet.')
      }
      for (const level of fadeSteps(volume)) {
        await device.setVolume(level)
        await sleep(200)
      }
      log(`Spelar i ${room} från ${Math.round(startMs / 1000)} s, volym ${volume}${plan.mode === 'insert' ? `, inlagd som spår ${plan.position} i kön` : ''}.`)
    },
    /** Spelar rummet just nu? */
    async isPlaying(room) {
      const state = await (await coordinator(room)).getCurrentState()
      return state === 'playing' || state === 'transitioning'
    },
    /** Volymen i rummet, t.ex. när grundvolymen ändras medan en låt spelar. */
    async setVolume(room, volume) {
      await (await coordinator(room)).setVolume(Math.max(0, Math.min(100, Math.round(volume))))
    },
    /** Spela vidare (#167): fortsätter det som står pausat i rummet, utan ny kö eller hopp. */
    async resume(room) {
      const device = await coordinator(room)
      await device.play()
      await waitForPlaying(device, 'Sonos spelade inte vidare.')
    },
    /** Pausar rummet. Spelar inget där är det redan som det ska (Sonos svarar 701), och inget fel. */
    async pause(room) {
      await quiet(() => coordinator(room).then((d) => d.pause()))
    },
    async stop(room) {
      await quiet(() => coordinator(room).then((d) => d.stop()))
    },
  }
}
