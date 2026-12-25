<template>
  <div class="ag-usage-stack">
    <!-- What was found out in bands, said once each; then one floor: read the windows again, read the count, spend a reset.
         The count is read-only. Only the reset, after a query shows a redeemable credit and the operator confirms, consumes
         one. Setup tokens have no credits: there the floor is the parent's refresh alone (#pre-actions). -->
    <template v-if="visible">
      <p class="ag-usage-band" aria-live="polite" data-testid="reset-availability" :data-tone="blocked ? 'warn' : undefined" :hidden="!availability">
        <span :data-testid="heldBack">{{ availability }}</span>
      </p>
      <p v-if="primaryCredit?.expires_at" class="ag-usage-band" data-testid="claude-reset-expiry" :title="creditTitle">
        {{ t('admin.accounts.claudeResetCredits.expiresAt', { time: formatTime(primaryCredit.expires_at, 'short') }) }}
      </p>
      <p v-if="error" role="alert" class="ag-usage-band" data-tone="crit">{{ t('admin.accounts.claudeResetCredits.error') }}</p>
      <p
        v-if="redeemFeedback"
        class="ag-usage-band"
        data-testid="claude-reset-feedback"
        :role="redeemFeedback.kind === 'success' ? 'status' : 'alert'"
        :data-tone="redeemFeedback.kind === 'success' ? undefined : redeemFeedback.kind === 'warning' ? 'warn' : 'crit'"
      >{{ redeemFeedback.text }}</p>
    </template>
    <div v-if="visible || $slots['pre-actions']" class="ag-floor" data-bleed>
      <slot name="pre-actions" />
      <!-- A figure under its name, like the figures of the OpenAI panel: beside it, both broke in two. -->
      <button v-if="visible" type="button" class="ag-usage-fact" data-testid="claude-reset-count" :disabled="loading || redeeming" :title="countButtonTitle" :aria-busy="loading" @click="refresh">
        <span>{{ t('admin.accounts.claudeResetCredits.count') }}</span><strong>{{ status ? totalResets : t('admin.accounts.usageWindow.notQueried') }}</strong>
      </button>
      <button v-if="visible" type="button" class="btn btn-primary" data-testid="claude-reset-redeem" :disabled="redeeming || loading || !canRedeem" :title="redeemButtonTitle" @click="openRedeemConfirm">
        <Icon v-if="redeeming" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('admin.accounts.claudeResetCredits.reset') }}
      </button>
    </div>

    <ConfirmDialog
      v-if="visible"
      :show="showRedeemConfirm"
      :title="t('admin.accounts.claudeResetCredits.confirmTitle')"
      :message="confirmMessage"
      :confirm-text="t('admin.accounts.claudeResetCredits.reset')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmRedeem"
      @cancel="showRedeemConfirm = false"
    />
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Account } from '@/types'
import {
  getClaudeResetCredits,
  redeemClaudeResetCredit,
  type ClaudeResetCredits,
  type ClaudeResetOutcome
} from '@/api/admin/claudeResetCredits'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { formatDateTime, formatDateTimeToMinute } from '@/utils/format'

const props = defineProps<{ account: Account }>()
// Fired after a redemption attempt so the parent can refresh the usage row.
const emit = defineEmits<{ redeemed: [outcome: ClaudeResetOutcome] }>()
const { t } = useI18n()
const status = ref<ClaudeResetCredits | null>(null)
const loading = ref(false)
const error = ref(false)
const redeeming = ref(false)
const showRedeemConfirm = ref(false)
const redeemFeedback = ref<{ kind: 'success' | 'warning' | 'error'; text: string } | null>(null)
// One key per operator confirmation. It survives a failed request so retrying the
// same confirmation replays server-side instead of claiming a second reset.
let pendingKey: string | null = null
let generation = 0

const visible = computed(() => props.account.platform === 'anthropic' && props.account.type === 'oauth')

watch(() => [props.account.id, props.account.platform, props.account.type], () => {
  generation++
  status.value = null
  loading.value = false
  error.value = false
  redeeming.value = false
  showRedeemConfirm.value = false
  redeemFeedback.value = null
  pendingKey = null
})

// 与 OpenAIQuotaResetCell 的到期时间格式保持一致
const formatTime = (value: string, style: 'short' | 'full'): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return style === 'full' ? formatDateTimeToMinute(date) : formatDateTime(date, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(', ', ' ')
}

// 与 Codex 的「次数」一致：显示持有的剩余次数，而不是此刻可兑换的次数
const totalResets = computed(() => (status.value?.credits ?? []).reduce((sum, c) => sum + c.resets_left, 0))

// 优先展示下一张会被使用的券（仅它可能 redeemable），否则取最早到期的一张
const primaryCredit = computed(() => {
  const credits = status.value?.credits ?? []
  return credits.find(c => c.redeemable) ?? [...credits].sort((a, b) => expiryMs(a.expires_at) - expiryMs(b.expires_at))[0] ?? null
})

// 缺失或无法解析的到期时间排在最后
function expiryMs(value?: string): number {
  const ms = value ? new Date(value).getTime() : NaN
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms
}

// 仅在冷却时间仍在未来时提示（后端已清理过期值，这里防御性再判断一次）
const cooldownActive = computed(() => {
  const until = status.value?.cooldown_until
  return !!until && new Date(until).getTime() > Date.now()
})

const creditTitle = computed(() => {
  const credit = primaryCredit.value
  if (!credit) return ''
  const lines = [credit.label]
  if (credit.expires_at) lines.push(t('admin.accounts.claudeResetCredits.expiresAtFull', { time: formatTime(credit.expires_at, 'full') }))
  if (credit.clears.length) lines.push(t('admin.accounts.claudeResetCredits.clears', { windows: windowLabels(credit.clears) }))
  if (credit.use_requires_limit) lines.push(t('admin.accounts.claudeResetCredits.requiresLimit'))
  return lines.join('\n')
})

// 已知窗口显示为可读名称，未知窗口原样显示
const windowKeys: Record<string, string> = {
  five_hour: 'fiveHour',
  seven_day: 'sevenDay',
  seven_day_overage_included: 'sevenDayOverage'
}
function windowLabels(windows?: string[]): string {
  return (windows ?? []).map(w => windowKeys[w] ? t(`admin.accounts.claudeResetCredits.windows.${windowKeys[w]}`) : w).join(', ')
}

const countButtonTitle = computed(() => {
  if (!status.value) return t('admin.accounts.claudeResetCredits.countTooltipLoad')
  return [
    t('admin.accounts.claudeResetCredits.countTooltipRefresh'),
    t('admin.accounts.claudeResetCredits.fetched', { time: formatTime(status.value.fetched_at, 'full') })
  ].join('\n')
})

const canRedeem = computed(() => (status.value?.available_count ?? 0) > 0)

const redeemButtonTitle = computed(() => {
  if (redeeming.value) return t('admin.accounts.usageWindow.resettingWindow')
  if (loading.value) return t('admin.accounts.usageWindow.checkingCredits')
  if (!status.value) return t('admin.accounts.claudeResetCredits.resetTooltipNeedQuery')
  if (!canRedeem.value) {
    if (!status.value.eligible) return t('admin.accounts.claudeResetCredits.ineligible')
    if (cooldownActive.value) return t('admin.accounts.claudeResetCredits.cooldown', { time: formatTime(status.value.cooldown_until!, 'short') })
    if (totalResets.value > 0 && primaryCredit.value?.use_requires_limit) return t('admin.accounts.claudeResetCredits.requiresLimit')
    return t('admin.accounts.claudeResetCredits.resetTooltipNone')
  }
  return t('admin.accounts.claudeResetCredits.resetTooltipReady')
})

const confirmMessage = computed(() => {
  const next = status.value?.credits.find(c => c.redeemable)
  return t('admin.accounts.claudeResetCredits.confirmMessage', {
    windows: windowLabels(next?.clears) || '—',
    count: Math.max(totalResets.value - 1, 0)
  })
})

// Said only when there is something to say: work in hand, or why a known credit cannot be spent. Before a query the count
// itself says that it is not known; a reset that can be used says so by being enabled.
const availability = computed(() => (loading.value || redeeming.value || (status.value && !canRedeem.value) ? redeemButtonTitle.value : ''))
// Which of the two temporary reasons holds a known credit back.
const heldBack = computed(() => {
  if (!availability.value || loading.value || redeeming.value || !status.value) return undefined
  if (cooldownActive.value) return 'claude-reset-cooldown'
  return status.value.eligible && totalResets.value > 0 ? 'claude-reset-not-usable' : undefined
})
const blocked = computed(() => Boolean(status.value && !loading.value && !redeeming.value && (!status.value.eligible || cooldownActive.value)))

function newOperationKey(accountID: number): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `claude-reset-${accountID}-${id}`
}

function openRedeemConfirm() {
  if (redeeming.value || loading.value || !canRedeem.value) return
  showRedeemConfirm.value = true
}

function outcomeFeedback(result: ClaudeResetOutcome): { kind: 'success' | 'warning' | 'error'; text: string } {
  const key = 'admin.accounts.claudeResetCredits.outcome'
  switch (result.outcome) {
    case 'reset':
      return { kind: 'success', text: t(`${key}.reset`, { windows: windowLabels(result.cleared) || '—' }) }
    case 'already_used':
      return { kind: 'warning', text: t(`${key}.alreadyUsed`) }
    case 'cooldown':
      return {
        kind: 'warning',
        text: result.cooldown_until
          ? t(`${key}.cooldownUntil`, { time: formatTime(result.cooldown_until, 'short') })
          : t(`${key}.cooldown`)
      }
    case 'not_limited':
      return { kind: 'warning', text: t(`${key}.notLimited`) }
    case 'ineligible':
      return { kind: 'error', text: t(`${key}.ineligible`) }
    default:
      if (result.reason === 'upstream_unavailable') return { kind: 'warning', text: t(`${key}.unavailable`) }
      return { kind: 'warning', text: t(`${key}.unknown`) }
  }
}

// Refusals issued before any claim was sent: the next attempt is a new confirmation.
const preClaimRefusals = new Set(['CLAUDE_RESET_BUSY', 'CLAUDE_RESET_NOT_AVAILABLE', 'CLAUDE_RESET_UNRESOLVED', 'CLAUDE_RESET_UPSTREAM_UNAVAILABLE'])

function errorText(e: unknown): string {
  const err = e as { reason?: string; message?: string }
  switch (err?.reason) {
    case 'CLAUDE_RESET_UNRESOLVED': return t('admin.accounts.claudeResetCredits.outcome.unknown')
    case 'CLAUDE_RESET_BUSY': return t('admin.accounts.claudeResetCredits.outcome.busy')
    case 'CLAUDE_RESET_NOT_AVAILABLE': return t('admin.accounts.claudeResetCredits.outcome.notAvailable')
    case 'CLAUDE_RESET_UPSTREAM_UNAVAILABLE': return t('admin.accounts.claudeResetCredits.outcome.unavailable')
    case 'IDEMPOTENCY_IN_PROGRESS': return t('admin.accounts.claudeResetCredits.outcome.inProgress')
    case 'IDEMPOTENCY_RETRY_BACKOFF': return t('admin.accounts.claudeResetCredits.outcome.retryBackoff')
    default: return err?.message || t('admin.accounts.claudeResetCredits.outcome.failed')
  }
}

async function confirmRedeem() {
  showRedeemConfirm.value = false
  if (redeeming.value || loading.value || !canRedeem.value) return
  const accountID = props.account.id
  const current = generation
  pendingKey ??= newOperationKey(accountID)
  redeeming.value = true
  redeemFeedback.value = null
  try {
    const result = await redeemClaudeResetCredit(accountID, pendingKey)
    if (current !== generation) return
    // A definite server answer ends this confirmation; the next one gets a new key.
    pendingKey = null
    redeemFeedback.value = outcomeFeedback(result)
    redeeming.value = false
    emit('redeemed', result)
    await refresh()
  } catch (e) {
    if (current !== generation) return
    // Transport or unknown errors keep the key so a retry replays server-side.
    if (preClaimRefusals.has((e as { reason?: string })?.reason ?? '')) pendingKey = null
    redeemFeedback.value = { kind: 'error', text: errorText(e) }
  } finally {
    if (current === generation) redeeming.value = false
  }
}

async function refresh() {
  if (loading.value || redeeming.value) return
  const current = ++generation
  loading.value = true
  error.value = false
  try {
    const result = await getClaudeResetCredits(props.account.id)
    if (current === generation) status.value = result
  } catch {
    if (current === generation) { error.value = true; status.value = null }
  } finally {
    if (current === generation) loading.value = false
  }
}
</script>
