<template>
  <!-- Secondary filters fold behind one button on phones (owner, 7 December 2026: pages opened on a wall of full-width
       selects before the first record). From 640px there is no wrapper at all: the filters are the page's own toolbar
       children exactly as before, so the toolbar fit keeps measuring them directly. -->
  <slot v-if="!phone" />
  <div v-else class="ag-phone-filters" :data-open="open ? 'true' : undefined">
    <button
      type="button"
      class="btn btn-secondary ag-phone-filters-toggle"
      :aria-expanded="open"
      :aria-controls="bodyId"
      data-testid="phone-filters-toggle"
      @click="open = !open"
    >
      <Icon name="filter" size="sm" aria-hidden="true" />
      <span>{{ t('common.filtersToggle') }}</span>
      <span v-if="activeCount > 0" class="ag-phone-filters-count">{{ t('common.filtersActive', { count: activeCount }) }}</span>
      <Icon :name="open ? 'chevronUp' : 'chevronDown'" size="compact" aria-hidden="true" />
    </button>
    <div :id="bodyId" class="ag-phone-filters-body">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps<{
  /** Filters currently narrowing the list; shown on the button so a folded filter is never forgotten. */
  activeCount: number
}>()

const { t } = useI18n()
const open = ref(false)
const bodyId = useId()
// The phone layout follows the same 640px breakpoint as the CSS.
const PHONE = '(max-width: 639px)'
const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(PHONE) : null
const phone = ref(typeof window !== 'undefined' && window.innerWidth < 640)
const update = () => { phone.value = window.innerWidth < 640 }
onMounted(() => {
  update()
  query?.addEventListener?.('change', update)
  window.addEventListener('resize', update)
})
onBeforeUnmount(() => {
  query?.removeEventListener?.('change', update)
  window.removeEventListener('resize', update)
})
</script>
