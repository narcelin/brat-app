#!/usr/bin/env node
// Applies one or more SQL files to the database at DATABASE_URL, statement by
// statement, with each FILE wrapped in its own transaction (BEGIN ... COMMIT,
// or ROLLBACK on the first failing statement), using postgres.js's
// `sql.begin`, which holds one connection for the whole file.
//
// Against Supabase, connect as the `brat_app` role: its search_path is the
// `brat` schema, which is where every unqualified name in these files lands.
//
// Usage: node --env-file=.env.development.local db/apply.mjs db/schema.sql db/seed.sql

import { readFileSync } from 'node:fs'
import postgres from 'postgres'

function fail(message) {
  console.error(`db/apply.mjs: ${message}`)
  process.exit(1)
}

const files = process.argv.slice(2)
if (files.length === 0) {
  fail('no SQL file paths given. Usage: node db/apply.mjs <file.sql> [more.sql ...]')
}

if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL is not set. See docs/STACK.md, "Getting them locally".')
}

// Splitting on ";\n" is fragile: it would mis-split a semicolon that appears
// inside a string literal, or inside a DO $$ ... $$ block that itself
// contains semicolons. The current schema/seed files contain neither, but to
// avoid silently corrupting a future file that does, refuse to run on any
// input containing a dollar-quoted block rather than guess how to split it.
function splitStatements(text, file) {
  if (text.includes('$$')) {
    fail(
      `${file} contains "$$" (a dollar-quoted block, e.g. DO $$ ... $$). ` +
        'This script splits statements on ";\\n" and cannot safely split ' +
        'dollar-quoted blocks without risking corruption. Extend ' +
        'splitStatements() to handle dollar-quoting before applying this file.'
    )
  }

  return text
    .split(';\n')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)
}

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, onnotice: () => {} })

let failureMessage = null

try {
  for (const file of files) {
    let text
    try {
      text = readFileSync(file, 'utf8')
    } catch (err) {
      failureMessage = `could not read ${file}: ${err.message}`
      break
    }

    const statements = splitStatements(text, file)

    let appliedCount = 0
    try {
      await sql.begin(async (tx) => {
        for (const statement of statements) {
          await tx.unsafe(statement)
          appliedCount += 1
        }
      })
    } catch (err) {
      // Statement text is never printed - it may contain data (e.g. seed
      // rows) - only the file and the 1-based index of the statement that
      // failed within it. sql.begin has already rolled the file back.
      failureMessage =
        `${file}: statement ${appliedCount + 1} of ${statements.length} failed, ` +
        `rolled back the whole file. Error: ${err.message}`
      break
    }

    console.log(`applied ${file}: ${statements.length} statement(s)`)
  }
} finally {
  await sql.end()
}

if (failureMessage) {
  fail(failureMessage)
}
