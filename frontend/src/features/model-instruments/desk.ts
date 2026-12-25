import type { Instrument, Offer } from './instruments'
import { deviation } from './instruments'
import { priceSheet } from './sheet'

/** The three places a price can come from, in the order the server asks them. The first that names a price wins. */
export const SOCKETS = ['group', 'channel', 'catalog'] as const
export type Socket = typeof SOCKETS[number]
export const socketOf = (offer: Offer): Socket => offer.source.price_source === 'group' ? 'group' : offer.source.price_source === 'channel' ? 'channel' : 'catalog'

/** Charged against official before the rate of the group: the largest difference of any price, 0 for none, null without an official price. */
export function offBy(offer: Offer): number | null {
  const found = priceSheet(offer.source, 1).rows.flatMap(row => row.paid.map((paid, tier) => deviation(paid, row.official[tier]))).filter((value): value is number => value != null)
  return found.length ? found.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0) : null
}

export interface Wiring { socket: Socket; offers: Offer[]; off: number | null }
/** Which sockets set the price of a model, and for which groups. */
export function wiring(item: Instrument): Wiring[] {
  return SOCKETS.map(socket => {
    const offers = item.offers.filter(offer => socketOf(offer) === socket)
    const off = offers.map(offBy).filter((value): value is number => value != null)
    return { socket, offers, off: off.length ? off.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0) : null }
  }).filter(entry => entry.offers.length)
}
export const isOff = (entry: Pick<Wiring, 'off'>) => Boolean(entry.off)
export const percent = (value: number) => `${value > 0 ? '+' : '−'}${Number((Math.abs(value) * 100).toFixed(1))}%`
/** Dollars per million tokens, as short as they are exact. */
export const dollars = (usd: number | null | undefined) => usd == null ? '—' : `$${Number(usd.toPrecision(6))}`

/** A cable from one jack to another: level at both ends, so that many lie together like a loom. */
export function cable(x0: number, y0: number, x1: number, y1: number): string {
  const reach = (x1 - x0) * 0.55
  return `M${x0} ${y0}C${x0 + reach} ${y0} ${x1 - reach} ${y1} ${x1} ${y1}`
}
/** Where the k-th of n cables enters a socket: side by side around its middle. */
export const pin = (middle: number, index: number, count: number, room: number) => middle + (index - (count - 1) / 2) * Math.min(5, room / Math.max(1, count))
