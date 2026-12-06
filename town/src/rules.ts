/**
 * The rules a customer's town runs under. Inkline's rules are numeric tables patched at start-up
 * (`resolveRules`); rules are not part of a save, so each run of the engine chooses its own.
 *
 * - `fed`: no fire, sickness or theft of the town's own making, no wear, and no way for a term to
 *   be lost. The official builds; nothing is ever taken from the town but by upkeep (see
 *   `upkeep.ts`) and by the weather's disasters the engine brings (`weather.ts`: a fire it lights
 *   spreads and is put out as the game's own fires are, only less readily). The viewer runs these
 *   too. The day's weather adds its own patches (crops and woods grow faster or slower).
 * - `collapse`: the same, except wear comes every step. The engine runs one step under it to bring
 *   down the buildings upkeep could not pay for, as the game brings down an unmended building.
 *
 * In both, the game never raises its own rank: AG sets the rank from the customer's tier.
 */
import { resolveRules, type RulePatch, type Rules } from "../inkline/src/game/rules/config.ts"

const never = 1_000_000

const disasters: ReadonlyArray<RulePatch> = [
  // Fire: no meter ever rises, so nothing burns.
  ...["wooden", "stone", "building", "hot", "near", "crowded", "worn", "winter"].map((k) => ({ path: `risk.fire.${k}`, value: 0 })),
  // Sickness and disorder: likewise.
  ...["base", "hungry", "crowded", "squalid", "dust", "water"].map((k) => ({ path: `risk.health.${k}`, value: 0 })),
  ...["base", "unrest", "squalid", "vacant", "wealth"].map((k) => ({ path: `risk.order.${k}`, value: 0 })),
  // No way to lose a term: debt, revolt, emptiness and the crown's patience never run out.
  { path: "fate.debt", value: never },
  { path: "fate.revolt", value: never },
  { path: "fate.abandon", value: 0 },
  { path: "crown.patience", value: never }
]

/** The game's own rank goals made unreachable: AG raises a town by its tier (see `engine.ts`). */
const ranksFrozen: ReadonlyArray<RulePatch> = [1, 2, 3].map((r) => ({ path: `ranks.${r}.residents`, value: never }))

/** No wear: a point of condition every million steps. */
const noWear: ReadonlyArray<RulePatch> = [{ path: "condition.every", value: never }]

/** Wear every step: a point of condition each step, so a building at one point falls at the next. */
const wearEveryStep: ReadonlyArray<RulePatch> = [{ path: "condition.every", value: 1 }]

/**
 * A fire spreads less readily than the game's own: a neighbour catches at 1.2 % a second, not 3 %,
 * so a fire costs a building or two and rarely a whole quarter (a fire watch's crews still matter).
 */
const gentleFire: ReadonlyArray<RulePatch> = [{ path: "risk.fire.catches", value: 0.012 }]

/**
 * No winters of the game's own (they came every few real days, on game time): the real calendar's
 * weather brings the cold (`weather.ts`: frost and snow stop the fields, and the viewer frosts the
 * town on those days).
 */
const noGameWinters: ReadonlyArray<RulePatch> = ["mild", "normal", "hard"].map((w) => ({ path: `winters.${w}.share`, value: 0 }))

export const fedPatches: ReadonlyArray<RulePatch> = [...disasters, ...ranksFrozen, ...noWear, ...gentleFire, ...noGameWinters]
export const collapsePatches: ReadonlyArray<RulePatch> = [...disasters, ...ranksFrozen, ...wearEveryStep, ...gentleFire, ...noGameWinters]

/** The fed rules, with the day's weather patches (see `weather.ts`) when there are any. */
export const fedRules = (weather: ReadonlyArray<RulePatch> = []): Rules => resolveRules([...fedPatches, ...weather])
export const collapseRules = (): Rules => resolveRules(collapsePatches)
