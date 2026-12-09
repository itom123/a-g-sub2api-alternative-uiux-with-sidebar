import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import TownInspector from '../TownInspector.vue'
import type { TownInspection } from '../town'

const i18n = (locale: 'zh' | 'en') => createI18n({ legacy: false, locale, messages: { zh, en } })
const render = (inspection: TownInspection, locale: 'zh' | 'en' = 'zh') =>
  mount(TownInspector, { props: { inspection, seat: locale === 'zh' ? '大队部' : 'Brigade office', locale }, global: { plugins: [i18n(locale)] } })

const keep = { condition: 0.9, fire: 0.05, health: 0.4, order: 0.7, burning: false }
const mill = {
  type: 'building', id: 7, kind: 'mill', sector: 2, level: 1, hall: false, status: 'starved',
  staff: { needed: 4, assigned: 3 }, makes: { input: 'wheat', inputs: 2, output: 'flour', batch: 1, seconds: 4, progress: 0.5, made: 1234 },
  serves: null, stock: [{ good: 'flour', amount: 6 }], cap: 8, carriers: 2, site: null, ...keep,
} as const

describe('TownInspector', () => {
  it('reads a workplace’s kind against the town’s 编制, and nothing for a home', () => {
    const quota = mount(TownInspector, { props: { inspection: mill as unknown as TownInspection, seat: '大队部', locale: 'zh', quota: { used: 3, cap: 4 } }, global: { plugins: [i18n('zh')] } })
    expect(quota.get('[data-row="quota"]').text()).toContain('编制')
    expect(quota.get('[data-row="quota"]').text()).toContain('同类 3/4 处')
    expect(quota.get('[data-row="quota"]').attributes('data-tone')).toBeUndefined()
    const english = mount(TownInspector, { props: { inspection: mill as unknown as TownInspection, seat: 'Brigade office', locale: 'en', quota: { used: 3, cap: 4 } }, global: { plugins: [i18n('en')] } })
    expect(english.get('[data-row="quota"]').text()).toContain('3 of 4 of this kind')
    expect(render(mill as unknown as TownInspection).find('[data-row="quota"]').exists()).toBe(false)
  })
  it('shows actual pump supplies and per-site consumption without inventing fuel in legacy saves', () => {
    const mine = { ...mill, kind: 'mine', environment: { day: 20795, water: .1, rate: 1, reason: 'noFuel', pumpLevel: 2, powered: true, tools: false, fuel: false, fuelUsed: 1.25, toolsUsed: .125, pumping: false } } as unknown as TownInspection
    const chinese = render(mine)
    expect(chinese.get('[data-row="mine-drainage"]').text()).toContain('等待木材燃料')
    expect(chinese.get('[data-row="mine-drainage"]').text()).toContain('木材 1.25、工具 0.125')
    const english = render(mine, 'en')
    expect(english.get('[data-row="mine-drainage"]').text()).toContain('Awaiting repair tools')
    expect(english.get('[data-row="mine-drainage"]').text()).toContain('1.25 wood fuel, 0.125 repair tools')
  })
  it('shows authoritative mine water, capacity and drainage causes in both languages', () => {
    const mine = { ...mill, kind: 'mine', status: 'paused', environment: { day: 20795, water: .8, rate: 0, reason: 'recovering', pumpLevel: 3, powered: true, tools: true, pumping: true } } as unknown as TownInspection
    const wrapper = render(mine)
    expect(wrapper.get('[data-row="mine-water"]').text()).toContain('抽排恢复中')
    expect(wrapper.get('[data-row="mine-water"]').text()).toContain('当前作业能力 0%')
    expect(wrapper.get('[data-row="mine-drainage"]').text()).toContain('排水设备 3 级')
    expect(wrapper.get('[data-row="mine-drainage"]').text()).toContain('正在抽排')
    expect(wrapper.get('[data-row="mine-water"] .ag-meter').attributes('data-tone')).toBe('crit')
    const english = render(mine, 'en')
    expect(english.get('[data-row="mine-water"]').text()).toContain('Draining before reopening')
    expect(english.get('[data-row="mine-drainage"]').text()).toContain('Power service available')
    expect(render(mill as unknown as TownInspection).find('[data-row="mine-water"]').exists()).toBe(false)
  })
  it('reads a workplace in the period’s words: its sector, hands at work, what it makes and holds, and its risks', () => {
    const wrapper = render(mill as unknown as TownInspection)
    expect(wrapper.get('[data-testid="town-inspector-title"]').text()).toBe('碾坊')
    expect(wrapper.text()).toContain('工矿制造 · 第 1 次扩建')
    expect(wrapper.text()).toContain('等原料')
    expect(wrapper.get('[data-row="staff"]').text()).toContain('3/4 人')
    expect(wrapper.get('[data-row="makes"]').text()).toContain('2 小麦 → 1 面粉')
    expect(wrapper.get('[data-row="makes"]').text()).toContain('每 4 秒一批')
    expect(wrapper.get('[data-row="makes"]').text()).toContain('累计 1,234')
    expect(wrapper.get('[data-row="stock"]').text()).toContain('面粉 6')
    expect(wrapper.get('[data-row="stock"]').text()).toContain('运输员 2 人')
    const keeping = wrapper.get('[data-row="keeping"]')
    expect(keeping.text()).toContain('完好90%')
    expect(keeping.find('[data-tone="crit"]').text()).toContain('治安')
    expect(keeping.find('[data-tone="warn"]').text()).toContain('卫生')
    // No money, no game words.
    for (const word of ['¥', '金币', '王室', '传教士']) expect(wrapper.text()).not.toContain(word)
  })

  it('names the hall by the town’s seat, and a home by its household and needs', () => {
    const hall = render({ ...mill, kind: 'townhall', hall: true, status: 'working', makes: null, serves: 'goods', staff: { needed: 0, assigned: 0 } } as unknown as TownInspection)
    expect(hall.get('[data-testid="town-inspector-title"]').text()).toBe('大队部')
    expect(hall.text()).toContain('配送日用品')
    expect(hall.find('[data-row="staff"]').exists()).toBe(false)
    const home = render({ type: 'home', id: 9, tier: 2, residents: 8, crew: 'citizens', sick: true, site: null, ...keep,
      needs: [{ need: 'bread', met: true, left: 0.6 }, { need: 'cloth', met: true, left: 0.1 }, { need: 'faith', met: false, left: 0 }] } as TownInspection)
    expect(home.get('[data-testid="town-inspector-title"]').text()).toBe('职工户 · 8 口人')
    expect(home.text()).toContain('有病号')
    expect(home.get('[data-row="need-bread"]').text()).toContain('还够 60%')
    expect(home.get('[data-row="need-faith"]').text()).toContain('断了')
    expect(home.get('[data-row="need-cloth"] .ag-meter').attributes('data-tone')).toBe('warn')
    expect(home.get('[data-row="need-faith"] .ag-meter').attributes('data-tone')).toBe('crit')
  })

  it('reads a ruin and closes on request, in English too', async () => {
    const ruin = render({ type: 'ruin', id: 3, cause: 'burnt' }, 'en')
    expect(ruin.get('[data-testid="town-inspector-title"]').text()).toBe('Ruin')
    expect(ruin.text()).toContain('burnt down')
    expect(ruin.find('[data-row="keeping"]').exists()).toBe(false)
    await ruin.get('[data-testid="town-inspector-close"]').trigger('click')
    expect(ruin.emitted('close')).toHaveLength(1)
    const en = render(mill as unknown as TownInspection, 'en')
    expect(en.text()).toContain('Mining and manufacturing · Extended 1×')
    expect(en.text()).toContain('2 wheat → 1 flour')
  })
  it('gives the player’s orders for what is picked: stop or restart, upgrade, mend, pull down after a second tap, hand back', async () => {
    const held = { ...mill, status: 'working', cell: { x: 12, y: 9 }, paused: false, held: 'built', upgradable: true, condition: 0.6 } as unknown as TownInspection
    const w = mount(TownInspector, { props: { inspection: held, seat: '大队部', locale: 'zh', orderable: true }, global: { plugins: [i18n('zh')] } })
    expect(w.findAll('[data-testid="town-inspector-orders"] button').map((b) => b.attributes('data-order'))).toEqual(['pause', 'upgrade', 'repair', 'remove', 'handback'])
    expect(w.get('[data-testid="town-inspector-held"]').text()).toContain('亲自修建')
    await w.get('[data-order="pause"]').trigger('click')
    await w.get('[data-order="remove"]').trigger('click')
    expect(w.get('[data-order="remove"]').text()).toBe('确认拆除')
    await w.get('[data-order="remove"]').trigger('click')
    await w.get('[data-order="handback"]').trigger('click')
    expect(w.emitted('order')).toEqual([
      [{ edit: { type: 'pause', cell: { x: 12, y: 9 }, on: true } }],
      [{ edit: { type: 'remove', cell: { x: 12, y: 9 } } }],
      [{ handback: { x: 12, y: 9 } }],
    ])
    const paused = mount(TownInspector, { props: { inspection: { ...(held as object), paused: true, held: undefined, upgradable: false, condition: 1 } as unknown as TownInspection, seat: '大队部', locale: 'en', orderable: true }, global: { plugins: [i18n('en')] } })
    expect(paused.findAll('[data-testid="town-inspector-orders"] button').map((b) => b.attributes('data-order'))).toEqual(['resume', 'remove'])
    const hall = mount(TownInspector, { props: { inspection: { ...(held as object), hall: true } as unknown as TownInspection, seat: '大队部', locale: 'zh', orderable: true }, global: { plugins: [i18n('zh')] } })
    expect(hall.find('[data-testid="town-inspector-orders"]').exists()).toBe(false)
    expect(render(held).find('[data-testid="town-inspector-orders"]').exists()).toBe(false)
  })
  it('says why a campaign stopped a site, and offers no restart the town would refuse', () => {
    const stopped = { ...mill, status: 'paused', cell: { x: 4, y: 6 }, paused: true, upgradable: false, condition: 1, campaign: { why: 'struggle', until: 20440 } } as unknown as TownInspection
    const w = mount(TownInspector, { props: { inspection: stopped, seat: '大队部', locale: 'zh', orderable: true }, global: { plugins: [i18n('zh')] } })
    expect(w.get('[data-testid="town-inspector-campaign"]').text()).toBe('因批斗会停工，12月18日复工。')
    expect(w.findAll('[data-testid="town-inspector-orders"] button').map((b) => b.attributes('data-order'))).toEqual(['remove'])
    const en = mount(TownInspector, { props: { inspection: stopped, seat: 'Brigade office', locale: 'en', orderable: true }, global: { plugins: [i18n('en')] } })
    expect(en.get('[data-testid="town-inspector-campaign"]').text()).toBe('Stopped by the campaign (Struggle session) until 18 Dec.')
  })
})
