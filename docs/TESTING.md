# Testing

Two suites, deliberately separated.

## Unit suite — `npm test`

Pure functions and route handlers with the database mocked. **Must pass with no
env files present at all**, on a fresh clone and in CI. Nothing here does I/O.

This is not a nicety: it is what lets `.github/workflows/ci.yml` run on every
push with no secrets configured. Give a unit test a real database dependency
and CI needs a connection string, so keep the I/O in the integration suite.

`vitest.config.ts` explicitly excludes `tests/integration/**`. Without that,
`npm test` would pick the integration files up and run them against whatever
`DATABASE_URL` happened to be exported in the shell, with no guard in front.

## Integration suite — `npm run test:integration`

Writes to a real database: it creates seasons, weeks, objectives, submissions
and votes. It runs only against a disposable local Postgres, never Supabase.

**This is not a style preference.** The suite once ran against the same
database as production and left the live week stuck `CLOSED`, which the admin
UI could not reopen.

### Provisioning the test database (once)

Needs Docker. Any Postgres 17 works; the suite only needs plain SQL and
`btree_gist`.

```bash
docker run -d --name brat-test -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:17
echo 'DATABASE_URL=postgres://postgres:test@localhost:54329/postgres' > .env.test.local
npm run db:apply:test
node --env-file=.env.test.local db/apply.mjs db/seed.sql
```

`db:apply:test` runs `db/schema.sql` followed by `db/test-branch.sql`; the
seed gives the suite a current week to work in. `.env.test.local` is
gitignored by `.env*`.

### The guard

`tests/integration/guard.ts` runs before any test file and aborts unless the
database contains a `test_branch_marker` row.

The check asks **the database** whether it is disposable, rather than trusting
an env file's name or a hostname pattern. A wrong `--env-file`, a stale `.env`,
or a command copied from the wrong place all fail closed, because only
`db/test-branch.sql` creates that table and it is never applied to production.

### The dev database uses the same trick, backwards

`npm run dev` can run against a local database too, marked by
`dev_branch_marker` from `db/dev-branch.sql`. The marker exists for a
different consumer and points the opposite way:

- This suite **refuses to run without** `test_branch_marker` — a guard against
  writing to production.
- `scripts/sweep-orphan-blobs.mjs` **refuses to run with** either marker — a
  guard against deleting from the media bucket, which every database shares.

### The media bucket is shared

There is one Supabase Storage bucket, used by production and by anything
running locally. Two consequences:

- Integration tests must never delete media. They don't — they only write
  rows — but a future test that cleans up "its" media could delete a real
  player's proof, because submission paths are predictable.
- `scripts/sweep-orphan-blobs.mjs` refuses to run against a test database, for
  the same reason: a diverged database would report production's media as
  unreferenced and delete it.

### Refreshing it

```bash
docker rm -f brat-test
```

then provision again. Re-applying the marker is required after any recreate —
without it the guard correctly refuses to run.
