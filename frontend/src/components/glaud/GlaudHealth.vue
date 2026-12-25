<template>
  <!-- The service behind the page: can it be reached, four figures, what it may hold. -->
  <section class="ag-sections" :aria-label="t('glaud.health')">
    <p v-if="loading && !health" class="glaud-note" role="status">{{ t('glaud.loading') }}</p>
    <p v-else-if="error" class="glaud-note" role="alert">{{ t('glaud.checkFailed') }}</p>
    <template v-if="health">
      <div class="glaud-note" role="status">
        <span class="badge" :class="health.worker_reachable ? 'badge-success' : 'badge-danger'">{{ t(!health.worker_configured ? 'glaud.workerUnconfigured' : health.worker_reachable ? 'glaud.workerReachable' : 'glaud.workerUnreachable') }}</span>
        <time v-if="checkedAt" class="account-caption" :datetime="checkedAt" :title="t('glaud.lastChecked', { date: date(checkedAt) })">{{ date(checkedAt) }}</time>
      </div>
      <dl class="ag-rooms ag-figures glaud-health" data-pair style="--ag-rooms: 4">
        <div v-for="item in figures" :key="item.key"><dt>{{ t('glaud.' + item.key) }}</dt><dd :class="{ 'ag-figure-alert': item.bad }">{{ item.value }}</dd></div>
      </dl>
      <p v-if="health.worker_reachable && health.usage" class="glaud-note">{{ t('glaud.workerUsage', { used: bytes(health.usage.used_bytes), reserved: bytes(health.usage.reserved_bytes), count: health.usage.recordings }) }}</p>
      <details v-if="health.worker_reachable && health.limits" class="glaud-fold">
        <summary>{{ t('glaud.workerLimits') }}</summary>
        <dl class="glaud-limits"><div v-for="row in limits" :key="row.key"><dt>{{ t('glaud.' + row.key) }}</dt><dd>{{ row.value }}</dd></div></dl>
      </details>
    </template>
    <div class="ag-floor">
      <button type="button" class="btn btn-secondary" :disabled="loading" @click="check">{{ t('glaud.checkHealth') }}</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, isAccessDenied, type GlaudHealth } from '@/api/glaud'
import { formatDateTimeToMinute } from '@/utils/format'

const { t, locale } = useI18n()
const emit = defineEmits<{ denied: [unknown] }>()
const health = ref<GlaudHealth>()
const checkedAt = ref('')
const loading = ref(false)
const error = ref(false)
const abort = new AbortController()

function bytes(value: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { unit++; value /= 1024 }
  return value.toLocaleString(locale.value, {maximumFractionDigits: 2}) + '\u00a0' + units[unit]
}
function date(value: string) { return formatDateTimeToMinute(value, locale.value) }
const figures = computed(() => {
  const h = health.value
  if (!h) return []
  const engine = !h.worker_reachable || h.engine_running == null ? 'glaud.unknownHealth' : h.engine_running ? 'glaud.running' : 'glaud.stopped'
  return [
    { key: 'engine', value: t(engine), bad: h.worker_reachable && h.engine_running === false },
    { key: 'lastCleanup', value: h.last_cleanup_at ? date(h.last_cleanup_at) : t('glaud.unknownHealth') },
    { key: 'lastInventory', value: h.last_reconciled_at ? date(h.last_reconciled_at) : t('glaud.noInventory') },
    { key: 'pendingPurges', value: String(h.pending_purges) }
  ]
})
const limits = computed(() => {
  const l = health.value?.limits
  if (!l) return []
  return [
    {key:'accountLimit', value: bytes(l.user_storage_bytes)},
    {key:'globalLimit', value: bytes(l.total_storage_bytes)},
    {key:'fileLimit', value: bytes(l.max_file_bytes)},
    {key:'chunkLimit', value: bytes(l.chunk_bytes)},
    {key:'jobLimit', value: l.max_saved_jobs},
    {key:'uploadLimit', value: l.max_unfinished_uploads},
    {key:'queueLimit', value: l.max_active_jobs},
    {key:'storageHeadroom', value: bytes(l.min_free_bytes)},
    {key:'sourceDays', value: t('glaud.days', {count:l.source_days})},
    {key:'resultDays', value: t('glaud.days', {count:l.result_days})}
  ]
})
async function check() {
  if (loading.value) return
  loading.value = true
  error.value = false
  try {
    const result = await glaudAPI.health(abort.signal)
    if (!abort.signal.aborted) { health.value = result; checkedAt.value = new Date().toISOString() }
  } catch (e) {
    if (abort.signal.aborted) return
    health.value = undefined
    if (isAccessDenied(e)) emit('denied', e)
    else error.value = true
  } finally { loading.value = false }
}
onMounted(check)
onBeforeUnmount(() => abort.abort())
</script>
