import { print, type WordKey } from './belt'
import { Grid, tallness } from './grid'
import { createPainter, type Paint } from './painter'
import { createPrint } from './print'
import { createAir } from './sky'
import type { View } from './view'

/** A line break is a place where it may break. */
export interface Slogan { big: string; small: string }
export type Slogans = Record<WordKey, Slogan>
export interface Setting { view: View; paint: Paint; slogans: Slogans; cjk: boolean; /** Dots of the screen for a CSS pixel. */ sharpness: number }

/** The earth stays as it is and carries the slogans. Nothing else on the page moves but the quiet lines behind it. */
export function createJourney(canvas: HTMLCanvasElement) {
  const painter = createPainter(canvas)
  const press = painter && createPrint(painter)
  if (!press) return undefined
  const grid = new Grid()
  const air = createAir()
  let setting: Setting | undefined
  let fonts = 0
  let still = -1

  return {
    weak: painter.weak,
    set(next: Setting) {
      setting = next
      still = -1
      // About two hundred and forty signs across a desk, and eighty on a phone.
      const cw = Math.min(9, Math.max(4.9, next.view.width / 240))
      grid.resize(next.view.width, next.view.height, cw, tallness(cw, next.sharpness))
      const write = () => {
        painter.setup(grid, next.view.width, next.view.height, next.sharpness, next.paint)
        press.write(next)
      }
      write()
      // The faces come in pieces, by the letters asked for. What was written before its piece came is written again.
      const asked = ++fonts
      const all = Object.values(next.slogans).map(({ big, small }) => big + small).join('')
      void document.fonts?.load?.(`600 40px ${next.paint.font}`, all).then((faces) => { if (asked === fonts && faces.length) write() }, () => {})
    },
    draw(at: number, time: number) {
      if (!setting) return
      const { view } = setting
      const drawing = air.step(grid, view, time)
      if (drawing !== still) {
        still = drawing
        grid.clear()
        air.draw(grid, view)
        grid.hush(view.room)
      }
      painter.draw(grid)
      const now = print(at)
      if (now) press.draw(view, now, time)
    },
    end: () => painter.end(),
  }
}
export type Journey = NonNullable<ReturnType<typeof createJourney>>
