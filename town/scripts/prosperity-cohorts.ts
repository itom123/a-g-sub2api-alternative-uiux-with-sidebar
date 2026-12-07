/** Synthetic saved-world calibration: no customer data, no direct player controls. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { advance, type AdvanceOutput } from '../src/engine.ts'
import { engagementOf } from '../src/engagement.ts'
import { pointsOf } from '../src/points.ts'
import { maintain } from '../src/upkeep.ts'
const directory = resolve(process.argv[2] ?? 'output/prosperity')
mkdirSync(directory, { recursive: true })
const use = (scale: number) => ({ requests: 1, cny: 15 * scale, inputTokens: 5e6 * scale, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 })
const daily = (scale: number) => Array.from({ length: 90 }, (_, day) => ({ day, use: use(scale) }))
const cases = [
  { name: 'tiny-daily', ledger: daily(.000001) },
  { name: 'light-daily', ledger: daily(.05) },
  { name: 'reference-daily', ledger: daily(1) },
  { name: 'heavy-weekly', ledger: Array.from({ length: 13 }, (_, n) => ({ day: n * 7, use: use(10) })) },
  { name: 'heavy-daily', ledger: daily(10) },
  { name: 'equal-volume-burst', ledger: [{ day: 89, use: use(900) }] },
]
const results: unknown[] = []
for (const { name, ledger } of cases) {
  const activity = engagementOf(ledger, 89)
  const upkeep = maintain(ledger.map(({ day, use }) => ({ day, points: pointsOf(use) })), 89)
  let out: AdvanceOutput | undefined
  let calls = 0
  do {
    out = advance({ seed: 4242, save: out?.save ?? null, points: upkeep.points, commitment: activity.commitment,
      growthMinutes: out?.growthMinutes ?? 0, keptHomes: upkeep.kept, hungry: !upkeep.fed,
      purse: upkeep.purse, budgetMinutes: 15, savedAt: 0 })
    if (++calls > 30) throw new Error(`${name}: stalled`)
  } while (!out.done)
  writeFileSync(resolve(directory, `${name}.json`), out.save)
  results.push({ name, activity, points: upkeep.points, kept: upkeep.kept, calls, summary: out.summary })
  writeFileSync(resolve(directory, 'report.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify({ name, homes: out.summary.homes, activity, development: out.summary.development }))
}
