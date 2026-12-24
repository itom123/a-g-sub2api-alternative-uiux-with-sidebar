<template>
  <!-- What the whole page is about, above the figures it governs (owner, 7 December: the range "sat under the totals"): its
       dates on the axis, the period at their left, the conditions at their right. The conditions open in equal rooms under
       the card and stay open while any of them narrows the page. -->
  <section class="ag-rooms usage-filter-form" style="--ag-rooms: 1">
    <header class="ag-title-card" data-testid="usage-range">
      <div class="ag-title-side">
        <DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" class="ag-fill" named @change="emit('change', $event)" />
      </div>
      <h2>{{ startDate === endDate ? startDate : `${startDate} – ${endDate}` }}</h2>
      <div class="ag-title-side">
        <button type="button" class="btn usage-scope-toggle" :aria-expanded="open" :aria-controls="panelId" data-testid="phone-filters-toggle" @click="open = !open">
          <Icon name="filter" size="sm" aria-hidden="true" />
          <span>{{ t('common.filtersToggle') }}<span v-if="active > 0" class="ag-phone-filters-count">&nbsp;{{ active }}</span></span>
          <Icon name="chevronDown" size="sm" aria-hidden="true" />
        </button>
      </div>
    </header>
    <div v-show="open" :id="panelId"><slot /></div>
  </section>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue'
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
</script>

<style scoped>
/* Two dates in full keep to one line on a narrow phone. */
@media (max-width: 389px) { :root body .usage-filter-form > .ag-title-card > h2:not(#ag):not(#ag) { font-size: var(--ag-type-body); } }
/* The twin of the date room: a mark at the left wall, the word on the centre, a chevron at the right wall. */
:root body .ag-title-side > .usage-scope-toggle:not(#ag) { position: relative; padding: 0 40px; font-size: var(--ag-type-caption); font-weight: 500; }
:root body .usage-scope-toggle > svg:not(#ag) { position: absolute; top: 50%; left: 12px; margin: 0; transform: translateY(-50%); }
:root body .usage-scope-toggle > svg:last-child:not(#ag) { right: 12px; left: auto; }
:root body .usage-scope-toggle[aria-expanded='true'] > svg:last-child:not(#ag) { transform: translateY(-50%) rotate(180deg); }
:root body .usage-scope-toggle:is(:hover, :focus-visible, [aria-expanded='true']):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
</style>
