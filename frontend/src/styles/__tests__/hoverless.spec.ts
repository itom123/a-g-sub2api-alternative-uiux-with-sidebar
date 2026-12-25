import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import hoverless, { withoutHover } from '../../../postcss.hoverless.js'

const write = async (css: string) => (await postcss([hoverless()]).process(css, { from: undefined })).css.replace(/\s+/g, ' ')

describe('hover styles under a finger', () => {
  it('leaves a colour that comes with the mouse to devices with a mouse', async () => {
    expect(await write('.row:hover { background: grey !important; }')).toBe('@media (hover: hover) { .row:hover { background: grey !important; } }')
  })

  it('keeps the keyboard focus and the state that share the rule', async () => {
    const css = await write('.row:is(:hover, [data-active]), .row:focus-visible { background: grey; }')
    expect(css).toContain('@media (hover: hover) { .row:is(:hover, [data-active]), .row:focus-visible { background: grey; } }')
    expect(css).toContain('@media (hover: none) { .row:is([data-active]), .row:focus-visible { background: grey; } }')
  })

  it('leaves a hover alone that shows something: on a phone a press is how a hint is read', async () => {
    const hint = '.field:hover > .hint { opacity: 1; color: black; }'
    expect(await write(hint)).toBe(hint)
  })

  it.each([
    ['.a:hover > b', null],
    ['.a:not(:hover, .x) i', '.a:not(.x) i'],
    ['.a:not(:hover)', '.a'],
    ['.a:is(.x:hover, .y:is(:hover, :focus)) b', '.a:is(.y:is(:focus)) b'],
    ['.hover\\:tint:hover', null],
  ])('%s without a mouse is %s', (selector, rest) => {
    expect(withoutHover(selector)).toBe(rest)
  })
})
