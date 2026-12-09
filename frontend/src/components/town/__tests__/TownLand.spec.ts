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
})
