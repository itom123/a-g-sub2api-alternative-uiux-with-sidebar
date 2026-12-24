<template>
  <div class="masked-key">
    <code>{{ maskApiKey(value) }}</code>
    <button
      type="button"
      class="ag-row-action"
      :aria-label="`${action} · ${name}`"
      :title="action"
      @click="$emit('copy')"
    >
      <Icon :name="copied ? 'check' : 'clipboard'" size="sm" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { maskApiKey } from '@/utils/maskApiKey'

const props = defineProps<{ value: string; name: string; copied: boolean }>()
defineEmits<{ copy: [] }>()
const { t } = useI18n()
const action = computed(() => t(props.copied ? 'keys.copied' : 'keys.copyToClipboard'))
</script>

<style scoped>
.masked-key { display: flex; align-items: center; gap: 4px; height: 24px; }
.masked-key > .ag-row-action { flex: none; margin-block: -4px; }
:root body .masked-key > code:not(#ag):not(#ag) { padding: 0; background: transparent !important; font-size: var(--ag-type-caption); font-weight: 400; line-height: 24px; white-space: nowrap; }
</style>
