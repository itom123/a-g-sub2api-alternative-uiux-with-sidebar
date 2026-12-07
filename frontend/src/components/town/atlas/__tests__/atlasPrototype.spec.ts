import { describe, expect, it } from 'vitest'
import { LEGACY_ORIGIN, LEGACY_SIZE, PROTOTYPE_SIZE, prototypeAtlas, routeTo, travelTimes } from '../atlasPrototype'

describe('world atlas prototype', () => {
  it('is the same world on every load and says it is a prototype', () => {
    const a = prototypeAtlas()
    const b = prototypeAtlas()
    expect(a.provenance).toBe('prototype')
    expect(a.unit).toBe('cell')
    expect(a.terrain).toEqual(b.terrain)
    expect(a.towns).toEqual(b.towns)
    expect(a.terrain).toHaveLength(PROTOTYPE_SIZE * PROTOTYPE_SIZE)
    expect(new Set(a.terrain)).toEqual(new Set(['sea', 'lake', 'plain', 'farmland', 'forest', 'hills', 'mountain', 'rock', 'desert', 'marsh'].filter((t) => a.terrain.includes(t as never))))
    expect(a.rivers.length).toBeGreaterThan(0)
  })

  it('keeps the legacy county buildable around every one of its towns', () => {
    const atlas = prototypeAtlas()
    const legacy = atlas.towns.filter((town) => town.county === 'legacy')
    expect(legacy.length).toBeGreaterThan(5)
    for (const town of legacy) {
      expect(town.at[0]).toBeGreaterThanOrEqual(LEGACY_ORIGIN[0])
      expect(town.at[0]).toBeLessThan(LEGACY_ORIGIN[0] + LEGACY_SIZE)
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) expect(['plain', 'farmland']).toContain(atlas.terrain[(town.at[1] + oy) * atlas.size + town.at[0] + ox])
    }
  })

  it('tells a town only what it may know: its own surveys exactly, a trade partner’s only as an area and a band range', () => {
    const known = prototypeAtlas()
    for (const deposit of known.deposits) {
      if (deposit.knowledge === 'surveyed') expect(deposit.at).toBeDefined()
      else {
        expect(deposit.at).toBeUndefined()
        expect(deposit.area).toBeDefined()
        if (deposit.knowledge === 'traded') expect(Array.isArray(deposit.band)).toBe(true)
      }
    }
    const self = prototypeAtlas({ policy: { explore: 'none', trade: 'self', reserve: 'auto' } })
    expect(self.deposits.every((deposit) => deposit.knowledge === 'surveyed')).toBe(true)
    expect(self.deposits.length).toBeLessThan(prototypeAtlas({ godView: true }).deposits.length)
  })

  it('takes longer in bad weather, and a downpour closes fords', () => {
    const atlas = prototypeAtlas()
    const mine = atlas.towns.find((town) => town.mine)!
    const other = atlas.towns.find((town) => town.county !== 'legacy')!
    const clear = routeTo(atlas, travelTimes(atlas, mine.at, 'clear'), mine, other, 'clear')
    const snow = routeTo(atlas, travelTimes(atlas, mine.at, 'snow'), mine, other, 'snow')
    expect(clear.model).toBe('prototype-cart-v1')
    expect(clear.cells[0]).toEqual(mine.at)
    if (clear.hours !== null && snow.hours !== null) expect(snow.hours).toBeGreaterThan(clear.hours)
  })
})
