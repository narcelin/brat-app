import { sql, transaction } from './client'
import { canReplaceObjective } from '../domain/suggestion'
import type { Tier } from '../domain/tiers'

export type SuggestionStatus = 'pending' | 'approved' | 'denied'

export interface Suggestion {
  id: number
  title: string
  description: string
  tier: Tier
  status: SuggestionStatus
  authorName: string
  createdAt: Date
  /** Week number it landed in, once approved. */
  weekNumber: number | null
}

interface SuggestionRow {
  id: number
  title: string
  description: string
  tier: Tier
  status: SuggestionStatus
  author_name: string
  created_at: Date
  week_number: number | null
}

function shape(r: SuggestionRow): Suggestion {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    tier: r.tier,
    status: r.status,
    authorName: r.author_name,
    createdAt: r.created_at,
    weekNumber: r.week_number,
  }
}

export async function countPending(userId: string): Promise<number> {
  const [row] = (await sql`
    SELECT count(*)::int AS n FROM suggestions WHERE user_id = ${userId} AND status = 'pending'
  `) as unknown as { n: number }[]
  return row.n
}

export async function createSuggestion(
  userId: string,
  s: { title: string; description: string; tier: Tier },
): Promise<void> {
  await sql`
    INSERT INTO suggestions (user_id, title, description, tier)
    VALUES (${userId}, ${s.title}, ${s.description}, ${s.tier})
  `
}

export async function listMySuggestions(userId: string): Promise<Suggestion[]> {
  const rows = (await sql`
    SELECT s.id, s.title, s.description, s.tier, s.status, s.created_at,
           u.display_name AS author_name, w.number AS week_number
    FROM suggestions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN objectives o ON o.id = s.objective_id
    LEFT JOIN weeks w ON w.id = o.week_id
    WHERE s.user_id = ${userId}
    ORDER BY s.created_at DESC
    LIMIT 50
  `) as unknown as SuggestionRow[]
  return rows.map(shape)
}

export async function listPendingSuggestions(): Promise<Suggestion[]> {
  const rows = (await sql`
    SELECT s.id, s.title, s.description, s.tier, s.status, s.created_at,
           u.display_name AS author_name, NULL::int AS week_number
    FROM suggestions s
    JOIN users u ON u.id = s.user_id
    WHERE s.status = 'pending'
    ORDER BY s.created_at
  `) as unknown as SuggestionRow[]
  return rows.map(shape)
}

export interface Slot {
  objectiveId: number
  weekNumber: number
  tier: Tier
  currentTitle: string
}

/** Every objective in the active season an approved suggestion could take
 *  over: nobody has posted for it and its week has not closed. */
export async function listReplaceableSlots(now: Date): Promise<Slot[]> {
  const rows = (await sql`
    SELECT o.id, o.title, o.tier, w.number, w.voting_closes_at,
           (SELECT count(*)::int FROM submissions s WHERE s.objective_id = o.id) AS submissions
    FROM objectives o
    JOIN weeks w ON w.id = o.week_id
    JOIN seasons se ON se.id = w.season_id AND se.is_active
    ORDER BY w.number, CASE o.tier WHEN 'easy' THEN 1 WHEN 'hard' THEN 2 ELSE 3 END
  `) as unknown as {
    id: number
    title: string
    tier: Tier
    number: number
    voting_closes_at: Date
    submissions: number
  }[]

  return rows
    .filter((r) => canReplaceObjective(r.submissions, r.voting_closes_at, now))
    .map((r) => ({ objectiveId: r.id, weekNumber: r.number, tier: r.tier, currentTitle: r.title }))
}

export type DecideResult = { ok: true } | { ok: false; error: string }

/** Puts a pending suggestion into a slot: the objective takes its name and
 *  details, and keeps its own tier and week. One transaction, with the
 *  suggestion and the objective locked, so two approvals cannot both land on
 *  one slot and a submission cannot sneak in between the check and the
 *  rename. */
export async function approveSuggestion(id: number, objectiveId: number, now: Date): Promise<DecideResult> {
  return transaction(async (tx): Promise<DecideResult> => {
    const [s] = (await tx`
      SELECT title, description FROM suggestions WHERE id = ${id} AND status = 'pending' FOR UPDATE
    `) as unknown as { title: string; description: string }[]
    if (!s) return { ok: false, error: 'That suggestion was already decided.' }

    const [slot] = (await tx`
      SELECT o.id, w.voting_closes_at,
             (SELECT count(*)::int FROM submissions x WHERE x.objective_id = o.id) AS submissions
      FROM objectives o
      JOIN weeks w ON w.id = o.week_id
      WHERE o.id = ${objectiveId}
      FOR UPDATE OF o
    `) as unknown as { id: number; voting_closes_at: Date; submissions: number }[]
    if (!slot || !canReplaceObjective(slot.submissions, slot.voting_closes_at, now)) {
      return { ok: false, error: 'That slot already has proof posted, or its week is over. Pick another.' }
    }

    await tx`
      UPDATE objectives SET title = ${s.title}, description = ${s.description}
      WHERE id = ${objectiveId}
    `
    await tx`
      UPDATE suggestions
      SET status = 'approved', objective_id = ${objectiveId}, decided_at = now()
      WHERE id = ${id}
    `
    return { ok: true }
  }).catch((err: { code?: string }) => {
    // objectives has UNIQUE (week_id, title).
    if (err?.code === '23505') {
      return { ok: false as const, error: 'That week already has a challenge with that name.' }
    }
    throw err
  })
}

export async function denySuggestion(id: number): Promise<DecideResult> {
  const rows = (await sql`
    UPDATE suggestions SET status = 'denied', decided_at = now()
    WHERE id = ${id} AND status = 'pending'
    RETURNING id
  `) as unknown as { id: number }[]
  return rows.length ? { ok: true } : { ok: false, error: 'That suggestion was already decided.' }
}
