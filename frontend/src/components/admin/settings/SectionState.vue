<template>
  <!-- In the place of the fields while they are read, and after that failed: one line on the axis, one row high. -->
  <p class="ag-wide section-state" :role="lost ? 'alert' : 'status'" :data-tone="lost ? 'crit' : undefined">{{ lost ? t('admin.settings.failedToLoad') : t('common.loading') }}</p>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ lost?: boolean }>()
const { t } = useI18n()
</script>

<style>
:root body .section-state:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 8px calc(var(--ag-u) * 1.5); background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
:root body .section-state[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .ag-form:has(> .section-state):not(#ag) { padding: 0; }
</style>
