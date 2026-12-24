<template>
  <!-- A read failed while older figures are on screen: one band over them says so and reads again. With nothing on screen an
       EmptyState with `retry` takes the page instead. -->
  <div class="read-failed" role="alert">
    <p class="badge badge-danger">{{ message }}</p>
    <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('retry')"><slot>{{ t('accountInsights.common.retry') }}</slot></button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ message: string; busy?: boolean }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>

<style scoped>
:root body .read-failed:not(#ag) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-gap-set) var(--ag-gap-group); padding: var(--ag-space-03) var(--ag-pad-room); }
:root body .read-failed > .badge:not(#ag):not(#ag) { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
</style>
