<template>
  <!-- A ledger of headers: number, name, value, cross, as free fields 8px apart. Then what adds to it, then the four values the gateway can
       fill in itself. -->
  <div class="ag-sections">
    <div v-if="rows.length" class="header-list">
    <div v-for="(row, index) in rows" :key="getHeaderOverrideRowKey(row)" class="header-row">
      <div class="ag-tool-room header-rooms">
        <span class="header-mark" aria-hidden="true">{{ index + 1 }}</span>
        <input
          v-model="row.name"
          type="text"
          class="input"
          :aria-label="t('admin.accounts.headerOverride.namePlaceholder') + ' ' + (index + 1)"
          :placeholder="t('admin.accounts.headerOverride.namePlaceholder')"
          :aria-invalid="isNameError(rowErrors[index])"
          spellcheck="false"
          autocomplete="off"
        />
        <input
          v-model="row.value"
          type="text"
          class="input"
          :aria-label="t('admin.accounts.headerOverride.valuePlaceholder') + ' ' + (index + 1)"
          :placeholder="t('admin.accounts.headerOverride.valuePlaceholder')"
          :aria-invalid="isValueError(rowErrors[index])"
          spellcheck="false"
          autocomplete="off"
          data-testid="header-override-value"
          @focus="rememberValueInput(row, $event)"
        />
        <button
          type="button"
          class="btn btn-secondary"
          :aria-label="t('admin.accounts.headerOverride.removeRow')"
          :title="t('admin.accounts.headerOverride.removeRow')"
          @click="removeRow(index)"
        >
          <Icon name="x" size="sm" />
        </button>
      </div>
      <p v-if="rowErrors[index]" class="header-line" data-testid="header-override-row-error">
        <span class="badge badge-danger">{{ t(`admin.accounts.headerOverride.${rowErrors[index]}`) }}</span>
      </p>
      <p v-else-if="rowPreviews[index]" class="header-line" data-testid="header-override-row-preview">
        <span>{{ t('admin.accounts.headerOverride.previewLabel') }}</span>
        <code>
          <span>{{ row.name.trim().toLowerCase() }}:</span>
          <template v-for="(part, partIndex) in rowPreviews[index]" :key="partIndex">
            <strong v-if="part.variable" :title="t(`admin.accounts.headerOverride.variables.${part.variable}.label`)">{{ part.text }}</strong>
            <span v-else>{{ part.text }}</span>
          </template>
        </code>
      </p>
      <p v-if="!allowVariables" class="input-hint">{{ t('admin.accounts.headerOverride.emptyValueHint') }}</p>
    </div>
    </div>

    <HeaderOverrideJsonTools :rows="rows" @update:rows="emit('update:rows', $event)">
      <button type="button" class="btn btn-secondary" @click="addRow">
        <Icon name="plus" size="sm" aria-hidden="true" />
        {{ t('admin.accounts.headerOverride.addRow') }}
      </button>
    </HeaderOverrideJsonTools>

    <!-- 身份上报变量 -->
    <SetSection v-if="allowVariables" :level="4" :title="t('admin.accounts.headerOverride.variablesTitle')" data-testid="header-override-variables">
      <div class="header-variables ag-rooms ag-frame ag-wide" data-full="4">
        <button
          v-for="variable in HEADER_OVERRIDE_VARIABLES"
          :key="variable"
          type="button"
          class="header-variable"
          :title="t(`admin.accounts.headerOverride.variables.${variable}.desc`)"
          :data-testid="`header-override-variable-${variable}`"
          @mousedown.prevent
          @click="insertVariable(variable)"
        >
          <code>{{ headerOverrideVariableToken(variable) }}</code>
          <span>{{ t(`admin.accounts.headerOverride.variables.${variable}.label`) }}</span>
        </button>
      </div>
      <div class="input-hint header-notes">
        <p>{{ t('admin.accounts.headerOverride.variablesHint') }}</p>
        <p v-for="note in VARIABLE_NOTES" :key="note">{{ t(`admin.accounts.headerOverride.variableNotes.${note}`) }}</p>
      </div>
    </SetSection>
    <p v-else class="header-line" data-testid="header-override-variables-unavailable">{{ t('admin.accounts.headerOverride.variablesUnavailable') }}</p>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import { computed, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import HeaderOverrideJsonTools from './HeaderOverrideJsonTools.vue'
import {
  HEADER_OVERRIDE_VARIABLES,
  HEADER_OVERRIDE_VARIABLE_SUGGESTED_NAMES,
  getHeaderOverrideRowErrors,
  headerOverrideHasVariable,
  headerOverrideVariableToken,
  parseHeaderOverrideTemplate,
  type HeaderOverrideRow,
  type HeaderOverrideRowError,
  type HeaderOverrideVariable
} from './credentialsBuilder'

const props = withDefaults(
  defineProps<{
    rows: HeaderOverrideRow[]
    /** 账号是否允许使用身份上报变量（仅 api_key 账号） */
    allowVariables?: boolean
  }>(),
  { allowVariables: true }
)

const emit = defineEmits<{
  (e: 'update:rows', rows: HeaderOverrideRow[]): void
}>()

const { t } = useI18n()

const VARIABLE_NOTES = ['unresolved', 'apiKeyOnly', 'websocket'] as const

/** 预览用的示例值：只为让管理员看清最终形态，不代表真实数据 */
const VARIABLE_SAMPLES: Record<HeaderOverrideVariable, string> = {
  user_id: '10086',
  api_key_id: '2048',
  group_id: '3',
  request_id: '6f1c2d3e-8a4b-4c5d-9e0f-a1b2c3d4e5f6'
}

const getHeaderOverrideRowKey = createStableObjectKeyResolver<HeaderOverrideRow>(
  'header-override-row'
)

// 行内只提示已填写名称的行：先填值后填名是正常的输入顺序，不该中途报错
// （保存时的整体校验仍会拦截"有值无名"）。
const rowErrors = computed(() =>
  getHeaderOverrideRowErrors(props.rows, { allowVariables: props.allowVariables }).map(
    (error, index) => (props.rows[index].name.trim() ? error : null)
  )
)

const NAME_ERRORS: ReadonlySet<HeaderOverrideRowError> = new Set([
  'invalidName',
  'blockedName',
  'duplicateName'
])

const isNameError = (error: HeaderOverrideRowError | null): boolean =>
  error !== null && NAME_ERRORS.has(error)
const isValueError = (error: HeaderOverrideRowError | null): boolean =>
  error !== null && !NAME_ERRORS.has(error)

interface PreviewPart {
  text: string
  variable?: HeaderOverrideVariable
}

/** 含变量的行给出"发送示例"，让替换结果一目了然 */
const rowPreviews = computed<Array<PreviewPart[] | null>>(() =>
  props.rows.map((row) => {
    const value = row.value.trim()
    if (!row.name.trim() || !headerOverrideHasVariable(value)) return null
    const parts = parseHeaderOverrideTemplate(value)
    if (!parts) return null
    const preview: PreviewPart[] = [{ text: ' ' }]
    for (const part of parts) {
      preview.push(
        part.kind === 'variable'
          ? { text: VARIABLE_SAMPLES[part.name], variable: part.name }
          : { text: part.text }
      )
    }
    return preview
  })
)

// 当前聚焦的值输入框。变量按钮用 mousedown.prevent 保住焦点，
// 因此"点击时焦点仍在某个值输入框"就等价于"用户想插到这里"。
let focusedValueRow: HeaderOverrideRow | null = null
let focusedValueInput: HTMLInputElement | null = null

const rememberValueInput = (row: HeaderOverrideRow, event: FocusEvent) => {
  focusedValueRow = row
  focusedValueInput = event.target as HTMLInputElement
}

const insertVariable = async (variable: HeaderOverrideVariable) => {
  const token = headerOverrideVariableToken(variable)
  const row = focusedValueRow
  const input = focusedValueInput
  if (!row || !input || document.activeElement !== input || !props.rows.includes(row)) {
    // 没有正在编辑的值输入框：新增一行，带上建议的请求头名。
    // 建议名已被占用时：同值视为已添加（连点不产生重名行），否则留空名称由管理员自行命名。
    const suggested = HEADER_OVERRIDE_VARIABLE_SUGGESTED_NAMES[variable]
    const existing = props.rows.find((item) => item.name.trim().toLowerCase() === suggested)
    if (existing?.value.trim() === token) return
    emit('update:rows', [...props.rows, { name: existing ? '' : suggested, value: token }])
    return
  }
  const current = row.value
  const start = Math.min(input.selectionStart ?? current.length, current.length)
  const end = Math.min(input.selectionEnd ?? current.length, current.length)
  row.value = current.slice(0, start) + token + current.slice(end)
  if (!row.name.trim()) row.name = HEADER_OVERRIDE_VARIABLE_SUGGESTED_NAMES[variable]
  const caret = start + token.length
  await nextTick()
  if (input.isConnected) input.setSelectionRange(caret, caret)
}

const addRow = () => {
  emit('update:rows', [...props.rows, { name: '', value: '' }])
}

const removeRow = (index: number) => {
  emit('update:rows', props.rows.filter((_, i) => i !== index))
}
</script>

<style scoped>
.header-list { container: header-list / inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-set); padding: var(--ag-space-05) var(--ag-pad-room); }
/* Straight under the section's title the title gives the air. */
.ag-title-card + .ag-form-bare > .ag-sections > .header-list:first-child { padding-top: 0; }
/* On a narrow list a header takes two lines: the headers then stand 16px apart. */
@container header-list (max-width: 30rem) { .header-row + .header-row { padding-top: var(--ag-space-03); } }
.header-row { container: header-row / inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-help); }
:root body .header-rooms.ag-tool-room:not(#ag) { grid-template-columns: var(--ag-control) minmax(0, 1fr) minmax(0, 1fr) var(--ag-control); }
.header-mark { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
:root body .header-rooms > .input:not(#ag):not(#ag) { text-overflow: ellipsis; }
.header-line { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-space-03); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.ag-sections > .header-line { padding: var(--ag-space-04) var(--ag-pad-room); text-wrap: balance; }
.header-variable { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 56px; padding: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
.header-variable > code { font-weight: 600; }
.header-variable:hover { background: var(--ag-hover) !important; }
.header-variable:focus-visible { outline-offset: -4px; }
.header-notes > p { margin: 0; }
.header-notes > p + p { margin-top: var(--ag-space-03); }
@container header-row (max-width: 30rem) {
  :root body .header-rooms.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: var(--ag-control) minmax(0, 1fr) var(--ag-control); }
  :root body .header-rooms > .header-mark:not(#ag):not(#ag) { grid-area: 1 / 1 / 3 / 2 !important; }
  :root body .header-rooms > .btn:not(#ag):not(#ag) { grid-area: 1 / 3 / 3 / 4 !important; height: 100% !important; }
}
</style>
