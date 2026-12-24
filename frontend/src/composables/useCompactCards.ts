import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useElementSize, useMediaQuery, type MaybeComputedElementRef } from '@vueuse/core'

/**
 * A list turns into cards by its own width, not by the window's: from 1024 to 1279px the open index leaves a list less room
 * than a tablet does. Below 1024px DataTable and TablePageLayout already show cards by themselves.
 */
export function useCompactCards(list: MaybeComputedElementRef, limit: MaybeRefOrGetter<number> = 900) {
  const desktop = useMediaQuery('(min-width: 1024px)')
  const { width } = useElementSize(list)
  return computed(() => desktop.value && width.value > 0 && width.value < toValue(limit))
}
