import { threadSongIds } from '../thread'
import type { EventConfig } from '../types'
import './thread-songs.css'

type Props = {
  config: Pick<EventConfig, 'songs' | 'thread'> | null
  /** Trådlåten som spelas nu, 1-baserad plats bland trådlåtarna. */
  n: number
  /** `live/thread/played`; saknas räknas det som 0. */
  played: number | null | undefined
}

/** Låtnumret (”Låt 9”) för varje låt, i quizets ordning, som i questionPosition(). */
function songNumbers(config: Pick<EventConfig, 'songs'> | null): Record<string, number> {
  const sorted = Object.entries(config?.songs ?? {}).sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b))
  return Object.fromEntries(sorted.map(([id], i) => [id, i + 1]))
}

/**
 * Raden *Trådlåtar hittills* (Lyssna.dc.html): spelade trådlåtar med låtnummer,
 * den som spelas nu i rött och ett ”?” per trådlåt som inte har spelats.
 * Bara låtnummer, aldrig titlar – titlarna ligger i secret/ tills avslöjandet.
 */
export function ThreadSongs({ config, n, played }: Props) {
  const ids = threadSongIds(config)
  const total = ids.length
  if (total === 0) return null
  const numbers = songNumbers(config)
  const shown = Math.min(total, Math.max(n, played ?? 0))
  const left = total - shown
  return (
    <section className="thread-songs" aria-label="Trådlåtar hittills">
      <div className="thread-songs__head">
        <span className="thread-songs__title">Trådlåtar hittills</span>
        <span className="thread-songs__left">{left === 0 ? 'Sista trådlåten' : `${left} kvar efter den här`}</span>
      </div>
      <ol className="thread-songs__row">
        {ids.map((id, i) => {
          const position = i + 1
          const done = position <= shown
          const current = position === n
          return (
            <li
              key={done ? id : `kvar-${position}`}
              className={`thread-songs__song${current ? ' thread-songs__song--current' : done ? '' : ' thread-songs__song--left'}`}
              aria-current={current ? 'true' : undefined}
            >
              <span className="thread-songs__pill">{done ? `Låt ${numbers[id]}` : <span aria-label="Inte spelad än">?</span>}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
