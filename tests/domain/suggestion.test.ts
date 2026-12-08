import { describe, it, expect } from 'vitest'
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  canReplaceObjective,
  validateSuggestion,
} from '../../lib/domain/suggestion'

describe('validateSuggestion', () => {
  it('accepts a name, optional details and a tier, tidying the whitespace', () => {
    expect(validateSuggestion({ title: '  Jump   into a bush ', tier: 'unhinged' })).toEqual({
      ok: true,
      value: { title: 'Jump into a bush', description: '', tier: 'unhinged' },
    })
  })

  it('needs a name', () => {
    expect(validateSuggestion({ title: '   ', tier: 'easy' }).ok).toBe(false)
  })

  it('needs a real tier', () => {
    expect(validateSuggestion({ title: 'x', tier: 'medium' }).ok).toBe(false)
    expect(validateSuggestion({ title: 'x' }).ok).toBe(false)
  })

  it('caps the name and the details', () => {
    expect(validateSuggestion({ title: 'x'.repeat(MAX_TITLE_LENGTH + 1), tier: 'easy' }).ok).toBe(false)
    expect(
      validateSuggestion({ title: 'x', description: 'y'.repeat(MAX_DESCRIPTION_LENGTH + 1), tier: 'easy' }).ok,
    ).toBe(false)
  })
})

describe('canReplaceObjective', () => {
  const now = new Date('2026-12-08T12:00:00Z')
  const later = new Date('2026-12-15T12:00:00Z')
  const earlier = new Date('2026-12-01T12:00:00Z')

  it('allows an untouched slot in a week that has not closed', () => {
    expect(canReplaceObjective(0, later, now)).toBe(true)
  })

  it('refuses a slot someone has already posted proof for', () => {
    expect(canReplaceObjective(1, later, now)).toBe(false)
  })

  it('refuses a week that has already closed', () => {
    expect(canReplaceObjective(0, earlier, now)).toBe(false)
  })
})
