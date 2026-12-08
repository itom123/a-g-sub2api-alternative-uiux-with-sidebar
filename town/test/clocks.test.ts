import assert from "node:assert/strict"
import { test } from "node:test"
import { constructionPlan, CONSTRUCTION_STEP_MINUTES as quantum, operationPlan, OPERATION_REAL_HOUR_MS as hour } from "../src/clocks.ts"

test("tiny usage keeps every construction fraction without buying extra simulation steps", () => {
  let growth = 4, pending = 0, simulated = 0
  for (let i = 1; i <= 100; i++) {
    const p = constructionPlan(growth, 4 + i / 1000, pending, 15)
    growth = p.growth; pending = p.pending; simulated += p.minutes
    assert.ok(pending < quantum)
  }
  const once = constructionPlan(4, 4.1, 0, 15)
  assert.ok(Math.abs(simulated - once.minutes) < 1e-9)
  assert.ok(Math.abs(pending - once.pending) < 1e-9)
  assert.ok(Math.abs(simulated + pending - .1) < 1e-9, "no earned construction was discarded")
  assert.equal(growth, 4.1)
})

test("a bounded construction call leaves larger unfinished work in target minus growth", () => {
  const first = constructionPlan(4, 40.03, .02, 3)
  assert.ok(first.growth < 40.03 && first.minutes <= 3)
  let next = first, simulated = first.minutes
  for (let i = 0; i < 20 && next.growth < 40.03; i++) {
    next = constructionPlan(next.growth, 40.03, next.pending, 3)
    simulated += next.minutes
  }
  assert.equal(next.growth, 40.03)
  assert.ok(Math.abs(simulated + next.pending - (40.03 - 3.98)) < 1e-9)
})

test("ordinary work credits elapsed time once regardless of polling frequency", () => {
  const start = 1_800_000_000_000
  let clock = operationPlan(undefined, start, start, 15, false, true).clock
  let minutes = 0
  for (let i = 1; i <= 60; i++) {
    const p = operationPlan(clock, start, start + i * hour / 60, 15, false, false)
    clock = p.clock; minutes += p.minutes
  }
  const once = operationPlan(undefined, start, start + hour, 15, false, false)
  assert.equal(minutes, once.minutes)
  assert.deepEqual(clock, once.clock)
  assert.equal(operationPlan(clock, start, start + hour, 15, false, false).minutes, 0)
})

test("offline ordinary work is bounded, resumable, and skipped while supplies are empty", () => {
  const start = 1_800_000_000_000, now = start + 100 * 24 * hour
  const first = operationPlan(undefined, start, now, 15, false, false)
  assert.equal(first.minutes, 15); assert.equal(first.pending, true)
  assert.equal(first.clock.skippedRealMs, 97 * 24 * hour)
  const hungry = operationPlan(first.clock, start, now, 15, true, false)
  assert.equal(hungry.minutes, 0); assert.equal(hungry.clock.through, now)
  assert.equal(hungry.pending, false)
  assert.equal(operationPlan(hungry.clock, start, now, 15, false, false).minutes, 0)
})

test("a backwards or absent clock never produces negative time or duplicate work", () => {
  const saved = { version: 1 as const, through: 1_800_000_000_000, minutes: 10, skippedRealMs: 0 }
  for (const at of [0, saved.through - hour, saved.through]) {
    const out = operationPlan(saved, 0, at, 15, false, false)
    assert.equal(out.minutes, 0)
    assert.deepEqual(out.clock, saved)
  }
  const adopted = operationPlan(undefined, saved.through + 365 * 24 * hour, saved.through, 15, false, false)
  assert.equal(adopted.clock.through, saved.through, "a future legacy timestamp cannot freeze a newly adopted operation clock")
  assert.equal(adopted.minutes, 0)
})
