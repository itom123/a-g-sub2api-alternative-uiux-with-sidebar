/** Bulk changes reuse the endpoint of one record, so each keeps its own validation, permission and audit entry. */
export interface BulkFailure<K> { id: K; error: unknown }
export interface BulkRunResult<K> { succeededIds: K[]; failures: Array<BulkFailure<K>> }

const REQUESTS_AT_ONCE = 5
/** The server counts requests per minute; one it turned away for that reason was not carried out. */
const SLOW_DOWN = { wait: 15_000, tries: 5 }

async function patiently(task: () => Promise<unknown>): Promise<unknown> {
  for (let tries = 1; ; tries++) {
    try {
      return await task()
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== 'RATE_LIMITED' || tries === SLOW_DOWN.tries) throw error
      await new Promise((resolve) => setTimeout(resolve, SLOW_DOWN.wait))
    }
  }
}

/** At most five requests are in flight. One failure never stops the others. */
export async function runBulk<T, K extends string | number>(
  rows: T[],
  getId: (row: T) => K,
  task: (row: T) => Promise<unknown>,
  onProgress?: (settled: number) => void,
  /** 1 where the server rebuilds one shared list after every change. */
  atOnce = REQUESTS_AT_ONCE
): Promise<BulkRunResult<K>> {
  const result: BulkRunResult<K> = { succeededIds: [], failures: [] }
  const unique = [...new Map(rows.map((row) => [getId(row), row])).entries()]
  let settled = 0
  for (let offset = 0; offset < unique.length; offset += atOnce) {
    const batch = unique.slice(offset, offset + atOnce)
    // The async wrapper turns a task that throws at once into a failure of its own row.
    const outcomes = await Promise.allSettled(batch.map(async ([, row]) => {
      try { await patiently(() => task(row)) } finally { onProgress?.(++settled) }
    }))
    outcomes.forEach((outcome, index) => {
      const id = batch[index][0]
      if (outcome.status === 'fulfilled') result.succeededIds.push(id)
      else result.failures.push({ id, error: outcome.reason })
    })
  }
  return result
}

/** The value every row shares, or undefined when they differ. */
export function sharedValue<T, V>(rows: T[], read: (row: T) => V): V | undefined {
  if (!rows.length) return undefined
  const first = read(rows[0])
  return rows.every((row) => read(row) === first) ? first : undefined
}

export type MemberMode = 'add' | 'remove' | 'replace'
export interface MemberChange { mode: MemberMode; ids: number[] }

/** What a list of members becomes: the order of those that stay is kept. */
export function changeMembers(current: number[] | null | undefined, change: MemberChange): number[] {
  const chosen = new Set(change.ids)
  if (change.mode === 'replace') return [...chosen]
  const kept = current ?? []
  if (change.mode === 'remove') return kept.filter((id) => !chosen.has(id))
  return [...new Set([...kept, ...chosen])]
}
