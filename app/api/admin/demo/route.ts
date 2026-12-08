import { NextResponse } from 'next/server'
import { currentPlayer } from '../../../../lib/auth/current-player'
import { isAdmin } from '../../../../lib/auth/is-admin'
import { sql, transaction } from '../../../../lib/db/client'
import { getCurrentWeek } from '../../../../lib/db/queries'
import { canSubmit } from '../../../../lib/domain/submission-rules'
import {
  DEMO_PLAYERS,
  DEMO_PREFIX,
  demoProofSvg,
  planDemoEntries,
  planDemoVotes,
} from '../../../../lib/domain/demo'
import { submissionPathname } from '../../../../lib/domain/submission-request'
import { discardMedia } from '../../../../lib/blob/discard'
import { mediaBucket } from '../../../../lib/supabase/admin'

/** Test players, for rehearsing a week without real people.
 *
 *  - add:    six fake players, and placeholder proof on this week's three
 *            objectives (1, 2 and 5 entrants). Submissions must be open.
 *  - vote:   every test player casts a legal ballot. Voting must be open.
 *  - remove: deletes every test player, their proof, files and votes.
 *
 *  Everything is scoped to ids starting `demo_` (lib/domain/demo.ts), so none
 *  of it can reach a real player's row. */
export async function POST(request: Request) {
  const player = await currentPlayer()
  if (!player) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!(await isAdmin())) return NextResponse.json({ error: 'Not an admin' }, { status: 403 })

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null
  const week = await getCurrentWeek(player.id)
  if (!week) return NextResponse.json({ error: 'No current week' }, { status: 400 })

  switch (body?.action) {
    case 'add':
      return add(week)
    case 'vote':
      return vote(week)
    case 'remove':
      return remove()
    default:
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

type Week = NonNullable<Awaited<ReturnType<typeof getCurrentWeek>>>

async function add(week: Week) {
  if (!canSubmit(week.state)) {
    return NextResponse.json(
      { error: 'Submissions must be open to add test entries. Move the week back or reset it.' },
      { status: 400 },
    )
  }

  for (const p of DEMO_PLAYERS) {
    await sql`
      INSERT INTO users (id, display_name, avatar_seed)
      VALUES (${p.id}, ${p.name}, ${p.avatarSeed})
      ON CONFLICT (id) DO NOTHING
    `
  }

  const entries = planDemoEntries(week.objectives)
  let added = 0
  for (const entry of entries) {
    const objective = week.objectives.find((o) => o.id === entry.objectiveId)!
    const name = DEMO_PLAYERS.find((p) => p.id === entry.playerId)!.name
    // Fixed suffix: re-running "add" overwrites the same file rather than
    // piling up copies.
    const path = submissionPathname(objective.id, entry.playerId, 'svg', 'test')

    const { error } = await mediaBucket().upload(
      path,
      demoProofSvg(name, objective.title, objective.tier),
      { contentType: 'image/svg+xml', upsert: true },
    )
    if (error) {
      return NextResponse.json({ error: `Could not upload test proof: ${error.message}` }, { status: 502 })
    }

    await sql`
      INSERT INTO submissions (objective_id, user_id, media_url, media_pathname, media_type)
      VALUES (${objective.id}, ${entry.playerId}, ${'demo:' + path}, ${path}, 'photo')
      ON CONFLICT (objective_id, user_id) DO NOTHING
    `
    added += 1
  }

  return NextResponse.json({ ok: true, players: DEMO_PLAYERS.length, entries: added })
}

async function vote(week: Week) {
  if (week.state !== 'VOTING') {
    return NextResponse.json(
      { error: 'Voting must be open. Use "Move to VOTING" above first.' },
      { status: 400 },
    )
  }

  const ids = week.objectives.map((o) => o.id)
  const rows = (await sql`
    SELECT objective_id, user_id FROM submissions WHERE objective_id = ANY(${ids})
  `) as unknown as { objective_id: number; user_id: string }[]

  const plan = planDemoVotes(
    week.objectives.map((o) => ({
      id: o.id,
      entrantIds: rows.filter((r) => r.objective_id === o.id).map((r) => r.user_id),
    })),
  )

  const like = `${DEMO_PREFIX}%`
  await transaction(async (tx) => {
    // Replace, so pressing it twice re-rolls the ballots instead of failing.
    await tx`DELETE FROM votes WHERE objective_id = ANY(${ids}) AND voter_id LIKE ${like}`
    await tx`DELETE FROM ratifications WHERE objective_id = ANY(${ids}) AND voter_id LIKE ${like}`
    for (const v of plan) {
      if (v.kind === 'ratify') {
        await tx`
          INSERT INTO ratifications (objective_id, voter_id, approved)
          VALUES (${v.objectiveId}, ${v.voterId}, ${v.approved})
        `
      } else {
        for (const [i, userId] of v.ranking.entries()) {
          await tx`
            INSERT INTO votes (objective_id, voter_id, submission_user_id, place)
            VALUES (${v.objectiveId}, ${v.voterId}, ${userId}, ${i + 1})
          `
        }
      }
    }
  })

  return NextResponse.json({ ok: true, ballots: plan.length })
}

async function remove() {
  const like = `${DEMO_PREFIX}%`
  const media = (await sql`
    SELECT media_pathname FROM submissions
    WHERE user_id LIKE ${like} AND media_pathname IS NOT NULL
  `) as unknown as { media_pathname: string }[]

  // Deleting the users cascades to their submissions, votes, ratifications
  // and any votes others cast for them.
  const deleted = (await sql`
    DELETE FROM users WHERE id LIKE ${like} RETURNING id
  `) as unknown as { id: string }[]

  for (const m of media) await discardMedia(m.media_pathname)

  return NextResponse.json({ ok: true, players: deleted.length, files: media.length })
}
