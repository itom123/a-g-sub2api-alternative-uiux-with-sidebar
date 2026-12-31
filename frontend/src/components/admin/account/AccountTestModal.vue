<template>
  <!-- What is asked under the account's name, what came back under it, and the verdict on the axis between the answer and
       the two buttons. -->
  <BaseDialog :show="show" :title="t('admin.accounts.testAccountConnection')" width="normal" @close="handleClose">
    <div class="ag-sections">
      <SetSection v-if="account" :title="account.name">
        <!-- Mode first (Grok, OpenAI), then the model it can be asked for -->
        <div v-if="isGrokAccount" :class="{ 'ag-wide': !showModelSelect }">
          <label :for="`${fieldId}-grok-test-mode`" class="input-label">{{ t('admin.accounts.grok.testMode') }}</label>
          <Select :id="`${fieldId}-grok-test-mode`" v-model="grokTestMode" :options="grokTestModeOptions" :disabled="status === 'connecting'" />
          <p class="input-hint">{{ promptInputHint || t('admin.accounts.grok.testModeHint') }}</p>
        </div>

        <div v-if="isOpenAIAccount">
          <label :for="`${fieldId}-test-mode`" class="input-label">{{ t('admin.accounts.openai.testMode') }}</label>
          <Select :id="`${fieldId}-test-mode`" v-model="testMode" :options="openAITestModeOptions" :disabled="status === 'connecting'" />
        </div>

        <div v-if="showModelSelect" :class="{ 'ag-wide': !isGrokAccount && !isOpenAIAccount }">
          <label :for="`${fieldId}-selected-model-id`" class="input-label">{{ t('admin.accounts.testModel') }}</label>
          <Select
            :id="`${fieldId}-selected-model-id`"
            v-model="selectedModelId"
            :options="modelOptionsForMode"
            :disabled="loadingModels || status === 'connecting'"
            value-key="id"
            label-key="display_name"
            searchable
            creatable
            :creatable-prefix="t('admin.accounts.useCustomTestModel')"
            :placeholder="loadingModels ? t('common.loading') : t('admin.accounts.selectTestModel')"
          />
          <!-- No list from upstream: the start button is off until a model id is typed -->
          <p v-if="!loadingModels && modelOptionsForMode.length === 0" class="input-hint" data-keep>{{ t('admin.accounts.emptyTestModelsHint') }}</p>
        </div>

        <TextArea
          v-if="supportsPromptInput"
          :id="`${fieldId}-prompt`"
          v-model="testPrompt"
          class="ag-wide"
          :label="promptInputLabel"
          :placeholder="promptInputPlaceholder"
          :hint="isGrokAccount ? undefined : promptInputHint"
          :disabled="status === 'connecting'"
          rows="3"
        />

        <!-- Optional media for a real generation or transcription: the field is the button, and then the file's name -->
        <div v-if="supportsImageUpload" class="ag-wide">
          <label :for="`${fieldId}-image-file-input`" class="input-label">{{ imageUploadLabel }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
          <button type="button" class="btn btn-secondary ag-test-file" :title="uploadName || undefined" :disabled="status === 'connecting'" @click="imageFileInput?.click()">
            <span>{{ uploadName || t('admin.accounts.grok.chooseImageFile') }}</span>
          </button>
          <input
            :id="`${fieldId}-image-file-input`"
            ref="imageFileInput"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            class="hidden"
            :disabled="status === 'connecting'"
            @change="onMediaFileChange"
          />
          <p class="input-hint">{{ imageUploadHint }}</p>
          <img v-if="uploadDataURL" :src="uploadDataURL" :alt="t('admin.accounts.grok.uploadPreviewAlt')" class="ag-test-upload" />
        </div>

        <div v-if="supportsAudioUpload" class="ag-wide">
          <label :for="`${fieldId}-audio-file-input`" class="input-label">{{ t('admin.accounts.grok.audioUploadLabel') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
          <button type="button" class="btn btn-secondary ag-test-file" :title="uploadName || undefined" :disabled="status === 'connecting'" @click="audioFileInput?.click()">
            <span>{{ uploadName || t('admin.accounts.grok.chooseAudioFile') }}</span>
          </button>
          <input
            :id="`${fieldId}-audio-file-input`"
            ref="audioFileInput"
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
            class="hidden"
            :disabled="status === 'connecting'"
            @change="onMediaFileChange"
          />
          <p class="input-hint">{{ t('admin.accounts.grok.audioUploadHint') }}</p>
        </div>
      </SetSection>

      <SetSection :title="t('admin.accounts.testOutput')" bare>
        <template v-if="outputLines.length" #right>
          <button type="button" class="btn btn-secondary" :title="t('admin.accounts.copyOutput')" :aria-label="t('admin.accounts.copyOutput')" @click="copyOutput">
            <Icon name="copy" size="md" aria-hidden="true" />
          </button>
        </template>
        <div ref="terminalRef" class="ag-test-output" :data-empty="status === 'idle' && !outputLines.length ? '' : undefined">
          <!-- Before a test: what will be asked -->
          <p v-if="status === 'idle' && !outputLines.length">{{ testModeSummary }}</p>
          <p v-for="(line, index) in outputLines" :key="index">{{ line }}</p>
          <p v-if="streamingContent">{{ streamingContent }}<span class="animate-pulse">_</span></p>
        </div>
        <p v-if="status !== 'idle'" class="ag-test-verdict" :role="status === 'error' ? 'alert' : 'status'">
          <template v-if="status === 'connecting'"><Icon name="loading" size="sm" class="animate-spin" aria-hidden="true" />{{ t('admin.accounts.connectingToApi') }}</template>
          <span v-else-if="status === 'success'" class="badge badge-success">{{ t('admin.accounts.testCompleted') }}</span>
          <span v-else class="badge badge-danger"><span>{{ errorMessage }}</span></span>
        </p>
      </SetSection>

      <AccountTestImages v-if="generatedImages.length" :images="generatedImages" />

      <SetSection v-if="generatedAudios.length > 0" :title="t('admin.accounts.audioPreview')" bare>
        <figure v-for="(audio, index) in generatedAudios" :key="`audio-${index}`" class="ag-test-media">
          <audio :src="audio.url" controls :type="audio.mimeType" />
          <figcaption>{{ audio.mimeType || 'audio/*' }}</figcaption>
        </figure>
      </SetSection>

      <SetSection v-if="generatedVideos.length > 0" :title="t('admin.accounts.videoPreview')" bare>
        <figure v-for="(video, index) in generatedVideos" :key="`video-${index}`" class="ag-test-media">
          <video :src="video.url" controls :type="video.mimeType" />
          <figcaption>{{ video.mimeType || 'video/*' }}</figcaption>
        </figure>
      </SetSection>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">{{ t('common.close') }}</button>
      <button type="button" class="btn btn-primary" :disabled="!canStartTest" @click="startTest">
        {{ status === 'connecting' ? t('admin.accounts.testing') : status === 'idle' ? t('admin.accounts.startTest') : t('admin.accounts.retry') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useId, computed, ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import AccountTestImages from '@/components/account/AccountTestImages.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import TextArea from '@/components/common/TextArea.vue'
import { Icon } from '@/components/icons'
import { useClipboard } from '@/composables/useClipboard'
import { buildApiUrl } from '@/api/client'
import { ADMIN_UI_REQUEST_HEADER } from '@/api/adminUIRequest'
import { adminAPI } from '@/api/admin'
import type { Account, ClaudeModel } from '@/types'

const fieldId = useId()

const { t } = useI18n()
const { copyToClipboard } = useClipboard()

interface PreviewMedia {
  url: string
  mimeType?: string
}

const props = defineProps<{
  show: boolean
  account: Account | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const terminalRef = ref<HTMLElement | null>(null)
const status = ref<'idle' | 'connecting' | 'success' | 'error'>('idle')
const outputLines = ref<string[]>([])
const streamingContent = ref('')
const errorMessage = ref('')
const availableModels = ref<ClaudeModel[]>([])
const selectedModelId = ref('')
const testPrompt = ref('')
const loadingModels = ref(false)
let abortController: AbortController | null = null
const generatedImages = ref<PreviewMedia[]>([])
const generatedAudios = ref<PreviewMedia[]>([])
const generatedVideos = ref<PreviewMedia[]>([])
const testMode = ref<'default' | 'compact'>('default')
const grokTestMode = ref<'text' | 'image' | 'video' | 'search' | 'tts' | 'stt' | 'realtime'>('text')
const uploadDataURL = ref('')
const uploadName = ref('')
const readingUpload = ref(false)
let activeReader: FileReader | undefined
const imageFileInput = ref<HTMLInputElement | null>(null)
const audioFileInput = ref<HTMLInputElement | null>(null)
const isOpenAIAccount = computed(() => props.account?.platform === 'openai')
const isGrokAccount = computed(() => props.account?.platform === 'grok')
const openAITestModeOptions = computed(() => [
  { value: 'default', label: t('admin.accounts.openai.testModeDefault') },
  { value: 'compact', label: t('admin.accounts.openai.testModeCompact') }
])
const grokTestModeOptions = computed(() => [
  { value: 'text', label: t('admin.accounts.grok.testModeText') },
  { value: 'image', label: t('admin.accounts.grok.testModeImage') },
  { value: 'video', label: t('admin.accounts.grok.testModeVideo') },
  { value: 'search', label: t('admin.accounts.grok.testModeSearch') },
  { value: 'tts', label: t('admin.accounts.grok.testModeTTS') },
  { value: 'stt', label: t('admin.accounts.grok.testModeSTT') },
  { value: 'realtime', label: t('admin.accounts.grok.testModeRealtime') }
])
const prioritizedGeminiModels = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-3-pro-preview', 'gemini-2.0-flash']
const supportsGeminiImageTest = computed(() => {
  const modelID = selectedModelId.value.toLowerCase()
  if (!modelID.startsWith('gemini-') || !modelID.includes('-image')) return false

  return props.account?.platform === 'gemini' || props.account?.platform === 'antigravity'
})

const supportsOpenAIImageTest = computed(() => {
  const modelID = selectedModelId.value.toLowerCase()
  if (!modelID.startsWith('gpt-image-')) return false
  return props.account?.platform === 'openai'
})

const isGrokImageModel = (id: string) => {
  const modelID = id.toLowerCase()
  return (
    modelID === 'grok-imagine' ||
    modelID === 'grok-imagine-edit' ||
    modelID.startsWith('grok-imagine-image')
  )
}
const isGrokVideoModel = (id: string) => {
  const modelID = id.toLowerCase()
  return modelID.startsWith('grok-imagine-video') || modelID.startsWith('grok-video')
}
const isGrokTextModel = (id: string) => !isGrokImageModel(id) && !isGrokVideoModel(id)

const supportsGrokImageTest = computed(
  () => isGrokAccount.value && grokTestMode.value === 'image'
)
const supportsGrokVideoTest = computed(
  () => isGrokAccount.value && grokTestMode.value === 'video'
)

const supportsImageTest = computed(
  () => supportsGeminiImageTest.value || supportsOpenAIImageTest.value || supportsGrokImageTest.value
)

// Model select only when the mode needs a model.
const showModelSelect = computed(() => {
  if (!isGrokAccount.value) return true
  return grokTestMode.value === 'text' || grokTestMode.value === 'image' || grokTestMode.value === 'video'
})

const modelOptionsForMode = computed(() => {
  if (!isGrokAccount.value) return availableModels.value
  if (grokTestMode.value === 'image') {
    return availableModels.value.filter((m) => isGrokImageModel(m.id))
  }
  if (grokTestMode.value === 'video') {
    return availableModels.value.filter((m) => isGrokVideoModel(m.id))
  }
  if (grokTestMode.value === 'text') {
    return availableModels.value.filter((m) => isGrokTextModel(m.id))
  }
  return []
})

const supportsPromptInput = computed(() => {
  if (!isGrokAccount.value) {
    return supportsImageTest.value
  }
  return (
    grokTestMode.value === 'image' ||
    grokTestMode.value === 'video' ||
    grokTestMode.value === 'search' ||
    grokTestMode.value === 'tts'
  )
})

const supportsImageUpload = computed(
  () => isGrokAccount.value && (grokTestMode.value === 'image' || grokTestMode.value === 'video')
)
const supportsAudioUpload = computed(() => isGrokAccount.value && grokTestMode.value === 'stt')
const imageUploadLabel = computed(() =>
  grokTestMode.value === 'video'
    ? t('admin.accounts.grok.videoFirstFrameLabel')
    : t('admin.accounts.grok.imageUploadLabel')
)

const imageUploadHint = computed(() =>
  grokTestMode.value === 'video'
    ? t('admin.accounts.grok.videoFirstFrameHint')
    : t('admin.accounts.grok.imageUploadHint')
)

function clearMediaUploads() {
  const reader = activeReader
  activeReader = undefined
  reader?.abort()
  readingUpload.value = false
  uploadDataURL.value = ''
  uploadName.value = ''
  if (imageFileInput.value) imageFileInput.value.value = ''
  if (audioFileInput.value) audioFileInput.value.value = ''
}

// Changing the test mode, file or account invalidates any pending read.
function onMediaFileChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  clearMediaUploads()
  if (!file) return
  if (file.size > 6 * 1024 * 1024) {
    errorMessage.value = t('admin.accounts.grok.mediaTooLarge')
    status.value = 'error'
    return
  }
  const reader = new FileReader()
  activeReader = reader
  readingUpload.value = true
  reader.onloadend = () => {
    if (reader !== activeReader) return
    activeReader = undefined
    readingUpload.value = false
    if (reader.error || typeof reader.result !== 'string') {
      errorMessage.value = t('admin.accounts.grok.fileReadFailed')
      status.value = 'error'
      return
    }
    uploadDataURL.value = reader.result
    uploadName.value = file.name
  }
  reader.readAsDataURL(file)
}

const promptInputLabel = computed(() => {
  if (supportsGrokVideoTest.value || grokTestMode.value === 'video') {
    return t('admin.accounts.videoPromptLabel')
  }
  if (supportsImageTest.value || grokTestMode.value === 'image') {
    return t('admin.accounts.imagePromptLabel')
  }
  if (grokTestMode.value === 'search') {
    return t('admin.accounts.grok.searchQueryLabel')
  }
  if (grokTestMode.value === 'tts') {
    return t('admin.accounts.grok.ttsTextLabel')
  }
  return t('admin.accounts.imagePromptLabel')
})

const promptInputPlaceholder = computed(() => {
  if (grokTestMode.value === 'video') {
    return t('admin.accounts.videoPromptPlaceholder')
  }
  if (grokTestMode.value === 'image' || supportsImageTest.value) {
    return t('admin.accounts.imagePromptPlaceholder')
  }
  if (grokTestMode.value === 'search') {
    return t('admin.accounts.grok.searchQueryPlaceholder')
  }
  if (grokTestMode.value === 'tts') {
    return t('admin.accounts.grok.ttsTextPlaceholder')
  }
  return ''
})

const promptInputHint = computed(() => {
  if (grokTestMode.value === 'video') {
    return t('admin.accounts.videoTestHint')
  }
  if (grokTestMode.value === 'image' || supportsImageTest.value) {
    return t('admin.accounts.imageTestHint')
  }
  if (grokTestMode.value === 'search') {
    return t('admin.accounts.grok.searchTestHint')
  }
  if (grokTestMode.value === 'tts') {
    return t('admin.accounts.grok.ttsTestHint')
  }
  if (grokTestMode.value === 'stt') {
    return t('admin.accounts.grok.sttTestHint')
  }
  if (grokTestMode.value === 'realtime') {
    return t('admin.accounts.grok.realtimeTestHint')
  }
  return ''
})

const testModeSummary = computed(() => {
  if (isGrokAccount.value) {
    switch (grokTestMode.value) {
      case 'video':
        return t('admin.accounts.videoTestMode')
      case 'image':
        return t('admin.accounts.imageTestMode')
      case 'search':
        return t('admin.accounts.grok.searchTestMode')
      case 'tts':
        return t('admin.accounts.grok.ttsTestMode')
      case 'stt':
        return t('admin.accounts.grok.sttTestMode')
      case 'realtime':
        return t('admin.accounts.grok.realtimeTestMode')
      default:
        return t('admin.accounts.grok.textTestMode')
    }
  }
  if (supportsImageTest.value) return t('admin.accounts.imageTestMode')
  return t('admin.accounts.testPrompt')
})

const canStartTest = computed(() => {
  if (readingUpload.value || status.value === 'connecting') return false
  if (isGrokAccount.value) {
    if (
      grokTestMode.value === 'search' ||
      grokTestMode.value === 'tts' ||
      grokTestMode.value === 'stt' ||
      grokTestMode.value === 'realtime'
    ) {
      return true // standalone modes (prompt/model optional)
    }
    return Boolean(selectedModelId.value)
  }
  return Boolean(selectedModelId.value)
})

const sortTestModels = (models: ClaudeModel[]) => {
  const priorityMap = new Map(prioritizedGeminiModels.map((id, index) => [id, index]))

  return [...models].sort((a, b) => {
    const aPriority = priorityMap.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const bPriority = priorityMap.get(b.id) ?? Number.MAX_SAFE_INTEGER
    if (aPriority !== bPriority) return aPriority - bPriority
    return 0
  })
}

const applyDefaultPromptForMode = () => {
  if (!supportsPromptInput.value) return
  if (testPrompt.value.trim()) return
  if (grokTestMode.value === 'video') {
    testPrompt.value = t('admin.accounts.videoPromptDefault')
  } else if (grokTestMode.value === 'image' || supportsImageTest.value) {
    testPrompt.value = t('admin.accounts.imagePromptDefault')
  } else if (grokTestMode.value === 'search') {
    testPrompt.value = t('admin.accounts.grok.searchQueryDefault')
  } else if (grokTestMode.value === 'tts') {
    testPrompt.value = t('admin.accounts.grok.ttsTextDefault')
  }
}

const pickDefaultModelForMode = () => {
  const opts = modelOptionsForMode.value
  if (!opts.length) {
    selectedModelId.value = ''
    return
  }
  if (opts.some((m) => m.id === selectedModelId.value)) return
  if (grokTestMode.value === 'text') {
    const preferred =
      opts.find((m) => m.id.includes('grok-4.5')) ||
      opts.find((m) => m.id === 'grok') ||
      opts[0]
    selectedModelId.value = preferred.id
    return
  }
  selectedModelId.value = opts[0].id
}

watch(grokTestMode, () => {
  if (!isGrokAccount.value) return
  testPrompt.value = ''
  clearMediaUploads()
  pickDefaultModelForMode()
  applyDefaultPromptForMode()
})

const loadAvailableModels = async (signal: AbortSignal) => {
  if (!props.account) return

  loadingModels.value = true
  selectedModelId.value = '' // Reset selection before loading
  try {
    const models = await adminAPI.accounts.getAvailableModels(props.account.id, signal)
    if (signal.aborted) return
    availableModels.value = props.account.platform === 'gemini' || props.account.platform === 'antigravity'
      ? sortTestModels(models)
      : models
    // Default selection by platform
    if (availableModels.value.length > 0) {
      if (props.account.platform === 'gemini') {
        selectedModelId.value = availableModels.value[0].id
      } else {
        // Try to select Sonnet as default, otherwise use first model
        const sonnetModel = availableModels.value.find((m) => m.id.includes('sonnet'))
        selectedModelId.value = sonnetModel?.id || availableModels.value[0].id
      }
    }
  } catch (error) {
    if (signal.aborted) return
    console.error('Failed to load available models:', error)
    // Fallback to empty list
    availableModels.value = []
    selectedModelId.value = ''
  } finally {
    if (!signal.aborted) loadingModels.value = false
  }
}

const resetState = () => {
  status.value = 'idle'
  outputLines.value = []
  streamingContent.value = ''
  errorMessage.value = ''
  generatedImages.value = []
  generatedAudios.value = []
  generatedVideos.value = []
}

const handleClose = () => {
  abortStream()
  emit('close')
}

const abortStream = () => {
  if (abortController) {
    abortController.abort()
    abortController = null
  }
}

const addLine = (text: string) => {
  outputLines.value.push(text)
  scrollToBottom()
}

const scrollToBottom = async () => {
  await nextTick()
  if (terminalRef.value) {
    terminalRef.value.scrollTop = terminalRef.value.scrollHeight
  }
}

const startTest = async () => {
  if (!props.account || !canStartTest.value) return

  resetState()
  status.value = 'connecting'
  addLine(t('admin.accounts.startingTestForAccount', { name: props.account.name }))
  addLine(t('admin.accounts.testAccountTypeLabel', { type: props.account.type }))
  if (isGrokAccount.value) {
    const modeLabel =
      grokTestModeOptions.value.find((o) => o.value === grokTestMode.value)?.label || grokTestMode.value
    addLine(t('admin.accounts.grok.selectedTestMode', { mode: modeLabel }))
  }
  addLine('')

  abortStream()

  const request = new AbortController()
  abortController = request

  try {
    const requestBody: {
      model_id: string
      prompt: string
      mode?: string
      image_data_url?: string
      audio_data_url?: string
    } = {
      model_id: showModelSelect.value ? selectedModelId.value : '',
      prompt: supportsPromptInput.value ? testPrompt.value.trim() : ''
    }
    if (isOpenAIAccount.value) {
      requestBody.mode = testMode.value
    }
    if (isGrokAccount.value) {
      // Always send explicit Grok mode. search/tts/stt/realtime are standalone
      // endpoints (no free-form model select). text/image/video use optional model.
      requestBody.mode = grokTestMode.value
      if (
        grokTestMode.value === 'search' ||
        grokTestMode.value === 'tts' ||
        grokTestMode.value === 'stt' ||
        grokTestMode.value === 'realtime'
      ) {
        requestBody.model_id = ''
      }
      if (uploadDataURL.value && (grokTestMode.value === 'image' || grokTestMode.value === 'video')) {
        requestBody.image_data_url = uploadDataURL.value
      }
      if (uploadDataURL.value && grokTestMode.value === 'stt') {
        requestBody.audio_data_url = uploadDataURL.value
      }
    }

    // Use the configured API base; EventSource does not support POST.
    const url = buildApiUrl(`/admin/accounts/${props.account.id}/test`)

    // Use fetch with streaming for SSE since EventSource doesn't support POST
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('auth_token')}`,
        'Content-Type': 'application/json',
        [ADMIN_UI_REQUEST_HEADER]: '1'
      },
      body: JSON.stringify(requestBody),
      signal: request.signal
    })

    if (request.signal.aborted) return
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    const reader = response.body?.getReader()
    if (!reader) {
      throw new Error(t('admin.accounts.grok.noResponseBody'))
    }

    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (request.signal.aborted) return
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const jsonStr = line.slice(6).trim()
          if (jsonStr) {
            try {
              const event = JSON.parse(jsonStr)
              handleEvent(event)
            } catch (e) {
              console.error('Failed to parse SSE event:', e)
            }
          }
        }
      }
    }
  } catch (error: unknown) {
    if (request.signal.aborted) return
    if (error instanceof DOMException && error.name === 'AbortError') {
      status.value = 'idle'
      return
    }
    status.value = 'error'
    const msg = error instanceof Error ? error.message : t('common.unknownError')
    errorMessage.value = msg
    addLine(t('admin.accounts.errorPrefix', { message: msg }))
  } finally {
    if (abortController === request) abortController = null
  }
}

const handleEvent = (event: {
  type: string
  text?: string
  model?: string
  success?: boolean
  error?: string
  image_url?: string
  audio_url?: string
  video_url?: string
  mime_type?: string
}) => {
  switch (event.type) {
    case 'test_start':
      addLine(t('admin.accounts.connectedToApi'))
      if (event.model) {
        addLine(t('admin.accounts.usingModel', { model: event.model }))
      }
      addLine(
        isGrokAccount.value
          ? grokTestMode.value === 'video'
            ? t('admin.accounts.sendingVideoRequest')
            : grokTestMode.value === 'image'
              ? t('admin.accounts.sendingImageRequest')
              : grokTestMode.value === 'search'
                ? t('admin.accounts.grok.sendingSearchRequest')
                : grokTestMode.value === 'tts'
                  ? t('admin.accounts.grok.sendingTTSRequest')
                  : grokTestMode.value === 'stt'
                    ? t('admin.accounts.grok.sendingSTTRequest')
                    : grokTestMode.value === 'realtime'
                      ? t('admin.accounts.grok.sendingRealtimeRequest')
                      : t('admin.accounts.sendingTestMessage')
          : supportsImageTest.value
            ? t('admin.accounts.sendingImageRequest')
            : t('admin.accounts.sendingTestMessage'))
      addLine('')
      addLine(t('admin.accounts.response'))
      break

    case 'content':
      if (event.text) {
        streamingContent.value += event.text
        scrollToBottom()
      }
      break

    case 'image':
      if (event.image_url) {
        generatedImages.value.push({
          url: event.image_url,
          mimeType: event.mime_type
        })
        addLine(t('admin.accounts.imageReceived', { count: generatedImages.value.length }))
      }
      break

    case 'audio':
      if (event.audio_url) {
        generatedAudios.value.push({
          url: event.audio_url,
          mimeType: event.mime_type
        })
        addLine(t('admin.accounts.audioReceived', { count: generatedAudios.value.length }))
      }
      break

    case 'video':
      if (event.video_url) {
        generatedVideos.value.push({
          url: event.video_url,
          mimeType: event.mime_type
        })
        addLine(t('admin.accounts.videoReceived', { count: generatedVideos.value.length }))
      }
      break

    case 'status':
      if (event.text) {
        addLine(event.text)
      }
      break

    case 'test_complete':
      // Move streaming content to output lines
      if (streamingContent.value) {
        addLine(streamingContent.value)
        streamingContent.value = ''
      }
      if (event.success) {
        status.value = 'success'
      } else {
        status.value = 'error'
        errorMessage.value = event.error || t('admin.accounts.testFailed')
      }
      break

    case 'error':
      status.value = 'error'
      errorMessage.value = event.error || t('common.unknownError')
      if (streamingContent.value) {
        addLine(streamingContent.value)
        streamingContent.value = ''
      }
      break
  }
}

const copyOutput = () => {
  const text = outputLines.value.join('\n')
  copyToClipboard(text, t('admin.accounts.outputCopied'))
}

// Release the old response and media before opening another account.
watch(
  () => props.show ? props.account?.id : undefined,
  async (id, _, onCleanup) => {
    if (id == null) return
    const models = new AbortController()
    onCleanup(() => {
      models.abort()
      abortStream()
      resetState()
      availableModels.value = []
      selectedModelId.value = ''
      loadingModels.value = false
      testPrompt.value = ''
      clearMediaUploads()
    })
    testMode.value = 'default'
    grokTestMode.value = 'text'
    await loadAvailableModels(models.signal)
    if (!models.signal.aborted && isGrokAccount.value) {
      pickDefaultModelForMode()
      applyDefaultPromptForMode()
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.ag-test-output { max-height: 240px; min-height: 128px; overflow-y: auto; padding: var(--ag-space-05) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
.ag-test-output > p { min-height: 20px; margin: 0; white-space: pre-wrap; }
.ag-test-output[data-empty] { display: grid; place-items: center; text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.ag-test-verdict { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-test-verdict > .badge { min-width: 0; max-width: 100%; }
.ag-test-verdict > .badge > span { min-width: 0; overflow-wrap: anywhere; }
:root body .ag-test-file:not(#ag) { justify-content: center; width: 100%; height: var(--ag-control); }
.ag-test-file > span { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }
.ag-test-upload { display: block; width: 100%; max-height: 160px; margin-top: var(--ag-space-03); border: 1px solid var(--ag-rule); object-fit: contain; }
.ag-test-media { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); }
.ag-test-media + .ag-test-media { border-top: 1px solid var(--ag-wall) !important; }
.ag-test-media > :is(audio, video) { display: block; width: 100%; max-height: 360px; }
.ag-test-media > figcaption { margin-top: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
</style>
