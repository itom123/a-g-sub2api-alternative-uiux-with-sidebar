import { onScopeDispose, readonly, ref } from 'vue'

/**
 * Christmas at AG_> (owner, 24 December 2026): ASCII snow on every page and hats on the mark, for seven days.
 * Both ends are fixed instants in China time and hold for this one year, so the event ends by itself, also in a tab
 * that stays open. To remove it: delete components/seasonal, its lines in App.vue and the hats in AgGlitchMark.vue.
 */
export const CHRISTMAS_START = Date.parse('2026-12-25T00:00:00+08:00')
export const CHRISTMAS_END = Date.parse('2027-01-01T00:00:00+08:00')

export function isChristmas(now: number = Date.now()): boolean {
  return now >= CHRISTMAS_START && now < CHRISTMAS_END
}

// setTimeout overflows above this delay and would fire at once.
const MAX_DELAY = 2 ** 31 - 1

const active = ref(isChristmas())

/** True during the event. Every mark and the snow read this one value; App.vue keeps it right. */
export const christmas = readonly(active)

/** Turns the event at both ends without a reload. For App.vue only. */
export function useChristmasTimer(): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const sync = () => {
    clearTimeout(timer)
    // A hidden tab waits; it, or a computer that slept through an end, corrects itself when the tab is seen again.
    if (document.hidden) return
    const now = Date.now()
    active.value = isChristmas(now)
    if (now < CHRISTMAS_END) {
      timer = setTimeout(sync, Math.min((now < CHRISTMAS_START ? CHRISTMAS_START : CHRISTMAS_END) - now, MAX_DELAY))
    }
  }
  sync()
  document.addEventListener('visibilitychange', sync)
  onScopeDispose(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', sync)
  })
}
