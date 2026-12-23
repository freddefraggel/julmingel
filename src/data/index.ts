// Datalagret: det ENDA stället i appen som får importera Firebase.
// Resten av koden pratar med datalagret via funktionerna här, så att Firebase
// kan bytas mot Azure-varianten (se docs/spec.md, Risker) utan att röra vyerna.
export { isWrongCredentials, onUserChanged, signInAdmin, signInGuest, signOut, type SignedInUser } from './auth'
export { eventPath, subscribeConfig, subscribeLive, subscribeServerTimeOffset, type OnError } from './db'
export {
  closeQuestion,
  getQuizTimes,
  openQuestion,
  playSong,
  setQuizIdle,
  sendAnswer,
  setAnsweredCount,
  showReview,
  subscribeAnswers,
  subscribeCorrect,
  subscribeOwnAnswer,
  subscribeReveal,
} from './quiz'
export { getEventName, getEventTasting, getOwnGuest, isJoinOpen, joinEvent, type JoinRequest, type JoinResult } from './guests'
export {
  changeGuestClass,
  openAdminEvent,
  removeGuest,
  setJoinOpen,
  setStage,
  setWrapupStep,
  subscribeGuests,
  type AdminEventResult,
} from './admin'
export { getAssets, removeAsset, saveAsset, subscribeAssets } from './assets'
export { subscribeOwnGuest } from './guests'
export { saveRatings, subscribeOwnRatings } from './ratings'
export {
  loadPreparation,
  newConfigId,
  resetEvening,
  savePreparation,
  setAnswerImage,
  setGloggImage,
  type Preparation,
} from './prepare'
export { setTasting, setTastingOpen, subscribeAllRatings, subscribeNumbers } from './tasting'
export { revealNumber, revealNumbers, saveGuess, subscribeAllGuesses, subscribeOwnGuess } from './guesses'
export { loadResultsInput, subscribeResults, writeResults, type ResultsInput } from './results'
export { createEvent, eventExists, subscribeEventIndex, touchEventIndex } from './events'
export { saveNote, subscribeNotes } from './notes'
export { newPlayerRequestId, savePlayerConfig, sendPlayerRequest, subscribeLivePlayer, subscribePlayerConfig, writePlayerStatus } from './player'
export {
  closeThreadQuestion,
  lockThreadAnswer,
  openThreadQuestion,
  removeThread,
  saveThread,
  saveThreadDraft,
  saveThreadGrades,
  setThreadDuration,
  subscribeOwnThreadAnswer,
  subscribeThreadAnswers,
  subscribeThreadGrades,
  subscribeThreadSecret,
  writeThreadReveal,
} from './thread'
export { loadThreadRevealInput, revealThreadAnswer, subscribeThreadReveal } from './thread'
