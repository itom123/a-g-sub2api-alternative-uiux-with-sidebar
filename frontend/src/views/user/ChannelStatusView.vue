<template>
  <LabStatus v-if="LabStatus" />
  <ChannelStatusV1View v-else-if="isV1" />
  <ChannelStatusV2View v-else />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { isChannelMonitorV1Mode } from '@/utils/featureFlags'
import ChannelStatusV1View from './ChannelStatusV1View.vue'
import ChannelStatusV2View from './ChannelStatusV2View.vue'

const LabStatus = import.meta.env.VITE_AG_DESIGN_LAB === '1' ? defineAsyncComponent(() => import('@/features/model-instruments/lab/LabStatus.vue')) : null
const isV1 = computed(() => isChannelMonitorV1Mode())
</script>
