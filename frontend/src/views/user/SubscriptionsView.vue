<template>
  <AppLayout>
    <div class="ag-set">
      <UserDashboardBalanceWarning v-if="authStore.user" :profile="authStore.user" />
      <PageLoading v-if="loading" />
      <!-- A list that did not load is not an empty one -->
      <EmptyState v-else-if="failed" :title="t('userSubscriptions.failedToLoad')" :action-text="t('subscriptionProgress.retry')" :action-icon="false" @action="loadSubscriptions" />
      <EmptyState v-else-if="subscriptions.length === 0" :title="t('userSubscriptions.noActiveSubscriptions')" :description="t('userSubscriptions.noActiveSubscriptionsDesc')" />
      <template v-else>
        <!-- One room each, row by row: what is used, until when, at what rate -->
        <div class="ag-rooms" data-stack :style="{ '--ag-rooms': columns }">
          <PlanRoom v-for="(subscription, index) in subscriptions" :key="subscription.id" :name="subscription.group?.name || t('payment.groupFallback', { id: subscription.group_id })" :facts="factsOf(subscription)" :style="lastRoom(index, subscriptions.length, columns)">
            <p>{{ platformLabel(subscription.group?.platform || '') }}</p>
            <strong :style="{ '--ag-digits': digits }">{{ figureOf(subscription) }}</strong>
            <div class="subscription-meter" :data-lined="limited || undefined">
              <SubscriptionQuotaProgress v-if="subscription.group?.weekly_limit_usd" :window="getWeeklyWindow(subscription)" />
              <span v-else class="subscription-meter-open" aria-hidden="true" />
            </div>
            <p>{{ weeklyLine(subscription) }}</p>
            <p v-if="subscription.group?.description" data-note>{{ subscriptionWeeklyCopy(subscription.group.description) }}</p>
            <template #floor>
              <!-- What can be done with it; what cannot be renewed says its state in the same place -->
              <button v-if="subscription.status === 'active'" type="button" class="btn btn-secondary" @click="router.push({ path: '/purchase', query: { tab: 'subscription', group: String(subscription.group_id) } })">{{ t('payment.renewNow') }}</button>
              <span v-else class="badge" :class="subscription.status === 'expired' ? 'badge-gray' : 'badge-danger'">{{ t(`userSubscriptions.status.${subscription.status}`) }}</span>
            </template>
          </PlanRoom>
        </div>
        <!-- 额度用完后是否使用余额（用户开关，受管理员许可约束） -->
        <SubscriptionBalanceOverflowCard />
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { subscriptionWeeklyCopy } from '@/utils/subscriptionDisplay'
import PageLoading from '@/components/common/PageLoading.vue'
import SubscriptionBalanceOverflowCard from '@/components/user/SubscriptionBalanceOverflowCard.vue'
import SubscriptionQuotaProgress from '@/components/common/SubscriptionQuotaProgress.vue'

import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import subscriptionsAPI from '@/api/subscriptions'
import type { UserSubscription } from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import UserDashboardBalanceWarning from '@/components/user/dashboard/core/UserDashboardBalanceWarning.vue'
import { useAuthStore } from '@/stores/auth'
import EmptyState from '@/components/common/EmptyState.vue'
import PlanRoom, { type PlanFact } from '@/components/payment/PlanRoom.vue'
import { lastRoom, roomColumns } from '@/components/payment/rooms'
import { groupReading } from '@/utils/currency'
import { formatDateTimeToMinute } from '@/utils/format'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { platformLabel } from '@/utils/platformColors'
import {
  formatSubscriptionMoney,
  getSubscriptionAllowance,
  getExpirationDateRelation,
  getRemainingDurationParts,
  type RemainingDurationParts
} from '@/utils/subscriptionQuota'

const { t } = useI18n()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()

const subscriptions = ref<UserSubscription[]>([])
const loading = ref(true)
const failed = ref(false)

const columns = computed(() => roomColumns(subscriptions.value.length, 3))
const showsPeak = computed(() => subscriptions.value.some(subscription => hasPeakRate(subscription.group)))

function factsOf(subscription: UserSubscription): PlanFact[] {
  const { group, expires_at: expires } = subscription
  return [
    { key: 'expires', label: t('userSubscriptions.expires'), value: expires ? formatExpirationDate(expires, subscription.status) : t('userSubscriptions.noExpiration'), tone: expires ? expirationTone(expires) : undefined },
    { key: 'rate', label: t('payment.planCard.rate'), value: `×${group?.rate_multiplier ?? 1}` },
    ...(showsPeak.value ? [{ key: 'peak', label: t('payment.planCard.peakRate'), value: formatPeakRateWindow(group, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)) || '—' }] : []),
  ]
}

function weeklyUsed(subscription: UserSubscription): string {
  const { used } = getWeeklyWindow(subscription)
  return used === null ? t('subscriptionProgress.unknown') : groupReading(formatSubscriptionMoney(used))
}

/** What is used of the week's allowance, or that it has none. */
function figureOf(subscription: UserSubscription): string {
  const limit = subscription.group?.weekly_limit_usd
  return limit ? `${weeklyUsed(subscription)} / ${groupReading(formatSubscriptionMoney(limit))}` : t('subscriptionProgress.unlimited')
}
/** One size for the figures of all rooms: the longest decides. */
const digits = computed(() => Math.max(1, ...subscriptions.value.map(subscription => figureOf(subscription).length)))
const limited = computed(() => subscriptions.value.some(subscription => subscription.group?.weekly_limit_usd))

/** The window the figure counts, and when it starts again. */
function weeklyLine(subscription: UserSubscription): string {
  const reset = subscription.group?.weekly_limit_usd && subscription.weekly_window_start
    ? t('userSubscriptions.resetIn', { time: formatResetTime(subscription.weekly_window_start, 168) }) : ''
  return [t('userSubscriptions.weekly'), reset].filter(Boolean).join(' · ')
}

async function loadSubscriptions() {
  try {
    loading.value = true
    failed.value = false
    const mine = await subscriptionsAPI.getMySubscriptions()
    subscriptions.value = Array.isArray(mine) ? mine : []
  } catch (error) {
    console.error('Failed to load subscriptions:', error)
    failed.value = true
    appStore.showError(t('userSubscriptions.failedToLoad'))
  } finally {
    loading.value = false
  }
}

function getWeeklyWindow(subscription: UserSubscription) {
  return getSubscriptionAllowance(subscription).windows.find(window => window.period === 'weekly')!
}

function formatExpirationDate(expiresAt: string, status: UserSubscription['status']): string {
  const now = new Date()
  const expires = new Date(expiresAt)
  const diff = expires.getTime() - now.getTime()
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24))
  const relation = getExpirationDateRelation(expires, now)

  if (relation === null) return ''

  const dateStr = formatDateTimeToMinute(expires)
  // The room's foot says that it has expired; here stands when. Until the server has marked it, the word stands here.
  if (relation === 'expired') return status === 'active' ? `${t('userSubscriptions.status.expired')} (${dateStr})` : dateStr

  if (relation === 'today') {
    return `${dateStr} (${t('common.today')})`
  }
  if (relation === 'tomorrow') {
    return `${dateStr} (${t('common.tomorrow')})`
  }

  return t('userSubscriptions.daysRemaining', { days }) + ` (${dateStr})`
}

/** Seven days ahead it warns, three days ahead it presses. */
function expirationTone(expiresAt: string): PlanFact['tone'] {
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  return days <= 3 ? 'crit' : days <= 7 ? 'warn' : undefined
}

function formatDurationParts(parts: RemainingDurationParts): string {
  const unit = parts.days > 0 ? 'days' : parts.hours > 0 ? 'hours' : 'minutes'
  return t(`userSubscriptions.span.${unit}`, { d: parts.days, h: parts.hours, m: parts.minutes })
}

function formatResetTime(windowStart: string | null, windowHours: number): string {
  if (!windowStart) return t('userSubscriptions.windowNotActive')

  const start = new Date(windowStart)
  const end = new Date(start.getTime() + windowHours * 60 * 60 * 1000)
  const parts = getRemainingDurationParts(end)

  return parts ? formatDurationParts(parts) : t('userSubscriptions.windowNotActive')
}

onMounted(() => {
  loadSubscriptions()
})
</script>

<style scoped>
/* The bar with its share under it, both on the room's axis. */
.subscription-meter { width: 50%; max-width: 272px; margin-block: 4px; }
/* Beside a room with a share under its bar, an open bar keeps that line, so the words below stay level. */
@media (min-width: 768px) { .subscription-meter[data-lined] { min-height: 32px; } }
.subscription-meter :deep(.subscription-quota-progress) { flex-direction: column; gap: 4px; }
.subscription-meter :deep(.subscription-quota-progress__track) { flex: none; width: 100%; }
.subscription-meter :deep(.subscription-quota-progress__label) { min-width: 0; line-height: 16px; text-align: center; }
.subscription-meter-open { display: block; height: 12px; border: 1px solid var(--ag-rule); background: repeating-linear-gradient(135deg, var(--ag-ink) 0 1px, transparent 1px 6px); }
</style>
