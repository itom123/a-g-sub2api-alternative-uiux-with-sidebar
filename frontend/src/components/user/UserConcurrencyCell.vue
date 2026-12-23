<template>
  <CapacityReading kind="concurrency" :current="current" :max="max" />
</template>

<script setup lang="ts">
import CapacityReading from '@/components/common/CapacityReading.vue'

defineProps<{ current: number; max: number }>()
</script>
