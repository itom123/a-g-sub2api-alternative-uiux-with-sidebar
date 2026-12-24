<template>
  <!-- One mapping: the model asked for, the arrow on the axis, the model sent, as free fields 8px apart. Its number at the left answers the
       cross at the right. -->
  <div class="ag-model-mapping">
    <div class="ag-tool-room mapping-rooms">
      <span class="mapping-mark" aria-hidden="true">{{ index + 1 }}</span>
      <input
        v-model="from"
        type="text"
        class="input"
        :title="from || undefined"
        :aria-label="t('admin.accounts.mappingFromAria', { index: index + 1 })"
        :aria-invalid="invalidSource || undefined"
        :placeholder="t(shortLabels ? 'admin.accounts.fromModel' : 'admin.accounts.requestModel')"
      />
      <span class="mapping-mark mapping-arrow" aria-hidden="true"><Icon name="arrowRight" size="sm" /></span>
      <input
        v-model="to"
        type="text"
        class="input"
        :title="to || undefined"
        :aria-label="t('admin.accounts.mappingTargetAria', { index: index + 1 })"
        :aria-invalid="invalidTarget || undefined"
        :placeholder="t(shortLabels ? 'admin.accounts.toModel' : 'admin.accounts.actualModel')"
      />
      <button
        type="button"
        class="btn btn-secondary"
        :aria-label="t('admin.accounts.removeMappingAria', { index: index + 1 })"
        @click="$emit('remove')"
      >
        <Icon name="x" size="sm" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const from = defineModel<string>('from', { required: true })
const to = defineModel<string>('to', { required: true })
defineProps<{
  index: number
  shortLabels?: boolean
  invalidSource?: boolean
  invalidTarget?: boolean
}>()
defineEmits<{ remove: [] }>()
</script>

<style scoped>
.ag-model-mapping { container: ag-map / inline-size; }
:root body .mapping-rooms.ag-tool-room:not(#ag) { grid-template-columns: var(--ag-control) minmax(0, 1fr) var(--ag-space-06) minmax(0, 1fr) var(--ag-control); }
.mapping-mark { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
:root body .mapping-rooms > .input:not(#ag):not(#ag) { text-overflow: ellipsis; }
/* Narrow: the target under the source. The number over an arrow that points down answers the tall cross. */
@container ag-map (max-width: 30rem) {
  :root body .mapping-rooms.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: var(--ag-control) minmax(0, 1fr) var(--ag-control); }
  :root body .mapping-rooms > .btn:not(#ag):not(#ag) { grid-area: 1 / 3 / 3 / 4 !important; height: 100% !important; }
  :root body .mapping-rooms > .mapping-mark:not(#ag):not(#ag) { grid-area: 1 / 1 / 3 / 2 !important; align-items: start; padding-top: var(--ag-space-04); }
  :root body .mapping-rooms > .mapping-arrow:not(#ag):not(#ag) { align-items: end; padding: 0 0 var(--ag-space-04); }
  .mapping-arrow > :deep(svg) { transform: rotate(90deg); }
}
</style>
