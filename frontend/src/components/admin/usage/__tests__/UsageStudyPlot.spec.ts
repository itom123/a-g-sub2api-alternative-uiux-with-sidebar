import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import UsageStudy from '../UsageStudy.vue'
import { USAGE_PERFORMANCE_OTHERS, type UsagePerformanceResponse } from '@/api/admin/usage'
import { currencyRate } from '@/utils/currency'
import { usagePerformanceFixture } from '../../../../../e2e/fixtures'

const { getPerformance } = vi.hoisted(() => ({ getPerformance: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { usage: { getPerformance } } }))
vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))
vi.mock('vue-chartjs', () => ({ Line: { name: 'Line', props: ['data', 'options'], template: '<i />' } }))

const [ALPHA, BETA, GAMMA] = ['fixture-model-alpha', 'fixture-model-beta', 'fixture-model-gamma-with-a-long-name']

/** Two busy models with a line of their own; the third is part of the grey line. */
async function study(models: string[]) {
  getPerformance.mockResolvedValue({
    ...usagePerformanceFixture(),
    activity: models.map((model) => ({ bucket: '2026-12-23 08:00', model, requests: 5 })),
  } as unknown as UsagePerformanceResponse)
  const wrapper = mount(UsageStudy, {
    props: { startDate: '2026-12-22', endDate: '2026-12-23', filters: {}, modelSource: 'requested', granularity: 'hour' },
    global: { stubs: { TitleCard: true } },
  })
  await flushPromises()
  const strong = () => (wrapper.findComponent({ name: 'Line' }).props('data') as any).datasets
    .filter((line: { borderColor: string; backgroundColor: string }) => line.borderColor === line.backgroundColor)
    .map((line: { label: string }) => line.label)
  const pick = (index: number) => wrapper.findAll('[data-testid^="usage-study-pick"]')[index]!.trigger('click')
  return { wrapper, strong, pick }
}

describe('UsageStudy plot', () => {
  beforeEach(() => getPerformance.mockReset())

  it('keeps the chosen model at full strength and lets the others step back', async () => {
    const { strong, pick } = await study([ALPHA, BETA, USAGE_PERFORMANCE_OTHERS])
    expect(strong()).toEqual([ALPHA])
    await pick(1)
    expect(strong()).toEqual([BETA])
  })

  it('brings the grey line forward for a chosen model that is part of it', async () => {
    const { strong, pick } = await study([ALPHA, BETA, USAGE_PERFORMANCE_OTHERS])
    await pick(2)
    expect(strong()).toEqual(['admin.usage.study.others'])
  })

  it('gives every figure of the pair a note, the cost what one request took', async () => {
    const before = currencyRate.value
    currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
    const { wrapper } = await study([ALPHA, BETA])
    const rooms = wrapper.findAll('[data-testid="usage-study-detail"] .ag-figures > div')
    expect(rooms).toHaveLength(4)
    expect(rooms.every((room) => room.get('.ag-figure-note').text() !== '')).toBe(true)
    expect(rooms[1]!.get('.ag-figure-note').text()).toBe('admin.usage.study.each')
    currencyRate.value = before
  })

  it('leaves every line as it is when the chosen model has none', async () => {
    const { strong, pick } = await study([ALPHA, BETA])
    await pick(2)
    expect(strong()).toEqual([ALPHA, BETA])
    expect(strong()).not.toContain(GAMMA)
  })
})
