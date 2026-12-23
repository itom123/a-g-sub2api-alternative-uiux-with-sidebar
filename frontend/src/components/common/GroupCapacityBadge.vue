<template>
  <div class="flex min-w-0 flex-col gap-1">
    <CapacityReading kind="concurrency" :current="concurrencyUsed" :max="concurrencyMax" />
    <CapacityReading v-if="sessionsMax > 0" kind="sessions" :current="sessionsUsed" :max="sessionsMax" />
    <CapacityReading v-if="rpmMax > 0" kind="rpm" :current="rpmUsed" :max="rpmMax" />
  </div>
</template>

<script setup lang="ts">
import CapacityReading from './CapacityReading.vue'

interface Props {
  concurrencyUsed: number
  concurrencyMax: number
  sessionsUsed: number
  sessionsMax: number
  rpmUsed: number
  rpmMax: number
}

withDefaults(defineProps<Props>(), {
  concurrencyUsed: 0,
  concurrencyMax: 0,
  sessionsUsed: 0,
  sessionsMax: 0,
  rpmUsed: 0,
  rpmMax: 0
})
</script>
