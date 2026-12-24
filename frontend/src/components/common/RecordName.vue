<template>
  <span v-if="!long" class="ag-record-name">{{ name }}</span>
  <details v-else class="ag-record-name">
    <summary :title="name">
      <span>{{ name }}</span>
      <Icon name="chevronDown" size="compact" />
    </summary>
  </details>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ name: string }>()
// Two monospace cells per wide character. Keep ordinary names free of extra controls.
const long = computed(() => (props.name || '').replace(/[\u0100-\u{10ffff}]/gu, 'xx').length > 32)
</script>

<style scoped>
.ag-record-name {
  display: block;
  max-width: min(100%, 24ch);
  min-width: 0;
  font-weight: 400;
  white-space: normal;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
td .ag-record-name { max-width: 24ch; }
.ag-account-name .ag-record-name, .ag-key-name .ag-record-name { max-width: 100%; }
summary { display: flex; align-items: center; gap: var(--ag-space-02); min-height: var(--ag-space-07); cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:is(:hover, :focus-visible) > span { text-decoration: underline; text-underline-offset: 3px; }
summary > span { min-width: 0; }
summary > svg { flex: none; }
details:not([open]) summary > span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
details[open] summary > svg { transform: rotate(180deg); }
</style>
