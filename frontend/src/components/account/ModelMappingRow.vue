<template>
  <div class="ag-model-mapping">
    <div class="ag-mapping-grid">
      <input
        v-model="from"
        type="text"
        class="input min-w-0 font-mono text-xs"
        :aria-label="t('admin.accounts.mappingFromAria', { index: index + 1 })"
        :class="{ 'border-red-500 dark:border-red-500': invalidSource }"
        :aria-invalid="invalidSource || undefined"
        :placeholder="t(shortLabels ? 'admin.accounts.fromModel' : 'admin.accounts.requestModel')"
      />
      <Icon name="arrowRight" size="sm" aria-hidden="true" class="ag-mapping-direction" />
      <input
        v-model="to"
        type="text"
        class="input min-w-0 font-mono text-xs"
        :aria-label="t('admin.accounts.mappingTargetAria', { index: index + 1 })"
        :class="{ 'border-red-500 dark:border-red-500': invalidTarget }"
        :aria-invalid="invalidTarget || undefined"
        :placeholder="t(shortLabels ? 'admin.accounts.toModel' : 'admin.accounts.actualModel')"
      />
      <button
        type="button"
        class="btn btn-secondary ag-mapping-remove text-gray-500 dark:text-gray-400"
        :aria-label="t('admin.accounts.removeMappingAria', { index: index + 1 })"
        @click="$emit('remove')"
      >
        <Icon name="trash" size="sm" aria-hidden="true" />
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
