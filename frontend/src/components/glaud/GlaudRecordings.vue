<template>
  <!-- Send, choose, read. The upload is a set of its own over the library's frame; the library is the list and the reader
       as twins, the room they take under them, and what is preferred. On a phone the reader takes the list's place. -->
  <div class="ag-part" :class="{ 'has-selection': !!selected }">
    <GlaudUpload class="glaud-upload-panel" :notice="notice" :problem="jobs ? error : ''" @queued="queued" @denied="emit('denied')" />

    <div>
      <div class="ag-sections">
        <div class="ag-rooms" :class="{ 'glaud-bench': jobs?.length }" data-stack :style="{ '--ag-rooms': jobs?.length ? 2 : 1 }">
          <section class="ag-section glaud-library-pane" aria-labelledby="glaud-recordings">
            <TitleCard :title="t('glaud.recordings')" title-id="glaud-recordings" :level="2" plain>
              <template #right><RefreshButton size="md" :loading="loading" :disabled="loading" :label="t('glaud.refresh')" @refresh="refresh" /></template>
            </TitleCard>
            <div v-if="jobs?.length" class="ag-sections">
              <div class="ag-tool-room"><input v-model="query" type="search" class="input" :aria-label="t('glaud.searchRecordings')" :placeholder="t('glaud.searchRecordings')" /></div>
            </div>
            <div class="glaud-list">
              <ul v-if="filteredJobs.length" class="glaud-record-list">
                <li v-for="job in filteredJobs" :key="job.job_id">
                  <button type="button" class="glaud-record" :aria-pressed="selected === job.job_id" @click="select(job.job_id)">
                    <strong :title="job.name || undefined">{{ job.name || t('glaud.untitled') }}</strong>
                    <span class="badge" :class="marks[job.status]">{{ t('glaud.jobStates.' + job.status) }}</span>
                    <time :datetime="job.created_at">{{ formatDateTimeToMinute(job.created_at, locale) }}</time>
                  </button>
                </li>
              </ul>
              <EmptyState v-else-if="error && !jobs" role="alert" :title="error">
                <template #action><button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('glaud.retry') }}</button></template>
              </EmptyState>
              <EmptyState v-else-if="jobs" :title="t(jobs.length ? 'glaud.noRecordingMatches' : 'glaud.noRecordings')" />
              <!-- Records on their way: pale lines where each will stand. -->
              <div v-else role="status">
                <span class="sr-only">{{ t('glaud.loading') }}</span>
                <div v-for="row in 3" :key="row" class="glaud-record-waiting" aria-hidden="true"><span class="ag-waiting" style="--ag-wait: 56%"></span><span class="ag-waiting" style="--ag-wait: 32%"></span></div>
              </div>
            </div>
          </section>
          <template v-if="jobs?.length">
            <GlaudTranscript v-if="selected" :key="selected" :id="selected" :preferences="preferences" @denied="emit('denied')" @removed="removed" @close="selected = ''" />
            <p v-else class="ag-room-state glaud-reader-placeholder">{{ t('glaud.selectRecording') }}</p>
          </template>
        </div>

        <dl class="ag-rooms ag-figures glaud-figures" data-pair>
          <div v-for="item in figures" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd :data-tone="item.tone">
              <span><i v-if="item.tone === 'warn' || item.tone === 'crit'" class="badge" :class="item.tone === 'crit' ? 'badge-danger' : 'badge-warning'" aria-hidden="true"></i>{{ item.value }}</span>
              <div v-if="item.percent !== undefined" class="ag-usage-meter" :data-tone="item.tone" role="meter" :aria-label="item.label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(item.percent)" :aria-valuetext="item.value"><span :style="{ width: item.percent + '%' }"></span></div>
              <div v-else-if="!error" class="ag-waiting" aria-hidden="true"></div>
            </dd>
          </div>
        </dl>
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences, type Recording, type Storage } from '@/api/glaud'
import { formatDateTimeToMinute } from '@/utils/format'
import GlaudTranscript from './GlaudTranscript.vue'
import GlaudUpload from './GlaudUpload.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import TitleCard from '@/components/common/TitleCard.vue'

defineProps<{preferences: Preferences}>()
const emit = defineEmits<{denied: []}>()
const { t, locale } = useI18n({useScope: 'parent'})
const jobs = ref<Recording[]>()
const storage = ref<Storage>()
const selected = ref('')
const query = ref('')
const filteredJobs = computed(() => (jobs.value || []).filter(job => (job.name || t('glaud.untitled')).toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
const marks: Record<Recording['status'], string> = { queued: 'badge-gray', decoding: 'badge-gray', transcribing: 'badge-gray', analyzing: 'badge-gray', done: 'badge-success', failed: 'badge-danger' }
// How much of the member's own room is taken.
const figures = computed(() => {
  const s = storage.value
  const share = (used: number, limit: number) => {
    const percent = limit > 0 ? Math.min(100, Math.max(0, used / limit * 100)) : 100
    return { percent, tone: percent >= 90 ? 'crit' : percent >= 75 ? 'warn' : 'good' }
  }
  return [
    { label: t('glaud.savedCount'), ...(s ? { value: `${s.recordings} / ${s.recording_limit}`, ...share(s.recordings, s.recording_limit) } : { value: '—', percent: undefined, tone: undefined }) },
    { label: t('glaud.storageUsed'), ...(s ? { value: `${(s.used_bytes / 2 ** 30).toFixed(2)} / ${s.limit_bytes / 2 ** 30} GiB`, ...share(s.used_bytes, s.limit_bytes) } : { value: '—', percent: undefined, tone: undefined }) }
  ]
})
const loading = ref(false)
const error = ref('')
const notice = ref('')
const abort = new AbortController()
let revision = 0
let timer: ReturnType<typeof setInterval>

async function refresh() {
  const version = ++revision
  loading.value = true
  try {
    const [list, usage] = await Promise.all([glaudAPI.recordings(abort.signal), glaudAPI.storage(abort.signal)])
    if (version !== revision || abort.signal.aborted) return
    jobs.value = list
    storage.value = usage
    if (selected.value && !list.some(job => job.job_id === selected.value)) selected.value = ''
    error.value = ''
  } catch (e) {
    if (version !== revision || abort.signal.aborted) return
    if (isAccessDenied(e)) { emit('denied'); return }
    error.value = httpFailure(e).message || t('glaud.loadError')
  } finally { if (version === revision) loading.value = false }
}
function select(id: string) {
  selected.value = id
  notice.value = ''
}
async function queued(id: string) {
  notice.value = t('glaud.queuedNotice')
  await refresh()
  selected.value = id
  if (jobs.value?.some(job => job.job_id === id && ['done', 'failed'].includes(job.status))) notice.value = ''
}
async function removed() {
  selected.value = ''
  notice.value = t('glaud.deleted')
  await refresh()
}
onMounted(() => {
  void refresh()
  timer = setInterval(() => { if (!document.hidden && !loading.value) void refresh() }, 7000)
})
onBeforeUnmount(() => { abort.abort(); clearInterval(timer) })
</script>
