<template>
  <BaseDialog
    :show="show"
    :title="t('admin.proxies.dataImportTitle')"
    width="normal"
    close-on-click-outside
    @close="handleClose"
  >
    <form id="import-proxy-data-form" @submit.prevent="handleImport">
      <div class="ag-sections">
        <!-- The file is one room, to press or to drop on, as in the account import. -->
        <button
          type="button"
          class="proxy-import-file"
          :data-over="dragging ? '' : undefined"
          :title="fileName || undefined"
          @click="openFilePicker"
          @dragenter.prevent="dragging = true"
          @dragover.prevent
          @dragleave.prevent="dragging = false"
          @drop.prevent="handleDrop"
        >
          <Icon name="upload" size="lg" aria-hidden="true" />
          <strong>{{ fileName || t('admin.proxies.dataImportChoose') }}</strong>
        </button>
        <input
          ref="fileInput"
          :aria-label="t('common.chooseFile')"
          type="file"
          class="hidden"
          accept="application/json,.json"
          @change="handleFileChange"
        />
        <p v-if="!result" class="proxy-import-note">{{ t('admin.proxies.dataImportWarning') }}</p>

        <!-- What came of it: three counts, then each entry that failed and why. -->
        <template v-if="result">
          <dl class="ag-figures ag-rooms" style="--ag-rooms: 3" role="status" :aria-label="t('admin.proxies.dataImportResult')">
            <div v-for="figure in resultFigures" :key="figure.label">
              <dt>{{ figure.label }}</dt>
              <dd>{{ figure.value }}</dd>
            </div>
          </dl>
          <SetSection v-if="errorItems.length" bare :title="t('admin.proxies.dataImportErrors')">
            <ul class="proxy-import-errors">
              <li v-for="(item, idx) in errorItems" :key="idx">
                <span><template v-for="(part, index) in breakAfter(item.name || item.proxy_key || item.kind, '|@./_-:')" :key="index">{{ part }}<wbr /></template></span>
                <span class="badge badge-danger">{{ item.message }}</span>
              </li>
            </ul>
          </SetSection>
        </template>
      </div>
    </form>

    <template #footer>
      <button class="btn btn-secondary" type="button" :disabled="importing" @click="handleClose">
        {{ result ? t('common.close') : t('common.cancel') }}
      </button>
      <button class="btn btn-primary" type="submit" form="import-proxy-data-form" :disabled="importing">
        {{ importing ? t('admin.proxies.dataImporting') : t('admin.proxies.dataImportButton') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import type { AdminDataImportResult } from '@/types'
import { breakAfter } from '@/utils/breakText'

interface Props {
  show: boolean
}

interface Emits {
  (e: 'close'): void
  (e: 'imported'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const appStore = useAppStore()

const importing = ref(false)
const hasImportedData = ref(false)
const file = ref<File | null>(null)
const result = ref<AdminDataImportResult | null>(null)

const fileInput = ref<HTMLInputElement | null>(null)
const fileName = computed(() => file.value?.name || '')
const dragging = ref(false)

const errorItems = computed(() => result.value?.errors || [])
const resultFigures = computed(() => result.value ? [
  { label: t('admin.proxies.dataImportCreated'), value: result.value.proxy_created },
  { label: t('admin.proxies.dataImportReused'), value: result.value.proxy_reused },
  { label: t('admin.proxies.dataImportFailedCount'), value: result.value.proxy_failed }
] : [])

watch(
  () => props.show,
  (open) => {
    if (open) {
      file.value = null
      hasImportedData.value = false
      result.value = null
      if (fileInput.value) {
        fileInput.value.value = ''
      }
    }
  }
)

const openFilePicker = () => {
  fileInput.value?.click()
}

const handleFileChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  file.value = target.files?.[0] || null
}

const handleDrop = (event: DragEvent) => {
  dragging.value = false
  if (!importing.value) file.value = event.dataTransfer?.files?.[0] || file.value
}

const handleClose = () => {
  if (importing.value) return
  if (hasImportedData.value) {
    hasImportedData.value = false
    emit('imported')
  }
  emit('close')
}

const readFileAsText = async (sourceFile: File): Promise<string> => {
  if (typeof sourceFile.text === 'function') {
    return sourceFile.text()
  }

  if (typeof sourceFile.arrayBuffer === 'function') {
    const buffer = await sourceFile.arrayBuffer()
    return new TextDecoder().decode(buffer)
  }

  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error || new Error(t('common.fileReadFailed')))
    reader.readAsText(sourceFile)
  })
}

const handleImport = async () => {
  if (!file.value) {
    appStore.showError(t('admin.proxies.dataImportSelectFile'))
    return
  }

  importing.value = true
  try {
    const text = await readFileAsText(file.value)
    const dataPayload = JSON.parse(text)

    const res = await adminAPI.proxies.importData({ data: dataPayload })

    result.value = res

    const msgParams: Record<string, unknown> = {
      proxy_created: res.proxy_created,
      proxy_reused: res.proxy_reused,
      proxy_failed: res.proxy_failed
    }

    if (res.proxy_failed > 0) {
      hasImportedData.value ||= res.proxy_created > 0 || res.proxy_reused > 0
      appStore.showError(t('admin.proxies.dataImportCompletedWithErrors', msgParams))
    } else {
      hasImportedData.value = false
      appStore.showSuccess(t('admin.proxies.dataImportSuccess', msgParams))
      emit('imported')
    }
  } catch (error: any) {
    if (error instanceof SyntaxError) {
      appStore.showError(t('admin.proxies.dataImportParseFailed'))
    } else {
      appStore.showError(error?.message || t('admin.proxies.dataImportFailed'))
    }
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.proxy-import-file { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-03); width: 100%; min-height: 144px; padding: var(--ag-pad-room); text-align: center; overflow-wrap: anywhere; }
.proxy-import-file > strong { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* A room that opens the files: its surface answers the pointer and the file held over it, its ring lies inside. */
.proxy-import-file:is(:hover, [data-over]) { background: var(--ag-hover); }
:root body .proxy-import-file:is(:focus-visible, [data-over]):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
.proxy-import-note { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* What failed and, under it, why: rows of a list, read in full. */
.proxy-import-errors { max-height: 260px; margin: 0; padding: 0; overflow-y: auto; border-top: 1px solid var(--ag-wall) !important; list-style: none; }
.proxy-import-errors > li { display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; justify-items: start; min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-pad-room); overflow-wrap: anywhere; }
.proxy-import-errors > li + li { border-top: 1px solid var(--ag-wall) !important; }
.proxy-import-errors > li > * { max-width: 100%; }
:root body .proxy-import-errors .badge:not(#ag):not(#ag) { justify-content: flex-start; white-space: normal; }
@media (max-width: 639px) { .proxy-import-errors { max-height: none; } }
</style>
