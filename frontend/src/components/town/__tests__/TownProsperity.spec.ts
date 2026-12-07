import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import TownProsperity from '../TownProsperity.vue'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import type { TownProsperity as Prosperity } from '@/api/town'

const value: Prosperity = { stage: 'starting', contribution30: .001, qualifyingWeeks: 0, lifetimeWeeks: 0, commitment: 0, tenureDays: 0,
  workplaces: 0, requiredContribution: 4800, requiredWeeks: 4,
  requiredWeekContribution: 560, requiredTenure: 28, requiredHomes: 160, requiredResidents: 320, requiredWorkplaces: 24,
  checks: { volume: false, continuity: false, construction: false, production: false, infrastructure: false, supply: true } }
describe('development achievement is distinct from basic supplies', () => {
  it('shows a lightly used town taking root with unmet prosperity criteria even when supplies are paid', () => {
    const wrapper = mount(TownProsperity, { props: { value, locale: 'zh' }, global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh } })] } })
    expect(wrapper.get('header strong').text()).toBe('起步建设')
    expect(wrapper.findAll('li[data-met="false"]')).toHaveLength(5)
    expect(wrapper.get('details').text()).toContain('4,800')
    expect(wrapper.text()).toContain('<0.01')
    expect(wrapper.text()).not.toContain('CNY')
  })
  it('renders the server-verified prosperous stage and earned facilities in English', () => {
    const prosperous = { ...value, stage: 'prosperous' as const, contribution30: 24000, commitment: 4,
      qualifyingWeeks: 12, checks: { volume: true, continuity: true, construction: true, production: true, infrastructure: true, supply: true } }
    const wrapper = mount(TownProsperity, { props: { value: prosperous, locale: 'en-US' }, global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
    expect(wrapper.get('header strong').text()).toBe('Prosperous production')
    expect(wrapper.text()).toContain('Level 4')
    expect(wrapper.findAll('li[data-met="false"]')).toHaveLength(0)
  })
})
