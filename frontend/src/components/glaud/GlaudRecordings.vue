<template>
  <div class="glaud-library">
    <GlaudUpload @queued="queued" @denied="emit('denied')" />
    <section class="glaud-block">
      <div class="glaud-line">
        <h2>{{ t('glaud.recordings') }}</h2>
        <button class="btn btn-secondary btn-sm" :disabled="loading" @click="refresh">{{ t('glaud.refresh') }}</button>
      </div>
      <p>{{ t('glaud.retention') }}</p>
      <p v-if="storage">{{ t('glaud.storage', {
        used: (storage.used_bytes / 2 ** 30).toFixed(2), limit: storage.limit_bytes / 2 ** 30,
        count: storage.recordings, max: storage.recording_limit
      }) }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="!jobs && loading">{{ t('glaud.loading') }}</p>
      <p v-if="jobs && !jobs.length">{{ t('glaud.noRecordings') }}</p>
      <ul v-if="jobs?.length" class="glaud-rows">
        <li v-for="job in jobs" :key="job.job_id">
          <button type="button" class="glaud-record" :aria-pressed="selected === job.job_id" @click="select(job.job_id)">
            <strong>{{ job.name || t('glaud.untitled') }}</strong>
            <span>{{ t('glaud.jobStates.' + job.status) }}</span>
            <time :datetime="job.created_at">{{ new Date(job.created_at).toLocaleString(locale) }}</time>
          </button>
        </li>
      </ul>
    </section>
    <GlaudTranscript v-if="selected" :key="selected" :id="selected" :preferences="preferences"
      @denied="emit('denied')" @removed="removed" @close="selected = ''" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences, type Recording, type Storage } from '@/api/glaud'
import GlaudTranscript from './GlaudTranscript.vue'
import GlaudUpload from './GlaudUpload.vue'

defineProps<{preferences: Preferences}>()
const emit = defineEmits<{denied: []}>()
const { t, locale } = useI18n({useScope: 'parent'})
const jobs = ref<Recording[]>()
const storage = ref<Storage>()
const selected = ref('')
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
