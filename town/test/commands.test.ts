import assert from "node:assert/strict"
import { test } from "node:test"
import { advance, type AdvanceInput, type AdvanceOutput } from "../src/engine.ts"
import { ORDERS_PER_CALL, type Command } from "../src/commands.ts"
import { GRID } from "../inkline/src/game/world/iso.ts"
import { CONDITION_MAX, kinds } from "../inkline/src/game/content/index.ts"

type Entity = { id: number; components: Record<string, any> }
type World = { entities: Array<Entity>; resources: Record<string, any> }
const SEED = 9, POINTS = 2000
const worldOf = (save: string) => (JSON.parse(save) as { world: World }).world
const founded = new Map<number, AdvanceOutput>()
/** The town founded once for every test (the engine is deterministic: each test starts from the same save). */
const found = (budgetMinutes = 20) => {
  let out = founded.get(budgetMinutes)
  if (!out) { out = advance({ seed: SEED, save: null, points: POINTS, growthMinutes: 0, budgetMinutes, savedAt: 0 }); founded.set(budgetMinutes, out) }
  return out
}
const next = (prev: AdvanceOutput, extra: Partial<AdvanceInput> = {}) =>
  advance({ seed: SEED, save: prev.save, points: POINTS, growthMinutes: prev.growthMinutes, rebuildMinutes: prev.rebuildMinutes, repairMinutes: prev.repairMinutes, budgetMinutes: 1, savedAt: 0, ...extra })
/** What stands on the grid: every tile's cells. */
const occupied = (w: World) => {
  const taken = new Set<string>()
  for (const e of w.entities) {
    const t = e.components["Town/Tile"] as { x: number; y: number; size: number } | undefined
    if (t) for (let dy = 0; dy < t.size; dy++) for (let dx = 0; dx < t.size; dx++) taken.add(`${t.x + dx},${t.y + dy}`)
  }
  return taken
}
/** A free square of land near the town hall, `size` cells across. */
const freeSpot = (save: string, size: number) => {
  const w = worldOf(save)
  const mask = w.resources["Town/Land"].mask as string
  const taken = occupied(w)
  const hall = w.entities.find((e) => e.components["Town/TownHall"])!.components["Town/Tile"]
  const spots: Array<{ x: number; y: number; d: number }> = []
  for (let y = 1; y < GRID - size; y++) for (let x = 1; x < GRID - size; x++) {
    let ok = true
    for (let dy = 0; dy < size && ok; dy++) for (let dx = 0; dx < size && ok; dx++) if (mask[(y + dy) * GRID + x + dx] !== "1" || taken.has(`${x + dx},${y + dy}`)) ok = false
    if (ok) spots.push({ x, y, d: Math.hypot(x - hall.x, y - hall.y) })
  }
  spots.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x)
  assert.ok(spots.length > 0, "a free spot")
  return { x: spots[0]!.x, y: spots[0]!.y }
}
const at = (save: string, x: number, y: number) => worldOf(save).entities.find((e) => {
  const t = e.components["Town/Tile"]
  return t && t.x === x && t.y === y && (e.components["Town/Building"] || e.components["Town/House"])
})
const placed = (save: string) => worldOf(save).entities.filter((e) => e.components["Town/Building"] || e.components["Town/House"]).length
/** A 2×2 civic kind the town may still build (unlocked, its 编制 not full), whatever the official built first. */
const roomFor = (out: AdvanceOutput) => {
  const kind = (["firewatch", "watchhouse", "market", "chapel"] as const).find((k) => {
    const q = out.summary.quota?.kinds.find((x) => x.kind === k)
    const { residents, citizens } = kinds[k].unlock
    return q !== undefined && q.used < q.cap && out.summary.residents >= residents && out.summary.citizens >= citizens
  })
  assert.ok(kind, "a civic kind the town's 编制 still has room for")
  return kind
}

test("a player's order is built at the town's own cost, marked theirs, and answered", () => {
  const base = found()
  const spot = freeSpot(base.save, 2)
  const coins = worldOf(base.save).resources["Town/Treasury"].coins as number
  const kind = roomFor(base)
  const commands: Array<Command> = [{ id: "c1", edit: { type: "building", kind, cell: spot, open: true } }]
  const out = next(base, { budgetMinutes: 0, commands })
  assert.deepEqual(out.receipts, [{ id: "c1", applied: true }])
  assert.equal(at(out.save, spot.x, spot.y)?.components["Town/Building"]?.kind, kind)
  assert.ok((worldOf(out.save).resources["Town/Treasury"].coins as number) <= coins - kinds[kind].cost.coins, "it cost the town its own coins")
  assert.deepEqual(out.summary.control?.marks, [{ x: spot.x, y: spot.y, what: "built" }])
  assert.equal(JSON.parse(out.save).agControl.marks.length, 1, "saved with the town")
  // The same orders on the same town give the same town.
  assert.equal(next(base, { budgetMinutes: 0, commands }).save, out.save)
})

test("the 编制 and the homes upkeep keeps bind a player as they bind the official", () => {
  const base = found()
  const spot = freeSpot(base.save, 2)
  // No 工业 earned: a mine is over the town's 编制.
  const mine = next(base, { budgetMinutes: 0, commands: [{ id: "m1", edit: { type: "building", kind: "mine", cell: spot, open: false } }] })
  assert.deepEqual(mine.receipts, [{ id: "m1", applied: false, reason: "overQuota" }])
  assert.equal(at(mine.save, spot.x, spot.y), undefined)
  // Upkeep keeps no more homes than stand: a stroke of homes is not earned.
  const homes = next(base, { budgetMinutes: 0, keptHomes: 0, commands: [{ id: "h1", edit: { type: "homes", cells: [spot, { x: spot.x + 1, y: spot.y }] } }] })
  assert.deepEqual(homes.receipts, [{ id: "h1", applied: false, reason: "notEarned" }])
  // Short of coins: the town's own reason.
  const broke = JSON.parse(base.save)
  broke.world.resources["Town/Treasury"].coins = 5
  const poor = advance({ seed: SEED, save: JSON.stringify(broke), points: POINTS, growthMinutes: base.growthMinutes, budgetMinutes: 0, savedAt: 0, commands: [{ id: "b1", edit: { type: "building", kind: roomFor(base), cell: spot, open: false } }] })
  assert.deepEqual(poor.receipts, [{ id: "b1", applied: false, reason: "short:coins" }])
})

test("malformed orders never reach the town; an empty granary builds nothing; a call takes a bounded number", () => {
  const base = found()
  const spot = freeSpot(base.save, 2)
  const bad = next(base, {
    budgetMinutes: 0,
    commands: [
      { id: "x1", edit: { type: "building", kind: "nope", cell: { x: 1, y: 1 } } as never },
      { id: "x2", edit: { type: "newTown" } as never },
      { id: "x3", switch: { domain: "bogus", mode: "manual" } as never },
      { id: "x1", edit: { type: "remove", cell: spot } },
      { id: "x4" },
      { id: "x5", edit: { type: "building", kind: "firewatch", cell: { x: -3, y: 4 }, open: false } },
      { id: "x6", policy: "nonsense" as never }
    ]
  })
  assert.deepEqual(bad.receipts.map((r) => [r.id, r.applied, r.reason]), [["x1", false, "invalid"], ["x2", false, "invalid"], ["x3", false, "invalid"], ["x4", false, "invalid"], ["x5", false, "invalid"], ["x6", false, "invalid"]])
  const hungry = next(base, { budgetMinutes: 0, hungry: true, commands: [{ id: "y1", edit: { type: "building", kind: "firewatch", cell: spot, open: false } }, { id: "y2", edit: { type: "tax", tier: "settlers", rate: 120 } }] })
  assert.deepEqual(hungry.receipts, [{ id: "y1", applied: false, reason: "hungry" }, { id: "y2", applied: true }])
  const many = next(base, { budgetMinutes: 0, commands: Array.from({ length: ORDERS_PER_CALL + 6 }, (_, i) => ({ id: `t${i}`, edit: { type: "reserve" as const, amount: i } })) })
  assert.equal(many.receipts.length, ORDERS_PER_CALL, "the rest wait for the next call")
})

test("while the player holds building the official places nothing and keeps its time; handed back, it builds with it", () => {
  const base = found(4)
  assert.ok(!base.done, "the town still has building owed")
  const held = next(base, { budgetMinutes: 8, commands: [{ id: "s1", switch: { domain: "build", mode: "manual" } }] })
  assert.deepEqual(held.receipts, [{ id: "s1", applied: true }])
  assert.equal(held.summary.control?.switches.build, "manual")
  assert.equal(placed(held.save), placed(base.save), "nothing new placed by the official")
  assert.ok((held.summary.control?.held.build ?? 0) >= 7.9, "the official's building time is kept for it")
  const back = next(held, { budgetMinutes: 8, commands: [{ id: "s2", switch: { domain: "build", mode: "auto" } }] })
  assert.equal(back.summary.control?.switches.build, "auto")
  assert.equal(back.summary.control?.held.build, 0)
  assert.ok(placed(back.save) > placed(held.save), "the official builds again with the time it was owed")
})

test("the official never reopens what the player paused, through hunger and relief, until it is handed back", () => {
  const base = found()
  const b = worldOf(base.save).entities.find((e) => e.components["Town/Building"] && !e.components["Town/TownHall"] && !e.components["Town/Site"])!
  const cell = { x: b.components["Town/Tile"].x, y: b.components["Town/Tile"].y }
  const paused = next(base, { council: true, purse: 1e6, commands: [{ id: "p1", edit: { type: "pause", cell, on: true } }] })
  assert.deepEqual(paused.receipts, [{ id: "p1", applied: true }])
  assert.ok(at(paused.save, cell.x, cell.y)?.components["Town/Paused"] !== undefined, "still paused after a council")
  const hungry = next(paused, { hungry: true })
  const fed = next(hungry, { hungry: false, relief: true })
  assert.ok(at(fed.save, cell.x, cell.y)?.components["Town/Paused"] !== undefined, "fed again: the rest reopen, the player's stays paused")
  const others = worldOf(fed.save).entities.filter((e) => e.components["Town/Building"] && !e.components["Town/Site"] && e.components["Town/Paused"] !== undefined)
  assert.equal(others.length, 1, "every other workplace reopened")
  const given = next(fed, { council: true, purse: 1e6, commands: [{ id: "h1", handback: cell }] })
  assert.deepEqual(given.receipts, [{ id: "h1", applied: true }])
  assert.equal(given.summary.control?.marks.length, 0)
  assert.equal(at(given.save, cell.x, cell.y)?.components["Town/Paused"], undefined, "handed back, the official reopens it")
})

test("trade held by the player: the official's buying, selling, reserve and taxes are left alone", () => {
  const base = found()
  const out = next(base, { budgetMinutes: 3, council: true, purse: 1e6, commands: [{ id: "t1", switch: { domain: "trade", mode: "manual" } }, { id: "t2", edit: { type: "reserve", amount: 77 } }, { id: "t3", edit: { type: "tax", tier: "settlers", rate: 50 } }] })
  assert.deepEqual(out.receipts.map((r) => r.applied), [true, true, true])
  const policy = worldOf(out.save).resources["Town/Policy"]
  assert.equal(policy.reserve, 77)
  assert.equal(policy.settlers, 50)
})

test("a policy line is chosen once in a tier and a term, and handed back", () => {
  const base = found()
  const out = next(base, { budgetMinutes: 0, commands: [{ id: "l1", policy: "grain" }, { id: "l2", policy: "steel" }, { id: "l3", policy: "grain" }] })
  assert.deepEqual(out.receipts, [{ id: "l1", applied: true }, { id: "l2", applied: false, reason: "policyLocked" }, { id: "l3", applied: true }])
  assert.equal(out.summary.control?.policy, "grain")
  assert.equal(out.summary.control?.switches.policy, "manual")
  const back = next(out, { budgetMinutes: 0, commands: [{ id: "l4", policy: null }] })
  assert.equal(back.summary.control?.policy, undefined)
  assert.equal(back.summary.control?.switches.policy, "auto")
})

test("a player mends a worn building with planks from the stores; a sound one needs nothing", () => {
  const base = found()
  const file = JSON.parse(base.save)
  const b = (file.world as World).entities.find((e) => e.components["Town/Building"] && !e.components["Town/TownHall"] && !e.components["Town/Site"] && e.components["Town/Condition"])!
  b.components["Town/Condition"] = { value: 100 }
  const store = (file.world as World).entities.find((e) => e.components["Town/Storage"] && e.components["Town/Inventory"])!
  store.components["Town/Inventory"].stock.planks = 9
  const cell = { x: b.components["Town/Tile"].x, y: b.components["Town/Tile"].y }
  const sound = (file.world as World).entities.find((e) => e !== b && e.components["Town/House"] && e.components["Town/Condition"]?.value === CONDITION_MAX)
  const out = advance({ seed: SEED, save: JSON.stringify(file), points: POINTS, growthMinutes: base.growthMinutes, budgetMinutes: 0, savedAt: 0,
    commands: [{ id: "r1", repair: cell }, ...(sound ? [{ id: "r2", repair: { x: sound.components["Town/Tile"].x, y: sound.components["Town/Tile"].y } }] : [])] })
  assert.deepEqual(out.receipts[0], { id: "r1", applied: true })
  if (sound) assert.deepEqual(out.receipts[1], { id: "r2", applied: false, reason: "notDamaged" })
  assert.equal(at(out.save, cell.x, cell.y)?.components["Town/Condition"].value, CONDITION_MAX)
})
