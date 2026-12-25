<template>
  <!-- What the whole page is about, above the figures it governs (owner, 7 December: the range "sat under the totals"): its
       dates on the axis, the period at their left, the conditions at their right. The conditions open as free fields under
       the card and stay open while any of them narrows the page. -->
  <div class="ag-title-card usage-filter-form" data-testid="usage-range">
    <div class="ag-title-side">
      <DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" class="ag-fill" named @change="emit('change', $event)" />
    </div>
    <h2>{{ startDate === endDate ? startDate : `${startDate} – ${endDate}` }}</h2>
    <div class="ag-title-side">
      <button type="button" class="btn btn-secondary usage-scope-toggle" :aria-expanded="open" :aria-controls="panelId" data-testid="phone-filters-toggle" @click="open = !open">
        <Icon name="filter" size="sm" aria-hidden="true" />
        <span>{{ t('common.filtersToggle') }}<span v-if="active > 0" class="ag-phone-filters-count">&nbsp;{{ active }}</span></span>
        <Icon name="chevronDown" size="sm" aria-hidden="true" />
      </button>
    </div>
    <div v-show="open" :id="panelId" ref="panelRef" class="ag-controls usage-scope-panel"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onBeforeUpdate, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ active: number }>()
const startDate = defineModel<string>('startDate', { required: true })
const endDate = defineModel<string>('endDate', { required: true })
const emit = defineEmits<{ change: [range: { startDate: string; endDate: string; preset: string | null }] }>()
const { t } = useI18n()
const panelId = useId()
const open = ref(props.active > 0)
watch(() => props.active, (count) => { if (count > 0) open.value = true })

// A tab below can need fewer conditions than the one before. The open panel keeps its height then, so the tab stays under
// the pointer. Closed, or at another width, it is as tall as its fields again.
const panelRef = ref<HTMLElement | null>(null)
const free = () => { if (panelRef.value) panelRef.value.style.minHeight = '' }
onBeforeUpdate(() => { if (open.value && panelRef.value?.offsetHeight) panelRef.value.style.minHeight = `${panelRef.value.offsetHeight}px` })
watch(open, free)
onMounted(() => window.addEventListener('resize', free))
onBeforeUnmount(() => window.removeEventListener('resize', free))
</script>

<style scoped>
.usage-filter-form { row-gap: var(--ag-gap-set); }
.usage-scope-panel { grid-column: 1 / -1; }
/* Two dates in full and their two squares keep to one line: beside the open index at 1024px, and on a phone from 356px. */
:root body .usage-filter-form > h2:not(#ag):not(#ag) { padding-inline: 0; }
@media (max-width: 355px) { :root body .usage-filter-form > h2:not(#ag):not(#ag) { font-size: var(--ag-type-body); } }
/* The twin of the date field: a mark, its word beside it, a chevron at the right wall. */
:root body .ag-title-side > .usage-scope-toggle:not(#ag) { justify-content: flex-start; gap: var(--ag-gap-icon); font-size: var(--ag-type-reading); font-weight: var(--ag-weight); }
.usage-scope-toggle > span { flex: 1; text-align: start; }
.usage-scope-toggle[aria-expanded='true'] > svg:last-child { transform: rotate(180deg); }
</style>
