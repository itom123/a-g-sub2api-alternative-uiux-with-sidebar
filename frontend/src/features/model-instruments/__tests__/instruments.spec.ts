import { describe, expect, it } from 'vitest'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { MonitorMatrixResponse } from '@/api/channelMonitorV2'
import { allItems, buildSections, decades, deviation, evenColumns, linearTicks, logScale, logTicks, priceDigits, undrawnModels } from '../instruments'
import { groupFacts } from '../groups'
import { peakAt } from '../peak'
import { modelStatuses } from '../status'

const priced = (name: string, platform: string, input: number, output: number, more: Partial<PlazaModel> = {}): PlazaModel => ({
  name, platform, official_pricing: null,
  pricing: { billing_mode: 'token', input_price: input / 1e6, output_price: output / 1e6, cache_read_price: input / 1e7, cache_write_price: null, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] } as unknown as PlazaModel['pricing'], ...more,
})
const group = (id: number, name: string, platform: string, rate: number, models: PlazaModel[], more: Partial<ModelPlazaGroup> = {}) => ({ id, name, platform, rate_multiplier: rate, subscription_type: 'standard', is_exclusive: false, models, ...more }) as ModelPlazaGroup
const gpt = group(10, 'GPT', 'openai', 0.225, [priced('gpt-a', 'openai', 2, 10), priced('gpt-b', 'openai', 0.1, 0.5)])
const claude = group(25, 'Claude', 'anthropic', 0.27, [priced('claude-x', 'anthropic', 10, 50)])
const mixed = group(31, 'Mixed', 'composite', 0.27, [priced('claude-x', 'openai', 2, 10, { served_model: 'gpt-a' }), priced('gpt-a', 'openai', 2, 10), priced('claude-y', 'anthropic', 4, 20)])

describe('models on an instrument', () => {
  it('shows each model once under its provider, the cheapest first, at the lowest price the reader can have', () => {
    // Providers of the same size stand in the order of their names.
    const [anthropic, openai] = buildSections([gpt, claude, mixed])
    expect(openai!.items.map(item => item.name)).toEqual(['gpt-b', 'gpt-a'])
    expect(openai!.items[1]!.offer.group).toBe('GPT')
    expect(openai!.items[1]!.offer.prices.output).toBeCloseTo(2.25)
    expect(anthropic!.items.map(item => item.name)).toEqual(['claude-y', 'claude-x'])
  })
  it('never draws the price of a routed name as the price of the model it is called after', () => {
    const item = allItems(buildSections([gpt, claude, mixed])).find(entry => entry.name === 'claude-x')!
    expect(item.platform).toBe('anthropic')
    expect(item.offer.prices.output).toBeCloseTo(13.5)
    // The cheaper way through the composite group is still told, with the model that answers.
    expect(item.offers.map(offer => [offer.group, offer.served])).toEqual([['Mixed', 'gpt-a'], ['Claude', undefined]])
  })
  it('puts a routed name with the provider that answers where its group stands alone', () => {
    const openai = buildSections([mixed]).find(section => section.platform === 'openai')!
    expect(openai.items.map(item => [item.name, item.served])).toEqual([['claude-x', 'gpt-a'], ['gpt-a', undefined]])
  })
  it('prefers pay as you go to a subscription at the same price, whatever a float makes of it', () => {
    const plan = group(3, 'Plan', 'openai', 0.225, [priced('gpt-a', 'openai', 2, 10.000000000000002)], { subscription_type: 'subscription', is_exclusive: true })
    expect(allItems(buildSections([plan, gpt])).find(item => item.name === 'gpt-a')!.offer.group).toBe('GPT')
  })
  it('names a hidden price instead of drawing it, and draws no empty provider', () => {
    const hidden = group(5, 'Hidden', 'typesafe', 1, [priced('jev', 'typesafe', 1, 1, { pricing_hidden: true, pricing: null })])
    expect(buildSections([gpt, hidden]).map(section => section.platform)).toEqual(['openai'])
    expect(undrawnModels([gpt, hidden])).toEqual([{ key: 'typesafe:jev', name: 'jev', platform: 'typesafe', reason: 'hidden' }])
  })
  it('sorts groups by how they are paid, then by rate', () => {
    const plan = group(3, 'Plan', 'openai', 0.1, [], { subscription_type: 'subscription' })
    expect(groupFacts([plan, mixed, gpt]).map(entry => [entry.name, entry.routes])).toEqual([['GPT', 0], ['Mixed', 1], ['Plan', 0]])
  })
})

describe('scales', () => {
  it('starts and ends a ruler at powers of ten that hold every price', () => {
    expect(decades([0.13, 67])).toEqual({ min: 0.1, max: 100, count: 3 })
    expect(decades([1, 10])).toEqual({ min: 1, max: 10, count: 1 })
    expect(decades([])).toEqual({ min: 0.1, max: 100, count: 3 })
  })
  it('gives each power of ten the same length and keeps every value on the ruler', () => {
    const scale = logScale(0.1, 100)
    expect([0.1, 1, 10, 100].map(scale).map(value => Number(value.toFixed(6)))).toEqual([0, 0.333333, 0.666667, 1])
    expect([scale(0.0001), scale(5000), scale(null)]).toEqual([0, 1, 0])
    expect(logTicks(0.1, 100).filter(tick => tick.level === 0)).toHaveLength(4)
  })
  it('ends an even ruler at a printed number over the longest value', () => {
    const ticks = linearTicks(5.58, 6)
    expect(ticks[ticks.length - 1]).toMatchObject({ value: 6, at: 1, level: 0 })
    expect(linearTicks(0.7).at(-1)!.value).toBeGreaterThanOrEqual(0.7)
  })
  it('writes small prices with three decimals and a missing one as a dash', () => {
    expect([0.0134, 0.0996, 13.408, 0, null].map(priceDigits)).toEqual(['0.013', '0.10', '13.41', '0', '—'])
  })
  it('measures a price against its reference', () => {
    expect(deviation(0.00002, 0.00001)).toBeCloseTo(1)
    expect(deviation(0.1 + 0.2, 0.3)).toBe(0)
    expect(deviation(1, null)).toBeNull()
  })
  it('leaves no row half empty where a number of columns divides', () => {
    expect([12, 3, 6, 5, 1].map(count => evenColumns(count, 4))).toEqual([4, 3, 3, 4, 1])
  })
})

describe('time', () => {
  const time = { timezone: 'Asia/Shanghai', weekdays_only: true, periods: [{ start_time: '09:00', end_time: '12:00', multiplier: 2 }, { start_time: '14:00', end_time: '18:00', multiplier: 2 }] }
  it('knows the peak in the zone of the price, not of the reader, and not at the weekend', () => {
    expect(peakAt(time, Date.parse('2026-12-25T09:18:00Z'))).toEqual({ minute: 17 * 60 + 18, factor: 2 })
    expect(peakAt(time, Date.parse('2026-12-25T10:00:00Z')).factor).toBe(1)
    expect(peakAt(time, Date.parse('2026-12-26T02:00:00Z')).factor).toBe(1)
  })
  it('puts every model on the same parts and says how old its last answer is', () => {
    const health = { error_rate: 'unknown' }, metrics = (error_rate = 0) => ({ has_observation: true, request_count: 0, error_rate, ttft: { avg_ms: 800 } })
    const at = (hour: number) => `2026-12-25T0${hour}:00:00Z`
    const matrix = { coverage: { requested_start: at(0), requested_end: at(6), bucket_seconds: 3600, data_through: at(5) }, items: [
      { platform: 'openai', model: 'now', metrics: metrics(), health, buckets: [{ bucket_start: at(5), metrics: metrics(), health }] },
      { platform: 'openai', model: 'ill', metrics: metrics(0.5), health, buckets: [{ bucket_start: at(1), metrics: metrics(0.9), health }] },
      // A bad month must not colour a day whose requests were all answered.
      { platform: 'openai', model: 'mended', metrics: metrics(0.15), health: { error_rate: 'warning' }, buckets: [{ bucket_start: at(2), metrics: metrics(0.3), health: { error_rate: 'critical' } }, { bucket_start: at(4), metrics: metrics(), health }] },
      { platform: 'openai', model: 'silent', metrics: metrics(), health, buckets: [] }, { platform: 'openai', model: '__other__', metrics: metrics(), health, buckets: [] },
    ] } as unknown as MonitorMatrixResponse
    const statuses = modelStatuses(matrix)
    expect([...statuses.keys()]).toEqual(['openai:now', 'openai:ill', 'openai:mended'])
    expect(statuses.get('openai:now')).toMatchObject({ state: 'ok', recent: true, first: 800 })
    expect(statuses.get('openai:ill')).toMatchObject({ state: 'issue', recent: false })
    expect(statuses.get('openai:ill')!.cells.map(cell => cell.state)).toEqual(['none', 'issue', 'none', 'none', 'none', 'none'])
    expect(statuses.get('openai:mended')).toMatchObject({ state: 'ok' })
    expect(statuses.get('openai:mended')!.cells.map(cell => cell.state)).toEqual(['none', 'none', 'issue', 'none', 'ok', 'none'])
  })
})
