<template>
  <!-- What will be sent, and sending it: the next step is the one in ink, and while a file is sent its room fills along the
       floor. The band under them says one thing at a time and never moves the page: how large a file may be and how long it
       is kept, where that is decided; then what to do meanwhile, what went wrong, what has just happened. -->
  <form class="ag-sections" @submit.prevent="upload">
    <div class="ag-rooms glaud-upload" data-stack>
      <div class="glaud-file">
        <label class="btn" :class="file ? 'btn-secondary' : 'btn-primary'" :data-disabled="!!uploadID || busy || undefined">
          <input ref="picker" type="file" class="glaud-picker" title="" :accept="extensions" :aria-label="t('glaud.file')" aria-describedby="glaud-upload-note" :disabled="!!uploadID || busy" @change="choose" />
          <Icon v-if="!file" name="plus" size="md" aria-hidden="true" />
          <span>{{ file ? file.name : t('glaud.file') }}</span>
          <strong v-if="file && (busy || uploadID)" role="status">{{ !busy ? `${percent}%` : offset === file.size ? t('glaud.finishing') : t('glaud.uploading', { percent }) }}</strong>
        </label>
        <progress v-if="file && (busy || uploadID)" :value="offset" :max="file.size" :aria-label="t('glaud.upload')" />
      </div>
      <div class="ag-floor">
        <button v-if="uploadID && offset < (file?.size || 0)" type="button" class="btn btn-secondary" @click="cancel">{{ t('glaud.cancel') }}</button>
        <button :disabled="busy || !file" class="btn btn-primary">{{ t(uploadID ? 'glaud.resume' : 'glaud.upload') }}</button>
      </div>
    </div>
    <p v-if="message || problem" class="glaud-note" role="alert">{{ message || problem }}</p>
    <p v-else-if="busy && uploadID" class="glaud-note" role="status">{{ t('glaud.uploadHint') }}</p>
    <p v-else-if="notice && !file" class="glaud-note" role="status">{{ notice }}</p>
    <p v-else id="glaud-upload-note" class="glaud-note">{{ t('glaud.fileMax') }}{{ locale === 'zh' ? '' : ' ' }}{{ t('glaud.retention') }}</p>
  </form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { glaudAPI, httpFailure, isAccessDenied } from '@/api/glaud'

const { t, te, locale } = useI18n({ useScope: 'parent' })
/** What the list has to say (it could not be read again; a recording was deleted) stands in the same band. */
defineProps<{ notice?: string; problem?: string }>()
const emit = defineEmits<{ queued: [string]; denied: [] }>()
const extensions = '.wav,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.webm,.mkv,.mp4,.mov,.3gp,.wma,.amr'
const maxChunk = 4 * 1024 * 1024
const picker = ref<HTMLInputElement>()
const file = ref<File>()
const uploadID = ref('')
const offset = ref(0)
const busy = ref(false)
const message = ref('')
const percent = computed(() => file.value ? Math.floor(offset.value / file.value.size * 100) : 0)
let requestKey = ''
let chunkSize = maxChunk
let controller: AbortController | undefined
let mounted = true

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.files?.[0]
  message.value = ''
  file.value = undefined
  if (!next) return
  if (next.size < 1 || next.size > 2 ** 31) {
    message.value = t('glaud.badFile')
    input.value = ''
    return
  }
  file.value = next
  requestKey = crypto.randomUUID()
}
function reset() {
  uploadID.value = ''
  file.value = undefined
  offset.value = 0
  requestKey = ''
  if (picker.value) picker.value.value = ''
}
function showError(e: unknown) {
  if (isAccessDenied(e)) { emit('denied'); return }
  const failure = httpFailure(e)
  const key = 'glaud.errors.' + failure.error
  message.value = failure.error && te(key) ? t(key) : failure.message || t('glaud.uploadError')
}
async function upload() {
  if (!file.value || busy.value) return
  const selected = file.value
  const abort = new AbortController()
  controller = abort
  busy.value = true
  message.value = ''
  try {
    if (!uploadID.value) {
      const reservation = await glaudAPI.openUpload(selected, requestKey, abort.signal)
      uploadID.value = reservation.upload_id
      chunkSize = reservation.chunk_size
      if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0 || chunkSize > maxChunk) throw new Error(t('glaud.uploadError'))
    }
    const id = uploadID.value
    const recover = async () => {
      const state = await glaudAPI.uploadStatus(id, abort.signal)
      if (state.size !== selected.size || !Number.isSafeInteger(state.offset) || state.offset < 0 || state.offset > selected.size) {
        throw new Error(t('glaud.uploadError'))
      }
      offset.value = state.offset
    }
    await recover()
    let retries = 0
    while (offset.value < selected.size) {
      const end = Math.min(offset.value + chunkSize, selected.size)
      try {
        const received = await glaudAPI.writeChunk(id, offset.value, selected.slice(offset.value, end), abort.signal)
        if (received !== end) throw new Error(t('glaud.uploadError'))
        offset.value = received
        retries = 0
      } catch (e) {
        const status = httpFailure(e).status
        if (abort.signal.aborted || retries >= 3 || status === undefined || (status !== 0 && status !== 409 && status < 500)) throw e
        retries++
        await new Promise(resolve => setTimeout(resolve, 500 * retries))
        await recover()
      }
    }
    const jobID = await glaudAPI.finishUpload(id, abort.signal)
    if (!abort.signal.aborted) { reset(); emit('queued', jobID) }
  } catch (e) {
    if (!abort.signal.aborted && mounted) {
      if (httpFailure(e).status === 404) { uploadID.value = ''; offset.value = 0; requestKey = crypto.randomUUID() }
      showError(e)
    }
  } finally { if (controller === abort) busy.value = false }
}
async function cancel() {
  const id = uploadID.value
  if (!id) return
  controller?.abort()
  controller = undefined
  busy.value = true
  try { await glaudAPI.cancelUpload(id); reset(); message.value = '' }
  catch (e) { if (httpFailure(e).status === 404) reset(); else showError(e) }
  finally { busy.value = false }
}
onBeforeUnmount(() => { mounted = false; controller?.abort() })
</script>
