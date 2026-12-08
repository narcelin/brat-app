import { redirect } from 'next/navigation'
import { currentAccess } from '../../lib/auth/current-player'
import { JoinForm } from '../../components/JoinForm'
import { SignIn } from '../../components/SignIn'
import { isAdminRole } from '../../lib/domain/player-name'

/** The invite gate. Everyone signed in without a player row lands here,
 *  whether they followed an invite link or found the site and signed up. The
 *  link only pre-fills the code; it is not itself the gate. */
export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>
}) {
  const access = await currentAccess()
  const { c } = await searchParams

  // Already in: this page would be a dead end they cannot leave forwards.
  if (access.state === 'player') redirect('/')

  if (access.state === 'signed-out') {
    return (
      <main className="screen">
        <header>
          <h1>Brat Olympics</h1>
          <p className="sub">Sign in first, then enter your invite code.</p>
        </header>
        <SignIn next={c ? `/join?c=${encodeURIComponent(c)}` : '/join'} />
      </main>
    )
  }

  return (
    <main className="screen">
      <header>
        <h1>invite only</h1>
        <p className="sub">
          You are signed in as <b>{access.identity.username ?? 'a new account'}</b>, but this
          is a private game. Pick a name and enter the code you were sent.
        </p>
      </header>
      <JoinForm
        initialCode={c ?? ''}
        initialName={access.identity.username ?? ''}
        isAdmin={isAdminRole(access.identity.role)}
      />
    </main>
  )
}
