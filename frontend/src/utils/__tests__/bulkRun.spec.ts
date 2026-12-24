import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeMembers, runBulk, sharedValue } from '../bulkRun'

const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index + 1 }))
const getId = (row: { id: number }) => row.id

describe('runBulk', () => {
  afterEach(() => { vi.useRealTimers() })

  it('sends at most five at once, each row once, and reports its progress', async () => {
    let flying = 0
    let most = 0
    const seen: number[] = []
    const progress: number[] = []
    const result = await runBulk([...rows(12), { id: 3 }], getId, async (row) => {
      most = Math.max(most, ++flying)
      seen.push(row.id)
      await Promise.resolve()
      flying--
    }, (count) => progress.push(count))
    expect(most).toBe(5)
    expect(seen).toHaveLength(12)
    expect(result.succeededIds).toEqual(rows(12).map(getId))
    expect(progress.at(-1)).toBe(12)
  })

  it('keeps going after a failure, also when a task throws before its request', async () => {
    const result = await runBulk(rows(3), getId, (row) => {
      if (row.id === 1) throw new Error('at once')
      return row.id === 2 ? Promise.reject(new Error('refused')) : Promise.resolve()
    })
    expect(result.succeededIds).toEqual([3])
    expect(result.failures.map(({ id, error }) => [id, (error as Error).message])).toEqual([[1, 'at once'], [2, 'refused']])
  })

  it('goes one by one where the order of the changes matters', async () => {
    let flying = 0
    await runBulk(rows(4), getId, async () => { expect(++flying).toBe(1); await Promise.resolve(); flying-- }, undefined, 1)
  })

  it('waits and repeats only what the rate limit turned away', async () => {
    vi.useFakeTimers()
    const task = vi.fn().mockRejectedValueOnce({ status: 429, code: 'RATE_LIMITED' }).mockResolvedValue(undefined)
    const run = runBulk(rows(1), getId, task)
    await vi.advanceTimersByTimeAsync(14_000)
    expect(task).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect((await run).succeededIds).toEqual([1])
    expect(task).toHaveBeenCalledTimes(2)

    const other = vi.fn().mockRejectedValue({ status: 500 })
    expect((await runBulk(rows(1), getId, other)).failures).toHaveLength(1)
    expect(other).toHaveBeenCalledTimes(1)
  })
})

describe('values of many rows', () => {
  it('knows a value only when every row has it', () => {
    expect(sharedValue([{ a: 1 }, { a: 1 }], (row) => row.a)).toBe(1)
    expect(sharedValue([{ a: 1 }, { a: 2 }], (row) => row.a)).toBeUndefined()
    expect(sharedValue([] as Array<{ a: number }>, (row) => row.a)).toBeUndefined()
  })

  it('adds, removes and replaces members and keeps the order of those that stay', () => {
    expect(changeMembers([3, 1], { mode: 'add', ids: [1, 2] })).toEqual([3, 1, 2])
    expect(changeMembers([3, 1, 2], { mode: 'remove', ids: [1, 9] })).toEqual([3, 2])
    expect(changeMembers([3], { mode: 'replace', ids: [2] })).toEqual([2])
    expect(changeMembers(null, { mode: 'add', ids: [2] })).toEqual([2])
  })
})
