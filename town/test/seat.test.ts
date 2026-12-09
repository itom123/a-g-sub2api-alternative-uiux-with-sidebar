import assert from "node:assert/strict"
import { test } from "node:test"
import { advance, type AdvanceOutput } from "../src/engine.ts"

type Entity = { id: number; components: Record<string, any> }

test("a seat whose raising owes a good no store holds still finishes: a desert city that weaves no cloth gets its 市委", () => {
  // A 55 % desert island (seed 21, area [10, 2]): no woods, no fishing, no fields, so no weaver; the 市委's grant of
  // cloth went to the homes from the hall's store. Before the fix the raising waited on 13 cloth for ever and the
  // town was never done (the service would call the engine for it every tick).
  const DAY = 20_430, seed = 21, points = 22_000, area = [10, 2] as const
  let out: AdvanceOutput = advance({ seed, save: null, points, growthMinutes: 0, budgetMinutes: 60, savedAt: 0, day: DAY, area })
  for (let i = 0; i < 5 && !out.done; i++)
    out = advance({ seed, save: out.save, points, growthMinutes: out.growthMinutes, rebuildMinutes: out.rebuildMinutes, repairMinutes: out.repairMinutes, budgetMinutes: 60, savedAt: 0, day: DAY, area })
  const hall = (JSON.parse(out.save).world.entities as Array<Entity>).find((e) => e.components["Town/TownHall"])!
  assert.equal(hall.components["Town/Works"], undefined, "the raising is done")
  assert.equal(hall.components["Town/Upgraded"]?.level, 2, "the 市委 stands")
  assert.ok(out.done, "and the town is done")
})
