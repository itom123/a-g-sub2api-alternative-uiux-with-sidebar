<template>
  <!-- The tick that says a setting is written to every chosen account. It stands before the name of a field, or alone in the left quarter of a title
       card, where the name is read out but not written twice. -->
  <label :id="`bulk-edit-${name}-label`" :for="`bulk-edit-${name}-enabled`" :class="quarter ? 'ag-title-check' : 'input-label bulk-check'">
    <input
      :id="`bulk-edit-${name}-enabled`"
      v-model="on"
      type="checkbox"
      :aria-controls="controls"
      :data-testid="`bulk-edit-${name}-enabled`"
    />
    <span :class="{ 'sr-only': quarter }">{{ label }}</span>
  </label>
</template>

<script setup lang="ts">
defineProps<{ name: string; label: string; controls?: string; quarter?: boolean }>()
const on = defineModel<boolean>({ required: true })
</script>

<style scoped>
:root body .bulk-check:not(#ag) { display: flex; align-items: center; gap: var(--ag-space-03); }
</style>
