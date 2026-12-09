/**
 * AG change (not upstream): the campaign's scenes in the pixel-art kit (运动, AG's `town/src/events.ts`): crowds before
 * the hall with red banners, small flags and armbands, raised hands holding a small red book; the 批斗会's stage with
 * its backdrop cloth and a bowed figure in the "jet plane" posture, a blank placard hung from the neck, a guard either
 * side; the 牛棚, a rough plank shed with a fenced yard, its detainees seated, a guard at the gate; a 大字报 board of
 * blank sheets; columns on the march (parades, 串联 visitors, 知青 leaving with bedrolls, a 工宣队 arriving); a
 * barricade of overturned carts and sandbags with smoke; members at the terraces with hoes and baskets.
 *
 * Owner's rule (8 December 2026): banners, flags, armbands, placards and posters are shapes only, never writing and
 * never a star. People are on the measured rig (`figures.ts`), metres throughout; a scene faces +u.
 */
import type { PersonDress } from "../../art.ts"
import { Drawing, palette, type InkAsset } from "./primitives.ts"
import { mat, mixTone, roof } from "./commune-kit.ts"
import { box, C, can, person, Z, type Arms, type Who } from "./figures.ts"

const plain = mat.plain
/** The period's red (the kit's coral lacquer), a deeper red for shade, and blank paper. */
const RED = palette.lacquer
const DEEP = palette.redTile
const PAPER = 0xf7f1e1
/** Sheets of the period's coloured paper, all of them blank. */
const SHEETS = [PAPER, 0xf3d2c8, 0xf3e3a8, 0xd8e6c6, PAPER, 0xf0c4c4]
/** 军便服 green, the workers' blue, a faded blue, grey, cream. */
const ARMY = 0x6b7a4b
const COATS = [palette.workBlue, ARMY, mixTone(palette.workBlue, 0.75), 0x8a8d86, palette.cream, ARMY, mixTone(palette.doorGreen, 0.7)]

/** A scene's own sequence of numbers (the same scene always draws the same people). */
export const sequence = (seed: number) => {
  let s = (seed >>> 0) || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Someone in the crowd: the dress of the young (army green, a cap) or of the works (blue, a work cap), sometimes a woman. */
const someone = (next: () => number, coats: ReadonlyArray<number> = COATS): Who => {
  const coat = coats[Math.floor(next() * coats.length)]!
  const long = next() < 0.35
  const hat: PersonDress["hat"] = long ? (next() < 0.3 ? "hood" : "none") : coat === ARMY ? "cap" : next() < 0.5 ? "top" : "none"
  return { coat, hat, long }
}
/** A red armband (红袖章) on the left upper arm. */
const armband = (d: Drawing, u: number, v: number, who: Who) => {
  const S = who.long ? 1.53 : 1.64, at = who.long ? 0.17 : 0.19
  box(d, u, v, 0, -at, 0.045, 0.042, S * 0.66, 0.08, plain(RED))
}
/** A small plain red flag on a pole, held in a hand. */
const flag = (d: Drawing, hand: readonly [number, number, number]) => {
  const [hu, hv, hz] = hand
  box(d, hu, hv, 0, 0, 0.012, 0.012, hz / Z - 0.25, 1.75, plain(palette.timber))
  box(d, hu, hv, -0.24, 0, 0.24, 0.006, hz / Z + 1.12, 0.34, plain(RED))
}
/** The small red book held up in a raised hand. */
const book = (d: Drawing, hand: readonly [number, number, number]) => {
  box(d, hand[0], hand[1], 0, 0, 0.03, 0.05, hand[2] / Z + 0.02, 0.13, plain(DEEP))
}

/** A member of a crowd at a pose: standing, a hand raised with the book, or a flag. */
const member = (d: Drawing, u: number, v: number, who: Who, pose: "stand" | "raise" | "flag", band: boolean, phase = 0) => {
  const arms: Arms = pose === "raise" ? "raise" : pose === "flag" ? "forward" : "swing"
  const rig = person(d, u, v, who, phase, arms)
  if (band) armband(d, u, v, who)
  if (pose === "raise") book(d, rig.hand)
  if (pose === "flag") flag(d, rig.hand)
  return rig
}

/**
 * A block of a crowd, `n` people over about 7 × 6 m, facing +u: some with hands raised, some with flags, many with
 * armbands; `still` (watching, reading) has nobody raising anything.
 */
export function crowdAsset(n: number, seed: number, mood: "chant" | "watch" = "chant"): InkAsset {
  const d = new Drawing(`crowd-${mood}-${n}-${seed}`, "Crowd", "A campaign's crowd in pixel art: work jackets and army green, red armbands, small plain flags.")
  d.asset.category = "people"
  const next = sequence(seed)
  // Spread over most of a street's cell (about 10 m), a pace or two apart, rows a little staggered.
  const cols = Math.max(2, Math.round(Math.sqrt(n * 1.2)))
  const rows = Math.ceil(n / cols)
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), col = i % cols
    const x = (rows - 1) * 0.75 - row * 1.5 + (next() - 0.5) * 0.5, y = (col - (cols - 1) / 2) * 1.5 + (row % 2 ? 0.45 : 0) + (next() - 0.5) * 0.4
    const r = next()
    const pose = mood === "watch" ? "stand" : r < 0.22 ? "raise" : r < 0.32 ? "flag" : "stand"
    member(d, x * C, y * C, someone(next), pose, next() < 0.55, 0)
  }
  return d.asset
}

/** Someone bowed at the waist, arms pulled up behind (the "jet plane"), a blank placard hung from the neck. */
function bowed(d: Drawing, u: number, v: number, who: Who) {
  const ink = mixTone(palette.ink, 1.6), trousers = mixTone(palette.workBlue, 0.55), skin = 0xe0ad84, hair = 0x23201f
  const coat = who.coat
  for (const s of [1, -1]) {
    box(d, u, v, 0.05, s * 0.075, 0.12, 0.05, 0, 0.09, plain(ink))
    box(d, u, v, 0, s * 0.075, 0.06, 0.056, 0.07, 0.4, plain(trousers), null)
    box(d, u, v, 0, s * 0.075, 0.07, 0.07, 0.45, 0.38, plain(trousers), null)
  }
  // The body bent forward from the hips, the head low in front.
  box(d, u, v, 0, 0, 0.11, 0.15, 0.7, 0.2, plain(coat), null)
  box(d, u, v, 0.17, 0, 0.17, 0.15, 0.78, 0.24, plain(coat))
  box(d, u, v, 0.4, 0, 0.12, 0.16, 0.74, 0.25, plain(coat))
  box(d, u, v, 0.58, 0, 0.09, 0.085, 0.6, 0.2, plain(skin))
  box(d, u, v, 0.55, 0, 0.07, 0.09, 0.72, 0.1, plain(hair))
  // The arms pulled up behind.
  for (const s of [1, -1]) {
    box(d, u, v, 0.28, s * 0.2, 0.14, 0.04, 0.94, 0.08, plain(coat), null)
    box(d, u, v, 0.04, s * 0.2, 0.12, 0.04, 1.04, 0.09, plain(coat), null)
    box(d, u, v, -0.12, s * 0.2, 0.05, 0.035, 1.1, 0.08, plain(skin))
  }
  // A blank placard on a cord, hanging below the chest toward the crowd.
  box(d, u, v, 0.46, 0, 0.004, 0.004, 0.68, 0.1, plain(ink), null)
  box(d, u, v, 0.48, 0, 0.012, 0.24, 0.3, 0.38, plain(PAPER))
}

/**
 * The 批斗会's stage: a timber platform 6 × 4 m and a metre high, a plain red cloth on poles behind, a loudspeaker on
 * a pole at its corner. Who stands on it is `stagePeopleAsset`, set a metre up.
 */
export function stageAsset(seed: number): InkAsset {
  const d = new Drawing(`stage-${seed}`, "Stage", "A struggle session's stage in pixel art: a platform and a blank red cloth.")
  d.asset.category = "people"
  box(d, 0, 0, 0, 0, 2, 3, 0, 1, mat.timber(), plain(mixTone(palette.timber, 1.12)))
  for (const y of [-2.6, 2.6]) box(d, 0, 0, -1.8, y, 0.04, 0.04, 1, 3.3, plain(palette.timber))
  box(d, 0, 0, -1.8, 0, 0.015, 2.6, 2.9, 1.3, plain(RED))
  box(d, 0, 0, 1.6, -2.8, 0.03, 0.03, 0, 4.2, plain(palette.concreteShade))
  box(d, 0, 0, 1.75, -2.8, 0.16, 0.1, 3.9, 0.22, plain(palette.concrete))
  return d.asset
}
/** On the stage: the people named (one to three) bowed at its front edge, a guard with an armband behind each. */
export function stagePeopleAsset(named: number, seed: number): InkAsset {
  const d = new Drawing(`stage-people-${named}-${seed}`, "Struggle session", "Bowed figures with blank placards and their guards, in pixel art.")
  d.asset.category = "people"
  const next = sequence(seed)
  const n = Math.max(1, Math.min(3, named))
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * 1.6
    bowed(d, 1.2 * C, y * C, { coat: [0x8a8d86, palette.workBlue, palette.cream][i % 3]!, hat: "none" })
    const g = someone(next, [ARMY, palette.workBlue])
    person(d, 0.45 * C, (y + 0.4) * C, g, 0, "forward")
    armband(d, 0.45 * C, (y + 0.4) * C, g)
  }
  return d.asset
}

/**
 * The 牛棚: a rough plank shed 4 × 3 m with a lean-to roof, a fenced yard before it, `held` people seated on a bench
 * in the yard (six at most drawn), a guard with an armband at the gate.
 */
export function shedAsset(held: number, seed: number): InkAsset {
  const d = new Drawing(`shed-${held}-${seed}`, "Cowshed", "The 牛棚 in pixel art: a plank shed and a fenced yard, its detainees seated, a guard at the gate.")
  d.asset.category = "people"
  const next = sequence(seed)
  const planks = mat.timber(), dark = plain(mixTone(palette.timber, 0.6))
  // The shed behind (−u), its door dark.
  box(d, 0, 0, -2.2, 0, 1.5, 2, 0, 2.2, planks, null)
  roof(d, -2.2 * C, 0, 1.6 * C, 2.1 * C, 2.2 * Z, 0.6 * Z, "v", mat.thatch(), 0.02)
  box(d, 0, 0, -0.69, 0.6, 0.01, 0.45, 0, 1.8, dark, null)
  // The yard's fence: posts and two rails.
  for (let x = -0.7; x <= 3.31; x += 1) for (const y of [-2, 2]) box(d, 0, 0, x, y, 0.04, 0.04, 0, 1.4, planks)
  for (let y = -2; y <= 2.01; y += 1) if (Math.abs(y) < 1.5) box(d, 0, 0, 3.3, y, 0.04, 0.04, 0, 1.4, planks)
  for (const z of [0.5, 1.15]) {
    for (const y of [-2, 2]) box(d, 0, 0, 1.3, y, 2, 0.015, z, 0.06, planks, null)
    for (const s of [-1, 1]) box(d, 0, 0, 3.3, s * 1.35, 0.015, 0.65, z, 0.06, planks, null)
  }
  // The detainees on a bench, facing the gate, heads low.
  const n = Math.max(0, Math.min(6, held))
  box(d, 0, 0, 0.6, 0, 0.12, Math.max(0.5, n * 0.33), 0, 0.42, planks)
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * 0.62
    person(d, 0.6 * C, y * C, { coat: [0x8a8d86, palette.workBlue, palette.cream][i % 3]!, hat: "none", long: next() < 0.3 }, 0, "swing", 0.42)
  }
  // The guard at the gate.
  const g = someone(next, [ARMY])
  person(d, 3.6 * C, -0.9 * C, { ...g, long: false }, 0, "swing")
  armband(d, 3.6 * C, -0.9 * C, { ...g, long: false })
  return d.asset
}

/** A 大字报 board: 6 m of boarding on posts, under a little coping, pasted with blank sheets on its face (+u). */
export function postersAsset(seed: number): InkAsset {
  const d = new Drawing(`posters-${seed}`, "Poster board", "A 大字报 board in pixel art: sheets of coloured paper, all blank.")
  d.asset.category = "people"
  const next = sequence(seed)
  for (const y of [-3, 3]) box(d, 0, 0, 0, y, 0.06, 0.06, 0, 2.7, plain(palette.timber))
  box(d, 0, 0, 0, 0, 0.05, 3, 0.5, 2.1, mat.whitewash())
  box(d, 0, 0, 0, 0, 0.12, 3.1, 2.6, 0.1, plain(palette.tileShade))
  for (let i = 0; i < 9; i++) {
    const y = -2.6 + (i % 5) * 1.3 + (next() - 0.5) * 0.15, z = i < 5 ? 1.55 : 0.65
    box(d, 0, 0, 0.055, y + (i >= 5 ? 0.65 : 0), 0.004, 0.42 + next() * 0.15, z + (next() - 0.5) * 0.1, 0.75 + next() * 0.15, plain(SHEETS[Math.floor(next() * SHEETS.length)]!), null)
  }
  return d.asset
}

export type ColumnKind = "march" | "visitors" | "youth" | "team"
/**
 * A column on the march, two abreast, `pairs` long, facing +u, in stride `phase` (0 or 1): a parade (a blank red
 * 横幅 at its head, flags along it), 串联 visitors (army green, satchels, one flag), 知青 leaving (bedrolls on their
 * backs, a red paper flower on the chest), a 工宣队 arriving (the works' blue, armbands, its banner).
 */
export function columnAsset(kind: ColumnKind, pairs: number, phase: number, seed: number): InkAsset {
  const d = new Drawing(`column-${kind}-${pairs}-${phase}-${seed}`, "Column", "A column on the march in pixel art: red banners and flags without writing.")
  d.asset.category = "people"
  const next = sequence(seed)
  const coats = kind === "visitors" ? [ARMY, ARMY, mixTone(ARMY, 0.85)] : kind === "team" ? [palette.workBlue, mixTone(palette.workBlue, 0.8)] : COATS
  const headed = kind === "march" || kind === "team"
  for (let i = 0; i < pairs; i++) for (const s of [-1, 1]) {
    const x = -i * 1.3, y = s * 0.55
    const who = someone(next, coats)
    const step = (phase + i + (s > 0 ? 1 : 0)) % 2
    const front = headed && i === 0
    const pose: "stand" | "flag" = !front && kind === "march" && i % 3 === 1 && s > 0 ? "flag" : "stand"
    const rig = person(d, x * C, y * C, who, step, front ? "forward" : pose === "flag" ? "forward" : "swing")
    if (pose === "flag") flag(d, rig.hand)
    if (kind !== "youth" && next() < (kind === "visitors" ? 0.8 : 0.6)) armband(d, x * C, y * C, who)
    if (kind === "visitors") box(d, x * C, y * C, -0.02, -0.16, 0.1, 0.05, 0.85, 0.22, plain(mixTone(ARMY, 0.8)))
    if (kind === "youth") {
      can(d, x * C, y * C, -0.18, 0, 0.12, 1.05, 0.4, plain(0xe9e2cf), plain(0xd9cfb6), 8)
      box(d, x * C, y * C, 0.14, -0.06, 0.03, 0.05, 1.3, 0.09, plain(RED), null)
    }
    if (front) {
      // The banner's pole in each bearer's hand.
      box(d, x * C, y * C, 0.3, s * 0.32, 0.015, 0.015, 0.8, 2.1, plain(palette.timber))
    }
  }
  if (headed) box(d, 0, 0, 0.3, 0, 0.008, 0.87, 2.1, 0.7, plain(RED))
  if (kind === "visitors") {
    const rig = { hand: [0.3 * C, 0.55 * C, 0.8 * Z] as [number, number, number] }
    flag(d, rig.hand)
  }
  return d.asset
}

/** A barricade where factions clash: two carts on their sides, a low wall of sandbags, rubble, smoke over it. */
export function barricadeAsset(seed: number): InkAsset {
  const d = new Drawing(`barricade-${seed}`, "Barricade", "A barricade in pixel art: overturned carts, sandbags and smoke.")
  d.asset.category = "people"
  const next = sequence(seed)
  for (const [x, y] of [[0, -1.6], [0.3, 1.5]] as const) {
    box(d, 0, 0, x, y, 1, 0.08, 0, 1.1, mat.timber())
    box(d, 0, 0, x + 0.2, y + 0.25, 0.05, 0.25, 0.2, 0.7, plain(mixTone(palette.ink, 1.6)))
  }
  for (let i = 0; i < 9; i++) box(d, 0, 0, 0.9 + (i % 3) * 0.05, -1.4 + i * 0.35, 0.18, 0.16, Math.floor(i / 3) % 2 ? 0.25 : 0, 0.25, plain(0xc9b58b))
  for (let i = 0; i < 6; i++) box(d, 0, 0, -1 + next() * 2.4, -2 + next() * 4, 0.1 + next() * 0.15, 0.1 + next() * 0.15, 0, 0.1 + next() * 0.2, plain(palette.concreteShade))
  // A few behind it with sticks raised.
  for (let i = 0; i < 4; i++) {
    const who = someone(next, [ARMY, palette.workBlue])
    const rig = person(d, (-1.2 - (i % 2) * 0.8) * C, (-1.2 + i * 0.8) * C, who, 0, i % 2 ? "up" : "forward")
    armband(d, (-1.2 - (i % 2) * 0.8) * C, (-1.2 + i * 0.8) * C, who)
    box(d, rig.hand[0], rig.hand[1], 0, 0, 0.015, 0.015, rig.hand[2] / Z - 0.2, 1.1, plain(palette.timber))
  }
  d.asset.smokeEffect = { origin: [0.2 * C, 0, 1.2 * Z] }
  return d.asset
}

/** Members at the terraces (农业学大寨): hoes raised and struck, baskets of earth on carrying poles. */
export function terraceAsset(n: number, beat: number, seed: number): InkAsset {
  const d = new Drawing(`terrace-${n}-${beat}-${seed}`, "Terrace work", "Commune members building terraces in pixel art.")
  d.asset.category = "people"
  const next = sequence(seed)
  const wood = plain(palette.timber), steel = plain(palette.concreteShade)
  for (let i = 0; i < n; i++) {
    const u = (-(i % 4) * 1.6 + (next() - 0.5) * 0.4) * C, v = ((Math.floor(i / 4) - 1) * 1.8 + (next() - 0.5) * 0.4) * C
    const who = { ...someone(next, [palette.workBlue, mixTone(palette.workBlue, 0.75), palette.cream]), hat: next() < 0.5 ? "brim" as const : "top" as const }
    const up = (beat + i) % 2 === 0
    if (i % 3 === 2) {
      // A carrying pole with a basket of earth at each end.
      const rig = person(d, u, v, who, beat, "carry")
      box(d, u, v, 0, 0.05, 0.6, 0.012, rig.shoulder / Z - 0.02, 0.03, wood, null)
      for (const x of [-0.6, 0.6]) box(d, u, v, x, 0.05, 0.16, 0.16, rig.shoulder / Z - 0.75, 0.3, mat.thatch(), mat.soil())
    } else {
      const rig = person(d, u, v, who, 0, up ? "up" : "forward")
      const [hu, hv, hz] = rig.hand
      if (up) { box(d, hu, hv, 0, 0, 0.02, 0.02, hz / Z - 0.35, 1.3, wood); box(d, hu, hv, 0.08, 0, 0.1, 0.03, hz / Z + 0.9, 0.08, steel) }
      else { box(d, hu, hv, 0.5, 0, 0.55, 0.02, hz / Z - 0.4, 0.04, wood); box(d, hu, hv, 1.05, 0, 0.03, 0.09, 0.02, hz / Z - 0.4, steel) }
      box(d, u, v, 0.9, 0, 0.5, 0.4, 0, 0.05, mat.soil(), mat.soil())
    }
  }
  return d.asset
}
