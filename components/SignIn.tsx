'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { supabaseBrowser } from '../lib/supabase/browser'
import {
  MAX_USERNAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizeUsername,
  usernameToEmail,
} from '../lib/domain/username'

/** Username and password, for signing in or making an account.
 *
 *  Making an account admits nobody: an account sees nothing until an invite
 *  is redeemed on /join (lib/auth/current-player.ts). There is no email, so
 *  there is no self-service reset — a forgotten password is reset by the
 *  admin (docs/STACK.md). */
export function SignIn({ next = '/' }: { next?: string }) {
  const router = useRouter()
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const normalized = normalizeUsername(username)
  const ready = normalized !== null && password.length >= MIN_PASSWORD_LENGTH

  async function submit() {
    if (!normalized) return
    setBusy(true)
    setError(null)

    const auth = supabaseBrowser().auth
    const credentials = { email: usernameToEmail(normalized), password }
    const { data, error } =
      mode === 'sign-in'
        ? await auth.signInWithPassword(credentials)
        : await auth.signUp(credentials)

    if (error || !data.session) {
      setBusy(false)
      if (mode === 'sign-in') {
        setError('Wrong username or password.')
      } else if (error?.message.toLowerCase().includes('already')) {
        setError('That username is taken. Pick another, or sign in.')
      } else if (!data?.session && !error) {
        // Signed up but no session: "Confirm email" is still on in Supabase.
        setError('Account made, but sign-in is blocked. Ask the admin to check the Supabase settings.')
      } else {
        setError(error?.message ?? 'Could not make that account.')
      }
      return
    }

    router.replace(next)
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
      <label className="status" htmlFor="signin-username">
        Username
      </label>
      <input
        id="signin-username"
        className="admin-input"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        maxLength={MAX_USERNAME_LENGTH}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      {mode === 'sign-up' && (
        <p className="status">Letters, numbers and underscores. At least 3 characters.</p>
      )}

      <label className="status" htmlFor="signin-password">
        Password
      </label>
      <input
        id="signin-password"
        className="admin-input"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
        minLength={MIN_PASSWORD_LENGTH}
        required
      />
      {mode === 'sign-up' && (
        <p className="status">At least {MIN_PASSWORD_LENGTH} characters. There is no reset by email, so keep it somewhere.</p>
      )}

      {error && <p className="status admin-error">{error}</p>}
      <button className="btn" disabled={busy || !ready}>
        {busy ? 'One sec…' : mode === 'sign-in' ? 'Sign in' : 'Make my account'}
      </button>
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
          setError(null)
        }}
      >
        {mode === 'sign-in' ? 'New here? Make an account' : 'Have an account? Sign in'}
      </button>
    </form>
  )
}
