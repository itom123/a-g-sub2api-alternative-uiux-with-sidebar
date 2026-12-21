import { onBeforeUnmount, ref, watch, type WatchSource } from 'vue'

/**
 * Charts that move with their data (owner, 6 December 2026: on refresh "the points and data reflect real time change",
 * never a redrawn snapshot). The first draw is instant; each later data change glides points and lines to their new
 * values; everything else (a hover highlight, a hidden series) stays instant. Reduced motion turns it off.
 *
 * Use: `<Line :update-mode="updateMode" :options="{ ...options, animation }" />`.
 */
export const LIVE_CHART_DURATION_MS = 480

export function useLiveChartMotion(source: WatchSource<unknown>) {
  const reduced = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const updateMode = ref<'none' | 'default'>('none')
  const ready = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(source, (now) => {
    const empty = now == null || (Array.isArray(now) && now.length === 0)
    if (!ready.value) {
      // The first data draws without motion; motion starts with the next change.
      if (!empty) setTimeout(() => { ready.value = true }, 0)
      return
    }
    if (reduced || empty) return
    updateMode.value = 'default'
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { updateMode.value = 'none' }, LIVE_CHART_DURATION_MS + 120)
  }, { immediate: true, flush: 'pre' })

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
  })

  const animation = () => (ready.value && !reduced ? { duration: LIVE_CHART_DURATION_MS, easing: 'easeOutQuart' as const } : (false as const))
  return { updateMode, animation, ready }
}
