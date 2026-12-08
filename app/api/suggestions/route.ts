import { NextResponse } from 'next/server'
import { currentPlayer } from '../../../lib/auth/current-player'
import { countPending, createSuggestion } from '../../../lib/db/suggestions'
import { MAX_PENDING_PER_PLAYER, validateSuggestion } from '../../../lib/domain/suggestion'

/** A player suggests a challenge. It waits for an admin (see
 *  /api/admin/suggestions). */
export async function POST(request: Request) {
  const player = await currentPlayer()
  if (!player) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const body = (await request.json().catch(() => null)) ?? {}
  const check = validateSuggestion(body as Record<string, unknown>)
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 })

  if ((await countPending(player.id)) >= MAX_PENDING_PER_PLAYER) {
    return NextResponse.json(
      { error: `You have ${MAX_PENDING_PER_PLAYER} ideas waiting already. Wait for a decision first.` },
      { status: 429 },
    )
  }

  await createSuggestion(player.id, check.value)
  return NextResponse.json({ ok: true })
}
