<template>
  <BaseDialog
    :show="show"
    :title="t('keys.bulkEdit.title')"
    width="normal"
    :close-on-escape="!submitting"
    :show-close-button="!submitting"
    @close="close"
  >
    <!-- A ledger: the field in the left half, its new value in the right. An empty right half is a field that keeps what
         it has, so ticking one never moves the others. -->
    <form id="bulk-edit-keys-form" @submit.prevent="submit">
      <div class="ag-sections">
        <fieldset :disabled="submitting" class="bulk-ledger">
          <div v-for="field in fields" :key="field.key" class="ag-rooms" :data-field="field.key">
            <label class="bulk-name">
              <input v-model="enabled[field.key]" type="checkbox" class="checkbox" :data-test="`enable-${field.test}`" />
              {{ t(field.label) }}
            </label>
            <div class="ag-tool-room bulk-value" :data-money="field.kind === 'limit' || undefined">
              <template v-if="enabled[field.key]">
                <Select
                  v-if="field.key === 'group_id'"
                  v-model="groupId"
                  :options="groupOptions"
                  :placeholder="t('keys.selectGroup')"
                  :disabled="submitting"
                  :aria-label="t(field.label)"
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
                <template v-else-if="field.kind === 'limit'">
                  <CurrencyInput
                    v-model="limits[field.key]"
                    type="number"
                    min="0"
                    step="any"
                    required
                    class="input"
                    :placeholder="t('keys.bulkEdit.limitPlaceholder')"
                    :aria-label="t(field.label)"
                    :data-test="`${field.key}-input`"
                  />
                  <p class="input-hint">{{ t('keys.bulkEdit.limitHint') }}</p>
                </template>
                <div v-else-if="field.key === 'expires_at'" class="ag-sections">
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
              </template>
            </div>
          </div>
        </fieldset>

        <p v-if="validationError" role="alert" class="bulk-alert">{{ validationError }}</p>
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

const validationError = computed(() => {
  if (enabled.group_id && !props.groups.some((group) => group.id === groupId.value)) {
    return t('keys.groupRequired')
  }
  for (const { key } of limitFields) {
    if (!enabled[key]) continue
    const value = String(limits[key]).trim()
    if (!value || !Number.isFinite(Number(value)) || Number(value) < 0) {
      return t('keys.bulkEdit.invalidLimit')
    }
  }
  if (enabled.expires_at && !neverExpires.value && !Number.isFinite(Date.parse(expirationDate.value))) {
    return t('keys.bulkEdit.invalidExpiration')
  }
  return ''
})
const canSubmit = computed(() =>
  pendingKeys.value.length > 0 && Object.values(enabled).some(Boolean)
  && !validationError.value && !submitting.value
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
.bulk-ledger { display: grid; gap: 1px; min-width: 0; margin: 0; padding: 0; background: var(--ag-rule); }
.bulk-name { display: flex; align-items: center; gap: 12px; min-height: var(--ag-band); padding: 0 calc(var(--ag-u) * 1.5); cursor: pointer; }
.bulk-name:has(:checked) { font-weight: 600; }
:root body .bulk-value:not(#ag) { background: var(--ag-paper); }
/* An amount carries its currency at the wall of its room, like the key's own dialog. */
.bulk-value[data-money]:has(> .input)::before { content: '¥'; position: absolute; z-index: 1; top: 0; left: var(--ag-u); line-height: var(--ag-band); pointer-events: none; }
.bulk-value > .ag-sections { grid-auto-rows: minmax(var(--ag-band), auto); }
.bulk-never { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: var(--ag-band); background: var(--ag-paper); cursor: pointer; }
/* A list of addresses is typed from its left wall, on three lines. */
.bulk-list { position: relative; }
:root body .bulk-list > textarea.input:not(#ag):not(#ag) { display: block; height: 96px !important; padding: 12px var(--ag-u); line-height: 24px; text-align: left; resize: vertical; }
:root body .bulk-list > .input-hint:not(#ag) { margin: 0; padding: 0 var(--ag-u) 12px; }
.bulk-alert { display: grid; gap: 8px; margin: 0; padding: 12px calc(var(--ag-u) * 1.5); background: var(--ag-paper); text-align: center; }
:root body .bulk-alert:not(#ag) { color: var(--ag-crit-ink) !important; }
@media (max-width: 639px) { :root body .bulk-value :deep(.select-value):not(#ag) { font-size: var(--ag-type-caption); } }
.bulk-alert > ul { max-height: 160px; margin: 0; padding: 0; overflow-y: auto; list-style: none; overflow-wrap: anywhere; }
</style>
