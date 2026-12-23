<template>
  <button
    type="button"
    class="ag-choice"
    :role="radio ? 'radio' : undefined"
    :aria-checked="radio ? selected : undefined"
    :aria-pressed="radio ? undefined : selected"
    :tabindex="radio ? (selected ? 0 : -1) : undefined"
  >
    <PlatformIcon v-if="platform" :platform="platform" size="lg" aria-hidden="true" />
    <Icon v-else-if="icon" :name="icon" aria-hidden="true" />
    <span class="ag-choice-copy">
      <span class="ag-choice-label">{{ label }}</span>
      <span v-if="detail" class="ag-choice-detail">{{ detail }}</span>
      <slot />
    </span>
  </button>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import type { GroupPlatform } from '@/types'
import PlatformIcon from './PlatformIcon.vue'

defineProps<{
  selected: boolean
  radio?: boolean
  label: string
  detail?: string
  platform?: GroupPlatform
  icon?: IconName
}>()
</script>
