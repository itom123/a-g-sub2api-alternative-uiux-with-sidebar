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
