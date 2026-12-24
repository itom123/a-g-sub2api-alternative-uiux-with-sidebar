<template>
  <span
    :class="['ag-spinner inline-flex shrink-0 align-middle', colors[color]]"
    :data-size="size"
    role="status"
    :aria-label="t('common.loading')"
  >
    <Icon name="loading" :size="size" class="animate-spin" aria-hidden="true" />
    <span class="sr-only">{{ t('common.loading') }}</span>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const colors = {
  primary: 'text-primary-500',
  secondary: 'text-gray-500 dark:text-dark-400',
  white: 'text-white',
  gray: 'text-gray-400 dark:text-dark-500'
}

withDefaults(defineProps<{
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl'
  color?: 'primary' | 'secondary' | 'white' | 'gray'
}>(), {
  size: 'xl',
  color: 'primary'
})
</script>

<style scoped>
/* Atlassian, Spinner: small 16px in a control, medium 24px (the default), large 48px for a page or a part of one; one turn
   in 0.86s. */
.ag-spinner > .ag-icon { width: var(--ag-space-05); height: var(--ag-space-05); animation-duration: 0.86s; }
.ag-spinner:is([data-size='lg'], [data-size='xl']) > .ag-icon { width: var(--ag-space-06); height: var(--ag-space-06); }
.ag-spinner:is([data-size='2xl'], [data-size='3xl']) > .ag-icon { width: var(--ag-space-09); height: var(--ag-space-09); }
</style>
