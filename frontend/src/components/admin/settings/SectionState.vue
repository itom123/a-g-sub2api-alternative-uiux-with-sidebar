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
:root body .section-state:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); background: var(--ag-paper); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
:root body .section-state[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .ag-form:has(> .section-state):not(#ag) { padding: 0; }
/* A line that says "loading" is no content to end: none is drawn before the button under it. */
:root body .ag-section > .ag-form-bare:has(> .section-state:last-child, > .ag-sections > .section-state:last-child) + .ag-floor:not([data-bleed]):not(#ag):not(#ag):not(#ag) { border-top: 0 !important; }
</style>
