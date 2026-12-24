<template>
  <AppLayout>
    <div ref="listPage" class="ag-set">
      <ViewTabs v-model="view" id-base="plans" :tabs="tabs" :label="t('payment.admin.plansPageTitle')" />

      <div v-show="view === 'plans'" id="plans-panel-plans" class="ag-sections" role="tabpanel" aria-labelledby="plans-tab-plans">
        <!-- Refresh in the left quarter, the one thing to make on the axis, the right quarter its empty answer -->
        <header class="ag-title-card">
          <div class="ag-title-side"><RefreshButton :loading="plansLoading" :disabled="plansLoading" @refresh="loadPlans" /></div>
          <div class="ag-tool-room plans-make"><button class="btn btn-primary" @click="openPlanEdit(null)">{{ t('payment.admin.createPlan') }}</button></div>
          <div class="ag-title-side"></div>
        </header>
        <div>
          <DataTable :cards="compactCards" :columns="planColumns" :data="plans" :loading="plansLoading" :show-mobile-field="(key, row) => key !== 'sort_order' && (key !== 'group' || !!row.group_id)">
            <template #cell-name="{ value, row, mobile }">
              <div class="ag-cell-lines"><span>{{ value }}</span><span>#{{ row.id }}<template v-if="mobile"> · {{ t('payment.admin.sortOrder') }} {{ row.sort_order }}</template></span></div>
            </template>
            <template #cell-group="{ row }">
              <span v-if="isGroupMissing(row.group_id)" class="badge badge-danger">{{ t('payment.admin.groupMissing') }} #{{ row.group_id }}</span>
              <GroupBadge
                v-else-if="getGroup(row.group_id)"
                :name="getGroup(row.group_id)!.name"
                :platform="getGroup(row.group_id)!.platform"
                :rate-multiplier="getGroup(row.group_id)!.rate_multiplier"
              />
              <template v-else>—</template>
            </template>
            <template #cell-price="{ value, row }">
              <div class="ag-cell-lines">
                <strong>{{ groupReading(row.fixed_price_cny != null ? `¥${Number(row.fixed_price_cny).toFixed(2)}` : formatCny(value ?? 0)) }}</strong>
                <s v-if="row.original_price && row.fixed_price_cny == null">{{ groupReading(formatCny(row.original_price)) }}</s>
              </div>
            </template>
            <template #cell-validity_days="{ row }">{{ planValidity(row, t) }}</template>
            <template #cell-for_sale="{ value, row }">
              <Toggle
                :model-value="value"
                @update:model-value="toggleForSale(row)"
                :aria-label="t('payment.admin.forSale') + ' · ' + row.name"
                compact
              />
            </template>
            <template #cell-actions="{ row, mobile }">
              <RowActions
                :mobile="mobile"
                :label="`${t('common.actions')} · ${row.name}`"
                :actions="[
                  { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => openPlanEdit(row) },
                  { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => confirmDeletePlan(row) }
                ]"
              />
            </template>
            <template v-if="plansFailed" #empty><EmptyState :title="t('payment.admin.plansLoadFailed')" :action-text="t('subscriptionProgress.retry')" :action-icon="false" @action="loadPlans" /></template>
          </DataTable>
        </div>
      </div>

      <!-- Who may open the subscription entry: find an account, tick it, save -->
      <div v-show="view === 'access'" id="plans-panel-access" class="ag-sections" role="tabpanel" aria-labelledby="plans-tab-access">
        <RecordToolbar>
          <template #search>
            <input v-model="accessSearch" type="search" class="input"
              :aria-label="t('payment.admin.subscriptionAccess.search')"
              :placeholder="t('payment.admin.subscriptionAccess.searchPrompt')" @keyup.enter="!$event.isComposing && loadAccessUsers()" />
          </template>
          <template #tools><button class="btn btn-secondary" :disabled="accessUsersLoading" @click="loadAccessUsers">{{ t('common.search') }}</button></template>
        </RecordToolbar>
        <p v-if="accessError" role="alert" class="access-error">{{ accessError }}</p>
        <AccountPicks :accounts="accessUsers" :picked="accountAllowed" :disabled="!accessLoaded" @toggle="toggleAccountAccess" />
        <p class="access-note">{{ t('payment.admin.subscriptionAccess.searchHint') }}</p>
        <div class="ag-floor">
          <button class="btn btn-primary" :disabled="accessSaving || !accessLoaded" @click="saveSubscriptionAccess">
            {{ accessSaving ? t('common.saving', '保存中…') : t('common.save', '保存') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Plan Edit Dialog -->
    <PlanEditDialog :show="showPlanDialog" :plan="editingPlan" :groups="groups" :payment-config="paymentConfig" @close="showPlanDialog = false" @saved="loadPlans" />

    <ConfirmDialog :show="showDeletePlanDialog" :title="t('payment.admin.deletePlan')" :message="t('payment.admin.deletePlanConfirm')" :subject="plans.find(plan => plan.id === deletingPlanId)?.name" :confirm-text="t('common.delete')" danger @confirm="handleDeletePlan" @cancel="showDeletePlanDialog = false" />
  </AppLayout>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useCompactCards } from '@/composables/useCompactCards'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { AdminPaymentConfig } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import adminAPI from '@/api/admin'
import type { SubscriptionPlan } from '@/types/payment'
import type { AdminUser } from '@/types'
import type { AdminGroup } from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import AccountPicks from '@/components/admin/payment/AccountPicks.vue'
import { planValidity } from '@/components/payment/validity'
import PlanEditDialog from './PlanEditDialog.vue'
import { formatCny, groupReading } from '@/utils/currency'

const { t } = useI18n()
const appStore = useAppStore()

const listPage = ref<HTMLElement | null>(null)
const compactCards = useCompactCards(listPage)

type PlansTab = 'plans' | 'access'
const view = ref<PlansTab>('plans')
const tabs = computed<Array<{ value: PlansTab; label: string }>>(() => [
  { value: 'plans', label: t('payment.admin.tabPlanConfig') },
  { value: 'access', label: t('payment.admin.subscriptionAccess.title') },
])

// ==================== Groups ====================

const groups = ref<AdminGroup[]>([])
const paymentConfig = ref<AdminPaymentConfig | null>(null)
const subscriptionAllowlist = ref('')
const accessSaving = ref(false)
const accessError = ref('')
const accessLoaded = ref(false)
const accessSearch = ref('')
const accessUsers = ref<AdminUser[]>([])
const accessUsersLoading = ref(false)
function accessEntries(): string[] {
  return subscriptionAllowlist.value.split(/[,;\n]/).map(s => s.trim()).filter(Boolean)
}
function accountAllowed(account: AdminUser): boolean {
  return accessEntries().some(entry => entry === String(account.id) || entry.toLowerCase() === account.email.toLowerCase())
}
function toggleAccountAccess(account: AdminUser, enabled: boolean) {
  const entries = accessEntries().filter(entry => entry !== String(account.id) && entry.toLowerCase() !== account.email.toLowerCase())
  if (enabled) entries.push(String(account.id))
  subscriptionAllowlist.value = entries.join('\n')
}
async function loadAccessUsers() {
  accessUsersLoading.value = true
  try {
    const result = await adminAPI.users.list(1, 20, { role: 'user', search: accessSearch.value })
    accessUsers.value = result.items
  } catch (err: unknown) {
    accessError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
  } finally { accessUsersLoading.value = false }
}

async function loadGroups() {
  try {
    groups.value = await adminAPI.groups.getAll()
  } catch { /* ignore */ }
}

async function loadPaymentConfig() {
  try {
    const res = await adminPaymentAPI.getConfig()
    paymentConfig.value = res.data
    subscriptionAllowlist.value = res.data.subscription_sidebar_allowlist || ''
    accessLoaded.value = true
  } catch (err: unknown) { accessError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')) }
}

async function saveSubscriptionAccess() {
  accessSaving.value = true
  accessError.value = ''
  try {
    await adminPaymentAPI.updateConfig({ subscription_sidebar_allowlist: subscriptionAllowlist.value })
    appStore.showSuccess(t('common.saved', '已保存'))
  } catch (err: unknown) {
    accessError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
  } finally {
    accessSaving.value = false
  }
}

function getGroup(id: number): AdminGroup | undefined {
  return groups.value.find(g => g.id === id)
}

function isGroupMissing(id: number): boolean {
  return id > 0 && !groups.value.find(g => g.id === id)
}

// ==================== Plans ====================

const plansLoading = ref(false)
const plansFailed = ref(false)
const plans = ref<SubscriptionPlan[]>([])
const showPlanDialog = ref(false)
const showDeletePlanDialog = ref(false)
const editingPlan = ref<SubscriptionPlan | null>(null)
const deletingPlanId = ref<number | null>(null)

const planColumns = computed((): Column[] => [
  { key: 'name', label: t('payment.admin.planName'), mobileRole: 'title' },
  { key: 'group', label: t('payment.admin.group'), mobileRole: 'lead' },
  { key: 'price', label: t('payment.admin.price'), mobileRole: 'pair' },
  { key: 'validity_days', label: t('payment.admin.validity'), mobileRole: 'pair' },
  { key: 'sort_order', label: t('payment.admin.sortOrder') },
  { key: 'for_sale', label: t('payment.admin.forSale'), mobileRole: 'corner' },
  { key: 'actions', label: t('common.actions') },
])

async function loadPlans() {
  plansLoading.value = true
  try {
    const res = await adminPaymentAPI.getPlans()
    // Backend returns features as newline-separated string; parse to array
    plans.value = (res.data || []).map((p: Omit<SubscriptionPlan, 'features'> & { features: string | string[] }) => ({
      ...p,
      features: typeof p.features === 'string'
        ? p.features.split('\n').map((f: string) => f.trim()).filter(Boolean)
        : (p.features || []),
    }))
    plansFailed.value = false
  }
  catch (err: unknown) { plansFailed.value = true; appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  finally { plansLoading.value = false }
}

function openPlanEdit(plan: SubscriptionPlan | null) {
  editingPlan.value = plan
  showPlanDialog.value = true
}


/** Quick toggle for_sale from the list */
async function toggleForSale(plan: SubscriptionPlan) {
  try {
    await adminPaymentAPI.updatePlan(plan.id, { for_sale: !plan.for_sale })
    plan.for_sale = !plan.for_sale
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  }
}

function confirmDeletePlan(plan: SubscriptionPlan) { deletingPlanId.value = plan.id; showDeletePlanDialog.value = true }
async function handleDeletePlan() {
  if (!deletingPlanId.value) return
  try { await adminPaymentAPI.deletePlan(deletingPlanId.value); appStore.showSuccess(t('common.deleted')); showDeletePlanDialog.value = false; loadPlans() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

// ==================== Lifecycle ====================

onMounted(() => {
  loadGroups()
  loadPaymentConfig()
  loadAccessUsers()
  loadPlans()
})
</script>

<style scoped>
.plans-make { grid-area: 1 / 2; }
:root body .access-error:not(#ag) { margin: 0; padding: 14px calc(var(--ag-u) * 1.5); line-height: 20px; text-align: center; color: var(--ag-crit-ink) !important; }
:root body .access-note:not(#ag) { margin: 0; padding: 14px calc(var(--ag-u) * 1.5); font-size: var(--ag-type-caption); line-height: 20px; text-align: center; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
</style>
