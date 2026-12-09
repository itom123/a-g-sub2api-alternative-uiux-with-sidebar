import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import TownLand from '../TownLand.vue'
import type { TownLand as Land } from '@/api/town'

const i18n = (locale: 'zh' | 'en') => createI18n({ legacy: false, locale, messages: { zh, en } })
const river: Land = { kind: 'riverPlain', fertility: 1.6, water: 1.5, timber: 0.9, stone: 0.7, fish: 1.2, harshness: 0.19, river: true, coast: false, lake: true, drawn: false,
  livelihood: { homes: 80, fed: 0.95, provided: 0.6, sick: 0.05 } }
const desert: Land = { kind: 'desert', fertility: 0.5, water: 0.3, timber: 0.32, stone: 0.9, fish: 0.3, harshness: 0.94, river: false, coast: false, lake: false, drawn: true }

describe('TownLand', () => {
  it('names a kind land, what lies by it, its yields, and how the town lives on it', () => {
    const w = mount(TownLand, { props: { land: river }, global: { plugins: [i18n('zh')] } })
    expect(w.get('[data-testid="town-land-kind"]').text()).toBe('河谷平原')
    expect(w.text()).toContain('临河')
    expect(w.text()).toContain('近湖')
    expect(w.text()).not.toContain('临海')
    expect(w.get('[data-yield="fertility"]').text()).toContain('×1.60')
    expect(w.get('[data-testid="town-land-harshness"]').text()).toBe('地利好：放任不管也能温饱。')
    expect(w.get('[data-testid="town-land"]').attributes('data-tone')).toBe('good')
    expect(w.get('[data-testid="town-livelihood"]').text()).toBe('温饱 95% · 供应齐备 60% · 病户 5%')
    expect(w.text()).toContain('地形来自县域地图')
  })
  it('warns on harsh land, marks the weak yields, and says when the land was drawn from the seed', () => {
    const w = mount(TownLand, { props: { land: desert }, global: { plugins: [i18n('en')] } })
    expect(w.get('[data-testid="town-land-kind"]').text()).toBe('Desert')
    expect(w.get('[data-testid="town-land"]').attributes('data-tone')).toBe('warn')
    expect(w.get('[data-testid="town-land-harshness"]').text()).toContain('Harsh land')
    expect(w.get('[data-testid="town-land-harshness"] svg').exists()).toBe(true)
    expect(w.get('[data-yield="water"] .ag-meter').attributes('data-tone')).toBe('warn')
    expect(w.find('[data-testid="town-livelihood"]').exists()).toBe(false)
    expect(w.text()).toContain('Not yet placed on the county map')
  })
  it('shows the land drawn into the town, its quay and airfield, and its shipments with a watch control', async () => {
    const land: Land = { ...river, plan: { kind: 'riverPlain', blocked: 0.2, cells: { land: 2206, river: 228, lake: 145, field: 743 }, river: { width: 5, navigable: true }, coast: false, bridges: 2,
      water: { kind: 'wharf', on: 'river', berths: 1, quay: 8, outer: false, narrowest: 5, vessel: 3.8 }, air: { kind: 'airstrip', length: 28, outer: false } } }
    const journeys = [{ id: 't1:1', mode: 'barge' as const, out: false, departsAt: '2026-12-09T01:00:00Z', arrivesAt: '2026-12-09T05:30:00Z', bearing: 3.14 }]
    const w = mount(TownLand, { props: { land, journeys }, global: { plugins: [i18n('zh')] } })
    expect(w.get('[data-testid="town-land-blocked"]').text()).toContain('20%')
    expect(w.get('[data-testid="town-land-river"]').text()).toBe('河宽约 50 米，可通驳船；桥 2 座')
    expect(w.get('[data-testid="town-land-cells"]').text()).toContain('河道 10%')
    expect(w.get('[data-testid="town-land-water"]').text()).toBe('码头（内河）· 岸线 8 格 · 泊位 1 个 · 可泊 35 米船')
    expect(w.get('[data-testid="town-land-air"]').text()).toBe('简易机场 · 跑道约 275 米')
    expect(w.get('[data-testid="town-journeys"]').text()).toContain('驳船 · 邻镇运来')
    await w.get('[data-testid="town-journey-watch-t1:1"]').trigger('click')
    expect(w.emitted('replay')).toEqual([['t1:1', 'arrival']])
    // A landing's sampan by sea: named as the craft it is, with what it carries, its loads and the freight paid.
    const sea = mount(TownLand, { props: { land, journeys: [{ id: 't2:1', mode: 'ship' as const, out: true, departsAt: '2026-12-09T01:00:00Z', arrivesAt: '2026-12-09T13:48:00Z', bearing: 1,
      vessel: 'sampan' as const, cargo: [{ good: 'stone', amount: 8 }], load: 12, trips: 1, freight: 28, paid: 28 }] }, global: { plugins: [i18n('zh')] } })
    const row = sea.get('[data-testid="town-journeys"] li')
    expect(row.attributes('data-vessel')).toBe('sampan')
    expect(row.text()).toContain('舢板 · 发往邻镇')
    expect(row.text()).not.toContain('货轮')
    expect(row.get('[data-testid="town-journey-cargo"]').text()).toBe('石料 ×8')
    expect(row.get('[data-testid="town-journey-load"]').text()).toBe('每趟 12 · 共 1 趟 · 运费 28 币（已付 28）')
    const air = mount(TownLand, { props: { land, journeys: [{ id: 't3:1', mode: 'air' as const, out: false, departsAt: '2026-12-09T01:00:00Z', arrivesAt: '2026-12-09T04:35:00Z', bearing: 1,
      vessel: 'biplane' as const, cargo: [{ good: 'stone', amount: 8 }], load: 8, trips: 1, freight: 121, paid: 121 }] }, global: { plugins: [i18n('en')] } })
    expect(air.get('[data-testid="town-journeys"] li').text()).toContain('Biplane · From a neighbour')
    expect(air.get('[data-testid="town-journey-load"]').text()).toBe('8 a trip · 1 trips · freight 121 coins (121 paid)')
    const none = mount(TownLand, { props: { land: { ...desert, plan: { kind: 'desert', blocked: 0.46, coast: false, bridges: 0, waterWhy: 'noWater', airWhy: 'room' } } }, global: { plugins: [i18n('en')] } })
    expect(none.get('[data-testid="town-land-water"]').text()).toBe('No navigable water nearby: goods go by road.')
    expect(none.get('[data-testid="town-land-air"]').text()).toBe('No free stretch of level ground for a runway.')
    expect(none.find('[data-testid="town-journeys"]').exists()).toBe(false)
  })
})
