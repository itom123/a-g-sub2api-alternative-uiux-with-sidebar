<template>
  <div v-if="state?.eligible" class="ag-usage-stack min-w-0 max-w-full" data-testid="opencode-go-usage-cell">
    <p
      v-if="snapshot && snapshot.status !== 'ok'"
      class="ag-usage-band"
      role="alert"
      :data-tone="snapshot.status === 'unauthorized' ? 'warn' : 'crit'"
      data-testid="opencode-go-status-badge"
    >{{ statusLabel }}</p>
    <div class="ag-usage-windows">
      <UsageProgressBar
        v-if="snapshot?.data?.rolling"
        :label="t('admin.accounts.opencodeGo.rollingShort')"
        :utilization="snapshot.data.rolling.percent"
        :resets-at="snapshot.data.rolling.resets_at"
        color="indigo"
        data-testid="opencode-go-rolling"
      />
      <UsageProgressBar
        v-if="snapshot?.data?.weekly"
        :label="t('admin.accounts.opencodeGo.weeklyShort')"
        :utilization="snapshot.data.weekly.percent"
        :resets-at="snapshot.data.weekly.resets_at"
        color="emerald"
        data-testid="opencode-go-weekly"
      />
      <UsageProgressBar
        v-if="snapshot?.data?.monthly"
        :label="t('admin.accounts.opencodeGo.monthlyShort')"
        :utilization="snapshot.data.monthly.percent"
        :resets-at="snapshot.data.monthly.resets_at"
        color="amber"
        data-testid="opencode-go-monthly"
      />
    </div>
    <!-- What else the account's details know (today's traffic) stands over the button, which is the floor in every panel. -->
    <slot />
    <div class="ag-floor" data-bleed>
      <button type="button" class="btn btn-secondary" :disabled="refreshing" data-testid="opencode-go-usage-query" @click="refreshUsage">
        <Icon v-if="refreshing" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
        {{ t('admin.accounts.usageWindow.activeQuery') }}
      </button>
    </div>
  </div>
  <p v-else class="ag-usage-band">—</p>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Account, OpenCodeGoUsageState } from '@/types'
import UsageProgressBar from './UsageProgressBar.vue'
import { useUsageNote } from './usageSummary'

const props = defineProps<{ account: Account }>()
const emit = defineEmits<{ updated: [state: OpenCodeGoUsageState] }>()
const { t } = useI18n()
const state = ref(props.account.opencode_go_usage)
const refreshing = ref(false)
const snapshot = computed(() => state.value?.snapshot)
const statusLabel = computed(() => {
  if (snapshot.value?.status === 'unauthorized') return t('admin.accounts.opencodeGo.unauthorized')
  if (snapshot.value?.status === 'failed') return t('admin.accounts.opencodeGo.failed')
  return t('admin.accounts.opencodeGo.ok')
})

useUsageNote(() => Boolean(state.value?.eligible && snapshot.value && snapshot.value.status !== 'ok') && { text: statusLabel.value, tone: 'warn' })

watch(() => props.account.opencode_go_usage, (next) => {
  state.value = next
})

const refreshUsage = async () => {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const next = await adminAPI.accounts.refreshOpenCodeGoUsage(props.account.id)
    state.value = next
    emit('updated', next)
  } catch (error) {
    console.error('Failed to refresh OpenCode Go usage:', error)
  } finally {
    refreshing.value = false
  }
}
</script>
