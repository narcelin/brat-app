// File: lib/blob/discard.ts
import { mediaBucket } from '../supabase/admin'

/** Whether this deployment is allowed to delete from the media bucket.
 *
 *  There is exactly one Storage bucket, shared by every database the app can
 *  run against: production, a local dev database, the integration test
 *  database. So a non-production deployment can hold a row whose path
 *  matches a file production is still serving — paths are predictable,
 *  submissions/{objective}/{player}/ — and deleting "its" media would reach
 *  into production's bucket and take that file with it.
 *
 *  Note which direction this fails. Refusing to delete leaves an orphan, and
 *  an orphan is reclaimable — scripts/sweep-orphan-blobs.mjs exists for
 *  exactly that, and computes the orphan set from production, so files a dev
 *  or preview deployment abandons get swept in the ordinary course. A wrongly
 *  deleted recording is gone: nobody is re-recording week 3.
 *
 *  Takes the env as an argument so it is testable without mutating the
 *  process. Defaults to reading it, so callers say what they mean. */
export function mayDeleteSharedMedia(vercelEnv = process.env.VERCEL_ENV): boolean {
  return vercelEnv === 'production'
}

/** Best-effort delete of a blob nothing should reference any more.
 *
 *  Best-effort in two senses: it does nothing at all outside production (see
 *  above), and a storage failure is swallowed rather than surfaced. Callers
 *  are cleaning up after an operation that has already committed, so a
 *  cleanup failure must never be reported as a failure of that operation.
 *
 *  Returns whether the file was actually deleted, which the admin reset
 *  reports back so a caller can tell "removed" from "left behind". */
export async function discardMedia(pathname: string): Promise<boolean> {
  if (!mayDeleteSharedMedia()) return false
  try {
    const { error } = await mediaBucket().remove([pathname])
    return !error
  } catch {
    // best-effort only
    return false
  }
}
