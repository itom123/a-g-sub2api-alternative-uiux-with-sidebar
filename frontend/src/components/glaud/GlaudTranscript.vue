<template>
  <!-- One recording: its name between the way back and the way out; find; who is speaking and the file to take away; the
       words; the day they are deleted. Its bands stand on the lines of the list beside it. -->
  <section ref="reader" class="ag-section glaud-reader" :aria-label="t('glaud.transcript')">
    <header class="ag-title-card">
      <div class="ag-title-side">
        <button type="button" class="btn btn-secondary" :aria-label="t('glaud.back')" :title="t('glaud.back')" @click="emit('close')"><Icon name="arrowLeft" size="md" /></button>
      </div>
      <h2 ref="heading" data-plain tabindex="-1" :title="job?.name || undefined"><span>{{ job ? job.name || t('glaud.untitled') : t('glaud.transcript') }}</span></h2>
      <div class="ag-title-side">
        <button v-if="job && !confirming" ref="bin" type="button" class="btn btn-secondary" :aria-label="t('glaud.delete')" :title="t('glaud.delete')" :disabled="busy" @click="ask(true)"><Icon name="trash" size="md" /></button>
      </div>
    </header>

    <div v-if="job?.status === 'done'" class="ag-sections">
      <div class="ag-tool-room"><input v-model="search" type="search" class="input" :aria-label="t('glaud.search')" :placeholder="t('glaud.search')" /></div>
    </div>

    <div class="glaud-reader-body">
      <div v-if="job?.status === 'done'" class="glaud-reader-bar">
        <form class="ag-tool-room glaud-reader-tools" @submit.prevent="download">
          <button v-if="speakers.length" type="button" class="btn btn-secondary" :aria-expanded="labelling" aria-controls="glaud-speakers" @click="labelling = !labelling">{{ t('glaud.speakers') }}</button>
          <Select v-model="format" :options="formatOptions" :searchable="false" :aria-label="t('glaud.format')" />
          <button class="btn btn-primary" :disabled="busy">{{ t('glaud.download') }}</button>
        </form>
      </div>
      <div v-if="confirming" class="ag-sections" @keydown.esc.stop="busy || ask(false)">
        <p class="glaud-note" role="alert">{{ t('glaud.confirmDelete') }}</p>
        <div class="ag-floor">
          <button ref="keep" type="button" class="btn btn-secondary" :disabled="busy" @click="ask(false)">{{ t('glaud.cancel') }}</button>
          <button type="button" class="btn btn-danger" :disabled="busy" @click="remove">{{ t('glaud.delete') }}</button>
        </div>
      </div>
      <p v-if="error && job" class="glaud-note" role="alert">{{ error }}</p>
      <p v-if="notice" class="glaud-note" role="status">{{ notice }}</p>

      <!-- The words on their way: pale lines where the passages will stand. -->
      <div v-if="!job && !error" role="status">
        <span class="sr-only">{{ t('glaud.loading') }}</span>
        <ol class="glaud-passages" aria-hidden="true">
          <li v-for="row in 4" :key="row"><span class="ag-waiting" style="--ag-wait: 70%"></span><div><span class="ag-waiting" style="--ag-wait: 24%"></span><span class="ag-waiting" style="--ag-wait: 88%"></span></div></li>
        </ol>
      </div>
      <div v-else-if="!job" class="ag-room-state">
        <div class="ag-ask">
          <p role="alert">{{ error }}</p>
          <button type="button" class="btn btn-secondary" @click="load">{{ t('glaud.retry') }}</button>
        </div>
      </div>
      <div v-else-if="job.status !== 'done'" class="ag-room-state">
        <div class="ag-ask">
          <!-- On a phone the list, which says how far it is, is not on the screen. -->
          <span v-if="job.status !== 'failed'" class="badge badge-gray glaud-reader-state">{{ t('glaud.jobStates.' + job.status) }}</span>
          <p :role="job.status === 'failed' ? 'alert' : 'status'">{{ t(job.status === 'failed' ? 'glaud.jobFailed' : 'glaud.processing') }}</p>
        </div>
      </div>
      <template v-else>
        <form v-if="labelling && speakers.length" id="glaud-speakers" class="ag-section glaud-speakers" @submit.prevent="rename">
          <div class="ag-form">
            <div v-for="(speaker, i) in speakers" :key="speaker">
              <label :for="`glaud-speaker-${i}`" class="input-label">{{ speaker }}</label>
              <input :id="`glaud-speaker-${i}`" v-model="labels[speaker]" class="input" list="glaud-speaker-suggestions" maxlength="40" />
            </div>
          </div>
          <datalist id="glaud-speaker-suggestions"><option v-for="name in preferences.speaker_names" :key="name" :value="name" /></datalist>
          <div class="ag-floor"><button class="btn btn-primary" :disabled="busy || !relabelled">{{ t('glaud.saveSpeakers') }}</button></div>
        </form>
        <ol v-if="matches.length" class="glaud-passages">
          <li v-for="(line, i) in matches" :key="i">
            <span class="glaud-timestamp">{{ clock(line.start) }}</span>
            <div><strong>{{ line.display || line.speaker }}</strong><p>{{ line.text }}</p></div>
          </li>
        </ol>
        <p v-else class="ag-room-state" role="status">{{ t(search.trim() ? 'glaud.noMatches' : 'glaud.noSpeech') }}</p>
      </template>
    </div>

    <!-- Only words that are there can be deleted: a recording that failed has none. -->
    <p v-if="job?.status === 'done' && job.expires_at" class="glaud-note glaud-expiry">{{ t('glaud.expiry', { date: formatDateTimeToMinute(job.expires_at, locale) }) }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveAs } from 'file-saver'
import Icon from '@/components/icons/Icon.vue'
import Select from '@/components/common/Select.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences, type Transcript } from '@/api/glaud'

const { t, locale } = useI18n({useScope: 'parent'})
const props = defineProps<{id: string; preferences: Preferences}>()
const emit = defineEmits<{denied: []; close: []; removed: []}>()
const job = ref<Transcript>()
const search = ref('')
const labels = ref<Record<string,string>>({})
const speakers = computed(() => Object.keys(labels.value))
const relabelled = computed(() => speakers.value.some(key => labels.value[key].trim() !== (job.value?.speaker_names?.[key] || '')))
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
const labelling = ref(false)
const formatOptions = computed(() => formats.map(value => ({ value, label: '.' + value })))
const heading = ref<HTMLElement>()
const reader = ref<HTMLElement>()
const bin = ref<HTMLButtonElement>()
const keep = ref<HTMLButtonElement>()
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
/** The question takes the place of the mark that asked it, so the focus goes there and back. */
async function ask(open: boolean) {
  confirming.value = open
  await nextTick()
  ;(open ? keep : bin).value?.focus()
}
function remove() {
  void action(async () => { await glaudAPI.remove(props.id); if (!abort.signal.aborted) emit('removed') })
}
onMounted(load)
onBeforeUnmount(() => { abort.abort(); clearTimeout(poll) })
</script>
