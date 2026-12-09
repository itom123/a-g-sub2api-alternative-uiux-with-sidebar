import { readFileSync } from 'node:fs'
import type { TownAtlasReply } from '../src/api/townAtlas'
import { TERRAINS, type AtlasRoute } from '../src/components/town/atlas/atlasContract'

// Synthetic API contract fixtures, never real customer accounts or server world secrets.
export function worldFixture(): { customer: TownAtlasReply; admin: TownAtlasReply; route: AtlasRoute } {
  if (process.env.TOWN_ATLAS_PUBLIC_FIXTURE) return JSON.parse(readFileSync(process.env.TOWN_ATLAS_PUBLIC_FIXTURE, 'utf8'))
  const size = 144
  const customer: TownAtlasReply = { enabled: true, ready: true, weather: 'rain', day: 20795, atlas: {
    provenance: 'live', generator: { id: 'ag-world-1', version: 1 }, unit: 'cell', size,
    terrain: Array.from({ length: size * size }, (_, i) => TERRAINS[(Math.floor(i / size / 16) + Math.floor(i % size / 18)) % TERRAINS.length]!),
    elevation: Array(size * size).fill(.4), rivers: [[[52, 40], [52, 60], [54, 80], [54, 95]]], roads: [[[54, 54], [88, 54], [88, 88]]],
    counties: Array.from({ length: 9 }, (_, i) => ({ id: i === 4 ? 'legacy' : `county-${i}`, name: `County ${i + 1}`, origin: [i % 3 * 48, Math.floor(i / 3) * 48] as [number, number], size: 48, legacy: i === 4 })),
    towns: [{ id: 'own-town', name: '青溪村', tier: 1, condition: 'thriving', at: [54, 54], county: 'legacy', mine: true },
      { id: 'near-town', name: 'Stonewater Cooperative', tier: 3, condition: 'hungry', at: [88, 54], county: 'legacy' }],
    deposits: [{ id: 'known-stone', kind: 'stone', knowledge: 'surveyed', at: [56, 55], band: 'large' },
      { id: 'trade-iron', kind: 'iron', knowledge: 'traded', area: { at: [86, 58], radius: 4 }, band: ['medium', 'rich'] }],
  } }
  const admin = structuredClone(customer)
  admin.atlas!.towns.forEach(town => { town.mine = false })
  admin.atlas!.deposits = [{ id: 'known-stone', kind: 'stone', knowledge: 'surveyed', at: [56, 55], band: 'large' }, { id: 'trade-iron', kind: 'iron', knowledge: 'surveyed', at: [87, 57], band: 'rich' }]
  return { customer, admin, route: { from: 'own-town', to: 'near-town', cells: Array.from({ length: 35 }, (_, i) => [54 + i, 54]), hours: 12.5, weather: 'rain', model: 'ag-network-1', distance: 34,
    mode: 'cart', freight: 19, load: 20, trips: 1, amount: 10,
    ways: [{ mode: 'air', vessel: 'biplane', hours: 2.5, freight: 98, load: 8, trips: 2 }, { mode: 'cart', hours: 12.5, freight: 19, load: 20, trips: 1 }] } }
}
