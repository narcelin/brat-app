import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/** Keeps the Supabase session fresh on every request.
 *
 *  Server Components cannot set cookies, so an access token that expired
 *  between visits has to be refreshed here, before the page renders, and the
 *  new cookies written onto both the request (so this render sees them) and
 *  the response (so the browser keeps them). This is the pattern from
 *  Supabase's Next.js guide; it does no access control of its own — pages and
 *  routes decide that through lib/auth. */
export default async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options)
      },
    },
  })

  // Validates the token and refreshes it if it has expired. Nothing may run
  // between createServerClient and this call, or the session can be lost.
  await supabase.auth.getClaims()

  return response
}

export const config = {
  matcher: [
    '/((?!_next|manifest.webmanifest|sw.js|icons|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|webmanifest)).*)',
  ],
}
