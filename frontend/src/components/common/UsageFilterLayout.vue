<template>
  <div class="usage-filter-form">
    <PhoneFilterDisclosure persistent :disabled="alwaysVisible" :active-count="activeCount">
      <div class="usage-fields"><slot /></div>
    </PhoneFilterDisclosure>
    <div v-if="$slots.actions" class="usage-filter-actions"><slot name="actions" /></div>
  </div>
</template>

<script setup lang="ts">
import PhoneFilterDisclosure from './PhoneFilterDisclosure.vue'

defineProps<{ activeCount: number; alwaysVisible?: boolean }>()
</script>

<style scoped>
.usage-filter-form {
  container-type: inline-size;
  display: grid;
  gap: var(--ag-g-12);
}
.usage-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12.5rem), 1fr));
  align-items: end;
  gap: 0.75rem;
}
.usage-fields > :slotted(*) { min-width: 0; }
.usage-filter-actions {
  display: flex;
  align-items: center;
  justify-content: end;
  flex-wrap: wrap;
  gap: var(--ag-g-12);
}
/* A track needs 12.5 rem plus a 0.75 rem gap. Give spare tracks to long
   search terms. Keep the reading order and tab order the same. */
@container (min-width: 65.5rem) {
  .usage-fields:has(> :nth-child(10)) { grid-template-columns: repeat(5, minmax(0, 1fr)); }
}
@container (39rem <= width < 52.25rem) {
  .usage-fields:has(> :nth-child(10)) > :slotted(:is(:first-child, :nth-child(4))),
  .usage-fields:has(> :nth-child(8):last-child) > :slotted(:first-child),
  .usage-fields:has(> :nth-child(7):last-child) > :slotted(:nth-child(3)) { grid-column: span 2; }
}
@container (52.25rem <= width < 65.5rem) {
  .usage-fields:has(> :nth-child(10)) > :slotted(:nth-child(-n + 2)) { grid-column: span 2; }
}
@container (25.75rem <= width < 92rem) {
  .usage-fields:has(> :nth-child(7):last-child) > :slotted(:first-child) { grid-column: span 2; }
}
@container (52.25rem <= width < 92rem) {
  .usage-fields:has(> :nth-child(7):last-child) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container (52.25rem <= width < 105.25rem) {
  .usage-fields:has(> :nth-child(8):last-child) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container (max-width: 25rem) {
  .usage-filter-actions { gap: 8px; }
}
</style>
