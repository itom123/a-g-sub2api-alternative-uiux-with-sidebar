/** A chart's inspector is plain text in a face of one width: no-break spaces hold its columns, ordinary ones would fold. */
const SPACE = '\u00a0'

interface Point { parsed: { y: number | null } }

/** One series at the inspected moment. The figures of all lines end on one edge, so the names start on one edge. */
export function seriesLine(
  item: Point & { dataset: { label?: string }; chart?: { tooltip?: { dataPoints?: Point[] } } },
  read: (value: number) => string,
): string {
  const figure = (point: Point) => read(Number(point.parsed.y))
  const widest = Math.max(...(item.chart?.tooltip?.dataPoints ?? [item]).map((point) => figure(point).length))
  return `${figure(item).padStart(widest, SPACE)}${SPACE} ${item.dataset.label ?? ''}`
}

/** Names with their figures, line under line: the names start on one edge, the figures end on one. */
export function pairedLines(rows: ReadonlyArray<readonly [name: string, figure: string]>): string[] {
  const names = Math.max(...rows.map(([name]) => name.length))
  const figures = Math.max(...rows.map(([, figure]) => figure.length))
  return rows.map(([name, figure]) => `${name.padEnd(names, SPACE)} ${figure.padStart(figures, SPACE)}`)
}
