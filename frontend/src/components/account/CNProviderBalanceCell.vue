<template>
  <div v-if="visible" class="ag-usage-stack">
    <!-- Balance (snapshot or probe result), its low mark (reactive 402/429 marker or probe-detected), then the query. -->
    <p class="ag-usage-band" :data-tone="balanceLow ? 'warn' : undefined">
      <span v-if="balanceLow">{{ t('admin.accounts.cnProviders.balanceLow') }}</span>
      <strong data-test="cn-provider-balance-value" :title="t('admin.accounts.cnProviders.balanceProbeTooltip')">{{ balanceLabel }}</strong>
    </p>
    <p v-if="error" class="ag-usage-band" role="alert" data-tone="crit" :title="error">{{ truncatedError }}</p>
    <div class="ag-floor" data-bleed>
      <button
        type="button"
        class="btn btn-secondary"
        data-test="cn-provider-balance-probe"
        :disabled="loading"
        :title="t('admin.accounts.cnProviders.balanceProbeTooltip')"
        @click="handleProbe"
      >
        <Icon v-if="loading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('admin.accounts.cnProviders.probe') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { formatCny } from '@/utils/currency'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { CNProviderBalanceEntry, CNProviderBalanceResult } from '@/api/admin/cnProviders'
import type { Account } from '@/types'
import { cnBalanceCellVisible } from './credentialsBuilder'
import { useUsageNote } from './usageSummary'

const props = defineProps<{
  account: Account
}>()

const { t } = useI18n()

// 仅 kimi / deepseek payg 账号有公开余额端点（智谱 payg 无）。
const visible = computed(() => cnBalanceCellVisible(props.account))

const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<CNProviderBalanceResult | null>(null)

const extraKey = (suffix: string) => `${props.account.platform}_${suffix}`

// 落库快照（后端周期探测/响应式写入 account.Extra）。
const snapshotBalance = computed(() => {
  const v = props.account.extra?.[extraKey('balance')]
  return typeof v === 'number' ? v : null
})
const snapshotCurrency = computed(() => {
  const v = props.account.extra?.[extraKey('balance_currency')]
  return typeof v === 'string' ? v : ''
})
// 多币种快照（后端写 <platform>_balances：[{currency, balance}]，deepseek CNY+USD）。
const snapshotBalances = computed<CNProviderBalanceEntry[]>(() => {
  const v = props.account.extra?.[extraKey('balances')]
  if (!Array.isArray(v)) return []
  return v.flatMap((item): CNProviderBalanceEntry[] => {
    if (!item || typeof item !== 'object') return []
    const { currency, balance } = item as Record<string, unknown>
    if (typeof currency !== 'string' || typeof balance !== 'number') return []
    return [{ currency, balance }]
  })
})
const balanceLow = computed(() => props.account.extra?.[extraKey('balance_low')] === true)

// 优先用探测结果，其次落库快照。多币种返回全部明细，否则主币种单条。
const currentEntries = computed<CNProviderBalanceEntry[]>(() => {
  if (data.value && data.value.success) {
    if (data.value.balances && data.value.balances.length > 0) return data.value.balances
    return [{ currency: data.value.currency || '', balance: data.value.balance }]
  }
  if (snapshotBalances.value.length > 0) return snapshotBalances.value
  if (snapshotBalance.value != null) {
    return [{ currency: snapshotCurrency.value, balance: snapshotBalance.value }]
  }
  return []
})

const formatEntry = (entry: CNProviderBalanceEntry): string => {
  if (entry.currency === 'USD') return formatCny(entry.balance)
  const fixed = entry.balance >= 100 ? entry.balance.toFixed(0) : entry.balance.toFixed(2)
  return !entry.currency || entry.currency === 'CNY' ? `¥${fixed}` : `${entry.currency} ${fixed}`
}

const balanceLabel = computed(() => {
  if (currentEntries.value.length === 0) {
    // 修复:此前误引 admin.accounts.grokBalance(实际嵌套在 usageWindow 下),
    // 未命中时渲染原始 key。CN 供应商使用自己的占位键。
    return t('admin.accounts.cnProviders.balance')
  }
  return currentEntries.value.map(formatEntry).join(' · ')
})

const reportedBalance = computed(() => (currentEntries.value.length > 0 ? balanceLabel.value : undefined))
useUsageNote(() => visible.value && balanceLow.value && { text: t('admin.accounts.cnProviders.balanceLow'), value: reportedBalance.value, tone: 'warn' })
useUsageNote(() => visible.value && !balanceLow.value && Boolean(reportedBalance.value) && { text: t('admin.accounts.ollamaCloud.balance'), value: reportedBalance.value })

const extractErrorMessage = (e: unknown): string => {
  const err = e as {
    message?: string
    reason?: string
    response?: { data?: { message?: string; error?: string } }
  }
  return (
    err?.message ||
    err?.reason ||
    err?.response?.data?.message ||
    err?.response?.data?.error ||
    t('common.error')
  )
}

const truncatedError = computed(() => {
  if (!error.value) return ''
  return error.value.length > 80 ? `${error.value.slice(0, 80)}...` : error.value
})

const handleProbe = async () => {
  if (loading.value) return
  loading.value = true
  error.value = null
  try {
    const result = await adminAPI.cnProviders.queryBalance(props.account.id)
    // 失败时保留快照展示（仅显示错误行），成功才覆盖。
    if (result.success) {
      data.value = result
    } else {
      error.value = result.error || t('common.error')
    }
  } catch (e) {
    error.value = extractErrorMessage(e)
  } finally {
    loading.value = false
  }
}

watch(
  () => props.account.id,
  () => {
    data.value = null
    error.value = null
    loading.value = false
  }
)
</script>
