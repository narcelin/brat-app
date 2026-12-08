'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { supabaseBrowser } from '../lib/supabase/browser'

/** Email sign-in with a one-time code.
 *
 *  A code rather than only a magic link: on a phone the link opens in the
 *  browser, not in the installed app, so the session would land in the wrong
 *  place. Typing six digits keeps it in whatever window asked. The email also
 *  carries a link (handled by /auth/confirm) for anyone on a laptop.
 *
 *  Signing in and signing up are the same step: an unknown email gets an
 *  account. That is fine — an account sees nothing until an invite is
 *  redeemed (lib/auth/current-player.ts). */
export function SignIn({ next = '/' }: { next?: string }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode() {
    setBusy(true)
    setError(null)
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      },
    })
    setBusy(false)
    if (error) {
      setError(error.message)
      return
    }
    setSent(true)
  }

  async function verify() {
    setBusy(true)
    setError(null)
    const { error } = await supabaseBrowser().auth.verifyOtp({
      email: email.trim(),
      token: code.replace(/\s/g, ''),
      type: 'email',
    })
    if (error) {
      setBusy(false)
      setError('That code did not work. Check it, or send a new one.')
      return
    }
    router.replace(next)
    router.refresh()
  }

  if (!sent) {
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          void sendCode()
        }}
      >
        <label className="status" htmlFor="signin-email">
          Your email
        </label>
        <input
          id="signin-email"
          className="admin-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          inputMode="email"
          required
        />
        {error && <p className="status admin-error">{error}</p>}
        <button className="btn" disabled={busy || !email.includes('@')}>
          {busy ? 'Sending…' : 'Email me a code'}
        </button>
      </form>
    )
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        void verify()
      }}
    >
      <p className="status">
        We sent a code to <b>{email.trim()}</b>. Type it here, or tap the link in the email.
      </p>
      <label className="status" htmlFor="signin-code">
        Code
      </label>
      <input
        id="signin-code"
        className="admin-input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="123456"
        autoComplete="one-time-code"
        inputMode="numeric"
        required
      />
      {error && <p className="status admin-error">{error}</p>}
      <button className="btn" disabled={busy || code.replace(/\s/g, '').length < 6}>
        {busy ? 'Checking…' : 'Sign in'}
      </button>
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setSent(false)
          setCode('')
          setError(null)
        }}
      >
        Use a different email
      </button>
    </form>
  )
}
