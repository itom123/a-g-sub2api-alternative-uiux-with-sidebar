<template>
  <div class="flex items-center gap-1">
    <code class="code whitespace-nowrap text-xs">{{ maskApiKey(value) }}</code>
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
