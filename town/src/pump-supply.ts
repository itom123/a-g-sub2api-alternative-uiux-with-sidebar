/** Local auxiliary pumping uses real stored wood fuel and a small share of repair tools.
 * Original game units; this is not a simulated electrical grid or a claim about mine engineering.
 * All sites share one budget, so the same stock cannot power several pumps twice.
 */
import type { Snapshot } from "../inkline/src/game/headless.ts"

export const PUMP_FUEL_PER_WATER = .05
export const PUMP_TOOLS_PER_WATER = .005
export interface PumpSupply {
  readonly version: 1
  readonly adoptedDay: number
  readonly fuelUsed: number
  readonly toolsUsed: number
  readonly fuelIssued: number
  readonly toolsIssued: number
  /** Unused fractions of a whole item already withdrawn from the ordinary integer inventory. */
  readonly fuelCredit: number
  readonly toolsCredit: number
}
const EPS = 1e-8
export const pumpStock = (world: Snapshot) => {
  const stock = { wood: 0, tools: 0 }
  for (const entity of world.entities) {
    const inventory = entity.components["Town/Inventory"]?.stock
    if (!inventory) continue
    for (const good of ["wood", "tools"] as const) {
      const value = inventory[good] ?? 0
      if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid pump supply inventory")
      stock[good] += value
    }
  }
  if (!Object.values(stock).every(Number.isSafeInteger)) throw new Error("Invalid pump supply inventory total")
  return stock
}
export const pumpSupply = (previous: PumpSupply | undefined, day: number): PumpSupply => {
  if (!previous) return { version: 1, adoptedDay: day, fuelUsed: 0, toolsUsed: 0, fuelIssued: 0, toolsIssued: 0, fuelCredit: 0, toolsCredit: 0 }
  if (previous.version !== 1 || !Number.isSafeInteger(previous.adoptedDay) || previous.adoptedDay > day ||
      ![previous.fuelUsed, previous.toolsUsed, previous.fuelIssued, previous.toolsIssued, previous.fuelCredit, previous.toolsCredit].every(v => Number.isFinite(v) && v >= 0) ||
      ![previous.fuelIssued, previous.toolsIssued].every(Number.isSafeInteger) || previous.fuelCredit >= 1 + EPS || previous.toolsCredit >= 1 + EPS ||
      Math.abs(previous.fuelIssued - previous.fuelUsed - previous.fuelCredit) > EPS || Math.abs(previous.toolsIssued - previous.toolsUsed - previous.toolsCredit) > EPS)
    throw new Error("Invalid saved pump supply")
  return { ...previous }
}

/** Only cumulative differences from this settlement are debited. Re-reading a day costs nothing. */
export const pumpDebit = (before: PumpSupply | undefined, after: PumpSupply | undefined) => {
  const wood = (after?.fuelIssued ?? 0) - (before?.fuelIssued ?? 0)
  const tools = (after?.toolsIssued ?? 0) - (before?.toolsIssued ?? 0)
  if (![wood, tools].every(v => Number.isSafeInteger(v) && v >= 0)) throw new Error("Invalid pump supply debit")
  return { wood: Math.max(0, wood), tools: Math.max(0, tools) }
}

/** Called in the same engine update as the water cursor; the database saves them together. */
export const withdrawPumpSupply = (world: Snapshot, debit: { readonly wood: number; readonly tools: number }): void => {
  const stock = pumpStock(world)
  for (const good of ["wood", "tools"] as const) {
    if (!Number.isSafeInteger(debit[good]) || debit[good] < 0 || stock[good] < debit[good])
      throw new Error("Pump supply debit exceeds stored goods")
  }
  // Validate both goods before changing either. Stable IDs also make distributed withdrawals replayable.
  const stores = [...world.entities].sort((a, b) => a.id - b.id)
  for (const good of ["wood", "tools"] as const) {
    let remaining = debit[good]
    for (const entity of stores) {
      const inventory = entity.components["Town/Inventory"]?.stock
      if (!inventory || remaining <= 0) continue
      const take = Math.min(inventory[good] ?? 0, remaining)
      inventory[good] = Math.max(0, (inventory[good] ?? 0) - take)
      remaining -= take
    }
  }
}
