import { NextResponse } from 'next/server'
import { currentAccess } from '../../../lib/auth/current-player'
import { admitAdmin, redeemInvite } from '../../../lib/db/invites'
import { REFUSED, normalizeCode } from '../../../lib/domain/invite'
import { MAX_NAME_LENGTH, isAdminRole, normalizeDisplayName } from '../../../lib/domain/player-name'

/** Redeems an invite for the signed-in user, under the name they typed. */
export async function POST(request: Request) {
  const access = await currentAccess()

  if (access.state === 'signed-out') {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }
  // Already admitted. Not an error — a double-submit, or a stale tab — and
  // redeeming again must not consume a second use.
  if (access.state === 'player') {
    return NextResponse.json({ ok: true, alreadyIn: true })
  }

  const body = (await request.json().catch(() => null)) as { code?: unknown; name?: unknown } | null

  const name = normalizeDisplayName(body?.name)
  if (!name) {
    return NextResponse.json(
      { error: `Pick a name, up to ${MAX_NAME_LENGTH} characters.` },
      { status: 400 },
    )
  }

  // The first admin on a fresh database has nobody to invite them.
  if (isAdminRole(access.identity.role)) {
    await admitAdmin(access.identity.id, name)
    return NextResponse.json({ ok: true })
  }

  const code = normalizeCode(body?.code)

  // A malformed code is refused with the same wording as a wrong one: the
  // shape of a valid code is not a secret, but confirming which guesses got
  // closer is.
  if (!code) {
    return NextResponse.json({ error: REFUSED }, { status: 400 })
  }

  const admitted = await redeemInvite(code, access.identity.id, name)
  if (!admitted) {
    return NextResponse.json({ error: REFUSED }, { status: 403 })
  }

  return NextResponse.json({ ok: true })
}
