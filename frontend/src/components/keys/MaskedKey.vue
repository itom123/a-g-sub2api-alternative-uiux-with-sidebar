<template>
  <div class="masked-key">
    <code>{{ maskApiKey(value) }}</code>
    <button
      type="button"
      class="ag-row-action"
      :disabled="refreshing"
      :aria-busy="refreshing || undefined"
      :aria-label="`${action} · ${name}`"
      :title="action"
      @click="$emit('copy')"
    >
      <Icon v-if="refreshing" name="refresh" size="sm" class="animate-spin" />
      <Icon v-else :name="copied ? 'check' : 'copy'" size="sm" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { maskApiKey } from '@/utils/maskApiKey'

const props = defineProps<{ value: string; name: string; copied: boolean; refreshing?: boolean }>()
defineEmits<{ copy: [] }>()
const { t } = useI18n()
const action = computed(() => t(props.refreshing ? 'keys.refreshKey' : props.copied ? 'keys.copied' : 'keys.copyToClipboard'))
</script>

<style scoped>
/* The 32px button keeps 8px around its 16px mark: that is the space between the word and the mark. */
.masked-key { display: flex; align-items: center; height: var(--ag-size-xs); }
.masked-key > .ag-row-action { flex: none; margin-block: calc(var(--ag-space-02) * -1); }
/* A finger needs 40px; the row keeps its 24px. */
@media (max-width: 767px) { :root body .masked-key > .ag-row-action:not(#ag):not(#ag) { width: var(--ag-control); height: var(--ag-control); margin-block: calc(var(--ag-space-03) * -1); } }
:root body .masked-key > code:not(#ag):not(#ag) { padding: 0; background: transparent !important; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); white-space: nowrap; }
</style>
