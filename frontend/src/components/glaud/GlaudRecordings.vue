<template>
  <div class="glaud-library" :class="{ 'has-selection': !!selected }">
    <GlaudUpload class="glaud-upload-panel" @queued="queued" @denied="emit('denied')" />
    <div class="glaud-workbench">
      <section class="glaud-library-pane" :aria-label="t('glaud.recordings')">
        <header class="glaud-line"><h2>{{ t('glaud.recordings') }} <span class="glaud-count">{{ jobs?.length ?? 0 }}</span></h2><button class="btn btn-secondary btn-sm" :disabled="loading" @click="refresh">{{ t('glaud.refresh') }}</button></header>
        <label class="glaud-library-search"><span class="sr-only">{{ t('glaud.searchRecordings') }}</span><input v-model="query" type="search" :placeholder="t('glaud.searchRecordings')" /></label>
        <p v-if="notice" role="status">{{ notice }}</p><p v-if="error" role="alert">{{ error }}</p>
        <p v-if="!jobs && loading" class="glaud-empty">{{ t('glaud.loading') }}</p>
        <div v-if="jobs && !jobs.length" class="glaud-empty"><Icon name="waveform" size="lg" /><p>{{ t('glaud.noRecordings') }}</p></div>
        <p v-else-if="jobs?.length && !filteredJobs.length" class="glaud-empty">{{ t('glaud.noRecordingMatches') }}</p>
        <ul v-if="filteredJobs.length" class="glaud-rows glaud-record-list">
          <li v-for="job in filteredJobs" :key="job.job_id">
            <button type="button" class="glaud-record" :aria-pressed="selected === job.job_id" @click="select(job.job_id)">
              <strong>{{ job.name || t('glaud.untitled') }}</strong><span class="glaud-status">{{ t('glaud.jobStates.' + job.status) }}</span>
              <time :datetime="job.created_at">{{ new Date(job.created_at).toLocaleString(locale) }}</time>
            </button>
          </li>
        </ul>
        <footer class="glaud-library-footer">
          <p>{{ t('glaud.retention') }}</p>
          <template v-if="storage"><meter :value="storage.used_bytes" :max="storage.limit_bytes" :aria-label="t('glaud.storageLabel')" /><p>{{ t('glaud.storage', {used:(storage.used_bytes/2**30).toFixed(2),limit:storage.limit_bytes/2**30,count:storage.recordings,max:storage.recording_limit}) }}</p></template>
        </footer>
      </section>
      <GlaudTranscript v-if="selected" :key="selected" :id="selected" :preferences="preferences" @denied="emit('denied')" @removed="removed" @close="selected = ''" />
      <section v-else class="glaud-reader-placeholder"><Icon name="waveform" size="xl" /><h2>{{ t('glaud.readerTitle') }}</h2><p>{{ t('glaud.selectRecording') }}</p></section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences, type Recording, type Storage } from '@/api/glaud'
import GlaudTranscript from './GlaudTranscript.vue'
import GlaudUpload from './GlaudUpload.vue'
import Icon from '@/components/icons/Icon.vue'

defineProps<{preferences: Preferences}>()
const emit = defineEmits<{denied: []}>()
const { t, locale } = useI18n({useScope: 'parent'})
const jobs = ref<Recording[]>()
const storage = ref<Storage>()
const selected = ref('')
const query = ref('')
const filteredJobs = computed(() => (jobs.value || []).filter(job => (job.name || t('glaud.untitled')).toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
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
