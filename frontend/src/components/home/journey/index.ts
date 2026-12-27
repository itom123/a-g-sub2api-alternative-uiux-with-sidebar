import { print, type WordKey } from './belt'
import { Grid, tallness } from './grid'
import { createPainter, type Paint } from './painter'
import { createPrint } from './print'
import titleFile from './title.woff2'
import smallFile from './title-small.woff2'
import { createAir } from './sky'
import type { View } from './view'

/** A line break is a place where it may break. */
export interface Slogan { big: string; small: string }
export type Slogans = Record<WordKey, Slogan>
export interface Setting { view: View; paint: Paint; slogans: Slogans; cjk: boolean; /** Dots of the screen for a CSS pixel. */ sharpness: number }

/** The two cuts of the slogans, asked for once. It answers in any case: without it a serif of the reader's own machine stands in. */
let title: Promise<unknown> | undefined
const face = () => title ??= typeof FontFace === 'undefined' ? Promise.resolve() : Promise.race([
  Promise.all([new FontFace('AG Title', `url("${titleFile}")`, { weight: '900' }), new FontFace('AG Title Small', `url("${smallFile}")`, { weight: '600' })]
    .map((one) => one.load().then(() => document.fonts.add(one)).catch(() => undefined))),
  new Promise((done) => setTimeout(done, 4000)),
])

/** The earth stays as it is and carries the slogans. Nothing else on the page moves but the quiet lines behind it. */
export function createJourney(canvas: HTMLCanvasElement, /** The slogans have come: a picture that stands still is drawn once more. */ told?: () => void) {
  const painter = createPainter(canvas)
  const press = painter && createPrint(painter)
  if (!press) return undefined
  const grid = new Grid()
  const air = createAir()
  let setting: Setting | undefined
  let fonts = 0
  let still = -1
  let over = false

  return {
    weak: painter.weak,
    set(next: Setting) {
      setting = next
      still = -1
      // About two hundred and forty signs across a desk, and eighty on a phone.
      const cw = Math.min(9, Math.max(4.9, next.view.width / 240))
      grid.resize(next.view.width, next.view.height, cw, tallness(cw, next.sharpness))
      const write = () => painter.setup(grid, next.view.width, next.view.height, next.sharpness, next.paint)
      write()
      const asked = ++fonts
      // The slogans wait for their face: they never show themselves in one and then in another.
      void face().then(() => { if (asked === fonts && !over) { press.write(next); told?.() } })
      // The signs of the page behind them: what was written before their face came is written again.
      void document.fonts?.load?.(`600 40px ${next.paint.font}`).then((faces) => { if (asked === fonts && !over && faces.length) { write(); still = -1 } }, () => {})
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
    end() { over = true; painter.end() },
  }
}
export type Journey = NonNullable<ReturnType<typeof createJourney>>
