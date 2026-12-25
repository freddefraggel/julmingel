// Delade typer för datamodellen i docs/spec.md. Allt för en kväll ligger under /events/{eventId}.

/** Gästens klass: vanlig glögg eller alkoholfri. */
export type GuestClass = 'vanlig' | 'alkfri'

/**
 * Kvällens läge, `live/stage`: innan start, pågår (provning och quiz var för
 * sig), rättning och avslöjande, klart.
 */
export type Stage = 'lobby' | 'evening' | 'wrapup' | 'done'

/** Quizets läge: inget, låten spelar (inga svar), frågan är öppen (tiden går), frågan är stängd. */
export type QuizState = 'idle' | 'playing' | 'open' | 'closed'

/** Stegen i rättning och avslöjande, `live/wrapup/step`. */
/** `thread` (Röd tråd) används bara när `config/thread` finns, mellan `guess` och `reveal`. */
export type WrapupStep = 'review' | 'guess' | 'thread' | 'reveal'

/** Svarsalternativ i en quizfråga. */
export type Choice = 'A' | 'B' | 'C' | 'D'

/** Tidpunkt i millisekunder enligt serverns klocka (`ServerValue.TIMESTAMP`). */
export type ServerTime = number

/** När en fråga öppnades och hur länge den var öppen, i serverns tid. */
export type QuestionTiming = {
  /** `ServerValue.TIMESTAMP` */
  openedAt: ServerTime
  durationMs: number
}

/** Glöggens nummer i serveringsordningen, inom en klass. Nycklar i databasen är strängar: "1", "2", … */
export type GloggNumber = string

// ── config/: admin skriver, gäster läser ────────────────────────────────────

export type Criterion = {
  name: string
  order: number
  /** Lågt värde är bra (t.ex. sötma). Räknas som 6 − värdet i Kvällens glögg. */
  lowIsGood: boolean
}

export type Glogg = {
  class: GuestClass
  name: string
  description: string
  imageId?: string
}

export type Song = {
  order: number
  /** `spotify:track:<id>` */
  spotifyUri: string
  /** Visas i kontrollpanelen och i reservläget (”Starta låt 2 – Last Christmas från 0:45”). */
  title?: string
  artist?: string
  startMs: number
  secondsPerQuestion: number
}

/** En quizfråga: A–D med text eller bilder, ett årtal på en tidslinje (#110), eller en plats på kartan. */
export type Question = ChoiceQuestion | YearQuestion | MapQuestion

export type EventConfig = {
  name: string
  joinOpen: boolean
  criteria?: Record<string, Criterion>
  gloggs?: Record<string, Glogg>
  songs?: Record<string, Song>
  questions?: Record<string, Question>
  /** Uppspelningen: Sonos, Spotify eller manuellt (#148). */
  player?: PlayerConfig
  /** Röd tråd, valfri. Saknas = ingen tråd (#171). */
  thread?: ThreadConfig
  /** Glöggprovningen. `false` = bara musikquiz; saknas = provning som förut. */
  tasting?: boolean
}

// ── secret/: bara admin ─────────────────────────────────────────────────────

export type EventSecret = {
  /** Kvällens lösenord, ligger i QR-koden. */
  joinCode: string
  correct?: Record<string, AnswerValue>
  /** Serveringsordningen: klass → nummer → gId. */
  numbers?: Partial<Record<GuestClass, Record<GloggNumber, string>>>
  /** qId → när frågan öppnades. Skrivs i samma anrop som `live/quiz`, så att stjärnorna kan räknas i efterhand. */
  quizTimes?: Record<string, QuestionTiming>
  /** Hela topplistan före avslöjandet. */
  leaderboard?: Record<string, LeaderboardEntry>
  /** Röd tråd: facit, godkända formuleringar och titlar (#171). */
  thread?: ThreadSecret
  /** Röd tråd: rättning per svarsgrupp, nyckeln är den normaliserade texten (`_tom` för tom text). */
  threadGrades?: Record<string, ThreadGrade>
}

// ── live/: admin skriver, alla läser ────────────────────────────────────────

/** Provningen i en klass, oberoende av quizet. */
export type TastingState = {
  /** Gästerna i klassen får ranka. */
  open: boolean
  serving: number | null
  next: number | null
}

/**
 * Quizet, oberoende av provningen. `openedAt` och `durationMs` sätts bara när
 * frågan visas (`state: "open"`), med samma tider i `secret/quizTimes/{qId}`.
 */
export type LiveQuiz = Partial<QuestionTiming> & {
  state: QuizState
  songId?: string
  qId?: string
}

export type LiveWrapup = {
  step: WrapupStep
  /** Frågan som gås igenom i rättningen. */
  qId?: string
  /** 0–4: vid steg 1–4 avslöjas 4:an, 3:an, 2:an och vinnaren. */
  revealStep?: 0 | 1 | 2 | 3 | 4
}

export type LiveState = {
  stage: Stage
  tasting?: Partial<Record<GuestClass, TastingState>>
  quiz?: LiveQuiz
  wrapup?: LiveWrapup
  /** Hur många som har svarat på frågan som visas. Admin skriver det, eftersom gäster inte får läsa andras svar. */
  answered?: AnsweredCount
  /** Uppspelningens kommando och status, och Sonos-bryggan (#148). */
  player?: LivePlayer
  /** Röd tråd: spelade trådlåtar och tråd-frågan (#171). */
  thread?: LiveThread
}

export type AnsweredCount = { qId: string; count: number; total: number }

// ── reveal/: admin kopierar hit vid avslöjandet ─────────────────────────────

export type EventReveal = {
  correct?: Record<string, AnswerValue>
  numbers?: Partial<Record<GuestClass, Record<GloggNumber, string>>>
  /** Frågans tider, kopierade från secret/quizTimes i rättningen, så att gästen ser sina stjärnor (#142). */
  times?: Record<string, QuestionTiming>
  /** Röd tråd, kopierad hit i steget `thread` (#171). */
  thread?: ThreadReveal
}

// ── Gästernas egna noder ────────────────────────────────────────────────────

export type Guest = {
  name: string
  class: GuestClass
  joinCode: string
  joinedAt: ServerTime
}

/** ratings/{uid}/{number}/{cId}: 1–5 */
export type Rating = 1 | 2 | 3 | 4 | 5
export type GuestRatings = Record<GloggNumber, Record<string, Rating>>

export type Answer = {
  /** A–D, ett år (heltal) på en årtalsfråga, eller en punkt på en kartfråga. */
  choice: AnswerValue
  at: ServerTime
}

export type Guess = {
  /** nummer → gId */
  map: Record<GloggNumber, string>
  locked: boolean
}

// ── results/: admin beräknar och skriver ────────────────────────────────────

export type LeaderboardEntry = {
  points: number
  stars: number
  rank: number
  /** Gästens namn, så att mobilerna kan visa topplistan utan att läsa guests/. */
  name: string
}

export type GloggOfEvening = {
  gId: string
  avg: number
}

export type EventResults = {
  leaderboard?: Record<string, LeaderboardEntry>
  gloggOfEvening?: Partial<Record<GuestClass, GloggOfEvening>>
  /** Hela glögglistan: klass → gId → snitt. Skrivs med Kvällens glögg. */
  gloggRanking?: Partial<Record<GuestClass, Record<string, number>>>
  /** Röd tråd per gäst, skrivs i steget `thread` (#171). */
  thread?: Record<string, ThreadResult>
}

// ── Hela eventet ────────────────────────────────────────────────────────────

/** /events/{eventId} */
export type GloggEvent = {
  config: EventConfig
  /** imageId → "data:image/webp;base64,…", eller en https-länk när sajten blockerade hämtningen (CORS). */
  assets?: Record<string, string>
  secret: EventSecret
  live: LiveState
  reveal?: EventReveal
  guests?: Record<string, Guest>
  ratings?: Record<string, GuestRatings>
  /** qId → uid → svar */
  answers?: Record<string, Record<string, Answer>>
  guesses?: Record<string, Guess>
  /** Röd tråd: gästens svar (#171). */
  threadAnswers?: Record<string, ThreadAnswer>
  results?: EventResults
}

/** Gästens egna anteckningar per glögg, notes/{uid}: nummer → fritext (#98). */
export type GuestNotes = Record<GloggNumber, string>

/** Längsta tillåtna anteckning, samma gräns som i databasreglerna. */
export const NOTE_MAX_LENGTH = 500

/**
 * Ett svar eller facit: bokstaven A–D, ett år (heltal) på en årtalsfråga, eller
 * en punkt på en kartfråga. Facit på en kartfråga har också kartbiten (`MapCorrect`).
 */
export type AnswerValue = Choice | number | LatLng | MapCorrect

/** Tidslinjen i en årtalsfråga, `options` när answerType är "year". */
export type YearRange = { min: number; max: number }

type QuestionBase = {
  songId: string
  order: number
  text: string
}

/** Fråga med svaren A–D. */
export type ChoiceQuestion = QuestionBase & {
  answerType: 'text' | 'image' | 'flag'
  /** Text, imageId när answerType är "image", eller landskod (ISO 3166-1 alpha-2, t.ex. "SE") när den är "flag" (#101). */
  options: Record<Choice, string>
}

/** Årtalsfråga: gästen väljer ett år mellan `min` och `max`; facit är ett heltal. */
export type YearQuestion = QuestionBase & {
  answerType: 'year'
  options: YearRange
}

/** Kartfråga: gästen sätter en nål på kartan; facit är en punkt med kartbiten. */
export type MapQuestion = QuestionBase & {
  answerType: 'map'
  options: { region: MapRegion }
}

/** Sant för frågor med svaren A–D (text, bild eller flagga). */
export function isChoiceQuestion(question: Question | undefined | null): question is ChoiceQuestion {
  return !!question && question.answerType !== 'year' && question.answerType !== 'map'
}

/** Svarstexten (eller imageId) för A–D. Tom för årtalsfrågor, som inte har några alternativ. */
export function optionOf(question: Question, choice: Choice): string {
  return isChoiceQuestion(question) ? question.options[choice] : ''
}

// ── Uppspelning (#148) ──────────────────────────────────────────────────────

/** Var musiken spelas: Sonos via bryggan, Spotify direkt från admin-enheten, eller för hand. */
export type PlayerMode = 'sonos' | 'spotify' | 'manual'

/** config/player: kvällens val, som Sonos-bryggan också läser. */
export type PlayerConfig = {
  mode?: PlayerMode
  /** Sonos-rummet, t.ex. ”Vardagsrum”. */
  sonosRoom?: string
  /** Grundvolym 0–100 i Sonos. */
  volume?: number
  spotifyDeviceId?: string
  spotifyDeviceName?: string
}

/** `resume` fortsätter en pausad låt där den stannade (#167). */
export type PlayerAction = 'play' | 'pause' | 'resume' | 'stop'

/** live/player/request: admin skriver, bryggan (Sonos) eller admin-enheten (Spotify) utför. */
export type PlayerRequest = {
  /** Unikt per tryck (push-id); varje id körs en gång. */
  id: string
  action: PlayerAction
  songId?: string
  /** Låtens Spotify-länk, så att även en osparad låt kan spelas (t.ex. provlyssning på Förbered kvällen). */
  spotifyUri?: string
  startMs?: number
  at: ServerTime
}

/** live/player/status: vad som hände med senaste kommandot. */
export type PlayerStatus = {
  state: 'playing' | 'paused' | 'stopped' | 'error'
  songId?: string | null
  requestId: string
  error?: string
}

/** live/player/bridge: Sonos-bryggans närvaro och rum. */
export type BridgeStatus = { online: boolean; rooms?: string[]; lastSeen?: ServerTime }

export type LivePlayer = { request?: PlayerRequest; status?: PlayerStatus; bridge?: BridgeStatus }

// ── Röd tråd (#171) ─────────────────────────────────────────────────────────
// Allt ligger i nya, valfria noder. Ett event utan `config/thread` har ingen tråd.

/** config/thread: trådlåtarna och tiderna. Gäster läser den. */
export type ThreadConfig = {
  songIds: Record<string, true>
  /** Tid för tråd-frågan. */
  durationMs: number
  /** Tid per låt i trådmedleyt. */
  medleyMs: number
  /** sId → var låten börjar i medleyt (ms). Saknas den gäller låtens vanliga starttid. */
  startMs?: Record<string, number>
}

/** secret/thread: bara admin, kopieras till reveal/thread i steget `thread`. */
export type ThreadSecret = {
  /** Facit, t.ex. ”En färg i titeln”. */
  answer: string
  /** Godkända formuleringar, som blir Rätt automatiskt. */
  accepted?: Record<string, string>
  /** sId → ”Blue Christmas – Elvis Presley” */
  titles?: Record<string, string>
}

export type ThreadGrade = 'right' | 'partial' | 'wrong'

export type ThreadState = 'open' | 'closed' | 'graded'

/** live/thread. Saknas `state` har tråd-frågan inte visats; saknas `played` räknas det som 0. */
export type LiveThread = Partial<QuestionTiming> & {
  played?: number
  state?: ThreadState
}

/** threadAnswers/{uid}: gästens svar, max 80 tecken. Efter låsning går det inte att ändra. */
export type ThreadAnswer = {
  text: string
  at: ServerTime
  locked?: true
  /** live/thread/played när gästen låste. */
  playedAtLock?: number
}

/** reveal/thread. `answer` skrivs först när admin trycker *Avslöja tråden*. */
export type ThreadReveal = {
  answer?: string
  titles?: Record<string, string>
  stats: { right: number; lockedRight: number }
}

/** results/thread/{uid}: rätt svar och låsbonus, `points` = poäng + bonus. */
export type ThreadResult = {
  grade: ThreadGrade
  bonus: number
  points: number
}

/** Längsta tillåtna trådsvar, samma gräns som i databasreglerna. */
export const THREAD_ANSWER_MAX_LENGTH = 80

// ── Kartfråga ───────────────────────────────────────────────────────────────

/** Kartbiten som kartfrågan visar från början, och som bestämmer poängstegen (src/map.ts). */
export type MapRegion = 'world' | 'europe' | 'nordic' | 'sweden'

/** En punkt på kartan i grader: lat −90…90, lng −180…180. */
export type LatLng = { lat: number; lng: number }

/** Facit på en kartfråga: platsen och kartbiten, så att poängen kan räknas från facit som för årtal. */
export type MapCorrect = LatLng & { region: MapRegion }
