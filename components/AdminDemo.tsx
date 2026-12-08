'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

const ACTIONS = {
  add: { label: 'Add test players', busy: 'Adding…' },
  vote: { label: 'Test players vote', busy: 'Voting…' },
  remove: { label: 'Remove test players', busy: 'Removing…' },
} as const

type Action = keyof typeof ACTIONS

/** Rehearsal controls: fake players with placeholder proof, and their votes.
 *  See app/api/admin/demo/route.ts. */
export function AdminDemo({ state, testPlayers }: { state: string; testPlayers: number }) {
  const router = useRouter()
  const [busy, setBusy] = useState<Action | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(action: Action) {
    setBusy(action)
    setMessage(null)
    setError(null)
    const res = await fetch('/api/admin/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    }).catch(() => null)
    const body = await res?.json().catch(() => null)
    setBusy(null)
    if (!res?.ok) {
      setError(body?.error ?? 'That did not work.')
      return
    }
    setMessage(
      action === 'add'
        ? `${body.players} test players, ${body.entries} test entries posted.`
        : action === 'vote'
          ? `${body.ballots} test ballots cast.`
          : `Removed ${body.players} test players and ${body.files} files.`,
    )
    router.refresh()
  }

  return (
    <section className="admin-state">
      <p className="roster-head">Test players</p>
      <p className="status">
        {testPlayers > 0 ? `${testPlayers} test players in the game.` : 'None right now.'} Adding
        posts placeholder proof on all three objectives: 1 entrant on Easy (the yes/no vote), 2 on
        Hard, 5 on Unhinged. Add them while submissions are open; have them vote once voting is
        open. Week is {state}.
      </p>
      {(Object.keys(ACTIONS) as Action[]).map((action) => (
        <button
          key={action}
          className="btn ghost"
          disabled={busy !== null}
          onClick={() => run(action)}
        >
          {busy === action ? ACTIONS[action].busy : ACTIONS[action].label}
        </button>
      ))}
      {message && <p className="status">{message}</p>}
      {error && <p className="status admin-error">{error}</p>}
    </section>
  )
}
