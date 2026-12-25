/**
 * A finger leaves `:hover` behind: what it pressed last stays grey until it presses something else (owner, 25 December
 * 2026). A hover that only colours is therefore written for devices whose pointer can hover. A hover that shows
 * something (a field's hint, a switch's explanation) is left alone: on a phone a press is how those are read.
 */
const LOOKS = /^(?:--tw-|background|color$|border(?:-\w+)*-color$|outline|text-decoration|text-underline|filter$|box-shadow$|fill$|stroke$|cursor$)/

/** Splits a selector list at its own commas, not at those inside :is() or :not(). */
export function split(list) {
  const parts = []
  let depth = 0
  let from = 0
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(' || list[i] === '[') depth++
    else if (list[i] === ')' || list[i] === ']') depth--
    else if (list[i] === ',' && depth === 0) { parts.push(list.slice(from, i).trim()); from = i + 1 }
  }
  parts.push(list.slice(from).trim())
  return parts
}

/** The selector without its hovering alternatives, or null when it needs a hover. */
export function withoutHover(selector) {
  let out = ''
  for (let i = 0; i < selector.length;) {
    if (/^:hover(?![\w-])/.test(selector.slice(i))) return null
    const list = /^:(is|where|has|not)\(/.exec(selector.slice(i))
    if (!list) { out += selector[i++]; continue }
    let end = i + list[0].length
    for (let depth = 1; depth; end++) depth += selector[end] === '(' ? 1 : selector[end] === ')' ? -1 : 0
    const kept = split(selector.slice(i + list[0].length, end - 1)).map(withoutHover).filter((part) => part !== null)
    if (kept.length) out += `${list[0]}${kept.join(', ')})`
    else if (list[1] !== 'not') return null
    i = end
  }
  return out
}

export default function hoverless() {
  return {
    postcssPlugin: 'ag-hoverless',
    // Once, after Tailwind has written its own hover: classes.
    OnceExit(root, { AtRule }) {
      const rules = []
      root.walkRules(/:hover/, (rule) => {
        if (rule.parent?.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return
        const styles = rule.nodes.filter((node) => node.type === 'decl')
        if (styles.length && styles.every((style) => LOOKS.test(style.prop))) rules.push(rule)
      })
      for (const rule of rules) {
        const rest = split(rule.selector).map(withoutHover).filter((part) => part)
        const pointer = new AtRule({ name: 'media', params: '(hover: hover)', source: rule.source })
        rule.before(pointer)
        if (rest.length) {
          const finger = new AtRule({ name: 'media', params: '(hover: none)', source: rule.source })
          finger.append(rule.clone({ selector: rest.join(', ') }))
          pointer.after(finger)
        }
        pointer.append(rule)
      }
    },
  }
}
hoverless.postcss = true
