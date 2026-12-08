/** Challenge suggestions from players. Pure rules; I/O is in
 *  lib/db/suggestions.ts. */
import type { Tier } from './tiers'

export const MAX_TITLE_LENGTH = 80
export const MAX_DESCRIPTION_LENGTH = 300
/** Enough to pitch a few ideas, not enough to flood the admin's queue. */
export const MAX_PENDING_PER_PLAYER = 5

const TIERS: readonly Tier[] = ['easy', 'hard', 'unhinged']

export type SuggestionInput =
  | { ok: true; value: { title: string; description: string; tier: Tier } }
  | { ok: false; error: string }

export function validateSuggestion(raw: {
  title?: unknown
  description?: unknown
  tier?: unknown
}): SuggestionInput {
  const title = typeof raw.title === 'string' ? raw.title.replace(/\s+/g, ' ').trim() : ''
  if (title.length === 0) return { ok: false, error: 'Give your challenge a name.' }
  if ([...title].length > MAX_TITLE_LENGTH) {
    return { ok: false, error: `Keep the name under ${MAX_TITLE_LENGTH} characters.` }
  }

  const description = typeof raw.description === 'string' ? raw.description.trim() : ''
  if ([...description].length > MAX_DESCRIPTION_LENGTH) {
    return { ok: false, error: `Keep the details under ${MAX_DESCRIPTION_LENGTH} characters.` }
  }

  if (typeof raw.tier !== 'string' || !TIERS.includes(raw.tier as Tier)) {
    return { ok: false, error: 'Pick how hard it is.' }
  }

  return { ok: true, value: { title, description, tier: raw.tier as Tier } }
}

/** Whether an approved suggestion may take over this objective's slot.
 *
 *  Only while nobody has posted proof for it, and only before the week has
 *  closed. Renaming an objective that has submissions would relabel proof
 *  people posted for something else — the reason the 2026-09-08 decision
 *  against an objective editor gave. */
export function canReplaceObjective(submissionCount: number, votingClosesAt: Date, now: Date): boolean {
  return submissionCount === 0 && votingClosesAt > now
}
