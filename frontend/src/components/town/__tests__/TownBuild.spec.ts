import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import TownBuild from '../TownBuild.vue'
import type { TownPaletteKind } from '../town'

const i18n = (locale: 'zh' | 'en') => createI18n({ legacy: false, locale, messages: { zh, en } })
const palette: TownPaletteKind[] = [
  { kind: 'firewatch', size: 2, coins: 70, materials: { planks: 3 }, unlock: { residents: 0, citizens: 0 }, locked: false },
  { kind: 'market', size: 2, coins: 120, materials: { planks: 6, stone: 2 }, unlock: { residents: 0, citizens: 0 }, locked: false },
  { kind: 'hospital', size: 3, coins: 400, materials: { planks: 10, stone: 10, tools: 2 }, unlock: { residents: 0, citizens: 40 }, locked: true },
]
const quota = { version: 1, kinds: [{ kind: 'firewatch', sector: 3 as const, used: 1, cap: 2 }, { kind: 'market', sector: 3 as const, used: 2, cap: 2 }], sectors: [], ratings: { industry: { level: 0, heavy: 0, heavyCap: 0 }, power: { level: 0 }, waterworks: { level: 0, farms: 0 } } }

describe('TownBuild', () => {
  it('lists what can be built with its cost and 编制, and what is locked or full', () => {
    const w = mount(TownBuild, { props: { palette, quota }, global: { plugins: [i18n('zh')] } })
    const fire = w.get('[data-kind="firewatch"]')
    expect(fire.attributes('data-state')).toBe('ok')
    expect(fire.text()).toContain('70 币 · 木板 3')
    expect(fire.text()).toContain('编制 1/2')
    expect(w.get('[data-kind="market"]').attributes('data-state')).toBe('full')
    expect(w.get('[data-kind="market"] button').attributes('disabled')).toBeDefined()
    expect(w.get('[data-kind="hospital"]').text()).toContain('需 40 工人户')
  })
  it('puts a tool in hand, takes it back on a second tap, and puts it away on close', async () => {
    const w = mount(TownBuild, { props: { palette, quota }, global: { plugins: [i18n('en')] } })
    await w.get('[data-kind="firewatch"] button').trigger('click')
    await w.get('[data-tool="road"]').trigger('click')
    await w.get('[data-tool="road"]').trigger('click')
    await w.get('[data-testid="town-build-close"]').trigger('click')
    expect(w.emitted('tool')).toEqual([[{ tool: 'place', kind: 'firewatch' }], [{ tool: 'road' }], [null], [null]])
    expect(w.emitted('close')).toHaveLength(1)
  })
})
