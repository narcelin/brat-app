import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '../../lib/db/client'
import {
  approveSuggestion,
  createSuggestion,
  denySuggestion,
  listPendingSuggestions,
  listReplaceableSlots,
} from '../../lib/db/suggestions'

// Writes to the database: guarded by tests/integration/guard.ts.
describe.skipIf(!process.env.DATABASE_URL)('suggestions (integration)', () => {
  const AUTHOR = 'itest_suggester'
  const POSTER = 'itest_poster'
  let freeSlot: number
  let takenSlot: number
  let originalTitles: { id: number; title: string; description: string }[] = []

  beforeAll(async () => {
    await sql`INSERT INTO users (id, display_name) VALUES (${AUTHOR}, 'Suggester'), (${POSTER}, 'Poster')
              ON CONFLICT (id) DO NOTHING`
    const slots = await listReplaceableSlots(new Date())
    expect(slots.length).toBeGreaterThan(1)
    freeSlot = slots[0].objectiveId
    takenSlot = slots[1].objectiveId
    originalTitles = (await sql`
      SELECT id, title, description FROM objectives WHERE id IN (${freeSlot}, ${takenSlot})
    `) as unknown as typeof originalTitles
    await sql`
      INSERT INTO submissions (objective_id, user_id, media_url, media_pathname, media_type)
      VALUES (${takenSlot}, ${POSTER}, 'x', 'submissions/itest/poster', 'photo')
    `
  })

  afterAll(async () => {
    for (const o of originalTitles) {
      await sql`UPDATE objectives SET title = ${o.title}, description = ${o.description} WHERE id = ${o.id}`
    }
    await sql`DELETE FROM users WHERE id IN (${AUTHOR}, ${POSTER})`
  })

  it('stops offering a slot once someone has posted for it', async () => {
    const slots = await listReplaceableSlots(new Date())
    expect(slots.some((s) => s.objectiveId === takenSlot)).toBe(false)
    expect(slots.some((s) => s.objectiveId === freeSlot)).toBe(true)
  })

  it('approves into a free slot, renaming that objective', async () => {
    await createSuggestion(AUTHOR, { title: 'Jump into a bush', description: 'All the way in.', tier: 'unhinged' })
    const [s] = (await listPendingSuggestions()).filter((p) => p.title === 'Jump into a bush')

    expect(await approveSuggestion(s.id, freeSlot, new Date())).toEqual({ ok: true })
    const [o] = (await sql`SELECT title FROM objectives WHERE id = ${freeSlot}`) as unknown as { title: string }[]
    expect(o.title).toBe('Jump into a bush')

    // Decided once only.
    expect((await approveSuggestion(s.id, freeSlot, new Date())).ok).toBe(false)
  })

  it('refuses a slot with proof posted, leaving the suggestion pending', async () => {
    await createSuggestion(AUTHOR, { title: 'Lick a battery', description: '', tier: 'hard' })
    const [s] = (await listPendingSuggestions()).filter((p) => p.title === 'Lick a battery')

    expect((await approveSuggestion(s.id, takenSlot, new Date())).ok).toBe(false)
    expect((await listPendingSuggestions()).some((p) => p.id === s.id)).toBe(true)

    expect(await denySuggestion(s.id)).toEqual({ ok: true })
    expect((await listPendingSuggestions()).some((p) => p.id === s.id)).toBe(false)
  })
})
