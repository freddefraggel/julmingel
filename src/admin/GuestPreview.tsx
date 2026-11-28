import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { GuestAssets } from '../guest/assets'
import { Quiz } from '../guest/Quiz'
import type { EventConfig, LiveState } from '../types'
import { Tabs } from '../ui'
import { parseSeconds, toPayload, type Draft } from './preparation'
import '../guest/guest.css'
import './guest-preview.css'

type View = 'playing' | 'open' | 'closed'

const VIEWS = [
  { value: 'playing', label: 'Lyssna noga' },
  { value: 'open', label: 'Frågan' },
  { value: 'closed', label: 'Tiden är ute' },
] as const

type Props = {
  draft: Draft
  songId: string
  qId: string
  assets: Record<string, string>
  onClose: () => void
}

/**
 * Förhandsvisning av en quizfråga som gästen ser den (#131), med utkastet på
 * Förbered kvällen: osparade ändringar, bilder, flaggor och tidslinje syns
 * direkt. Gästens egen vy (Quiz) körs i förhandsvisningsläge, så inget skrivs
 * till databasen och inga gäster påverkas.
 */
export function GuestPreview({ draft, songId, qId, assets, onClose }: Props) {
  const [view, setView] = useState<View>('open')
  // Ny tid varje gång Frågan väljs, så att nedräkningen börjar om.
  const [openedAt, setOpenedAt] = useState(() => Date.now())

  const config = useMemo<EventConfig>(() => {
    const payload = toPayload(draft)
    return { name: draft.name, joinOpen: false, songs: payload['config/songs'], questions: payload['config/questions'] }
  }, [draft])

  const song = draft.songs.find((s) => s.songId === songId)
  const durationMs = (parseSeconds(song?.seconds ?? '') ?? 30) * 1000
  const live: LiveState = {
    stage: 'evening',
    quiz:
      view === 'playing'
        ? { state: 'playing', songId, qId }
        : view === 'open'
          ? { state: 'open', songId, qId, openedAt, durationMs }
          : { state: 'closed', songId, qId, openedAt: openedAt - durationMs, durationMs },
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Över hela sidan, oavsett hur korten runt omkring är stylade.
  return createPortal(
    <div className="guest-preview__backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Förhandsvisning som gäst"
        className="guest-preview"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="guest-preview__head">
          <div>
            <strong>Förhandsvisning som gäst</strong>
            <span className="muted">Inget sparas, och gästerna ser inget.</span>
          </div>
          <button type="button" className="icon-close" aria-label="Stäng förhandsvisningen" onClick={onClose}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <Tabs
          label="Vad gästen ser"
          options={VIEWS}
          value={view}
          onChange={(next) => {
            if (next === 'open') setOpenedAt(Date.now())
            setView(next)
          }}
        />
        <div className="guest-preview__phone">
          <GuestAssets.Provider value={assets}>
            <Quiz key={`${view}-${openedAt}`} eventId="preview" uid="preview" config={config} live={live} preview />
          </GuestAssets.Provider>
        </div>
      </div>
    </div>,
    document.body,
  )
}
