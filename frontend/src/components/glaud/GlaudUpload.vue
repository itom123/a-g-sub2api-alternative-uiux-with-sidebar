<template>
  <section class="glaud-upload">
    <div class="glaud-upload-heading"><Icon name="upload" size="lg" /><div><h2>{{ t('glaud.uploadTitle') }}</h2><p class="glaud-muted">{{ t('glaud.uploadHint') }}</p></div></div>
    <form class="glaud-upload-form" @submit.prevent="upload">
      <label>{{ t('glaud.file') }}
        <input ref="picker" type="file" :accept="extensions" :disabled="!!uploadID || busy" @change="choose" />
      </label>
      <div v-if="file && (busy || uploadID)" class="glaud-progress" role="status">
        <progress :value="offset" :max="file.size" :aria-label="t('glaud.upload')" />
        {{ offset === file.size && busy ? t('glaud.finishing') : t('glaud.uploading', {percent: Math.floor(offset / file.size * 100)}) }}
      </div>
      <div class="glaud-actions">
        <button :disabled="busy || !file" class="btn btn-primary">{{ t(uploadID ? 'glaud.resume' : 'glaud.upload') }}</button>
        <button v-if="uploadID && offset < (file?.size || 0)" type="button" class="btn btn-secondary" @click="cancel">{{ t('glaud.cancel') }}</button>
      </div>
      <p v-if="message" role="alert">{{ message }}</p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { glaudAPI, httpFailure, isAccessDenied } from '@/api/glaud'

const { t, te } = useI18n({ useScope: 'parent' })
const emit = defineEmits<{ queued: [string]; denied: [] }>()
const extensions = '.wav,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.webm,.mkv,.mp4,.mov,.3gp,.wma,.amr'
const maxChunk = 4 * 1024 * 1024
const picker = ref<HTMLInputElement>()
const file = ref<File>()
const uploadID = ref('')
const offset = ref(0)
const busy = ref(false)
const message = ref('')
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
