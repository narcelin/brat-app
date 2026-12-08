import { describe, it, expect } from 'vitest'
import { MAX_NAME_LENGTH, isAdminRole, normalizeDisplayName } from '../../lib/domain/player-name'

describe('normalizeDisplayName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeDisplayName('  Mikey   B  ')).toBe('Mikey B')
  })

  it('refuses an empty name, so nobody is unlabelled on a ballot', () => {
    expect(normalizeDisplayName('   ')).toBeNull()
    expect(normalizeDisplayName('')).toBeNull()
  })

  it('refuses anything that is not a string', () => {
    expect(normalizeDisplayName(undefined)).toBeNull()
    expect(normalizeDisplayName(42)).toBeNull()
  })

  it('caps the length, counting emoji as one character each', () => {
    expect(normalizeDisplayName('x'.repeat(MAX_NAME_LENGTH))).toBe('x'.repeat(MAX_NAME_LENGTH))
    expect(normalizeDisplayName('x'.repeat(MAX_NAME_LENGTH + 1))).toBeNull()
    expect(normalizeDisplayName('🔥'.repeat(MAX_NAME_LENGTH))).not.toBeNull()
  })
})

describe('isAdminRole', () => {
  it('admits only the exact admin role', () => {
    expect(isAdminRole('admin')).toBe(true)
    expect(isAdminRole('Admin')).toBe(false)
    expect(isAdminRole(null)).toBe(false)
    expect(isAdminRole(undefined)).toBe(false)
  })
})
