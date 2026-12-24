<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import OpsBars, { type OpsBar } from './OpsBars.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { opsAPI, type OpsAccountAvailabilityStatsResponse, type OpsConcurrencyStatsResponse, type OpsUserConcurrencyStatsResponse } from '@/api/admin/ops'

interface Props {
  platformFilter?: string
  groupIdFilter?: number | null
  refreshToken: number
}

const props = withDefaults(defineProps<Props>(), {
  platformFilter: '',
  groupIdFilter: null
})

const { t } = useI18n()

const loading = ref(false)
const errorMessage = ref('')
const concurrency = ref<OpsConcurrencyStatsResponse | null>(null)
const availability = ref<OpsAccountAvailabilityStatsResponse | null>(null)
const userConcurrency = ref<OpsUserConcurrencyStatsResponse | null>(null)

// 用户视图开关
const showByUser = ref(false)

const realtimeEnabled = computed(() => {
  return (concurrency.value?.enabled ?? true) && (availability.value?.enabled ?? true)
})

function safeNumber(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0
}

// 计算显示维度
const displayDimension = computed<'platform' | 'group' | 'account' | 'user'>(() => {
  if (showByUser.value) {
    return 'user'
  }
  if (typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0) {
    return 'account'
  }
  if (props.platformFilter) {
    return 'group'
  }
  return 'platform'
})

// 平台/分组汇总行数据
interface SummaryRow {
  key: string
  name: string
  platform?: string
  // 账号统计
  total_accounts: number
  available_accounts: number
  rate_limited_accounts: number
  error_accounts: number
  // 并发统计
  total_concurrency: number
  used_concurrency: number
  waiting_in_queue: number
  // 计算字段
  availability_percentage: number
  concurrency_percentage: number
}

// 账号详细行数据
interface AccountRow {
  key: string
  name: string
  platform: string
  group_name: string
  // 并发
  current_in_use: number
  max_capacity: number
  waiting_in_queue: number
  load_percentage: number
  // 状态
  is_available: boolean
  is_rate_limited: boolean
  rate_limit_remaining_sec?: number
  is_overloaded: boolean
  overload_remaining_sec?: number
  has_error: boolean
  error_message?: string
}

// 用户行数据
interface UserRow {
  key: string
  user_id: number
  user_email: string
  username: string
  current_in_use: number
  max_capacity: number
  waiting_in_queue: number
  load_percentage: number
}

// 平台维度汇总
const platformRows = computed((): SummaryRow[] => {
  const concStats = concurrency.value?.platform || {}
  const availStats = availability.value?.platform || {}

  const platforms = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  return Array.from(platforms).map(platform => {
    const conc = concStats[platform] || {}
    const avail = availStats[platform] || {}

    const totalAccounts = safeNumber(avail.total_accounts)
    const availableAccounts = safeNumber(avail.available_count)
    const totalConcurrency = safeNumber(conc.max_capacity)
    const usedConcurrency = safeNumber(conc.current_in_use)

    return {
      key: platform,
      name: platform.toUpperCase(),
      total_accounts: totalAccounts,
      available_accounts: availableAccounts,
      rate_limited_accounts: safeNumber(avail.rate_limit_count),

      error_accounts: safeNumber(avail.error_count),
      total_concurrency: totalConcurrency,
      used_concurrency: usedConcurrency,
      waiting_in_queue: safeNumber(conc.waiting_in_queue),
      availability_percentage: totalAccounts > 0 ? Math.round((availableAccounts / totalAccounts) * 100) : 0,
      concurrency_percentage: totalConcurrency > 0 ? Math.round((usedConcurrency / totalConcurrency) * 100) : 0
    }
  }).sort((a, b) => b.concurrency_percentage - a.concurrency_percentage)
})

// 分组维度汇总
const groupRows = computed((): SummaryRow[] => {
  const concStats = concurrency.value?.group || {}
  const availStats = availability.value?.group || {}

  const groupIds = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  const rows = Array.from(groupIds)
    .map(gid => {
      const conc = concStats[gid] || {}
      const avail = availStats[gid] || {}

      // 只显示匹配的平台
      if (props.platformFilter && conc.platform !== props.platformFilter && avail.platform !== props.platformFilter) {
        return null
      }

      const totalAccounts = safeNumber(avail.total_accounts)
      const availableAccounts = safeNumber(avail.available_count)
      const totalConcurrency = safeNumber(conc.max_capacity)
      const usedConcurrency = safeNumber(conc.current_in_use)

      return {
        key: gid,
        name: String(conc.group_name || avail.group_name || `Group ${gid}`),
        platform: String(conc.platform || avail.platform || ''),
        total_accounts: totalAccounts,
        available_accounts: availableAccounts,
        rate_limited_accounts: safeNumber(avail.rate_limit_count),
        error_accounts: safeNumber(avail.error_count),
        total_concurrency: totalConcurrency,
        used_concurrency: usedConcurrency,
        waiting_in_queue: safeNumber(conc.waiting_in_queue),
        availability_percentage: totalAccounts > 0 ? Math.round((availableAccounts / totalAccounts) * 100) : 0,
        concurrency_percentage: totalConcurrency > 0 ? Math.round((usedConcurrency / totalConcurrency) * 100) : 0
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)

  return rows.sort((a, b) => b.concurrency_percentage - a.concurrency_percentage)
})

// 账号维度详细
const accountRows = computed((): AccountRow[] => {
  const concStats = concurrency.value?.account || {}
  const availStats = availability.value?.account || {}

  const accountIds = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  const rows = Array.from(accountIds)
    .map(aid => {
      const conc = concStats[aid] || {}
      const avail = availStats[aid] || {}

      // 只显示匹配的分组
      if (typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0) {
        if (conc.group_id !== props.groupIdFilter && avail.group_id !== props.groupIdFilter) {
          return null
        }
      }

      return {
        key: aid,
        name: String(conc.account_name || avail.account_name || `Account ${aid}`),
        platform: String(conc.platform || avail.platform || ''),
        group_name: String(conc.group_name || avail.group_name || ''),
        current_in_use: safeNumber(conc.current_in_use),
        max_capacity: safeNumber(conc.max_capacity),
        waiting_in_queue: safeNumber(conc.waiting_in_queue),
        load_percentage: safeNumber(conc.load_percentage),
        is_available: avail.is_available || false,
        is_rate_limited: avail.is_rate_limited || false,
        rate_limit_remaining_sec: avail.rate_limit_remaining_sec,
        is_overloaded: avail.is_overloaded || false,
        overload_remaining_sec: avail.overload_remaining_sec,
        has_error: avail.has_error || false,
        error_message: avail.error_message || ''
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)

  return rows.sort((a, b) => {
    // 优先显示异常账号
    if (a.has_error !== b.has_error) return a.has_error ? -1 : 1
    if (a.is_rate_limited !== b.is_rate_limited) return a.is_rate_limited ? -1 : 1
    // 然后按负载排序
    return b.load_percentage - a.load_percentage
  })
})

// 用户维度详细
const userRows = computed((): UserRow[] => {
  const userStats = userConcurrency.value?.user || {}

  return Object.keys(userStats)
    .map(uid => {
      const u = userStats[uid] || {}
      return {
        key: uid,
        user_id: safeNumber(u.user_id),
        user_email: u.user_email || `User ${uid}`,
        username: u.username || '',
        current_in_use: safeNumber(u.current_in_use),
        max_capacity: safeNumber(u.max_capacity),
        waiting_in_queue: safeNumber(u.waiting_in_queue),
        load_percentage: safeNumber(u.load_percentage)
      }
    })
    .sort((a, b) => b.current_in_use - a.current_in_use || b.load_percentage - a.load_percentage)
})

const dimensionTitle = (dimension: 'platform' | 'group' | 'account' | 'user') => t(`admin.ops.concurrency.${{ platform: 'byPlatform', group: 'byGroup', account: 'byAccount', user: 'byUser' }[dimension]}`)
const displayTitle = computed(() => dimensionTitle(displayDimension.value))
/** Without the user view, the page's scope decides: platforms, then the platform's groups, then the group's accounts. */
const scopeTitle = computed(() => dimensionTitle(typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0 ? 'account' : props.platformFilter ? 'group' : 'platform'))

const loadTone = (load: number): OpsBar['tone'] => (load >= 90 ? 'crit' : load >= 70 ? 'warn' : 'good')
const queueMark = (waiting: number) => (waiting > 0 ? [{ tone: 'warn' as const, text: t('admin.ops.concurrency.queued', { count: waiting }) }] : [])

/** An account that cannot be scheduled says why, and for how long when that is known. */
function accountMarks(row: AccountRow): NonNullable<OpsBar['marks']> {
  if (row.is_available) return []
  if (row.is_rate_limited) return [{ tone: 'warn', text: t('admin.ops.concurrency.rateLimited', { count: formatDuration(row.rate_limit_remaining_sec || 0) }) }]
  if (row.is_overloaded) return [{ tone: 'crit', text: t('admin.ops.concurrency.overloaded', { time: formatDuration(row.overload_remaining_sec || 0) }) }]
  if (row.has_error) return [{ tone: 'crit', text: t('admin.ops.accountAvailability.accountError') }]
  return [{ text: t('admin.ops.accountAvailability.unavailable') }]
}

const bars = computed<OpsBar[]>(() => {
  if (displayDimension.value === 'user') {
    return userRows.value.map((row) => ({
      key: row.key, label: row.username || row.user_email, title: row.username ? `${row.username} · ${row.user_email}` : row.user_email, marks: queueMark(row.waiting_in_queue),
      text: `${row.current_in_use}/${row.max_capacity}`, value: `${Math.round(row.load_percentage)}%`, share: row.load_percentage, tone: loadTone(row.load_percentage)
    }))
  }
  if (displayDimension.value === 'account') {
    return accountRows.value.map((row) => ({
      key: row.key, label: row.name, title: [row.name, row.group_name, row.error_message].filter(Boolean).join(' · '), marks: [...accountMarks(row), ...queueMark(row.waiting_in_queue)],
      text: `${row.current_in_use}/${row.max_capacity}`, value: `${Math.round(row.load_percentage)}%`, share: row.load_percentage, tone: loadTone(row.load_percentage)
    }))
  }
  return (displayDimension.value === 'group' ? groupRows.value : platformRows.value).map((row) => ({
    key: row.key, label: row.name, title: row.platform ? `${row.name} · ${row.platform.toUpperCase()}` : row.name,
    marks: [
      ...(row.rate_limited_accounts > 0 ? [{ tone: 'warn' as const, text: t('admin.ops.concurrency.rateLimited', { count: row.rate_limited_accounts }) }] : []),
      ...(row.error_accounts > 0 ? [{ tone: 'crit' as const, text: t('admin.ops.concurrency.errorAccounts', { count: row.error_accounts }) }] : []),
      ...queueMark(row.waiting_in_queue)
    ],
    text: `${t('admin.ops.accountAvailability.available')} ${row.available_accounts}/${row.total_accounts} · ${row.used_concurrency}/${row.total_concurrency}`,
    value: `${row.concurrency_percentage}%`, share: row.concurrency_percentage, tone: loadTone(row.concurrency_percentage)
  }))
})

async function loadData() {
  loading.value = true
  errorMessage.value = ''
  try {
    if (showByUser.value) {
      // 用户视图模式只加载用户并发数据
      const userData = await opsAPI.getUserConcurrencyStats()
      userConcurrency.value = userData
    } else {
      // 常规模式加载账号/平台/分组数据
      const [concData, availData] = await Promise.all([
        opsAPI.getConcurrencyStats(props.platformFilter, props.groupIdFilter),
        opsAPI.getAccountAvailabilityStats(props.platformFilter, props.groupIdFilter)
      ])
      concurrency.value = concData
      availability.value = availData
    }
  } catch (err: any) {
    console.error('[OpsConcurrencyCard] Failed to load data', err)
    errorMessage.value = err?.response?.data?.detail || t('admin.ops.concurrency.loadFailed')
  } finally {
    loading.value = false
  }
}

// 刷新节奏由父组件统一控制（OpsDashboard Header 的刷新状态/倒计时）
watch(
  () => props.refreshToken,
  () => {
    if (!realtimeEnabled.value) return
    loadData()
  }
)

// 切换用户视图时重新加载数据
watch(
  () => showByUser.value,
  () => {
    loadData()
  }
)

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0s'
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h`
}

watch(
  () => realtimeEnabled.value,
  async (enabled) => {
    if (enabled) {
      await loadData()
    }
  },
  { immediate: true }
)
</script>

<template>
  <section class="ag-plot-room" data-testid="ops-concurrency">
    <TitleCard :title="t('admin.ops.concurrency.title')">
      <!-- Two ways to read one list, one at each side of its name. -->
      <template #left>
        <button type="button" class="ag-choice ops-choice" :aria-pressed="!showByUser" :aria-label="`${t('admin.ops.concurrency.title')} · ${scopeTitle}`" @click="showByUser = false"><span class="ag-choice-label">{{ scopeTitle }}</span></button>
      </template>
      <template #right>
        <button type="button" class="ag-choice ops-choice" :aria-pressed="showByUser" :aria-label="`${t('admin.ops.concurrency.title')} · ${t('admin.ops.concurrency.byUser')}`" @click="showByUser = true"><span class="ag-choice-label">{{ t('admin.ops.concurrency.byUser') }}</span></button>
      </template>
    </TitleCard>
    <p v-if="errorMessage" class="ops-error" role="alert">{{ errorMessage }}</p>
    <div v-if="!realtimeEnabled" class="ag-room-state"><EmptyState compact :title="t('admin.ops.concurrency.disabledHint')" /></div>
    <div v-else-if="!bars.length" class="ag-room-state"><LoadingSpinner v-if="loading" size="md" /><EmptyState v-else compact :title="errorMessage ? '—' : t('admin.ops.concurrency.empty')" /></div>
    <div v-else class="ops-list" role="region" tabindex="0" :aria-label="`${displayTitle} · ${t('admin.ops.concurrency.totalRows', { count: bars.length })}`"><OpsBars :rows="bars" /></div>
  </section>
</template>

<style scoped>
/* The list is as tall as the plot beside it and scrolls inside. */
.ops-list { display: flex; flex: 1; flex-direction: column; max-height: 368px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
/* Under a finger the page goes on where the list ends. */
@media (max-width: 767px) { .ops-list { max-height: 560px; overscroll-behavior: auto; } }
:root body .ag-title-card .ops-choice:not(#ag):not(#ag) { flex: 1; min-width: 0; padding: var(--ag-space-02); }
:root body .ops-error:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: var(--ag-crit-ink) !important; }
</style>
