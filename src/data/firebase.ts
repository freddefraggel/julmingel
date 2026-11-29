import { initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database'
import { EMULATOR_PORTS, emulatorHost, firebaseOptions, useEmulator } from './config'

type Firebase = { app: FirebaseApp; auth: Auth; db: Database }

let instance: Firebase | null = null

/** Startar Firebase första gången något i datalagret behöver det. */
export function firebase(): Firebase {
  if (instance) return instance
  const app = initializeApp(firebaseOptions())
  const auth = getAuth(app)
  const db = getDatabase(app)
  if (useEmulator) {
    const host = emulatorHost()
    connectAuthEmulator(auth, `http://${host}:${EMULATOR_PORTS.auth}`, { disableWarnings: true })
    connectDatabaseEmulator(db, host, EMULATOR_PORTS.database)
  }
  instance = { app, auth, db }
  return instance
}
