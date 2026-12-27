import sheetFile from './matisse.webp'
import { CELL, COLUMNS, ROOM, SIGNS } from './matisse'

/**
 * Writes names in EVA Matisse on a plain canvas, from the pictures of matisse.webp. Its kana stand in full squares, so set as they come a
 * word falls apart: every sign gets the room its ink needs and a little air.
 */
const AIR = 7
const place = new Map([...SIGNS].map((sign, i) => [sign, i]))
const roomOf = (sign: string) => { const i = place.get(sign); return i === undefined ? 60 : ROOM[i * 2 + 1]! + AIR }

export interface Writer {
  /** How wide a word is when its signs are `size` high. */
  width(text: string, size: number): number
  /** A word from its left end, on its middle line. Where `other` gives a sign, that one stands there instead, in the face of the canvas. */
  write(context: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ratio: number, ink: string, other?: (index: number) => string | undefined): void
}

let asked: Promise<Writer | undefined> | undefined
export function writer(): Promise<Writer | undefined> {
  return asked ??= new Promise((done) => {
    const image = new Image()
    image.onload = () => done(make(image))
    image.onerror = () => done(undefined)
    image.src = sheetFile
  })
}

function make(image: HTMLImageElement): Writer {
  // One small sheet for each size and ink, drawn once: then a sign is only copied, dot for dot.
  const sheets = new Map<string, HTMLCanvasElement>()
  const sheet = (dots: number, ink: string) => {
    const key = `${dots} ${ink}`
    const known = sheets.get(key)
    if (known) return known
    if (sheets.size > 6) sheets.clear()
    const canvas = document.createElement('canvas')
    canvas.width = COLUMNS * dots
    canvas.height = Math.ceil(SIGNS.length / COLUMNS) * dots
    const pen = canvas.getContext('2d')!
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(image, 0, 0, COLUMNS * CELL, Math.ceil(SIGNS.length / COLUMNS) * CELL, 0, 0, canvas.width, canvas.height)
    pen.globalCompositeOperation = 'source-in'
    pen.fillStyle = ink
    pen.fillRect(0, 0, canvas.width, canvas.height)
    sheets.set(key, canvas)
    return canvas
  }
  const width = (text: string, size: number) => ([...text].reduce((sum, sign) => sum + roomOf(sign), 0) - AIR) * size / 100
  /** Signs from the sheet, one after the other; those that `other` gives are left to it. */
  function set(context: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, ratio: number, ink: string, other?: (index: number) => string | undefined) {
    const dots = Math.max(6, Math.round(size * ratio))
    const from = sheet(dots, ink)
    const side = dots / ratio
    let at = x
    ;[...text].forEach((sign, n) => {
      const i = place.get(sign)
      const room = (roomOf(sign) * size) / 100
      const instead = other?.(n)
      if (instead !== undefined || i === undefined) {
        context.textAlign = 'center'
        context.fillStyle = ink
        context.fillText(instead ?? sign, at + (room - (AIR * size) / 100) / 2, y)
      } else context.drawImage(from, (i % COLUMNS) * dots, Math.floor(i / COLUMNS) * dots, dots, dots, Math.round((at - (ROOM[i * 2]! * size) / 100) * ratio) / ratio, Math.round((y - size * 0.5) * ratio) / ratio, side, side)
      at += room
    })
  }
  // A name that is understood stands still beside the earth: it is set once and then copied as one picture.
  const words = new Map<string, HTMLCanvasElement>()
  const word = (text: string, size: number, ratio: number, ink: string) => {
    const key = `${text} ${size} ${ratio} ${ink}`
    const known = words.get(key)
    if (known) return known
    if (words.size > 40) words.clear()
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil((width(text, size) + 4) * ratio)
    canvas.height = Math.ceil((size + 4) * ratio)
    const pen = canvas.getContext('2d')!
    pen.scale(ratio, ratio)
    set(pen, text, 2, size / 2 + 2, size, ratio, ink)
    words.set(key, canvas)
    return canvas
  }
  return {
    width,
    write(context, text, x, y, size, ratio, ink, other) {
      if (other && [...text].some((_, n) => other(n) !== undefined)) { set(context, text, x, y, size, ratio, ink, other); return }
      const picture = word(text, size, ratio, ink)
      context.drawImage(picture, Math.round((x - 2) * ratio) / ratio, Math.round((y - size / 2 - 2) * ratio) / ratio, picture.width / ratio, picture.height / ratio)
    },
  }
}
