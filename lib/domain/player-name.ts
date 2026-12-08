/** Display names are typed by the player when they join. Supabase sign-in
 *  knows only an email address, and that is not something to print on a
 *  ballot everyone in the group can read. */

export const MAX_NAME_LENGTH = 24

/** Trimmed, inner whitespace collapsed, and non-empty — an unlabelled entry
 *  on a ballot is unvotable. Null when the input cannot be a name. */
export function normalizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim()
  if (name.length === 0 || [...name].length > MAX_NAME_LENGTH) return null
  return name
}

export function isAdminRole(role: unknown): boolean {
  return role === 'admin'
}
