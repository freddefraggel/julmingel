import { useEffect, useState } from 'react'
import { revealThreadAnswer, subscribeThreadSecret } from '../data'
import { ThreadIcon, ThreadSongList, threadStatsText } from '../guest/ThreadReveal'
import type { EventConfig, Guest, ThreadReveal, ThreadSecret } from '../types'
import { Button } from '../ui'
import { MedleyControls } from './MedleyControls'

type Props = {
  eventId: string
  config: EventConfig | null
  /** `reveal/thread`, eller null tills det är skrivet. */
  reveal: ThreadReveal | null
  guests: Record<string, Guest> | null
  disabled?: boolean
  save?: (write: () => Promise<void>) => Promise<boolean>
}

/**
 * Admin – steget `thread` (#180): tråden, trådlåtarna med titel, hur många
 * som hittade tråden, och trådmedleyt med *Spela medleyt igen*.
 */
export function ThreadRevealPanel({ eventId, config, reveal, guests, disabled = false, save }: Props) {
  const [secret, setSecret] = useState<ThreadSecret | null>(null)
  const revealed = !!reveal?.answer
  useEffect(() => (revealed ? undefined : subscribeThreadSecret(eventId, setSecret)), [eventId, revealed])

  if (!reveal) return <p className="muted">Avslöjar Röd tråd…</p>
  const answer = secret?.answer
  const onReveal = () => {
    if (!answer) return
    const write = () => revealThreadAnswer(eventId, answer)
    void (save ? save(write) : write())
  }
  return (
    <div className="thread-reveal-panel">
      <p className="muted">Gästernas mobiler visar tråden, titlarna och sin egen poäng.</p>
      <div className="thread-reveal__answer">
        <ThreadIcon width={44} />
        <span className="thread-reveal__lead">Den röda tråden var</span>
        {revealed ? (
          <h2 className="thread-reveal__title">{reveal.answer}</h2>
        ) : (
          <>
            <span className="thread-reveal__title thread-reveal__title--waiting" aria-hidden="true">
              ? ? ?
            </span>
            <Button size="large" disabled={disabled || !answer} onClick={onReveal}>
              Avslöja tråden
            </Button>
            {answer && <span className="muted">Facit: {answer} – syns bara här tills du avslöjar</span>}
          </>
        )}
      </div>
      <p className="thread-reveal-panel__stats" role="status">
        {threadStatsText(reveal.stats, guests ? Object.keys(guests).length : 0)}
      </p>
      <ThreadSongList config={config} titles={reveal.titles} />
      <MedleyControls eventId={eventId} config={config} />
    </div>
  )
}
