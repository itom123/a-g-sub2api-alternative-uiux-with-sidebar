<template>
  <!-- On wide toolbars, keep the fields as direct children for width measurement.
       Persistent forms can keep the same inputs on both sides of the breakpoint. -->
  <slot v-if="disabled || (!persistent && !phone)" />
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

const props = defineProps<{
  /** Filters currently narrowing the list; shown on the button so a folded filter is never forgotten. */
  activeCount: number
  /** Keep search inputs mounted across resizes. The desktop wrapper uses display: contents. */
  persistent?: boolean
  disabled?: boolean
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
  if (props.persistent || props.disabled) return
  update()
  query?.addEventListener?.('change', update)
  window.addEventListener('resize', update)
})
onBeforeUnmount(() => {
  query?.removeEventListener?.('change', update)
  window.removeEventListener('resize', update)
})
</script>
