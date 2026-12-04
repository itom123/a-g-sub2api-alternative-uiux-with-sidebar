<template>
  <section ref="reader" class="glaud-reader" :aria-label="t('glaud.transcript')">
    <button type="button" class="btn btn-secondary btn-sm" @click="emit('close')">{{ t('glaud.back') }}</button>
    <div v-if="error" role="alert">{{ error }}</div>
    <button v-if="error && !job" class="btn btn-secondary" @click="load">{{ t('glaud.retry') }}</button>
    <p v-if="!job && !error" role="status">{{ t('glaud.loading') }}</p>
    <template v-if="job">
      <header class="glaud-reader-heading"><p class="glaud-eyebrow">{{ t('glaud.transcript') }}</p><h2 ref="heading" tabindex="-1">{{ job.name || t('glaud.untitled') }}</h2>
        <p>{{ t('glaud.jobStates.' + job.status) }}</p>
        <p v-if="job.expires_at">{{ t('glaud.expiry', {date: new Date(job.expires_at).toLocaleString(locale)}) }}</p>
      </header>
      <template v-if="job.status === 'done'">
        <form class="glaud-actions glaud-export" @submit.prevent="download">
          <label>{{ t('glaud.format') }}
            <select v-model="format"><option v-for="f in formats" :key="f" :value="f">{{ t('glaud.' + f) }}</option></select>
          </label>
          <button class="btn btn-primary" :disabled="busy">{{ t('glaud.download') }}</button>
        </form>
      </template>
      <p v-if="job.status === 'failed'" role="alert">{{ t('glaud.jobFailed') }}</p>
      <p v-else-if="job.status !== 'done'" role="status">{{ t('glaud.processing') }}</p>
      <template v-else>
        <details v-if="speakers.length">
          <summary>{{ t('glaud.speakers') }}</summary>
          <form class="glaud-form" @submit.prevent="rename">
            <label v-for="speaker in speakers" :key="speaker">{{ speaker }}
              <input v-model="labels[speaker]" list="glaud-speaker-suggestions" maxlength="40" />
            </label>
            <datalist id="glaud-speaker-suggestions"><option v-for="name in preferences.speaker_names" :key="name" :value="name" /></datalist>
            <button class="btn btn-secondary" :disabled="busy">{{ t('glaud.saveSpeakers') }}</button>
          </form>
        </details>
        <label class="glaud-search">{{ t('glaud.search') }}<input v-model="search" type="search" /></label>
        <ol v-if="matches.length" class="glaud-passages">
          <li v-for="(line,i) in matches" :key="i">
            <span class="glaud-timestamp">{{ clock(line.start) }}</span>
            <div><strong>{{ line.display || line.speaker }}</strong><p>{{ line.text }}</p></div>
          </li>
        </ol>
        <p v-else>{{ t(search.trim() ? 'glaud.noMatches' : 'glaud.noSpeech') }}</p>

      </template>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div v-if="confirming" class="glaud-form">
        <p>{{ t('glaud.confirmDelete') }}</p>
        <div class="glaud-actions">
          <button class="btn btn-danger" :disabled="busy" @click="remove">{{ t('glaud.delete') }}</button>
          <button class="btn btn-secondary" :disabled="busy" @click="confirming = false">{{ t('glaud.cancel') }}</button>
        </div>
      </div>
      <button v-else class="btn btn-secondary" :disabled="busy" @click="confirming = true">{{ t('glaud.delete') }}</button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences, type Transcript } from '@/api/glaud'

const { t, locale } = useI18n({useScope: 'parent'})
const props = defineProps<{id: string; preferences: Preferences}>()
const emit = defineEmits<{denied: []; close: []; removed: []}>()
const job = ref<Transcript>()
const search = ref('')
const labels = ref<Record<string,string>>({})
const speakers = computed(() => Object.keys(labels.value))
const matches = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return (job.value?.utterances || []).filter(line => !query ||
    [line.text, line.display, line.speaker].some(value => value?.toLocaleLowerCase().includes(query)))
})
const formats = ['txt','md','docx'] as const
const format = ref(props.preferences.export_format)
const error = ref('')
const notice = ref('')
const busy = ref(false)
const confirming = ref(false)
const heading = ref<HTMLElement>()
const reader = ref<HTMLElement>()
const abort = new AbortController()
let poll: ReturnType<typeof setTimeout>

function clock(seconds: number) {
  const whole = Math.floor(Math.max(0, seconds))
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}
function failed(e: unknown) {
  if (abort.signal.aborted) return
  if (isAccessDenied(e)) { emit('denied'); return }
  if (httpFailure(e).status === 404) job.value = undefined
  error.value = httpFailure(e).message || t('glaud.actionError')
}
async function load() {
  clearTimeout(poll)
  const first = !job.value
  try {
    const next = await glaudAPI.recording(props.id, abort.signal)
    if (abort.signal.aborted) return
    job.value = next
    labels.value = { ...next.speaker_names }
    for (const line of next.utterances || []) {
      if (line.speaker && !Object.prototype.hasOwnProperty.call(labels.value, line.speaker)) labels.value[line.speaker] = ''
    }
    error.value = ''
    if (first) {
      await nextTick()
      heading.value?.focus({ preventScroll: true })
      if (window.matchMedia('(max-width: 767px)').matches) reader.value?.scrollIntoView({ block: 'start' })
    }
    if (next.status === 'done' || next.status === 'failed') return
  } catch (e) {
    failed(e)
    if (isAccessDenied(e) || httpFailure(e).status === 404) return
  }
  if (!abort.signal.aborted) poll = setTimeout(load, 7000)
}
async function action(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try { await fn() } catch (e) { failed(e) } finally { busy.value = false }
}
function rename() {
  void action(async () => {
    await glaudAPI.rename(props.id, Object.fromEntries(Object.entries(labels.value).map(([key,name]) => [key, name.trim()])))
    await load()
    if (!error.value) notice.value = t('glaud.saved')
  })
}
function download() {
  void action(async () => {
    const selectedFormat = format.value
    const result = await glaudAPI.export(props.id, selectedFormat)
    if (!abort.signal.aborted) saveAs(result, (job.value?.name || 'Glaud') + '.' + selectedFormat)
  })
}
function remove() {
  void action(async () => { await glaudAPI.remove(props.id); if (!abort.signal.aborted) emit('removed') })
}
onMounted(load)
onBeforeUnmount(() => { abort.abort(); clearTimeout(poll) })
</script>
