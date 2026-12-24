import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currencyRate } from '@/utils/currency'
import UserDashboardStats from '../UserDashboardStats.vue'
import UserDashboardBalanceWarning from '../core/UserDashboardBalanceWarning.vue'
import { paletteEntries } from '@/navigation/palette'
import type { UserDashboardStats } from '@/api/usage'
import type { PlatformQuotaItem, User, UsageStatsResponse } from '@/types'

vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))

const profile = (over: Partial<User> = {}): User => ({ id: 42, username: 'Account', email: 'account@example.invalid', role: 'user', balance: 20, frozen_balance: 2, concurrency: 2, status: 'active', allowed_groups: [], balance_notify_enabled: true, balance_notify_threshold: null, balance_notify_extra_emails: [], created_at: '', updated_at: '', ...over })
const stats = (over: Partial<UserDashboardStats> = {}): UserDashboardStats => ({ total_api_keys: 2, active_api_keys: 1, total_requests: 120, total_input_tokens: 20, total_output_tokens: 40, total_cache_creation_tokens: 5, total_cache_read_tokens: 10, total_tokens: 75, total_cost: 9, total_actual_cost: 10, today_requests: 8, today_input_tokens: 2, today_output_tokens: 3, today_cache_creation_tokens: 1, today_cache_read_tokens: 4, today_tokens: 10, today_cost: 1, today_actual_cost: 1.5, average_duration_ms: 123, rpm: 4, tpm: 90, by_platform: [], ...over })
const range = (over: Partial<UsageStatsResponse> = {}): UsageStatsResponse => ({ total_requests: 12, total_input_tokens: 20, total_output_tokens: 40, total_cache_tokens: 15, total_cache_read_tokens: 10, total_cache_creation_tokens: 5, total_tokens: 75, total_cost: 8, total_actual_cost: 9, average_duration_ms: 100, ...over })
const quota = (platform: string, over: Partial<PlatformQuotaItem> = {}): PlatformQuotaItem => ({ platform: platform as PlatformQuotaItem['platform'], daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null, daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0, ...over })
const platform = (name: string, cost = 1) => ({ platform: name, total_requests: 1, total_tokens: 10, total_actual_cost: cost, today_requests: 1, today_tokens: 10, today_actual_cost: cost })
function render(over: Record<string, unknown> = {}) { return mount(UserDashboardStats, { props: { profile: profile(), dashboardStats: stats(), rangeStats: range(), rolling30: null, quotas: [], health: 'all_good', lowBalance: { visible: false, thresholdCny: 210, dismissed: false }, ...over }, global: { stubs: { RouterLink: RouterLinkStub, Icon: true, UserDashboardBalanceWarning: true }, mocks: { $router: { push: vi.fn() } } } }) }
type Page = ReturnType<typeof render>
/** One of the four figures of the range, or a current rate on the activity tab. */
const figure = (w: Page, metric: string) => w.get(`[data-testid="primary-metrics"] [data-metric="${metric}"] dd`)
const rate = (w: Page, metric: string) => w.get(`[data-testid="current-rates"] [data-metric="${metric}"]`)
/** One row of the exact values on the tokens tab. */
const exact = (w: Page, metric: string) => w.get(`[data-exact-metric="${metric}"] dd`)

enableAutoUnmount(afterEach)
afterEach(() => { currencyRate.value = null })
beforeEach(() => { currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' } })

describe('UserDashboardStats', () => {
  it('keeps the frame and its four figures before the account arrives, and says whether they are on their way', async () => {
    const w = mount(UserDashboardStats, { props: { loading: true }, global: { stubs: { RouterLink: RouterLinkStub, UserDashboardBalanceWarning: true } } })
    expect(w.get('.account-awaiting[role=status]').text()).toContain('accountInsights.awaitingData')
    expect(w.find('.animate-spin').exists()).toBe(true)
    expect(w.findAll('[data-testid="primary-metrics"] dd').map((figure) => figure.text())).toEqual(['—', '—', '—', '—'])
    expect(w.get('[data-testid="account-balance"]').text()).toBe('—')
    await w.setProps({ loading: false })
    expect(w.find('.animate-spin').exists()).toBe(false)
    expect(w.text()).toContain('accountInsights.awaitingData')
  })
  it('renders cash and range spend without frozen details or a fabricated balance percentage, and today spend among the exact values', () => {
    const w = render()
    expect(w.get('[data-testid="account-balance"]').text()).toContain('¥140.00')
    expect(figure(w, 'rangeSpend').text()).toBe('¥63.00')
    expect(w.text()).not.toMatch(/frozen/i)
    expect(w.get('[data-testid="account-balance"]').text()).not.toContain('%')
    expect(exact(render({ view: 'tokens' }), 'todaySpend').text()).toBe('1.5 USD')
  })
  it('renders an em dash for missing spend values', () => {
    const missing = { rangeStats: range({ total_actual_cost: null }), dashboardStats: stats({ today_actual_cost: null }) }
    const w = render(missing)
    expect(figure(w, 'rangeSpend').text()).toBe('—')
    expect(w.get('[data-testid="primary-metrics"]').text()).not.toContain('¥0.00')
    expect(exact(render({ ...missing, view: 'tokens' }), 'todaySpend').text()).toBe('—')
  })
  it('renders four token buckets and response metrics', () => {
    const tokens = render({ view: 'tokens' })
    expect(['freshInput', 'cacheCreation', 'cacheRead', 'output'].map((metric) => exact(tokens, metric).text())).toEqual(['20', '5', '10', '40'])
    expect(figure(tokens, 'averageResponse').text()).toContain('100')
    const activity = render({ view: 'activity' })
    expect([rate(activity, 'rpm').text(), rate(activity, 'tpm').text()]).toEqual(['4', '90'])
  })
  // The key counts stand at the foot of the key ranking (UserDashboardKeyRanking.spec.ts).
  it.each(['awaiting_data', 'all_good', 'attention'] as const)('draws no decorative health state for %s', (health) => {
    const w = render({ health })
    expect(w.find('[data-testid="health-card"]').exists()).toBe(false)
    expect(w.find('[data-testid="health-chip"]').exists()).toBe(false)
    expect(w.text()).not.toContain('accountInsights.scope')
    expect(w.text()).not.toContain('accountInsights.health')
    expect(w.get('[data-testid="balance-card"]').text()).not.toContain('✓')
  })
  it('gives a range without a request no average response', () => {
    const w = render({ rangeStats: range({ total_requests: 0, total_tokens: 0, total_actual_cost: 0, average_duration_ms: 0 }) })
    expect(figure(w, 'requests').text()).toBe('0')
    expect(figure(w, 'averageResponse').text()).toBe('—')
    expect(figure(render(), 'averageResponse').text()).toBe('100ms')
  })
  it('offers 充值 once: in the star, or in the notice where the console has no purchase page', async () => {
    const before = paletteEntries.value
    try {
      paletteEntries.value = [{ path: '/purchase', label: 'Top up' }] as typeof before
      const w = render()
      expect(w.find('[data-testid="account-top-up"]').exists()).toBe(true)
      expect(w.getComponent(UserDashboardBalanceWarning).props('topUp')).toBe(false)
      paletteEntries.value = []
      await w.vm.$nextTick()
      expect(w.find('[data-testid="account-top-up"]').exists()).toBe(false)
      expect(w.getComponent(UserDashboardBalanceWarning).props('topUp')).toBe(true)
    } finally { paletteEntries.value = before }
  })
  it('renders quota at 80%, 100%, disabled and unlimited with reset time', () => {
    const w = render({ view: 'platforms', quotas: [quota('openai', { daily_limit_usd: 10, daily_usage_usd: 8, daily_window_resets_at: '2026-11-02T00:00:00Z', weekly_limit_usd: 10, weekly_usage_usd: 10, monthly_limit_usd: 0 }), quota('anthropic', { weekly_limit_usd: 5, weekly_usage_usd: 2 })] })
    const window = (name: string, period: string) => w.get(`[data-platform="${name}"] [data-window="${period}"]`)
    expect(window('openai', 'daily').text()).toContain('80%')
    expect(window('openai', 'daily').text()).toContain('dashboard.platformQuota.resetsAt')
    expect(window('openai', 'weekly').text()).toContain('100%')
    expect(window('openai', 'monthly').text()).toContain('accountInsights.quota.disabled')
    expect(window('anthropic', 'daily').text()).toContain('accountInsights.quota.unlimited')
    // Teal while healthy, warned from 75%, an alert from 90% (owner, 6 December); only the last two carry a mark.
    const meter = (name: string, period: string) => window(name, period).get('[role="meter"]')
    expect([meter('openai', 'daily').attributes('data-tone'), meter('openai', 'daily').attributes('aria-valuenow')]).toEqual(['warn', '80'])
    expect([meter('openai', 'weekly').attributes('data-tone'), meter('openai', 'weekly').attributes('aria-valuenow')]).toEqual(['crit', '100'])
    expect([meter('anthropic', 'weekly').attributes('data-tone'), meter('anthropic', 'weekly').attributes('aria-valuenow')]).toEqual(['good', '40'])
    expect([window('openai', 'daily'), window('openai', 'weekly'), window('anthropic', 'weekly')].map((room) => room.get('strong').attributes('data-tone'))).toEqual(['warn', 'crit', undefined])
    // The windows of one platform are named as one set, for those who do not see the frame.
    expect(w.get('[data-platform="openai"] [role="group"]').attributes('aria-label')).toBe('dashboard.platformQuota.title')
    // The folded problem says so on its tab.
    expect(render({ quotas: [quota('openai', { daily_limit_usd: 10, daily_usage_usd: 8 })] }).get('#account-tab-platforms').text()).toContain('80%')
  })
  it('keeps platform cards ordered and supports other card/simple mode', () => {
    const dashboard = stats({ total_actual_cost: 1, by_platform: [platform('kimi', .2), platform('openai', .2)] as never })
    const w = render({ view: 'platforms', dashboardStats: dashboard })
    expect(w.findAll('[data-testid="platform-card"]').map(x => x.attributes('data-platform'))).toEqual(['openai', 'kimi', '__other__'])
    const simple = render({ dashboardStats: dashboard, isSimple: true })
    expect(simple.find('#account-tab-platforms').exists()).toBe(false)
    expect(simple.find('[data-testid="platform-card"]').exists()).toBe(false)
  })
  it('gives every platform its own section with its totals and its share of the spend', () => {
    const one = render({ view: 'platforms', dashboardStats: stats({ total_actual_cost: 1, by_platform: [platform('openai')] as never }) })
    expect(one.findAll('[data-testid="platform-card"]')).toHaveLength(1)
    expect(one.get('[data-platform="openai"]').text()).toContain('¥7.00')
    expect(one.get('[data-platform="openai"] [data-testid="platform-share"]').text()).toContain('100.0%')
    const two = render({ view: 'platforms', dashboardStats: stats({ total_actual_cost: 4, by_platform: [platform('openai', 3), platform('anthropic')] as never }) })
    expect(two.findAll('[data-testid="platform-card"]')).toHaveLength(2)
    expect(two.findAll('[data-testid="platform-share"]').map((share) => share.get('strong').text())).toEqual(['75.0%', '25.0%'])
    expect(two.get('[data-platform="openai"] [role="img"]').attributes('aria-label')).toBe('dashboard.platformShare:{"name":"OpenAI","share":"75.0%"}')
  })
  it('does not render an Other card when the platform response is empty', () => { const w = render({ view: 'platforms', dashboardStats: stats({ total_actual_cost: 10, by_platform: [] }) }); expect(w.findAll('[data-testid="platform-card"]')).toHaveLength(0); expect(w.get('[data-testid="quota-bars"]').text()).toContain('accountInsights.common.noData') })
  it('renders USD ledger and does not compare threshold when rate is unavailable', () => { currencyRate.value = null; const w = render({ lowBalance: { visible: false, thresholdCny: 210, dismissed: false } }); expect(w.get('[data-testid="account-balance"]').text()).toContain('$20.00'); expect(w.text()).toContain('accountInsights.warning.currencyHint'); expect(w.text()).not.toContain('accountInsights.warning.title') })
  it('never renders account cost fields', () => { for (const view of ['keys', 'tokens', 'platforms', 'activity']) { const text = render({ view }).text().toLowerCase(); expect(text).not.toContain('account_cost'); expect(text).not.toContain('账号成本') } })
  it('uses four primary figures, a separate current-rate line, and four token rows', () => {
    const w = render()
    expect(w.get('[data-testid="primary-metrics"]').findAll('[data-metric]').map(el => el.attributes('data-metric'))).toEqual(['rangeSpend', 'requests', 'tokens', 'averageResponse'])
    expect(w.get('[data-testid="primary-metrics"] [data-metric="rangeSpend"] dt').text()).toBe('accountInsights.stats.rangeSpend')
    const activity = render({ view: 'activity' })
    expect(activity.get('[data-testid="current-rates"]').findAll('[data-metric]')).toHaveLength(2)
    expect(activity.get('[data-testid="current-rates"]').text()).toContain('accountInsights.stats.recentAverage')
    // Two to a row, and every row is a pair; the four tokens keep the order of the chart's key.
    const rows = render({ view: 'tokens' }).findAll('[data-exact-metric]').map(el => el.attributes('data-exact-metric'))
    expect(rows).toEqual(['rangeSpend', 'todaySpend', 'requests', 'tokens', 'freshInput', 'output', 'cacheCreation', 'cacheRead', 'rpm', 'tpm', 'averageResponse'])
  })
  it('formats the large-number fixture and preserves all eleven original values behind a fold', async () => {
    const large = {
      rangeStats: range({ total_requests: 38081, total_actual_cost: 2122.42 / 7, total_cost: 9999, total_tokens: 6893947355, total_input_tokens: 487191835, total_cache_creation_tokens: 129913273, total_cache_read_tokens: 6254396153, total_output_tokens: 22446094, average_duration_ms: 13206.111 }),
      dashboardStats: stats({ today_actual_cost: 102.85, rpm: 2, tpm: 216293 }),
    }
    const w = render({ ...large, view: 'tokens' })
    expect(figure(w, 'rangeSpend').text()).toBe('¥2,122.42')
    expect(figure(w, 'requests').text()).toBe('38,081')
    expect(figure(w, 'tokens').text()).toBe('6.89B')
    expect(figure(w, 'averageResponse').text()).toBe('13.21s')
    expect(figure(w, 'tokens').attributes('aria-label')).toContain('6,893,947,355')
    expect(figure(w, 'averageResponse').attributes('title')).toContain('13,206.111 ms')
    expect(rate(render({ ...large, view: 'activity' }), 'tpm').text()).toBe('216,293')
    const details = w.get('[data-testid="exact-values"]')
    const fold = details.get('button[data-fold]')
    const body = details.get(`[id="${fold.attributes('aria-controls')}"]`)
    // Folded at first, opened by its own button (Enter and Space come with it).
    expect([fold.attributes('aria-expanded'), (body.element as HTMLElement).style.display]).toEqual(['false', 'none'])
    await fold.trigger('click')
    expect([fold.attributes('aria-expanded'), (body.element as HTMLElement).style.display]).toEqual(['true', ''])
    expect(details.findAll('[data-exact-metric]')).toHaveLength(11)
    for (const value of ['6,893,947,355', '13,206.111 ms', '6,254,396,153', '487,191,835', '129,913,273', '22,446,094', '102.85 USD']) expect(details.text()).toContain(value)
    expect(exact(w, 'rangeSpend').text()).toContain('USD')
    expect(w.get('[data-testid="primary-metrics"]').text()).not.toContain('9999')
  })
  it('never replaces missing range fields with lifetime dashboard totals', () => {
    const lifetime = { rangeStats: null, dashboardStats: stats({ total_requests: 99999, total_tokens: 88888, average_duration_ms: 77777 }) }
    const w = render({ ...lifetime, view: 'tokens' })
    for (const metric of ['rangeSpend', 'requests', 'tokens', 'averageResponse']) expect(figure(w, metric).text()).toBe('—')
    for (const metric of ['freshInput', 'cacheCreation', 'cacheRead', 'output']) expect(exact(w, metric).text()).toBe('—')
    expect(exact(w, 'todaySpend').text()).toBe('1.5 USD')
    expect(rate(render({ ...lifetime, view: 'activity' }), 'rpm').text()).toBe('4')
  })
  it('keeps real zeros and guards nonfinite range values', () => {
    const w = render({ view: 'tokens', rangeStats: range({ total_actual_cost: 0, total_requests: 0, total_tokens: NaN, average_duration_ms: Infinity, total_input_tokens: 0 }) })
    expect(figure(w, 'rangeSpend').text()).toBe('¥0.00')
    expect(figure(w, 'requests').text()).toBe('0')
    expect(exact(w, 'freshInput').text()).toBe('0')
    expect(figure(w, 'tokens').text()).toBe('—')
    expect(figure(w, 'averageResponse').text()).toBe('—')
  })
  it('puts both controls in one title card above the figures, including before profile arrives', () => {
    const slots = { 'date-control': '<select id="test-range" />', 'refresh-control': '<button id="test-refresh">Refresh</button>' }
    const mounted = (props: Record<string, unknown>) => mount(UserDashboardStats, { props, slots, global: { stubs: { RouterLink: RouterLinkStub, UserDashboardBalanceWarning: true } } })
    const w = mounted({ profile: null })
    const controls = w.get('[data-testid="account-controls"]')
    expect(controls.find('#test-range').exists()).toBe(true)
    expect(controls.find('#test-refresh').exists()).toBe(true)
    expect(w.find('[data-testid="balance-card"]').exists()).toBe(true)
    expect(w.find('meter').exists()).toBe(false)
    expect(w.text()).not.toContain('accountInsights.balance.frozen')
    const ready = mounted({ profile: profile(), rangeStats: range() })
    const [card, figures] = [ready.get('[data-testid="account-controls"]').element, ready.get('[data-testid="primary-metrics"]').element]
    expect(card.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('uses a clear two-decimal USD fallback for range spend', () => {
    currencyRate.value = null
    expect(figure(render(), 'rangeSpend').text()).toBe('$9.00')
  })
  it('says on top of the frame what did not arrive', () => {
    const w = mount(UserDashboardStats, { props: { profile: null }, slots: { alert: '<p id="test-alert">failed</p>' }, global: { stubs: { RouterLink: RouterLinkStub, UserDashboardBalanceWarning: true } } })
    expect(w.get('[data-testid="account-insights-stats"]').element.firstElementChild?.id).toBe('test-alert')
  })
})
