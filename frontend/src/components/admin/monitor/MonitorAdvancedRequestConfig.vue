<template>
  <!-- What a probe sends beyond the adapter's own request: headers, one row each on the title card's lines, and the body. -->
  <div class="ag-sections">
    <SetSection :title="t('admin.channelMonitor.advanced.headers')" bare>
      <template #left />
      <template #right><button type="button" class="btn btn-secondary" @click="addRow">{{ t('admin.channelMonitor.advanced.headerAddRow') }}</button></template>
      <div class="ag-sections">
        <div v-for="(row, i) in headerRows" :key="i" class="monitor-header-row">
          <input
            :aria-label="t('admin.channelMonitor.advanced.headerNamePlaceholder') + ' ' + (i + 1)"
            v-model="row.name"
            type="text"
            spellcheck="false"
            :placeholder="t('admin.channelMonitor.advanced.headerNamePlaceholder')"
            class="input"
            @blur="commitHeaders"
          />
          <input
            :aria-label="t('admin.channelMonitor.advanced.headerValuePlaceholder') + ' ' + (i + 1)"
            v-model="row.value"
            type="text"
            spellcheck="false"
            :placeholder="t('admin.channelMonitor.advanced.headerValuePlaceholder')"
            class="input"
            @blur="commitHeaders"
          />
          <!-- A lone empty row has nothing to delete. -->
          <button v-if="headerRows.length > 1 || row.name || row.value" type="button" class="btn btn-secondary" :aria-label="`${t('common.delete')} ${row.name || i + 1}`" @click="removeRow(i)">{{ t('common.delete') }}</button>
          <span v-else aria-hidden="true" />
        </div>
        <p v-if="headersError" class="monitor-config-line" role="alert"><StatusMark state="bad" />{{ headersError }}</p>
      </div>
      <p v-if="!headersError" class="input-hint">{{ t('admin.channelMonitor.advanced.headersHint') }}</p>
    </SetSection>

    <SetSection :title="t('admin.channelMonitor.advanced.bodyMode')" bare>
      <template #left />
      <template v-if="bodyOverrideMode !== 'off'" #right>
        <button type="button" class="btn btn-secondary" :disabled="!bodyText.trim()" @click="formatBody">{{ t('admin.channelMonitor.advanced.bodyJsonFormat') }}</button>
      </template>
      <div class="ag-sections">
        <div class="ag-choice-grid ag-rooms" style="--ag-rooms: 3" role="group" :aria-label="t('admin.channelMonitor.advanced.bodyMode')">
          <ChoiceButton v-for="opt in bodyModeOptions" :key="opt.value" :label="opt.label" :selected="bodyOverrideMode === opt.value" @click="updateBodyMode(opt.value)" />
        </div>
        <template v-if="bodyOverrideMode !== 'off'">
          <!-- What the mode does to the check itself is read before the JSON is written. -->
          <p class="monitor-config-line">{{ bodyModeHint }}</p>
          <div class="monitor-config-body">
            <label :for="`${fieldId}-body-text`" class="sr-only">{{ t('admin.channelMonitor.advanced.bodyJson') }}</label>
            <textarea
              :id="`${fieldId}-body-text`"
              v-model="bodyText"
              rows="10"
              :placeholder="bodyPlaceholder"
              class="input"
              spellcheck="false"
              :aria-invalid="bodyError ? true : undefined"
              @blur="commitBody"
            />
            <p v-if="!bodyError" class="input-hint">{{ t('admin.channelMonitor.advanced.bodyJsonHint') }}</p>
          </div>
          <p v-if="bodyError" class="monitor-config-line" role="alert"><StatusMark state="bad" />{{ bodyError }}</p>
        </template>
      </div>
      <p v-if="bodyOverrideMode === 'off'" class="input-hint">{{ bodyModeHint }}</p>
    </SetSection>
  </div>
</template>

<script setup lang="ts">
import { useId, computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { APIMode, BodyOverrideMode, Provider } from '@/api/admin/channelMonitor'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import {
  API_MODE_RESPONSES,
  DEFAULT_GROK_MODEL,
  PROVIDER_GROK,
  PROVIDER_OPENAI,
} from '@/constants/channelMonitor'

const fieldId = useId()

const props = defineProps<{
  provider?: Provider
  apiMode?: APIMode
  extraHeaders: Record<string, string>
  bodyOverrideMode: BodyOverrideMode
  bodyOverride: Record<string, unknown> | null
}>()

const emit = defineEmits<{
  (e: 'update:extraHeaders', value: Record<string, string>): void
  (e: 'update:bodyOverrideMode', value: BodyOverrideMode): void
  (e: 'update:bodyOverride', value: Record<string, unknown> | null): void
}>()

const { t } = useI18n()

// ---- Headers key-value rows ----
interface HeaderRow {
  name: string
  value: string
}

const headerRows = ref<HeaderRow[]>(toRows(props.extraHeaders))
const headersError = ref('')

watch(
  () => props.extraHeaders,
  (v) => {
    // 外部重置时（切换平台 / 应用模板）同步行。
    // 同值不回写，避免每次 commit 都把行重排。
    if (!isSameHeaderMap(toMap(headerRows.value), v)) {
      headerRows.value = toRows(v)
    }
    headersError.value = ''
  },
)

function toRows(h: Record<string, string>): HeaderRow[] {
  const entries = Object.entries(h || {})
  if (entries.length === 0) return [{ name: '', value: '' }]
  return entries.map(([name, value]) => ({ name, value }))
}

function toMap(rows: HeaderRow[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of rows) {
    const name = row.name.trim()
    if (name === '') continue
    out[name] = row.value
  }
  return out
}

function isSameHeaderMap(a: Record<string, string>, b: Record<string, string>): boolean {
  const ak = Object.keys(a)
  const bk = Object.keys(b || {})
  if (ak.length !== bk.length) return false
  for (const k of ak) {
    if (a[k] !== b[k]) return false
  }
  return true
}

function commitHeaders() {
  // 空白 name + 空白 value 的行允许保留作为"占位新行"，不报错；
  // name 非空但 value 为空（或反之）都视为用户正在编辑，同样不报错。
  // 只在 name 里含冒号这种明显不合法时兜一下。
  for (const row of headerRows.value) {
    const name = row.name.trim()
    if (name === '') continue
    if (name.includes(':') || /\s/.test(name)) {
      headersError.value = t('admin.channelMonitor.advanced.headerNameInvalid', { name })
      return
    }
  }
  headersError.value = ''
  emit('update:extraHeaders', toMap(headerRows.value))
}

function addRow() {
  headerRows.value.push({ name: '', value: '' })
}

function removeRow(index: number) {
  headerRows.value.splice(index, 1)
  if (headerRows.value.length === 0) {
    headerRows.value.push({ name: '', value: '' })
  }
  commitHeaders()
}

// ---- Body mode + JSON ----
const bodyText = ref(serializeBody(props.bodyOverride))
const bodyError = ref('')

watch(
  () => props.bodyOverride,
  (v) => {
    bodyText.value = serializeBody(v)
    bodyError.value = ''
  },
)

function commitBody() {
  if (props.bodyOverrideMode === 'off') {
    return
  }
  const trimmed = bodyText.value.trim()
  if (trimmed === '') {
    emit('update:bodyOverride', null)
    bodyError.value = ''
    return
  }
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      bodyError.value = t('admin.channelMonitor.advanced.bodyJsonObjectError')
      return
    }
    emit('update:bodyOverride', parsed as Record<string, unknown>)
    bodyError.value = ''
  } catch (e) {
    bodyError.value =
      t('admin.channelMonitor.advanced.bodyJsonError') +
      ': ' +
      (e instanceof Error ? e.message : String(e))
  }
}

function formatBody() {
  const trimmed = bodyText.value.trim()
  if (trimmed === '') return
  try {
    const parsed = JSON.parse(trimmed)
    bodyText.value = JSON.stringify(parsed, null, 2)
    bodyError.value = ''
    // 同步把校验过的对象提交，避免格式化后焦点未移走时父组件读到旧值
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      emit('update:bodyOverride', parsed as Record<string, unknown>)
    }
  } catch (e) {
    bodyError.value =
      t('admin.channelMonitor.advanced.bodyJsonError') +
      ': ' +
      (e instanceof Error ? e.message : String(e))
  }
}

function serializeBody(body: Record<string, unknown> | null): string {
  if (!body || Object.keys(body).length === 0) return ''
  return JSON.stringify(body, null, 2)
}

function updateBodyMode(mode: BodyOverrideMode) {
  emit('update:bodyOverrideMode', mode)
  // 切换到 off 时清掉 body（提示用户）
  if (mode === 'off') {
    emit('update:bodyOverride', null)
  }
}

const bodyModeOptions = computed<{ value: BodyOverrideMode; label: string }[]>(() => [
  { value: 'off', label: t('admin.channelMonitor.advanced.bodyModeOff') },
  { value: 'merge', label: t('admin.channelMonitor.advanced.bodyModeMerge') },
  { value: 'replace', label: t('admin.channelMonitor.advanced.bodyModeReplace') },
])

const bodyModeHint = computed(() => {
  switch (props.bodyOverrideMode) {
    case 'merge':
      return t('admin.channelMonitor.advanced.bodyModeHintMerge')
    case 'replace':
      return t('admin.channelMonitor.advanced.bodyModeHintReplace')
    default:
      return t('admin.channelMonitor.advanced.bodyModeHintOff')
  }
})

const bodyPlaceholder = computed(() => {
  if (props.provider === PROVIDER_OPENAI && props.apiMode === API_MODE_RESPONSES) {
    if (props.bodyOverrideMode === 'merge') {
      return '{\n  "max_output_tokens": 20\n}'
    }
    return '{\n  "model": "gpt-4o-mini",\n  "instructions": "You are a health check endpoint. Reply briefly.",\n  "input": "Reply with exactly: ok",\n  "max_output_tokens": 20,\n  "stream": false\n}'
  }
  if (props.provider === PROVIDER_OPENAI || props.provider === PROVIDER_GROK) {
    if (props.bodyOverrideMode === 'merge') {
      return '{\n  "max_tokens": 20\n}'
    }
    const model = props.provider === PROVIDER_GROK ? DEFAULT_GROK_MODEL : 'gpt-4o-mini'
    return `{\n  "model": "${model}",\n  "messages": [{"role":"user","content":"Reply with exactly: ok"}],\n  "max_tokens": 20,\n  "stream": false\n}`
  }
  if (props.bodyOverrideMode === 'merge') {
    return '{\n  "system": "You are Claude Code..."\n}'
  }
  return '{\n  "model": "claude-x",\n  "messages": [{"role":"user","content":"hi"}],\n  "max_tokens": 10\n}'
})
</script>

<style scoped>
/* A header is a row on the title card's own lines: name, value, delete. */
.monitor-header-row { display: grid; grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); gap: var(--ag-gap-wall); background: var(--ag-wall) !important; }
.monitor-header-row > * { min-width: 0; background: var(--ag-paper); }
:root body .monitor-header-row > .input:not(#ag):not(#ag) { width: 100%; height: var(--ag-band); margin: 0; padding: 0 var(--ag-pad-x); border: 0 !important; }
:root body .monitor-header-row > .input:focus:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-2 * var(--ag-focus)); }
:root body .monitor-header-row > .btn:not(#ag) { justify-content: center; width: 100%; height: var(--ag-band); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); }
:root body .monitor-config-line:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
:root body .monitor-config-body > textarea:not(#ag):not(#ag) { display: block; width: 100%; height: calc(var(--ag-size-xl) * 4); margin: 0; padding: var(--ag-space-04) var(--ag-space-06); border: 0 !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: pre; overflow: auto; overflow-wrap: normal; resize: vertical; }
:root body .monitor-config-body > textarea:focus:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-2 * var(--ag-focus)); }
@media (max-width: 767px) {
  /* Name and its delete share a line, the value takes the next. */
  .monitor-header-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .monitor-header-row > :nth-child(2) { grid-row: 2; grid-column: 1 / -1; }
}
</style>
