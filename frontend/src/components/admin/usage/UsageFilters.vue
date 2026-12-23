<template>
  <div :class="flat ? 'p-4 sm:p-6' : 'card p-6'">
    <UsageFilterLayout :active-count="activeCount" :always-visible="mode === 'cleanup'">
      <AdminSearchField
        ref="userSearch"
        :id="`${fieldId}-user-keyword`"
        :model-value="filters.user_id"
        :label="t('admin.usage.userFilter')"
        :placeholder="t('admin.usage.searchUserPlaceholder')"
        :clear-label="t('admin.usage.clearUserFilter')"
        :search="searchUsers"
        @change="selectUser"
      />
      <AdminSearchField
        :key="filters.user_id ?? 'all'"
        :id="`${fieldId}-api-key-keyword`"
        :model-value="filters.api_key_id"
        :label="t('usage.apiKeyFilter')"
        :placeholder="t('admin.usage.searchApiKeyPlaceholder')"
        :clear-label="t('admin.usage.clearApiKeyFilter')"
        :search="searchApiKeys"
        list-on-focus
        @change="filters.api_key_id = $event; emitChange()"
      />
      <!-- Model Filter -->
      <div>
        <label :for="`${fieldId}-filters-model`" class="input-label">{{ t('usage.model') }}</label>
        <Select
          :id="`${fieldId}-filters-model`"
          :model-value="filters.model ?? null"
          :options="modelOptions"
          searchable
          @update:model-value="filters.model = $event"
          @change="emitChange"
        />
      </div>

      <AdminSearchField
        :id="`${fieldId}-account-keyword`"
        :model-value="filters.account_id"
        :label="t('admin.usage.account')"
        :placeholder="t('admin.usage.searchAccountPlaceholder')"
        :clear-label="t('admin.usage.clearAccountFilter')"
        :search="searchAccounts"
        @change="filters.account_id = $event; emitChange()"
      />

      <!-- Request Type Filter (usage only) -->
      <div v-if="mode !== 'errors'">
        <label :for="`${fieldId}-filters-request-type`" class="input-label">{{ t('usage.type') }}</label>
        <Select
          :id="`${fieldId}-filters-request-type`"
          :model-value="filters.request_type ?? null"
          :options="requestTypeOptions"
          @update:model-value="filters.request_type = $event"
          @change="emitChange"
        />
      </div>

      <!-- Native compaction is independent of the transport request type. -->
      <div v-if="mode === 'usage' || mode === 'ranking'">
        <label :for="`${fieldId}-filters-native-compaction-v2`" class="input-label">{{ t('usage.compactionFilter') }}</label>
        <Select
          :id="`${fieldId}-filters-native-compaction-v2`"
          :model-value="filters.native_compaction_v2 ?? null"
          :options="compactionOptions"
          @update:model-value="filters.native_compaction_v2 = $event"
          @change="emitChange"
        />
      </div>

      <!-- Billing Type Filter (usage only) -->
      <div v-if="mode !== 'errors'">
        <label :for="`${fieldId}-filters-billing-type`" class="input-label">{{ t('admin.usage.billingType') }}</label>
        <Select
          :id="`${fieldId}-filters-billing-type`"
          :model-value="filters.billing_type ?? null"
          :options="billingTypeOptions"
          @update:model-value="filters.billing_type = $event"
          @change="emitChange"
        />
      </div>

      <!-- Billing Mode Filter (usage only；用户排行的 user-breakdown 接口不支持该维度) -->
      <div v-if="mode === 'usage'">
        <label :for="`${fieldId}-filters-billing-mode`" class="input-label">{{ t('admin.usage.billingMode') }}</label>
        <Select
          :id="`${fieldId}-filters-billing-mode`"
          :model-value="filters.billing_mode ?? null"
          :options="billingModeOptions"
          @update:model-value="filters.billing_mode = $event"
          @change="emitChange"
        />
      </div>

      <div v-if="mode === 'usage'">
        <label :for="`${fieldId}-filters-upstream-model-mismatch`" class="input-label">{{ t('admin.usage.upstreamModelAudit') }}</label>
        <Select
          :id="`${fieldId}-filters-upstream-model-mismatch`"
          :model-value="filters.upstream_model_mismatch ?? null"
          :options="upstreamModelMismatchOptions"
          @update:model-value="filters.upstream_model_mismatch = $event"
          @change="emitChange"
        />
      </div>

      <!-- Error Phase Filter (errors only) -->
      <div v-if="mode === 'errors'">
        <label :for="`${fieldId}-filters-error-phase`" class="input-label">{{ t('admin.ops.errorLog.type') }}</label>
        <Select
          :id="`${fieldId}-filters-error-phase`"
          :model-value="filters.error_phase ?? null"
          :options="errorPhaseOptions"
          @update:model-value="filters.error_phase = $event"
          @change="emitChange"
        />
      </div>

      <!-- Error Category Filter (errors only) -->
      <div v-if="mode === 'errors'">
        <label :for="`${fieldId}-filters-error-category`" class="input-label">{{ t('usage.errors.category') }}</label>
        <Select
          :id="`${fieldId}-filters-error-category`"
          :model-value="filters.error_category ?? null"
          :options="errorCategoryOptions"
          @update:model-value="filters.error_category = $event"
          @change="emitChange"
        />
      </div>

      <!-- Status Code Filter (errors only) -->
      <div v-if="mode === 'errors'">
        <label :for="`${fieldId}-filters-status-code`" class="input-label">{{ t('admin.ops.errorLog.status') }}</label>
        <Select
          :id="`${fieldId}-filters-status-code`"
          :model-value="filters.status_code ?? null"
          :options="statusCodeOptions"
          @update:model-value="filters.status_code = $event"
          @change="emitChange"
        />
      </div>

      <!-- Group Filter -->
      <div>
        <label :for="`${fieldId}-filters-group-id`" class="input-label">{{ t('admin.usage.group') }}</label>
        <Select
          :id="`${fieldId}-filters-group-id`"
          :model-value="filters.group_id ?? null"
          :options="groupOptions"
          searchable
          @update:model-value="filters.group_id = $event"
          @change="emitChange"
        />
      </div>

      <template v-if="showActions" #actions>
        <button type="button" @click="$emit('refresh')" class="btn btn-secondary">
          {{ t('common.refresh') }}
        </button>
        <button type="button" @click="$emit('reset')" class="btn btn-secondary">
          {{ t('common.reset') }}
        </button>
        <slot name="after-reset" />
        <template v-if="mode === 'usage'">
          <button type="button" @click="$emit('cleanup')" class="btn btn-danger">
            {{ t('admin.usage.cleanup.button') }}
          </button>
          <button type="button" @click="$emit('export')" :disabled="exporting" class="btn btn-primary">
            {{ t('usage.exportExcel') }}
          </button>
        </template>
      </template>
    </UsageFilterLayout>
  </div>
</template>

<script setup lang="ts">
import { useId, ref, onMounted, nextTick, toRef, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'
import UsageFilterLayout from '@/components/common/UsageFilterLayout.vue'
import AdminSearchField, { type AdminSuggestion } from '../AdminSearchField.vue'

const fieldId = useId()

type ModelValue = Record<string, any>

interface Props {
  modelValue: ModelValue
  exporting: boolean
  startDate: string
  endDate: string
  showActions?: boolean
  modelOptions?: string[]
  /**
   * errors 模式:隐藏用量专属字段/按钮,显示错误类型+状态码(错误请求 tab 用)
   * ranking 模式:同 usage 但隐藏计费模式筛选与清理/导出按钮(用户排行 tab 用)
   * cleanup 模式:只显示清理接口支持的筛选项(清理弹窗用)
   */
  mode?: 'usage' | 'errors' | 'ranking' | 'cleanup'
  /** 嵌入统一卡片内使用：去掉自身卡片外观 */
  flat?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  showActions: true,
  mode: 'usage',
  flat: false
})
const emit = defineEmits([
  'update:modelValue',
  'change',
  'refresh',
  'reset',
  'export',
  'cleanup'
])

const { t } = useI18n()
const filters = toRef(props, 'modelValue')

const activeCount = computed(() => {
  const fields = ['user_id', 'api_key_id', 'account_id', 'model', 'group_id']
  if (props.mode === 'errors') fields.push('error_phase', 'error_category', 'status_code')
  else {
    fields.push('request_type', 'billing_type')
    if (props.mode !== 'cleanup') fields.push('native_compaction_v2')
    if (props.mode === 'usage') fields.push('billing_mode', 'upstream_model_mismatch')
  }
  return fields.filter(key => filters.value[key] != null && filters.value[key] !== '').length
})

const userSearch = ref<InstanceType<typeof AdminSearchField>>()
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

function selectUser(id: number | undefined) {
  filters.value.user_id = id
  filters.value.api_key_id = undefined
  emitChange()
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
