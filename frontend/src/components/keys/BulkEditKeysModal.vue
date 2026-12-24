<template>
  <BaseDialog
    :show="show"
    :title="t('keys.bulkEdit.title')"
    width="normal"
    :close-on-escape="!submitting"
    :show-close-button="!submitting"
    @close="close"
  >
    <!-- A ledger: the field in the left half, its new value in the right. A field that is not ticked keeps what it has, and
         ticking one never moves another out of its column. -->
    <form id="bulk-edit-keys-form" @submit.prevent="submit">
      <div class="ag-sections">
        <fieldset :disabled="submitting" class="bulk-ledger">
          <div v-for="field in fields" :key="field.key" class="ag-rooms" :data-field="field.key">
            <label class="bulk-name">
              <input v-model="enabled[field.key]" type="checkbox" class="checkbox" :data-test="`enable-${field.test}`" />
              {{ t(field.label) }}
            </label>
            <div class="bulk-value" :data-money="field.kind === 'limit' || undefined">
              <template v-if="enabled[field.key]">
                <Select
                  v-if="field.key === 'group_id'"
                  v-model="groupId"
                  :options="groupOptions"
                  :placeholder="t('keys.selectGroup')"
                  :disabled="submitting"
                  :aria-label="t(field.label)"
                  :aria-describedby="needs[field.key] && `bulk-${field.key}-line`"
                  searchable
                  data-test="group-input"
                />
                <Select
                  v-else-if="field.key === 'status'"
                  v-model="status"
                  :options="statusOptions"
                  :disabled="submitting"
                  :aria-label="t(field.label)"
                  data-test="status-input"
                />
                <CurrencyInput
                  v-else-if="field.kind === 'limit'"
                  v-model="limits[field.key]"
                  type="number"
                  min="0"
                  step="any"
                  required
                  class="input"
                  :placeholder="t('keys.bulkEdit.limitPlaceholder')"
                  :aria-label="t(field.label)"
                  :aria-invalid="needs[field.key]?.wrong || undefined"
                  :aria-describedby="`bulk-${field.key}-line`"
                  :data-test="`${field.key}-input`"
                />
                <div v-else-if="field.key === 'expires_at'" class="bulk-expiry">
                  <label class="bulk-never">
                    <input v-model="neverExpires" type="checkbox" class="checkbox" data-test="never-expires" />
                    {{ t('keys.noExpiration') }}
                  </label>
                  <input
                    v-if="!neverExpires"
                    v-model="expirationDate"
                    type="datetime-local"
                    required
                    class="input"
                    :aria-label="t('keys.expirationDate')"
                    :aria-describedby="needs[field.key] && `bulk-${field.key}-line`"
                    data-test="expiration-input"
                  />
                </div>
                <div v-else class="bulk-list">
                  <textarea
                    v-model="ipLists[field.key]"
                    rows="3"
                    class="input font-mono"
                    :aria-label="t(field.label)"
                    :data-test="`${field.key}-input`"
                  />
                  <p class="input-hint" data-keep>{{ t('keys.bulkEdit.ipHint') }}</p>
                </div>
                <!-- One line under a field: what its value means, or in its place what is wrong with it. An empty group says so itself. -->
                <p v-if="field.kind === 'limit' && !needs[field.key]?.wrong" :id="`bulk-${field.key}-line`" class="input-hint" data-keep>{{ t('keys.bulkEdit.limitHint') }}</p>
                <p v-else-if="needs[field.key]" :id="`bulk-${field.key}-line`" role="alert" :class="needs[field.key]?.wrong ? 'input-error-text' : field.key === 'group_id' ? 'sr-only' : 'input-hint'">{{ needs[field.key]?.text }}</p>
              </template>
            </div>
          </div>
        </fieldset>

        <div v-if="individualReview.length" role="alert" class="bulk-alert">
          <p>{{ t('keys.bulkEdit.individualReview') }}</p>
          <ul>
            <li v-for="key in individualReview" :key="key.id">#{{ key.id }} {{ key.name }}</li>
          </ul>
        </div>
        <div v-if="failures.length" role="alert" class="bulk-alert">
          <p>{{ t('keys.bulkEdit.failureHint') }}</p>
          <ul>
            <li v-for="failure in failures" :key="failure.id">#{{ failure.id }} {{ failure.name }}: {{ failure.message }}</li>
          </ul>
        </div>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="close">
        {{ individualReview.length && !pendingKeys.length ? t('common.close') : t('common.cancel') }}
      </button>
      <button
        v-if="pendingKeys.length"
        type="submit"
        form="bulk-edit-keys-form"
        class="btn btn-primary"
        :disabled="!canSubmit"
        data-test="submit"
      >
        {{ submitting ? t('keys.saving') : t('keys.bulkEdit.apply', { count: pendingKeys.length }, pendingKeys.length) }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { keysAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import type { ApiKey, Group, UpdateApiKeyRequest } from '@/types'

type SelectedKey = Pick<ApiKey, 'id' | 'name'>
type LimitField = 'quota' | 'rate_limit_5h' | 'rate_limit_1d' | 'rate_limit_7d'
type IPField = 'ip_whitelist' | 'ip_blacklist'
type EditableField = LimitField | IPField | 'group_id' | 'status' | 'expires_at'

const props = defineProps<{
  show: boolean
  selectedKeys: SelectedKey[]
  groups: Group[]
}>()
const emit = defineEmits<{
  close: []
  updated: [succeededIds: number[]]
}>()

const { t } = useI18n()
const appStore = useAppStore()
const submitting = ref(false)
const pendingKeys = ref<SelectedKey[]>([])
const individualReview = ref<SelectedKey[]>([])
const failures = ref<Array<{ id: number; name: string; message: string }>>([])
const enabled = reactive<Record<EditableField, boolean>>({
  group_id: false,
  status: false,
  quota: false,
  rate_limit_5h: false,
  rate_limit_1d: false,
  rate_limit_7d: false,
  expires_at: false,
  ip_whitelist: false,
  ip_blacklist: false
})
const groupId = ref<number | null>(null)
const status = ref<'active' | 'inactive'>('active')
const limits = reactive<Record<LimitField, string | number>>({
  quota: '', rate_limit_5h: '', rate_limit_1d: '', rate_limit_7d: ''
})
const ipLists = reactive<Record<IPField, string>>({ ip_whitelist: '', ip_blacklist: '' })
const neverExpires = ref(false)
const expirationDate = ref('')
const limitFields: Array<{ key: LimitField; label: string }> = [
  { key: 'quota', label: 'keys.quotaLimit' },
  { key: 'rate_limit_5h', label: 'keys.rateLimit5h' },
  { key: 'rate_limit_1d', label: 'keys.rateLimit1d' },
  { key: 'rate_limit_7d', label: 'keys.rateLimit7d' }
]
const ipFields: Array<{ key: IPField; label: string }> = [
  { key: 'ip_whitelist', label: 'keys.ipWhitelist' },
  { key: 'ip_blacklist', label: 'keys.ipBlacklist' }
]
// The rows of the ledger, in the order of the key's own dialog.
type LedgerRow = { label: string; test: string } & (
  | { key: 'group_id' | 'status' | 'expires_at'; kind: 'choice' }
  | { key: LimitField; kind: 'limit' }
  | { key: IPField; kind: 'list' }
)
const fields: LedgerRow[] = [
  { key: 'group_id', kind: 'choice', label: 'keys.groupLabel', test: 'group' },
  { key: 'status', kind: 'choice', label: 'keys.statusLabel', test: 'status' },
  ...limitFields.map((field): LedgerRow => ({ ...field, kind: 'limit', test: field.key })),
  { key: 'expires_at', kind: 'choice', label: 'keys.expiration', test: 'expiration' },
  ...ipFields.map((field): LedgerRow => ({ ...field, kind: 'list', test: field.key }))
]
const groupOptions = computed(() => props.groups.filter(group => !isManagedOpenClawGroup(group.name)).map((group) => ({ value: group.id, label: group.name })))
const statusOptions = computed(() => [
  { value: 'active', label: t('keys.enable') },
  { value: 'inactive', label: t('keys.disable') }
])

/** What a ticked field still needs before anything can be sent; `wrong` once it holds a value that cannot be used. */
const needs = computed(() => {
  const needed: Partial<Record<EditableField, { text: string; wrong: boolean }>> = {}
  if (enabled.group_id && !props.groups.some((group) => group.id === groupId.value)) {
    needed.group_id = { text: t('keys.groupRequired'), wrong: groupId.value !== null }
  }
  for (const { key } of limitFields) {
    if (!enabled[key]) continue
    const value = String(limits[key]).trim()
    if (!value || !Number.isFinite(Number(value)) || Number(value) < 0) {
      needed[key] = { text: t('keys.bulkEdit.invalidLimit'), wrong: value !== '' }
    }
  }
  if (enabled.expires_at && !neverExpires.value && !Number.isFinite(Date.parse(expirationDate.value))) {
    needed.expires_at = { text: t('keys.bulkEdit.invalidExpiration'), wrong: false }
  }
  return needed
})
const canSubmit = computed(() =>
  pendingKeys.value.length > 0 && Object.values(enabled).some(Boolean)
  && !Object.keys(needs.value).length && !submitting.value
)

watch(() => props.show, (show) => {
  if (!show) return
  pendingKeys.value = props.selectedKeys.map(({ id, name }) => ({ id, name }))
  failures.value = []
  individualReview.value = []
  for (const field of Object.keys(enabled) as EditableField[]) enabled[field] = false
  for (const { key } of limitFields) limits[key] = ''
  for (const { key } of ipFields) ipLists[key] = ''
  groupId.value = null
  status.value = 'active'
  neverExpires.value = false
  expirationDate.value = ''
}, { immediate: true })

const close = () => {
  if (!submitting.value) emit('close')
}

const errorMessage = (error: unknown): string => {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : t('keys.failedToSave')
}

const submit = async () => {
  if (!canSubmit.value) return
  const updates: UpdateApiKeyRequest = {}
  if (enabled.group_id) updates.group_id = groupId.value
  if (enabled.status) updates.status = status.value
  for (const { key } of limitFields) {
    if (enabled[key]) updates[key] = Number(limits[key])
  }
  for (const { key } of ipFields) {
    if (enabled[key]) updates[key] = ipLists[key].split('\n').map((ip) => ip.trim()).filter(Boolean)
  }
  if (enabled.expires_at) {
    updates.expires_at = neverExpires.value ? '' : new Date(expirationDate.value).toISOString()
  }

  submitting.value = true
  try {
    const result = await keysAPI.bulkUpdate(pendingKeys.value.map((key) => key.id), updates)
    const retryable: typeof failures.value = []
    for (const { id, error } of result.failures) {
      const name = pendingKeys.value.find(key => key.id === id)?.name ?? ''
      const cause = error as { reason?: string; code?: string } | null
      if (cause?.reason === 'API_KEY_LIMITS_CHANGED' || cause?.code === 'API_KEY_LIMITS_CHANGED') {
        individualReview.value.push({ id, name })
      } else {
        retryable.push({ id, name, message: errorMessage(error) })
      }
    }
    failures.value = retryable
    const failedIds = new Set(retryable.map(({ id }) => id))
    pendingKeys.value = pendingKeys.value.filter(key => failedIds.has(key.id))
    if (result.succeededIds.length) emit('updated', result.succeededIds)
    if (failures.value.length || individualReview.value.length) {
      appStore.showError(t('keys.bulkEdit.partialFailure', {
        success: result.succeededIds.length, failed: failures.value.length + individualReview.value.length
      }))
    } else {
      appStore.showSuccess(t('keys.bulkEdit.success', { count: result.succeededIds.length }))
      emit('close')
    }
  } catch (error) {
    appStore.showError(errorMessage(error))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
/* A ledger of rows: the field's name at the left wall; ticked, its new value on the right half. A field that keeps what it has
   is its name alone, open space beside it and no empty room. */
.bulk-ledger { display: grid; gap: 1px; min-width: 0; margin: 0; padding: 0; background: var(--ag-wall); }
:root body .bulk-ledger > .ag-rooms:not(#ag) { gap: 0 var(--ag-gap-column); background: var(--ag-paper) !important; }
.bulk-name { display: flex; align-items: center; align-self: start; gap: var(--ag-gap-icon); min-height: var(--ag-band); padding-inline-start: var(--ag-pad-room); cursor: pointer; }
.bulk-name:has(:checked) { font-weight: 600; }
.bulk-value { position: relative; display: grid; align-content: center; gap: var(--ag-gap-help); min-width: 0; padding: var(--ag-space-02) var(--ag-pad-room) var(--ag-space-02) 0; }
.bulk-value > :is(.ag-select, .input, textarea) { width: 100%; }
.bulk-value:has(> :is(.bulk-list, .input-hint, .input-error-text)) { padding-bottom: var(--ag-space-04); }
:root body .bulk-value > :is(.input-hint, .input-error-text):not(#ag) { margin: 0; }
/* An amount carries its currency inside its field, like the key's own dialog. */
.bulk-value[data-money]:has(> .input)::before { content: '¥'; position: absolute; z-index: 1; top: var(--ag-space-02); left: calc(var(--ag-space-05) + var(--ag-line)); line-height: var(--ag-control); pointer-events: none; }
:root body .bulk-value[data-money] > .input:not(#ag) { padding-inline-start: var(--ag-space-07); }
.bulk-expiry { display: grid; gap: var(--ag-gap-set); }
.bulk-never { display: flex; align-items: center; gap: var(--ag-gap-icon); min-height: var(--ag-control); cursor: pointer; }
/* A list of addresses is typed from its left wall, on three lines. */
.bulk-list { position: relative; display: grid; gap: var(--ag-gap-help); }
:root body .bulk-list > textarea.input:not(#ag):not(#ag) { display: block; height: var(--ag-space-12) !important; padding: var(--ag-space-04) var(--ag-space-05); line-height: var(--ag-lead-body); text-align: left; resize: vertical; }
:root body .bulk-list > .input-hint:not(#ag) { margin: 0; }
.bulk-alert { display: grid; gap: var(--ag-space-03); margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); background: var(--ag-paper); text-align: center; }
:root body .bulk-alert:not(#ag) { color: var(--ag-crit-ink) !important; }
.bulk-alert > ul { max-height: var(--ag-space-13); margin: 0; padding: 0; overflow-y: auto; list-style: none; overflow-wrap: anywhere; }
/* On a phone a new value stands under its field's name. */
@media (max-width: 639px) {
  :root body .bulk-ledger > .ag-rooms:not(#ag) { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .bulk-value:empty { display: none; }
  .bulk-value { padding: 0 var(--ag-pad-room) var(--ag-space-05); }
  .bulk-value[data-money]:has(> .input)::before { top: 0; left: calc(var(--ag-pad-room) + var(--ag-space-05) + var(--ag-line)); }
}
</style>
