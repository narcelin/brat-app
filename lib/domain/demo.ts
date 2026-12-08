/** Test players: fake friends with placeholder proof, for rehearsing a week
 *  without real people. Pure — the admin route does the I/O.
 *
 *  Every test player's id starts with DEMO_PREFIX. That prefix is the whole
 *  safety story for "remove test players": the delete is scoped to it, so it
 *  can never touch a real account (real ids are Supabase UUIDs, which never
 *  contain an underscore). */
import { MAX_PLACES, isRatifyObjective, placesAwarded } from './ballot'
import type { Tier } from './tiers'

export const DEMO_PREFIX = 'demo_'

export interface DemoPlayer {
  id: string
  name: string
  avatarSeed: number
}

export const DEMO_PLAYERS: DemoPlayer[] = [
  { id: 'demo_ava', name: 'Ava (test)', avatarSeed: 1_204_331 },
  { id: 'demo_ben', name: 'Ben (test)', avatarSeed: 88_402_117 },
  { id: 'demo_cleo', name: 'Cleo (test)', avatarSeed: 530_009_871 },
  { id: 'demo_dev', name: 'Dev (test)', avatarSeed: 1_077_654_002 },
  { id: 'demo_eli', name: 'Eli (test)', avatarSeed: 1_499_200_311 },
  { id: 'demo_fran', name: 'Fran (test)', avatarSeed: 2_030_118_744 },
]

export function isDemoId(id: string): boolean {
  return id.startsWith(DEMO_PREFIX)
}

/** How many test players enter each tier. Chosen so one week covers every
 *  ballot shape the game has: a lone entrant (the yes/no ratify vote), a
 *  two-way race, and a crowded field with all three medals contested. */
export const DEMO_ENTRANTS_PER_TIER: Record<Tier, number> = {
  easy: 1,
  hard: 2,
  unhinged: 5,
}

const DEMO_OFFSET: Record<Tier, number> = { easy: 0, hard: 3, unhinged: 1 }

export interface DemoEntry {
  objectiveId: number
  playerId: string
}

export function planDemoEntries(objectives: { id: number; tier: Tier }[]): DemoEntry[] {
  const entries: DemoEntry[] = []
  for (const objective of objectives) {
    const count = Math.min(DEMO_ENTRANTS_PER_TIER[objective.tier], DEMO_PLAYERS.length)
    // Rotate who enters so each tier has a different crowd.
    const offset = DEMO_OFFSET[objective.tier]
    for (let i = 0; i < count; i++) {
      entries.push({
        objectiveId: objective.id,
        playerId: DEMO_PLAYERS[(i + offset) % DEMO_PLAYERS.length].id,
      })
    }
  }
  return entries
}

export type DemoVote =
  | { kind: 'rank'; objectiveId: number; voterId: string; ranking: string[] }
  | { kind: 'ratify'; objectiveId: number; voterId: string; approved: boolean }

/** A legal ballot from every test player on every objective that has
 *  entrants. Rankings are a shuffle of the entrants the voter may rank, cut
 *  to exactly the length validateBallot expects, so every one would pass the
 *  real vote route. Ratify votes are mostly yes, so the lone entrant usually
 *  takes 1st. */
export function planDemoVotes(
  objectives: { id: number; entrantIds: string[] }[],
  random: () => number = Math.random,
): DemoVote[] {
  const votes: DemoVote[] = []
  for (const objective of objectives) {
    const entrants = objective.entrantIds
    if (entrants.length === 0) continue

    for (const voter of DEMO_PLAYERS) {
      if (isRatifyObjective(entrants.length)) {
        // Nobody ratifies their own entry, same as nobody ranks themselves.
        if (entrants[0] === voter.id) continue
        votes.push({ kind: 'ratify', objectiveId: objective.id, voterId: voter.id, approved: random() < 0.8 })
        continue
      }

      const rankable = entrants.filter((id) => id !== voter.id)
      const expected = Math.min(placesAwarded(entrants.length), rankable.length, MAX_PLACES)
      if (expected === 0) continue
      votes.push({
        kind: 'rank',
        objectiveId: objective.id,
        voterId: voter.id,
        ranking: shuffle(rankable, random).slice(0, expected),
      })
    }
  }
  return votes
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const TIER_COLOUR: Record<Tier, string> = { easy: '#8ACE00', hard: '#1f6feb', unhinged: '#7a0016' }

/** A placeholder "photo" for a test entry: a card with the player and the
 *  objective on it, so a ballot full of them is still readable. SVG because
 *  it is text, needs no image library on the server, and the bucket accepts
 *  image/*. Served through an <img>, where SVG cannot run script. */
export function demoProofSvg(playerName: string, objectiveTitle: string, tier: Tier): string {
  const colour = TIER_COLOUR[tier]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960">
<rect width="720" height="960" fill="${colour}"/>
<rect x="40" y="40" width="640" height="880" rx="36" fill="#fff" opacity=".92"/>
<text x="360" y="200" font-family="system-ui, sans-serif" font-size="44" font-weight="700" text-anchor="middle" fill="#111">TEST PROOF</text>
<text x="360" y="460" font-family="system-ui, sans-serif" font-size="64" font-weight="800" text-anchor="middle" fill="#111">${escapeXml(playerName)}</text>
<text x="360" y="560" font-family="system-ui, sans-serif" font-size="34" text-anchor="middle" fill="#333">${escapeXml(objectiveTitle)}</text>
<text x="360" y="820" font-family="system-ui, sans-serif" font-size="30" text-anchor="middle" fill="${colour}">${tier}</text>
</svg>`
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
