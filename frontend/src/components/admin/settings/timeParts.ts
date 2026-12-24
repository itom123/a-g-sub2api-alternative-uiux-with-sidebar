import { formatDateTime } from '@/utils/format'

/** The day and the hour of a moment, for a cell of two lines; one dash when there is none. */
export function timeParts(value?: string | Date | null): string[] {
  const text = value ? formatDateTime(value) : ''
  if (!text) return ['—']
  const cut = text.search(/,?\s/)
  return cut < 0 ? [text] : [text.slice(0, cut), text.slice(cut).replace(/^,?\s+/, '')]
}
