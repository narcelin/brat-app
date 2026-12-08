# Stack and deployment

What this app is built on, who owns which piece, and how it gets to
https://brats.anico.dev. Current as of 2026-12-08, when the app moved from
Clerk + Neon + Vercel Blob to Supabase.

Companion docs: [RULES.md](RULES.md) (game rules), [ROADMAP.md](ROADMAP.md)
(what is built and what is next), [TESTING.md](TESTING.md) (the two test
suites), [ISSUES.md](ISSUES.md) (open defects).

## The short version

Two services:

| Service | Owns |
|---|---|
| **Vercel** | Hosting, build, functions, CDN, the domain |
| **Supabase** | Accounts and sign-in (Auth), every row the game is made of (Postgres), the recordings (Storage) |

**Supabase is shared with Challengr.** The free plan allows two projects and
both were taken (grocery-tracker, challengr), so Brat lives inside the
`challengr` project (`mfegccfbeqxpolqvggqa`), walled off:

| | Brat | Challengr |
|---|---|---|
| Tables | `brat` schema | `public` schema |
| Database login | `brat_app` role — no grants on `public` | `postgres` / Data API roles |
| Media bucket | `brat-submissions` | `proofs`, `avatars` |
| Accounts | **Shared.** One `auth.users` table, so one email is one account in both apps | |

Shared accounts are deliberate (Brat is Challengr's prequel), but they mean
Auth settings — Site URL, redirect URLs, email templates, SMTP — are shared
too. Keep email templates app-neutral.

Being admitted to Brat is still Brat's own business: an account is not a
player. A row in `brat.users` is, and only redeeming an invite creates one
(`lib/auth/current-player.ts`). A Challengr user who signs in here lands on the
invite gate like anyone else.

## Application stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16.3.4, App Router | `next.config.ts` is near-empty by design |
| UI | React 19.2.8, Server Components by default | Client components only where the camera, timers or forms need them |
| Language | TypeScript 5 | No path aliases — imports are relative |
| Styling | Plain CSS in `app/globals.css` | No Tailwind, no CSS-in-JS, no component library |
| Data access | `postgres` (postgres.js) + tagged-template SQL | **No ORM, no Data API.** Queries live in `lib/db/*.ts` and run server-side only |
| Auth | `@supabase/ssr` + `@supabase/supabase-js` | Email one-time code. `proxy.ts` refreshes the session cookie on every request |
| Media storage | Supabase Storage, private bucket | Client-direct upload to a signed URL, see below |
| Tests | Vitest 4 | Two suites, see [TESTING.md](TESTING.md) |
| PWA | Hand-written `public/sw.js` + `public/manifest.webmanifest` | Installable only; caches static assets and nothing else |
| Icons/brand | `brand/build-logo.mjs` renders SVG → PNG with `sharp` | Build-time only, run by hand |

### Directory map

```
app/            Routes. Pages are Server Components; /api/* are route handlers
app/auth/       /auth/confirm — where the link in a sign-in email lands
components/     Client components (sign-in, capture, trim, ballot, admin controls)
lib/domain/     Pure functions — scoring, ballots, week state, trim rules, names.
                No I/O, no imports from lib/db. This is where the game rules live
lib/db/         Every SQL query in the app
lib/auth/       Session → player resolution and the admin check
lib/supabase/   The three Supabase clients: server (session), browser, admin (secret key)
lib/blob/       discardMedia — the one place media is deleted
lib/media/      Recorder, trim range, playback clamp, save-to-camera-roll
db/             schema.sql (idempotent), seed.sql, supabase-setup.sql, migrations/, apply.mjs
tests/          Mirrors lib/ plus tests/integration/ (real database)
```

The `lib/domain` ↔ `lib/db` split is deliberate: anything that decides the
outcome of the game is a pure function with unit tests.

## Sign-in

1. `components/SignIn.tsx` asks for an email and calls `signInWithOtp`.
   An unknown email gets an account; that admits nobody (see above).
2. The email carries a 6-digit code **and** a link. On a phone the player
   types the code — a link opens in the browser rather than the installed app,
   which would put the session in the wrong place. The link goes to
   `/auth/confirm`, for laptops.
3. Pages and routes read the session through `currentIdentity()`, which uses
   `getClaims()` — the token's signature is checked, so a forged cookie is
   worthless. Cached per request.
4. New players pick their display name on `/join`, alongside the invite code.

### Making someone an admin

Admin is `app_metadata.role = 'admin'` on the Auth user. Only the server (or
SQL) can write `app_metadata`; a user can edit their own `user_metadata`, which
is why it is not used. In the Supabase SQL editor:

```sql
UPDATE auth.users
SET raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
WHERE email = 'someone@example.com';
```

The token carries the old value until it refreshes, so the new admin signs out
and back in. An admin with no player row can join on `/join` without a code —
that is how the first admin gets in on a fresh database, since inviting
someone needs a player row.

## How a submission actually flows

1. `components/Capture.tsx` records with `MediaRecorder` in the browser.
2. `components/Trimmer.tsx` picks in/out points. **The file is never cut** —
   `trim_start` / `trim_end` are stored as metadata and applied on playback.
3. `components/SubmitFlow.tsx` asks `POST /api/submissions/upload` for a
   signed upload URL. That route re-checks every submission rule and **chooses
   the key itself**: `submissions/{objectiveId}/{playerId}/proof-{random}.{ext}`.
   It exists because a Vercel function request body caps out around 4.5MB, well
   under a 60s clip — so the bytes go **browser → Storage directly**.
4. The browser uploads with `uploadToSignedUrl`, then posts the path to
   `POST /api/submissions`, which reads the stored file's real size and type
   (`info()`), re-validates, and writes the row.
5. Playback goes through `GET /api/media/[...pathname]`, which re-checks
   `canViewSubmission`, mints a 60-second signed URL, and streams the bytes
   back with Range support (iOS Safari will not play video without it). The
   signed URL never reaches the browser.

The bucket itself caps files at 25MB and accepts only `image/*` and
`video/*` — a signed upload URL cannot limit either, so the bucket does.

## Database

Supabase Postgres, reached over the **transaction pooler** (port 6543) as the
`brat_app` role. `prepare: false` in `lib/db/client.ts`, because the pooler
hands each statement to whichever server connection is free.

`brat_app`'s default `search_path` is `brat, extensions`. That one setting is
how every unqualified table name in the app, `schema.sql` and `seed.sql`
lands in Brat's schema. It owns the schema and its tables, and has no grants on
`public`, so it cannot touch Challengr's data.

- `db/supabase-setup.sql` — the one-time setup: extension, role, schema,
  bucket. Already applied 2026-12-08. Needs `postgres`, not `brat_app`.
- `db/schema.sql` is the current shape and is written to be re-runnable.
- `db/migrations/NNN-*.sql` are the historical steps from the Neon era, kept
  for the record. `schema.sql` already includes all of them.
- `node db/apply.mjs <files…>` applies files, each in one transaction.
- Several rules are enforced *by the database*, not by application code — one
  active season, no overlapping weeks (`weeks_no_overlap`, DEFERRABLE),
  ordered week timestamps.

RLS is not enabled on the `brat` tables. It does not need to be: the schema is
not exposed through the Data API, and the only login that can reach it is
`brat_app`, used server-side. If the schema is ever exposed, enable RLS first.

### Applying schema to production

```bash
node --env-file=.env.production.local db/apply.mjs db/schema.sql
```

with `DATABASE_URL` as `brat_app`. Never apply `db/dev-branch.sql` or
`db/test-branch.sql` there: they mark a database disposable.

## Environment variables

| Variable | Secret? | Read by |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | No | Every Supabase client |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | No | Sign-in (browser and server) |
| `SUPABASE_SECRET_KEY` | **Yes** | `lib/supabase/admin.ts` — Storage only |
| `DATABASE_URL` | **Yes** | `lib/db/client.ts`, `db/apply.mjs`, the sweep script, integration tests |

`.env.example` has the two public values filled in and says where to find the
two secrets. `VERCEL_ENV` is also read, by `lib/blob/discard.ts`.

Set them in Vercel for **Production only**. Previews used to get their own Neon
branch; there is no free equivalent on Supabase, so a preview given these
values would run against the real season. Without them a preview builds and
shows a sign-in page that cannot sign in, which is the safe failure.

### Getting them locally

```bash
vercel env pull .env.local          # if they are in Vercel
# or copy .env.example to .env.local and fill in the two secrets
```

For a local database instead of production, put a one-line
`.env.development.local` with `DATABASE_URL` pointing at a local Postgres
(Next loads it ahead of `.env.local`), then:

```bash
docker run -d --name brat-dev -e POSTGRES_PASSWORD=dev -p 54328:5432 postgres:17
echo 'DATABASE_URL=postgres://postgres:dev@localhost:54328/postgres' > .env.development.local
npm run db:apply
```

Sign-in and Storage still talk to the real Supabase project — they are not
copied locally — so a local account is a real account, and it has no player
row in the local database until you join there.

## Supabase dashboard settings

Settings with no SQL or code equivalent, in the shared project:

- **Authentication → URL Configuration → Redirect URLs** must include
  `https://brats.anico.dev/**` and `http://localhost:3000/**`, or the link in
  the sign-in email is refused.
- **Authentication → Emails → SMTP** must be a real provider (Resend, Brevo,
  etc.). Supabase's built-in sender allows only a couple of emails an hour,
  which a group signing up on one evening blows straight through.
- **Authentication → Emails → Templates**: the *Magic Link* and *Confirm
  signup* templates must include `{{ .Token }}`, or players get a link but no
  code.

## Deployment

| | |
|---|---|
| Vercel project | `brat-app`, team `narcelins-projects` |
| Repository | https://github.com/narcelin/brat-app |
| Production URL | https://brats.anico.dev (also `brat-app.vercel.app`) |
| Node | 24.x |
| Build | `next build` |

Push to `main` deploys production; any other branch gets a preview (without
env, see above).

### CI

`.github/workflows/ci.yml` runs on every push and pull request: `npm ci`, then
`npm run typecheck`, then `npm test`. It needs **no secrets**, because the
unit suite is built to pass with no env files and no database. Keep it that
way.

`ServiceWorker.tsx` plus the `brat-vNN` cache name in `public/sw.js` mean a
new deploy is picked up without anyone force-refreshing — **bump that cache
version whenever `sw.js` changes**.

## Known infrastructure gaps

1. **Previews have no database.** See Environment variables. A second schema
   and role (`brat_preview`) in the same project would give them one.
2. **The free project pauses after a week with no activity.** Between seasons
   the site will stop working until the project is resumed in the dashboard.
3. **The media bucket is shared by every database.** Guarded in code —
   `lib/blob/discard.ts` deletes only when `VERCEL_ENV` is `production` — but
   the guard covers the app, not a script or a console pointed at the wrong
   place.
4. **Blob orphans.** `scripts/sweep-orphan-blobs.mjs` reclaims them, run by
   hand against production only.
5. **Leftovers from the old stack.** The Clerk and Neon Vercel integrations,
   their env vars, and the Vercel Blob store hold the pre-December data. The
   app no longer reads any of it; remove them once the Supabase version is
   live.
