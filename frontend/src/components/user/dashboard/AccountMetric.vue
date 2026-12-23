<template>
  <dl
    class="account-metric"
    :class="tile ? 'card account-metric-tile' : 'account-metric-plain'"
    :data-wide="value.length >= 15 || undefined"
  >
    <dt class="account-metric-label">{{ label }}</dt>
    <dd
      class="account-metric-value"
      :title="description"
      :aria-label="description"
      :style="{ '--ag-digits': Math.max(value.length, 1) }"
    >
      <GlitchValue :value="value" />
    </dd>
    <dd v-if="support || tile" :class="contextOnly ? 'sr-only' : 'account-metric-support'">{{ support }}</dd>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import GlitchValue from '@/components/common/GlitchValue.vue'

const props = defineProps<{
  label: string
  value: string
  exact?: string
  support?: string
  tile?: boolean
  contextOnly?: boolean
}>()
const description = computed(() => props.exact ? `${props.label}: ${props.exact}` : undefined)
</script>
