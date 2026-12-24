<template>
  <div class="ag-reading-grid">
    <dl :class="{ 'three-columns': columns === 3, 'with-details': details, 'long-numbers': longNumbers }">
      <div v-for="item in items" :key="item.key ?? item.label" :data-testid="item.testId" class="reading-cell">
        <dt>{{ item.label }}</dt>
        <dd>
          <strong
            :class="[item.valueClass, { 'ag-reading-number': isNumber(item.value) }]"
            :style="{ '--ag-digits': Math.max(1, String(item.value).length) }"
          >{{ item.value }}</strong>
          <span v-if="item.badge && item.badge !== item.value" :class="item.badgeClass">{{ item.badge }}</span>
          <span v-if="item.meta">{{ item.meta }}</span>
        </dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Reading {
  key?: string
  testId?: string
  label: string
  value: string | number
  valueClass?: string
  meta?: string
  badge?: string
  badgeClass?: string
}

const props = defineProps<{
  items: Reading[]
  columns?: 3 | 4
  details?: boolean
}>()

// Reserve at least 11rem for readings with more than 15 characters.
const longNumbers = computed(() => props.items.some(({ value }) => isNumber(value) && String(value).length > 15))

// Scale a single number with its unit. Let descriptive values wrap at word boundaries.
function isNumber(value: string | number) {
  return typeof value === 'number' || /^[-+¥$]?[\d,.]+(?:%| ms)?$/.test(value)
}
</script>

<style scoped>
.ag-reading-grid { container-type: inline-size; }
dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ag-space-05);
}
.reading-cell {
  min-width: 0;
  padding-block-start: var(--ag-space-03);
  border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent);
}
dt, dd span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
dd { container-type: inline-size; margin: 0; }
dd > * { display: block; }
.reading-cell dd { overflow-wrap: anywhere; }
strong {
  --size: var(--ag-type-body);
  font-size: var(--size);
  font-weight: 600;
  line-height: var(--ag-lead-body);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.with-details strong { --size: var(--ag-type-title); margin-block: var(--ag-space-02); }
strong.ag-reading-number {
  font-size: clamp(var(--ag-type-caption), 160cqi / var(--ag-digits), var(--size));
  white-space: nowrap;
}
@container (max-width: 23rem) {
  dl.long-numbers { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 16rem) {
  dl { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 27.999rem) {
  .three-columns > .reading-cell:last-child:nth-child(odd) { grid-column: 1 / -1; }
}
@container (min-width: 28rem) {
  dl.three-columns:not(.long-numbers) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 40rem) {
  dl:not(.three-columns):not(.long-numbers) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container (min-width: 35rem) {
  dl.three-columns.long-numbers { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 47rem) {
  dl.long-numbers:not(.three-columns) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
