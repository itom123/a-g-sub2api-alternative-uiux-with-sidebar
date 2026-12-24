<template>
  <!-- The conditions that narrow the admin usage page: rooms under its title card, or labelled twin fields in the cleanup
       dialog. Which conditions a view takes: usageFilterFields.ts. -->
  <component :is="form ? 'div' : UsageFilterRooms" v-bind="form ? { class: 'ag-form' } : { count: fields.length, active: activeCount, onReset: () => emit('reset') }">
    <template v-for="(field, index) in fields" :key="field.key === 'api_key_id' ? `${field.key}-${filters.user_id ?? 'all'}` : field.key">
      <AdminSearchField
        v-if="field.search"
        :id="`${fieldId}-${field.id}`"
        :ref="field.key === 'user_id' ? setUserSearch : undefined"
        :data-set="isFilterSet(filters[field.key]) || undefined"
        :model-value="filters[field.key]"
        :label="field.label"
        :placeholder="field.placeholder!"
        :short-prompt="form ? undefined : field.placeholder"
        :clear-label="field.clear!"
        :search="field.search"
        :list-on-focus="field.key === 'api_key_id'"
        @change="field.key === 'user_id' ? selectUser($event) : choose(field.key, $event)"
      />
      <div v-else-if="form" :class="{ 'ag-wide': index === fields.length - 1 && index % 2 === 0 }">
        <label :for="`${fieldId}-${field.id}`" class="input-label">{{ field.label }}</label>
        <Select :id="`${fieldId}-${field.id}`" v-bind="choice(field)" @update:model-value="filters[field.key] = $event" @change="emitChange" />
      </div>
      <Select
        v-else
        :id="`${fieldId}-${field.id}`"
        v-bind="choice(field)"
        :aria-label="field.label"
        :title="field.label"
        :data-set="isFilterSet(filters[field.key]) || undefined"
        @update:model-value="filters[field.key] = $event"
        @change="emitChange"
      />
    </template>
  </component>
</template>

<script setup lang="ts">
import { useId, ref, onMounted, nextTick, shallowRef, toRef, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'
import AdminSearchField, { type AdminSuggestion } from '../AdminSearchField.vue'
import UsageFilterRooms from './UsageFilterRooms.vue'
import { USAGE_FILTER_FIELDS, countUsageFilters, isFilterSet, type UsageFilterField, type UsageFilterMode } from './usageFilterFields'

const fieldId = useId()

type ModelValue = Record<string, any>

interface Props {
  modelValue: ModelValue
  startDate: string
  endDate: string
  modelOptions?: string[]
  /** Which view the conditions narrow; 'cleanup' draws them as a labelled form (清理弹窗). */
  mode?: UsageFilterMode
}

const props = withDefaults(defineProps<Props>(), { mode: 'usage', modelOptions: undefined })
const emit = defineEmits(['update:modelValue', 'change', 'reset'])

const { t } = useI18n()
const filters = toRef(props, 'modelValue')
const form = computed(() => props.mode === 'cleanup')
const activeCount = computed(() => countUsageFilters(filters.value, props.mode))

const userSearch = shallowRef<InstanceType<typeof AdminSearchField>>()
const setUserSearch = (field: unknown) => { userSearch.value = (field as InstanceType<typeof AdminSearchField> | null) ?? undefined }
const groups = ref<SelectOption[]>([])

const modelOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allModels') },
  ...(props.modelOptions ?? []).map((m) => ({ value: m, label: m })),
])
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...groups.value,
])

const requestTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
  { value: 'cyber', label: t('usage.cyber') }
])

const compactionOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') }
])

const billingTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') }
])

// 错误类型对应后端 phase 参数(与错误表"类型"徽章同语义)
const errorPhaseOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'upstream', label: t('admin.ops.errorLog.typeUpstream') },
  { value: 'account_auth', label: t('admin.ops.errorLog.typeAccountAuth') },
  { value: 'request', label: t('admin.ops.errorLog.typeRequest') },
  { value: 'auth', label: t('admin.ops.errorLog.typeAuth') },
  { value: 'routing', label: t('admin.ops.errorLog.typeRouting') },
  { value: 'internal', label: t('admin.ops.errorLog.typeInternal') },
])

// 分类码同用户端 /usage 错误筛选;"other" 无法反查为过滤条件,刻意不列
const errorCategoryCodes = ['auth', 'rate_limit', 'quota', 'invalid_request', 'service_unavailable', 'upstream', 'internal', 'cyber']

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allCategories') },
  ...errorCategoryCodes.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

const statusCodeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: String(c) })),
])

const billingModeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') }
])

const upstreamModelMismatchOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allUpstreamModelAudit') },
  { value: true, label: t('admin.usage.upstreamModelMismatchOnly') },
  { value: false, label: t('admin.usage.upstreamModelMatchedOnly') }
])

interface FilterRoom {
  key: UsageFilterField
  id: string
  label: string
  options?: SelectOption[]
  searchable?: boolean
  placeholder?: string
  clear?: string
  search?: (term: string, signal: AbortSignal) => Promise<AdminSuggestion[]>
}
const rooms = computed<Record<UsageFilterField, Omit<FilterRoom, 'key'>>>(() => ({
  user_id: { id: 'user-keyword', label: t('admin.usage.userFilter'), placeholder: t('admin.usage.searchUserPlaceholder'), clear: t('admin.usage.clearUserFilter'), search: searchUsers },
  api_key_id: { id: 'api-key-keyword', label: t('usage.apiKeyFilter'), placeholder: t('admin.usage.searchApiKeyPlaceholder'), clear: t('admin.usage.clearApiKeyFilter'), search: searchApiKeys },
  model: { id: 'filters-model', label: t('usage.model'), options: modelOptions.value, searchable: true },
  account_id: { id: 'account-keyword', label: t('admin.usage.account'), placeholder: t('admin.usage.searchAccountPlaceholder'), clear: t('admin.usage.clearAccountFilter'), search: searchAccounts },
  group_id: { id: 'filters-group-id', label: t('admin.usage.group'), options: groupOptions.value, searchable: true },
  request_type: { id: 'filters-request-type', label: t('usage.type'), options: requestTypeOptions.value },
  // Native compaction is independent of the transport request type.
  native_compaction_v2: { id: 'filters-native-compaction-v2', label: t('usage.compactionFilter'), options: compactionOptions.value },
  billing_type: { id: 'filters-billing-type', label: t('admin.usage.billingType'), options: billingTypeOptions.value },
  billing_mode: { id: 'filters-billing-mode', label: t('admin.usage.billingMode'), options: billingModeOptions.value },
  upstream_model_mismatch: { id: 'filters-upstream-model-mismatch', label: t('admin.usage.upstreamModelAudit'), options: upstreamModelMismatchOptions.value },
  error_phase: { id: 'filters-error-phase', label: t('admin.ops.errorLog.type'), options: errorPhaseOptions.value },
  error_category: { id: 'filters-error-category', label: t('usage.errors.category'), options: errorCategoryOptions.value },
  status_code: { id: 'filters-status-code', label: t('admin.ops.errorLog.status'), options: statusCodeOptions.value },
}))
const fields = computed<FilterRoom[]>(() => USAGE_FILTER_FIELDS[props.mode].map((key) => ({ key, ...rooms.value[key] })))
const choice = (field: FilterRoom) => ({
  modelValue: filters.value[field.key] ?? null,
  options: field.options!,
  ...(field.searchable ? { searchable: true } : {}),
})

const emitChange = () => emit('change')

async function searchUsers(term: string, signal: AbortSignal): Promise<AdminSuggestion[]> {
  const users = await adminAPI.usage.searchUsers(term, signal)
  return users.map(user => ({ id: user.id, label: user.email, deleted: user.deleted }))
    .sort((a, b) => Number(a.deleted) - Number(b.deleted))
}

async function searchApiKeys(term: string, signal: AbortSignal): Promise<AdminSuggestion[]> {
  const keys = await adminAPI.usage.searchApiKeys(filters.value.user_id, term, signal)
  return keys.map(key => ({ id: key.id, label: key.name || '#' + key.id }))
}

async function searchAccounts(term: string, signal: AbortSignal): Promise<AdminSuggestion[]> {
  const { items } = await adminAPI.accounts.list(1, 20, { search: term }, { signal })
  return items.map(account => ({ id: account.id, label: account.name }))
}

function choose(key: UsageFilterField, id: number | undefined) {
  filters.value[key] = id
  emitChange()
}
function selectUser(id: number | undefined) {
  filters.value.api_key_id = undefined
  choose('user_id', id)
}

watch(
  () => props.startDate,
  (value) => {
    filters.value.start_date = value
  },
  { immediate: true }
)

watch(
  () => props.endDate,
  (value) => {
    filters.value.end_date = value
  },
  { immediate: true }
)

onMounted(async () => {
  try {
    const gs = await adminAPI.groups.list(1, 1000)
    groups.value = gs.items.map(g => ({ value: g.id, label: g.name }))
  } catch {
    // Ignore filter option loading errors (page still usable)
  }
})

// A ranking or chart can select a user in the same tick as the filter ID changes.
const setUserKeyword = (email: string) => {
  void nextTick(() => userSearch.value?.setSelection(filters.value.user_id, email))
}
const getUserSearchRevision = () => userSearch.value?.getRevision() ?? 0
defineExpose({ getUserSearchRevision, setUserKeyword })
</script>
