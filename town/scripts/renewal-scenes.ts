import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { advance, type AdvanceOutput } from '../src/engine.ts'
const directory = resolve(process.argv[2] ?? 'output/renewal')
mkdirSync(directory, { recursive: true })
const summaries = []
for (const points of [26, 260, 2600, 26000]) {
  let result: AdvanceOutput | undefined
  const started = performance.now()
  for (let run = 0; run < 40; run++) {
    result = advance({ seed: 4242, points, growthMinutes: result?.growthMinutes ?? 0, rebuildMinutes: result?.rebuildMinutes ?? 0,
      ...(result ? { save: result.save } : {}), budgetMinutes: 8, purse: 100000, day: 20794, area: [2, 3], savedAt: 0 })
    console.log(JSON.stringify({ points, run, homes: result.summary.homes, growth: result.growthMinutes, done: result.done }))
    if (result.done) break
  }
  if (!result?.done) throw new Error(`Town did not catch up at ${points}`)
  writeFileSync(resolve(directory, `town-${points}.json`), result.save)
  summaries.push({ points, seconds: (performance.now() - started) / 1000, summary: result.summary })
}
writeFileSync(resolve(directory, 'summaries.json'), JSON.stringify(summaries, null, 2))
