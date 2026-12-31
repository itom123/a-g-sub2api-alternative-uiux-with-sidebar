<template>
  <!-- One record a row, two lines a cell at most: the fact, and under it what qualifies it. A figure stands on its column's
       axis and opens its own breakdown; what a line cannot hold whole is its hint. -->
  <ListFrame ref="frame" class="usage-log" :cards="compactCards">
    <IpGeoBatchToolbar v-if="showIpGeoToolbar" :ips="data.map((row) => row.ip_address)" @failed="emit('ipGeoBatchFailed')" />
    <DataTable
      :cards="compactCards"
      :columns="columns"
      :show-mobile-field="showMobileField"
      :data="data"
      :loading="loading"
      :error="error"
      :server-side-sort="serverSideSort"
      :default-sort-key="defaultSortKey"
      :default-sort-order="defaultSortOrder"
      @sort="(key, order) => $emit('sort', key, order)"
      @retry="emit('retry')"
    >
      <template #cell-user="{ row }">
        <button v-if="row.user?.email" type="button" class="usage-detail" :title="`${row.user.email} · #${row.user_id}\n${t('admin.usage.clickToViewBalance')}`" @click="$emit('userClick', row.user_id, row.user?.email)">
          <UserEmail :id="row.user_id" :email="row.user.email" :deleted="!!row.user.deleted_at" />
        </button>
        <UserEmail v-else-if="row.user_id" :id="row.user_id" />
        <template v-else>—</template>
      </template>

      <template #cell-username="{ row }">
        <span class="usage-line" :title="row.user?.username?.trim() || undefined">{{ row.user?.username?.trim() || '—' }}</span>
      </template>

      <template #cell-api_key="{ row }">
        <span class="usage-line" :title="row.api_key?.name">{{ row.api_key?.name || '—' }}</span>
      </template>

      <template #cell-account="{ row }">
        <span class="usage-line" :title="row.account?.name">{{ row.account?.name || '—' }}</span>
      </template>

      <!-- What was asked for, and under it the way it went. An answer from another model is marked; which one is its hint. -->
      <template #cell-model="{ row }">
        <span class="ag-cell-lines" :title="modelHint(row)">
          <span class="usage-line">{{ row.model }}</span>
          <span v-if="modelAudit(row)" class="badge badge-warning">{{ modelAudit(row) }}</span>
          <span v-if="modelPath(row).length" class="usage-line ag-cell-note" :class="{ 'usage-marked': modelAudit(row) }"><span v-for="(step, index) in modelPath(row)" :key="step" :class="{ 'usage-between': index < modelPath(row).length - 1 }">{{ `↳\u00a0${step} ` }}</span></span>
        </span>
      </template>

      <template #cell-reasoning_effort="{ row }">
        <span data-testid="reasoning-effort-cell" class="ag-cell-lines">
          <span>{{ dash(formatReasoningEffort(row.reasoning_effort)) }}</span>
          <span v-if="hasReasoningEffortMapping(row)" class="ag-cell-note">↳ {{ formatReasoningEffort(row.upstream_reasoning_effort) }}</span>
        </span>
      </template>

      <template #cell-endpoint="{ row }">
        <span class="ag-cell-lines" :title="endpointHint(row)">
          <span class="usage-line">{{ row.inbound_endpoint?.trim() || '—' }}</span>
          <span v-if="showUpstreamEndpoint && row.upstream_endpoint?.trim()" class="usage-line ag-cell-note">↳ {{ row.upstream_endpoint.trim() }}</span>
        </span>
      </template>

      <template #cell-group="{ row }">
        <span class="usage-line" :title="row.group?.name">{{ row.group?.name || '—' }}</span>
      </template>

      <template #cell-stream="{ row }">
        <span class="ag-cell-lines">
          <span data-testid="request-type-badge">{{ t(requestTypeLabelKey(resolveUsageRequestType(row))) }}</span>
          <span v-if="row.native_compaction_v2" class="ag-cell-note" data-testid="native-compaction-badge">{{ t('usage.nativeCompactionV2') }}</span>
        </span>
      </template>

      <template #cell-billing_mode="{ row }">{{ getBillingModeLabel(getDisplayBillingMode(row), t) }}</template>

      <template #cell-tokens="{ row }">
        <!-- 图片生成请求（仅按次计费时显示图片格式） -->
        <span v-if="isImageUsage(row)" class="ag-cell-lines">
          <span>{{ row.image_count }}{{ t('usage.imageUnit') }}</span>
          <span class="usage-line ag-cell-note">{{ formatImageBillingSize(row, t) }}</span>
        </span>
        <button
          v-else
          type="button"
          class="group relative usage-detail"
          data-breakdown="tokens"
          v-bind="disclosure('tokens', row)"
          @mouseenter="preview($event, 'tokens', row)"
          @mouseleave="leave"
          @focus="preview($event, 'tokens', row)"
          @click.stop="activate($event, 'tokens', row)"
        >
          <span class="ag-cell-lines">
            <span class="ag-cell-link"><span class="whitespace-nowrap"><span role="img" :aria-label="t('admin.usage.inputTokens')">↓</span> {{ formatUsageCount(row.input_tokens || 0) }}</span> <span class="whitespace-nowrap"><span role="img" :aria-label="t('admin.usage.outputTokens')">↑</span> {{ formatUsageCount(row.output_tokens || 0) }}</span></span>
            <span v-if="cacheTokens(row) > 0" class="ag-cell-note">{{ t('usage.cacheTotal') }} {{ formatUsageCount(cacheTokens(row)) }}</span>
          </span>
          <span class="sr-only">{{ t('usage.tokenDetails') }}</span>
        </button>
      </template>

      <template #cell-cost="{ row }">
        <button
          type="button"
          class="group relative usage-detail"
          data-breakdown="cost"
          v-bind="disclosure('cost', row)"
          @mouseenter="preview($event, 'cost', row)"
          @mouseleave="leave"
          @focus="preview($event, 'cost', row)"
          @click.stop="activate($event, 'cost', row)"
        >
          <span class="ag-cell-lines">
            <span class="ag-cell-link">¥{{ cnyNumber(row.actual_cost ?? 0, 6) }}</span>
            <span v-if="row.long_context_billing_applied" class="ag-cell-note" data-testid="long-context-billing-marker" :title="t('admin.usage.longContextPricingTooltip')">{{ t('admin.usage.longContext') }}</span>
            <span v-else-if="billsAccount(row)" class="ag-cell-note">{{ t('usage.accountCost') }} ¥{{ cnyNumber(accountBilled(row), 6) }}</span>
          </span>
          <span class="sr-only">{{ t('usage.costDetails') }}</span>
        </button>
      </template>

      <!-- How long, then how fast. The first token's wait is in the token breakdown; a slow answer is marked. -->
      <template #cell-latency="{ row }">
        <span class="ag-cell-lines" :title="t('usage.outputTpsHint')">
          <span v-if="row.duration_ms != null" class="tabular-nums" :class="LATENCY_MARK[durationSeverity(row.duration_ms)]">{{ formatDuration(row.duration_ms) }}</span>
          <span class="ag-cell-note" :class="{ 'sr-only': row.duration_ms != null && formatUsageOutputRate(row) === '—' }"><span class="sr-only">{{ t('usage.outputTps') }} </span><span data-testid="output-tps" class="tabular-nums">{{ formatUsageOutputRate(row) }}</span></span>
        </span>
      </template>

      <template #cell-created_at="{ value }"><TimeCell :value="value" /></template>

      <template v-for="column in IDENTIFIERS" :key="column.key" #[`cell-${column.key}`]="{ row }">
        <span v-if="row[column.key]" class="usage-identifier">
          <span class="usage-line font-mono" :title="row[column.key]">{{ row[column.key] }}</span>
          <button
            type="button"
            :title="copiedRequestId === row[column.key] ? t('keys.copied') : t('keys.copyToClipboard')"
            :aria-label="copiedRequestId === row[column.key] ? t('keys.copied') : t('keys.copyToClipboard')"
            @click="copyIdentifier(row[column.key], t(column.copied))"
          >
            <Icon :name="copiedRequestId === row[column.key] ? 'check' : 'copy'" size="sm" aria-hidden="true" />
          </button>
        </span>
        <template v-else>—</template>
      </template>

      <template #cell-user_agent="{ row }">
        <span class="usage-line" :title="row.user_agent || undefined">{{ row.user_agent || '—' }}</span>
      </template>

      <template #cell-ip_address="{ row }">
        <div v-if="row.ip_address">
          <span class="font-mono">{{ row.ip_address }}</span>
          <IpGeoCell :ip="row.ip_address" />
        </div>
        <template v-else>—</template>
      </template>

      <template #empty><EmptyState :title="t('usage.noRecords')" :description="t('usage.noRecordsHint')" /></template>
    </DataTable>
  </ListFrame>

  <Teleport :to="floatingLayer()">
    <div
      v-if="detail"
      :id="detailId"
      ref="panel"
      role="tooltip"
      class="fixed ag-help-tooltip usage-breakdown"
      @mouseenter="stay"
      @mouseleave="leave"
    >
      <div v-for="(group, index) in breakdown" :key="index" class="usage-breakdown-group">
        <div v-for="line in group" :key="line.label" class="usage-breakdown-line"><span>{{ line.label }}</span><span>{{ line.value }}</span></div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useCompactCards } from '@/composables/useCompactCards'
import ListFrame from '@/components/admin/dashboard/ListFrame.vue'
import { cnyNumber } from '@/utils/currency'
import { formatReasoningEffort, reasoningEffortValuesEqual } from '@/utils/format'
import { useUsageBreakdown } from './useUsageBreakdown'
import { formatMultiplier } from '@/utils/formatters'
import { formatTokenPricePerMillion } from '@/utils/usagePricing'
import { getUsageServiceTierLabel } from '@/utils/usageServiceTier'
import { resolveUsageRequestType } from '@/utils/usageRequestType'
import { requestTypeLabelKey } from '@/utils/errorBadges'
import { formatUsageCount } from '@/utils/usageDisplay'
import { durationSeverity, formatUsageOutputRate, type LatencySeverity } from '@/utils/latencyHealth'
import {
  BILLING_MODE_TOKEN,
  getBillingModeLabel,
  isImageUsage,
  getDisplayBillingMode,
  imageUnitPrice,
} from '@/utils/billingMode'
import {
  formatImageBillingSize,
  formatImageInputSize,
  formatImageOutputSize,
  formatImageSizeBreakdown,
  formatImageSizeSource,
  hasImageOutputTokens,
  textOutputTokens,
  hasImageOutputCost,
  hasImageInputTokens,
  textInputTokens,
  hasImageInputCost,
} from '@/utils/imageUsage'

import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import IpGeoBatchToolbar from '@/components/common/IpGeoBatchToolbar.vue'
import IpGeoCell from '@/components/common/IpGeoCell.vue'
import Icon from '@/components/icons/Icon.vue'
import TimeCell from '@/components/user/TimeCell.vue'
import UserEmail from './UserEmail.vue'
import type { AdminUsageLog } from '@/types'
import type { Column } from '@/components/common/types'

/** Compute the account-billed cost for display: (account_stats_cost ?? total_cost) * rate_multiplier */
function accountBilled(row: { total_cost?: number | null; account_stats_cost?: number | null; account_rate_multiplier?: number | null }): number {
  const base = row.account_stats_cost != null ? row.account_stats_cost : (row.total_cost ?? 0)
  const result = base * (row.account_rate_multiplier ?? 1)
  return Number.isNaN(result) ? 0 : result
}

interface Props {
  data: AdminUsageLog[]
  loading?: boolean
  /** Why the records could not be read; the table offers to read again. */
  error?: string
  columns: Column[]
  serverSideSort?: boolean
  defaultSortKey?: string
  defaultSortOrder?: 'asc' | 'desc'
  showAccountBilling?: boolean
  showUpstreamEndpoint?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  error: undefined,
  serverSideSort: false,
  defaultSortKey: '',
  defaultSortOrder: 'asc',
  showAccountBilling: true,
  showUpstreamEndpoint: true
})
const emit = defineEmits<{
  userClick: [userID: number, email?: string]
  sort: [key: string, order: 'asc' | 'desc']
  ipGeoBatchFailed: []
  retry: []
}>()
const { t } = useI18n()
const appStore = useAppStore()
const copiedRequestId = ref<string | null>(null)
const showAccountBilling = props.showAccountBilling
const showUpstreamEndpoint = props.showUpstreamEndpoint

/** From 1024 to 1220px the open index leaves the list less room than a tablet does. */
const frame = ref<InstanceType<typeof ListFrame> | null>(null)
const compactCards = useCompactCards(frame)
// The frame around the list draws none while it shows cards.
defineExpose({ cards: compactCards })

const showIpGeoToolbar = computed(() => props.columns.some((col) => col.key === 'ip_address'))

const hasReasoningEffortMapping = (row: AdminUsageLog): boolean => {
  const requested = row.reasoning_effort?.trim() || ''
  const forwarded = row.upstream_reasoning_effort?.trim() || ''
  return requested !== '' && forwarded !== '' && !reasoningEffortValuesEqual(requested, forwarded)
}

const sentUpstreamModel = (row: AdminUsageLog): string => row.upstream_model?.trim() || row.model?.trim() || ''

const normalizeModelVariant = (model: string): string => model
  .trim()
  .toLowerCase()
  .replace(/-latest$/, '')
  .replace(/-\d{4}-\d{2}-\d{2}$/, '')
  .replace(/-\d{8}$/, '')

const GEMINI_THINKING_TIER_SUFFIX = /-(minimal|low|medium|high|xhigh|max|tiered)$/

const normalizeAuditModelName = (model: string): string => model.trim().toLowerCase().replace(/^models\//, '')

// Mirrors geminiAuditBaseModelAliases in the backend: Antigravity routes Helium as
// gemini-helium-<tier> but reports gemini-4-helium in modelVersion.
const GEMINI_AUDIT_BASE_MODEL_ALIASES: Record<string, string> = {
  'gemini-helium': 'gemini-helium',
  'gemini-4-helium': 'gemini-helium',
}

const canonicalGeminiAuditBaseModel = (model: string): string => GEMINI_AUDIT_BASE_MODEL_ALIASES[model] ?? model

// Antigravity reports the base Gemini model (gemini-4-neon) for tier IDs such as
// gemini-4-neon-high. The backend no longer flags this pair; this keeps rows recorded
// before that fix classified as a variant rather than a different model.
const isGeminiThinkingTierBaseResponse = (sent: string, response: string): boolean => {
  const sentName = normalizeAuditModelName(sent)
  if (!sentName.startsWith('gemini-') || !GEMINI_THINKING_TIER_SUFFIX.test(sentName)) return false
  const base = sentName.replace(GEMINI_THINKING_TIER_SUFFIX, '')
  return base !== 'gemini' &&
    canonicalGeminiAuditBaseModel(base) === canonicalGeminiAuditBaseModel(normalizeAuditModelName(response))
}

const isLikelyModelVariant = (row: AdminUsageLog): boolean => {
  const sent = sentUpstreamModel(row)
  const response = row.upstream_response_model?.trim() || ''
  if (sent === '' || response === '') return false
  return normalizeModelVariant(sent) === normalizeModelVariant(response) ||
    isGeminiThinkingTierBaseResponse(sent, response)
}

const modelAuditTitle = (row: AdminUsageLog): string => [
  `${t('usage.requestedModel')}: ${row.model || '—'}`,
  `${t('usage.sentUpstreamModel')}: ${sentUpstreamModel(row) || '—'}`,
  `${t('usage.upstreamResponseModel')}: ${row.upstream_response_model || '—'}`,
].join('\n')

const isAudited = (row: AdminUsageLog): boolean => row.upstream_model_mismatch === true && !!row.upstream_response_model
const modelAudit = (row: AdminUsageLog): string =>
  isAudited(row) ? t(isLikelyModelVariant(row) ? 'usage.modelVariant' : 'usage.modelMismatch') : ''

/** The models a request passed through after the one it asked for. */
const modelPath = (row: AdminUsageLog): string[] => {
  const mapped = row.model_mapping_chain?.includes('→')
    ? row.model_mapping_chain.split('→').slice(1)
    : row.upstream_model && row.upstream_model !== row.model ? [row.upstream_model]
      : row.response_model && row.response_model !== row.model ? [row.response_model] : []
  return isAudited(row) ? [...mapped, row.upstream_response_model!] : mapped
}

const modelHint = (row: AdminUsageLog): string => {
  if (isAudited(row)) return modelAuditTitle(row)
  if (!row.model_mapping_chain?.includes('→') && !(row.upstream_model && row.upstream_model !== row.model) && row.response_model && row.response_model !== row.model) {
    return `${row.model}\n${t('usage.responseModel')}: ${row.response_model}`
  }
  return [row.model, ...modelPath(row)].join(' → ')
}

const endpointHint = (row: AdminUsageLog): string => [
  `${t('usage.inbound')}: ${row.inbound_endpoint?.trim() || '—'}`,
  ...(showUpstreamEndpoint ? [`${t('usage.upstream')}: ${row.upstream_endpoint?.trim() || '—'}`] : []),
].join('\n')

const copyIdentifier = async (value: string, copiedMessage: string) => {
  try {
    await navigator.clipboard.writeText(value)
    copiedRequestId.value = value
    appStore.showSuccess(copiedMessage)
    window.setTimeout(() => {
      if (copiedRequestId.value === value) copiedRequestId.value = null
    }, 2000)
  } catch {
    appStore.showError(t('common.copyFailed'))
  }
}

const IDENTIFIERS = [
  { key: 'request_id', copied: 'admin.usage.requestIdCopied' },
  { key: 'upstream_request_id', copied: 'admin.usage.upstreamRequestIdCopied' },
] as const

const { detail, panel, id: detailId, preview, activate, stay, leave, close, active } = useUsageBreakdown()
const disclosure = (kind: 'tokens' | 'cost', row: AdminUsageLog) => {
  const open = active(kind, row)
  return { 'aria-expanded': open, 'aria-controls': open ? detailId : undefined, 'aria-describedby': open ? detailId : undefined }
}

const cacheTokens = (row: AdminUsageLog): number => (row.cache_read_tokens || 0) + (row.cache_creation_tokens || 0)
const billsAccount = (row: AdminUsageLog): boolean => showAccountBilling && row.account_rate_multiplier != null
const dash = (text: string): string => text === '-' ? '—' : text

interface BreakdownLine { label: string; value: string }
const count = (value: number | null | undefined): string => (value || 0).toLocaleString()
const yen = (usd: number | null | undefined): string => `¥${cnyNumber(usd ?? 0, 8)}`
const perMillion = (cost: number | null | undefined, tokens: number): string => {
  const price = formatTokenPricePerMillion(cost, tokens)
  return price === '-' ? '—' : `${price} ${t('usage.perMillionTokens')}`
}

/** What a request's tokens were, the total they make, and how long the first one took. */
function tokenBreakdown(row: AdminUsageLog): BreakdownLine[][] {
  const lines: BreakdownLine[] = []
  const add = (label: string, value: number | null | undefined) => { if ((value ?? 0) > 0) lines.push({ label, value: count(value) }) }
  add(t('admin.usage.inputTokens'), hasImageInputTokens(row) ? textInputTokens(row) : row.input_tokens)
  add(t('usage.imageInputTokens'), row.image_input_tokens)
  add(t('admin.usage.outputTokens'), hasImageOutputTokens(row) ? textOutputTokens(row) : row.output_tokens)
  add(t('usage.imageOutputTokens'), row.image_output_tokens)
  if (row.cache_creation_tokens > 0) {
    // Expand only the lifetimes reported by the upstream; without them, the sum.
    const before = lines.length
    add(`${t('admin.usage.cacheCreation5mTokens')} 5m`, row.cache_creation_5m_tokens)
    add(`${t('admin.usage.cacheCreation1hTokens')} 1h`, row.cache_creation_1h_tokens)
    add(`${t('admin.usage.cacheCreationTokens')} 30m`, row.cache_creation_30m_tokens)
    add(`${t('admin.usage.cacheCreationTokens')} 12h`, row.cache_creation_12h_tokens)
    if (lines.length === before) add(t('admin.usage.cacheCreationTokens'), row.cache_creation_tokens)
  }
  if (row.cache_ttl_overridden) lines.push({ label: t('usage.cacheTtlOverriddenLabel'), value: t(row.cache_creation_1h_tokens > 0 ? 'usage.cacheTtlOverridden1h' : 'usage.cacheTtlOverridden5m') })
  add(t('admin.usage.cacheReadTokens'), row.cache_read_tokens)
  return [
    lines,
    [{ label: t('usage.totalTokens'), value: count((row.input_tokens || 0) + (row.output_tokens || 0) + cacheTokens(row)) }],
    row.first_token_ms != null ? [{ label: t('usage.firstToken'), value: formatDuration(row.first_token_ms) }] : [],
  ].filter((group) => group.length)
}

/** What a request cost: its parts and their prices, what the user paid, and what the account was billed. */
function costBreakdown(row: AdminUsageLog): BreakdownLine[][] {
  const parts: BreakdownLine[] = []
  const add = (label: string, usd: number | null | undefined) => { if ((usd ?? 0) > 0) parts.push({ label, value: yen(usd) }) }
  add(t('admin.usage.inputCost'), row.input_cost)
  if (hasImageInputCost(row)) add(t('usage.imageInputCost'), row.image_input_cost)
  add(t('admin.usage.outputCost'), row.output_cost)
  if (hasImageOutputCost(row)) add(t('usage.imageOutputCost'), row.image_output_cost)
  add(t('admin.usage.cacheCreationCost'), row.cache_creation_cost)
  add(t('admin.usage.cacheReadCost'), row.cache_read_cost)

  const prices: BreakdownLine[] = []
  if (isImageUsage(row)) {
    const sizes = formatImageSizeBreakdown(row)
    prices.push(
      { label: t('usage.imageCount'), value: `${row.image_count}${t('usage.imageUnit')}` },
      { label: t('usage.imageBillingSize'), value: formatImageBillingSize(row, t) },
      { label: t('usage.imageSizeSource'), value: formatImageSizeSource(row, t) },
      { label: t('usage.imageInputSize'), value: formatImageInputSize(row, t) },
      { label: t('usage.imageOutputSize'), value: formatImageOutputSize(row, t) },
      ...(sizes ? [{ label: t('usage.imageSizeBreakdown'), value: sizes }] : []),
      { label: t('usage.imageUnitPrice'), value: yen(imageUnitPrice(row)) },
      { label: t('usage.imageTotalPrice'), value: yen(row.total_cost) },
    )
  } else if (!row.billing_mode || row.billing_mode === BILLING_MODE_TOKEN) {
    if (textInputTokens(row) > 0) prices.push({ label: t('usage.inputTokenPrice'), value: perMillion(row.input_cost, textInputTokens(row)) })
    if (hasImageInputTokens(row)) prices.push({ label: t('usage.imageInputTokenPrice'), value: perMillion(row.image_input_cost ?? 0, row.image_input_tokens) })
    if (row.output_cost > 0 && textOutputTokens(row) > 0) prices.push({ label: t('usage.outputTokenPrice'), value: perMillion(row.output_cost, textOutputTokens(row)) })
    if (hasImageOutputTokens(row)) prices.push({ label: t('usage.imageOutputTokenPrice'), value: perMillion(row.image_output_cost ?? 0, row.image_output_tokens) })
  } else {
    prices.push({ label: t('usage.unitPrice'), value: yen(row.total_cost) })
  }

  const billed: BreakdownLine[] = [
    { label: t('usage.serviceTier'), value: getUsageServiceTierLabel(row.service_tier, t) },
    { label: t('usage.rate'), value: `${formatMultiplier(row.rate_multiplier ?? 1)}x` },
    { label: t('usage.original'), value: yen(row.total_cost) },
    { label: t('usage.userBilled'), value: yen(row.actual_cost) },
  ]
  // Account billing (separated from user billing)
  const account: BreakdownLine[] = showAccountBilling ? [
    { label: t('usage.accountMultiplier'), value: `${formatMultiplier(row.account_rate_multiplier ?? 1)}x` },
    { label: t('usage.accountBilled'), value: yen(accountBilled(row)) },
  ] : []
  return [parts, prices, billed, account].filter((group) => group.length)
}

const breakdown = computed(() => !detail.value ? [] : detail.value.kind === 'tokens' ? tokenBreakdown(detail.value.row) : costBreakdown(detail.value.row))
watch([() => props.data, () => props.columns, () => props.loading], close)

function showMobileField(key: string, row: AdminUsageLog): boolean {
  switch (key) {
    case 'username': return !!row.user?.username?.trim()
    case 'api_key': return !!row.api_key?.name
    case 'account': return !!row.account?.name
    case 'reasoning_effort': return !!row.reasoning_effort || hasReasoningEffortMapping(row)
    case 'endpoint': return !!row.inbound_endpoint?.trim() || (showUpstreamEndpoint && !!row.upstream_endpoint?.trim())
    case 'group': return !!row.group
    case 'ip_address': return !!row.ip_address
    case 'user_agent': return !!row.user_agent
    case 'request_id': return !!row.request_id
    case 'upstream_request_id': return !!row.upstream_request_id
    default: return true
  }
}

/** An answer that kept its reader waiting is marked: over three minutes, and over five. */
/** The mark every list gives a state that wants a look, or an act. */
const LATENCY_MARK: Record<LatencySeverity, string> = { good: '', warn: '', slow: 'badge badge-warning', critical: 'badge badge-danger' }

// 超过 1 分钟简化为 "Xm Ys"，免去人工换算（超过 1 小时再进位为 "Xh Ym"）
const formatDuration = (ms: number | null | undefined): string => {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`
  const totalSec = Math.round(ms / 1000)
  if (totalSec < 3600) return `${Math.floor(totalSec / 60)}m ${totalSec % 60}s`
  return `${Math.floor(totalSec / 3600)}h ${Math.floor((totalSec % 3600) / 60)}m`
}
</script>

<style scoped>
/* Every row of the wide list has two lines. A name alone in its cell may take both, so a long one is still read whole; a
   name with a note under it takes one. A card shows its names whole. */
.table-wrapper .usage-line { display: -webkit-box; max-width: 100%; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.table-wrapper .ag-cell-lines { grid-template-columns: minmax(0, 1fr); min-width: 0; max-width: 100%; }
.table-wrapper .ag-cell-lines > :not(:only-child, wbr), .table-wrapper [data-breakdown='cost'] .ag-cell-link { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The model is what a record is about: it takes the name's width wherever it stands. */
:root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='model']):not(#ag):not(#ag) { width: 21.5%; }
:root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='tokens']):not(#ag):not(#ag) { width: 14%; }
:root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='user']:first-child):not(#ag):not(#ag) { width: 18.5%; }
:root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='model']:first-child):not(#ag):not(#ag) { width: 26%; }
/* In a window under 1400px each figure keeps the width of its longest value, so no sum is cut, and the names share the rest. */
@media (max-width: 1399px) {
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='model']):not(#ag):not(#ag) { width: auto; }
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='account']):not(#ag):not(#ag) { width: 126px; }
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='tokens']):not(#ag):not(#ag) { width: 152px; }
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='cost']):not(#ag):not(#ag) { width: 124px; }
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='latency']):not(#ag):not(#ag) { width: 96px; }
  :root body .usage-log :deep(.table-wrapper table:not([data-cols~='8']) tr > [data-column='created_at']):not(#ag):not(#ag) { width: 116px; }
}
/* From eight columns on the list scrolls sideways, each column as wide as what it holds, a name at most 240px. */
:root body .usage-log :deep(.table-wrapper table[data-cols~='8']):not(#ag):not(#ag) { width: max-content; min-width: 100%; table-layout: auto; }
:root body .usage-log :deep(.table-wrapper table[data-cols~='8'] tr > [data-column]):not(#ag):not(#ag):not(#ag) { width: auto; }
:root body .usage-log :deep(.table-wrapper table[data-cols~='8'] tr > [data-column]:not(:first-child, :last-child)):not(#ag):not(#ag):not(#ag) { padding-inline: var(--ag-space-04) !important; }
:root body .usage-log :deep(.table-wrapper table[data-cols~='8'] :is(.usage-line, .usage-user > span)):not(#ag) { max-width: 240px; }
/* The wide list says where a request ended. The steps between, and the path beside a mark, are said where there is room
   for them: in the hint, on a card, and to a screen reader. */
.table-wrapper :is(.usage-between, .usage-marked) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

/* A mark under a name is a second line like any other; where its words do not fit, their end is cut and never the mark. */
:root body .ag-cell-lines > .badge:not(:first-child):not(#ag):not(#ag):not(#ag) { justify-content: safe center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* A marked figure is as large as the one beside it, on a card too. */
:root body .data-card-list .ag-cell-lines > .badge:first-child:not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }

/* The figure is the control: its first line carries the link's rule, the pointer finds the whole cell. On a card it stands
   on the lines of the card, and the finger finds a little more than it shows. */
:root body .usage-detail:not(#ag) { position: relative; max-width: 100%; min-height: var(--ag-control); border: 0 !important; background: transparent !important; color: inherit; text-align: inherit; }
:root body .data-card-list .usage-detail:not(#ag) { min-height: 0; }
.data-card-list .usage-detail::after { content: ''; position: absolute; inset: -8px 0; }
:root body .usage-detail:is(:hover, [aria-expanded='true']) .ag-cell-link:not(#ag) { text-decoration-color: currentColor; }

.usage-identifier { display: grid; grid-template-columns: minmax(0, 1fr) var(--ag-control-sm); align-items: center; }
.usage-identifier > button { display: inline-grid; place-items: center; width: var(--ag-control-sm); height: var(--ag-control-sm); }

/* Two columns, name left and figure right, in groups parted by one rule. */
:root body .usage-breakdown:not(#ag) { z-index: 100000; padding: var(--ag-space-03) var(--ag-space-05); overflow: auto; overscroll-behavior: contain; font-variant-numeric: tabular-nums; }
:root body .usage-breakdown-group + .usage-breakdown-group:not(#ag) { margin-top: var(--ag-space-03); padding-top: var(--ag-space-03); border-top: 1px solid color-mix(in srgb, var(--ag-paper) 36%, transparent) !important; }
.usage-breakdown-line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--ag-space-05); min-height: var(--ag-size-xs); }
.usage-breakdown-line > :last-child { margin-inline-start: auto; font-weight: 600; text-align: end; overflow-wrap: anywhere; }
</style>
