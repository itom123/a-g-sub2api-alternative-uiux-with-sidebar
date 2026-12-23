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
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  align-items: end;
  gap: var(--ag-g-12);
}
.usage-fields > :slotted(*) { min-width: 0; }
.usage-filter-actions {
  display: flex;
  align-items: center;
  justify-content: end;
  flex-wrap: wrap;
  gap: var(--ag-g-12);
}
/* Keep 10 fields in two equal rows. Smaller sets can use a single wide row. */
@container (min-width: 68rem) {
  .usage-fields:has(> :nth-child(10)) { grid-template-columns: repeat(5, minmax(0, 1fr)); }
}
@container (min-width: 54.25rem) and (max-width: 95.49rem) {
  .usage-fields:has(> :nth-child(7):last-child) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container (min-width: 54.25rem) and (max-width: 109.24rem) {
  .usage-fields:has(> :nth-child(8):last-child) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@container (max-width: 25rem) {
  .usage-filter-actions { gap: 8px; }
}
</style>
