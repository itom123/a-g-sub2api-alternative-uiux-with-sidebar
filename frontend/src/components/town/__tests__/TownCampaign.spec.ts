import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import en from '@/i18n/locales/en'
import TownCampaign from '../TownCampaign.vue'
import type { TownIdeology, TownOrderView } from '@/api/town'

const i18n = (locale: 'zh' | 'en') => createI18n({ legacy: false, locale, messages: { zh, en } })
/** 20430 is 8 December 2025 (days since 1970-01-01, Asia/Shanghai). */
const DAY = 20430
const ideology = (over: Partial<TownIdeology> = {}): TownIdeology => ({
  campaign: { theme: 'ranks', intensity: 0.8 }, fervour: 76, alignment: 42, detained: 0, held: [],
  losses: { deaths: 1, detained: 3, injured: 4, left: 0 }, improved: 0, stopped: 2, pending: [], today: [], ...over,
})
const order = (id: string, over: Partial<TownOrderView>): TownOrderView => ({ id, key: `k-${id}`, kind: 'respond', command: { rehabilitate: true }, state: 'queued', createdAt: '2026-12-09T05:00:00Z', ...over })
const render = (props: Record<string, unknown>, locale: 'zh' | 'en' = 'zh') =>
  mount(TownCampaign, { props: { ideology: ideology(), manual: false, official: '镇长（急躁）', fund: 100, orders: [], ...props }, global: { plugins: [i18n(locale)] } })

describe('TownCampaign', () => {
  it('shows the wave, the heat and the faction, and who answers', () => {
    const w = render({})
    expect(w.get('[data-testid="town-campaign-wave"]').text()).toBe('清理阶级队伍 · 高潮')
    expect(w.get('[data-testid="town-campaign"]').attributes('data-tone')).toBe('crit')
    expect(w.get('[data-testid="town-campaign-leaning"]').attributes('aria-label')).toBe('派性：偏造反 42')
    expect(w.get('[data-testid="town-campaign-leader"]').text()).toBe('由镇长（急躁）按其脾性应对。')
    expect(w.get('[data-testid="town-campaign-losses"]').text()).toBe('身亡 1 · 曾被关押 3 · 受伤 4 · 下乡离开 0')
    expect(w.find('[data-testid="town-campaign-stance"]').exists()).toBe(false)
    const calm = render({ ideology: ideology({ campaign: { theme: null, intensity: 0.05 }, fervour: 8, alignment: -3 }) }, 'en')
    expect(calm.get('[data-testid="town-campaign-wave"]').text()).toBe('Between campaigns')
    expect(calm.get('[data-testid="town-campaign-leaning"]').attributes('aria-label')).toBe('Faction: in the middle')
  })
  it('lets the player answer what waits, each answer with its cost, and holds it while the town settles it', async () => {
    const pending = [{ id: `${DAY}:struggle`, kind: 'struggle' as const, day: DAY, until: DAY + 1, roles: ['technician' as const, 'technician' as const, 'doctor' as const] }]
    const w = render({ manual: true, fund: 20, ideology: ideology({ pending, stance: 'moderate' }) })
    const card = w.get('[data-testid="town-campaign-pending"]')
    expect(card.text()).toContain('批斗会')
    expect(card.text()).toContain('点名：技术员 2 人、医生')
    expect(card.text()).toContain('12月9日前表态')
    // 请求工宣队 costs 30 points: more than the fund holds.
    expect(card.get('[data-choice="team"]').attributes('disabled')).toBeDefined()
    expect(card.get('[data-choice="team"]').attributes('title')).toBe('公积金不够')
    expect(card.get('[data-choice="mediate"]').text()).toContain('花 15 分公积金')
    await card.get('[data-choice="protect"]').trigger('click')
    expect(w.emitted('order')).toEqual([[{ respond: { event: `${DAY}:struggle`, choice: 'protect' } }]])
    const waiting = render({ manual: true, ideology: ideology({ pending }), orders: [order('1', { command: { respond: { event: `${DAY}:struggle`, choice: 'protect' } } })] })
    expect(waiting.get('[data-testid="town-campaign-answered"]').text()).toBe('已表态，等待结算。')
    // Left to the official, the answers are not the player's.
    const auto = render({ ideology: ideology({ pending }) }, 'en')
    expect(auto.get('[data-choice="join"]').attributes('disabled')).toBeDefined()
    expect(auto.text()).toContain('Events are left to the official')
  })
  it('shows the cowshed and asks for rehabilitation at its price', async () => {
    const w = render({ ideology: ideology({ detained: 3, held: [{ role: 'teacher', count: 2, until: DAY + 20 }, { role: 'cadre', count: 1, until: DAY + 30 }] }) })
    expect(w.get('[data-testid="town-campaign-held"]').text()).toBe('关押 3 人：教师 2 人、老干部。他们不能做工，还要吃镇上的粮。')
    expect(w.text()).toContain('最迟 1月7日 放出')
    expect(w.get('[data-testid="town-campaign-rehabilitate"]').text()).toContain('花 36 分公积金')
    await w.get('[data-testid="town-campaign-rehabilitate"]').trigger('click')
    expect(w.emitted('order')).toEqual([[{ rehabilitate: true }]])
    const poor = render({ fund: 30, ideology: ideology({ detained: 3, held: [{ role: 'household', count: 3, until: DAY + 9 }] }) }, 'en')
    expect(poor.get('[data-testid="town-campaign-rehabilitate"]').attributes('disabled')).toBeDefined()
    expect(poor.get('[data-testid="town-campaign-held"]').text()).toContain('3 “black category” households')
  })
  it('tells today’s events plainly, and a seizure and a team', () => {
    const w = render({ ideology: ideology({
      seized: { temperament: 'hasty', term: 7 }, team: DAY + 9,
      today: [
        { id: 'a', kind: 'rally', day: DAY, theme: 'ranks', stopped: 4 },
        { id: 'b', kind: 'struggle', day: DAY, theme: 'ranks', response: 'join', by: 'official', roles: ['technician'], outcomes: [{ role: 'technician', outcome: 'killed' }], deaths: 1, detained: 0, injured: 0 },
        { id: 'c', kind: 'fighting', day: DAY, theme: 'ranks', raid: true, response: 'mediate', by: 'player', damaged: 2, deaths: 0, injured: 1, stopped: 3 },
        { id: 'd', kind: 'struggle', day: DAY, theme: 'ranks', pending: true, roles: ['doctor'] },
      ] }) })
    const lines = w.findAll('[data-testid="town-campaign-today"] li').map((li) => li.text())
    expect(lines).toEqual([
      '召开大会，4 处停工一日。',
      '批斗会，点名技术员。官员选择「积极参加」：1 人身亡。',
      '敌对邻镇来犯，武斗。你选择「调停」：1 人受伤、2 处损毁、3 处停工。',
    ])
    expect(w.get('[data-testid="town-campaign-seized"]').text()).toContain('夺权：造反派掌权')
    expect(w.get('[data-testid="town-campaign-team"]').text()).toBe('工宣队驻扎至 12月17日。')
  })
  it('sets the player’s stance while they hold events', async () => {
    const w = render({ manual: true, ideology: ideology({ stance: 'moderate' }) }, 'en')
    expect(w.get('[data-testid="town-campaign-leader"]').text()).toBe('You answer yourself; your stance: Moderate.')
    await w.get('[data-stance="moderate"]').trigger('click')
    expect(w.emitted('order')).toBeUndefined()
    await w.get('[data-stance="protective"]').trigger('click')
    expect(w.emitted('order')).toEqual([[{ stance: 'protective' }]])
    const waiting = render({ manual: true, orders: [order('2', { kind: 'stance', command: { stance: 'zealous' } })] })
    expect(waiting.get('[data-stance="zealous"]').attributes('disabled')).toBeDefined()
  })
})
