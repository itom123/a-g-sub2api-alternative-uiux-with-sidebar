import { describe, expect, it } from 'vitest'
import {
  buildComparisonCatalog, compactPrice, createPriceAxis, createProjection, DEFAULT_CAMERA,
  defaultModelSelection, exactPrice, MAX_COMPARISON_MODELS, reconcileModelSelection, rotatePoint
} from '../pricingComparison'
import { group, interval, tokenModel, tokenPricing } from './fixtures'

describe('actual standard-period token prices', () => {
  it('applies the personal rate once and does not apply peak/time/reasoning multipliers', () => {
    const model = tokenModel({
      time_pricing: { timezone: 'Asia/Shanghai', periods: [{ start_time: '09:00', end_time: '21:00', multiplier: 9 }] },
      pricing: tokenPricing({ reasoning_effort_multipliers: { high: 7 } })
    })
    const catalog = buildComparisonCatalog([group({ rate_multiplier: 4, user_rate_multiplier: 0.5, models: [model] })])
    expect(catalog.models[0].prices.input).toBeCloseTo(1.5)
    expect(catalog.models[0].prices.output).toBeCloseTo(7.5)
    expect(catalog.models[0].prices.cacheRead).toBeCloseTo(0.15)
    expect(catalog.models[0].personalRate).toBe(true)
  })

  it('uses the rate of the model itself instead of the group and personal rates', () => {
    const pricing = tokenPricing({ input_price: 0.15e-6, output_price: 0.6e-6, cache_read_price: 0.003e-6 })
    const catalog = buildComparisonCatalog([group({
      rate_multiplier: 0.27, user_rate_multiplier: 0.225,
      models: [tokenModel({ name: 'deepseek-flash', platform: 'deepseek', rate_multiplier: 1, pricing }), tokenModel({ name: 'other', pricing })]
    })])
    expect(catalog.models[0]).toMatchObject({ rate: 1, personalRate: false })
    expect(catalog.models[0].prices.output).toBeCloseTo(0.6)
    expect(catalog.models[1]).toMatchObject({ rate: 0.225, personalRate: true })
    expect(catalog.models[1].prices.output).toBeCloseTo(0.135)
  })

  it('preserves explicit zero, absent fields, and a zero personal rate', () => {
    const catalog = buildComparisonCatalog([group({
      user_rate_multiplier: 0, rate_multiplier: 3,
      models: [tokenModel({ pricing: tokenPricing({ input_price: 1e-6, output_price: 0, cache_read_price: null }) })]
    })])
    expect(catalog.models[0].prices).toEqual({ input: 0, output: 0, cacheRead: null })
  })

  it('resolves the first basic interval with absolute and relative prices, independent of array order', () => {
    const pricing = tokenPricing({ intervals: [
      interval({ min_tokens: 272000, input_price: 100e-6, output_price: 1000e-6 }),
      interval({ min_tokens: 0, max_tokens: 272000, input_price: 2e-6, output_multiplier: 2, cache_read_multiplier: 0 })
    ] })
    const model = buildComparisonCatalog([group({ rate_multiplier: 0.25, models: [tokenModel({ pricing })] })]).models[0]
    expect(model.prices.input).toBeCloseTo(0.5)
    expect(model.prices.output).toBeCloseTo(7.5)
    expect(model.prices.cacheRead).toBe(0)
  })

  it('keeps the flat base when intervals contain only long-context overrides', () => {
    const pricing = tokenPricing({ intervals: [interval({ min_tokens: 272000, input_price: 50e-6, output_multiplier: 10 })] })
    const model = buildComparisonCatalog([group({ models: [tokenModel({ pricing })] })]).models[0]
    expect(model.prices.input).toBeCloseTo(3)
    expect(model.prices.output).toBeCloseTo(15)
  })

  it('checks redaction before reading stray pricing or official pricing', () => {
    const hidden = tokenModel({ pricing_hidden: true })
    Object.defineProperty(hidden, 'pricing', { get: () => { throw new Error('redacted pricing was read') } })
    Object.defineProperty(hidden, 'official_pricing', { get: () => { throw new Error('redacted reference was read') } })
    const catalog = buildComparisonCatalog([group({ models: [hidden] })])
    expect(catalog.models).toEqual([])
    expect(catalog.hiddenCount).toBe(1)
  })

  it('never fills a missing paid field with reference pricing or cache write pricing', () => {
    const missing = tokenModel({ pricing: tokenPricing({ input_price: null, output_price: 2e-6, cache_read_price: null, cache_write_price: 5e-6 }) })
    const catalog = buildComparisonCatalog([group({ models: [missing, tokenModel({ name: 'official-only', pricing: null })] })])
    expect(catalog.models[0].prices).toEqual({ input: null, output: 2, cacheRead: null })
    expect(catalog.models).toHaveLength(1)
    expect(catalog.unavailableCount).toBe(1)
  })

  it.each(['image', 'video', 'per_request'] as const)('excludes %s even if token-like fields are present', billing_mode => {
    const catalog = buildComparisonCatalog([group({ models: [tokenModel({ pricing: tokenPricing({ billing_mode }) })] })])
    expect(catalog.models).toHaveLength(0)
    expect(catalog.nonTokenCount).toBe(1)
  })

  it.each([undefined, ''])('matches the full table legacy token default for missing/empty billing mode (%s)', billingMode => {
    const pricing = tokenPricing()
    Object.assign(pricing, { billing_mode: billingMode })
    const catalog = buildComparisonCatalog([group({ models: [tokenModel({ pricing })] })])
    expect(catalog.models).toHaveLength(1)
    expect(catalog.models[0].prices.input).toBeCloseTo(3)
  })

  it('excludes invalid raw/interval prices and invalid relative rules without manufacturing valid prices', () => {
    const model = tokenModel({ pricing: tokenPricing({
      input_price: -1e-6, output_price: Infinity, cache_read_price: NaN,
      intervals: [interval({ input_multiplier: -2, output_price: -3, cache_read_multiplier: Infinity })]
    }) })
    expect(buildComparisonCatalog([group({ models: [model] })]).models).toEqual([])
    expect(buildComparisonCatalog([group({ rate_multiplier: -1 })]).models).toEqual([])
    expect(buildComparisonCatalog([group({ user_rate_multiplier: NaN })]).models).toEqual([])
  })

  it('can use a valid absolute interval price even if its flat base is invalid', () => {
    const model = tokenModel({ pricing: tokenPricing({ input_price: NaN, intervals: [interval({ input_price: 0 })] }) })
    expect(buildComparisonCatalog([group({ models: [model] })]).models[0].prices.input).toBe(0)
  })
})

describe('model selection', () => {
  it('distinguishes the same name in different groups/platforms without delimiter collisions', () => {
    const catalog = buildComparisonCatalog([
      group({ models: [tokenModel(), tokenModel({ platform: 'other' })] }),
      group({ id: 2, name: '专属分组', models: [tokenModel()] })
    ])
    expect(new Set(catalog.models.map(model => model.id)).size).toBe(3)
    expect(catalog.models.map(model => model.groupName)).toEqual(['标准分组', '标准分组', '专属分组'])
  })

  it('diversifies real providers and price extremes and never exceeds the maximum', () => {
    const catalog = buildComparisonCatalog([group({ models: Array.from({ length: 20 }, (_, index) => tokenModel({
      name: `actual-${index}`, platform: `platform-${index % 3}`,
      pricing: tokenPricing({ input_price: 10 ** (index / 3) * 1e-9, output_price: 10 ** (index / 3) * 2e-9 })
    })) })])
    const ids = defaultModelSelection(catalog.models)
    const selected = catalog.models.filter(model => ids.includes(model.id))
    expect(selected.map(model => model.name)).toContain('actual-0')
    expect(selected.map(model => model.name)).toContain('actual-19')
    expect(new Set(selected.map(model => model.platform)).size).toBe(3)
    expect(defaultModelSelection(catalog.models, 99)).toHaveLength(MAX_COMPARISON_MODELS)
  })

  it('removes unavailable/hidden identities and duplicates during authorization reconciliation', () => {
    const old = buildComparisonCatalog([group({ models: [tokenModel(), tokenModel({ name: 'removed' })] })]).models
    const next = buildComparisonCatalog([group({ models: [tokenModel({ name: 'removed', pricing_hidden: true }), tokenModel()] })]).models
    expect(reconcileModelSelection([...old.map(model => model.id), old[0].id], next)).toEqual([old[0].id])
    expect(reconcileModelSelection(old.map(model => model.id), [])).toEqual([])
  })
})

describe('price axes and 3D geometry', () => {
  it('spreads many orders of magnitude on a truthful positive log axis', () => {
    const axis = createPriceAxis([1e-8, 0.1, 30, 500, 0, null], 'log')
    expect(axis.ticks.length).toBeLessThanOrEqual(7)
    expect(axis.fraction(1e-8)).toBeGreaterThan(0)
    expect(axis.fraction(0.1)! - axis.fraction(1e-8)!).toBeGreaterThan(0.4)
    expect(axis.fraction(500)).toBeLessThanOrEqual(1)
    expect(axis.fraction(null)).toBeNull()
    expect(axis.fraction(0)).toBe(0)
    for (const value of axis.ticks) expect(Math.log10(value)).toBeCloseTo(Math.round(Math.log10(value)))
    const middle = createPriceAxis([1, 10, 100], 'log')
    expect(middle.fraction(10)! - middle.fraction(1)!).toBeCloseTo(middle.fraction(100)! - middle.fraction(10)!)
  })

  it('uses a zero-origin linear scale and handles all-zero/all-missing input honestly', () => {
    const axis = createPriceAxis([0, 2, 4, null], 'linear')
    expect(axis.ticks[0]).toBe(0)
    expect(axis.fraction(2)).toBeCloseTo(axis.fraction(4)! / 2)
    expect(createPriceAxis([0, null], 'log').ticks).toEqual([])
    expect(createPriceAxis([null], 'linear').fraction(null)).toBeNull()
  })

  it('keeps tiny exact values distinct from zero and allows compact axis notation', () => {
    expect(exactPrice(1e-12)).not.toBe('0')
    expect(exactPrice(0)).toBe('0')
    expect(exactPrice(null)).toBe('未提供')
    expect(compactPrice(10000)).toBe('10K')
    expect(compactPrice(1e-6)).toBe('1e-6')
  })

  it.each(['log', 'linear'] as const)('keeps finite extreme %s axes finite', mode => {
    for (const value of [Number.MIN_VALUE, Number.MAX_VALUE]) {
      const axis = createPriceAxis([value], mode)
      expect(axis.ticks.every(tick => Number.isFinite(tick))).toBe(true)
      expect(axis.max).toBeGreaterThanOrEqual(value)
      expect(axis.fraction(value)).toBeGreaterThan(0)
      expect(axis.fraction(value)).toBeLessThanOrEqual(1)
    }
  })

  it('actually rotates depth and keeps the rotating volume inside desktop/phone bounds', () => {
    const point = { x: 1.4, y: 2.2, z: -0.9 }
    expect(rotatePoint(point, DEFAULT_CAMERA)).not.toEqual(rotatePoint(point, { ...DEFAULT_CAMERA, yaw: 1 }))
    for (const width of [260, 390, 760]) for (const yaw of [-3, -1.5, 0, 1.5, 3]) for (const pitch of [0.12, 0.45, 1.15]) {
      const project = createProjection({ yaw, pitch, zoom: 1.25 }, width, 320)
      for (const x of [-1.4, 1.4]) for (const y of [-0.23, 2.2]) for (const z of [-0.9, 0.9]) {
        const screen = project({ x, y, z })
        expect(screen.x).toBeGreaterThan(0)
        expect(screen.x).toBeLessThan(width)
        expect(screen.y).toBeGreaterThan(0)
        expect(screen.y).toBeLessThan(320)
      }
    }
  })
  it('keeps landscape category spacing inside the viewport while orbiting', () => {
    for (const width of [320, 820, 1600]) for (const stretch of [1, 2.8, 4.5]) for (const yaw of [-2, -.35, 1.5]) {
      const project = createProjection({ yaw, pitch: .45, zoom: 1.25 }, width, 370, stretch)
      for (const x of [-1.4, 1.4]) for (const y of [-.23, 2.2]) for (const z of [-.9, .9]) {
        const screen = project({ x: x * stretch, y, z })
        expect(screen.x).toBeGreaterThan(0)
        expect(screen.x).toBeLessThan(width)
        expect(screen.y).toBeGreaterThan(0)
        expect(screen.y).toBeLessThan(370)
      }
    }
  })
})
