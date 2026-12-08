# Brat Olympics

[![CI](https://github.com/narcelin/brat-app/actions/workflows/ci.yml/badge.svg)](https://github.com/narcelin/brat-app/actions/workflows/ci.yml)

A weekly game for a group chat: three objectives drop, you record proof in the
app, everyone ranks everyone else, the leaderboard updates.

Live at https://brats.anico.dev — invite-only.

Built on Next.js, hosted on Vercel, with Supabase for sign-in, the database
and video storage.

```bash
npm install
cp .env.example .env.local   # then fill in the two secrets
npm run dev
```

To develop against a local database instead of the real one, see
[docs/STACK.md](docs/STACK.md#getting-them-locally).

## Docs

| | |
|---|---|
| [docs/STACK.md](docs/STACK.md) | The stack, the services, and how deployment works. **Start here.** |
| [docs/RULES.md](docs/RULES.md) | How a week works, how points are scored, what's allowed |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is shipped, what is next, and what is deliberately not being built |
| [docs/TESTING.md](docs/TESTING.md) | The two test suites and why the integration one needs its own database branch |
| [docs/ISSUES.md](docs/ISSUES.md) | Open defects, and the write-ups of fixed ones |

## Commands

| | |
|---|---|
| `npm run dev` | Local dev server |
| `npm test` | Unit suite — pure functions and route handlers, no database |
| `npm run typecheck` | `tsc --noEmit`. Runs in CI alongside the unit suite |
| `npm run test:integration` | Integration suite — requires a disposable local Postgres |
| `npm run db:apply` | Apply schema, seed and the dev marker to the local dev database |
| `git push` | Deploy — `main` goes to production |
