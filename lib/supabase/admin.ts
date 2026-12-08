import { createClient } from '@supabase/supabase-js'
import { supabaseUrl } from './env'

import { MEDIA_BUCKET } from './bucket'

export { MEDIA_BUCKET }

let client: ReturnType<typeof createClient> | null = null

/** Server-only client holding the secret key. It bypasses every storage
 *  policy, which is the point: the bucket has none, so only this server can
 *  read or write it, and only after the app's own rules have said yes.
 *
 *  Never import this from a client component. Lazy for the same reason as
 *  lib/db/client.ts — importing it must not require the env to exist. */
export function supabaseAdmin() {
  if (!client) {
    const key = process.env.SUPABASE_SECRET_KEY
    if (!key) throw new Error('SUPABASE_SECRET_KEY is not set. See docs/STACK.md.')
    client = createClient(supabaseUrl(), key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return client
}

export function mediaBucket() {
  return supabaseAdmin().storage.from(MEDIA_BUCKET)
}
