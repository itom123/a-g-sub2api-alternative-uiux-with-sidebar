<template>
  <HelpTooltip v-if="hints.length" :spaced="false" width-class="w-max max-w-[320px]" class="ag-account-state" data-testid="account-status-detail">
    <!-- Two lines at most: the state as one mark and one word; under it why, or until when. Red needs somebody's hand, amber
         is held back; both say so without a pointer, and the whole reason with its exact times is the hint. A pause made by
         a rule opens its record. Models held back share one line and one size (owner, 6 December 2026: "统一尺寸"). -->
    <template #trigger>
      <span class="ag-account-state-lines">
        <button v-if="pausedByRule" type="button" class="badge badge-warning" :title="t('admin.accounts.status.viewTempUnschedDetails')" @click="handleTempUnschedClick">{{ statusText }}</button>
        <span v-else class="badge" :class="statusClass">{{ statusText }}</span>
        <span v-if="detail" class="ag-account-state-when" data-testid="account-status-reason">{{ detail }}</span>
        <span v-else-if="activeModelStatuses.length" class="ag-account-state-when" data-tone="warn">
          <span v-for="item in activeModelStatuses" :key="`${item.kind}-${item.model}`">
            <Icon v-if="item.kind === 'credits_active'" name="bolt" size="xs" aria-hidden="true" />{{ item.kind === 'credits_exhausted' ? t('admin.accounts.status.creditsExhausted') : formatScopeName(item.model) }} {{ formatCountdown(item.reset_at) }}
          </span>
        </span>
        <!-- Past its date and still at work: nothing pauses it. -->
        <span v-else-if="expired && !expiredStops" class="ag-account-state-when" data-tone="warn">{{ t('admin.accounts.status.expired') }}</span>
      </span>
    </template>
    <p v-for="hint in hints" :key="hint" class="ag-account-state-hint">{{ hint }}</p>
  </HelpTooltip>
  <span v-else class="badge" :class="statusClass">{{ statusText }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import type { Account } from '@/types'
import { formatCountdown, formatDate, formatDateTime, formatDateTimeToMinute, formatTime } from '@/utils/format'

const { t } = useI18n()

const props = defineProps<{
  account: Account
}>()

const emit = defineEmits<{
  (e: 'show-temp-unsched', account: Account): void
}>()

// Computed: is rate limited (429)
const isRateLimited = computed(() => {
  if (!props.account.rate_limit_reset_at) return false
  return new Date(props.account.rate_limit_reset_at) > new Date()
})

type AccountModelStatusItem = {
  kind: 'rate_limit' | 'credits_exhausted' | 'credits_active'
  model: string
  reset_at: string
}

// Computed: active model statuses (普通模型限流 + 积分耗尽 + 走积分中)
const activeModelStatuses = computed<AccountModelStatusItem[]>(() => {
  const extra = props.account.extra as Record<string, unknown> | undefined
  const modelLimits = extra?.model_rate_limits as
    | Record<string, { rate_limited_at: string; rate_limit_reset_at: string }>
    | undefined
  const now = new Date()
  const items: AccountModelStatusItem[] = []

  if (!modelLimits) return items

  // 检查 AICredits key 是否生效（积分是否耗尽）
  const aiCreditsEntry = modelLimits['AICredits']
  const hasActiveAICredits = aiCreditsEntry && new Date(aiCreditsEntry.rate_limit_reset_at) > now
  const allowOverages = !!(extra?.allow_overages)

  for (const [model, info] of Object.entries(modelLimits)) {
    if (new Date(info.rate_limit_reset_at) <= now) continue

    if (model === 'AICredits') {
      // AICredits key → 积分已用尽
      items.push({ kind: 'credits_exhausted', model, reset_at: info.rate_limit_reset_at })
    } else if (allowOverages && !hasActiveAICredits) {
      // 普通模型限流 + overages 启用 + 积分可用 → 正在走积分
      items.push({ kind: 'credits_active', model, reset_at: info.rate_limit_reset_at })
    } else {
      // 普通模型限流
      items.push({ kind: 'rate_limit', model, reset_at: info.rate_limit_reset_at })
    }
  }

  return items
})

const formatScopeName = (scope: string): string => {
  const aliases: Record<string, string> = {
    // Claude 系列
    'claude-fable-5-2': 'CFable52',
    'claude-mythos-5-2': 'CMythos52',
    'claude-fable-5-1': 'CFable51',
    'claude-fable-5': 'CFable5',
    'claude-opus-4-6': 'COpus46',
    'claude-opus-4-6-thinking': 'COpus46T',
    'claude-opus-4-7': 'COpus47',
    'claude-opus-4-8': 'COpus48',
    'claude-opus-5-6': 'COpus56',
    'claude-opus-5-5': 'COpus55',
    'claude-opus-5': 'COpus5',
    'claude-sonnet-4-6': 'CSon46',
    'claude-sonnet-4-5': 'CSon45',
    'claude-sonnet-4-5-thinking': 'CSon45T',
    'claude-sonnet-5-6': 'CSon56',
    'claude-sonnet-5-5': 'CSon55',
    'claude-sonnet-5': 'CSon5',
    // Gemini 2.5 系列
    'gemini-2.5-flash': 'G25F',
    'gemini-2.5-flash-lite': 'G25FL',
    'gemini-2.5-flash-thinking': 'G25FT',
    'gemini-2.5-pro': 'G25P',
    'gemini-2.5-flash-image': 'G25I',
    // Gemini 3.5 系列
    'gemini-3.5-flash': 'G35F',
    // Gemini 3 系列
    'gemini-3-flash': 'G3F',
    'gemini-3.1-pro-high': 'G3PH',
    'gemini-3.1-pro-low': 'G3PL',
    'gemini-3-pro-image': 'G3PI',
    'gemini-3.1-flash-image': 'G31FI',
    // 其他
    'gpt-oss-120b-medium': 'GPT120',
    'tab_flash_lite_preview': 'TabFL',
    // 旧版 scope 别名（兼容）
    claude: 'Claude',
    claude_sonnet: 'CSon',
    claude_opus: 'COpus',
    claude_haiku: 'CHaiku',
    gemini_text: 'Gemini',
    gemini_image: 'GImg',
    gemini_flash: 'GFlash',
    gemini_pro: 'GPro',
  }
  return aliases[scope] || scope
}

// Computed: is overloaded (529)
const isOverloaded = computed(() => {
  if (!props.account.overload_until) return false
  return new Date(props.account.overload_until) > new Date()
})

// Computed: is temp unschedulable
const isTempUnschedulable = computed(() => {
  if (!props.account.temp_unschedulable_until) return false
  return new Date(props.account.temp_unschedulable_until) > new Date()
})

// Computed: has error status
const hasError = computed(() => {
  return props.account.status === 'error'
})

const isQuotaExceeded = computed(() => {
  const exceeded = (used?: number | null, limit?: number | null) =>
    typeof limit === 'number' && limit > 0 && typeof used === 'number' && used >= limit
  return (
    exceeded(props.account.quota_used, props.account.quota_limit) ||
    exceeded(props.account.quota_daily_used, props.account.quota_daily_limit) ||
    exceeded(props.account.quota_weekly_used, props.account.quota_weekly_limit)
  )
})

// Past its date. With the automatic pause it gets no more traffic, though its status and its switch still say otherwise.
const expired = computed(() => Boolean(props.account.expires_at) && props.account.expires_at! * 1000 <= Date.now())
const expiredStops = computed(() => expired.value && props.account.auto_pause_on_expired && !hasError.value && props.account.status === 'active')

// The account as a whole is held back: by the provider's limit (429), its load (529), or a rule of ours. It comes back by itself.
const held = computed<'limited' | 'overloaded' | 'paused' | null>(() => {
  if (hasError.value || expiredStops.value) return null
  if (isRateLimited.value) return 'limited'
  if (isOverloaded.value) return 'overloaded'
  return isTempUnschedulable.value ? 'paused' : null
})
const pausedByRule = computed(() => held.value === 'paused')
const resumes = computed(() => {
  const until = held.value === 'limited' ? props.account.rate_limit_reset_at : held.value === 'overloaded' ? props.account.overload_until : held.value === 'paused' ? props.account.temp_unschedulable_until : null
  const time = until ? formatCountdown(until) : null
  return time ? t('admin.accounts.status.rateLimitedAutoResume', { time }) : ''
})
const expiry = computed(() => props.account.expires_at ? new Date(props.account.expires_at * 1000) : null)
/** The second line: why it stopped, since when, or until when. */
const detail = computed(() => (hasError.value ? props.account.error_message : expiredStops.value ? formatDate(expiry.value, { year: 'numeric', month: '2-digit', day: '2-digit' }) : resumes.value) || '')

const hints = computed(() => {
  const list: string[] = []
  if (hasError.value && props.account.error_message) list.push(props.account.error_message)
  if (expired.value) list.push([`${t('admin.accounts.expiresAt')} ${formatDateTimeToMinute(expiry.value)}`, props.account.auto_pause_on_expired && t('admin.accounts.autoPauseOnExpired')].filter(Boolean).join(' · '))
  if (isRateLimited.value) list.push(`429 · ${t('admin.accounts.status.rateLimitedUntil', { time: formatDateTime(props.account.rate_limit_reset_at) })}`)
  if (isOverloaded.value) list.push(`529 · ${t('admin.accounts.status.overloadedUntil', { time: formatTime(props.account.overload_until) })}`)
  if (pausedByRule.value) list.push(t('admin.accounts.status.tempUnschedulableUntil', { time: formatDateTime(props.account.temp_unschedulable_until) }))
  for (const item of activeModelStatuses.value) {
    const time = formatDateTimeToMinute(item.reset_at)
    list.push(item.kind === 'credits_exhausted'
      ? t('admin.accounts.status.creditsExhaustedUntil', { time })
      : t(item.kind === 'credits_active' ? 'admin.accounts.status.modelCreditOveragesUntil' : 'admin.accounts.status.modelRateLimitedUntil', { model: item.model, time }))
  }
  return list
})

// Computed: status badge class
const statusClass = computed(() => {
  if (hasError.value) {
    return 'badge-danger'
  }
  if (held.value || expiredStops.value) {
    return 'badge-warning'
  }
  if (props.account.status !== 'active') {
    return props.account.status === 'error' ? 'badge-danger' : 'badge-gray'
  }
  if (isQuotaExceeded.value) {
    return 'badge-warning'
  }
  if (!props.account.schedulable) {
    return 'badge-gray'
  }
  return 'badge-success'
})

// Computed: status text
const statusText = computed(() => {
  if (hasError.value) {
    return t('admin.accounts.status.error')
  }
  if (expiredStops.value) {
    return t('admin.accounts.status.expired')
  }
  if (held.value) {
    return t(`admin.accounts.status.${{ limited: 'rateLimited', overloaded: 'overloaded', paused: 'tempUnschedulable' }[held.value]}`)
  }
  if (props.account.status !== 'active') {
    return t(`admin.accounts.status.${props.account.status}`)
  }
  if (isQuotaExceeded.value) {
    return t('admin.accounts.status.quotaExceeded')
  }
  if (!props.account.schedulable) {
    return t('admin.accounts.status.paused')
  }
  return t(`admin.accounts.status.${props.account.status}`)
})

const handleTempUnschedClick = () => {
  if (!isTempUnschedulable.value) return
  emit('show-temp-unsched', props.account)
}
</script>

<style scoped>
.ag-account-state { max-width: 100%; }
.ag-account-state-lines { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; min-width: 0; max-width: 100%; cursor: help; }
/* In the corner of a card the reason leaves the name its room; the whole of it is in the hint. */
.data-card .ag-account-state-lines { justify-items: end; max-width: 112px; }
@media (min-width: 640px) { .data-card .ag-account-state-lines { max-width: 320px; } }
/* The state stands on the line of the account's name. */
:root body .data-card .ag-account-state-lines > .badge:first-child:not(#ag):not(#ag) { min-height: var(--ag-lead-body); }
/* The state is one line in the row's type; why, or until when, is a caption under it, as under every name of the list. */
:root body .ag-account-state-lines > .badge:not(#ag) { min-height: 0; padding: 0; border: 0 !important; background: transparent !important; white-space: nowrap; text-decoration: underline dotted; text-underline-offset: 4px; }
:root body .ag-account-state-lines > button.badge:not(#ag) { display: inline-flex; align-items: center; gap: var(--ag-space-03); font-weight: 600; text-decoration-style: solid; cursor: pointer; }
:root body .ag-account-state-when:not(#ag):not(#ag):not(#ag) { overflow: hidden; max-width: 100%; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ag-account-state-when > span:not(#ag):not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
:root body .ag-account-state-when[data-tone='warn']:not(#ag):not(#ag):not(#ag) { font-weight: 600; color: var(--ag-warn-ink) !important; }
.ag-account-state-when > span + span::before { content: ' · '; }
.ag-account-state-when svg { display: inline-block; width: 12px; height: 12px; margin-inline-end: var(--ag-space-02); vertical-align: -2px; }
.ag-account-state-hint { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.ag-account-state-hint + .ag-account-state-hint { margin-top: var(--ag-space-02); }
</style>
