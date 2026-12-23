<template>
  <span
    :class="['inline-flex shrink-0 align-middle', colors[color]]"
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
