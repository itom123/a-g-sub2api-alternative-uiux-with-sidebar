/**
 * The engine as a command for the Go service: one JSON request on stdin, one JSON answer on
 * stdout. Saves travel gzipped and base64-encoded. Errors go to stderr with exit code 1.
 *
 *   {"command":"advance","input":{...AdvanceInput without save, "saveGzB64": "..." | null}}
 *   {"command":"describe"}   the ladder, the town's unit, the law of upkeep, the weather and the officials'
 *                            temperaments, with samples, for AG's API and tests
 */
import { gunzipSync, gzipSync } from "node:zlib"
import { advance, CHARTER, COINS_PER_POINT, DEFAULT_BUDGET_MINUTES, type AdvanceInput } from "./engine.ts"
import { chance } from "./chance.ts"
import { SAVE_WRITER_VERSION } from "./save-writer.ts"
import { ENGAGEMENT_RULES, engagementOf } from "./engagement.ts"
import { nameOf, stems } from "./names.ts"
import { ACTIVE_DAY_POINTS, pointsOf, REFERENCE_CNY, REFERENCE_WORK, SPEND_POINTS, TYPICAL_DAY_POINTS, WORK_POINTS, WORK_WEIGHTS, type DayUse } from "./points.ts"
import { homesFor, householdsFor, MAX_HOMES, MAX_HOUSEHOLDS, MAX_MINUTES, minutesFor, progressFor, tierOf, tiers } from "./tiers.ts"
import {
  ABANDONED_BELOW_HOMES, conditionFor, FAMINE_VITALITY, FEED_ANCHOR_DAYS, FEED_ANCHOR_HOMES, GRANARY_DAYS, HALF_LIFE_ANCHOR_DAYS, HALF_LIFE_ANCHOR_HOMES,
  halfLifeDays, HOMES_PER_UNPAID_POINT, HUNGRY_VITALITY, keptCap, maintain, RECOVERY_SHARE, RISING_SHARE, SMALLEST_HOMES, STOCK_DAYS, SUSTAIN_WINDOW_DAYS,
  sustainableHomes, THRIVING_VITALITY, UPKEEP_PER_HOME, UPKEEP_POWER, upkeepFor, type LedgerDay
} from "./upkeep.ts"
import { huddleHours, keepsWatches, noticeChance, preparedFactor, rebuildPace, reserveShare, slipChance, temperamentOf, temperaments, TERM_DAYS, termOf, termStart } from "./temperament.ts"
import {
  AREA_CELLS, CLIMATE, DISASTERS, disasterOn, DROUGHT_WET_DAYS, FLOOD_DOWNPOURS, MEMORY, PERSIST, SKIES, SPELL_DAYS, TYPHOON_MONTHS, weatherOn
} from "./weather.ts"

/** Points the Go service checks its own copy of the ladder against. */
const SAMPLE_POINTS = [0, 1, 15, 150, 999.5, 1_499.99, 1_500, 4_000, 15_000, 29_999, 30_000, 31_135.547, 35_000, 45_000, 60_000, 99_999, 150_000, 250_000, 650_000, 1_000_000, 2_000_000, 3_000_000]
const SAMPLE_HOMES = [0, 0.4, 1, 6, 18, 30, 70, 120, 200, 240]
const SAMPLE_INCOMES = [0, 0.1, 1, ACTIVE_DAY_POINTS / 30, TYPICAL_DAY_POINTS / 7, TYPICAL_DAY_POINTS]

const use = (cny: number, input = 0, output = 0, cacheWrite = 0, cacheRead = 0, requests = 1): DayUse => ({ requests, cny, inputTokens: input, outputTokens: output, cacheWriteTokens: cacheWrite, cacheReadTokens: cacheRead })

/** Days of use the Go service runs its own `pointsOf` over. */
const SAMPLE_USES: ReadonlyArray<{ readonly name: string; readonly use: DayUse }> = [
  { name: "no use", use: use(0, 0, 0, 0, 0, 0) },
  { name: "one free request", use: use(0, 1_200, 300) },
  { name: "typical day", use: use(REFERENCE_CNY, 3_000_000, 250_000, 400_000, 6_000_000) },
  { name: "cheap model, a flood of tokens", use: use(2, 40_000_000, 4_000_000, 0, 0, 900) },
  { name: "dear model, few tokens", use: use(120, 400_000, 60_000, 0, 0, 40) },
  { name: "heavy day", use: use(450, 90_000_000, 8_000_000, 6_000_000, 400_000_000, 3_000) },
  { name: "cache reads only", use: use(0.8, 0, 0, 0, 50_000_000, 200) }
]

const points = (cny: number, input = 0, output = 0) => pointsOf(use(cny, input, output))
const every = (from: number, to: number, by: number, p: number): Array<LedgerDay> =>
  Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => ({ day: from + i * by, points: p }))

/** Ledgers the Go service runs its own `maintain` over, against these answers. */
const LEDGERS: ReadonlyArray<{ readonly name: string; readonly ledger: ReadonlyArray<LedgerDay>; readonly days: ReadonlyArray<number>; readonly capacityFrom?: number }> = [
  { name: "never used", ledger: [], days: [0] },
  { name: "legacy heavy city adopts expanded capacity after inactivity", ledger: [{ day: 0, points: 45_000 }], capacityFrom: 150, days: [99, 149, 150, 151, 200, 500] },
  { name: "legacy heavy city returns at capacity adoption", ledger: [{ day: 0, points: 45_000 }, { day: 150, points: 806 }], capacityFrom: 150, days: [149, 150, 151, 200, 500] },
  { name: "one typical day", ledger: [{ day: 0, points: TYPICAL_DAY_POINTS }], days: [0, 60, 120, 121, 125, 160, 250, 400] },
  { name: "free use, now and then", ledger: [{ day: 0, points: points(0, 800, 200) }, { day: 5, points: points(0, 800, 200) }, { day: 200, points: points(0, 800, 200) }], days: [3, 6, 150, 199, 200, 300] },
  { name: "light use every week", ledger: every(0, 364, 7, points(0.5, 200_000, 20_000)), days: [6, 70, 200, 364] },
  { name: "heavy every day for 100 days", ledger: every(0, 99, 1, points(450, 90_000_000, 8_000_000)), days: [99, 150, 210, 220, 230, 260, 400] },
  { name: "a village, then light use monthly", ledger: [...every(0, 89, 1, TYPICAL_DAY_POINTS), ...every(120, 600, 30, points(0.2, 50_000, 5_000))], days: [89, 200, 400, 600] },
  { name: "away a year, then back", ledger: [...every(0, 59, 1, TYPICAL_DAY_POINTS), { day: 500, points: TYPICAL_DAY_POINTS }, { day: 501, points: TYPICAL_DAY_POINTS }], days: [499, 500, 501, 510] },
  {
    name: "a purse the official spends",
    ledger: [...every(0, 59, 1, TYPICAL_DAY_POINTS), ...Array.from({ length: 30 }, (_, i) => ({ day: 10 + i, points: 0, spent: 25 }))],
    days: [5, 12, 30, 45, 59, 100, 200]
  },
  {
    name: "hungry, helped by neighbours",
    ledger: [{ day: 0, points: 400 }, ...Array.from({ length: 40 }, (_, i) => ({ day: 130 + i, points: 0, aid: 0.02 }))],
    days: [129, 140, 170]
  }
]

/** 2026-01-01 as a calendar day number: where the weather samples start. */
const SAMPLE_DAY = Date.UTC(2026, 0, 1) / 86_400_000
const SAMPLE_SEEDS = [11, 4242, 90_001, 1_234_567, 2 ** 31 + 77]
const SAMPLE_AREAS: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 2], [2, 1]]
const SAMPLE_CHANCES: ReadonlyArray<ReadonlyArray<number>> = [[1], [1, 2], [5, 4242, 1, 3], [3, 20_792, 4242], [7, -1, 2 ** 31, 2 ** 32 + 5], [2, 0, 0, 0]]

/** Bumped whenever the same input could give a different town (the engine's rules or the official changed). */
export const ENGINE_VERSION = "ag-town-19"

const readStdin = async (): Promise<string> => {
  const chunks: Array<Buffer> = []
  for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks).toString("utf8")
}

type Request =
  | { readonly command: "advance"; readonly input: Omit<AdvanceInput, "save"> & { readonly saveGzB64: string | null } }
  | { readonly command: "describe" }
  | { readonly command: "name"; readonly seed: number; readonly tier: 0 | 1 | 2 | 3; readonly stem?: string }

const run = (request: Request): unknown => {
  switch (request.command) {
    case "describe":
      return {
        engineVersion: ENGINE_VERSION,
        saveWriterVersion: SAVE_WRITER_VERSION,
        engagement: ENGAGEMENT_RULES,
        engagementSamples: [
          { day: 84, ledger: Array.from({ length: 12 }, (_, week) => ({ day: week * 7, use: use(0, 1) })) },
          { day: 77, ledger: Array.from({ length: 12 }, (_, n) => ({ day: n * 7, use: use(150, 50_000_000) })) },
          { day: 200, ledger: Array.from({ length: 12 }, (_, n) => ({ day: n * 7, use: use(150, 50_000_000) })) },
          { day: 4, ledger: [{ day: 3, use: use(105, 35_000_000) }, { day: 4, use: use(105, 35_000_000) }] },
        ].map(sample => ({ ...sample, expected: engagementOf(sample.ledger, sample.day) })),
        charter: CHARTER,
        budgetMinutes: DEFAULT_BUDGET_MINUTES,
        maxHomes: MAX_HOMES,
        maxHouseholds: MAX_HOUSEHOLDS,
        maxMinutes: MAX_MINUTES,
        coinsPerPoint: COINS_PER_POINT,
        tiers,
        points: {
          activeDay: ACTIVE_DAY_POINTS,
          spend: SPEND_POINTS,
          work: WORK_POINTS,
          referenceCny: REFERENCE_CNY,
          referenceWork: REFERENCE_WORK,
          weights: WORK_WEIGHTS,
          typicalDay: TYPICAL_DAY_POINTS
        },
        upkeep: {
          power: UPKEEP_POWER,
          perHome: UPKEEP_PER_HOME,
          feedAnchorHomes: FEED_ANCHOR_HOMES,
          feedAnchorDays: FEED_ANCHOR_DAYS,
          halfLifeAnchorHomes: HALF_LIFE_ANCHOR_HOMES,
          halfLifeAnchorDays: HALF_LIFE_ANCHOR_DAYS,
          homesPerUnpaidPoint: HOMES_PER_UNPAID_POINT,
          granaryDays: GRANARY_DAYS,
          smallestHomes: SMALLEST_HOMES,
          recoveryShare: RECOVERY_SHARE,
          stockDays: STOCK_DAYS,
          sustainWindowDays: SUSTAIN_WINDOW_DAYS,
          thrivingVitality: THRIVING_VITALITY,
          hungryVitality: HUNGRY_VITALITY,
          famineVitality: FAMINE_VITALITY,
          abandonedBelowHomes: ABANDONED_BELOW_HOMES,
          risingShare: RISING_SHARE
        },
        samples: SAMPLE_POINTS.map((p) => ({ points: p, tier: tierOf(p).index, progress: progressFor(p), minutes: minutesFor(p), homes: homesFor(p), households: householdsFor(p) })),
        pointSamples: SAMPLE_USES.map(({ name, use }) => ({ name, use, points: pointsOf(use) })),
        upkeepSamples: SAMPLE_HOMES.map((homes) => ({ homes, upkeep: upkeepFor(homes), halfLifeDays: halfLifeDays(homes), cap: keptCap(homes) })),
        incomeSamples: SAMPLE_INCOMES.map((perDay) => ({ points: perDay, homes: sustainableHomes(perDay) })),
        conditionSamples: [
          { started: false, fed: false, rising: false, vitality: 0.1, kept: 0 },
          { started: true, fed: true, rising: false, vitality: 0.99, kept: 18 },
          { started: true, fed: true, rising: true, vitality: 0.6, kept: 11 },
          { started: true, fed: true, rising: false, vitality: 0.6, kept: 11 },
          { started: true, fed: false, rising: false, vitality: 1, kept: 18 },
          { started: true, fed: false, rising: false, vitality: 0.84, kept: 15 },
          { started: true, fed: false, rising: false, vitality: 0.39, kept: 7 },
          { started: true, fed: false, rising: false, vitality: 0.05, kept: 0.9 }
        ].map((u) => ({ ...u, condition: conditionFor(u) })),
        ledgerSamples: LEDGERS.map(({ name, ledger, days, capacityFrom }) => ({ name, ledger, ...(capacityFrom !== undefined ? { capacityFrom } : {}), answers: days.map((day) => ({ ...maintain(ledger, day, capacityFrom), day })) })),
        weather: {
          areaCells: AREA_CELLS, persist: PERSIST, memory: MEMORY, spellDays: SPELL_DAYS, droughtWetDays: DROUGHT_WET_DAYS,
          floodDownpours: FLOOD_DOWNPOURS, typhoonMonths: TYPHOON_MONTHS, skies: SKIES, climate: CLIMATE, disasters: DISASTERS
        },
        temperament: {
          termDays: TERM_DAYS,
          list: temperaments.map((t) => ({
            ...t, huddleHours: huddleHours(t), reserveShare: reserveShare(t), noticeChance: noticeChance(t), slipChance: slipChance(t),
            rebuildPace: rebuildPace(t), keepsWatches: keepsWatches(t), preparedFactor: preparedFactor(t)
          }))
        },
        chanceSamples: SAMPLE_CHANCES.map((parts) => ({ parts, value: chance(...parts) })),
        weatherSamples: SAMPLE_AREAS.flatMap((area) => Array.from({ length: 147 }, (_, i) => SAMPLE_DAY + i * 5).map((day) => ({ day, area, weather: weatherOn(day, area[0], area[1]) }))),
        disasterSamples: SAMPLE_SEEDS.flatMap((seed) =>
          Array.from({ length: 730 }, (_, i) => SAMPLE_DAY + i)
            .map((day) => ({ seed, day, area: [seed % 3, (seed >>> 3) % 3] as const }))
            .map((s) => ({ ...s, strike: disasterOn(s.seed, weatherOn(s.day, s.area[0], s.area[1])) }))
            .filter((s, i) => s.strike !== null || i % 61 === 0)
        ),
        temperamentSamples: SAMPLE_SEEDS.flatMap((seed) =>
          tiers.map((t) => t.index).flatMap((tier) => [0, 100, 200, 400].map((offset) => {
            const day = SAMPLE_DAY + offset
            const term = termOf(seed, day)
            return { seed, tier, day, term, termStart: termStart(seed, term), temperament: temperamentOf(seed, tier, term).id }
          }))
        ),
        stems: stems()
      }
    case "name":
      return { name: nameOf(request.seed, request.tier, request.stem) }
    case "advance": {
      const { saveGzB64, ...rest } = request.input
      const save = saveGzB64 ? gunzipSync(Buffer.from(saveGzB64, "base64")).toString("utf8") : null
      const output = advance({ ...rest, save })
      const { save: text, ...summary } = output
      return { engineVersion: ENGINE_VERSION, ...summary, saveGzB64: gzipSync(Buffer.from(text, "utf8"), { level: 9 }).toString("base64") }
    }
  }
}

const main = async () => {
  const text = await readStdin()
  const request = JSON.parse(text) as Request
  const answer = run(request)
  process.stdout.write(JSON.stringify({ ok: true, result: answer }))
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
  process.exitCode = 1
})
