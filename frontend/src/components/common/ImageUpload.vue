<template>
  <!-- A picture is a field like any other, one control high: what is set, the way to set it, the way to clear it. -->
  <div>
    <div class="ag-upload">
      <span class="ag-upload-preview" aria-hidden="true">
        <!-- SVG mode: render inline -->
        <span v-if="mode === 'svg' && modelValue" class="ag-upload-mark" v-html="sanitizedValue"></span>
        <!-- Image mode: show as img -->
        <img v-else-if="mode === 'image' && modelValue" :src="modelValue" alt="" class="ag-upload-mark" />
        <Icon v-else name="photo" size="sm" />
      </span>
      <label class="ag-upload-pick">
        <input type="file" :accept="acceptTypes" class="sr-only" @change="handleUpload" />
        {{ resolvedUploadLabel }}
      </label>
      <button v-if="modelValue" type="button" class="ag-upload-clear" :aria-label="resolvedRemoveLabel" :title="resolvedRemoveLabel" @click="removeImage">
        <Icon name="x" size="sm" />
      </button>
    </div>
    <p v-if="error" class="ag-upload-error" role="alert">{{ error }}</p>
    <p v-else-if="hint" class="input-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeSvg } from '@/utils/sanitize'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  modelValue: string
  mode?: 'image' | 'svg'
  uploadLabel?: string
  removeLabel?: string
  hint?: string
  maxSize?: number // bytes
}>(), {
  mode: 'image',
  uploadLabel: '',
  removeLabel: '',
  hint: '',
  maxSize: 300 * 1024,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const error = ref('')
let reader: FileReader | null = null

onBeforeUnmount(() => reader?.abort())

function removeImage() {
  reader?.abort()
  emit('update:modelValue', '')
}

const resolvedUploadLabel = computed(() => props.uploadLabel || t('common.upload'))
const resolvedRemoveLabel = computed(() => props.removeLabel || t('common.remove'))

const acceptTypes = computed(() => props.mode === 'svg' ? '.svg' : 'image/*')

const sanitizedValue = computed(() =>
  props.mode === 'svg' ? sanitizeSvg(props.modelValue ?? '') : ''
)

function handleUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  error.value = ''

  if (!file) return
  reader?.abort()

  if (props.maxSize && file.size > props.maxSize) {
    error.value = t('common.fileTooLargeKb', {
      size: (file.size / 1024).toFixed(1),
      max: (props.maxSize / 1024).toFixed(0)
    })
    input.value = ''
    return
  }

  reader = new FileReader()
  if (props.mode === 'svg') {
    reader.onload = (e) => {
      const text = e.target?.result as string
      if (text) emit('update:modelValue', text.trim())
    }
    reader.readAsText(file)
  } else {
    if (!file.type.startsWith('image/')) {
      error.value = t('common.selectImageFile')
      input.value = ''
      return
    }
    reader.onload = (e) => {
      emit('update:modelValue', e.target?.result as string)
    }
    reader.readAsDataURL(file)
  }

  reader.onerror = () => {
    error.value = t('common.fileReadFailed')
  }
  input.value = ''
}
</script>

<style scoped>
.ag-upload { display: grid; grid-template-columns: 38px minmax(0, 1fr); gap: 1px; height: var(--ag-control); border: 1px solid var(--ag-rule); background: var(--ag-rule); }
.ag-upload:has(> .ag-upload-clear) { grid-template-columns: 38px minmax(0, 1fr) 38px; }
.ag-upload > * { display: flex; align-items: center; justify-content: center; min-width: 0; background: var(--ag-paper); }
.ag-upload-mark { display: block; width: 24px; height: 24px; object-fit: contain; }
.ag-upload-mark :deep(svg) { width: 100%; height: 100%; }
.ag-upload-pick { position: relative; padding: 0 12px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; cursor: pointer; }
:root body .ag-upload-clear:not(#ag) { padding: 0; }
.ag-upload-pick:hover, .ag-upload-pick:focus-within, :root body .ag-upload-clear:hover:not(#ag), :root body .ag-upload-clear:focus-visible:not(#ag) { outline: 1px solid var(--ag-ink) !important; outline-offset: -5px; }
:root body .ag-upload-error:not(#ag) { margin: 4px 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: var(--ag-crit-ink) !important; }
</style>
