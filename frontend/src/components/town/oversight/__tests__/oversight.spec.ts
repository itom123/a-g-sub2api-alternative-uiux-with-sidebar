import { describe, expect, it } from 'vitest'
import { checksMet, conditionFill, conditionShares, pageSpan, placeBins, pointsScale, rankOf, selectionPlace, shortCount, stageShares, stepFrom, tickLabel, tierZones, townParam } from '../oversight'

const aggregate = { customers: 10, founded: 8, unfounded: 2, catchingUp: 0, conditions: { thriving: 5, hungry: 2, famine: 1 }, tiers: [3, 3, 1, 1], stages: { starting: 2, growing: 4, prosperous: 2 }, stagesCounted: 8, points: { total: 0, median: 0, p90: 0, max: 0, bins: [] }, homes: 0, residents: 0, buildings: 0, problems: 0, complete: true }

describe('county oversight rules', () => {
  it('shares every customer of the scope, the ones without a town last, so the strip adds up to the population', () => {
    const shares = conditionShares(aggregate)
    expect(shares.at(-1)).toEqual({ key: 'unfounded', count: 2, share: 0.2 })
    expect(shares.reduce((sum, row) => sum + row.count, 0)).toBe(10)
    expect(shares.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1)
    // A condition the page has no word for still counts.
    expect(conditionShares({ ...aggregate, conditions: { ...aggregate.conditions, flooded: 1 } as never }).some((row) => row.key === 'flooded')).toBe(true)
    expect(stageShares(aggregate).map((row) => row.count)).toEqual([2, 4, 0, 2])
  })

  it('colours only troubled towns with signals', () => {
    expect(conditionFill('thriving')).toBe('good')
    expect(conditionFill('hungry')).toBe('warn')
    expect(conditionFill('famine')).toBe('crit')
    expect(conditionFill('ruined')).toBe('crit-hatched')
    expect(conditionFill('unfounded')).toBe('none')
  })

  it('places every points mark on one log axis that holds the largest town', () => {
    const scale = pointsScale(1_030_000)
    expect(scale.at(0)).toBe(0)
    expect(scale.at(scale.top)).toBeCloseTo(1)
    expect(scale.at(150)).toBeLessThan(scale.at(1500))
    expect(scale.at(Number.NaN)).toBe(0)
    expect(scale.at(5e9)).toBe(1)
    const bins = placeBins([{ from: 0, to: 15, towns: 1 }, { from: 15, to: 50, towns: 4 }, { from: 500000, to: null, towns: 2 }], scale)
    expect(bins[1]!.height).toBe(1)
    expect(bins[0]!.x1).toBeCloseTo(bins[1]!.x0)
    const zones = tierZones([0, 150, 1500, 15000], [3, 3, 1, 1], scale)
    expect(zones.map((zone) => zone.towns)).toEqual([3, 3, 1, 1])
    expect(zones.at(-1)!.x1).toBeCloseTo(1)
  })

  it('reads figures short and ticks shorter', () => {
    expect(shortCount(9999, 'en')).toBe('9,999')
    expect(shortCount(1_034_501, 'en')).toBe('1.03M')
    expect(tickLabel(150)).toBe('150')
    expect(tickLabel(1500)).toBe('1.5K')
    expect(tickLabel(15000)).toBe('15K')
  })

  it('keeps the selection by id and says where it stands', () => {
    const items = [{ userId: 1 }, { userId: 2 }]
    expect(selectionPlace(null, items, false)).toBe('none')
    expect(selectionPlace(2, items, false)).toBe('listed')
    expect(selectionPlace(9, items, false)).toBe('outside')
    expect(selectionPlace(2, items, true)).toBe('missing')
    expect(stepFrom(1, items, 1)).toBe(2)
    expect(stepFrom(2, items, 1)).toBeNull()
    expect(stepFrom(9, items, 1)).toBe(1)
    expect(stepFrom(null, items, -1)).toBe(2)
    expect(townParam('12')).toBe(12)
    expect(townParam(['7'])).toBe(7)
    for (const bad of ['0', '-1', '1e3', 'x', '99999999999999999999', undefined]) expect(townParam(bad)).toBeNull()
  })

  it('ranks rows across pages and spans them', () => {
    expect(rankOf(2, 0)).toBe(51)
    expect(pageSpan(2, 14)).toEqual([51, 64])
    expect(pageSpan(1, 0)).toBeNull()
    expect(checksMet(undefined)).toEqual([false, false, false, false, false, false])
  })
})
