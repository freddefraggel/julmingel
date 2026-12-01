import { get, ref, serverTimestamp, set, update } from 'firebase/database'
import type { Answer, AnsweredCount, AnswerValue, EventReveal, EventSecret, PlayerRequest, QuestionTiming } from '../types'
import { playerRequestValue } from './player'
import { eventPath, subscribe, type OnError } from './db'
import { firebase } from './firebase'

/**
 * *Spela låt*: låten startar, men frågan visas inte och tiden går inte.
 * Reglerna tar inte emot svar i det här läget. Med ett uppspelningskommando
 * skrivs live/quiz och live/player/request i samma update(), så att de inte
 * kan glida isär (#148). På en trådlåt skrivs också `live/thread/played`
 * (Röd tråd, #171), räknat med playedAfter() i src/thread.ts.
 */
export function playSong(
  eventId: string,
  songId: string,
  qId: string,
  request?: Omit<PlayerRequest, 'at'>,
  threadPlayed?: number | null,
): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), {
    'live/quiz': { state: 'playing', songId, qId },
    ...(request ? { 'live/player/request': playerRequestValue(request) } : {}),
    ...(typeof threadPlayed === 'number' ? { 'live/thread/played': threadPlayed } : {}),
  })
}

/**
 * *Visa fråga*: skriver `live/quiz` och `secret/quizTimes/{qId}` i samma
 * anrop. Båda får samma `ServerValue.TIMESTAMP`, och databasreglerna nekar
 * `live/quiz` om tiderna inte stämmer med `secret/quizTimes`. Öppnas samma
 * fråga igen gäller den nya tiden.
 */
export function openQuestion(eventId: string, qId: string, songId: string, durationMs: number): Promise<void> {
  const timing = { openedAt: serverTimestamp(), durationMs }
  return update(ref(firebase().db, eventPath(eventId)), {
    'live/quiz': { state: 'open', songId, qId, ...timing },
    [`secret/quizTimes/${qId}`]: timing,
  })
}

/**
 * Quizet står still: låten är pausad eller överhoppad. `qId` är frågan som
 * quizet fortsätter med när admin trycker på *Spela låt* igen.
 */
export function setQuizIdle(eventId: string, qId: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'quiz')), { state: 'idle', qId })
}

/** Stänger frågan när tiden är ute. Svaren är redan låsta av reglerna; mobilerna tar bort frågan. */
export function closeQuestion(eventId: string): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'quiz', 'state')), 'closed')
}

/** Tiderna för alla frågor som har öppnats, till score(). Bara admin får läsa dem. */
export async function getQuizTimes(eventId: string): Promise<Record<string, QuestionTiming>> {
  const snapshot = await get(ref(firebase().db, eventPath(eventId, 'secret', 'quizTimes')))
  return (snapshot.val() as EventSecret['quizTimes'] | null) ?? {}
}

/** Svaren på en fråga, uid → { choice, at }. Bara admin får läsa alla. */
export function subscribeAnswers(
  eventId: string,
  qId: string,
  callback: (answers: Record<string, Answer>) => void,
  onError?: OnError,
): () => void {
  return subscribe<Record<string, Answer>>(eventPath(eventId, 'answers', qId), (answers) => callback(answers ?? {}), onError)
}

/** Facit, qId → rätt svar (A–D, eller ett år på en årtalsfråga). Bara admin får läsa det. */
export function subscribeCorrect(
  eventId: string,
  callback: (correct: Record<string, AnswerValue>) => void,
  onError?: OnError,
): () => void {
  return subscribe<Record<string, AnswerValue>>(eventPath(eventId, 'secret', 'correct'), (correct) => callback(correct ?? {}), onError)
}

/** Gästens eget svar på en fråga, eller null. */
export function subscribeOwnAnswer(
  eventId: string,
  qId: string,
  uid: string,
  callback: (answer: Answer | null) => void,
  onError?: OnError,
): () => void {
  return subscribe<Answer>(eventPath(eventId, 'answers', qId, uid), callback, onError)
}

/**
 * Gästens svar. Tiden sätts av servern, och databasreglerna nekar svaret om
 * frågan inte är den öppna eller om tiden är ute. Varje byte skriver om svaret.
 */
export function sendAnswer(eventId: string, qId: string, uid: string, choice: AnswerValue): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'answers', qId, uid)), { choice, at: serverTimestamp() })
}

/** Admin: hur många som har svarat, till gästernas ”Har svarat x av y”. */
export function setAnsweredCount(eventId: string, answered: AnsweredCount): Promise<void> {
  return set(ref(firebase().db, eventPath(eventId, 'live', 'answered')), answered)
}

/**
 * Rättning: visar en fråga för gästerna. Rätt svar, och frågans tider från
 * secret/quizTimes (#142), kopieras till reveal/ i samma anrop, så att de syns
 * först när frågan gås igenom. Med tiderna räknar gästen ut sina stjärnor.
 */
export function showReview(eventId: string, qId: string, correct: AnswerValue, timing?: QuestionTiming | null): Promise<void> {
  return update(ref(firebase().db, eventPath(eventId)), {
    'live/wrapup/qId': qId,
    [`reveal/correct/${qId}`]: correct,
    ...(timing ? { [`reveal/times/${qId}`]: { openedAt: timing.openedAt, durationMs: timing.durationMs } } : {}),
  })
}

/** Det som admin har avslöjat: rätt svar och glöggernas nummer. Gäster får läsa det. */
export function subscribeReveal(eventId: string, callback: (reveal: EventReveal) => void, onError?: OnError): () => void {
  return subscribe<EventReveal>(eventPath(eventId, 'reveal'), (reveal) => callback(reveal ?? {}), onError)
}
