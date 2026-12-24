import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Dashboard from '@/views/admin/orders/AdminPaymentDashboardView.vue'

const { getDashboard } = vi.hoisted(() => ({ getDashboard: vi.fn() }))
vi.mock('@/api/admin/payment', () => ({ adminPaymentAPI: { getDashboard }, default: { getDashboard } }))
const stats = (amount: number) => ({ data: { total_amount: { CNY: amount }, today_amount: {}, avg_amount: {}, total_count: 1, today_count: 0, top_users: {}, daily_series: [], payment_methods: [] } })
function view(PaymentRevenueTrend = true) {
  return mount(Dashboard, { global: {
    plugins: [createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false })],
    stubs: { AppLayout: { template: '<div><slot /></div>' }, PaymentRevenueTrend, PageLoading: true, RouterLink: true, RefreshButton: true },
  } })
}
beforeEach(() => vi.clearAllMocks())
describe('payment dashboard request lifecycle', () => {
  it('ignores stale responses after a range change', async () => {
    let resolveOld!: (value: ReturnType<typeof stats>) => void
    getDashboard.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    getDashboard.mockResolvedValueOnce(stats(700))
    const wrapper = view()
    await wrapper.findAll('button').find(button => button.text() === '7 days')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-gross"]').text()).toContain('700')
    resolveOld(stats(3000))
    await flushPromises()
    expect(wrapper.get('[data-testid="payment-gross"]').text()).toContain('700')
    expect(getDashboard.mock.calls.map(call => call[0])).toEqual([30, 7])
    wrapper.unmount()
  })
  // The owner, 5 December: "The display when there is no data in the operational monitor or any other screen [is] too empty."
  it('draws the shape of the trend and of the lists while there are no payments', async () => {
    getDashboard.mockResolvedValueOnce(stats(0))
    const wrapper = view(false)
    await flushPromises()
    expect(wrapper.findAll('.empty-state[data-shape="plot"]')).toHaveLength(1)
    const lists = wrapper.findAll('.empty-state[data-shape="rows"]')
    expect(lists.length).toBeGreaterThan(0)
    expect(lists.every(list => list.text().length > 1)).toBe(true)
    wrapper.unmount()
  })
  it('shows a recoverable first-load error, with no invented metrics', async () => {
    getDashboard.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(stats(0))
    const wrapper = view()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not load')
    expect(wrapper.find('[data-testid="payment-gross"]').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="payment-conversion"]').text()).toBe('—')
    wrapper.unmount()
  })
})
