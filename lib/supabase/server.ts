import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabasePublishableKey, supabaseUrl } from './env'

/** Supabase client for Server Components, route handlers and server actions,
 *  acting as whoever the request's session cookie says is signed in.
 *
 *  Server Components cannot write cookies, so `setAll` swallows that case.
 *  proxy.ts refreshes the session on every request before any page renders,
 *  so a page never needs to write one itself. */
export async function supabaseServer() {
  const cookieStore = await cookies()
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options)
        } catch {
          // Called from a Server Component; proxy.ts already refreshed it.
        }
      },
    },
  })
}
