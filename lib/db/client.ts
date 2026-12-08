// File: lib/db/client.ts
import postgres from 'postgres'

type Sql = postgres.Sql

let client: Sql | null = null

/** Resolved on first query, not at import. Importing this module must never
 *  require a database to exist — otherwise any unit test that transitively
 *  imports it fails on a fresh clone or in CI, even when it touches no I/O.
 *
 *  In production DATABASE_URL is the Supabase *transaction* pooler (port 6543)
 *  logged in as the `brat_app` role. That role's default search_path is the
 *  `brat` schema, which is how every unqualified table name in this app lands
 *  in Brat's tables and never in the Challengr tables that share the project.
 *  See docs/STACK.md. */
function client_(): Sql {
  if (!client) {
    const url = process.env.DATABASE_URL
    if (!url) {
      throw new Error('DATABASE_URL is not set. See docs/STACK.md, "Getting them locally".')
    }
    client = postgres(url, {
      // The transaction pooler hands each statement to whichever server
      // connection is free, so a named prepared statement made on one would
      // be missing on the next.
      prepare: false,
      // A serverless function serves one request at a time; a big pool per
      // instance only multiplies connections against the pooler's limit.
      max: 3,
      idle_timeout: 20,
    })
  }
  return client
}

export const sql: Sql = new Proxy((() => {}) as unknown as Sql, {
  apply: (_t, _this, args) => (client_() as unknown as (...a: unknown[]) => unknown)(...args),
  get: (_t, prop) => (client_() as unknown as Record<string | symbol, unknown>)[prop],
})

/** Runs `fn` in one transaction: everything commits or nothing does. Use the
 *  `tx` it is handed for every statement — a query made with the module's
 *  `sql` would run on another connection, outside the transaction. */
export function transaction<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return client_().begin(fn) as Promise<T>
}
