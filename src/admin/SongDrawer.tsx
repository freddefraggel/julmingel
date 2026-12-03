import { useEffect, useState } from 'react'
import { songLabel, type SongCue } from '../player'
import { threadPosition } from '../thread'
import type { EventConfig } from '../types'
import { Button, ThreadBadge } from '../ui'
import type { PlannedQuestion } from './quiz'
import './song-drawer.css'

export type SongStatus = 'played' | 'now' | 'next' | 'later'

/** `qId`: låtens första fråga, dit Hoppa hit ställer quizet. */
export type SongOverviewRow = { cue: SongCue; qId: string; questions: number; status: SongStatus }

/**
 * Låtarna i quizet med status: spelade, den som spelas nu (eller står näst på
 * tur innan den har startats), och kommande. `current` är frågan som
 * kontrollpanelen står på (quizControl), null när alla frågor är klara.
 */
export function songOverview(
  plan: readonly PlannedQuestion[],
  current: PlannedQuestion | null,
  state: string,
): SongOverviewRow[] {
  const rows: SongOverviewRow[] = []
  for (const p of plan) {
    const last = rows[rows.length - 1]
    if (last && last.cue.songId === p.cue.songId) last.questions++
    else rows.push({ cue: p.cue, qId: p.qId, questions: 1, status: 'later' })
  }
  const at = current?.cue.number ?? null
  // Alla frågor klara: allt är spelat.
  if (at === null) return plan.length > 0 ? rows.map((r) => ({ ...r, status: 'played' })) : rows
  const started = state !== 'idle'
  return rows.map((r) => ({
    ...r,
    status: r.cue.number < at ? 'played' : r.cue.number > at ? 'later' : started ? 'now' : 'next',
  }))
}

const STATUS_LABEL: Record<SongStatus, string> = { played: 'Spelad', now: 'Nu', next: 'Näst på tur', later: '' }

type Props = {
  config: EventConfig | null
  plan: readonly PlannedQuestion[]
  current: PlannedQuestion | null
  state: string
  /** Hoppa hit: ställer quizet på låtens första fråga. Utan den går det inte att hoppa. */
  onJump?: (qId: string) => Promise<void> | void
  disabled?: boolean
}

/** Admin: knappen *Låtlista* och listan över quizets låtar, som fälls ut från höger. */
export function SongDrawer({ config, plan, current, state, onJump, disabled = false }: Props) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const rows = songOverview(plan, current, state)

  function jump(row: SongOverviewRow) {
    if (!onJump) return
    if (state === 'open' && !window.confirm(`En fråga är öppen. Hoppa till låt ${row.cue.number} ändå?`)) return
    setOpen(false)
    void onJump(row.qId)
  }
  const played = rows.filter((r) => r.status === 'played').length

  return (
    <>
      <Button size="small" variant="secondary" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Låtlista
      </Button>
      {open && (
        <>
          <div className="song-drawer__backdrop" onClick={() => setOpen(false)} />
          <aside className="song-drawer" role="dialog" aria-label="Låtlista">
            <div className="song-drawer__head">
              <div>
                <h2>Låtlista</h2>
                <span className="muted">
                  {played} av {rows.length} spelade
                </span>
              </div>
              <button type="button" className="song-drawer__close" aria-label="Stäng låtlistan" onClick={() => setOpen(false)}>
                ✕
              </button>
            </div>
            <ol className="song-drawer__list">
              {rows.map((r) => {
                const thread = threadPosition(config, r.cue.songId)
                return (
                  <li key={r.cue.songId} className={`song-drawer__song song-drawer__song--${r.status}`} aria-current={r.status === 'now' ? 'true' : undefined}>
                    <span className="song-drawer__number">{r.cue.number}</span>
                    <span className="song-drawer__text">
                      <span className="song-drawer__title">{songLabel(r.cue)}</span>
                      <span className="song-drawer__meta">
                        {r.questions === 1 ? '1 fråga' : `${r.questions} frågor`}
                        {thread && <ThreadBadge n={thread.n} total={thread.total} />}
                      </span>
                    </span>
                    {STATUS_LABEL[r.status] && <span className="song-drawer__status">{STATUS_LABEL[r.status]}</span>}
                    {onJump && r.status !== 'now' && r.status !== 'next' && (
                      <button
                        type="button"
                        className="song-drawer__jump"
                        disabled={disabled}
                        aria-label={`Hoppa till låt ${r.cue.number}`}
                        onClick={() => jump(r)}
                      >
                        Hoppa hit
                      </button>
                    )}
                  </li>
                )
              })}
            </ol>
          </aside>
        </>
      )}
    </>
  )
}
