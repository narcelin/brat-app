import { currentIdentity } from './current-player'
import { isAdminRole } from '../domain/player-name'

/** Admin is read from the session token's app_metadata and checked
 *  server-side only. app_metadata can be written by the server alone — a user
 *  can edit their own user_metadata, never this — and the token is signature
 *  checked by currentIdentity. Forcing a week's state decides when proof is
 *  revealed to everyone, so it must never be something a request can assert
 *  about itself.
 *
 *  Granted with SQL (docs/STACK.md, "Making someone an admin"). The token
 *  carries the old value until it is refreshed, so a new admin signs out and
 *  back in to see the admin link. */
export async function isAdmin(): Promise<boolean> {
  const identity = await currentIdentity()
  return isAdminRole(identity?.role)
}
