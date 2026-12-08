import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { currentPlayer } from '../../../../lib/auth/current-player'
import { getCurrentWeek } from '../../../../lib/db/queries'
import { submissionPathname, validateSubmissionRequest } from '../../../../lib/domain/submission-request'
import { mediaBucket } from '../../../../lib/supabase/admin'

/** Mints a one-off signed URL so the browser can upload the recording
 *  straight to Supabase Storage.
 *
 *  Why this exists at all: a request body routed through a serverless
 *  function is capped at ~4.5MB on Vercel, well below a legitimate 60s clip
 *  (~11MB at the capture bitrate). Uploading from the client bypasses the
 *  function body limit entirely.
 *
 *  The URL is not a blank cheque: every rule that governs whether this
 *  player may submit is re-checked here, server-side, and the destination
 *  key is chosen here, from the session — inside the player's own directory
 *  for this objective, with a random suffix so a replacement never overwrites
 *  the file the current row still points at.
 *
 *  The client then posts the path to /api/submissions, which checks the
 *  stored file's real size and type and writes the row. */
export async function POST(request: Request) {
  const player = await currentPlayer()
  if (!player) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  let claim: Record<string, unknown>
  try {
    claim = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  // Re-read the week server-side. Nothing the client says about the
  // objective, the window, or the trim is taken on trust.
  const week = await getCurrentWeek(player.id)
  const check = validateSubmissionRequest(week, {
    objectiveId: claim.objectiveId,
    kind: claim.kind,
    contentType: claim.contentType,
    sizeBytes: claim.sizeBytes,
    trimStart: claim.trimStart,
    trimEnd: claim.trimEnd,
    duration: claim.duration,
  })
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status })
  }

  const extension = typeof claim.extension === 'string' ? claim.extension : ''
  const path = submissionPathname(
    check.value.objectiveId,
    player.id,
    extension,
    randomBytes(6).toString('hex'),
  )

  const { data, error } = await mediaBucket().createSignedUploadUrl(path)
  if (error || !data) {
    return NextResponse.json({ error: 'Upload could not be authorised' }, { status: 502 })
  }

  return NextResponse.json({ path: data.path, token: data.token })
}
