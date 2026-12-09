/**
 * AG change (not upstream): the town's people and animals, measured. Every figure is built in metres
 * and drawn at the town's own scale (`Z` units a metre up, `C` cells a metre across), so people,
 * animals, doors and storeys agree.
 *
 * The scale and proportion choices used here:
 * - Scale is set by the person: doors, storeys, carts and animals are measured against them, and a
 *   door stands well above them, never the same height. This is the usual practice in pixel-art and
 *   isometric work: draw the person first, then size everything else to them.
 * - Figures use 1.64 m and 1.53 m drawing targets. CNS-82 was cited as a near-period reference,
 *   not a universal measurement of 1960s/1970s residents. A 3 m storey (`STOREY` 12 units) and a
 *   2.25 m door are this scene's coherent scale choices, not historical building regulations.
 * - Six-head proportions deliberately enlarge the face and cap so they read at a few texels.
 *   This is an art direction, not a universal pixel-art or anthropometric standard. The small
 *   adults keep an elongated silhouette. Landmarks are fractions of stature: chin 0.833,
 *   shoulders 0.805, elbows 0.61, wrists 0.47, crotch 0.48, knees 0.27, ankles 0.045.
 *   Breadth across the shoulders and arms is about 0.46 m for a man and 0.42 m for a woman.
 * - Animals are drawn at real sizes, with one or two defining traits pushed for silhouette (a fat
 *   tail and dark head, horns, a snout and ears), as pixel-art practice advises. Sheep: about 0.7 m
 *   at the withers, 1.1 m long (a breed-informed drawing target). Yellow cattle (黄牛):
 *   1.2 m and 1.9 m. Water buffalo (水牛): 1.25 m and 2.0 m with wide swept horns (1.20–1.33 m in
 *   breed references). Pigs, two-end black (两头乌) like Jinhua pigs: about 0.6 m and 1.2 m (a typical
 *   size; no breed standard was found to cite). Lengths run nose to rump.
 *
 * A figure faces +u. `person` returns where its hands, shoulders and crown are, so tools, loads and
 * carts attach to the body rather than to fixed numbers.
 */
import type { PersonDress } from "../../art.ts"
import { palette, type Drawing, type Vertex } from "./primitives.ts"
import { block, drum, face, mat, mixTone, type Mat } from "./commune-kit.ts"
import { floorScale, heightScale } from "./space.ts"

/** Units a metre: `Z` up (a 3 m storey is 12), `C` across (in cells), so a metre is a metre either way. */
export const Z = 4
export const C = (Z * heightScale) / floorScale

/** Adult drawing targets in metres; the near-period CNS-82 reference is documented separately. */
export const MAN = 1.64
export const WOMAN = 1.53

const plain = mat.plain
const ink = () => mixTone(palette.ink, 1.6)

/** A box in metres around (u, v) (cells): `x`, `y` its offset in metres, `a`, `b` its half sizes in metres, `z`, `h` in metres. */
export function box(d: Drawing, u: number, v: number, x: number, y: number, a: number, b: number, z: number, h: number, m: Mat, top: Mat | null = m) {
  block(d, u + x * C, v + y * C, a * C, b * C, z * Z, h * Z, m, top)
}
/** A cylinder in metres. */
export function can(d: Drawing, u: number, v: number, x: number, y: number, r: number, z: number, h: number, m: Mat, top: Mat | null = m, n = 8) {
  drum(d, u + x * C, v + y * C, r * C, z * Z, h * Z, m, top, n)
}
/** A low ellipsoid in metres (a fleece, a belly, a straw-hat crown), lit as a whole. */
export function lump(d: Drawing, u: number, v: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, m: Mat, segments = 8) {
  const rows = 4
  const at = (j: number, i: number): Vertex => {
    const phi = -Math.PI / 2 + (j / rows) * Math.PI, theta = (i / segments) * Math.PI * 2
    return [u + (x + Math.cos(phi) * Math.cos(theta) * rx) * C, v + (y + Math.cos(phi) * Math.sin(theta) * ry) * C, (z + Math.sin(phi) * rz) * Z]
  }
  const centre: Vertex = [u + x * C, v + y * C, z * Z]
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < segments; i++) {
      const pts = j === 0 ? [at(j, i), at(j + 1, i + 1), at(j + 1, i)] : j === rows - 1 ? [at(j, i), at(j, i + 1), at(j + 1, i)] : [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)]
      const c = pts.reduce((s, p): Vertex => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0])
      face(d, pts, m, [(c[0] - centre[0]) / C, (c[1] - centre[1]) / C, (c[2] - centre[2]) / Z])
    }
}

/** AG: `raise` lifts the right hand only (a raised hand in a crowd), the left at the side. */
export type Arms = "swing" | "up" | "forward" | "carry" | "raise"
/** Who a figure is: jacket, headwear, skin, a woman (`long`), and trousers. */
export interface Who {
  readonly coat: number
  readonly hat: PersonDress["hat"]
  readonly skin?: number
  readonly long?: boolean
  readonly trousers?: number
}
/** Where a figure's parts are (cells across, units up), for what it holds and carries. */
export interface Rig {
  /** Its right hand (+v) and left hand (-v). */
  readonly hand: Vertex
  readonly handLeft: Vertex
  /** Shoulder line, crown and the top of its headwear, in units up. */
  readonly shoulder: number
  readonly crown: number
  readonly top: number
  /** Stature in metres. */
  readonly stature: number
}

/**
 * A commune member, facing +u, in stride `phase`: a cloth or canvas pair of shoes, trousers in two
 * segments (bent at the knee when walking), a hip-length work jacket over a fuller chest, sleeves with
 * hands, a neck, a head a sixth of the stature with black hair, and a cap, a straw hat, a headscarf, a
 * white cap or braids. Arms swing, rise overhead, reach forward or hold a load at the shoulder.
 */
export function person(d: Drawing, u: number, v: number, who: Who, phase = 0, arms: Arms = "swing", seat = 0): Rig {
  const woman = !!who.long
  const S = woman ? WOMAN : MAN, H = S / 6
  // Seated (on a bench `seat` m high): the body rises or sinks so the hips rest on it, the thighs forward, the shins down.
  const lift = seat > 0 ? seat - S * 0.48 : 0
  const chin = S - H + lift, shoulder = S * 0.805 + lift, armpit = S * 0.73 + lift, elbow = S * 0.61 + lift, wrist = S * 0.47 + lift, crotch = S * 0.48 + lift, knee = S * 0.27, ankle = S * 0.045
  const crown = S + lift
  const skin = who.skin ?? 0xe0ad84, hair = 0x23201f, trousers = who.trousers ?? mixTone(palette.workBlue, 0.55), coat = who.coat
  const chest = woman ? 0.135 : 0.15, waist = woman ? 0.125 : 0.14, hip = woman ? 0.16 : 0.15, depth = woman ? 0.1 : 0.105
  const arm = woman ? 0.035 : 0.04, armAt = chest + arm, leg = woman ? 0.065 : 0.07, legAt = woman ? 0.07 : 0.075
  // Walking: one foot ahead, the other behind; standing still when the stride is 0.
  const stride = seat > 0 ? 0 : phase % 2 ? 0.12 : -0.12
  if (seat > 0)
    for (const s of [1, -1]) {
      box(d, u, v, 0.2, s * legAt, 0.22, leg, seat - 0.02, leg * 2, plain(trousers))
      box(d, u, v, 0.4, s * legAt, leg * 0.85, leg * 0.8, Math.max(0, seat - 0.45), Math.min(seat, 0.45), plain(trousers), null)
      box(d, u, v, 0.45, s * legAt, 0.12, 0.05, Math.max(0, seat - 0.5), ankle + 0.02, plain(ink()))
    }
  else for (const [s, k] of [[1, stride], [-1, -stride]] as const) {
    // Shoe, shin (the whole stride), thigh (part of it).
    box(d, u, v, k + 0.05, s * legAt, 0.12, 0.05, 0, ankle + 0.02, plain(ink()))
    box(d, u, v, k, s * legAt, leg * 0.85, leg * 0.8, ankle, knee - ankle + 0.02, plain(trousers), null)
    box(d, u, v, k * 0.45, s * legAt, leg, leg, knee, crotch - knee + 0.04, plain(trousers), null)
  }
  // The jacket: hip-length (the 工作服 and 中山装 of the period), fuller at the chest, a collar at the neck.
  box(d, u, v, 0, 0, depth, hip, S * 0.43 + lift, crotch - S * 0.43 - lift + 0.05, plain(coat), null)
  box(d, u, v, 0, 0, depth, waist, crotch + 0.05, armpit - crotch - 0.05, plain(coat), null)
  box(d, u, v, 0.005, 0, depth + 0.01, chest, armpit, shoulder - armpit, plain(coat))
  box(d, u, v, depth + 0.012, 0, 0.004, 0.05, shoulder - 0.09, 0.08, plain(mixTone(coat, 0.82)), null)
  // Arms: an upper arm and a forearm each, with the hand; posed.
  const hands: Vertex[] = []
  for (const s of [1, -1]) {
    const y = s * armAt
    const pose: Arms = arms === "raise" ? (s > 0 ? "up" : "swing") : arms
    const swing = pose === "swing" ? -s * stride * 0.9 : 0
    if (pose === "up") {
      box(d, u, v, 0.02, y * 0.92, arm, arm, shoulder - 0.08, 0.5, plain(coat))
      box(d, u, v, 0.03, y * 0.85, arm * 0.85, arm * 0.85, shoulder + 0.42, 0.2, plain(skin))
      hands.push([u + 0.03 * C, v + y * 0.85 * C, (shoulder + 0.52) * Z])
    } else if (pose === "forward" || pose === "carry") {
      // The upper arm down to the elbow, the forearm forward (or up to the shoulder, holding a load there).
      box(d, u, v, 0, y, arm, arm, elbow, shoulder - elbow, plain(coat), null)
      if (pose === "forward") {
        box(d, u, v, 0.13, y, 0.13, arm * 0.9, elbow - 0.04, arm * 2, plain(coat), null)
        box(d, u, v, 0.29, y, 0.04, arm * 0.85, elbow - 0.05, 0.09, plain(skin))
        hands.push([u + 0.3 * C, v + y * C, (elbow - 0.01) * Z])
      } else {
        box(d, u, v, 0.06, y * 0.8, arm * 0.9, arm * 0.9, elbow, shoulder - elbow + 0.06, plain(coat), null)
        box(d, u, v, 0.08, y * 0.7, arm * 0.85, arm * 0.85, shoulder + 0.04, 0.08, plain(skin))
        hands.push([u + 0.08 * C, v + y * 0.7 * C, (shoulder + 0.08) * Z])
      }
    } else {
      box(d, u, v, swing * 0.4, y, arm, arm, elbow, shoulder - elbow, plain(coat), null)
      box(d, u, v, swing, y, arm * 0.9, arm * 0.9, wrist, elbow - wrist + 0.02, plain(coat), null)
      box(d, u, v, swing * 1.1, y, arm * 0.8, arm * 0.8, wrist - 0.08, 0.08, plain(skin))
      hands.push([u + swing * 1.1 * C, v + y * C, (wrist - 0.04) * Z])
    }
  }
  // Neck and head, the face toward +u; hair over the crown and the back of the head.
  box(d, u, v, 0, 0, 0.045, 0.045, shoulder, chin - shoulder + 0.02, plain(skin), null)
  const r = H * 0.33
  can(d, u, v, 0, 0, r, chin, H * 0.97, plain(skin), plain(hair))
  can(d, u, v, -0.012, 0, r * 1.06, crown - H * 0.32, H * 0.34, plain(hair), plain(hair))
  box(d, u, v, -r * 0.7, 0, r * 0.32, r * 0.95, chin + H * 0.25, H * 0.5, plain(hair), null)
  let top = crown
  switch (who.hat) {
    case "brim": // 草帽: a wide straw brim and a low crown
      can(d, u, v, 0, 0, 0.22, crown - 0.025, 0.025, mat.thatch(), mat.thatch(), 12)
      can(d, u, v, 0, 0, r * 1.1, crown - 0.01, 0.08, mat.thatch(), mat.thatch(), 8)
      top = crown + 0.07
      break
    case "cap": case "top": { // 解放帽 (army green) or a blue work cap, with its peak
      const c = who.hat === "cap" ? mixTone(palette.doorGreen, 0.75) : palette.workBlue
      can(d, u, v, -0.005, 0, r * 1.1, crown - H * 0.28, H * 0.34, plain(c), plain(mixTone(c, 1.08)))
      box(d, u, v, r + 0.03, 0, 0.035, r * 0.8, crown - H * 0.28, 0.018, plain(mixTone(c, 0.7)), null)
      top = crown + H * 0.06
      break
    }
    case "hood": // 头巾: a headscarf over the hair, knotted under the chin
      can(d, u, v, -0.008, 0, r * 1.12, chin + H * 0.2, H * 0.84, plain(palette.lacquer), plain(palette.lacquer))
      top = crown + 0.01
      break
    case "bonnet": // a white cap (the clinic's)
      can(d, u, v, 0, 0, r * 1.08, crown - H * 0.25, H * 0.32, plain(0xfdfaf2), plain(0xfdfaf2))
      top = crown + H * 0.07
      break
  }
  // Braids down the back for a woman without a headscarf.
  if (woman && who.hat !== "hood") for (const s of [-1, 1]) box(d, u, v, -r * 0.75, s * r * 0.55, 0.02, 0.02, shoulder - 0.2, chin - shoulder + 0.28, plain(hair), null)
  return { hand: hands[0]!, handLeft: hands[1]!, shoulder: shoulder * Z, crown: crown * Z, top: top * Z, stature: S }
}

export type AnimalKind = "sheep" | "ox" | "buffalo" | "pig"

/** Offsets in an animal's own frame (x forward, y left), turned a quarter `q` times about (u, v). */
const turn = (q: number) => {
  const k = ((q % 4) + 4) % 4
  const xy = (x: number, y: number): [number, number] => (k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x])
  return {
    box: (d: Drawing, u: number, v: number, x: number, y: number, a: number, b: number, z: number, h: number, m: Mat, top: Mat | null = m) => {
      const [p, q2] = xy(x, y)
      box(d, u, v, p, q2, k % 2 ? b : a, k % 2 ? a : b, z, h, m, top)
    },
    lump: (d: Drawing, u: number, v: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, m: Mat) => {
      const [p, q2] = xy(x, y)
      lump(d, u, v, p, q2, z, k % 2 ? ry : rx, k % 2 ? rx : ry, rz, m)
    }
  }
}

/**
 * An animal at its real size, facing +u turned `q` quarters, in pose `phase` (0 standing with its head
 * up, 1 grazing with its head down).
 */
export function beast(d: Drawing, u: number, v: number, kind: AnimalKind, q = 0, phase = 0) {
  const t = turn(q)
  const graze = phase % 2 === 1
  const legs = (at: number, side: number, r: number, h: number, m: Mat) => {
    for (const x of [at, -at]) for (const y of [side, -side]) t.box(d, u, v, x, y, r, r, 0, h, m, null)
  }
  switch (kind) {
    case "sheep": {
      // 蒙古羊 and its kin: a deep white fleece over short dark legs, a dark face, a fat tail.
      const wool = plain(0xefe9da), face = plain(0x3b302a)
      legs(0.25, 0.1, 0.035, 0.36, plain(0x2f2925))
      t.lump(d, u, v, 0, 0, 0.52, 0.44, 0.22, 0.22, wool)
      t.lump(d, u, v, -0.38, 0, 0.46, 0.12, 0.13, 0.11, wool)
      t.box(d, u, v, 0.4, 0, 0.09, 0.1, graze ? 0.4 : 0.55, 0.16, wool, null)
      t.box(d, u, v, 0.54, 0, 0.1, 0.065, graze ? 0.2 : 0.58, 0.13, face)
      t.box(d, u, v, 0.48, 0, 0.025, 0.12, graze ? 0.3 : 0.67, 0.03, face, null)
      break
    }
    case "ox": {
      // 黄牛: tawny, deep in the chest and lighter in the rump, a low hump, short horns, a tail with its dark tuft.
      const hide = plain(0xb07a4c), dark = plain(0x6d4529), muzzle = plain(0x3d2a1e)
      legs(0.52, 0.16, 0.055, 0.68, dark)
      t.box(d, u, v, -0.3, 0, 0.38, 0.22, 0.66, 0.46, hide)
      t.box(d, u, v, 0.3, 0, 0.32, 0.25, 0.56, 0.6, hide)
      t.lump(d, u, v, -0.05, 0, 1.12, 0.6, 0.22, 0.07, hide)
      t.box(d, u, v, 0.42, 0, 0.14, 0.15, 1.12, 0.12, hide, null)
      t.box(d, u, v, 0.72, 0, 0.14, 0.15, graze ? 0.52 : 0.8, 0.32, hide, null)
      t.box(d, u, v, 0.95, 0, 0.15, 0.12, graze ? 0.22 : 0.8, 0.24, hide)
      t.box(d, u, v, 1.1, 0, 0.045, 0.1, graze ? 0.22 : 0.8, 0.11, muzzle, null)
      for (const y of [-1, 1]) {
        t.box(d, u, v, 0.88, y * 0.17, 0.03, 0.06, graze ? 0.42 : 1.0, 0.06, plain(0xe8dcc4))
        t.box(d, u, v, 0.86, y * 0.23, 0.03, 0.03, graze ? 0.46 : 1.04, 0.1, plain(0xe8dcc4), null)
      }
      t.box(d, u, v, -0.69, 0, 0.02, 0.02, 0.5, 0.58, hide, null)
      t.box(d, u, v, -0.69, 0, 0.035, 0.035, 0.4, 0.12, muzzle, null)
      break
    }
    case "buffalo": {
      // 水牛: slate grey and heavy, the head carried low, wide horns swept back in crescents.
      const hide = plain(0x585d63), dark = plain(0x3c4045), horn = plain(0xc9bfa9)
      legs(0.6, 0.2, 0.07, 0.66, dark)
      t.box(d, u, v, -0.32, 0, 0.45, 0.28, 0.66, 0.5, hide)
      t.box(d, u, v, 0.35, 0, 0.36, 0.31, 0.6, 0.62, hide)
      t.lump(d, u, v, 0, 0, 1.18, 0.7, 0.28, 0.08, hide)
      t.box(d, u, v, 0.85, 0, 0.18, 0.17, graze ? 0.28 : 0.7, 0.32, hide)
      t.box(d, u, v, 1.06, 0, 0.06, 0.12, graze ? 0.28 : 0.7, 0.15, dark, null)
      for (const y of [-1, 1]) {
        t.box(d, u, v, 0.84, y * 0.28, 0.04, 0.14, graze ? 0.55 : 0.97, 0.08, horn)
        t.box(d, u, v, 0.68, y * 0.45, 0.14, 0.04, graze ? 0.57 : 0.99, 0.08, horn)
        t.box(d, u, v, 0.5, y * 0.4, 0.06, 0.04, graze ? 0.6 : 1.02, 0.07, horn)
      }
      t.box(d, u, v, -0.78, 0, 0.02, 0.02, 0.42, 0.62, hide, null)
      break
    }
    case "pig": {
      // 两头乌: a black head and rump, a pale middle, a rounded back, short legs, drooping ears, a snout.
      const black = plain(0x2a2627), pale = plain(0xe9c9bd)
      legs(0.32, 0.12, 0.045, 0.22, black)
      t.box(d, u, v, 0.05, 0, 0.27, 0.2, 0.2, 0.34, pale)
      t.lump(d, u, v, 0.05, 0, 0.53, 0.3, 0.19, 0.08, pale)
      t.box(d, u, v, -0.36, 0, 0.12, 0.19, 0.2, 0.36, black)
      t.box(d, u, v, 0.44, 0, 0.14, 0.17, graze ? 0.12 : 0.22, 0.3, black)
      t.box(d, u, v, 0.62, 0, 0.05, 0.08, graze ? 0.08 : 0.24, 0.12, plain(0x6b5552), null)
      for (const y of [-1, 1]) t.box(d, u, v, 0.52, y * 0.15, 0.08, 0.06, graze ? 0.3 : 0.4, 0.05, black, null)
      t.box(d, u, v, -0.49, 0, 0.015, 0.015, 0.42, 0.1, black, null)
      break
    }
  }
}
