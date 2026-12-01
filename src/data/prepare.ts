import { get, push, ref, set, update } from 'firebase/database'
import type { Choice, EventConfig, EventSecret, Stage, ThreadSecret } from '../types'
import { resetChanges } from '../live'
import { eventPath } from './db'
import { firebase } from './firebase'

export type Preparation = {
  config: EventConfig | null
  joinCode: string | null
  numbers: NonNullable<EventSecret['numbers']> | null
  correct: NonNullable<EventSecret['correct']> | null
  stage: Stage | null
  /** secret/thread: facit, godkända formuleringar och titlar för Röd tråd (#173). */
  thread?: ThreadSecret | null
}

/** Läser det som Förbered kvällen redigerar: config/, kod, nummer, facit och Röd tråd från secret/, och kvällens läge. */
export async function loadPreparation(eventId: string): Promise<Preparation> {
  const db = firebase().db
  const [config, joinCode, numbers, correct, stage, thread] = await Promise.all([
    get(ref(db, eventPath(eventId, 'config'))),
    get(ref(db, eventPath(eventId, 'secret', 'joinCode'))),
    get(ref(db, eventPath(eventId, 'secret', 'numbers'))),
    get(ref(db, eventPath(eventId, 'secret', 'correct'))),
    get(ref(db, eventPath(eventId, 'live', 'stage'))),
    get(ref(db, eventPath(eventId, 'secret', 'thread'))),
  ])
  return {
    config: config.val() as EventConfig | null,
    joinCode: joinCode.exists() ? String(joinCode.val()) : null,
    numbers: numbers.val() as NonNullable<EventSecret['numbers']> | null,
    correct: correct.val() as NonNullable<EventSecret['correct']> | null,
    stage: stage.val() as Stage | null,
    thread: thread.val() as ThreadSecret | null,
  }
}

/**
 * Ett nytt slumpmässigt id för en glögg, ett kriterium, en låt eller en fråga. Inget skrivs.
 * Glöggernas id avslöjar alltså inte serveringsordningen.
 */
export function newConfigId(eventId: string, kind: 'gloggs' | 'criteria' | 'songs' | 'questions'): string {
  return push(ref(firebase().db, eventPath(eventId, 'config', kind))).key!
}

/**
 * Sparar allt på Förbered kvällen i ett anrop. Varje sökväg skrivs om helt,
 * så borttagna glögger och kriterier försvinner. Röd tråd (`config/thread`,
 * `secret/thread`) ligger utanför de sökvägarna och rörs inte, utom att
 * borttagna låtar tas bort ur tråden i samma anrop (threadSongRemovals).
 */
export function savePreparation(eventId: string, changes: Record<string, unknown>): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), changes)
}

/**
 * Sparar en ny bild på en glögg direkt, eftersom ImageField tar bort den gamla
 * bilden när den nya är sparad. Bara för glögger som redan finns i databasen.
 */
export function setGloggImage(eventId: string, gId: string, imageId: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'config', 'gloggs', gId, 'imageId')), imageId)
}

/** Som setGloggImage, för ett bildsvar på en fråga som redan är sparad med svarstypen Bild. */
export function setAnswerImage(eventId: string, qId: string, choice: Choice, imageId: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'config', 'questions', qId, 'options', choice)), imageId)
}

/** *Nollställ kvällen* efter ett testvarv (se resetChanges i src/live.ts). Gästerna tas bort bara om admin väljer det. */
export function resetEvening(eventId: string, includeGuests: boolean): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), resetChanges(includeGuests))
}
