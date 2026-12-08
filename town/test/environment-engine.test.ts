import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { headless, type Snapshot } from "../inkline/src/game/headless.ts"
import { fedRules } from "../src/rules.ts"
import { advance } from "../src/engine.ts"
import { developmentOf } from "../src/development.ts"
import { settleEnvironment } from "../src/environment.ts"
import { inspect } from "../src/inspect.ts"

const legacy = () => JSON.parse(readFileSync(new URL('./fixtures/legacy-v8-town.json', import.meta.url), 'utf8'))

test("a server-closed mine face produces no batch; reopening restores actual saved production", () => {
  const file = legacy(), source = file.world as Snapshot
  const quarry = source.entities.find(e => e.components['Town/Building']?.kind === 'quarry')!
  const id = quarry.id
  const recipe = quarry.components['Town/Recipe']
  const staff = quarry.components['Town/Staff']
  quarry.components['Town/Inventory'].stock.stone = 0
  recipe.progress = recipe.period * staff.needed - 1
  const run = (rate: number) => {
    const rules = { ...fedRules(), sitePace: { [id]: rate } }
    const town = headless(source.resources['Town/Charter'], { rules })
    town.restore(source)
    town.run(5)
    return town.snapshot().entities.find(e => e.id === id)!.components
  }
  const closed = run(0), open = run(1)
  assert.equal(closed['Town/Recipe'].made, recipe.made)
  assert.equal(closed['Town/Recipe'].progress, recipe.progress)
  assert.equal(closed['Town/Inventory'].stock.stone, 0)
  assert.equal(closed['Town/Status'], 'paused')
  assert.equal(closed['Town/Staff'].assigned, 0, 'a closed face releases its workers instead of hoarding them')
  assert.ok(open['Town/Recipe'].made > closed['Town/Recipe'].made, 'the same actual workshop completes its stone batch when not water-blocked')
})

test("saved environmental stoppages survive read-only inspection and grant no retry production", () => {
  const file = legacy(), day = 20_795
  const env = settleEnvironment(undefined, 8721, day, [0, 0], file.world, developmentOf(40))
  file.agEnvironment = { ...env, sites: env.sites.map(s => ({ ...s, water: s.capacity, stopped: true, rate: 0, reason: 'flooded' })) }
  const input = { seed: 8721, points: 40, growthMinutes: 5.941383916507874, save: JSON.stringify(file), day, weatherFrom: day, savedAt: day * 86_400_000 }
  const first = advance(input)
  const retry = advance({ ...input, save: first.save, growthMinutes: first.growthMinutes, rebuildMinutes: first.rebuildMinutes })
  const a = JSON.parse(first.save), b = JSON.parse(retry.save)
  assert.deepEqual(b.world, a.world, 'a paused status is not a new reopen edit on every read')
  assert.deepEqual(b.agEnvironment, a.agEnvironment)
  const site = a.agEnvironment.sites[0]
  assert.ok(site)
  const reading = inspect({ ...a.world, environment: a.agEnvironment }, site.entity)
  assert.equal(reading?.type, 'building')
  if (reading?.type !== 'building') throw new Error('Missing mine inspection')
  assert.equal(reading.environment?.rate, 0)
  assert.equal(reading.environment?.water, 1)
  assert.equal(reading.status, 'paused')
  assert.equal(a.world.resources['Town/Charter'].seed, file.world.resources['Town/Charter'].seed)
})
