import type { Page } from '@playwright/test'

export type GlyphKind = 'text' | 'icon' | 'arrow' | 'mark'

export interface GlyphIssue {
  kind: GlyphKind
  where: string
  what: string
  fg: string
  bg: string
  ratio: number
  need: number
  /** The highlighted control the glyph sits in (selected, pressed, current, hovered), if any. */
  state: string
}

export interface GlyphScanOptions {
  /** Check only inside the elements matching this selector; the whole page by default. */
  scope?: string
  /** Which kinds of glyph to check; all of them by default. */
  kinds?: GlyphKind[]
}

/**
 * Runs in the page (owner, 5 December 2026: no toggle or highlight may turn an arrow, an icon or a piece of information
 * white on white or black on black). Every visible glyph is compared with what is actually painted behind it:
 * - text: WCAG 4.5:1, or 3:1 when large;
 * - icons (small SVGs) and drawn arrows, checks and bullets (::before / ::after): 3:1;
 * - marks: thin lines such as meter ticks 3:1, small solid marks such as dots, knobs and zone squares 1.5:1 (a mark
 *   counts as visible by its fill or its outline); series keys (`svg[data-series-key]`) are marks too, since they carry
 *   a series ink beside the label that names the series;
 * - anything inside a disabled control: 1.5:1 (it may be faint, never gone);
 * - logotypes (`[data-logotype]`, the brand's zone-coloured cursor) are exempt, as WCAG exempts logos.
 * The backdrop comes from hit-testing the glyph's position, so layers that overlap without nesting count: a tick over
 * a meter's fill, an icon on a selected segment, a tooltip over the page. A backdrop with an image or gradient is
 * unknown and skipped. The page is scrolled in steps so every glyph is measured in the viewport, then restored.
 */
export function scanGlyphs(options: GlyphScanOptions = {}): GlyphIssue[] {
  const kinds = new Set<GlyphKind>(options.kinds ?? ['text', 'icon', 'arrow', 'mark'])
  const roots: Element[] = options.scope ? [...document.querySelectorAll(options.scope)] : [document.body]
  if (!roots.length) return []

  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  const colours = new Map<string, number[]>()
  // Any CSS colour (rgb, color(srgb …) from color-mix, named) as [r, g, b, a] through the canvas.
  const rgba = (value: string): number[] => {
    const known = colours.get(value)
    if (known) return known
    let out = [0, 0, 0, 0]
    if (value && value !== 'transparent' && value !== 'none') {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000'
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      out = [d[0], d[1], d[2], d[3] / 255]
    }
    colours.set(value, out)
    return out
  }
  const channel = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const luminance = (c: number[]) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2])
  const contrast = (a: number[], b: number[]) => { const x = luminance(a); const y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const over = (top: number[], bottom: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1)
  const hex = (c: number[]) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
  const darkCanvas = getComputedStyle(document.documentElement).colorScheme.includes('dark')
  const base = darkCanvas ? [0, 0, 0, 1] : [255, 255, 255, 1]

  const name = (el: Element) => {
    const id = el.getAttribute('data-testid')
    const classes = [...el.classList].filter((c) => !c.includes(':') && !c.includes('[')).slice(0, 2).join('.')
    return `${el.tagName.toLowerCase()}${id ? `[${id}]` : ''}${classes ? `.${classes}` : ''}`
  }
  const where = (el: Element) => {
    const parts: string[] = []
    let node: Element | null = el
    for (let i = 0; i < 3 && node && node !== document.body; i += 1, node = node.parentElement) parts.unshift(name(node))
    const anchor = el.closest('[data-testid]')
    const prefix = anchor && !parts.some((part) => part.includes(`[${anchor.getAttribute('data-testid')}]`)) ? `${name(anchor)} … ` : ''
    return prefix + parts.join(' > ')
  }
  const HIGHLIGHT = '[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current="page"], [aria-current="true"], .tab-active, .select-option-selected, .chip-tinted-active, .btn-primary, .btn-danger, .sidebar-link-active, .date-picker-preset-active, :hover, :focus-visible'
  const stateOf = (el: Element) => { const host = el.closest(HIGHLIGHT); return host ? name(host) + (host.matches(':hover') ? ':hover' : '') : '' }
  // The name of a field that is off belongs to the field (WCAG 1.4.3 leaves inactive components out).
  const nameOfOff = (el: Element) => !!el.closest('label')?.control?.matches(':disabled') || !!(el.id && document.querySelector(`[aria-labelledby~="${CSS.escape(el.id)}"]`)?.matches(':disabled'))
  const disabled = (el: Element) => !!el.closest(':disabled, [aria-disabled="true"], fieldset:disabled') || nameOfOff(el)
  const visible = (el: Element) => {
    const check = (el as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility
    return check ? check.call(el, { opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true }) : true
  }
  // Opacity between a glyph and its backdrop: layers both sit inside do not change their contrast.
  const opacityBetween = (el: Element, backdrop: Element | null) => {
    let product = 1
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (backdrop && node.contains(backdrop)) break
      product *= parseFloat(getComputedStyle(node).opacity) || 0
    }
    return product
  }
  const layer = (el: Element): number[] | null => {
    const style = getComputedStyle(el)
    if (style.backgroundImage && style.backgroundImage !== 'none') return null
    return rgba(style.backgroundColor)
  }
  type Backdrop = { color: number[]; top: Element | null }
  const composite = (layers: number[][]) => layers.reduceRight((acc, c) => over(c, acc), base)
  // What is painted under a glyph at (x, y): `from` itself when its own background sits behind the glyph (text), else
  // only what lies under it. 'covered' when something else is on top at that point.
  const backdropAt = (x: number, y: number, from: Element, includeFrom: boolean): Backdrop | null | 'covered' => {
    const stack = document.elementsFromPoint(x, y)
    let index = stack.indexOf(from)
    if (index < 0) return 'covered'
    if (!includeFrom) index += 1
    const layers: number[][] = []
    let top: Element | null = null
    for (let k = index; k < stack.length; k += 1) {
      const c = layer(stack[k])
      if (c === null) return null
      if (c[3] > 0) { layers.push(c); top = top ?? stack[k]; if (c[3] >= 0.999) break }
    }
    return { color: composite(layers), top }
  }
  const backdropUp = (from: Element, includeFrom: boolean): Backdrop | null => {
    const layers: number[][] = []
    let top: Element | null = null
    for (let node: Element | null = includeFrom ? from : from.parentElement; node; node = node.parentElement) {
      const c = layer(node)
      if (c === null) return null
      if (c[3] > 0) { layers.push(c); top = top ?? node; if (c[3] >= 0.999) break }
    }
    return { color: composite(layers), top }
  }

  interface Glyph {
    el: Element
    kind: GlyphKind
    what: string
    colours: number[][]
    need: number
    includeSelf: boolean
    /** A pseudo-element's own background, painted between the glyph and its host. */
    ownBackground?: number[]
    point: () => { x: number; y: number } | null
  }
  const glyphs: Glyph[] = []
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'CANVAS', 'IMG', 'VIDEO', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'HEAD', 'META', 'LINK'])
  const centre = (el: Element) => () => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
  const directText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim())
  const seen = new Set<Element>()

  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (seen.has(el)) continue
      seen.add(el)
      if (SKIP.has(el.tagName) || el.closest('[data-logotype]')) continue
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue
      if (!visible(el)) continue
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1 || (rect.width <= 1 && rect.height <= 1)) continue
      const style = getComputedStyle(el)
      const off = disabled(el)

      if (el.tagName.toLowerCase() === 'svg') {
        if (!kinds.has('icon') || rect.width > 48 || rect.height > 48) continue
        const painted: number[][] = []
        for (const shape of el.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse, text, use')) {
          const s = getComputedStyle(shape)
          if (s.display === 'none' || s.visibility !== 'visible') continue
          if (s.stroke && s.stroke !== 'none' && !s.stroke.startsWith('url') && parseFloat(s.strokeWidth) > 0) {
            const c = rgba(s.stroke)
            painted.push([c[0], c[1], c[2], c[3] * (parseFloat(s.strokeOpacity) || 0)])
          }
          if (s.fill && s.fill !== 'none' && !s.fill.startsWith('url')) {
            const c = rgba(s.fill)
            painted.push([c[0], c[1], c[2], c[3] * (parseFloat(s.fillOpacity) || 0)])
          }
        }
        const colours = painted.filter((c) => c[3] > 0.05)
        const key = el.hasAttribute('data-series-key')
        if (colours.length) glyphs.push({ el, kind: key ? 'mark' : 'icon', what: key ? 'series key' : el.getAttribute('aria-label') || el.parentElement?.getAttribute('aria-label') || 'svg', colours, need: off || key ? 1.5 : 3, includeSelf: true, point: centre(el) })
        continue
      }

      const texts = directText(el)
      if (texts.length && kinds.has('text')) {
        const size = parseFloat(style.fontSize)
        const large = size >= 24 || (size >= 18.66 && parseInt(style.fontWeight, 10) >= 700)
        const fill = style.webkitTextFillColor && !/currentcolor/i.test(style.webkitTextFillColor) ? style.webkitTextFillColor : style.color
        const node = texts[0]
        glyphs.push({
          el, kind: 'text', what: (node.textContent ?? '').trim().slice(0, 32), colours: [rgba(fill)], need: off ? 1.5 : large ? 3 : 4.5, includeSelf: true,
          point: () => {
            const range = document.createRange()
            range.selectNodeContents(node)
            const r = [...range.getClientRects()].find((b) => b.width > 0 && b.height > 0)
            return r ? { x: r.left + Math.min(r.width / 2, 6), y: r.top + r.height / 2 } : null
          }
        })
      }

      for (const which of ['::before', '::after']) {
        const ps = getComputedStyle(el, which)
        const content = ps.content
        if (!content || content === 'none' || content === 'normal' || ps.display === 'none' || ps.visibility !== 'visible' || parseFloat(ps.opacity) === 0) continue
        const w = parseFloat(ps.width)
        const h = parseFloat(ps.height)
        const small = (Number.isNaN(w) || w <= 24) && (Number.isNaN(h) || h <= 24)
        if (!small) continue
        const ownBackground = rgba(ps.backgroundColor)
        const symbol = /^["'](.*)["']$/.exec(content)?.[1]?.trim() ?? ''
        if (symbol && kinds.has('arrow')) {
          glyphs.push({ el, kind: 'arrow', what: `${which} "${symbol}"`, colours: [rgba(ps.color)], need: off ? 1.5 : 3, includeSelf: true, ownBackground, point: centre(el) })
        }
        const borders = (['Top', 'Right', 'Bottom', 'Left'] as const)
          .filter((side) => parseFloat(ps.getPropertyValue(`border-${side.toLowerCase()}-width`)) >= 1 && !['none', 'hidden'].includes(ps.getPropertyValue(`border-${side.toLowerCase()}-style`)))
          .map((side) => rgba(ps.getPropertyValue(`border-${side.toLowerCase()}-color`)))
          .filter((c) => c[3] > 0.05)
        if (borders.length && kinds.has('arrow')) {
          glyphs.push({ el, kind: 'arrow', what: `${which} border`, colours: borders, need: off ? 1.5 : 3, includeSelf: true, ownBackground, point: centre(el) })
        }
        if (!symbol && !borders.length && ownBackground[3] > 0.05 && kinds.has('mark') && ps.backgroundImage === 'none' && !Number.isNaN(w) && !Number.isNaN(h) && w >= 1 && h >= 1) {
          const thin = Math.min(w, h) < 3
          glyphs.push({ el, kind: 'mark', what: `${which} mark`, colours: [ownBackground], need: off ? 1.5 : thin ? 3 : 1.5, includeSelf: true, point: centre(el) })
        }
      }

      if (kinds.has('mark') && el.children.length === 0 && !texts.length && style.backgroundImage === 'none') {
        const c = rgba(style.backgroundColor)
        const short = Math.min(rect.width, rect.height)
        const long = Math.max(rect.width, rect.height)
        const thin = short < 3 && long >= 4 && long <= 64
        const solid = short >= 3 && long <= 24
        // A mark shows by its fill or by its outline (status dots are drawn as an ink ring on paper).
        const outline = (['top', 'right', 'bottom', 'left'] as const)
          .filter((side) => parseFloat(style.getPropertyValue(`border-${side}-width`)) >= 1 && !['none', 'hidden'].includes(style.getPropertyValue(`border-${side}-style`)))
          .map((side) => rgba(style.getPropertyValue(`border-${side}-color`)))
          .filter((b) => b[3] > 0.05)
        const colours = [c, ...outline].filter((x) => x[3] > 0.05)
        if (c[3] > 0.05 && (thin || solid)) glyphs.push({ el, kind: 'mark', what: thin ? 'line' : 'mark', colours, need: off ? 1.5 : thin ? 3 : 1.5, includeSelf: false, point: centre(el) })
      }
    }
  }

  const issues = new Map<string, GlyphIssue>()
  const judge = (glyph: Glyph, backdrop: Backdrop | null) => {
    if (!backdrop) return
    let behind = backdrop.color
    if (glyph.ownBackground && glyph.ownBackground[3] > 0.05) behind = over(glyph.ownBackground, behind)
    const fade = opacityBetween(glyph.el, backdrop.top)
    let best = 0
    let shown = glyph.colours[0]
    for (const c of glyph.colours) {
      const fg = over([c[0], c[1], c[2], c[3] * fade], behind)
      const ratio = contrast(fg, behind)
      if (ratio > best) { best = ratio; shown = fg }
    }
    if (best + 1e-6 >= glyph.need) return
    const issue: GlyphIssue = { kind: glyph.kind, where: where(glyph.el), what: glyph.what, fg: hex(shown), bg: hex(behind), ratio: Math.round(best * 100) / 100, need: glyph.need, state: stateOf(glyph.el) }
    issues.set(`${issue.kind}|${issue.where}|${issue.what}|${issue.fg}|${issue.bg}`, issue)
  }

  const scroller = document.scrollingElement ?? document.documentElement
  const startX = scroller.scrollLeft
  const startY = scroller.scrollTop
  const pending = new Set(glyphs)
  const inView = (p: { x: number; y: number } | null) => !!p && p.x >= 0 && p.y >= 0 && p.x < innerWidth && p.y < innerHeight
  const measure = () => {
    for (const glyph of [...pending]) {
      const p = glyph.point()
      if (!inView(p) || !p) continue
      const backdrop = backdropAt(p.x, p.y, glyph.el, glyph.includeSelf)
      if (backdrop === 'covered') continue
      pending.delete(glyph)
      judge(glyph, backdrop)
    }
  }
  if (options.scope) {
    measure()
  } else {
    const step = Math.max(200, Math.floor(innerHeight * 0.8))
    const end = scroller.scrollHeight
    for (let y = 0; ; y += step) {
      scroller.scrollTop = y
      measure()
      if (y + innerHeight >= end || !pending.size) break
    }
    scroller.scrollLeft = startX
    scroller.scrollTop = startY
  }
  // Glyphs never seen in the viewport (inside a clipped scroller) fall back to their ancestors' backgrounds.
  for (const glyph of pending) judge(glyph, backdropUp(glyph.el, glyph.includeSelf))
  return [...issues.values()].sort((a, b) => a.ratio - b.ratio)
}

/** The glyphs on the page (or inside `scope`) that would read as missing; see scanGlyphs. */
export async function glyphContrast(page: Page, options: GlyphScanOptions = {}): Promise<GlyphIssue[]> {
  return page.evaluate(scanGlyphs, options)
}
