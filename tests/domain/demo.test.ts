import { describe, it, expect } from 'vitest'
import { validateBallot } from '../../lib/domain/ballot'
import {
  DEMO_PLAYERS,
  demoProofSvg,
  escapeXml,
  isDemoId,
  planDemoEntries,
  planDemoVotes,
} from '../../lib/domain/demo'

const objectives = [
  { id: 1, tier: 'easy' as const },
  { id: 2, tier: 'hard' as const },
  { id: 3, tier: 'unhinged' as const },
]

describe('test players', () => {
  it('all carry the demo prefix, which is what scopes their removal', () => {
    for (const p of DEMO_PLAYERS) expect(isDemoId(p.id)).toBe(true)
  })

  it('never mistakes a real Supabase id for a test player', () => {
    expect(isDemoId('bd45d433-1ed2-42c9-9bdd-7ab94192c44e')).toBe(false)
  })
})

describe('planDemoEntries', () => {
  const entries = planDemoEntries(objectives)
  const count = (id: number) => entries.filter((e) => e.objectiveId === id).length

  it('covers every ballot shape: a lone entrant, a two-way race, a crowded field', () => {
    expect(count(1)).toBe(1)
    expect(count(2)).toBe(2)
    expect(count(3)).toBe(5)
  })

  it('never enters one player twice on an objective', () => {
    for (const o of objectives) {
      const ids = entries.filter((e) => e.objectiveId === o.id).map((e) => e.playerId)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})

describe('planDemoVotes', () => {
  const entries = planDemoEntries(objectives)
  const shaped = objectives.map((o) => ({
    id: o.id,
    entrantIds: [
      ...entries.filter((e) => e.objectiveId === o.id).map((e) => e.playerId),
      // A real player in the crowded field, so ballots must include them.
      ...(o.id === 3 ? ['real-user-uuid'] : []),
    ],
  }))

  it('casts only ballots the real vote route would accept', () => {
    for (let seed = 0; seed < 20; seed++) {
      let x = seed + 1
      const random = () => ((x = (x * 16807) % 2147483647) / 2147483647)
      for (const v of planDemoVotes(shaped, random)) {
        if (v.kind !== 'rank') continue
        const entrantIds = shaped.find((o) => o.id === v.objectiveId)!.entrantIds
        expect(validateBallot(v.ranking, entrantIds, v.voterId)).toEqual({ ok: true })
      }
    }
  })

  it('ratifies the lone entrant instead of ranking, and never lets them ratify themselves', () => {
    const votes = planDemoVotes(shaped).filter((v) => v.objectiveId === 1)
    expect(votes.every((v) => v.kind === 'ratify')).toBe(true)
    const lone = shaped[0].entrantIds[0]
    expect(votes.some((v) => v.voterId === lone)).toBe(false)
    expect(votes).toHaveLength(DEMO_PLAYERS.length - 1)
  })

  it('skips objectives nobody entered', () => {
    expect(planDemoVotes([{ id: 9, entrantIds: [] }])).toEqual([])
  })
})

describe('demoProofSvg', () => {
  it('escapes names and titles, so a title cannot break out of the markup', () => {
    const svg = demoProofSvg('<script>', 'Fish & "chips"', 'easy')
    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&lt;script&gt;')
    expect(svg).toContain('Fish &amp; &quot;chips&quot;')
  })

  it('escapes all five XML specials', () => {
    expect(escapeXml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&apos;')
  })
})
