'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

type Tier = 'easy' | 'hard' | 'unhinged'
const TIER_LABEL = { easy: 'Easy', hard: 'Hard', unhinged: 'Unhinged' } as const

interface PendingView {
  id: number
  title: string
  description: string
  tier: Tier
  authorName: string
}

interface SlotView {
  objectiveId: number
  weekNumber: number
  tier: Tier
  currentTitle: string
}

/** Pending challenge ideas. Approving one renames a slot's objective — the
 *  week keeps its three, one per tier — so the picker lists only slots nobody
 *  has posted for yet. */
export function AdminSuggestions({ pending, slots }: { pending: PendingView[]; slots: SlotView[] }) {
  return (
    <section className="admin-state">
      <p className="roster-head">Suggested challenges</p>
      {pending.length === 0 ? (
        <p className="status">Nothing waiting.</p>
      ) : (
        pending.map((s) => <PendingItem key={s.id} suggestion={s} slots={slots} />)
      )}
    </section>
  )
}

function PendingItem({ suggestion, slots }: { suggestion: PendingView; slots: SlotView[] }) {
  const router = useRouter()
  // Default to the first open slot of the tier the player picked.
  const preferred = slots.find((s) => s.tier === suggestion.tier) ?? slots[0]
  const [slot, setSlot] = useState<number | ''>(preferred?.objectiveId ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(action: 'approve' | 'deny') {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/admin/suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id: suggestion.id, objectiveId: slot === '' ? null : slot }),
    }).catch(() => null)
    const body = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) {
      setError(body?.error ?? 'That did not work.')
      return
    }
    router.refresh()
  }

  return (
    <div className="stack suggestion">
      <p>
        <span className={`tier-badge tier-${suggestion.tier}`}>{TIER_LABEL[suggestion.tier]}</span>{' '}
        <b>{suggestion.title}</b>
      </p>
      {suggestion.description && <p className="status">{suggestion.description}</p>}
      <p className="status">from {suggestion.authorName}</p>

      {slots.length === 0 ? (
        <p className="status">No open slots left this season: every remaining objective has proof posted.</p>
      ) : (
        <>
          <label className="status" htmlFor={`slot-${suggestion.id}`}>
            Goes in
          </label>
          <select
            id={`slot-${suggestion.id}`}
            className="admin-input"
            value={slot}
            onChange={(e) => setSlot(Number(e.target.value))}
          >
            {slots.map((s) => (
              <option key={s.objectiveId} value={s.objectiveId}>
                Week {s.weekNumber} · {TIER_LABEL[s.tier]} · replaces “{s.currentTitle}”
              </option>
            ))}
          </select>
        </>
      )}

      {error && <p className="status admin-error">{error}</p>}
      <button className="btn" disabled={busy || slot === ''} onClick={() => decide('approve')}>
        Approve
      </button>
      <button className="btn ghost" disabled={busy} onClick={() => decide('deny')}>
        Deny
      </button>
    </div>
  )
}
