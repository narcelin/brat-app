import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { supabaseServer } from '../../../lib/supabase/server'

/** Where the link in a sign-in email lands.
 *
 *  Handles both shapes Supabase can send: `?code=` from the default email
 *  template (the PKCE flow, which only works in the browser that asked for
 *  the email), and `?token_hash=&type=` from a template that links here
 *  directly (works in any browser). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const next = safeNext(searchParams.get('next'))
  const supabase = await supabaseServer()

  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null

  let ok = false
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error
  }

  return NextResponse.redirect(new URL(ok ? next : '/?signin=failed', origin))
}

/** Only a path on this site. An open redirect would let a crafted sign-in
 *  link bounce someone to a lookalike page straight after a real sign-in. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/'
  return raw
}
