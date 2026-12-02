import { useId, useState, type KeyboardEvent } from 'react'
import { parseTrackLink } from '../spotify'
import type { PlayerConfig, Song, ThreadConfig, ThreadSecret } from '../types'
import { Button, Card, Chip } from '../ui'
import { MedleyControls } from './MedleyControls'
import { parseStart, type DraftSong } from './preparation'
import {
  newThreadDraft,
  songLabel,
  suggestedTitle,
  THREAD_MAX_POINTS,
  THREAD_MAX_SONGS,
  THREAD_MIN_SONGS,
  threadProblems,
  threadWarnings,
  toThreadDraft,
  toThreadPayload,
  type ThreadDraft,
} from './threadPrep'
import './thread-card.css'

type Props = {
  /** Låtarna i quizets ordning, som de står i utkastet på sidan. */
  songs: readonly DraftSong[]
  /** Låtarna som finns sparade i config/songs. */
  savedSongs: Record<string, Song> | undefined
  /** Sparad tråd, eller inget. */
  savedConfig: ThreadConfig | undefined
  savedSecret: ThreadSecret | null
  /** Kvällens maxpoäng utan tråden. */
  quizMax: number
  onSave: (config: ThreadConfig, secret: ThreadSecret) => Promise<void>
  onRemove: () => Promise<void>
  /** För Testa medleyt: eventet och kvällens uppspelning (config/player). */
  eventId?: string
  player?: PlayerConfig
}

type Status = { kind: 'idle' } | { kind: 'busy' } | { kind: 'saved' } | { kind: 'removed' } | { kind: 'error'; messages: string[] }

/**
 * Kortet Röd tråd på Förbered kvällen (#173): facit, godkända formuleringar,
 * trådlåtar med titlar, tid för tråd-frågan och medleyt. Sparas för sig med
 * egna knappar, till config/thread och secret/thread.
 */
export function ThreadCard({ songs, savedSongs, savedConfig, savedSecret, quizMax, onSave, onRemove, eventId, player }: Props) {
  const saved = toThreadDraft(savedConfig, savedSecret)
  const [draft, setDraft] = useState<ThreadDraft | null>(saved)
  const [baseline, setBaseline] = useState<ThreadDraft | null>(saved)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [newAccepted, setNewAccepted] = useState('')
  const answerId = useId()
  const acceptedId = useId()
  const secondsId = useId()
  const medleyId = useId()
  const songsId = useId()

  function edit(change: (d: ThreadDraft) => ThreadDraft) {
    setDraft((d) => (d ? change(d) : d))
    setStatus({ kind: 'idle' })
  }

  const head = (
    <div className="prepare__card-head">
      <h2 className="prep-thread__title">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M3 22c4-10 8-10 10-4s6 6 8-2 6-8 8-4" />
        </svg>
        Röd tråd
      </h2>
      <span className="prepare__hint">En per quiz · visas efter sista frågan</span>
    </div>
  )

  if (!draft) {
    return (
      <Card className="prepare__card prep-thread">
        {head}
        <p className="muted">
          4–6 av kvällens låtar har något gemensamt, och gästerna gissar i fritext vad. Valfritt: utan tråd fungerar quizet som vanligt.
        </p>
        {status.kind === 'removed' && (
          <p role="status" className="prep-thread__done">
            Tråden är borttagen.
          </p>
        )}
        <div className="admin-row">
          <Button variant="secondary" size="small" onClick={() => setDraft(newThreadDraft())}>
            + Lägg till röd tråd
          </Button>
        </div>
      </Card>
    )
  }

  const current = draft
  const warnings = threadWarnings(songs, current)
  const chosen = new Set(current.songIds)
  const picked = songs.filter((s) => chosen.has(s.songId))
  const dirty =
    !baseline || JSON.stringify(toThreadPayload(songs, current)) !== JSON.stringify(toThreadPayload(songs, baseline))
  const busy = status.kind === 'busy'

  function addAccepted() {
    const text = newAccepted.trim()
    if (!text) return
    edit((d) => (d.accepted.includes(text) ? d : { ...d, accepted: [...d.accepted, text] }))
    setNewAccepted('')
  }

  function onAcceptedKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addAccepted()
    } else if (event.key === 'Backspace' && !newAccepted && current.accepted.length > 0) {
      edit((d) => ({ ...d, accepted: d.accepted.slice(0, -1) }))
    }
  }

  function toggleSong(sId: string, on: boolean) {
    edit((d) => ({ ...d, songIds: on ? [...d.songIds.filter((x) => x !== sId), sId] : d.songIds.filter((x) => x !== sId) }))
  }

  async function save() {
    const found = threadProblems(songs, current, savedSongs)
    if (found.length > 0) {
      setStatus({ kind: 'error', messages: found })
      return
    }
    setStatus({ kind: 'busy' })
    try {
      const { config, secret } = toThreadPayload(songs, current)
      await onSave(config, secret)
      const next = toThreadDraft(config, secret)
      setDraft(next)
      setBaseline(next)
      setStatus({ kind: 'saved' })
    } catch {
      setStatus({ kind: 'error', messages: ['Kunde inte spara tråden. Kontrollera nätet och försök igen.'] })
    }
  }

  async function remove() {
    if (!baseline) {
      // Aldrig sparad: inget att ta bort i databasen.
      setDraft(null)
      setStatus({ kind: 'idle' })
      return
    }
    if (!window.confirm('Ta bort den röda tråden? Facit, godkända svar, titlar och låtval tas bort. Låtarna och frågorna finns kvar.')) return
    setStatus({ kind: 'busy' })
    try {
      await onRemove()
      setDraft(null)
      setBaseline(null)
      setStatus({ kind: 'removed' })
    } catch {
      setStatus({ kind: 'error', messages: ['Kunde inte ta bort tråden. Kontrollera nätet och försök igen.'] })
    }
  }

  const countText =
    warnings.count === 'few'
      ? `Färre än ${THREAD_MIN_SONGS} låtar i tråden`
      : warnings.count === 'many'
        ? `Fler än ${THREAD_MAX_SONGS} låtar i tråden`
        : `${THREAD_MIN_SONGS}–${THREAD_MAX_SONGS} låtar i tråden`
  const endsText =
    warnings.first && warnings.last
      ? 'Quizets första och sista låt ingår i tråden'
      : warnings.first
        ? 'Quizets första låt ingår i tråden'
        : warnings.last
          ? 'Quizets sista låt ingår i tråden'
          : 'Inte första eller sista låten i quizet'
  const adjacentText =
    warnings.adjacent.length > 0
      ? `Två trådlåtar i rad: ${warnings.adjacent.map(([a, b]) => `låt ${a} och ${b}`).join(', ')}`
      : 'Utspridda: aldrig två trådlåtar i rad'

  return (
    <Card className="prepare__card prep-thread">
      {head}

      <label className="prepare__field">
        <span id={answerId} className="prep-thread__answer-label">
          Den röda tråden (facit, visas vid avslöjandet)
        </span>
        <input
          className="input prep-thread__answer"
          aria-labelledby={answerId}
          placeholder="T.ex. En färg i titeln"
          value={current.answer}
          onChange={(e) => edit((d) => ({ ...d, answer: e.target.value }))}
        />
      </label>

      <div className="prepare__field">
        <label htmlFor={acceptedId}>
          Godkända svar <span className="prep-thread__sub">– rättas som Rätt automatiskt, oavsett stora bokstäver och skiljetecken</span>
        </label>
        <div className="prep-thread__chips">
          {current.accepted.map((text) => (
            <Chip key={text} className="prep-thread__chip">
              {text}
              <button
                type="button"
                className="prep-thread__chip-remove"
                aria-label={`Ta bort ${text}`}
                onClick={() => edit((d) => ({ ...d, accepted: d.accepted.filter((a) => a !== text) }))}
              >
                ×
              </button>
            </Chip>
          ))}
          <input
            id={acceptedId}
            className="prep-thread__chip-input"
            placeholder="Lägg till …"
            value={newAccepted}
            onChange={(e) => setNewAccepted(e.target.value)}
            onKeyDown={onAcceptedKey}
            onBlur={addAccepted}
          />
        </div>
      </div>

      <div className="prep-thread__songs" role="group" aria-labelledby={songsId}>
        <div className="prep-thread__songs-head">
          <span id={songsId}>Låtar i tråden</span>
          <span className="prepare__hint">
            {picked.length} av {songs.length} valda · rekommenderat {THREAD_MIN_SONGS}–{THREAD_MAX_SONGS}
          </span>
        </div>
        {songs.length === 0 ? (
          <p className="muted">Lägg till låtar i quizet först.</p>
        ) : (
          <div className="prep-thread__song-grid">
            {songs.map((s, i) => {
              const on = chosen.has(s.songId)
              return (
                <label key={s.songId} className={`thread-song${on ? ' thread-song--on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={(e) => toggleSong(s.songId, e.target.checked)} />
                  <span className="thread-song__number">{i + 1}</span>
                  <span className="thread-song__name">{songLabel(s, i)}</span>
                </label>
              )
            })}
          </div>
        )}
      </div>

      {picked.length > 0 && (
        <div className="prepare__field">
          <span>Titlar vid avslöjandet och var låten börjar i medleyt (tomt = låtens vanliga starttid)</span>
          <ol className="prep-thread__titles">
            {picked.map((s) => {
              const n = songs.indexOf(s) + 1
              return (
                <li key={s.songId} className="prep-thread__title-row">
                  <span className="thread-song__number" aria-hidden="true">
                    {n}
                  </span>
                  <input
                    className="input"
                    aria-label={`Titel vid avslöjandet för låt ${n}`}
                    placeholder="Titel – Artist"
                    value={current.titles[s.songId] ?? suggestedTitle(s)}
                    onChange={(e) => edit((d) => ({ ...d, titles: { ...d.titles, [s.songId]: e.target.value } }))}
                  />
                  <label className="prep-thread__start">
                    <span>Medley från</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      aria-label={`Medley från, låt ${n}`}
                      placeholder={s.start || '0:00'}
                      value={current.medleyStarts[s.songId] ?? ''}
                      onChange={(e) => edit((d) => ({ ...d, medleyStarts: { ...d.medleyStarts, [s.songId]: e.target.value } }))}
                    />
                  </label>
                </li>
              )
            })}
          </ol>
          {/* Testa medleyt med det som står i formuläret, också osparade starttider. */}
          {eventId && (
            <div className="prep-thread__medley">
              <MedleyControls eventId={eventId} config={medleyConfig(songs, current, player)} startLabel="Testa medleyt" />
            </div>
          )}
        </div>
      )}

      <ul className="prep-thread__checks" aria-label="Kontroll av tråden">
        <Check ok={warnings.count === null} text={countText} />
        <Check ok={!warnings.first && !warnings.last} text={endsText} />
        <Check ok={warnings.adjacent.length === 0} text={adjacentText} />
        <li className="thread-check thread-check--tip">
          <TipIcon />
          Tips: lägg den tydligaste trådlåten sent. Kolla att inga låtfrågor avslöjar tråden av misstag.
        </li>
      </ul>

      <div className="prep-thread__times">
        <label className="prepare__field">
          <span id={secondsId}>Tid för tråd-frågan (sekunder)</span>
          <input
            className="input"
            aria-labelledby={secondsId}
            inputMode="numeric"
            value={current.seconds}
            onChange={(e) => edit((d) => ({ ...d, seconds: e.target.value }))}
          />
        </label>
        <label className="prepare__field">
          <span id={medleyId}>Trådmedley, sekunder per låt</span>
          <input
            className="input"
            aria-labelledby={medleyId}
            inputMode="numeric"
            value={current.medleySeconds}
            onChange={(e) => edit((d) => ({ ...d, medleySeconds: e.target.value }))}
          />
        </label>
      </div>
      <p className="prepare__hint">Medleyt spelar varje trådlåt från låtens ”Starta vid”.</p>

      {status.kind === 'error' && (
        <div role="alert" className="form-error">
          {status.messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}

      <div className="prep-thread__footer">
        <span className="prepare__hint prep-thread__points">
          Rätt 4 p · Delvis 2 p · låsbonus +1 p per ospelad trådlåt, max +3 · kvällens max {quizMax} + {THREAD_MAX_POINTS} ={' '}
          {quizMax + THREAD_MAX_POINTS} p
        </span>
        <span className="prepare__status" role="status">
          {busy ? 'Sparar…' : status.kind === 'saved' ? 'Tråden är sparad' : dirty ? 'Osparad tråd' : ''}
        </span>
        <Button variant="secondary" size="small" disabled={busy} onClick={() => void remove()}>
          {baseline ? 'Ta bort tråden' : 'Avbryt'}
        </Button>
        <Button size="small" disabled={busy || !dirty} onClick={() => void save()}>
          Spara tråden
        </Button>
      </div>
    </Card>
  )
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className={`thread-check${ok ? '' : ' thread-check--warn'}`} role={ok ? undefined : 'note'}>
      {ok ? (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5 9-10" />
        </svg>
      ) : (
        <TipIcon />
      )}
      {text}
    </li>
  )
}

function TipIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16.5v.5" />
    </svg>
  )
}

/**
 * Ett config för Testa medleyt, byggt av utkastet på sidan: låtarna med giltig
 * Spotify-länk, trådens låtar och medleyts starttider som de står i formuläret.
 */
export function medleyConfig(
  songs: readonly DraftSong[],
  draft: ThreadDraft,
  player: PlayerConfig | undefined,
): { songs: Record<string, Song>; thread: ThreadConfig; player?: PlayerConfig } {
  const record: Record<string, Song> = {}
  songs.forEach((s, i) => {
    const spotifyUri = parseTrackLink(s.link)
    if (!spotifyUri) return
    record[s.songId] = {
      order: i + 1,
      spotifyUri,
      startMs: parseStart(s.start) ?? 0,
      secondsPerQuestion: 20,
      ...(s.title.trim() ? { title: s.title.trim() } : {}),
      ...(s.artist.trim() ? { artist: s.artist.trim() } : {}),
    }
  })
  return { songs: record, thread: toThreadPayload(songs, draft).config, ...(player ? { player } : {}) }
}
