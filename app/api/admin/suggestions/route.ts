import { NextResponse } from 'next/server'
import { currentPlayer } from '../../../../lib/auth/current-player'
import { isAdmin } from '../../../../lib/auth/is-admin'
import { approveSuggestion, denySuggestion } from '../../../../lib/db/suggestions'

/** Admin decides a suggestion: approve it into a slot, or deny it. */
export async function POST(request: Request) {
  const player = await currentPlayer()
  if (!player) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!(await isAdmin())) return NextResponse.json({ error: 'Not an admin' }, { status: 403 })

  const body = (await request.json().catch(() => null)) as
    | { action?: unknown; id?: unknown; objectiveId?: unknown }
    | null
  const id = body?.id
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    return NextResponse.json({ error: 'Invalid suggestion' }, { status: 400 })
  }

  let result
  if (body?.action === 'approve') {
    const objectiveId = body.objectiveId
    if (typeof objectiveId !== 'number' || !Number.isInteger(objectiveId)) {
      return NextResponse.json({ error: 'Pick where it goes.' }, { status: 400 })
    }
    result = await approveSuggestion(id, objectiveId, new Date())
  } else if (body?.action === 'deny') {
    result = await denySuggestion(id)
  } else {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 409 })
  return NextResponse.json({ ok: true })
}
