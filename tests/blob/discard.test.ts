import { describe, it, expect, vi, beforeEach } from 'vitest'

const remove = vi.fn()
vi.mock('../../lib/supabase/admin', () => ({ mediaBucket: () => ({ remove }) }))

const del = remove
import { mayDeleteSharedMedia, discardMedia } from '../../lib/blob/discard'

describe('mayDeleteSharedMedia', () => {
  it('allows only the production deployment', () => {
    expect(mayDeleteSharedMedia('production')).toBe(true)
  })

  // Every one of these is a deployment holding rows that point at production's
  // media, because there is one Storage bucket behind every database the app
  // can run against, and submission paths are predictable.
  it('refuses every other environment', () => {
    for (const env of ['preview', 'development', 'PRODUCTION', 'prod', '', undefined]) {
      expect(mayDeleteSharedMedia(env), `should refuse ${JSON.stringify(env)}`).toBe(false)
    }
  })
})

describe('discardMedia', () => {
  beforeEach(() => {
    del.mockReset()
    delete process.env.VERCEL_ENV
  })

  it('deletes in production and reports it', async () => {
    process.env.VERCEL_ENV = 'production'
    del.mockResolvedValue({ data: [], error: null })

    await expect(discardMedia('submissions/1/bob/clip.mp4')).resolves.toBe(true)
    expect(del).toHaveBeenCalledWith(['submissions/1/bob/clip.mp4'])
  })

  // The assertion that matters: not merely that it returns false, but that it
  // never reaches the store at all.
  it('does not touch the store outside production', async () => {
    for (const env of ['preview', 'development']) {
      process.env.VERCEL_ENV = env
      await expect(discardMedia('submissions/1/bob/clip.mp4')).resolves.toBe(false)
    }
    expect(del).not.toHaveBeenCalled()
  })

  it('does not touch the store when the env is unset, as it is locally', async () => {
    await expect(discardMedia('submissions/1/bob/clip.mp4')).resolves.toBe(false)
    expect(del).not.toHaveBeenCalled()
  })

  // Cleanup runs after the operation it is cleaning up after has committed.
  // Reporting a storage failure as a failure of that operation would tell a
  // player their submission did not save when it did.
  it('swallows a storage failure and reports nothing was deleted', async () => {
    process.env.VERCEL_ENV = 'production'
    del.mockRejectedValue(new Error('storage unreachable'))

    await expect(discardMedia('submissions/1/bob/clip.mp4')).resolves.toBe(false)
  })

  it('reports nothing deleted when Storage answers with an error', async () => {
    process.env.VERCEL_ENV = 'production'
    del.mockResolvedValue({ data: null, error: new Error('nope') })

    await expect(discardMedia('submissions/1/bob/clip.mp4')).resolves.toBe(false)
  })
})
