<template>
  <!-- The file is one room, to press or to drop on; what importing does stands under it; afterwards what came of it. -->
  <BaseDialog :show="show" :title="t('admin.accounts.dataImportTitle')" width="normal" close-on-click-outside @close="handleClose">
    <form id="import-data-form" @submit.prevent="handleImport">
      <div class="ag-sections">
        <button
          type="button"
          class="ag-import-drop"
          :data-over="dragActive ? '' : undefined"
          :title="fileListTitle || undefined"
          @click="openFilePicker"
          @dragenter.prevent="handleDragEnter"
          @dragover.prevent
          @dragleave.prevent="handleDragLeave"
          @drop.prevent="handleDrop"
        >
          <Icon name="upload" size="lg" aria-hidden="true" />
          <strong>{{ selectedFilesLabel || t('admin.accounts.dataImportPick') }}</strong>
          <span v-if="files.length > 1">{{ fileListTitle }}</span>
        </button>
        <input ref="fileInput" type="file" class="hidden" accept="application/json,.json" multiple :aria-label="t('common.chooseFile')" @change="handleFileChange" />
        <p v-if="!result" class="ag-import-note">{{ t('admin.accounts.dataImportWarning') }}</p>

        <SetSection v-if="result" :title="t('admin.accounts.dataImportResult')" bare>
          <dl class="ag-figures ag-rooms" style="--ag-rooms: 2">
            <!-- Twin rooms: when one has something to add, both keep the line for it. -->
            <div v-for="room in resultRooms" :key="room.label">
              <dt>{{ room.label }}</dt><dd>{{ room.created }}</dd>
              <dd v-if="resultHasNotes" class="ag-figure-note ag-import-aside">
                <span v-if="room.reused">{{ t('admin.accounts.importReused', { count: room.reused }) }}</span>
                <span v-if="room.failed" class="badge badge-danger">{{ t('admin.accounts.importFailed', { count: room.failed }) }}</span>
              </dd>
            </div>
          </dl>
        </SetSection>
        <SetSection v-if="errorItems.length" :title="t('admin.accounts.dataImportErrors')" bare>
          <ul class="ag-rooms ag-import-errors" style="--ag-rooms: 1">
            <li v-for="(item, idx) in errorItems" :key="idx">
              <span>{{ t(item.kind === 'proxy' ? 'admin.accounts.columns.proxy' : 'admin.accounts.account') }}</span><span>{{ item.name || item.proxy_key || '—' }}</span><span>{{ item.message }}</span>
            </li>
          </ul>
        </SetSection>
      </div>
    </form>

    <template #footer>
      <button class="btn btn-secondary" type="button" :disabled="importing" @click="handleClose">{{ t(result ? 'common.close' : 'common.cancel') }}</button>
      <!-- The server creates accounts anew each time, so after some came in a second press would make them twice: choosing the
           file again is the way to mean it. Where none came in, pressing again is a new try. -->
      <button class="btn btn-primary" type="submit" form="import-data-form" :disabled="importing || Boolean(result?.account_created)">
        {{ importing ? t('admin.accounts.dataImporting') : t('admin.accounts.dataImportButton') }}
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
import type { AdminDataImportResult, AdminDataPayload } from '@/types'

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
const files = ref<File[]>([])
const dragDepth = ref(0)
const dragActive = computed(() => dragDepth.value > 0)
const hasCreatedData = ref(false)
const result = ref<AdminDataImportResult | null>(null)

const fileInput = ref<HTMLInputElement | null>(null)
const selectedFilesLabel = computed(() => {
  if (files.value.length === 0) return ''
  if (files.value.length === 1) return files.value[0]?.name || ''
  return t('admin.accounts.selectedCount', { count: files.value.length })
})
const fileListTitle = computed(() => files.value.map((item) => item.name).join(', '))

const errorItems = computed(() => result.value?.errors || [])
const resultRooms = computed(() => result.value ? [
  { label: t('admin.accounts.importedAccounts'), created: result.value.account_created, reused: 0, failed: result.value.account_failed },
  { label: t('admin.accounts.importedProxies'), created: result.value.proxy_created, reused: result.value.proxy_reused, failed: result.value.proxy_failed }
] : [])
const resultHasNotes = computed(() => resultRooms.value.some((room) => room.reused || room.failed))

watch(
  () => props.show,
  (open) => {
    if (open) {
      files.value = []
      dragDepth.value = 0
      hasCreatedData.value = false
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
  setSelectedFiles(target.files)
  target.value = ''
}

const handleClose = () => {
  if (importing.value) return
  if (hasCreatedData.value) {
    hasCreatedData.value = false
    emit('imported')
  }
  emit('close')
}

const isJsonFile = (sourceFile: File) => {
  const name = sourceFile.name.toLowerCase()
  return name.endsWith('.json') || sourceFile.type === 'application/json'
}

const setSelectedFiles = (sourceFiles: FileList | File[] | null | undefined) => {
  if (importing.value) return
  const incoming = Array.from(sourceFiles || [])
  const picked = incoming.filter(isJsonFile)
  if (!picked.length) {
    appStore.showError(t('admin.accounts.dataImportSelectFile'))
    return
  }
  if (picked.length < incoming.length) {
    appStore.showWarning(
      t('admin.accounts.dataImportIgnoredFiles', { count: incoming.length - picked.length })
    )
  }
  files.value = picked
  result.value = null
}

const handleDragEnter = () => {
  if (importing.value) return
  dragDepth.value += 1
}

const handleDragLeave = () => {
  dragDepth.value = Math.max(0, dragDepth.value - 1)
}

const handleDrop = (event: DragEvent) => {
  dragDepth.value = 0
  if (importing.value) return
  setSelectedFiles(event.dataTransfer?.files)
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
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'))
    reader.readAsText(sourceFile)
  })
}

const SUPPORTED_DATA_TYPES = ['sub2api-data', 'sub2api-bundle']
const SUPPORTED_DATA_VERSION = 1

// 与后端 validateDataHeader 对齐:合并前逐文件校验,避免坏文件混入合并 payload 后
// 报错无法定位来源,或绕过后端本会对单文件做的 type/version 检查。
const isValidDataPayload = (payload: unknown): payload is AdminDataPayload => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false
  const candidate = payload as Record<string, unknown>
  if (
    candidate.type !== undefined &&
    candidate.type !== '' &&
    !SUPPORTED_DATA_TYPES.includes(candidate.type as string)
  ) {
    return false
  }
  if (
    candidate.version !== undefined &&
    candidate.version !== 0 &&
    candidate.version !== SUPPORTED_DATA_VERSION
  ) {
    return false
  }
  return Array.isArray(candidate.proxies) && Array.isArray(candidate.accounts)
}

const mergeDataPayloads = (payloads: AdminDataPayload[]): AdminDataPayload => {
  const [firstPayload] = payloads
  if (payloads.length === 1 && firstPayload) return firstPayload

  return {
    type: payloads.find((item) => typeof item.type === 'string')?.type,
    version: payloads.find((item) => typeof item.version === 'number')?.version,
    exported_at: new Date().toISOString(),
    proxies: payloads.flatMap((item) => item.proxies),
    accounts: payloads.flatMap((item) => item.accounts),
    skipped_shadows: payloads.reduce((sum, item) => {
      const count = Number(item.skipped_shadows || 0)
      return Number.isFinite(count) ? sum + count : sum
    }, 0)
  }
}

const handleImport = async () => {
  if (files.value.length === 0) {
    appStore.showError(t('admin.accounts.dataImportSelectFile'))
    return
  }

  importing.value = true
  try {
    const dataPayloads: AdminDataPayload[] = []
    for (const sourceFile of files.value) {
      let parsed: unknown
      try {
        parsed = JSON.parse(await readFileAsText(sourceFile))
      } catch {
        appStore.showError(
          t('admin.accounts.dataImportParseFailedFile', { name: sourceFile.name })
        )
        return
      }
      if (!isValidDataPayload(parsed)) {
        appStore.showError(t('admin.accounts.dataImportInvalidFile', { name: sourceFile.name }))
        return
      }
      dataPayloads.push(parsed)
    }
    const dataPayload = mergeDataPayloads(dataPayloads)

    const res = await adminAPI.accounts.importData({
      data: dataPayload,
      skip_default_group_bind: true
    })

    result.value = res

    const msgParams: Record<string, unknown> = {
      account_created: res.account_created,
      account_failed: res.account_failed,
      proxy_created: res.proxy_created,
      proxy_reused: res.proxy_reused,
      proxy_failed: res.proxy_failed,
    }
    if (res.account_failed > 0 || res.proxy_failed > 0) {
      // 部分成功也创建了数据;弹窗关闭时通过 imported 通知父组件刷新列表
      if (res.account_created > 0 || res.proxy_created > 0) {
        hasCreatedData.value = true
      }
      appStore.showError(t('admin.accounts.dataImportCompletedWithErrors', msgParams))
    } else {
      appStore.showSuccess(t('admin.accounts.dataImportSuccess', msgParams))
      emit('imported')
    }
  } catch (error: any) {
    appStore.showError(error?.message || t('admin.accounts.dataImportFailed'))
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.ag-import-drop { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-03); width: 100%; min-height: 144px; padding: var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.ag-import-drop > strong { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.ag-import-drop:hover { background: var(--ag-hover); }
.ag-import-drop:focus-visible { outline-offset: -4px; }
.ag-import-drop[data-over] { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -8px; }
.ag-import-note { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
.ag-import-aside { display: flex; justify-content: center; gap: var(--ag-space-04); min-height: 20px; }
:root body .ag-import-aside.ag-import-aside:not(#ag):not(#ag) { line-height: var(--ag-lead-body); }
/* A failure is a row like any other: what it was, its name, the reason at the right wall; on a phone the reason stands under the name.
   Four rows and a half: the half says there are more. */
.ag-import-errors { max-height: calc(var(--ag-band) * 4.5); margin: 0; padding: 0; overflow-y: auto; list-style: none; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-import-errors > li { display: grid; grid-template-columns: 4rem repeat(2, minmax(0, 1fr)); align-items: center; column-gap: var(--ag-space-05); min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-pad-room); overflow-wrap: anywhere; }
.ag-import-errors > li > :nth-child(2) { font-weight: 600; }
.ag-import-errors > li > :last-child { text-align: right; }
@media (max-width: 767px) {
  .ag-import-errors { max-height: none; }
  .ag-import-errors > li { grid-template-columns: 4rem minmax(0, 1fr); align-content: center; min-height: var(--ag-row-list-tall); }
  .ag-import-errors > li > :last-child { grid-column: 2; text-align: left; }
}
</style>
