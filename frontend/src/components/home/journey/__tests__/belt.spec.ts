import { describe, expect, it } from 'vitest'
import { FACING, HALF, PACE, print, ROUND, stand, STEP, WORDS } from '../belt'

const times = Array.from({ length: Math.round(ROUND * 100) }, (_, i) => i / 100)

describe('the slogans on the earth', () => {
  it('closes without a seam: one round is one whole turn of the earth', () => {
    expect(stand(0).lon - stand(ROUND).lon).toBeCloseTo(360, 6)
    expect(stand(0).lat).toBe(stand(ROUND).lat)
    // Between the last slogan and the first the earth is alone.
    expect(print(0)).toBeUndefined()
    expect(print(ROUND - 1e-6)).toBeUndefined()
  })
  it('shows each slogan once, in order, for the same time', () => {
    const seen = new Map<string, number>()
    for (const at of times) { const now = print(at); if (now) seen.set(now.key, (seen.get(now.key) ?? 0) + 0.01) }
    expect([...seen.keys()]).toEqual([...WORDS])
    for (const long of seen.values()) expect(long).toBeCloseTo(HALF * 2, 1)
  })
  it('turns them with the ground: a slogan keeps its place on the earth', () => {
    WORDS.forEach((_, i) => {
      const places = [-2, -0.7, 0, 1.3, 2.4].map((from) => { const at = FACING + i * STEP + from; return stand(at).lon + print(at)!.away })
      for (const place of places) expect(place).toBeCloseTo(places[0]!, 6)
      expect(print(FACING + i * STEP)!.away).toBeCloseTo(0, 6)
    })
    expect(HALF * PACE).toBeLessThan(26)
  })
  it('lets them come out of signs and vanish into signs, and stand clear in between', () => {
    const at = (from: number) => print(FACING + from)!
    for (const from of [-HALF + 0.01, HALF - 0.01]) expect(at(from)).toMatchObject({ shown: 0, told: 0 })
    for (const from of [-HALF + 0.3, HALF - 0.45]) expect(at(from).storm).toBeGreaterThan(0.9)
    for (const from of [-1.3, 0, 1.7]) expect(at(from)).toMatchObject({ storm: 0, shown: 1, told: 1, tear: 0 })
  })
})
