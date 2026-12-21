<template>
  <section class="glaud-block">
    <div class="glaud-line">
      <h2>{{ t('glaud.health') }}</h2>
      <button class="btn btn-secondary" :disabled="loading" @click="check">{{ t('glaud.checkHealth') }}</button>
    </div>
    <p v-if="loading" role="status">{{ t('glaud.loading') }}</p>
    <p v-if="error" role="alert">{{ t('glaud.checkFailed') }}</p>
    <template v-if="health">
      <p role="status">{{ t(!health.worker_configured ? 'glaud.workerUnconfigured' : health.worker_reachable ? 'glaud.workerReachable' : 'glaud.workerUnreachable') }}</p>
      <p v-if="checkedAt">{{ t('glaud.lastChecked', {date: date(checkedAt)}) }}</p>
      <dl class="glaud-facts">
        <div><dt>{{ t('glaud.engine') }}</dt><dd>{{ t(health.worker_reachable && health.engine_running === true ? 'glaud.running' : health.worker_reachable && health.engine_running === false ? 'glaud.stopped' : 'glaud.unknownHealth') }}</dd></div>
        <div><dt>{{ t('glaud.lastCleanup') }}</dt><dd>{{ health.last_cleanup_at ? date(health.last_cleanup_at) : t('glaud.unknownHealth') }}</dd></div>
        <div><dt>{{ t('glaud.lastInventory') }}</dt><dd>{{ health.last_reconciled_at ? date(health.last_reconciled_at) : t('glaud.noInventory') }}</dd></div>
        <div><dt>{{ t('glaud.pendingPurges') }}</dt><dd>{{ health.pending_purges }}</dd></div>
      </dl>
      <p v-if="health.worker_reachable && health.usage">{{ t('glaud.workerUsage', { used: bytes(health.usage.used_bytes), reserved: bytes(health.usage.reserved_bytes), count: health.usage.recordings }) }}</p>
      <details v-if="health.worker_reachable && health.limits">
        <summary>{{ t('glaud.workerLimits') }}</summary>
        <dl class="glaud-facts"><div v-for="row in limits" :key="row.key"><dt>{{ t('glaud.' + row.key) }}</dt><dd>{{ row.value }}</dd></div></dl>
      </details>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, isAccessDenied, type GlaudHealth } from '@/api/glaud'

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
  return value.toLocaleString(locale.value, {maximumFractionDigits: 2}) + ' ' + units[unit]
}
function date(value: string) { return new Date(value).toLocaleString(locale.value) }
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
  health.value = undefined
  try {
    const result = await glaudAPI.health(abort.signal)
    if (!abort.signal.aborted) { health.value = result; checkedAt.value = new Date().toISOString() }
  } catch (e) {
    if (abort.signal.aborted) return
    if (isAccessDenied(e)) emit('denied', e)
    else error.value = true
  } finally { loading.value = false }
}
onMounted(check)
onBeforeUnmount(() => abort.abort())
</script>
