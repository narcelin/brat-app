'use client'

import { createBrowserClient } from '@supabase/ssr'

/** Supabase client for client components: sign-in, sign-out, and uploading a
 *  recording to a signed URL. Never used to read game data — that is all
 *  server-side SQL. */
export function supabaseBrowser() {
  // Read inline, not via ./env: Next only inlines NEXT_PUBLIC_* values it can
  // see written out literally in client code.
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  )
}
