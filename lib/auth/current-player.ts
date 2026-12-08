import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { sql } from '../db/client'
import { parseSeed } from '../domain/avatar'
import { usernameFromEmail } from '../domain/username'
import { supabaseServer } from '../supabase/server'

export interface Player {
  id: string
  displayName: string
  avatarUrl: string | null
  /** Null until the player rolls one; callers fall back to seedFromPlayerId. */
  avatarSeed: number | null
}

/** Who the session says is signed in. Supabase knows an id and a login
 *  address and nothing else; the display name is chosen when the invite is
 *  redeemed. */
export interface Identity {
  id: string
  /** Null for an account not made through Brat's username sign-in. */
  username: string | null
  /** From the token's app_metadata, which only the server can set. */
  role: string | null
}

/** Verified claims from the session cookie, or null when signed out.
 *
 *  getClaims() checks the token's signature, unlike getSession(), whose
 *  contents a client can forge in its own cookie. Cached per request, so the
 *  header, the page and the admin check share one verification. */
export const currentIdentity = cache(async (): Promise<Identity | null> => {
  const supabase = await supabaseServer()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) return null
  const claims = data.claims as {
    sub: string
    email?: string
    app_metadata?: { role?: unknown }
  }
  const role = claims.app_metadata?.role
  return {
    id: claims.sub,
    username: usernameFromEmail(claims.email),
    role: typeof role === 'string' ? role : null,
  }
})

/** Signed out, signed in without admission, or an admitted player.
 *
 *  The middle state exists because sign-up is public: holding a session
 *  proves only that someone made an account. A `users` row is
 *  admission, and redeeming an invite is the only way to get one. */
export type Access =
  | { state: 'signed-out' }
  | { state: 'unadmitted'; identity: Identity }
  | { state: 'player'; player: Player; identity: Identity }

export const currentAccess = cache(async (): Promise<Access> => {
  const identity = await currentIdentity()
  if (!identity) return { state: 'signed-out' }

  // A plain SELECT: this runs on every authenticated render. Rows are created
  // only by redeeming an invite (lib/db/invites.ts), never here, so loading a
  // page can never admit anyone.
  const rows = (await sql`
    SELECT display_name, avatar_url, avatar_seed FROM users WHERE id = ${identity.id}
  `) as unknown as { display_name: string; avatar_url: string | null; avatar_seed: number | null }[]

  const row = rows[0]
  if (!row) return { state: 'unadmitted', identity }

  return {
    state: 'player',
    identity,
    player: {
      id: identity.id,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      avatarSeed: parseSeed(row.avatar_seed),
    },
  }
})

/** The admitted player, or null.
 *
 *  Null covers both signed-out and signed-in-without-admission. API routes
 *  want exactly that — neither may call them. Pages that need to tell the two
 *  apart should use `requirePlayer`. */
export async function currentPlayer(): Promise<Player | null> {
  const access = await currentAccess()
  return access.state === 'player' ? access.player : null
}

/** For pages: the admitted player, or navigate away.
 *
 *  Signed in but not admitted goes to the invite gate rather than a 404 —
 *  a dead end on every route is indistinguishable from the app being broken.
 *  Signed out still gets a 404, so a stranger cannot map which routes exist. */
export async function requirePlayer(): Promise<Player> {
  const access = await currentAccess()
  if (access.state === 'player') return access.player
  if (access.state === 'unadmitted') redirect('/join')
  notFound()
}
