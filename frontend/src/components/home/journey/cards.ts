import type { Slogan } from './index'
import type { WordKey } from './belt'

/**
 * How each slogan is set: on the plan of a real title card of Evangelion (owner, 26 December 2026: the first cards, packed blocks, were
 * "far away from EVA inspired design"). What makes those cards is not the face alone:
 *   - a word runs down and the next one across, or the other way round, and a comma joins them;
 *   - one sign is a giant and its neighbours are small, on the same foot;
 *   - signs are taller than wide, close within a word, far from everything else;
 *   - the small line stands by itself at an edge, often from top to bottom;
 *   - much of the card is empty. The land steps back from it (print.ts), as those cards are black.
 * The number behind each plan is the episode it follows. Words that do not fit their plan are set as two plain lines.
 */
/** Some signs in a box; one unit is about a large sign. `upright` runs from top to bottom. */
export interface Piece { text: string; left: number; top: number; wide: number; high: number; upright?: boolean; small?: boolean }
export interface Card { wide: number; high: number; pieces: Piece[] }
/** How wide a text is when its signs are one unit high, with the air between its signs. */
export type Measure = (text: string, small?: boolean) => number

const WIDE = 4.1
const SMALL = 0.4
const lines = (text: string) => text.split('\n')
/** A comma at the end of a line says what the line break says already. */
const bare = (text: string) => text.replace(/[，,]$/, '')
const one = (text: string) => lines(text).join('')

const sign = (text: string, left: number, top: number, wide = 1, high = wide): Piece => ({ text, left, top, wide, high })
/** The comma of the cards: it hangs at the foot of the sign before it and takes half its room. */
const comma = (left: number, foot: number, size = 0.62): Piece => sign('、', left, foot - size, size)
/** A small line from its left end, or with `right` up to a right end. */
function line(text: string, at: number, top: number, measure: Measure, { right = false, high = SMALL, most = WIDE } = {}): Piece {
  const wide = Math.min(most, measure(text, true) * high * 0.98)
  return { text, left: right ? at - wide : at, top, wide, high, small: true }
}
const column = (text: string, left: number, top: number, high: number, wide = SMALL): Piece => ({ text, left, top, wide, high, upright: true, small: true })

type Setter = (big: string[], small: string, measure: Measure) => Card | undefined
const four = (big: string[]) => { const signs = [...big.join('')]; return big.length === 2 && signs.length === 4 && [...big[0]!].length === 2 ? signs as [string, string, string, string] : undefined }

/** 1, 使徒、襲来: the first word runs down, the second across the foot. The small lines stand over them, at the right edge. */
const attack: Setter = (big, small, measure) => {
  const signs = four(big)
  if (!signs) return undefined
  const [a, b, c, d] = signs
  const rows = lines(small).map(bare)
  return { wide: WIDE, high: 2.75, pieces: [sign(a, 0, 0, 1.22, 1.32), sign(b, 0, 1.43, 1.22, 1.32), comma(1.2, 2.78), sign(c, 1.68, 1.43, 1.16, 1.32), sign(d, 2.94, 1.43, 1.16, 1.32),
    ...rows.map((text, i) => line(text, WIDE, 0.06 + i * 0.58, measure, { right: true, most: 2.5 }))] }
}
/** 13, 使徒、侵入: across the head, and the last sign falls down at the edge. The small line stands at the foot on the other side. */
const invasion: Setter = (big, small, measure) => {
  const signs = four(big)
  if (!signs) return undefined
  const [a, b, c, d] = signs
  return { wide: WIDE, high: 2.62, pieces: [sign(a, 0, 0, 1.1, 1.24), sign(b, 1.17, 0, 1.1, 1.24), comma(2.25, 1.27), sign(c, 2.86, 0, 1.24, 1.24), sign(d, 2.86, 1.36, 1.24, 1.24), line(one(small), 0.04, 2.14, measure, { most: 2.6 })] }
}
/** 20, 心のかたち: a giant leads its small neighbours on one foot. */
function giant(text: string, top: number, high: number, wide: number, less: number): Piece[] {
  const [first, ...rest] = [...text]
  const pieces = [sign(first!, 0, top, high * 0.98, high)]
  let at = high * 0.98 + 0.1
  const parts: number[] = rest.map((each) => (each === '的' ? 0.62 : 1))
  const unit = Math.min(less, (wide - at - 0.07 * (rest.length - 1)) / parts.reduce((sum, part) => sum + part, 0))
  rest.forEach((each, i) => { const size = unit * parts[i]!; pieces.push(sign(each, at, top + high - size * 1.1, size, size * 1.1)); at += size + 0.07 })
  return pieces
}
/** 18, 命の選択を: a giant with its small neighbours, over a line of tall signs. */
const choice: Setter = (big, small, measure) => {
  const [first, second] = big
  if (!first || !second || [...first].length < 3 || [...second].length !== 4) return undefined
  return { wide: WIDE, high: 3, pieces: [...giant(first, 0, 1.5, 3.9, 0.84), ...[...second].map((each, i) => sign(each, i * 1.04, 1.7, 0.98, 1.3)), line(one(small), WIDE, 0.04, measure, { right: true, most: 2.4, high: 0.36 })] }
}
/** 15, 嘘と沈黙: the small line runs down the edge; the words go across, and the last sign falls. */
const silence: Setter = (big, small) => {
  const signs = four(big)
  if (!signs) return undefined
  const [a, b, c, d] = signs
  return { wide: WIDE, high: 2.5, pieces: [column(one(small), 0, 0.05, 2.35), sign(a, 0.78, 0, 1.02, 1.18), sign(b, 1.86, 0, 1.02, 1.18), comma(2.83, 1.2, 0.52), sign(c, 3.08, 1.3 - 1.3, 1.02, 1.18), sign(d, 3.08, 1.3, 1.02, 1.18)] }
}
/** 4, 雨、逃げ出した後: a large word down one side; the next goes across and falls down the other. The small lines stand in the field between. */
const rain: Setter = (big, small, measure) => {
  const [pair, rest] = [[...(big[0] ?? '')], [...(big[1] ?? '')]]
  if (pair.length !== 2 || rest.length !== 4) return undefined
  const rows = lines(small).map(bare)
  return { wide: WIDE, high: 3, pieces: [sign(pair[0]!, 0, 0, 1.3, 1.44), sign(pair[1]!, 0, 1.56, 1.3, 1.44), comma(1.28, 3.02), sign(rest[0]!, 2.14, 0, 0.94, 0.94), sign(rest[1]!, 3.16, 0, 0.94, 0.94), sign(rest[2]!, 3.16, 1.03, 0.94, 0.94), sign(rest[3]!, 3.16, 2.06, 0.94, 0.94),
    ...rows.map((text, i) => line(text, 2.94, 1.24 + i * 0.5, measure, { right: true, most: 1.42, high: 0.35 }))] }
}
/** 20, 心のかたち 人のかたち: two giants with their neighbours, and the small line between them at the edge. */
const hearts: Setter = (big, small, measure) => {
  if (big.length !== 2 || big.some((text) => [...text].length < 3)) return undefined
  return { wide: WIDE, high: 3.1, pieces: [...giant(big[0]!, 0, 1.3, 3.9, 0.82), ...giant(big[1]!, 1.8, 1.3, 3.9, 0.82), line(one(small), WIDE, 1.46, measure, { right: true, most: 2.2, high: 0.36 })] }
}
/** 25, 終わる世界: the small line at the head, nothing in the middle, and the words tall across the whole foot. */
const ending: Setter = (big, small, measure) => {
  const signs = four(big)
  if (!signs) return undefined
  const [a, b, c, d] = signs
  return { wide: WIDE, high: 2.6, pieces: [line(one(small), 0.04, 0, measure, { most: 3.4 }), sign(a, 0, 1.02, 0.92, 1.58), sign(b, 0.98, 1.02, 0.92, 1.58), comma(1.84, 2.62, 0.56), sign(c, 2.2, 1.02, 0.92, 1.58), sign(d, 3.18, 1.02, 0.92, 1.58)] }
}
const plain: Setter = (big, small, measure) => {
  const rows = big.map((text) => ({ text, high: Math.min(1.1, WIDE / measure(text) / 0.72) }))
  let top = 0
  const pieces = rows.map(({ text, high }) => { const piece = sign(text, 0, top, Math.min(WIDE, measure(text) * high), high); top += high + 0.16; return piece })
  return { wide: WIDE, high: top + 0.14 + SMALL, pieces: [...pieces, line(one(small), 0, top + 0.14, measure)] }
}
const SETTERS: Record<WordKey, Setter> = { pure: attack, home: invasion, steady: choice, private: silence, latest: rain, credit: hearts, start: ending }

/** The English cards, NEON GENESIS EVANGELION: narrow capitals from the left edge, one line larger than the other, and the small lines by themselves:
    at the head as EPISODE:13 stands there, or at the foot on the other side. */
function capitals(big: string[], small: string, measure: Measure, head: boolean): Card {
  const rows = lines(small).map(bare)
  const tiny = Math.min(0.36, ...rows.map((text) => 3.6 / measure(text, true) / 0.72))
  const least = (text: string) => ({ text, left: 0, top: 0, wide: measure(text, true) * tiny * 0.76, high: tiny, small: true })
  const pieces: Piece[] = []
  let top = 0
  if (head) { rows.forEach((text) => { pieces.push({ ...least(text), top }); top += tiny * 1.5 }); top += 0.26 }
  big.forEach((text, i) => {
    const high = Math.min(i === big.length - 1 ? 1.3 : 0.92, WIDE / measure(text) / 0.6)
    pieces.push(sign(text, 0, top, Math.min(WIDE, measure(text) * high * 0.7), high))
    top += high + 0.16
  })
  if (!head) { top += 0.16; rows.forEach((text) => { const piece = least(text); pieces.push({ ...piece, top, left: WIDE - piece.wide }); top += tiny * 1.5 }) }
  return { wide: WIDE, high: top - (head ? 0.16 : tiny * 0.5), pieces }
}

export function card(key: WordKey, { big, small }: Slogan, cjk: boolean, measure: Measure): Card {
  if (!cjk) return capitals(lines(big.toUpperCase()), small.toUpperCase(), measure, ['home', 'private', 'credit'].includes(key))
  return SETTERS[key](lines(big), small, measure) ?? plain(lines(big), small, measure)!
}
