<template>
  <!-- One switch of a record: the list's head names it on a wide frame, its own word does on a narrow one. -->
  <div class="record-switch">
    <span class="record-switch-name" aria-hidden="true">{{ label }}</span>
    <Toggle :model-value="checked" :aria-label="label" compact @update:model-value="emit('toggle')" />
  </div>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
defineProps<{ label: string; checked: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>
