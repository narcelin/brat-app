import { notFound } from 'next/navigation'
import { requirePlayer } from '../../lib/auth/current-player'
import { isAdmin } from '../../lib/auth/is-admin'
import { sql } from '../../lib/db/client'
import { getCurrentWeek } from '../../lib/db/queries'
import { listInvites } from '../../lib/db/invites'
import { getTurnout } from '../../lib/db/turnout'
import { headers } from 'next/headers'
import { AdminDemo } from '../../components/AdminDemo'
import { AdminInvites } from '../../components/AdminInvites'
import { AdminSuggestions } from '../../components/AdminSuggestions'
import { listPendingSuggestions, listReplaceableSlots } from '../../lib/db/suggestions'
import { AdminReset } from '../../components/AdminReset'
import { AdminWeekControls } from '../../components/AdminWeekControls'
import { LocalTime } from '../../components/LocalTime'
import { DEMO_PREFIX } from '../../lib/domain/demo'

export default async function AdminPage() {
  const player = await requirePlayer()
  // notFound rather than a "forbidden" page: a non-admin should not learn that
  // an admin screen exists here.
  if (!(await isAdmin())) notFound()

  const week = await getCurrentWeek(player.id)
  if (!week) {
    return (
      <main className="screen">
        <header><h1>admin</h1><p className="sub">No week has dropped yet.</p></header>
      </main>
    )
  }

  const now = new Date()
  // Independent reads, so they go out together: one after another they cost
  // a database round trip each, and this page was the slowest in the app.
  const [turnout, invites, [counts], [pending, slots], [demo]] = await Promise.all([
    getTurnout(week.id),
    listInvites(),
    sql`
      SELECT count(*)::int AS submissions
      FROM submissions s
      JOIN objectives o ON o.id = s.objective_id
      JOIN weeks w ON w.id = o.week_id
      JOIN seasons se ON se.id = w.season_id AND se.is_active
    ` as unknown as Promise<{ submissions: number }[]>,
    Promise.all([listPendingSuggestions(), listReplaceableSlots(now)]),
    sql`
      SELECT count(*)::int AS players FROM users WHERE id LIKE ${DEMO_PREFIX + '%'}
    ` as unknown as Promise<{ players: number }[]>,
  ])
  const inviteViews = invites.map((i) => ({
    code: i.code,
    expiresAt: i.expiresAt.toISOString().slice(0, 10),
    maxUses: i.maxUses,
    uses: i.uses,
    revoked: i.revokedAt !== null,
    live: i.revokedAt === null && i.expiresAt > now && i.uses < i.maxUses,
  }))

  // Built from the request rather than hardcoded, so the copied link is
  // correct on the preview deployments as well as the custom domain.
  const host = (await headers()).get('host') ?? 'brats.anico.dev'
  const origin = `https://${host}`


  return (
    <main className="screen">
      <header>
        <h1>admin</h1>
        <p className="sub">Week {week.number}</p>
      </header>

      <section className="admin-state">
        <p className="roster-head">Right now</p>
        <p className="admin-current">{week.state}</p>
        {week.forcedState ? (
          <p className="status">
            Forced by you. The schedule alone would say <b>{week.naturalState}</b>.
          </p>
        ) : (
          <p className="status">
            Running on its schedule. Submissions close{' '}
            <LocalTime iso={week.windows.submissionsCloseAt.toISOString()} />.
          </p>
        )}
      </section>

      <AdminWeekControls
        weekId={week.id}
        state={week.state}
        naturalState={week.naturalState}
        forcedState={week.forcedState}
      />

      {turnout.length > 0 && (
        <section className="admin-state">
          <p className="roster-head">Voting so far</p>
          <ul className="turnout">
            {turnout.map((t) => (
              <li key={t.objectiveId}>
                <span>{t.title}</span>
                <b>{t.voters}/{t.eligible}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdminSuggestions
        pending={pending.map((p) => ({
          id: p.id,
          title: p.title,
          description: p.description,
          tier: p.tier,
          authorName: p.authorName,
        }))}
        slots={slots}
      />

      <AdminInvites invites={inviteViews} origin={origin} />

      <AdminDemo state={week.state} testPlayers={demo.players} />

      <AdminReset submissions={counts.submissions} />
    </main>
  )
}
