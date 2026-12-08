'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CODE_LENGTH, normalizeCode } from '../lib/domain/invite'
import { MAX_NAME_LENGTH, normalizeDisplayName } from '../lib/domain/player-name'
import { supabaseBrowser } from '../lib/supabase/browser'

export function JoinForm({
  initialCode,
  initialName,
  isAdmin,
}: {
  initialCode: string
  initialName: string
  isAdmin: boolean
}) {
  const router = useRouter()
  const [code, setCode] = useState(initialCode)
  const [name, setName] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Checked here only to keep the button from firing an obviously pointless
  // request. The server normalizes and validates again; this is not a guard.
  const looksComplete =
    normalizeDisplayName(name) !== null && (isAdmin || normalizeCode(code) !== null)

  async function join() {
    setBusy(true)
    setError(null)

    const res = await fetch('/api/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name }),
    }).catch(() => null)

    const body = await res?.json().catch(() => null)
    if (!res?.ok) {
      setBusy(false)
      setError(body?.error ?? 'Could not check that code.')
      return
    }

    // Straight to the app; the avatar redirect on / takes it from here.
    router.replace('/')
    router.refresh()
  }

  return (
    <div className="stack">
      <label className="status" htmlFor="player-name">
        Your name, as the group will see it
      </label>
      <input
        id="player-name"
        className="admin-input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="nickname"
      />
      {isAdmin ? (
        <p className="status">You are an admin, so you can join without a code.</p>
      ) : (
        <>
      <label className="status" htmlFor="invite-code">
        Invite code ({CODE_LENGTH} characters)
      </label>
      <input
        id="invite-code"
        className="admin-input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="XXXXXXXXXX"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        inputMode="text"
      />
        </>
      )}
      {error && <p className="status admin-error">{error}</p>}
      <button className="btn" disabled={busy || !looksComplete} onClick={join}>
        {busy ? 'Checking…' : 'Join the game'}
      </button>

      {/* Without this the gate is a trap. Every other route sends an
          un-admitted account straight back here, so someone signed in on the
          wrong account — or with no code at all — had nothing to press and no
          way out but clearing site data. */}
      <p className="status">
        Wrong account, or no code? Sign out and you can use a different one.
      </p>
      <button
        className="btn ghost"
        disabled={busy}
        onClick={async () => {
          await supabaseBrowser().auth.signOut()
          router.replace('/join')
          router.refresh()
        }}
      >
        Sign out
      </button>
    </div>
  )
}
