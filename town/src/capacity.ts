/** The new entitlement is charged from adoption, never retroactively over an old ledger. */
export interface CapacityAdoption {
  readonly version: 1
  readonly adoptedDay: number
}

export const capacityAdoption = (previous: unknown, day: number): CapacityAdoption => {
  if (!Number.isSafeInteger(day)) throw new Error("Invalid town capacity adoption day")
  if (previous === undefined) return { version: 1, adoptedDay: day }
  const p = previous as Record<string, unknown> | null
  if (!p || typeof p !== "object" || Array.isArray(p) || p.version !== 1 || !Number.isSafeInteger(p.adoptedDay))
    throw new Error("Invalid town capacity adoption")
  return { ...p, version: 1, adoptedDay: p.adoptedDay as number }
}
