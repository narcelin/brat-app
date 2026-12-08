/** The Supabase project URL and the publishable key. Both are safe in the
 *  browser — they are prefixed NEXT_PUBLIC_ so Next inlines them into the
 *  client bundle. What protects the data is that the browser never reaches the
 *  database: every query runs server-side as the `brat_app` role, and the Brat
 *  schema is not exposed through Supabase's Data API at all. */
export function supabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set. See docs/STACK.md.')
  return url
}

export function supabasePublishableKey(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set. See docs/STACK.md.')
  return key
}
