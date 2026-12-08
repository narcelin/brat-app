/** Deletes submission files in Supabase Storage that no database row
 *  references.
 *
 *  Every upload lands on a fresh key, and deletes outside production are
 *  refused (lib/blob/discard.ts), so a failed cleanup or a dev/preview reset
 *  can leave a file nobody can reach. This reclaims those. Safe to re-run.
 *
 *  DRY RUN BY DEFAULT. Pass --delete to actually remove anything.
 *
 *  Run it against PRODUCTION — it is the only database allowed to decide what
 *  is unreferenced, and the guard below enforces that:
 *
 *    vercel env pull .env.production.local --environment=production
 *    node --env-file=.env.production.local scripts/sweep-orphan-blobs.mjs
 *    node --env-file=.env.production.local scripts/sweep-orphan-blobs.mjs --delete
 *
 *  Needs DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 *
 *  Two deliberate safety properties:
 *
 *  1. Only keys under `submissions/` are ever considered. Avatars and
 *     anything else in the bucket are not listed and cannot be deleted.
 *  2. The referenced set is read from the database FIRST and must be
 *     non-empty before any delete runs. A failed or empty query would
 *     otherwise make every blob look orphaned and wipe the store.
 *  3. It refuses to run against any branch marked disposable — test or dev.
 *     There is one bucket shared by every database, so a database whose
 *     rows have diverged would mark production's media as orphaned.
 */
import { createClient } from '@supabase/supabase-js'
import postgres from 'postgres'

const BUCKET = 'brat-submissions' // lib/supabase/bucket.ts
const PREFIX = 'submissions'
const apply = process.argv.includes('--delete')

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 })
const bucket = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
}).storage.from(BUCKET)

// The bucket is shared: there is one, and every database's rows point into
// it. Sweeping against a disposable database would compute the orphan set
// from a database whose rows have diverged — deleting media that production
// still references and can never get back. Only the real database may decide
// what is unreferenced.
//
// Both markers are checked, not just the test one. The dev database is the
// more dangerous of the two here: it is seeded, so it references no
// production media at all. The names are unqualified so the role's
// search_path decides, the same schema the app itself reads.
const marker = await sql`
  SELECT to_regclass('test_branch_marker') AS test,
         to_regclass('dev_branch_marker')  AS dev
`
const disposable = marker[0].test ? 'test' : marker[0].dev ? 'dev' : null
if (disposable) {
  console.error(
    `Refusing to continue: DATABASE_URL points at the ${disposable} branch.\n` +
    'There is only one bucket, shared by every database, so sweeping from a\n' +
    'disposable database would delete media production still references. Re-run\n' +
    'with the production env file.',
  )
  process.exit(1)
}

// Referenced set first, deliberately. See safety note 2 above.
const rows = await sql`SELECT media_pathname FROM submissions WHERE media_pathname IS NOT NULL`
const referenced = new Set(rows.map((r) => r.media_pathname))

console.log(`referenced by the database: ${referenced.size}`)

if (referenced.size === 0) {
  console.error(
    'Refusing to continue: no submission references any blob. That is either an\n' +
    'empty database or a broken query, and in both cases every blob would look\n' +
    'orphaned. Check the database before re-running.',
  )
  process.exit(1)
}

/** Paginated, since a season holds more than one page. Storage lists one folder level at a time: an entry with no id is a
 *  folder, so walk into it. */
async function listFiles(prefix) {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(prefix, { limit: 1000, offset })
    if (error) throw error
    for (const entry of data) {
      const path = `${prefix}/${entry.name}`
      if (entry.id === null) out.push(...(await listFiles(path)))
      else out.push({ pathname: path, size: entry.metadata?.size ?? 0, uploadedAt: entry.created_at })
    }
    if (data.length < 1000) return out
  }
}

const blobs = await listFiles(PREFIX)

console.log(`blobs under ${PREFIX}: ${blobs.length}`)

const orphans = blobs.filter((b) => !referenced.has(b.pathname))
const bytes = orphans.reduce((sum, b) => sum + b.size, 0)

if (orphans.length === 0) {
  console.log('\nNothing to sweep — every blob is referenced.')
  process.exit(0)
}

console.log(`\norphans: ${orphans.length}  (${(bytes / 1024 / 1024).toFixed(1)} MB)\n`)
for (const b of orphans) {
  console.log(`  ${b.pathname}  ${(b.size / 1024 / 1024).toFixed(2)} MB  ${b.uploadedAt}`)
}

if (!apply) {
  console.log('\nDRY RUN — nothing deleted. Re-run with --delete to remove these.')
  process.exit(0)
}

for (const b of orphans) {
  const { error } = await bucket.remove([b.pathname])
  if (error) throw error
  console.log(`deleted ${b.pathname}`)
}
await sql.end()
console.log(`\nDone. Reclaimed ${(bytes / 1024 / 1024).toFixed(1)} MB.`)
