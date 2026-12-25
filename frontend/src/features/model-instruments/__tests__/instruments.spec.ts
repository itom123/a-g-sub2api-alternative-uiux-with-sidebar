import { describe, expect, it } from 'vitest'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { MonitorMatrixResponse } from '@/api/channelMonitorV2'
import { allItems, aroundVersion, buildSections, decades, deviation, evenColumns, logScale, logTicks, priceDigits, shortName, undrawnModels } from '../instruments'
import { groupFacts, groupNote, groupTitle, nameWithoutProvider } from '../groups'
import { around, sector, shortWay, spokeAt } from '../dial'
import { isOff, offBy, socketOf, wiring } from '../desk'
import { officialModel, officialSheet, payFigures, priceSheet, unitPrice } from '../sheet'
import { peakAt } from '../peak'
import { answeredElsewhere, modelStatuses } from '../status'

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
    expect(undrawnModels([gpt, hidden])).toEqual([{ key: 'typesafe:jev', name: 'jev', platform: 'typesafe', reason: 'hidden', price: null }])
  })
  it('sorts groups by how they are paid, then by rate', () => {
    const plan = group(3, 'Plan', 'openai', 0.1, [], { subscription_type: 'subscription' })
    expect(groupFacts([plan, mixed, gpt]).map(entry => [entry.name, entry.routes])).toEqual([['GPT', 0], ['Mixed', 1], ['Plan', 0]])
  })
})

describe('names', () => {
  it('knows a model that another provider answers, and says nothing of a name it cannot place', () => {
    expect(answeredElsewhere('claude-haiku-5-5', 'deepseek')).toBe(true)
    expect([['claude-haiku-5-5', 'anthropic'], ['gpt-6', 'openai'], ['o3', 'openai'], ['jev-latest', 'openai']].map(([name, home]) => answeredElsewhere(name!, home!))).toEqual([false, false, false, false])
  })
  it('charges a model with a rate of its own at that rate, whatever the group and the reader have', () => {
    const own = { ...priced('deepseek-flash', 'deepseek', 1, 4), rate_multiplier: 1 } as unknown as PlazaModel
    const home = { id: 1, name: 'g', platform: 'composite', rate_multiplier: 0.27, user_rate_multiplier: 0.2, models: [own, priced('gpt', 'openai', 1, 4)] } as unknown as ModelPlazaGroup
    const offers = Object.fromEntries(allItems(buildSections([home])).map(item => [item.name, item.offer]))
    expect([offers['deepseek-flash']!.rate, offers['deepseek-flash']!.prices.output, offers['deepseek-flash']!.personal]).toEqual([1, 4, false])
    expect([offers.gpt!.rate, offers.gpt!.personal]).toEqual([0.2, true])
    const image = { ...own, pricing: { billing_mode: 'image', per_request_price: 0.5, intervals: [] } } as unknown as PlazaModel
    expect(unitPrice(image, { ...home, image_rate_independent: true, image_rate_multiplier: 3 })?.prices[0]?.usd).toBe(0.5)
  })
  it('keeps a version in one piece and the name whole', () => {
    expect(['claude-opus-5-5', 'gpt-5.6-terra', 'claude-haiku-4-5-20251001', 'codex-auto-review', 'gpt-6-luna'].map(name => aroundVersion(name)[1])).toEqual(['5-5', '5.6', '4-5', '', ''])
    expect(aroundVersion('claude-haiku-4-5-20251001').join('')).toBe('claude-haiku-4-5-20251001')
  })
  it('gives a group whose provider was cut from its name that provider back', () => {
    const cut = groupTitle('openai-团队', 'openai')
    expect(nameWithoutProvider('交响', 'composite')).toBe(false)
    expect(groupTitle('交响', 'composite')).toBe('交响')
    expect(cut === 'openai-团队' || cut.startsWith('OpenAI ')).toBe(true)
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
  it('writes a small price out instead of rounding it to nothing, and a missing one as a dash', () => {
    expect([0.0134, 0.0996, 13.408, 0, null, 0.00045].map(priceDigits)).toEqual(['0.013', '0.10', '13.41', '0', '—', '0.00045'])
  })
  it('cuts a long name in its middle, so that versions stay apart', () => {
    expect(shortName('codex-auto-review')).toBe('codex-auto-review')
    expect(shortName('claude-opus-4-5-20251101')).toBe('claude-opu…251101')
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

describe('the whole price list', () => {
  const tier = (min: number, max: number | null, more: object) => ({ min_tokens: min, max_tokens: max, input_price: null, output_price: null, cache_write_price: null, cache_read_price: null, per_request_price: null, ...more })
  const long = (intervals: object[], more: object = {}) => ({ ...priced('m', 'openai', 2, 10), pricing: { ...priced('m', 'openai', 2, 10).pricing, intervals, ...more } }) as unknown as PlazaModel
  const value = (sheet: ReturnType<typeof priceSheet>, key: string) => sheet.rows.find(row => row.key === key)?.paid.map(price => price == null ? null : Number(price.toFixed(6)))
  it('has a column for each length of context, from low to high, with the rate applied once', () => {
    const sheet = priceSheet(long([tier(272000, null, { input_multiplier: 2, output_multiplier: 1.5 }), tier(0, 272000, { input_price: 2e-6, output_price: 1e-5 })]), 0.5)
    expect(sheet.tiers).toEqual(['≤272K', '>272K'])
    expect(value(sheet, 'input')).toEqual([1, 2])
    expect(value(sheet, 'output')).toEqual([5, 7.5])
  })
  it('puts the basic price first where only longer contexts have a price of their own', () => {
    const sheet = priceSheet(long([tier(200000, null, { input_price: 4e-6, output_price: 2e-5 })]), 1)
    expect(sheet.tiers).toEqual(['≤200K', '>200K'])
    expect(value(sheet, 'input')).toEqual([2, 4])
  })
  it('keeps a free tier free, and a price nobody set apart from it', () => {
    const sheet = priceSheet(long([tier(0, 1000, { input_multiplier: 0 }), tier(1000, null, {})], { cache_write_price: null }), 1)
    expect(value(sheet, 'input')).toEqual([0, 2])
    expect(sheet.rows.some(row => row.key === 'write')).toBe(false)
  })
  it('reads the 12-hour writes from their own list, by the same limits', () => {
    const model = { ...long([tier(0, 272000, { input_price: 2e-6 }), tier(272000, null, { input_price: 4e-6 })]), cache_write_12h_prices: [{ min_tokens: 0, max_tokens: 272000, price: 5e-6 }, { min_tokens: 272000, max_tokens: null, price: 1e-5 }] }
    expect(value(priceSheet(model, 0.2), 'write12h')).toEqual([1, 2])
    expect(value(priceSheet({ ...model, pricing: long([]).pricing } as PlazaModel, 1), 'write12h')).toEqual([5, 10])
  })
  it('never multiplies the official price, and says where a group does not ask more for long contexts', () => {
    const official = { input_price: 2e-6, output_price: 1e-5, cache_read_price: 2e-7, cache_write_price: null, intervals: [tier(0, 272000, { input_price: 2e-6, output_price: 1e-5 }), tier(272000, null, { input_price: 4e-6, output_price: 1.5e-5 })] }
    const model = { ...priced('m', 'openai', 2, 10), official_pricing: official } as unknown as PlazaModel
    const sheet = priceSheet(model, 0.2)
    expect(sheet.flat).toBe(true)
    expect(sheet.rows[0]!.official).toEqual([2])
    expect(officialSheet(model).tiers).toEqual(['≤272K', '>272K'])
    expect(payFigures(model, 0.2).map(figure => figure.flat)).toEqual([true, true])
    expect(payFigures(officialModel(model), 1).map(figure => figure.tiers.map(({ name, usd }) => [name, usd]))).toEqual([[['>272K', 4]], [['>272K', 15]]])
  })
  it('lists how hard thinking counts, in the order of the levels, and leaves out what changes nothing', () => {
    expect(priceSheet(long([], { reasoning_effort_multipliers: { max: 3, high: 2, low: 1, odd: 9 } }), 1).efforts).toEqual([['high', 2], ['max', 3]])
  })
  it('prices images and video at the rate that holds for them', () => {
    const image = { ...priced('i', 'openai', 0, 0), pricing: { billing_mode: 'image', per_request_price: 0.1, intervals: [] } } as unknown as PlazaModel
    const video = { ...image, pricing: { billing_mode: 'video', per_request_price: null, intervals: [{ ...tier(0, null, { per_request_price: 0.4 }), tier_label: '720p' }] } } as unknown as PlazaModel
    const home = group(1, 'G', 'openai', 0.5, [], { image_rate_independent: true, image_rate_multiplier: 2, video_rate_independent: true, video_rate_multiplier: 0.25 })
    expect(unitPrice(image, home)).toEqual({ unit: 'image', prices: [{ tier: '', usd: 0.2 }] })
    expect(unitPrice(video, home)).toEqual({ unit: 'second', prices: [{ tier: '720p', usd: 0.1 }] })
    expect(unitPrice(image, group(1, 'G', 'openai', 0.5, []))!.prices[0]!.usd).toBeCloseTo(0.05)
    expect(unitPrice(priced('t', 'openai', 1, 1), home)).toBeNull()
  })
  it('reads an owner\'s note without the list of routes that grows old', () => {
    expect(groupNote('多模型兼容线路，仅向已授权账户开放。以下调用名会转到对应模型，按实际模型计费：\n\nclaude-x → gpt-a\nclaude-y → gpt-b')).toBe('多模型兼容线路，仅向已授权账户开放。')
    expect(groupNote('适合写作：阅读与代码。')).toBe('适合写作：阅读与代码。')
    expect(groupNote(undefined)).toBe('')
  })
})

describe('the dial', () => {
  const sections = [{ platform: 'a', label: 'A', items: Array.from({ length: 12 }, (_, i) => `a${i}`) }, { platform: 'b', label: 'B', items: ['b0'] }]
  it('gives every model the same share, once round, with its provider over it', () => {
    const { spokes, bows } = around(sections)
    expect(spokes).toHaveLength(13)
    expect(new Set(spokes.map(spoke => spoke.unit.toFixed(6))).size).toBe(1)
    expect(spokes[0]!.angle - spokes[0]!.unit / 2 + 360 - (spokes[12]!.angle + spokes[12]!.unit / 2)).toBeGreaterThanOrEqual(17 - 1e-6)
    expect(bows.map(bow => [bow.platform, bow.count])).toEqual([['a', 12], ['b', 1]])
    expect(bows[0]!.to).toBeLessThan(bows[1]!.from)
  })
  it('finds the model at an angle and none in the gap on top', () => {
    const { spokes } = around(sections)
    expect(spokeAt(spokes, spokes[4]!.angle)!.item).toBe('a4')
    expect(spokeAt(spokes, 0)).toBeUndefined()
  })
  it('turns the hand the short way, and draws nothing where there is nothing', () => {
    expect(shortWay(350, 10)).toBe(370)
    expect(shortWay(10, 350)).toBe(-10)
    expect(sector(10, 10, 0, 5)).toBe('')
    expect(around([])).toEqual({ spokes: [], bows: [] })
  })
})

describe('where a price comes from', () => {
  const official = { input_price: 1e-5, output_price: 5e-5, cache_read_price: 1e-6, cache_write_price: null }
  const model = (source: string, input = 10, output = 50) => ({ ...priced('astra', 'openai', input, output), official_pricing: official, price_source: source }) as unknown as PlazaModel
  const [section] = buildSections([group(6, 'Admin', 'openai', 0.2, [model('group', 20, 100)]), group(10, 'GPT', 'openai', 0.225, [model('litellm')]), group(11, 'Hand', 'openai', 0.3, [model('channel')])])
  it('wires a model to each place that sets its price for some group', () => {
    const wires = wiring(section!.items[0]!)
    expect(wires.map(wire => [wire.socket, wire.offers.map(offer => offer.group), wire.off])).toEqual([['group', ['Admin'], 1], ['channel', ['Hand'], 0], ['catalog', ['GPT'], 0]])
    expect(wires.map(isOff)).toEqual([true, false, false])
  })
  it('measures the price itself, not the rate of the group, and nothing without an official price', () => {
    const offers = section!.items[0]!.offers
    expect(offBy(offers.find(offer => offer.group === 'GPT')!)).toBe(0)
    expect(socketOf(offers.find(offer => offer.group === 'Admin')!)).toBe('group')
    expect(offBy(buildSections([group(1, 'G', 'openai', 1, [priced('x', 'openai', 1, 5)])])[0]!.items[0]!.offer)).toBeNull()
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
