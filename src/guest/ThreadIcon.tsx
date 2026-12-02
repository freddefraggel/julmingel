import './thread-icon.css'

/** Röd tråd-ikonen: en röd, slingrande tråd. Används i avslöjandet och vid trådlåtarna i rättningen. */
export function ThreadIcon({ width = 32 }: { width?: number }) {
  return (
    <svg className="thread-icon" width={width} height={(width * 22) / 32} viewBox="0 0 32 22" fill="none" aria-hidden="true">
      <path d="M2 16c4-10 8-10 10-4s6 6 8-2 6-8 10-4" pathLength={1} />
    </svg>
  )
}
