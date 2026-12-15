<template>
  <div class="allowance">
    <template v-if="quota">
      <div class="line">
        <strong>{{ quota.unlimited ? t('harness.unlimited') : quota.limit == null ? t('harness.windowLimited') : money(quota.limit, locale) }}</strong>
        <button class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('edit', employee)">{{ t('harness.limits') }}</button>
      </div>
      <p>{{ t('harness.used') }} {{ money(quota.used, locale) }}
        <span v-if="quota.remaining != null"> · {{ t('harness.remaining') }} {{ money(quota.remaining, locale) }}</span>
      </p>
      <div v-if="percent !== null" class="ag-usage-meter" :data-tone="percent >= 90 ? 'crit' : percent >= 75 ? 'warn' : 'good'"
           role="meter" :aria-label="t('harness.totalLimit')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
        <span :style="{ width: percent + '%' }"></span>
      </div>
      <p v-for="w in quota.windows" :key="w.name" class="line">
        <span>{{ t('harness.windows.' + w.name) }}</span>
        <span>{{ money(w.used, locale) }} / {{ money(w.limit, locale) }}</span>
      </p>
    </template>
    <p v-else role="status">{{ t('harness.quotaUnknown') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { reviewedLimits, type HarnessEmployee } from '@/api/harness'
import { money } from './workspace'

const props = defineProps<{ employee: HarnessEmployee; busy: boolean }>()
const emit = defineEmits<{ edit: [employee: HarnessEmployee] }>()
const { t, locale } = useI18n()
const quota = computed(() => reviewedLimits(props.employee) ? props.employee.quota : undefined)
const percent = computed(() => {
  const q = quota.value
  if (!q?.limit || !Number.isFinite(q.used)) return null
  return Math.min(100, Math.max(0, Math.round(q.used / q.limit * 100)))
})
</script>

<style scoped>
.line { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-g-9); flex-wrap: wrap; }
.allowance p { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.allowance .ag-usage-meter { margin-block: var(--ag-g-5); }
@media (max-width: 639px) {
  .allowance p { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
</style>
