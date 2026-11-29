// Sonos över det lokala nätet med paketet `sonos` (npm, MIT).
import { AsyncDeviceDiscovery, Sonos } from 'sonos'

/**
 * Styr kvällens Sonos-rum. Varje rum styrs via sin gruppkoordinator, så att
 * en grupperad högtalare spelar med resten av gruppen.
 */
export function createSonos({ host, sid, sn, log = () => {} }) {
  /** Alla grupper, med rumsnamn och koordinator. */
  async function groups() {
    const any = host ? new Sonos(host) : await new AsyncDeviceDiscovery().discover({ timeout: 5000 })
    const all = await any.getAllGroups()
    return all.map((g) => ({ name: g.Name, coordinator: g.CoordinatorDevice() }))
  }

  /** Gruppkoordinatorn för ett rum. Ett rum i en grupp hittas på gruppens namn eller på sitt eget. */
  async function coordinator(room) {
    const wanted = String(room).toLowerCase()
    const all = await groups()
    const hit = all.find((g) => g.name.toLowerCase() === wanted || g.name.toLowerCase().split(' + ').includes(wanted))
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
      return (await groups()).map((g) => g.name).sort((a, b) => a.localeCompare(b, 'sv'))
    },
    async play() {
      throw new Error('Uppspelning i Sonos kommer i #147.')
    },
    async pause(room) {
      await (await coordinator(room)).pause()
    },
    async stop(room) {
      await (await coordinator(room)).stop()
    },
  }
}
