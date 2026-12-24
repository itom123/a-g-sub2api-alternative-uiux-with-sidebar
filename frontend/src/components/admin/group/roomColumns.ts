/** Columns that leave no hole: every row full, or one last room across the whole row. */
export function roomColumns(count: number, choices: number[] = [3, 4, 2]): number {
  if (count <= Math.max(...choices)) return Math.max(1, count === 4 && choices.includes(2) && !choices.includes(4) ? 2 : count)
  return choices.find(columns => count % columns === 0) ?? choices.find(columns => count % columns === 1) ?? 2
}
