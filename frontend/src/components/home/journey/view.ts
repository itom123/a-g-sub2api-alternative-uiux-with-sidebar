import type { Room } from './grid'

/** The stage, in CSS pixels. */
export interface View {
  width: number
  height: number
  /** The middle and the radius of the earth: the same as in networkGlobe.ts. */
  cx: number
  cy: number
  radius: number
  /** The room of the IP check: the lines go on behind it, but only as a breath. */
  room: Room
}

export const RAD = Math.PI / 180
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t) }
export const between = (at: number, from: number, to: number) => ease((at - from) / (to - from))
