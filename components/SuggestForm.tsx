'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '../lib/domain/suggestion'

const TIERS = [
  { value: 'easy', label: 'Easy' },
  { value: 'hard', label: 'Hard' },
  { value: 'unhinged', label: 'Unhinged' },
] as const

export function SuggestForm() {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [tier, setTier] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function submit() {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, tier }),
    }).catch(() => null)
    const body = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) {
      setError(body?.error ?? 'Could not send that.')
      return
    }
    setTitle('')
    setDescription('')
    setTier('')
    setSent(true)
    router.refresh()
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label className="status" htmlFor="suggest-title">
        The challenge
      </label>
      <input
        id="suggest-title"
        className="admin-input"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          setSent(false)
        }}
        maxLength={MAX_TITLE_LENGTH}
        placeholder="Jump into a bush"
        required
      />

      <label className="status" htmlFor="suggest-description">
        Details (optional)
      </label>
      <textarea
        id="suggest-description"
        className="admin-input"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={MAX_DESCRIPTION_LENGTH}
        rows={3}
        placeholder="Full send. Fully in the bush."
      />

      <p className="status">How hard is it?</p>
      <div className="tier-pick" role="radiogroup" aria-label="How hard is it?">
        {TIERS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={tier === t.value}
            className={`btn ${tier === t.value ? '' : 'ghost'}`}
            onClick={() => setTier(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="status admin-error">{error}</p>}
      {sent && <p className="status">Sent. You will see here whether it gets picked.</p>}
      <button className="btn" disabled={busy || title.trim() === '' || tier === ''}>
        {busy ? 'Sending…' : 'Suggest it'}
      </button>
    </form>
  )
}
