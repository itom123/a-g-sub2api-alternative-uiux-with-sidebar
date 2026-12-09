import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import TownLedger from '../TownLedger.vue'
import type { TownLedger as Figures } from '../town'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const figures: Figures = {
  homes: 40, people: { settlers: 60, citizens: 200, burghers: 0, total: 260 }, labour: { jobs: 66, employed: 60 },
  needs: [{ need: 'food', met: 9, of: 10 }, { need: 'bread', met: 10, of: 30 }],
  larder: { stored: 60, eaten: 72, rotted: 4 }, stores: [{ good: 'planks', amount: 63 }, { good: 'wheat', amount: 193 }], spirit: 40,
  sectors: { 1: 17, 2: 12, 3: 6 }, works: { building: 0, idle: 1, working: 23, starved: 6, blocked: 5, unstaffed: 0, unconnected: 0, paused: 0 },
  sites: 2, sick: 1, burning: 0, fields: 55, parks: 12, ruins: 0,
}
const policy = { id: 'grain', zh: '以粮为纲', en: 'Grain first', works: [{ kind: 'orchard', zh: '果园', en: 'Orchard', sector: 1 as const }, { kind: 'tractorStation', zh: '拖拉机站', en: 'Tractor station', sector: 2 as const }] }
const waiting = [
  { kind: 'oilField', zh: '油田', en: 'Oil field', sector: 2 as const, needs: { slot: 'industry' as const, level: 1 } },
  { kind: 'reservoir', zh: '水库', en: 'Reservoir', sector: 2 as const, needs: { slot: 'waterworks' as const, level: 2 } },
  { kind: 'school', zh: '学校', en: 'School', sector: 3 as const, needs: { slot: 'services' as const, level: 1 } },
  { kind: 'cinema', zh: '电影院', en: 'Cinema', sector: 3 as const },
]

describe('TownLedger', () => {
  it('lists the line’s works still to come, each with the rating it waits for (the 编制 keeps the plan honest)', () => {
    const zhWrapper = mount(TownLedger, { props: { ledger: figures, policy: { ...policy, waiting }, locale: 'zh' }, global: { plugins: [i18n] } })
    const row = zhWrapper.get('[data-row="waiting"]').text()
    expect(row).toContain('规划工程 · 待建')
    expect(row).toContain('油田 需工业 1 级')
    expect(row).toContain('水库 需水利 2 级')
    expect(row).toContain('学校 随用量增长')
    expect(row).toContain('电影院 待工程名额')
    expect(zhWrapper.get('[data-row="planned"]').text()).toContain('规划工程 · 已建')
    // An older viewer reports no waiting works: no empty block.
    const old = mount(TownLedger, { props: { ledger: figures, policy, locale: 'zh' }, global: { plugins: [i18n] } })
    expect(old.find('[data-row="waiting"]').exists()).toBe(false)
  })
  it('identifies the authoritative settlement and does not invent a timestamp for old responses', () => {
    const props = { ledger: figures, locale: 'zh' }
    const wrapper = mount(TownLedger, { props: { ...props, settledAt: '2026-12-07T20:00:00Z' }, global: { plugins: [i18n] } })
    expect(wrapper.get('[data-testid="town-ledger-settled"] time').attributes('datetime')).toBe('2026-12-07T20:00:00Z')
    expect(wrapper.get('[data-testid="town-ledger-settled"]').text()).toContain('不计入可用库存')
    const old = mount(TownLedger, { props, global: { plugins: [i18n] } })
    expect(old.find('time').exists()).toBe(false)
    expect(old.get('[data-testid="town-ledger-settled"]').text()).not.toContain('Invalid Date')
  })
  it('shows the whole town’s figures in the period’s words, with its policy line and planned works', () => {
    const wrapper = mount(TownLedger, { props: { ledger: figures, policy, locale: 'zh' }, global: { plugins: [i18n] } })
    expect(wrapper.get('[data-testid="town-policy"]').text()).toContain('以粮为纲')
    expect(wrapper.get('[data-row="people"]').text()).toContain('260 人 · 40 户')
    expect(wrapper.get('[data-row="people"]').text()).toContain('社员 60 · 职工 200')
    expect(wrapper.get('[data-row="labour"]').text()).toContain('出工 60 / 用工 66')
    expect(wrapper.get('[data-row="labour"] .ag-meter').attributes('data-tone')).toBe('warn')
    expect(wrapper.get('[data-row="spirit"]').text()).toContain('平稳')
    expect(wrapper.get('[data-row="larder"]').text()).toContain('存粮 60 份')
    expect(wrapper.get('[data-row="larder"]').text()).toContain('霉坏 4 份')
    expect(wrapper.get('[data-row="sectors"]').text()).toContain('农林牧渔 17')
    // Never the 1985 statistical terms in the town's own words.
    expect(wrapper.text()).not.toMatch(/第[一二三]产业/)
    expect(wrapper.get('[data-row="works"]').text()).toContain('等原料 6')
    expect(wrapper.get('[data-row="works"]').text()).toContain('在建 2')
    expect(wrapper.get('[data-row="works"]').text()).not.toContain('缺劳力', 'states with none are left out')
    expect(wrapper.get('[data-row="needs"]').text()).toContain('细粮')
    expect(wrapper.get('[data-row="stores"]').text()).toContain('小麦 193')
    expect(wrapper.get('[data-row="planned"]').text()).toContain('拖拉机站')
    expect(wrapper.text()).toContain('病号 1 户')
    expect(wrapper.text()).not.toContain('¥')
  })

  it('waits for the town to be drawn', () => {
    const wrapper = mount(TownLedger, { props: { ledger: null, locale: 'zh' }, global: { plugins: [i18n] } })
    expect(wrapper.text()).toContain('小镇画好后显示台账')
  })
})
