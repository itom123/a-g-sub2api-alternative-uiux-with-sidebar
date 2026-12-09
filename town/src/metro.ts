/**
 * 片区: the districts past the core. Inkline simulates the island (城区) home by home; the households a
 * town earns beyond what the island's plots hold live in districts around it, modelled in aggregate:
 * how many households, in which kinds of quarters, how tall. The viewer draws them as a ring of blocks
 * and towers at the island's rim (the old open sea), so a 大城市 reads as a city and a 终极城景 as a skyline.
 *
 * Deterministic from the seed, the tier and the households kept: the same town draws the same quarters
 * in the same places, and the outer districts empty first when use falls short (upkeep counts every
 * household; see `upkeep.ts`). Original AG model, in game units; the housing families follow the
 * period's own (苏式 blocks, 筒子楼, towers) up to level 8 and the imagined future beyond.
 */
import type { TierIndex } from "./tiers.ts"

/** The kinds of quarter a district can be. */
export type DistrictKind = "blocks" | "dormitory" | "towers" | "superblock" | "megablock" | "arcology" | "works" | "civic" | "rail"

export interface District {
  readonly kind: DistrictKind
  /** Households living there (works, civic and rail quarters house their workers too, fewer). */
  readonly households: number
  /** Storeys of its tallest buildings, for the viewer. */
  readonly storeys: number
  /** Ring around the island (1 is next to it) and slot within the ring, clockwise from the north. */
  readonly ring: number
  readonly slot: number
}

export interface Metro {
  readonly version: 1
  /** Households that stand now: the core's and the districts'. */
  readonly households: number
  /** Households in the core: its homes standing, one household a home (fewer than `earnedCore` while it is built). */
  readonly core: number
  /** Households in the districts, as drawn. */
  readonly districts: number
  readonly list: ReadonlyArray<District>
  /** What the town is entitled to: the households its use keeps, and the core homes those earn. */
  readonly kept: number
  readonly earnedCore: number
}

/**
 * A district's households and height by tier: the period's families first, the imagined future after.
 * Districts fill faster than they grow, so the ring widens with each level: about 10 quarters at the top
 * of 大城市, 20 at 超大城市, 34 at 城市群 and over 60 (four rings) at 终极城景.
 */
const FAMILY: Readonly<Record<number, { readonly kind: DistrictKind; readonly households: number; readonly storeys: number }>> = {
  4: { kind: "blocks", households: 60, storeys: 5 },
  5: { kind: "dormitory", households: 100, storeys: 6 },
  6: { kind: "towers", households: 160, storeys: 18 },
  7: { kind: "superblock", households: 260, storeys: 30 },
  8: { kind: "towers", households: 400, storeys: 45 },
  9: { kind: "megablock", households: 650, storeys: 100 },
  10: { kind: "arcology", households: 1_000, storeys: 200 },
  11: { kind: "arcology", households: 1_600, storeys: 300 }
}

/** Slots in each ring: the first ring hugs the island's eight sides; each further ring holds eight more. */
export const slotsIn = (ring: number) => 8 * ring

/** A number in [0, 1) from the seed and a district's place, on its own channel. */
const hash = (seed: number, i: number) => {
  let h = (Math.imul(seed | 0, 0x2c1b3c6d) ^ Math.imul(i + 0x51ed27, 0x297a2d39)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) / 0x1_0000_0000
}

/**
 * The level whose family a ring's homes are built in: the city grew outwards, so the first ring keeps
 * the period's 苏式 blocks and 筒子楼, the second its towers and superblocks, the third the megablocks and
 * the fourth the arcologies, never past the town's own level. Neighbouring slots alternate between a
 * ring's two families.
 */
export const ringLevel = (tier: number, ring: number, slot: number) => Math.min(tier, 2 * ring + 2 + (slot % 2))

/**
 * The districts for the households a town keeps beyond its core. Every sixth quarter is works, every
 * ninth civic, every fifteenth a rail yard (the city needs them, and they house fewer); the rest are
 * homes of their ring's family. Earlier districts keep their kind and place as the town grows, so the
 * rings fill outwards and empty from the outside in.
 */
export const metroOf = (seed: number, tier: TierIndex, kept: number, coreHomes: number, built: number = coreHomes): Metro => {
  const households = Math.max(0, Math.round(Number.isFinite(kept) ? kept : 0))
  const earnedCore = Math.max(0, Math.min(households, Math.round(Number.isFinite(coreHomes) ? coreHomes : 0)))
  // The core as it stands (a town still catching up has built fewer of its homes than it has earned).
  const core = Math.max(0, Math.min(earnedCore, Math.round(Number.isFinite(built) ? built : 0)))
  const beyond = households - earnedCore
  if (!FAMILY[tier] || beyond <= 0) return { version: 1, households: core, core, districts: 0, list: [], kept: households, earnedCore }
  const list: Array<District> = []
  let left = beyond, i = 0, ring = 1, slot = 0
  while (left > 0 && i < 2_000) {
    const n = i + 1
    const family = FAMILY[ringLevel(tier, ring, slot)] ?? FAMILY[tier]!
    const kind: DistrictKind = n % 15 === 0 ? "rail" : n % 9 === 0 ? "civic" : n % 6 === 0 ? "works" : family.kind
    const share = kind === family.kind ? 1 : 0.25
    const capacity = Math.max(1, Math.round(family.households * share))
    const here = Math.min(left, capacity)
    const storeys = kind === family.kind ? Math.max(2, Math.round(family.storeys * (0.7 + 0.6 * hash(seed, i)))) : kind === "works" ? Math.max(2, Math.round(family.storeys * 0.4)) : Math.max(2, Math.round(family.storeys * 0.6))
    list.push({ kind, households: here, storeys, ring, slot })
    left -= here
    i++
    slot++
    if (slot >= slotsIn(ring)) {
      ring++
      slot = 0
    }
  }
  return { version: 1, households: core + beyond, core, districts: beyond, list, kept: households, earnedCore }
}
