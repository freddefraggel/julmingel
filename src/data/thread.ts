import { get, ref, serverTimestamp, set, update } from 'firebase/database'
import type { ThreadAnswer, ThreadConfig, ThreadGrade, ThreadReveal, ThreadResult, ThreadSecret } from '../types'
import { THREAD_ANSWER_MAX_LENGTH } from '../types'
import { eventPath, subscribe, type OnError } from './db'
import { firebase } from './firebase'

// Röd tråd (#171). Allt skrivs med update() eller set() på trådens egna
// sökvägar, aldrig på config/ eller secret/ som helhet, så att låtar, frågor
// och facit i ett befintligt event inte rörs.

/** *Förbered kvällen*: sparar tråden, `config/thread` och `secret/thread`, i samma update(). */
export function saveThread(eventId: string, config: ThreadConfig, secret: ThreadSecret): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), { 'config/thread': config, 'secret/thread': secret })
}

/** *Ta bort tråden*: tar bort `config/thread` och `secret/thread`. */
export function removeThread(eventId: string): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), { 'config/thread': null, 'secret/thread': null })
}

/** Facit, godkända formuleringar och titlar, eller null. Bara admin får läsa det. */
export function subscribeThreadSecret(eventId: string, callback: (secret: ThreadSecret | null) => void, onError?: OnError): () => void {
  return subscribe<ThreadSecret>(eventPath(eventId, 'secret', 'thread'), callback, onError)
}

/** Gästens eget trådsvar, eller null. */
export function subscribeOwnThreadAnswer(
  eventId: string,
  uid: string,
  callback: (answer: ThreadAnswer | null) => void,
  onError?: OnError,
): () => void {
  return subscribe<ThreadAnswer>(eventPath(eventId, 'threadAnswers', uid), callback, onError)
}

/** Gästens utkast. Reglerna nekar det efter låsning och efter att tråd-frågan har stängts. */
export function saveThreadDraft(eventId: string, uid: string, text: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'threadAnswers', uid)), {
    text: text.slice(0, THREAD_ANSWER_MAX_LENGTH),
    at: serverTimestamp(),
  })
}

/** *Lås*: `playedAtLock` måste vara nuvarande `live/thread/played` (0 om det saknas), annars nekar reglerna. */
export function lockThreadAnswer(eventId: string, uid: string, text: string, playedAtLock: number): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'threadAnswers', uid)), {
    text: text.slice(0, THREAD_ANSWER_MAX_LENGTH),
    at: serverTimestamp(),
    locked: true,
    playedAtLock,
  })
}

/** Alla gästers trådsvar, uid → svar. Bara admin får läsa dem. */
export function subscribeThreadAnswers(
  eventId: string,
  callback: (answers: Record<string, ThreadAnswer>) => void,
  onError?: OnError,
): () => void {
  return subscribe<Record<string, ThreadAnswer>>(eventPath(eventId, 'threadAnswers'), (answers) => callback(answers ?? {}), onError)
}

/** *Visa Röd tråd-frågan*: tiden startar i serverns tid. */
export function openThreadQuestion(eventId: string, durationMs: number, played: number): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'thread')), {
    state: 'open',
    openedAt: serverTimestamp(),
    durationMs,
    played,
  })
}

/** *+30 s*: ny längd på tråd-frågan. */
export function setThreadDuration(eventId: string, durationMs: number): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'thread', 'durationMs')), durationMs)
}

/** Stänger tråd-frågan (tiden är ute eller *Stäng och rätta tråden*), eller öppnar rättningen igen. */
export function closeThreadQuestion(eventId: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'thread', 'state')), 'closed')
}

/** Rättningen per svarsgrupp, eller tomt. Bara admin får läsa den. */
export function subscribeThreadGrades(
  eventId: string,
  callback: (grades: Record<string, ThreadGrade>) => void,
  onError?: OnError,
): () => void {
  return subscribe<Record<string, ThreadGrade>>(eventPath(eventId, 'secret', 'threadGrades'), (grades) => callback(grades ?? {}), onError)
}

/** *Klar – räkna poäng*: rättningen och `live/thread/state = "graded"` i samma update(). */
export function saveThreadGrades(eventId: string, grades: Record<string, ThreadGrade>): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), { 'secret/threadGrades': grades, 'live/thread/state': 'graded' })
}

/**
 * Steget `thread` i rättningen: titlar och statistik till `reveal/thread`, och
 * resultatet per gäst. Svaret skrivs inte här utan med revealThreadAnswer(),
 * när admin trycker *Avslöja tråden*, och ett redan avslöjat svar rörs inte.
 */
export function writeThreadReveal(
  eventId: string,
  reveal: Omit<ThreadReveal, 'answer'>,
  results: Record<string, ThreadResult>,
): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), {
    'reveal/thread/titles': reveal.titles ?? null,
    'reveal/thread/stats': reveal.stats,
    'results/thread': results,
  })
}

/** *Avslöja tråden*: svaret till `reveal/thread/answer`, och gästerna ser det animeras fram. */
export function revealThreadAnswer(eventId: string, answer: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'reveal', 'thread', 'answer')), answer)
}

/** Steget `thread` (#180): facit och titlar, gästernas svar och rättningen, lästa en gång av admin. */
export async function loadThreadRevealInput(
  eventId: string,
): Promise<{ secret: ThreadSecret | null; answers: Record<string, ThreadAnswer>; grades: Record<string, ThreadGrade> }> {
  const db = firebase().db
  const read = (...parts: string[]) => get(ref(db, eventPath(eventId, ...parts))).then((s) => s.val())
  const [secret, answers, grades] = await Promise.all([read('secret', 'thread'), read('threadAnswers'), read('secret', 'threadGrades')])
  return { secret: secret ?? null, answers: answers ?? {}, grades: grades ?? {} }
}

/** `reveal/thread`, eller null innan steget `thread` har visats. */
export function subscribeThreadReveal(eventId: string, callback: (reveal: ThreadReveal | null) => void, onError?: OnError): () => void {
  return subscribe<ThreadReveal>(eventPath(eventId, 'reveal', 'thread'), callback, onError)
}