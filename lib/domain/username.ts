/** Usernames, and the stand-in email address Supabase Auth needs.
 *
 *  Supabase password sign-in is keyed on an email address. Players sign in
 *  with a username instead, so each username maps to an address on a
 *  subdomain nobody receives mail at. "Confirm email" is off in the project,
 *  so nothing is ever sent there. The mapping must never change: it is the
 *  account's login. */

export const MIN_USERNAME_LENGTH = 3
export const MAX_USERNAME_LENGTH = 20
export const MIN_PASSWORD_LENGTH = 8

const LOGIN_DOMAIN = 'players.brats.anico.dev'

/** Lower-cased and trimmed; letters, digits and underscores only. Null when
 *  the input cannot be a username. Case-insensitive on purpose: "Mikey" and
 *  "mikey" must not be two accounts. */
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim().toLowerCase()
  if (name.length < MIN_USERNAME_LENGTH || name.length > MAX_USERNAME_LENGTH) return null
  if (!/^[a-z0-9_]+$/.test(name)) return null
  return name
}

export function usernameToEmail(username: string): string {
  return `${username}@${LOGIN_DOMAIN}`
}

/** The username back out of a login address, or null for an account made
 *  some other way — a Challengr account with a real email, say. */
export function usernameFromEmail(email: string | null | undefined): string | null {
  if (!email) return null
  const suffix = `@${LOGIN_DOMAIN}`
  return email.endsWith(suffix) ? email.slice(0, -suffix.length) : null
}
