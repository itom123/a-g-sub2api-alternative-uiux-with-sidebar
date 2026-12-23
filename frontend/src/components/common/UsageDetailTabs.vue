<template>
  <div
    class="ag-underline-tabs usage-tabs flex items-center border-b border-gray-200 px-2 dark:border-dark-700 sm:px-4"
    role="tablist"
    :aria-label="label"
    @keydown="navigateOptions"
  >
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      :aria-selected="active === tab.key"
      :tabindex="active === tab.key ? 0 : -1"
      data-testid="usage-detail-tab"
      class="-mb-px inline-flex items-center justify-center gap-1.5 border-b-2 px-3 py-3 text-sm font-medium transition-colors sm:px-4"
      :class="active === tab.key
        ? 'border-primary-500 text-primary-600 dark:text-primary-400'
        : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-400 dark:hover:border-dark-500 dark:hover:text-gray-200'"
      @click="emit('change', tab.key)"
    >
      <Icon :name="tab.icon" size="sm" />
      <span>{{ tab.label }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { navigateOptions } from '@/utils/optionNavigation'
import Icon from '@/components/icons/Icon.vue'

type DetailTab = 'usage' | 'errors' | 'ranking'
const props = defineProps<{ active: DetailTab; label: string; ranking?: boolean }>()
const emit = defineEmits<{ (event: 'change', tab: DetailTab): void }>()
const { t } = useI18n()

const tabs = computed(() => [
  { key: 'usage', label: t('usage.tabs.usage'), icon: 'document' },
  { key: 'errors', label: t('usage.tabs.errors'), icon: 'exclamationTriangle' },
  ...(props.ranking ? [{ key: 'ranking', label: t('usage.tabs.ranking'), icon: 'chartBar' } as const] : []),
] as const)
</script>

<style scoped>
.usage-tabs { container-type: inline-size; align-items: stretch; }
.usage-tabs button { min-width: 0; white-space: normal; text-wrap: balance; }
.usage-tabs svg { flex: none; }
@container (max-width: 29rem) {
  .usage-tabs button { flex: 1 1 0; flex-direction: column; padding-inline: var(--ag-g-4); }
  .usage-tabs span { overflow-wrap: anywhere; }
}
</style>
