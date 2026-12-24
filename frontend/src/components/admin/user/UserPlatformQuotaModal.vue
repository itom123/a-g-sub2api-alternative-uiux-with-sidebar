<template>
  <BaseDialog
    :show="show"
    :title="t('admin.users.platformQuota.title')"
    width="extra-wide"
    @close="$emit('close')"
  >
    <div v-if="user" class="ag-sections">
      <SetSection :title="user.email" :level="4" bare>
        <p v-if="hasActiveSubscription" class="ag-quota-warning"><span class="badge badge-warning">{{ t('admin.users.platformQuota.subscriptionWarning') }}</span></p>
        <DataTable
          class="ag-quota-rows"
          :lines="1"
          :columns="columns"
          :data="shownQuotas"
          :loading="loading"
          :error="loadFailed ? t('admin.users.platformQuota.loadFailed') : undefined"
          row-key="platform"
          @retry="load"
        >
          <template #cell-platform="{ value }">{{ platformDisplayName(value) }}</template>
          <template v-for="quotaWindow in WINDOWS" :key="quotaWindow" #[`cell-${quotaWindow}`]="{ row }">
            <!-- The window starts again from inside its field, and only where a saved limit gives it something to count. -->
            <div class="ag-quota-field">
              <CurrencyInput
                :aria-label="platformDisplayName(row.platform) + ' · ' + t(`admin.users.platformQuota.columns.${quotaWindow}`)"
                whole
                :clamp-min="false"
                v-model.number="row[LIMIT_KEYS[quotaWindow]]"
                type="number"
                min="0"
                step="0.01"
                class="input"
                :placeholder="t('admin.users.platformQuota.placeholder')"
              />
              <button
                v-if="savedConfigured.has(row.platform)"
                type="button"
                data-testid="quota-reset"
                :disabled="!!resetting[`${row.platform}.${quotaWindow}`]"
                :title="t('admin.users.platformQuota.reset.button')"
                :aria-label="`${t('admin.users.platformQuota.reset.button')} · ${platformDisplayName(row.platform)} · ${t(`admin.users.platformQuota.columns.${quotaWindow}`)}`"
                @click="onReset(row.platform, quotaWindow)"
              ><Icon name="refresh" size="sm" aria-hidden="true" /></button>
            </div>
          </template>
          <template #cell-usage="{ row }">
            <span class="tabular-nums whitespace-nowrap">{{ savedConfigured.has(row.platform) || row.daily_usage_usd || row.weekly_usage_usd || row.monthly_usage_usd
              ? [row.daily_usage_usd, row.weekly_usage_usd, row.monthly_usage_usd].map(formatUsage).join(' / ')
              : '—' }}</span>
          </template>
          <template #empty><EmptyState :title="t('admin.users.platformQuota.cellNotConfigured')" /></template>
        </DataTable>
        <!-- Fourteen platforms are a wall of empty fields: the ones that hold something stand open, the rest behind their count. -->
        <template v-if="loaded && restCount > 0" #foot>
          <button type="button" class="btn btn-secondary ag-quota-fold" :aria-expanded="showAll" data-testid="quota-all-platforms" @click="showAll = !showAll">
            {{ t('admin.users.platformQuota.withoutLimits', { count: restCount }) }}
            <Icon :name="showAll ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
          </button>
        </template>
      </SetSection>
    </div>
    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">
          {{ t('admin.users.platformQuota.cancel') }}
        </button>
        <button type="button" class="btn btn-secondary" :disabled="submitting || !loaded || !hasLimits" @click="onClearAll">
          {{ t('admin.users.platformQuota.clearAll') }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="submitting || !loaded" @click="onSave">
          {{ submitting ? t('admin.users.platformQuota.saving') : t('admin.users.platformQuota.save') }}
        </button>
      </div>
    </template>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </BaseDialog>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { ref, reactive, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { formatCny, roundCnyQuota } from '@/utils/currency'
import { adminAPI } from '@/api/admin'
import { platformQuotaPlatforms } from '@/api/admin/users'
import { platformDisplayName } from '@/constants/platformCatalog'
import type { AdminUser, PlatformQuotaItem, PlatformQuotaPlatform, PlatformQuotaWindow } from '@/types'
import type { Column } from '@/components/common/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null }>()
const emit = defineEmits(['close', 'success'])

const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const appStore = useAppStore()

interface QuotaRow {
  platform: PlatformQuotaPlatform
  daily_limit_usd: number | null
  weekly_limit_usd: number | null
  monthly_limit_usd: number | null
  daily_usage_usd: number
  weekly_usage_usd: number
  monthly_usage_usd: number
}

const WINDOWS = ['daily', 'weekly', 'monthly'] as const
const LIMIT_KEYS = { daily: 'daily_limit_usd', weekly: 'weekly_limit_usd', monthly: 'monthly_limit_usd' } as const
const columns = computed<Column[]>(() => [
  { key: 'platform', label: t('admin.users.platformQuota.columns.platform'), mobileRole: 'title' },
  ...WINDOWS.map((key): Column => ({ key, label: t(`admin.users.platformQuota.columns.${key}`), mobileRole: 'pair' })),
  { key: 'usage', label: t('admin.users.platformQuota.columns.usage'), mobileRole: 'block' }
])
const holdsLimit = (row: QuotaRow) => WINDOWS.some((key) => row[LIMIT_KEYS[key]] != null)
const hasLimits = computed(() => quotas.value.some(holdsLimit))

// Saving replaces every platform at once, shown or not: the folded rows stay in `quotas` and travel with the rest.
const showAll = ref(false)
const holdsSomething = (row: QuotaRow) => savedConfigured.value.has(row.platform) || holdsLimit(row)
  || row.daily_usage_usd > 0 || row.weekly_usage_usd > 0 || row.monthly_usage_usd > 0
const shownQuotas = computed(() => showAll.value ? quotas.value : quotas.value.filter(holdsSomething))
const restCount = computed(() => quotas.value.filter((row) => !holdsSomething(row)).length)

const hasActiveSubscription = computed(() =>
  props.user?.subscriptions?.some((s) => s.status === 'active') ?? false
)

const loading = ref(false)
const loadFailed = ref(false)
/** Saving replaces every platform at once, so nothing can be saved or cleared before a read has succeeded. */
const loaded = ref(false)
const submitting = ref(false)
const resetting = reactive<Record<string, boolean>>({})
const quotas = ref<QuotaRow[]>([])
// 已保存且至少配置了一档限额的平台。只有这些平台在后端有配额记录，重置用量窗口才有对象。
const savedConfigured = ref<Set<PlatformQuotaPlatform>>(new Set())

function configuredPlatforms(items: PlatformQuotaItem[]): Set<PlatformQuotaPlatform> {
  const out = new Set<PlatformQuotaPlatform>()
  for (const it of items) {
    if (it.daily_limit_usd != null || it.weekly_limit_usd != null || it.monthly_limit_usd != null) {
      out.add(it.platform)
    }
  }
  return out
}

function emptyRow(p: PlatformQuotaPlatform): QuotaRow {
  return {
    platform: p,
    daily_limit_usd: null,
    weekly_limit_usd: null,
    monthly_limit_usd: null,
    daily_usage_usd: 0,
    weekly_usage_usd: 0,
    monthly_usage_usd: 0,
  }
}

function normalize(items: PlatformQuotaItem[]): QuotaRow[] {
  const byPlatform = new Map<string, PlatformQuotaItem>()
  for (const it of items) byPlatform.set(it.platform, it)
  const platforms = platformQuotaPlatforms()
  const rows = platforms.map((p) => {
    const it = byPlatform.get(p)
    if (!it) return emptyRow(p)
    return {
      platform: p,
      daily_limit_usd: it.daily_limit_usd ?? null,
      weekly_limit_usd: it.weekly_limit_usd ?? null,
      monthly_limit_usd: it.monthly_limit_usd ?? null,
      daily_usage_usd: it.daily_usage_usd ?? 0,
      weekly_usage_usd: it.weekly_usage_usd ?? 0,
      monthly_usage_usd: it.monthly_usage_usd ?? 0,
    }
  })
  // 稳健性护栏：保留响应中前端未收录（后端新加）的平台行。整体替换语义下丢弃
  // 这些行，管理员不做任何修改直接保存也会软删其配额（限额 fail-open）。
  // platform 在前端收录前以服务端返回值透传（服务端返回即其白名单成员）。
  for (const it of items) {
    // PUT /admin/users/:id/platform-quotas 是整体替换语义：列表缺平台 = 保存即静默删行。
    if (platforms.includes(it.platform)) continue
    rows.push({
      platform: it.platform as PlatformQuotaPlatform,
      daily_limit_usd: it.daily_limit_usd ?? null,
      weekly_limit_usd: it.weekly_limit_usd ?? null,
      monthly_limit_usd: it.monthly_limit_usd ?? null,
      daily_usage_usd: it.daily_usage_usd ?? 0,
      weekly_usage_usd: it.weekly_usage_usd ?? 0,
      monthly_usage_usd: it.monthly_usage_usd ?? 0,
    })
  }
  return rows
}

function formatUsage(n: number): string {
  if (n == null || Number.isNaN(n)) return '-'
  return formatCny(n, 0)
}

/** The answer for one user must never land in the dialog of the next. */
let requestVersion = 0

async function load() {
  if (!props.user) return
  const version = ++requestVersion
  loading.value = true
  loadFailed.value = false
  loaded.value = false
  showAll.value = false
  quotas.value = []
  savedConfigured.value = new Set()
  try {
    const data = await adminAPI.users.getPlatformQuotas(props.user.id)
    if (version !== requestVersion) return
    quotas.value = normalize(data.platform_quotas || [])
    savedConfigured.value = configuredPlatforms(data.platform_quotas || [])
    loaded.value = true
  } catch {
    if (version !== requestVersion) return
    appStore.showError(t('admin.users.platformQuota.loadFailed'))
    loadFailed.value = true
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

watch(
  () => props.show,
  (s) => { if (s && props.user) load() },
)

async function onClearAll() {
  // 二次确认：一键清空全部平台的 daily/weekly/monthly 限额属于高风险批量操作，
  // 误点后所有平台变为"无限额"，且本地无 undo 机制（需要逐个手动重填或取消保存）。
  const user = props.user
  if (!user || !await confirmAction({
    title: t('admin.users.platformQuota.clearAll'),
    message: t('admin.users.platformQuota.clearAllConfirm'),
    subject: user.email,
    confirmText: t('admin.users.platformQuota.clearAll'),
    danger: true
  }) || !props.show || props.user?.id !== user.id) return
  for (const row of quotas.value) {
    row.daily_limit_usd = null
    row.weekly_limit_usd = null
    row.monthly_limit_usd = null
  }
}

async function onSave() {
  if (!props.user || !loaded.value) return
  // 拒绝非法数值，避免 normalizeLimit 将其静默转换为 null（无限额）。
  const invalid: string[] = []
  for (const row of quotas.value) {
    for (const win of ['daily', 'weekly', 'monthly'] as const) {
      const v = row[`${win}_limit_usd` as const]
      if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) {
        invalid.push(`${row.platform}.${win}`)
      }
    }
  }
  if (invalid.length > 0) {
    appStore.showError(t('admin.users.platformQuota.invalidNumber', { fields: invalid.join(', ') }))
    return
  }

  submitting.value = true
  try {
    const payload = quotas.value.map((r) => ({
      platform: r.platform,
      daily_limit_usd: normalizeLimit(r.daily_limit_usd),
      weekly_limit_usd: normalizeLimit(r.weekly_limit_usd),
      monthly_limit_usd: normalizeLimit(r.monthly_limit_usd),
    }))
    await adminAPI.users.updatePlatformQuotas(props.user.id, payload)
    appStore.showSuccess(t('admin.users.platformQuota.updateSuccess'))
    emit('success')
    emit('close')
  } catch (e: any) {
    appStore.showError(e?.response?.data?.message || t('admin.users.platformQuota.updateFailed'))
  } finally {
    submitting.value = false
  }
}

// 仅在合法输入下返回数字：null/undefined/NaN/±Inf/负数 → null（视为"无限额"）。
// 调用方在保存前拦截非法数值（见 onSave）。
function normalizeLimit(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return roundCnyQuota(v)
  return null
}

async function onReset(platform: PlatformQuotaPlatform, quotaWindow: PlatformQuotaWindow) {
  if (!props.user) return
  const windowLabel = t(`admin.users.platformQuota.window${quotaWindow.charAt(0).toUpperCase() + quotaWindow.slice(1)}`)
  const user = props.user
  if (!await confirmAction({
    title: t('admin.users.platformQuota.reset.button'),
    message: t('admin.users.platformQuota.reset.confirm', { platform: platformDisplayName(platform), window: windowLabel }),
    subject: user.email,
    confirmText: t('admin.users.platformQuota.reset.button'),
    danger: true
  }) || !props.show || props.user?.id !== user.id) return
  const key = `${platform}.${quotaWindow}`
  resetting[key] = true
  try {
    const data = await adminAPI.users.resetPlatformQuotaWindow(user.id, platform, quotaWindow)
    quotas.value = normalize(data.platform_quotas || [])
    savedConfigured.value = configuredPlatforms(data.platform_quotas || [])
    appStore.showSuccess(t('admin.users.platformQuota.reset.success', { platform: platformDisplayName(platform), window: windowLabel }))
  } catch (e: any) {
    appStore.showError(e?.response?.data?.message || t('admin.users.platformQuota.reset.failed'))
  } finally {
    resetting[key] = false
  }
}
</script>

<style scoped>
/* The count and what it counts stay on one line. */
:root body .ag-floor > .ag-quota-fold.btn:not(#ag):not(#ag) { min-width: max-content; }
.ag-quota-warning { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; text-align: center; text-wrap: balance; }
/* The mark belongs to the first word of a sentence, not to the middle of its lines. */
:root body .ag-quota-warning > .badge:not(#ag):not(#ag) { display: inline; white-space: normal; }
.ag-quota-warning > .badge::before { display: inline-block; margin-inline-end: var(--ag-space-03); }
/* The longest name and three sums of five figures stay on one line; the three fields share the rest evenly. */
:root body .ag-sections .ag-quota-rows :deep(tr > [data-column='platform']):not(#ag):not(#ag) { width: 160px; white-space: nowrap; }
:root body .ag-sections .ag-quota-rows :deep(tr > [data-column='usage']):not(#ag):not(#ag) { width: 240px; }
.ag-quota-field { position: relative; width: 100%; max-width: 176px; margin-inline: auto; }
:root body .ag-quota-field > .input:not(#ag) { width: 100%; padding-inline: var(--ag-space-07); text-align: center; appearance: textfield; }
/* A platform is one line: dense fields, their mark in a square of the field's height. A card keeps 40px. */
:root body .table-wrapper .ag-quota-field > .input.input:not(#ag):not(#ag) { height: var(--ag-control-sm); min-height: var(--ag-control-sm); }
:root body .table-wrapper .ag-quota-field > button:not(#ag) { height: var(--ag-control-sm); }
.ag-quota-field > .input::-webkit-outer-spin-button, .ag-quota-field > .input::-webkit-inner-spin-button { margin: 0; appearance: none; }
/* On a card the three fields stand in one row of thirds. */
:root body .ag-sections :deep(.ag-quota-rows .data-card-roles > [data-mobile-role='pair']):not(#ag):not(#ag) { flex: 1 1 0; min-width: 0; }
:root body .data-card .ag-quota-field > .input:not(#ag):not(#ag) { padding-inline: var(--ag-space-03); }
/* The mark is the field's last square: its surface answers, its ring lies inside the field's line. */
.ag-quota-field > button { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); }
:root body .ag-quota-field > button:not(#ag) { border: var(--ag-line) solid transparent !important; background-clip: padding-box; }
:root body .ag-quota-field > button:hover:enabled:not(#ag) { background-color: var(--ag-hover); }
:root body .ag-quota-field > button:focus-visible:not(#ag) { outline-offset: calc(var(--ag-focus) * -2); }
/* On a card the mark stands on the label's line, at the field's right edge, and the field keeps its width. */
.data-card .ag-quota-field > button { top: -34px; right: -12px; }
</style>
