<template>
  <!-- One reading on the axis: how far, how many, how long. Its floor is the way out. -->
  <BaseDialog :show="show" :title="t('usage.exporting')" width="narrow" @close="emit('cancel')">
    <div class="usage-export">
      <p class="usage-export-figure" aria-hidden="true">{{ percent }}%</p>
      <div
        class="ag-meter"
        role="progressbar"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`${t('usage.exportingProgress')}: ${percent}%`"
      >
        <span class="ag-meter-track"><span class="ag-meter-fill" :style="{ width: `${percent}%` }" /></span>
      </div>
      <p>{{ t('usage.exportedCount', { current: current.toLocaleString(), total: total.toLocaleString() }) }}</p>
      <p v-if="estimatedTime" aria-live="polite" aria-atomic="true">{{ t('usage.estimatedTime', { time: estimatedTime }) }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('cancel')">{{ t('usage.cancelExport') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'

const props = defineProps<{ show: boolean; progress: number; current: number; total: number; estimatedTime: string }>()
const emit = defineEmits<{ cancel: [] }>()
const { t } = useI18n()
const percent = computed(() => Math.min(100, Math.max(0, Math.round(Number.isFinite(props.progress) ? props.progress : 0))))
</script>

<style scoped>
.usage-export { display: grid; gap: var(--ag-space-03); text-align: center; }
:root body .usage-export > p:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; }
:root body .usage-export > .usage-export-figure:not(#ag) { font-size: var(--ag-type-figure); font-weight: 600; line-height: var(--ag-lead-figure); }
.usage-export > .ag-meter { margin-block: var(--ag-space-03); }
.usage-export .ag-meter-track { display: block; }
</style>
