import type { ModelPlazaGroup, PlazaModel, PlazaTimePricing } from '@/api/modelPlaza'
import type { UserSupportedModelPricing } from '@/api/channels'
import type { PlazaOfficialPricing } from '@/api/modelPlaza'
import { buildComparisonCatalog, validPrice, type PriceValues } from '@/features/pricing-comparison/pricingComparison'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { unitPrice, type UnitPrice } from './sheet'

/** One way to call a model: a group, its rate, and what a million tokens cost there (USD, rate included). */
export interface Offer {
  groupId: number
  group: string
  rate: number
  personal: boolean
  kind: 'metered' | 'subscription' | 'exclusive'
  composite: boolean
  /** The model that answers and is billed, where the group sends the name elsewhere. */
  served?: string
  platform: string
  prices: PriceValues
  pricing: UserSupportedModelPricing
  official: PlazaOfficialPricing | null
  time?: PlazaTimePricing
  /** What the server said of the model in this group: the whole price list is read from it. */
  source: PlazaModel
  home: ModelPlazaGroup
}

/** One model as an instrument shows it: the offer that is drawn, and all others. */
export interface Instrument {
  key: string
  name: string
  platform: string
  served?: string
  offer: Offer
  offers: Offer[]
}

/** A model whose price an instrument cannot draw: not published, or not billed by the token. */
export interface Undrawn { key: string; name: string; platform: string; reason: 'hidden' | 'unit'; price?: UnitPrice | null }
export interface InstrumentSection { platform: string; label: string; items: Instrument[]; offer?: Offer; rates: [number, number] }

/** A difference in the last digit of a float is none. */
const apart = (a: number | null, b: number | null) => { const x = a ?? Infinity, y = b ?? Infinity; return x === y || Math.abs(x - y) <= 1e-9 * Math.max(x, y) ? 0 : x - y }
const cheaper = (a: Offer, b: Offer) => apart(a.prices.output, b.prices.output) || apart(a.prices.input, b.prices.input)
const kindOrder = { metered: 0, exclusive: 1, subscription: 2 }

function offersOf(groups: ModelPlazaGroup[]) {
  const found: Array<{ name: string; offer: Offer }> = []
  const undrawn = new Map<string, Undrawn>()
  for (const group of groups) {
    // The same gate as the comparison: hidden, unpriced and non-token models never reach a scale.
    const drawn = new Map(buildComparisonCatalog([group]).models.map(model => [`${model.platform}:${model.name}`, model]))
    for (const model of group.models) {
      if (model.name === '__other__') continue
      const platform = model.platform || group.platform
      const priced = drawn.get(`${model.platform}:${model.name}`)
      if (!priced || !model.pricing) {
        const key = `${platform}:${model.name}`
        undrawn.set(key, { key, name: model.name, platform, reason: model.pricing_hidden || !model.pricing ? 'hidden' : 'unit', price: model.pricing_hidden ? null : unitPrice(model, group) })
        continue
      }
      found.push({
        name: model.name,
        offer: {
          groupId: group.id, group: groupDisplayName(group.name, group.platform), rate: priced.rate, personal: priced.personalRate,
          kind: group.subscription_type === 'subscription' ? 'subscription' : group.is_exclusive ? 'exclusive' : 'metered',
          composite: group.platform === 'composite', served: model.served_model || undefined, platform,
          prices: priced.prices, pricing: model.pricing, official: model.official_pricing, time: model.time_pricing, source: model, home: group,
        },
      })
    }
  }
  return { found, undrawn }
}

/** Models without a price to draw, once each; not those that another group does price. */
export function undrawnModels(groups: ModelPlazaGroup[]): Undrawn[] {
  const { found, undrawn } = offersOf(groups)
  const priced = new Set(found.map(entry => entry.name))
  return [...new Map([...undrawn.values()].filter(item => !priced.has(item.name)).map(item => [item.name, item])).values()]
}

/**
 * The models of every provider, each once and the cheapest first. The drawn price is the lowest the reader can have; of
 * equal ones the pay-as-you-go group of the provider itself stands first. A name that a composite group sends elsewhere is
 * one more offer of the model it is called after; with one group on the page it stands with the provider that answers.
 */
export function buildSections(groups: ModelPlazaGroup[]): InstrumentSection[] {
  const { found } = offersOf(groups)
  const single = groups.length === 1
  const own = new Set(found.filter(entry => !entry.offer.served).map(entry => entry.name))
  const models = new Map<string, Offer[]>()
  for (const { name, offer } of found) {
    const home = offer.served && !single && own.has(name)
      ? found.find(entry => entry.name === name && !entry.offer.served)!.offer.platform
      : offer.platform
    const key = `${home}:${name}`
    models.set(key, [...(models.get(key) ?? []), offer])
  }
  const sections = new Map<string, InstrumentSection>()
  const section = (platform: string) => {
    if (!sections.has(platform)) sections.set(platform, { platform, label: platformLabel(platform), items: [], rates: [0, 0] })
    return sections.get(platform)!
  }
  for (const [key, offers] of models) {
    const platform = key.slice(0, key.indexOf(':'))
    const direct = offers.filter(offer => !offer.served)
    const sorted = [...(direct.length ? direct : offers)].sort((a, b) =>
      cheaper(a, b) || kindOrder[a.kind] - kindOrder[b.kind] || Number(a.composite) - Number(b.composite) || a.groupId - b.groupId)
    const offer = sorted[0]!
    section(platform).items.push({
      key, name: key.slice(platform.length + 1), platform, served: offer.served, offer,
      offers: [...offers].sort((a, b) => cheaper(a, b) || a.groupId - b.groupId),
    })
  }
  for (const entry of sections.values()) {
    entry.items.sort((a, b) => cheaper(a.offer, b.offer) || a.name.localeCompare(b.name))
    const rates = entry.items.map(item => item.offer.rate)
    entry.rates = [Math.min(...rates), Math.max(...rates)]
    // The head names the group of the drawn prices where all of them come from one.
    if (new Set(entry.items.map(item => item.offer.groupId)).size === 1) entry.offer = entry.items[0]!.offer
  }
  return [...sections.values()].sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label))
}

/** Whole decades that hold every value: a ruler starts and ends at a printed number. */
export function decades(values: Array<number | null | undefined>, floor = 0.01): { min: number; max: number; count: number } {
  const positive = values.filter((value): value is number => validPrice(value) && value > 0)
  if (!positive.length) return { min: 0.1, max: 100, count: 3 }
  const low = Math.max(Math.log10(floor), Math.floor(Math.log10(Math.min(...positive)) + 1e-9))
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...positive)) - 1e-9))
  return { min: 10 ** low, max: 10 ** high, count: high - low }
}

export type Scale = (value: number | null | undefined) => number
/** Where a value stands on the ruler, 0 to 1. */
export function logScale(min: number, max: number): Scale {
  const span = Math.log10(max / min)
  return value => validPrice(value) && value > 0 ? Math.min(1, Math.max(0, Math.log10(value / min) / span)) : 0
}

export interface Tick { value: number; at: number; level: 0 | 1 | 2 }
/** The lines of a logarithmic ruler: long at each power of ten, middle at 5, short between. */
export function logTicks(min: number, max: number): Tick[] {
  const scale = logScale(min, max)
  const ticks: Tick[] = []
  for (let decade = min; decade < max * 0.999; decade *= 10) {
    for (let step = 1; step < 10; step++) ticks.push({ value: decade * step, at: scale(decade * step), level: step === 1 ? 0 : step === 5 ? 1 : 2 })
  }
  ticks.push({ value: max, at: 1, level: 0 })
  return ticks
}
/** A price to read: two decimals, three under a tenth, and as many as a smaller one needs. The sign is the caller's. */
export function priceDigits(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  return value >= 0.0995 ? value.toFixed(2) : value >= 0.00995 ? value.toFixed(3) : String(Number(value.toPrecision(2)))
}

/** Charged against the reference: 0 is the same price. */
export function deviation(charged: number | null | undefined, reference: number | null | undefined): number | null {
  if (!validPrice(charged) || !validPrice(reference) || reference === 0) return null
  const difference = charged / reference - 1
  return Math.abs(difference) < 1e-6 ? 0 : difference
}

/** A name in three: what stands before its version, the version ("5-5", "5.6"), and the rest. */
export function aroundVersion(name: string): [string, string, string] {
  const found = /^(.*?-)(\d{1,2}[-.]\d{1,2})(?!\d)(.*)$/.exec(name)
  return found ? [found[1]!, found[2]!, found[3]!] : [name, '', '']
}
/** A name for a place with room for `most` letters: its beginning and its end, which tell versions apart. */
export const shortName = (name: string, most = 17) => name.length <= most ? name : `${name.slice(0, most - 7)}…${name.slice(-6)}`

/** The number of equal rooms in a row that leaves no row half empty; `most` where nothing divides. */
export function evenColumns(count: number, most: number): number {
  for (let columns = Math.min(most, count); columns > 1; columns--) if (count % columns === 0) return columns
  return Math.min(most, Math.max(1, count))
}

export const allItems = (sections: InstrumentSection[]) => sections.flatMap(section => section.items)
