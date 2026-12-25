import { useState, type ReactNode } from 'react'
import { pause as pausePlayer, play, type SongCue } from '../player'
import { getTrackInfo, isLoggedIn, parseTrackLink } from '../spotify'
import type { Choice, PlayerConfig } from '../types'
import { Button, Card } from '../ui'
import { CountryPicker } from './CountryPicker'
import { GuestPreview } from './GuestPreview'
import { ImageField } from './ImageField'
import {
  answerSeconds,
  CHOICES,
  formatDuration,
  formatStart,
  move,
  newQuestion,
  newSong,
  parseSeconds,
  parseStart,
  questionNumber,
  quizSummary,
  type Draft,
  type DraftQuestion,
  type DraftSong,
} from './preparation'
import { RowActions } from './RowActions'
import { MapQuestion } from './MapQuestion'
import { YearQuestion } from './YearQuestion'

type Props = {
  eventId: string
  draft: Draft
  assets: Record<string, string>
  onEdit: (change: (d: Draft) => Draft) => void
  /** Ny bild på ett bildsvar. Sparas direkt om frågan redan finns som bildfråga. */
  onAnswerImage: (qId: string, choice: Choice, imageId: string) => Promise<void>
  newId: (kind: 'songs' | 'questions') => string
  /** Kvällens uppspelning (config/player), för Lyssna (#148). */
  player?: PlayerConfig
  /** Poäng utöver frågorna i maxpoängen, t.ex. +7 för Röd tråd (#173). */
  extraPoints?: number
  /** Svarstid utöver frågorna, i sekunder: tråd-frågans tid om kvällen har en Röd tråd. */
  extraSeconds?: number
}

type Preview =
  | { songId: string; kind: 'starting' | 'playing' }
  | { songId: string; kind: 'error'; message: string }

/** Musikquizet på Förbered kvällen: låtar i spelordning och frågor per låt. Låten spelar vidare mellan frågorna. */
export function QuizCard({ eventId, draft, assets, onEdit, onAnswerImage, newId, player, extraPoints = 0, extraSeconds = 0 }: Props) {
  const [songId, setSongId] = useState<string | null>(draft.songs[0]?.songId ?? null)
  const [qId, setQId] = useState<string | null>(draft.songs[0]?.questions[0]?.qId ?? null)

  const songIndex = draft.songs.findIndex((s) => s.songId === songId)
  const song = draft.songs[songIndex]
  const questionIndex = song ? song.questions.findIndex((q) => q.qId === qId) : -1
  const question = song?.questions[questionIndex]

  function setSongs(change: (songs: DraftSong[]) => DraftSong[]) {
    onEdit((d) => ({ ...d, songs: change(d.songs) }))
  }
  function setSong(id: string, change: (s: DraftSong) => DraftSong) {
    setSongs((songs) => songs.map((s) => (s.songId === id ? change(s) : s)))
  }
  // Låtar vars titel och artist hämtas från Spotify just nu.
  const [looking, setLooking] = useState<Record<string, boolean>>({})
  // Provlyssning medan admin skriver frågorna (#106).
  const [preview, setPreview] = useState<Preview | null>(null)
  // Frågan som förhandsvisas som gäst (#131).
  const [guestPreview, setGuestPreview] = useState<{ songId: string; qId: string } | null>(null)

  /** Spelar låten från ”Starta vid” på enheten som är vald under Spotify. */
  async function listen(s: DraftSong, number: number) {
    const spotifyUri = parseTrackLink(s.link)
    if (!spotifyUri) return
    const cue: SongCue = {
      songId: s.songId,
      number,
      spotifyUri,
      startMs: parseStart(s.start) ?? 0,
      title: s.title.trim() || undefined,
      artist: s.artist.trim() || undefined,
    }
    setPreview({ songId: s.songId, kind: 'starting' })
    try {
      const result = await play(eventId, cue, { config: player })
      setPreview(
        result.kind === 'manual'
          ? {
              songId: s.songId,
              kind: 'error',
              message: result.reason ?? 'Reservläget är valt. Välj Spotify eller Sonos under Uppspelning för att lyssna här.',
            }
          : { songId: s.songId, kind: 'playing' },
      )
    } catch {
      setPreview({ songId: s.songId, kind: 'error', message: 'Kunde inte skicka kommandot. Kontrollera nätet.' })
    }
  }

  async function stopListening() {
    setPreview(null)
    await pausePlayer(eventId, player, undefined).catch(() => {})
  }

  /**
   * En ny giltig Spotify-länk: hämta titel och artist och fyll i de fält som
   * är tomma. Det admin har skrivit skrivs aldrig över, och svaret används bara
   * om länken fortfarande är densamma.
   */
  function changeLink(sId: string, link: string) {
    const before = draft.songs.find((s) => s.songId === sId)
    setSong(sId, (s) => ({ ...s, link }))
    const uri = parseTrackLink(link)
    if (!uri || uri === parseTrackLink(before?.link ?? '')) return
    if (before && before.title.trim() && before.artist.trim()) return
    setLooking((l) => ({ ...l, [sId]: true }))
    void getTrackInfo(uri).then((info) => {
      setLooking((l) => ({ ...l, [sId]: false }))
      if (!info) return
      setSong(sId, (s) =>
        parseTrackLink(s.link) !== uri
          ? s
          : {
              ...s,
              title: s.title.trim() ? s.title : info.title,
              artist: s.artist.trim() || !info.artist ? s.artist : info.artist,
            },
      )
    })
  }

  function setQuestion(sId: string, id: string, change: (q: DraftQuestion) => DraftQuestion) {
    setSong(sId, (s) => ({ ...s, questions: s.questions.map((q) => (q.qId === id ? change(q) : q)) }))
  }

  function addSong() {
    const s = { ...newSong(newId('songs')) }
    const q = newQuestion(newId('questions'))
    s.questions = [q]
    setSongs((songs) => [...songs, s])
    setSongId(s.songId)
    setQId(q.qId)
  }

  function removeSong(id: string) {
    const rest = draft.songs.filter((s) => s.songId !== id)
    setSongs((songs) => songs.filter((s) => s.songId !== id))
    const next = rest[Math.min(songIndex, rest.length - 1)]
    setSongId(next?.songId ?? null)
    setQId(next?.questions[0]?.qId ?? null)
  }

  function addQuestion(sId: string) {
    const q = newQuestion(newId('questions'))
    setSong(sId, (s) => ({ ...s, questions: [...s.questions, q] }))
    setQId(q.qId)
  }

  function removeQuestion(s: DraftSong, id: string) {
    const index = s.questions.findIndex((q) => q.qId === id)
    const rest = s.questions.filter((q) => q.qId !== id)
    setSong(s.songId, (x) => ({ ...x, questions: x.questions.filter((q) => q.qId !== id) }))
    setQId(rest[Math.min(index, rest.length - 1)]?.qId ?? null)
  }

  return (
    <Card className="prepare__card quiz-card">
      <div className="prepare__card-head">
        <h2>{quizSummary(draft.songs, extraPoints)}</h2>
        <Button variant="secondary" size="small" onClick={addSong}>
          + Ny låt
        </Button>
      </div>
      {draft.songs.some((s) => s.questions.length > 0) && (
        <p className="quiz-card__length">
          <strong>Svarstid totalt: {formatDuration(answerSeconds(draft.songs) + extraSeconds)}</strong>
          <span className="prepare__hint">
            Frågornas tider{extraSeconds > 0 ? ` plus ${formatDuration(extraSeconds)} för Röd tråd` : ''}. Till det kommer tiden låtarna
            spelar innan du visar frågorna, och rättningen.
          </span>
        </p>
      )}

      {draft.songs.length === 0 ? (
        <p className="muted">Inga låtar än. Varje låt får en eller flera frågor, och låten spelar vidare mellan dem.</p>
      ) : (
        <ol className="song-list" aria-label="Låtar i spelordning">
          {draft.songs.map((s, i) => (
            <li key={s.songId} className="song-list__item">
              <button
                type="button"
                className="song-list__pick"
                aria-current={s.songId === songId ? 'true' : undefined}
                onClick={() => {
                  setSongId(s.songId)
                  setQId(s.questions[0]?.qId ?? null)
                }}
              >
                <span className="song-list__name">{s.title.trim() || `Låt ${i + 1}`}</span>
                <span className="song-list__count">
                  {s.questions.length === 1 ? '1 fråga' : `${s.questions.length} frågor`}
                </span>
              </button>
              <RowActions
                label={`låt ${i + 1}`}
                index={i}
                count={draft.songs.length}
                onMove={(step) => setSongs((songs) => move(songs, i, step))}
                onRemove={() => removeSong(s.songId)}
              />
            </li>
          ))}
        </ol>
      )}

      {song && (
        <section className="song-editor" aria-label={`Låt ${songIndex + 1}`}>
          <div className="song-editor__head">
            <span className="song-editor__title">
              Låt {songIndex + 1} · {song.questions.length === 1 ? '1 fråga' : `${song.questions.length} frågor`}
            </span>
            <span className="prepare__hint" role="status">
              {looking[song.songId]
                ? 'Hämtar låtinfo …'
                : parseTrackLink(song.link) && !song.artist.trim() && !isLoggedIn()
                  ? 'Logga in mot Spotify nedan, så hämtas artist och år'
                  : 'Låten spelar vidare mellan frågorna'}
            </span>
            {preview?.songId === song.songId && preview.kind === 'playing' ? (
              <button type="button" className="song-editor__listen" onClick={() => void stopListening()}>
                <span aria-hidden="true">❚❚</span> Pausa
              </button>
            ) : (
              <button
                type="button"
                className="song-editor__listen"
                disabled={!parseTrackLink(song.link) || (preview?.songId === song.songId && preview.kind === 'starting')}
                onClick={() => void listen(song, songIndex + 1)}
              >
                <span aria-hidden="true">▶</span>{' '}
                {preview?.songId === song.songId && preview.kind === 'starting'
                  ? 'Startar …'
                  : `Lyssna från ${formatStart(parseStart(song.start) ?? 0)}`}
              </button>
            )}
          </div>
          {preview?.songId === song.songId && preview.kind === 'error' && (
            <p className="prepare__warning song-editor__listen-error" role="alert">
              {preview.message}
            </p>
          )}
          <div className="song-editor__fields">
            <Field label="Spotify-länk" className="song-editor__link" invalid={song.link.trim() !== '' && !parseTrackLink(song.link)}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  placeholder="https://open.spotify.com/track/…"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={song.link}
                  onChange={(e) => changeLink(song.songId, e.target.value)}
                />
              )}
            </Field>
            <Field label="Starta vid" invalid={parseStart(song.start) === null}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  inputMode="numeric"
                  placeholder="0:30"
                  value={song.start}
                  onChange={(e) => setSong(song.songId, (s) => ({ ...s, start: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Tid per fråga (s)" invalid={parseSeconds(song.seconds) === null}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  inputMode="numeric"
                  value={song.seconds}
                  onChange={(e) => setSong(song.songId, (s) => ({ ...s, seconds: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Titel (för reservläget)">
              {(props) => (
                <input
                  {...props}
                  className="input"
                  placeholder="Last Christmas"
                  value={song.title}
                  onChange={(e) => setSong(song.songId, (s) => ({ ...s, title: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Artist">
              {(props) => (
                <input
                  {...props}
                  className="input"
                  placeholder="Wham!"
                  value={song.artist}
                  onChange={(e) => setSong(song.songId, (s) => ({ ...s, artist: e.target.value }))}
                />
              )}
            </Field>
          </div>

          <div className="question-tabs" role="tablist" aria-label={`Frågor till låt ${songIndex + 1}`}>
            {song.questions.map((q, j) => (
              <button
                key={q.qId}
                type="button"
                role="tab"
                aria-selected={q.qId === qId}
                className="question-tabs__tab"
                onClick={() => setQId(q.qId)}
              >
                Fråga {questionNumber(draft.songs, songIndex, j)}
                {q.text.trim() && <span className="question-tabs__text"> · {q.text.trim()}</span>}
              </button>
            ))}
            <button type="button" className="question-tabs__add" onClick={() => addQuestion(song.songId)}>
              + Fråga till låten
            </button>
          </div>

          {question && (
            <QuestionEditor
              key={question.qId}
              eventId={eventId}
              number={questionNumber(draft.songs, songIndex, questionIndex)}
              index={questionIndex}
              count={song.questions.length}
              question={question}
              spotifyUri={parseTrackLink(song.link)}
              assets={assets}
              onChange={(change) => setQuestion(song.songId, question.qId, change)}
              onMove={(step) => setSong(song.songId, (s) => ({ ...s, questions: move(s.questions, questionIndex, step) }))}
              onRemove={() => removeQuestion(song, question.qId)}
              onPreview={() => setGuestPreview({ songId: song.songId, qId: question.qId })}
              onImage={(choice, imageId) => onAnswerImage(question.qId, choice, imageId)}
            />
          )}
        </section>
      )}
      {guestPreview && (
        <GuestPreview
          draft={draft}
          songId={guestPreview.songId}
          qId={guestPreview.qId}
          assets={assets}
          onClose={() => setGuestPreview(null)}
        />
      )}
    </Card>
  )
}

type QuestionEditorProps = {
  eventId: string
  number: number
  index: number
  count: number
  question: DraftQuestion
  /** Låtens Spotify-länk, till året i årtalsfrågor. */
  spotifyUri: string | null
  assets: Record<string, string>
  onChange: (change: (q: DraftQuestion) => DraftQuestion) => void
  onMove: (step: -1 | 1) => void
  onRemove: () => void
  /** Förhandsvisa frågan som gästen ser den. */
  onPreview: () => void
  onImage: (choice: Choice, imageId: string) => Promise<void>
}

function QuestionEditor({ eventId, number, index, count, question, spotifyUri, assets, onChange, onMove, onRemove, onPreview, onImage }: QuestionEditorProps) {
  return (
    <div className="question-editor">
      <div className="question-editor__head">
        <Field label="Fråga" className="question-editor__text">
          {(props) => (
            <input
              {...props}
              className="input"
              placeholder="Vilken film är låten från?"
              value={question.text}
              onChange={(e) => onChange((q) => ({ ...q, text: e.target.value }))}
            />
          )}
        </Field>
        <div className="question-editor__type">
          <span className="question-editor__label">Svarstyp</span>
          <div role="group" aria-label="Svarstyp" className="toggle">
            {ANSWER_TYPES.map(({ type, label }) => (
              <button
                key={type}
                type="button"
                className="toggle__option"
                aria-pressed={question.answerType === type}
                onClick={() => onChange((q) => ({ ...q, answerType: type }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="question-editor__preview" onClick={onPreview}>
          Förhandsvisa som gäst
        </button>
        <RowActions label={`fråga ${number}`} index={index} count={count} onMove={onMove} onRemove={onRemove} />
      </div>

      {question.answerType === 'year' ? (
        <YearQuestion question={question} onChange={onChange} spotifyUri={spotifyUri} />
      ) : question.answerType === 'map' ? (
        <MapQuestion question={question} onChange={onChange} />
      ) : (
        <ChoiceAnswers eventId={eventId} question={question} assets={assets} onChange={onChange} onImage={onImage} />
      )}
    </div>
  )
}

const ANSWER_TYPES: readonly { type: DraftQuestion['answerType']; label: string }[] = [
  { type: 'text', label: 'Text (A–D)' },
  { type: 'image', label: 'Bild (A–D)' },
  { type: 'flag', label: 'Flagga' },
  { type: 'year', label: 'Årtal' },
  { type: 'map', label: 'Karta' },
]

type ChoiceAnswersProps = Pick<QuestionEditorProps, 'eventId' | 'question' | 'assets' | 'onChange' | 'onImage'>

/** Svaren A–D som text eller bild, med det rätta markerat. */
function ChoiceAnswers({ eventId, question, assets, onChange, onImage }: ChoiceAnswersProps) {
  const image = question.answerType === 'image'
  return (
    <>
      <fieldset className="answers">
        <legend className="question-editor__label">Svar · markera det rätta</legend>
        {CHOICES.map((choice) => {
          const correct = question.correct === choice
          return (
            <div key={choice} className={`answer${correct ? ' answer--correct' : ''}${image ? ' answer--image' : ''}`}>
              <label className="answer__mark">
                <input
                  type="radio"
                  name={`rätt-${question.qId}`}
                  checked={correct}
                  aria-label={`Svar ${choice} är rätt`}
                  onChange={() => onChange((q) => ({ ...q, correct: choice }))}
                />
                <span className="answer__letter" aria-hidden="true">
                  {choice}
                </span>
                {correct && <span className="answer__right">Rätt</span>}
              </label>
              {image ? (
                <ImageField
                  eventId={eventId}
                  variant="answer"
                  label={`svar ${choice}`}
                  imageId={question.images[choice] || undefined}
                  src={question.images[choice] ? assets[question.images[choice]] : undefined}
                  onChange={(imageId) => onImage(choice, imageId)}
                />
              ) : question.answerType === 'flag' ? (
                <CountryPicker
                  label={`Svar ${choice}`}
                  code={question.flags[choice]}
                  onPick={(code) => onChange((q) => ({ ...q, flags: { ...q.flags, [choice]: code } }))}
                />
              ) : (
                <input
                  className="input"
                  aria-label={`Svar ${choice}`}
                  value={question.texts[choice]}
                  onChange={(e) => onChange((q) => ({ ...q, texts: { ...q.texts, [choice]: e.target.value } }))}
                />
              )}
            </div>
          )
        })}
      </fieldset>
      <span className="prepare__hint">
        {image ? 'Länk eller uppladdning per svar. ' : ''}
        {question.answerType === 'flag' ? 'Skriv några bokstäver och välj land. Gästerna ser flaggan och landets namn. ' : ''}
        Rätt svar sparas bara där gästerna inte kan läsa det.
      </span>
    </>
  )
}

type FieldProps = {
  label: string
  className?: string
  invalid?: boolean
  children: (props: { 'aria-invalid'?: true }) => ReactNode
}

/** Etikett ovanför ett fält. Ett ogiltigt värde får röd ram. */
function Field({ label, className, invalid = false, children }: FieldProps) {
  return (
    <label className={`prepare__field${className ? ` ${className}` : ''}`}>
      <span>{label}</span>
      {children(invalid ? { 'aria-invalid': true } : {})}
    </label>
  )
}
