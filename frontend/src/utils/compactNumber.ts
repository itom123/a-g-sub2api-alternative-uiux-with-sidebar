export function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/** At most three significant figures, no trailing zeros, K/M/B/T from a thousand up. */
export function compactNumber(value: number): string {
  const size = Math.abs(value)
  if (size > 0 && size < 1) return trimZeros(value.toPrecision(3))
  if (size < 1000) return trimZeros(value.toFixed(size >= 100 ? 0 : size >= 10 ? 1 : 2))
  const units: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [unit, name] of units) {
    if (size < unit) continue
    const scaled = value / unit
    const digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2
    // 999.6K rounds up into the next unit.
    if (Math.abs(Number(scaled.toFixed(digits))) >= 1000 && name !== 'T') return compactNumber(Math.sign(value) * 1000 * unit)
    return `${trimZeros(scaled.toFixed(digits))}${name}`
  }
  return String(value)
}
