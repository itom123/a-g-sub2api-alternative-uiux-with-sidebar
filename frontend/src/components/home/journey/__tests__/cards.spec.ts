import { describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/landing'
import zh from '@/i18n/locales/zh/landing'
import { WORDS } from '../belt'
import { card, type Measure } from '../cards'
import { TITLE_SIGNS } from '../titleSigns'

type Words = Record<(typeof WORDS)[number], { big: string; small: string }>
const books = { zh: zh.home.journey as unknown as Words, en: en.home.journey as unknown as Words }
/** As in print.ts, near enough: a Chinese sign is as wide as high, a capital two thirds, and there is air between them. */
const measure: Measure = (text, small) => [...text].reduce((sum, one) => sum + (one.charCodeAt(0) > 255 ? 1 : one === ' ' ? 0.24 : 0.68), 0) + ([...text].length - 1) * (small ? 0.12 : 0.07)

describe('the slogans as title cards', () => {
  for (const [language, words] of Object.entries(books)) for (const key of WORDS) {
    const { wide, high, pieces } = card(key, words[key], language === 'zh', measure)
    it(`${language} ${key}: says every word on the plan of a title card, with air between all of it`, () => {
      const said = pieces.map(({ text }) => text).join('').replace(/\s/g, '')
      const asked = `${words[key].big}${words[key].small}`.replace(/\s/g, '')
      const sorted = (text: string) => [...text.toUpperCase().replace(/[，,、]/g, '')].sort().join('')
      expect(sorted(said)).toBe(sorted(asked))
      for (const piece of pieces) {
        // The comma may hang a hair under the foot, as it does on the cards.
        expect(piece.left).toBeGreaterThanOrEqual(-1e-6)
        expect(piece.top).toBeGreaterThanOrEqual(-1e-6)
        expect(piece.left + piece.wide).toBeLessThanOrEqual(wide + 1e-6)
        expect(piece.top + piece.high).toBeLessThanOrEqual(high + 0.05)
      }
      // Owner, 26 December 2026: "a bit too crowded". The least air between two pieces, across or down; the comma hangs on its word.
      const words_ = pieces.filter(({ text }) => text !== '、')
      words_.forEach((a, i) => words_.slice(i + 1).forEach((b) => {
        const across = Math.max(b.left - a.left - a.wide, a.left - b.left - b.wide)
        const down = Math.max(b.top - a.top - a.high, a.top - b.top - b.high)
        expect(Math.max(across, down), `${a.text} and ${b.text}`).toBeGreaterThan(a.small !== b.small ? 0.1 : 0.035)
      }))
      // Large against small, and a good part of the card empty: that is what makes it one.
      const sizes = pieces.map((piece) => (piece.upright ? piece.wide : piece.high))
      expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(2.5)
      expect(pieces.reduce((sum, piece) => sum + piece.wide * piece.high, 0) / (wide * high)).toBeLessThan(0.86)
      // The small words can be read.
      for (const piece of pieces) if (piece.small) expect(piece.upright ? piece.wide : piece.wide / measure(piece.text, true)).toBeGreaterThan(language === 'zh' ? 0.27 : 0.17)
    })
    it(`${language} ${key}: has all its signs in the title faces (after a new word: tools/title-face.py)`, () => {
      for (const which of ['big', 'small'] as const) for (const sign of (language === 'en' ? words[key][which].toUpperCase() : words[key][which]).replace(/\s/g, '')) expect(TITLE_SIGNS[which]).toContain(sign)
    })
  }
  it('runs a word down and the next one across', () => {
    const at = (text: string) => card('pure', books.zh.pure, true, measure).pieces.find((piece) => piece.text === text)!
    expect(at('绝').left).toBe(at('拒').left)
    expect(at('绝').top).toBeGreaterThan(at('拒').top + 1)
    expect(at('水').top).toBe(at('绝').top)
  })
  it('sets words that do not fit their plan as two plain lines', () => {
    const { pieces } = card('pure', { big: '五个大字\n也能放下', small: '小字' }, true, measure)
    expect(pieces.filter(({ small }) => !small).map(({ text }) => text)).toEqual(['五个大字', '也能放下'])
  })
})
