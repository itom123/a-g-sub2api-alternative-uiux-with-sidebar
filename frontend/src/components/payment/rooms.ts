/**
 * How many equal rooms stand side by side so that no row ends in a hole (ag-composition.css, rule 2). Up to `max` all
 * stand in one row; more fold into the widest full rows; where nothing divides, pairs, and `lastRoom` lets the odd one
 * at the end take its whole row, on the axis.
 */
export function roomColumns(count: number, max = 4): number {
  if (count <= max) return Math.max(1, count)
  for (let columns = max; columns > 2; columns--) if (count % columns === 0) return columns
  return 2
}

/** The style of room `index`: the last one spans its row when it would stand there alone. */
export function lastRoom(index: number, count: number, columns: number): { gridColumn: string } | undefined {
  return index === count - 1 && count % columns === 1 && columns > 1 ? { gridColumn: '1 / -1' } : undefined
}
