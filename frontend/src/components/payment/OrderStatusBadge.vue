<template>
  <span class="badge" :class="statusBadgeClass(status)">{{ t(`payment.status.${status.toLowerCase()}`, status) }}</span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { OrderStatus } from '@/types/payment'
import { statusBadgeClass } from './orderUtils'

defineProps<{ status: OrderStatus }>()
const { t } = useI18n()
</script>

<style scoped>
/* A state too long for its column takes a second line under its first word, so the mark stays beside the words. */
.badge { text-align: start; }
</style>
