/** The private Storage bucket recordings live in. Not `proofs`: that one
 *  belongs to Challengr, which shares this Supabase project.
 *
 *  Its own settings are the backstop for what a signed upload URL cannot
 *  limit: a 25MB file cap and image/video MIME types only (docs/STACK.md). */
export const MEDIA_BUCKET = 'brat-submissions'
