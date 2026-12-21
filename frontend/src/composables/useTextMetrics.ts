import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export interface TextMetricsBox { width: number; height: number }
const properties = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariant', 'fontVariationSettings', 'letterSpacing', 'lineHeight', 'textTransform', 'padding', 'borderWidth', 'borderStyle', 'boxSizing'] as const
type TextStyle = Record<(typeof properties)[number], string>

/** Measure the actual DOM font, including its fallback and browser text enlargement. The hidden
 * probe is outside normal flow, contains no identifiers, and is removed with the owning view. */
export function useTextMetrics(root: Ref<HTMLElement | null>, selector: string) {
  const revision = ref(0)
  const cache = new Map<string, TextMetricsBox>()
  let host: HTMLSpanElement | null = null
  let probe: HTMLSpanElement | null = null
  let active = false
  let resize: ResizeObserver | null = null
  let mutation: MutationObserver | null = null
  let lastStyle: TextStyle | null = null
  const refresh = () => {
    if (!active) return
    cache.clear()
    revision.value++
  }
  const observe = () => {
    if (host && root.value && host.parentElement !== root.value) root.value.append(host)
    resize?.disconnect()
    if (root.value) resize?.observe(root.value)
    mutation?.disconnect()
    for (const element of [document.documentElement, document.body, root.value]) {
      if (element) mutation?.observe(element, { attributes: true, attributeFilter: ['style', 'class'], childList: element === root.value })
    }
    mutation?.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'media', 'disabled'] })
    refresh()
  }
  watch(root, observe, { flush: 'post' })
  onMounted(() => {
    active = true
    host = document.createElement('span')
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText = 'position:fixed;left:-100000px;top:0;display:block;width:0;height:0;visibility:hidden;pointer-events:none;contain:strict;'
    probe = document.createElement('span')
    probe.style.cssText = 'display:inline-block;white-space:pre;width:max-content;max-width:none;'
    // Measurements change text and inline fonts many times. A closed shadow tree keeps those
    // changes out of the portal's document-wide button observers and confines style invalidation.
    host.attachShadow({ mode: 'closed' }).append(probe)
    if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(refresh)
    if (typeof MutationObserver !== 'undefined') {
      mutation = new MutationObserver(refresh)
    }
    observe()
    void document.fonts?.ready.then(refresh)
    document.fonts?.addEventListener?.('loadingdone', refresh)
    document.fonts?.addEventListener?.('loadingerror', refresh)
    window.addEventListener('resize', refresh)
    document.head.addEventListener('load', refresh, true)
  })
  onBeforeUnmount(() => {
    active = false
    resize?.disconnect()
    mutation?.disconnect()
    document.fonts?.removeEventListener?.('loadingdone', refresh)
    document.fonts?.removeEventListener?.('loadingerror', refresh)
    window.removeEventListener('resize', refresh)
    document.head.removeEventListener('load', refresh, true)
    host?.remove()
    host = null
    probe = null
  })
  return (text: string): TextMetricsBox | null => {
    void revision.value
    if (!probe || !root.value) return null // SSR/jsdom and the initial pre-layout render
    const sample = root.value.querySelector<HTMLElement>(selector)
    if (sample) {
      const computed = getComputedStyle(sample)
      lastStyle = Object.fromEntries(properties.map(property => [property, computed[property]])) as TextStyle
    }
    // Optional map annotations may all be hidden by collision avoidance. Keep their last actual
    // font, rather than oscillating back to a narrower estimate as their last DOM node disappears.
    if (!lastStyle) return null
    const style = lastStyle
    const key = [...properties.map(property => style[property]), text].join('|')
    const saved = cache.get(key)
    if (saved) return saved
    for (const property of properties) {
      probe.style.setProperty(property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`), style[property], 'important')
    }
    probe.textContent = text
    const { width, height } = probe.getBoundingClientRect()
    if (!width || !height) return null
    const measured = { width: Math.ceil(width), height: Math.ceil(height) }
    cache.set(key, measured)
    return measured
  }
}
