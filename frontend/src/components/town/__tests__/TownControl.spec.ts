import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import TownControl from '../TownControl.vue'
import type { TownControl as Control, TownOrderView } from '@/api/town'

const i18n = (locale: 'zh' | 'en') => createI18n({ legacy: false, locale, messages: { zh, en } })
const control = (over: Partial<Control> = {}): Control => ({
  switches: { build: 'auto', production: 'auto', trade: 'manual', repair: 'auto', policy: 'auto', events: 'auto' },
  marks: [], held: { build: 0, repair: 0 }, ...over,
})
const order = (id: string, over: Partial<TownOrderView>): TownOrderView => ({ id, key: `k-${id}`, kind: 'edit', command: { edit: { type: 'reserve', amount: 5 } }, state: 'queued', createdAt: '2026-12-09T05:00:00Z', ...over })
const render = (props: Record<string, unknown>, locale: 'zh' | 'en' = 'zh') =>
  mount(TownControl, { props: { control: control(), orders: [], ...props }, global: { plugins: [i18n(locale)] } })

describe('TownControl', () => {
  it('shows who runs each part, and asks for a switch only when it changes', async () => {
    const w = render({})
    expect(w.get('[data-domain="trade"]').attributes('data-mode')).toBe('manual')
    expect(w.get('[data-testid="town-control-build-auto"]').attributes('aria-checked')).toBe('true')
    await w.get('[data-testid="town-control-build-auto"]').trigger('click')
    expect(w.emitted('order')).toBeUndefined()
    await w.get('[data-testid="town-control-build-manual"]').trigger('click')
    expect(w.emitted('order')).toEqual([[{ switch: { domain: 'build', mode: 'manual' } }]])
    // 事件 opens with stage 5: the player may take the campaign's answers on.
    expect(w.get('[data-testid="town-control-events-manual"]').attributes('disabled')).toBeUndefined()
    await w.get('[data-testid="town-control-events-manual"]').trigger('click')
    expect(w.emitted('order')?.[1]).toEqual([{ switch: { domain: 'events', mode: 'manual' } }])
  })
  it('chooses a policy line, or hands it back, and says whose line stands', async () => {
    const w = render({ officialLine: 'grain' })
    expect(w.get('[data-testid="town-control-policy"]').text()).toBe('官员的方针：以粮为纲')
    await w.get('[data-testid="town-control-policy-select"]').setValue('steel')
    expect(w.emitted('order')).toEqual([[{ policy: 'steel' }]])
    const chosen = render({ control: control({ policy: 'welfare', switches: { ...control().switches, policy: 'manual' } }) }, 'en')
    expect(chosen.get('[data-testid="town-control-policy"]').text()).toBe('Your line: Welfare first')
    await chosen.get('[data-testid="town-control-policy-select"]').setValue('')
    expect(chosen.emitted('order')).toEqual([[{ policy: null }]])
  })
  it('sends only the trade line that changed, within the game’s steps', async () => {
    const w = render({ trade: { settlers: 100, citizens: 100, reserve: 30, sells: ['wool'], buys: [] }, stores: ['wool', 'fish'] })
    await w.get('[data-testid="town-control-reserve"]').setValue('500')
    await w.get('[data-testid="town-control-tax-settlers"]').setValue('150')
    await w.get('[data-testid="town-control-trade-apply"]').trigger('click')
    expect(w.emitted('order')).toEqual([[{ edit: { type: 'reserve', amount: 200 } }], [{ edit: { type: 'tax', tier: 'settlers', rate: 150 } }]])
    expect(w.findAll('.ag-town-control-goods li')).toHaveLength(2)
  })
  it('tells how each order went, with the town’s own reason', () => {
    const w = render({ orders: [
      order('3', { command: { edit: { type: 'building', kind: 'firewatch', cell: { x: 1, y: 2 } } }, state: 'refused', reason: 'short:planks' }),
      order('2', { command: { switch: { domain: 'trade', mode: 'manual' } }, kind: 'switch', state: 'applied' }),
      order('1', { command: { edit: { type: 'homes', cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }] } }, state: 'applied', partial: true }),
    ], control: control({ held: { build: 42.4, repair: 0 } }) })
    const rows = w.findAll('[data-testid="town-orders"] li')
    expect(rows[0]!.text()).toContain('修建消防站')
    expect(rows[0]!.text()).toContain('被拒：缺木板')
    expect(rows[1]!.text()).toContain('贸易：亲自')
    expect(rows[2]!.text()).toContain('部分执行')
    expect(w.get('[data-testid="town-control-held"]').text()).toContain('42 分钟')
  })
  it('describes the campaign’s orders and a fund too short for them', () => {
    const w = render({ orders: [
      order('6', { command: { respond: { event: '20430:struggle', choice: 'mediate' } }, kind: 'respond', state: 'refused', reason: 'short:fund' }),
      order('5', { command: { rehabilitate: true }, kind: 'rehabilitate', state: 'applied' }),
      order('4', { command: { stance: 'protective' }, kind: 'stance', state: 'applied' }),
      order('3', { command: { edit: { type: 'pause', cell: { x: 4, y: 4 }, on: false } }, state: 'refused', reason: 'campaign' }),
    ] })
    const rows = w.findAll('[data-testid="town-orders"] li')
    expect(rows[0]!.text()).toContain('表态：调停')
    expect(rows[0]!.text()).toContain('被拒：缺公积金')
    expect(rows[1]!.text()).toContain('平反')
    expect(rows[2]!.text()).toContain('立场：保护')
    expect(rows[3]!.text()).toContain('运动停的工')
  })
})
