import { describe, it, expect } from 'vitest'
import {
  MAX_USERNAME_LENGTH,
  normalizeUsername,
  usernameFromEmail,
  usernameToEmail,
} from '../../lib/domain/username'

describe('normalizeUsername', () => {
  it('lower-cases and trims, so one person cannot hold two spellings', () => {
    expect(normalizeUsername('  Mikey_99 ')).toBe('mikey_99')
  })

  it('refuses spaces, punctuation and anything that would break the login address', () => {
    for (const bad of ['mi key', 'mikey!', 'a@b', 'mikey.b', 'ünï']) {
      expect(normalizeUsername(bad), bad).toBeNull()
    }
  })

  it('enforces the length limits', () => {
    expect(normalizeUsername('ab')).toBeNull()
    expect(normalizeUsername('abc')).toBe('abc')
    expect(normalizeUsername('a'.repeat(MAX_USERNAME_LENGTH))).not.toBeNull()
    expect(normalizeUsername('a'.repeat(MAX_USERNAME_LENGTH + 1))).toBeNull()
  })

  it('refuses non-strings', () => {
    expect(normalizeUsername(undefined)).toBeNull()
    expect(normalizeUsername(5)).toBeNull()
  })
})

describe('login address', () => {
  it('round-trips', () => {
    expect(usernameFromEmail(usernameToEmail('mikey'))).toBe('mikey')
  })

  it('does not claim a real email address as a username', () => {
    expect(usernameFromEmail('mikey@gmail.com')).toBeNull()
    expect(usernameFromEmail(null)).toBeNull()
  })
})
