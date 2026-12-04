import { describe, expect, it } from 'vitest'
import { bridgeSettings, decide, EMULATOR_BRIDGE, sonosErrorText, upnpErrorCode, fadeSteps, MAX_AGE_MS, parseEnv, queuePlan, sonosSpotifyMetadata, sonosSpotifyUri } from './logic.mjs'

const now = 1_000_000
const request = { id: 'r1', action: 'play', songId: 's1', startMs: 45_000, at: now - 1_000 }
const base = { handledId: null, statusRequestId: null, mode: 'sonos', serverNow: now }

describe('decide: vilka kommandon bryggan kör', () => {
  it('kör ett nytt kommando i Sonos-läget', () => {
    expect(decide(request, base)).toBe('run')
  })

  it('kör varje id en gång, också efter omstart när status redan kvitterar det', () => {
    expect(decide(request, { ...base, handledId: 'r1' })).toBe('done')
    expect(decide(request, { ...base, statusRequestId: 'r1' })).toBe('done')
  })

  it('ignorerar kommandon äldre än 15 s enligt serverns klocka', () => {
    expect(decide({ ...request, at: now - MAX_AGE_MS - 1 }, base)).toBe('old')
    expect(decide({ ...request, at: now - MAX_AGE_MS }, base)).toBe('run')
    expect(decide({ ...request, at: undefined }, base)).toBe('old')
  })

  it('rör inte Sonos när läget är spotify, manual eller inte valt', () => {
    expect(decide(request, { ...base, mode: 'spotify' })).toBe('mode')
    expect(decide(request, { ...base, mode: 'manual' })).toBe('mode')
    expect(decide(request, { ...base, mode: undefined })).toBe('mode')
  })

  it('inget giltigt kommando', () => {
    expect(decide(null, base)).toBe('none')
    expect(decide({ action: 'play' }, base)).toBe('none')
  })
})

describe('parseEnv', () => {
  it('läser KEY=VALUE, hoppar över kommentarer och tar bort citattecken', () => {
    expect(parseEnv('# kommentar\nEVENT_ID=testkvall\nBRIDGE_PASSWORD="hemligt lösen"\n\nTOM=\r\nX = y ')).toEqual({
      EVENT_ID: 'testkvall',
      BRIDGE_PASSWORD: 'hemligt lösen',
      TOM: '',
      X: 'y',
    })
  })
})

describe('Spotify-låtar i Sonos', () => {
  it('URI med sid och sn från #144', () => {
    expect(sonosSpotifyUri('spotify:track:2FRnf9qhLbvw8fu4IBXx78', '9', '1')).toBe(
      'x-sonos-spotify:spotify%3atrack%3a2FRnf9qhLbvw8fu4IBXx78?sid=9&flags=8224&sn=1',
    )
    expect(sonosSpotifyUri('https://open.spotify.com/track/x', '9', '1')).toBeNull()
  })

  it('metadata pekar på Spotify-tjänsten i Sonos (sid · 256 + 7)', () => {
    const meta = sonosSpotifyMetadata('spotify:track:2FRnf9qhLbvw8fu4IBXx78', '9')
    expect(meta).toContain('00032020spotify%3atrack%3a2FRnf9qhLbvw8fu4IBXx78')
    expect(meta).toContain('SA_RINCON2311_X_#Svc2311-0-Token')
  })
})

describe('fadeSteps: uppton på ungefär 1 s', () => {
  it('fem steg upp till målvolymen', () => {
    expect(fadeSteps(20)).toEqual([4, 8, 12, 16, 20])
    expect(fadeSteps(0)).toEqual([0, 0, 0, 0, 0])
    expect(fadeSteps(150)).toEqual([20, 40, 60, 80, 100])
  })
})

describe('bridgeSettings: kväll och databas väljs i kommandot (#159)', () => {
  const env = { EVENT_ID: 'glogg2026', BRIDGE_EMAIL: 'brygga@glogg.se', BRIDGE_PASSWORD: 'hemligt', FIREBASE_EMULATOR: 'false' }

  it('utan flaggor: riktiga databasen med .env som förut', () => {
    expect(bridgeSettings(env, [])).toEqual({ emulator: false, eventId: 'glogg2026', email: 'brygga@glogg.se', password: 'hemligt' })
  })

  it('--event väljer kväll utan att ändra .env', () => {
    expect(bridgeSettings(env, ['--event', 'testkvall']).eventId).toBe('testkvall')
    expect(bridgeSettings(env, ['--event=testkvall']).eventId).toBe('testkvall')
  })

  it('--emulator: emulatorns bryggkonto och testkvall, oavsett .env', () => {
    expect(bridgeSettings(env, ['--emulator'])).toEqual({ emulator: true, eventId: 'testkvall', ...EMULATOR_BRIDGE })
    expect(bridgeSettings(env, ['--emulator', '--event', 'demo']).eventId).toBe('demo')
  })

  it('FIREBASE_EMULATOR=true i .env fungerar som förut, med kontot i .env', () => {
    expect(bridgeSettings({ ...env, FIREBASE_EMULATOR: 'true' }, [])).toEqual({ emulator: true, eventId: 'glogg2026', email: 'brygga@glogg.se', password: 'hemligt' })
  })

  it('utan kväll säger bryggan till', () => {
    expect(bridgeSettings({}, []).eventId).toBeUndefined()
  })
})

describe('Sonos-fel som begriplig text (#163)', () => {
  const soap = (code) =>
    `upnp: statusCode 500 & upnpErrorCode <s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"><errorCode>${code}</errorCode></UPnPError></detail></s:Fault></s:Body></s:Envelope>`

  it('läser UPnP-koden ur Sonos råa svar', () => {
    expect(upnpErrorCode(soap(701))).toBe(701)
    expect(upnpErrorCode('Hittar inget Sonos-rum som heter Garaget.')).toBeNull()
  })

  it('kända koder får svensk text, okända en kod, och vanliga fel står kvar', () => {
    expect(sonosErrorText(soap(701))).toBe('Det går inte just nu – inget spelar i rummet.')
    expect(sonosErrorText(soap(712))).toBe('Sonos-fel (kod 712).')
    expect(sonosErrorText('Hittar inget Sonos-rum som heter Garaget.')).toBe('Hittar inget Sonos-rum som heter Garaget.')
    expect(sonosErrorText(soap(701))).not.toContain('<')
  })
})

describe('queuePlan: quizlåten i pågående kö (#229)', () => {
  const queue = 'x-rincon-queue:RINCON_347E5C0A1B2C01400#0'

  it('spelar Sonos från kön: direkt efter spåret som spelar', () => {
    expect(queuePlan({ currentUri: queue, nrTracks: '22', track: '1' })).toEqual({ mode: 'insert', position: 2 })
    expect(queuePlan({ currentUri: queue, nrTracks: 22, track: 22 })).toEqual({ mode: 'insert', position: 23 })
  })

  it('tom kö, eller något annat än kön (Spotify Connect, radio): ersätt kön som förut', () => {
    expect(queuePlan({ currentUri: queue, nrTracks: '0', track: '0' })).toEqual({ mode: 'replace' })
    expect(queuePlan({ currentUri: 'x-sonos-vli:RINCON_347E5C0A1B2C01400:2,spotify:abc', nrTracks: '1', track: '1' })).toEqual({ mode: 'replace' })
    expect(queuePlan({ currentUri: 'x-rincon-mp3radio://example.com/stream', nrTracks: '1', track: '1' })).toEqual({ mode: 'replace' })
    expect(queuePlan({})).toEqual({ mode: 'replace' })
  })

  it('konstigt spårnummer: aldrig utanför kön', () => {
    expect(queuePlan({ currentUri: queue, nrTracks: '5', track: '0' })).toEqual({ mode: 'insert', position: 1 })
    expect(queuePlan({ currentUri: queue, nrTracks: '5', track: '9' })).toEqual({ mode: 'insert', position: 6 })
  })
})
