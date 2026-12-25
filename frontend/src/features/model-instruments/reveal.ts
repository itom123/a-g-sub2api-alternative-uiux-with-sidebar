import { nextTick, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { pageShown } from '@/composables/usePageStage'

const reduced = () => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * An instrument sets itself once, when it is first seen: needles rise, bars grow, wires run. The styles start at rest
 * under `[data-set='no']`; `first` runs with a step from part to part; `yes` keeps the same transitions without the step,
 * so later changes of a price or a group glide to their place at once. Nothing moves by itself after that.
 */
export function useReveal(root: Ref<HTMLElement | null>, longest = 1100) {
  const phase = ref<'no' | 'first' | 'yes'>(reduced() ? 'yes' : 'no')
  let observer: IntersectionObserver | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function run() {
    if (phase.value !== 'no') return
    phase.value = 'first'
    timer = setTimeout(() => { phase.value = 'yes' }, longest)
  }
  onMounted(async () => {
    if (phase.value === 'yes') return
    // A new page is built out of sight; its instruments wait until it is on the screen.
    await pageShown()
    await nextTick()
    if (!root.value || typeof IntersectionObserver === 'undefined') { phase.value = 'yes'; return }
    observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer?.disconnect()
      requestAnimationFrame(run)
    }, { threshold: 0, rootMargin: '0px 0px -8% 0px' })
    observer.observe(root.value)
  })
  onBeforeUnmount(() => { observer?.disconnect(); clearTimeout(timer) })
  return phase
}

/** The width of an element in whole pixels, so that a drawing has one unit for each pixel and its lines stay sharp. */
export function useWidth(root: Ref<HTMLElement | null>, start = 0) {
  const width = ref(start)
  let observer: ResizeObserver | undefined
  onMounted(() => {
    if (!root.value) return
    width.value = Math.round(root.value.getBoundingClientRect().width) || start
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(entries => { const next = Math.round(entries[0]!.contentRect.width); if (next && next !== width.value) width.value = next })
    observer.observe(root.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return width
}
