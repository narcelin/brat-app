import { redirect } from 'next/navigation'
import { requirePlayer } from '../../lib/auth/current-player'
import { listMySuggestions } from '../../lib/db/suggestions'
import { SuggestForm } from '../../components/SuggestForm'

const TIER_LABEL = { easy: 'Easy', hard: 'Hard', unhinged: 'Unhinged' } as const
const STATUS_LABEL = { pending: 'waiting for a decision', approved: 'approved', denied: 'not this time' }

export default async function SuggestPage() {
  const player = await requirePlayer()
  if (player.avatarSeed === null) redirect('/welcome')

  const mine = await listMySuggestions(player.id)

  return (
    <main className="screen">
      <header>
        <h1>suggest a challenge</h1>
        <p className="sub">
          Pitch one for a future week. The organiser picks which week it goes in, or passes on it.
        </p>
      </header>

      <SuggestForm />

      {mine.length > 0 && (
        <section className="admin-state">
          <p className="roster-head">Your ideas</p>
          <ul className="turnout">
            {mine.map((s) => (
              <li key={s.id}>
                <span>
                  <span className={`tier-badge tier-${s.tier}`}>{TIER_LABEL[s.tier]}</span> {s.title}
                </span>
                <b>
                  {s.status === 'approved' && s.weekNumber
                    ? `week ${s.weekNumber}`
                    : STATUS_LABEL[s.status]}
                </b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
