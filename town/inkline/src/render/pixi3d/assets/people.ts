import { renewalPerson, renewalCargo } from "./renewal.ts" // AG change
import { carrierDress, cartLook, residentDress, serviceDress, homeVariant, type CartLook, type Load, type PersonDress } from "../../art.ts"
import { type GoodId } from "../../../game/content/index.ts"
import { Drawing, palette } from "./primitives.ts"
import { en } from "../../../i18n/index.ts"

export type ServiceRole = "watchman" | "firefighter" | "physician" | "constable" | "builder"
export function serviceCostume(dress: PersonDress, role: ServiceRole): PersonDress {
  const coats = { watchman: 0xb56e58, firefighter: 0xb96750, physician: 0xdce7d4, constable: 0x6e88a2, builder: 0xb69b72 }
  return { ...dress, coat: coats[role], trim: role === "firefighter" ? 0xc3aa72 : role === "physician" ? 0xeef2e4 : coats[role], hat: role === "physician" ? "bonnet" : role === "firefighter" ? "brim" : "cap", long: role === "physician" }
}
export function makePerson(id: string, title: string, dress: PersonDress, load: Load = { kind: "none" }, cart: CartLook | null = null, phase = 0) {
  return renewalPerson(id, title, dress, load, cart, phase)
}
export function personCatalogue() {
  const items = []
  for (const [i, hat] of ["cap", "brim", "none"].entries())
    items.push(makePerson(`worker-${hat}`, `Carrier · ${hat}`, { ...carrierDress(0.2 + i * 0.2), hat: hat as PersonDress["hat"] }))
  for (const [i, hat] of ["bonnet", "cap", "none"].entries())
    items.push(
      makePerson(`settler-${hat}`, `Settler · ${hat}`, {
        ...residentDress(homeVariant(i / 4 + 0.03).cloth, 1, 0.2 + i * 0.3),
        hat: hat as PersonDress["hat"]
      })
    )
  items.push(makePerson("settler-long", "Settler · long coat", residentDress(0xb5654a, 1, 0.95)))
  for (const [i, hat] of ["top", "brim"].entries())
    items.push(
      makePerson(`citizen-${hat}`, `Citizen · ${hat} hat`, {
        ...residentDress(homeVariant(i / 4 + 0.03).cloth, 2, 0.2 + i * 0.5),
        hat: hat as PersonDress["hat"]
      })
    )
  items.push(
    makePerson("market-walker", "Market walker", serviceDress(0x3d6db5, 0.3, false), { kind: "basket", goods: ["fish", "bread", "cloth"] })
  )
  items.push(makePerson("chapel-walker", "Chapel walker", serviceDress(0x3d6db5, 0.6, true), { kind: "bell" }))
  for (const role of ["watchman", "firefighter", "physician", "constable", "builder"] as const)
    items.push(makePerson(`service-${role}`, role[0]!.toUpperCase() + role.slice(1), serviceCostume(serviceDress(0x3d6db5, 0.3, false), role), { kind: "service", role }))
  for (let i = 0; i < 16; i++) {
    const tier = i < 8 ? 1 : 2,
      n = (i * 0.37) % 1,
      roof = homeVariant((i % 8) / 8 + 0.03)
    items.push(
      makePerson(
        `resident-${tier}-${i % 8}`,
        `${tier === 1 ? "Settler" : "Citizen"} · household ${(i % 8) + 1}`,
        residentDress(roof.cloth, tier, n),
        { kind: "none" },
        null,
        i % 2
      )
    )
  }
  return items
}
export function makeCarrier(good: GoodId | null, barrow = false, count = 4) {
  const id = `${barrow ? "barrow" : "cart"}-${good ?? "empty"}${good ? `-${count}` : ""}`,
    look = cartLook(barrow ? 0.12 : 0.45)
  const load: Load = good ? { kind: "cart", good, count } : { kind: "none" }
  return makePerson(
    id,
    `${barrow ? "Barrow" : "Handcart"} · ${good ? `${en.good.name(good)}, ${count === 1 ? "small" : "full"} load` : "empty"}`,
    carrierDress(barrow ? 0.2 : 0.4),
    load,
    look
  )
}
export function makeGoods(good: GoodId) {
  const d = new Drawing(`goods-${good}`, en.good.name(good), "Distinct cargo geometry, not a colour-swapped box.")
  d.asset.category = "cargo"
  d.asset.reference = { type: "cargo", good, count: 4 }
  d.asset.footprint = 1
  renewalCargo(d, good, 4, 0, 0, 0)
  return d.asset
}
export function makeCrate(good: GoodId) {
  const d = new Drawing(`crate-${good}`, `${en.good.name(good)} crate`, "Slatted timber crate with bound supplies.")
  d.asset.category = "cargo"
  d.asset.reference = { type: "crate", good }
  d.asset.footprint = 1
  d.box(0, 0, .1, .09, 0, 5, palette.adobe, palette.adobeShade, palette.brickShade, .5)
  for (const x of [-.07, 0, .07]) d.line([[x, -.09, 5.2], [x, .09, 5.2]], .7)
  d.line([[-.1, -.09, 1], [.1, -.09, 5]], 1, palette.ink)
  renewalCargo(d, good, 1, 0, 0, 5.5)
  return d.asset
}
