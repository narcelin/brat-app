import { NextResponse } from 'next/server'
import { currentPlayer } from '../../../lib/auth/current-player'
import { getCurrentWeek } from '../../../lib/db/queries'
import { sql, transaction } from '../../../lib/db/client'
import { canDeleteOwnSubmission } from '../../../lib/domain/submission-rules'
import {
  isOwnSubmissionPathname,
  supersededPathname,
  validateSubmissionRequest,
} from '../../../lib/domain/submission-request'
import { discardMedia } from '../../../lib/blob/discard'
import { MEDIA_BUCKET, mediaBucket } from '../../../lib/supabase/admin'


/** Records a submission whose media has already been uploaded straight to
 *  Supabase Storage by the client (see ./upload/route.ts for why).
 *
 *  The body here is tiny JSON — a pathname and the trim metadata — so
 *  the platform's ~4.5MB function body limit is irrelevant.
 *
 *  Everything is re-checked. Holding a token from the upload route is not
 *  proof that the submission is still allowed: the window may have closed
 *  between minting the token and finishing the upload, and the client may
 *  simply be lying. In particular the pathname is verified against the key
 *  this player is allowed to write, and the file is confirmed to actually
 *  exist — a client must not be able to claim a pathname it did not upload,
 *  nor point the row at someone else's media. */
export async function POST(request: Request) {
  const player = await currentPlayer()
  if (!player) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const objectiveId = body.objectiveId
  const pathname = body.pathname

  // Pure string checks against the session, so they run before any I/O.
  if (typeof objectiveId !== 'number' || !Number.isInteger(objectiveId)) {
    return NextResponse.json({ error: 'Invalid objective id' }, { status: 400 })
  }
  if (!isOwnSubmissionPathname(pathname, objectiveId, player.id)) {
    return NextResponse.json({ error: 'Invalid upload reference' }, { status: 400 })
  }

  // The stored file's own metadata is the trustworthy source for size and
  // content type — far better than the client's claim.
  const { data: info, error: infoError } = await mediaBucket().info(pathname)
  if (infoError || !info) {
    return NextResponse.json({ error: 'Upload not found' }, { status: 400 })
  }
  const blob = {
    pathname,
    // Not a fetchable URL: playback always goes through /api/media, which
    // re-checks the reveal rule. Kept so media_url stays meaningful.
    url: `supabase-storage://${MEDIA_BUCKET}/${pathname}`,
    contentType: info.contentType,
    size: info.size,
  }

  const week = await getCurrentWeek(player.id)
  const check = validateSubmissionRequest(week, {
    objectiveId,
    kind: body.kind,
    contentType: blob.contentType,
    sizeBytes: blob.size,
    trimStart: body.trimStart,
    trimEnd: body.trimEnd,
    duration: body.duration,
  })

  if (!check.ok) {
    // The upload is already in the store and will never be referenced, so
    // clean it up rather than leaving an orphan behind.
    await discardMedia(blob.pathname)
    return NextResponse.json({ error: check.error }, { status: check.status })
  }

  const { kind, trimStart, trimEnd, duration } = check.value

  let rows: { id: number; previous_pathname: string | null }[]
  try {
    // The CTE reads the row as it stood before this statement — every
    // sub-statement in a WITH sees the same snapshot — so `previous` is the
    // key we are about to stop referencing, not the one we are writing.
    // RETURNING alone cannot give us this: on an upsert it yields the new row.
    rows = (await sql`
      WITH previous AS (
        SELECT media_pathname
        FROM submissions
        WHERE objective_id = ${objectiveId} AND user_id = ${player.id}
      )
      INSERT INTO submissions
        (objective_id, user_id, media_url, media_pathname, media_type, duration_seconds, trim_start, trim_end)
      VALUES
        (${objectiveId}, ${player.id}, ${blob.url}, ${blob.pathname}, ${kind}, ${duration}, ${trimStart}, ${trimEnd})
      ON CONFLICT (objective_id, user_id) DO UPDATE
        SET media_url = EXCLUDED.media_url,
            media_pathname = EXCLUDED.media_pathname,
            media_type = EXCLUDED.media_type,
            duration_seconds = EXCLUDED.duration_seconds,
            trim_start = EXCLUDED.trim_start,
            trim_end = EXCLUDED.trim_end,
            created_at = now()
      RETURNING id, (SELECT media_pathname FROM previous) AS previous_pathname
    `) as { id: number; previous_pathname: string | null }[]
  } catch (err) {
    await discardMedia(blob.pathname)
    throw err
  }

  // Only after the row is committed, so a cleanup failure can never cost us
  // a submission that already succeeded — and so we never delete media the
  // row still points at. Awaited rather than fired and forgotten: the
  // function may be frozen the moment the response is returned.
  const orphan = supersededPathname(rows[0].previous_pathname, blob.pathname)
  if (orphan) await discardMedia(orphan)

  return NextResponse.json({ id: rows[0].id })
}

/** Takes the signed-in player's own proof down for one objective.
 *
 *  Only while submissions are open (canDeleteOwnSubmission). Deletes the row,
 *  every vote cast for it, and then its file. Votes reference objectives and
 *  users, not submissions, so they do not cascade — left behind they would
 *  score proof that no longer exists. None should exist while submissions are
 *  open; they are deleted anyway so a forced state change can never strand
 *  them. */
export async function DELETE(request: Request) {
  const player = await currentPlayer()
  if (!player) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as { objectiveId?: unknown } | null
  const objectiveId = body?.objectiveId
  if (typeof objectiveId !== 'number' || !Number.isInteger(objectiveId)) {
    return NextResponse.json({ error: 'Invalid objective id' }, { status: 400 })
  }

  // The window is judged by the server's own reading of the week, the same
  // one that decides whether a submission is accepted.
  const week = await getCurrentWeek(player.id)
  if (!week || !week.objectives.some((o) => o.id === objectiveId)) {
    return NextResponse.json({ error: 'Objective is not in the current week' }, { status: 400 })
  }
  if (!canDeleteOwnSubmission(week.state)) {
    return NextResponse.json(
      { error: 'Voting has started, so proof can no longer be deleted.' },
      { status: 403 },
    )
  }

  const deleted = await transaction(async (tx) => {
    await tx`
      DELETE FROM votes
      WHERE objective_id = ${objectiveId} AND submission_user_id = ${player.id}
    `
    const rows = (await tx`
      DELETE FROM submissions
      WHERE objective_id = ${objectiveId} AND user_id = ${player.id}
      RETURNING media_pathname
    `) as unknown as { media_pathname: string | null }[]
    return rows[0] ?? null
  })

  if (!deleted) {
    return NextResponse.json({ error: 'Nothing to delete' }, { status: 404 })
  }

  // After the commit, best-effort, same as a replacement.
  if (deleted.media_pathname) await discardMedia(deleted.media_pathname)

  return NextResponse.json({ ok: true })
}
