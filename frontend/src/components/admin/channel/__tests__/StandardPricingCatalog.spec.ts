import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StandardPricingCatalog from '../StandardPricingCatalog.vue'
import { currencyRate, loadCurrencyRate } from '@/utils/currency'
import type { ModelDefaultPricing, StandardPricingCatalog } from '@/api/admin/channels'

const { listStandardPricing, create, update, remove } = vi.hoisted(() => ({
  listStandardPricing: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn()
}))
vi.mock('@/api/admin', () => ({ adminAPI: { channels: { listStandardPricing, create, update, remove } } }))
vi.mock('@/utils/currency', async importOriginal => ({
  ...await importOriginal<typeof import('@/utils/currency')>(), loadCurrencyRate: vi.fn().mockResolvedValue(undefined)
}))
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') })
}))

const wrappers: VueWrapper[] = []
function mountCatalog() {
  const wrapper = mount(StandardPricingCatalog, { global: { stubs: { Icon: true } } })
  wrappers.push(wrapper)
  return wrapper
}
function response(pricing: ModelDefaultPricing = { found: true, input_price: 2e-6, output_price: 10e-6 }): StandardPricingCatalog {
  return { items: [{ model: 'gpt-example', platform: 'openai', pricing }], total: 1, page: 1, page_size: 50 }
}
const fx = (rate: number) => ({ cnyPerUsd: rate, source: 'ECB', rateDate: '2026-12-04', updatedAt: '2026-12-05T19:00:00Z', nextRefreshAt: '2026-12-12T19:00:00Z' })

describe('StandardPricingCatalog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currencyRate.value = null
    listStandardPricing.mockResolvedValue(response())
  })
  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => wrapper.unmount())
    currencyRate.value = null
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reads the standard catalog without any channel config and preserves USD when FX is missing', async () => {
    const wrapper = mountCatalog()
    await flushPromises()
    expect(listStandardPricing).toHaveBeenCalledWith({ platform: 'all', search: '', page: 1, page_size: 50 }, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('[data-testid="gpt-example-input_price-cny"]').text()).toBe('—')
    expect(wrapper.get('[data-price="input_price"]').text()).toContain('$2.00')
    expect(wrapper.text()).toContain('admin.channels.catalog.exchangeUnavailable')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(loadCurrencyRate).toHaveBeenCalledOnce()
  })

  it('recalculates CNY reactively from the current FX without saving a converted snapshot', async () => {
    currencyRate.value = fx(7)
    const wrapper = mountCatalog()
    await flushPromises()
    expect(wrapper.get('[data-testid="gpt-example-input_price-cny"]').text()).toBe('¥14.00')
    currencyRate.value = fx(6.5)
    await nextTick()
    expect(wrapper.get('[data-testid="gpt-example-input_price-cny"]').text()).toBe('¥13.00')
    expect(wrapper.get('[data-price="input_price"]').text()).toContain('$2.00')
    expect(wrapper.text()).toContain('2026-12-04')
    expect(listStandardPricing).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
  })

  it('distinguishes a defined zero from an absent cache price and shows 12h prices', async () => {
    currencyRate.value = fx(7)
    listStandardPricing.mockResolvedValue(response({ found: true, input_price: 0, output_price: 1e-6, cache_write_1h_price: null, cache_write_12h_price: 5e-6 }))
    const wrapper = mountCatalog()
    await flushPromises()
    expect(wrapper.get('[data-testid="gpt-example-input_price-cny"]').text()).toBe('¥0.00')
    expect(wrapper.get('[data-price="cache_write_1h_price"]').text()).not.toContain('0.00')
    expect(wrapper.get('[data-testid="gpt-example-cache_write_12h_price-cny"]').text()).toBe('¥35.00')
  })

  it('uses per-image units instead of multiplying an image price by one million', async () => {
    currencyRate.value = fx(7)
    listStandardPricing.mockResolvedValue(response({ found: true, billing_mode: 'image', image_price: 0.04 }))
    const wrapper = mountCatalog()
    await flushPromises()
    // The band above the table says "per million tokens": both amounts of an image carry their own unit.
    expect(wrapper.get('[data-price="image_price"]').text()).toBe('¥0.28admin.channels.catalog.perImage$0.04admin.channels.catalog.perImage')
    expect(wrapper.get('[data-testid="gpt-example-image_price-cny"]').text()).toBe('¥0.28')
    expect(wrapper.get('[data-price="image_price"]').text()).toContain('$0.04')
    expect(wrapper.find('[data-price="input_price"]').exists()).toBe(false)
  })

  it('does not round a small positive price into a displayed zero', async () => {
    listStandardPricing.mockResolvedValue(response({ found: true, input_price: 1e-13 }))
    const wrapper = mountCatalog()
    await flushPromises()
    expect(wrapper.get('[data-price="input_price"]').text()).toContain('$1.0000e-7')
  })

  it('offers retry after a failed read without creating a price record', async () => {
    listStandardPricing.mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = mountCatalog()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('admin.channels.catalog.loadFailed')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="standard-pricing-row"]')).toHaveLength(1)
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('says that prices are for reference with a date and without one, and blames no filter where there is none', async () => {
    currencyRate.value = fx(7)
    listStandardPricing.mockResolvedValue({ ...response(), source_updated_at: '2026-12-23T12:00:00Z' })
    const dated = mountCatalog()
    // Before the first answer nothing is said about the rate or the date.
    expect(dated.text()).not.toContain('admin.channels.catalog.updated')
    await flushPromises()
    const hints = (wrapper: ReturnType<typeof mountCatalog>) => wrapper.findAll('.standard-pricing-basis [title]').map(part => part.attributes('title'))
    expect(hints(dated)).toEqual(['ECB', 'admin.channels.catalog.multiplierHint', 'admin.channels.catalog.referenceOnly'])
    listStandardPricing.mockResolvedValue({ ...response(), items: [], total: 0 })
    const bare = mountCatalog()
    await flushPromises()
    expect(hints(bare)).toEqual(['ECB', 'admin.channels.catalog.multiplierHint · admin.channels.catalog.referenceOnly'])
    expect(bare.text()).toContain('admin.channels.catalog.none')
    expect(bare.text()).not.toContain('admin.channels.catalog.empty')
  })

  it('debounces searches and sends only the current query', async () => {
    vi.useFakeTimers()
    const wrapper = mountCatalog()
    await flushPromises()
    await wrapper.get('[data-testid="standard-pricing-search"]').setValue('gpt')
    await wrapper.get('[data-testid="standard-pricing-search"]').setValue('gpt-6.2')
    expect(listStandardPricing).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(listStandardPricing).toHaveBeenCalledTimes(2)
    expect(listStandardPricing.mock.calls[1][0].search).toBe('gpt-6.2')
  })
})
