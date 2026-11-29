import { describe, expect, it } from 'vitest'
import { emulatorHost, readProductionConfig } from './config'

const full = {
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_AUTH_DOMAIN: 'glogg-mingel.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://glogg-mingel-default-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'glogg-mingel',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
} as ImportMetaEnv

describe('readProductionConfig', () => {
  it('läser webbkonfigurationen från miljövariablerna', () => {
    expect(readProductionConfig(full)).toEqual({
      apiKey: 'key',
      authDomain: 'glogg-mingel.firebaseapp.com',
      databaseURL: 'https://glogg-mingel-default-rtdb.firebaseio.com',
      projectId: 'glogg-mingel',
      appId: '1:123:web:abc',
    })
  })

  it('ger null om något värde saknas eller är tomt', () => {
    expect(readProductionConfig({ ...full, VITE_FIREBASE_APP_ID: undefined })).toBeNull()
    expect(readProductionConfig({ ...full, VITE_FIREBASE_API_KEY: '' })).toBeNull()
  })
})

describe('emulatorHost', () => {
  it('samma adress som sidan, så att en mobil på nätet når datorns emulator (npm run dev:lan)', () => {
    expect(emulatorHost('192.168.1.23')).toBe('192.168.1.23')
    expect(emulatorHost('127.0.0.1')).toBe('127.0.0.1')
  })

  it('localhost och tom adress blir 127.0.0.1, där emulatorn lyssnar', () => {
    expect(emulatorHost('localhost')).toBe('127.0.0.1')
    expect(emulatorHost('')).toBe('127.0.0.1')
  })
})
