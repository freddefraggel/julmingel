import { ThreadIcon, ThreadSongList, threadStatsText } from '../guest/ThreadReveal'
import type { EventConfig, Guest, ThreadReveal } from '../types'
import { MedleyControls } from './MedleyControls'

type Props = {
  eventId: string
  config: EventConfig | null
  /** `reveal/thread`, eller null tills det är skrivet. */
  reveal: ThreadReveal | null
  guests: Record<string, Guest> | null
}

/**
 * Admin – steget `thread` (#180): tråden, trådlåtarna med titel, hur många
 * som hittade tråden, och trådmedleyt med *Spela medleyt igen*.
 */
export function ThreadRevealPanel({ eventId, config, reveal, guests }: Props) {
  if (!reveal) return <p className="muted">Avslöjar Röd tråd…</p>
  return (
    <div className="thread-reveal-panel">
      <p className="muted">Gästernas mobiler visar tråden, titlarna och sin egen poäng.</p>
      <div className="thread-reveal__answer">
        <ThreadIcon width={44} />
        <span className="thread-reveal__lead">Den röda tråden var</span>
        <h2 className="thread-reveal__title">{reveal.answer}</h2>
      </div>
      <p className="thread-reveal-panel__stats" role="status">
        {threadStatsText(reveal.stats, guests ? Object.keys(guests).length : 0)}
      </p>
      <ThreadSongList config={config} titles={reveal.titles} />
      <MedleyControls eventId={eventId} config={config} />
    </div>
  )
}
