import './thread-badge.css'

type Props = {
  /** Låtens plats bland trådlåtarna (1-baserad). */
  n: number
  /** Antalet trådlåtar. */
  total: number
  className?: string
}

/** Den röda etiketten ”Röd tråd n/N” på en trådlåt (Röd tråd, #174). */
export function ThreadBadge({ n, total, className }: Props) {
  return (
    <span className={`thread-badge${className ? ` ${className}` : ''}`}>
      <svg width="16" height="16" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
        <path d="M3 22c4-10 8-10 10-4s6 6 8-2 6-8 8-4" />
      </svg>
      Röd tråd {n}/{total}
    </span>
  )
}
