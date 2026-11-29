import { useState } from 'react'
import { saveGuess } from '../data'
import type { Glogg, Guess } from '../types'
import { cleanMap, GuessOption, pick } from './Guess'

type Props = {
  eventId: string
  uid: string
  /** Numret som rankas just nu. */
  number: number
  /** Glöggerna i gästens klass. */
  gloggs: (Glogg & { gId: string })[]
  /** Gästens sparade gissning, eller null. */
  guess: Guess | null
  /** Provningen är öppen i gästens klass; annars går det inte att gissa här. */
  open: boolean
}

/**
 * Sist i Ranka glögg (#99): ”Vilken glögg tror du det är?” medan smaken sitter
 * kvar. Samma gissning (guesses/{uid}/map) som i gissningssteget i rättningen,
 * där gästen ser allt förifyllt, justerar och låser. Varje glögg används en
 * gång: väljs en som redan är gissad på ett annat nummer flyttas den hit.
 */
export function RateGuess({ eventId, uid, number, gloggs, guess, open }: Props) {
  // Trycket syns direkt, innan databasen har svarat.
  const [pending, setPending] = useState<Record<string, string> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const map = pending ?? cleanMap(guess?.map)
  const key = String(number)
  const mine = map[key]
  const locked = guess?.locked === true
  const editable = open && !locked

  async function store(next: Record<string, string>) {
    setPending(next)
    setError(null)
    try {
      await saveGuess(eventId, uid, { map: next, locked: false })
    } catch {
      setError('Kunde inte spara gissningen. Provningen kan vara stängd.')
    }
    setPending(null)
  }

  function choose(gId: string) {
    if (!editable) return
    void store(pick(map, key, gId))
  }

  function unsure() {
    if (!editable || !mine) return
    const next = { ...map }
    delete next[key]
    void store(next)
  }

  if (gloggs.length === 0) return null
  const nameOf = (gId: string | undefined) => gloggs.find((g) => g.gId === gId)?.name

  return (
    <section className="rate-guess" aria-label="Vilken glögg tror du det är?">
      <div className="rate-guess__head">
        <h2>Vilken glögg tror du det är?</h2>
        <span className="muted">
          {locked
            ? 'Dina gissningar är låsta.'
            : open
              ? 'Du kan ändra dig ända till gissningen i slutet.'
              : 'Provningen är stängd – du kan ändra i gissningen i slutet.'}
        </span>
      </div>
      {editable ? (
        <>
          <div className="guess-sheet__options">
            {gloggs.map((g) => {
              const by = Object.entries(map).find(([, id]) => id === g.gId)?.[0]
              const taken = by !== undefined && by !== key
              return (
                <GuessOption
                  key={g.gId}
                  name={g.name}
                  imageId={g.imageId}
                  mine={by === key}
                  takenBy={taken ? by : undefined}
                  onPick={() => choose(g.gId)}
                />
              )
            })}
          </div>
          <button type="button" className="rate-guess__unsure" aria-pressed={!mine} onClick={unsure}>
            Vet inte
          </button>
        </>
      ) : (
        <p className="rate-guess__mine">{mine ? `Din gissning: ${nameOf(mine) ?? 'okänd glögg'}` : 'Ingen gissning på det här numret.'}</p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  )
}
