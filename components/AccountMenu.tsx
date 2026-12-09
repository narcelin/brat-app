'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from './Avatar'
import { supabaseBrowser } from '../lib/supabase/browser'

/** Your brat IS the account button: one control, showing the face everyone
 *  else identifies you by. */
export function AccountMenu({ seed }: { seed: number }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="account" ref={rootRef}>
      <button
        className="account-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account"
      >
        <Avatar seed={seed} />
      </button>

      {open && (
        <div className="account-menu" role="menu">
          {/* A full load, not a client navigation: the header lives in the
              root layout, which Next does not re-render on a soft nav, so the
              avatar here would keep the old face after a re-roll. */}
          <a role="menuitem" href="/me">Change my brat</a>
          <Link role="menuitem" href="/suggest" onClick={() => setOpen(false)}>
            Suggest a challenge
          </Link>
          <button
            role="menuitem"
            className="is-danger"
            onClick={async () => {
              setOpen(false)
              await supabaseBrowser().auth.signOut()
              router.replace('/')
              router.refresh()
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
