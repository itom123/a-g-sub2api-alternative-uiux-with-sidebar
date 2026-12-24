import type { MonitorStatus, MonitorTimelinePoint } from '@/api/channelMonitor'

/**
 * The states a status page draws: `ok`, `warn` (degraded), `issue` (elevated errors), `bad` (down), `seen` (a request
 * was made, too few to judge) and `none` (nothing was observed).
 */
export type StatusState = 'ok' | 'warn' | 'issue' | 'bad' | 'seen' | 'none'

export interface StatusCell {
  state: StatusState
  /** The lines of the panel that hangs from the cell: when, then what. */
  lines: string[]
}

/** When a channel was last checked; nothing when no check is known. */
export function lastChecked(timeline: MonitorTimelinePoint[] | undefined): string {
  return [...(timeline ?? [])].filter(point => Date.parse(point.checked_at) > 0).sort((a, b) => Date.parse(b.checked_at) - Date.parse(a.checked_at))[0]?.checked_at ?? ''
}

/**
 * Whether the last answer still speaks for the present: for three of the channel's usual pauses between checks, and for a
 * quarter of an hour at least. After that the page says when it was checked instead of how it was. A channel without any
 * known check is judged by its status alone.
 */
export function checkedLately(timeline: MonitorTimelinePoint[] | undefined, now: number): boolean {
  const times = (timeline ?? []).map(point => Date.parse(point.checked_at)).filter(at => at > 0).sort((a, b) => b - a)
  if (!times.length) return true
  const pauses = times.slice(1).map((at, index) => times[index]! - at).sort((a, b) => a - b)
  return now - times[0]! <= Math.max(900_000, 3 * (pauses[Math.floor(pauses.length / 2)] ?? 0))
}

/** A probe's answer as one of those states. */
export function monitorState(status: MonitorStatus | '' | null | undefined): StatusState {
  if (status === 'operational') return 'ok'
  if (status === 'degraded') return 'warn'
  return status === 'failed' || status === 'error' ? 'bad' : 'none'
}
