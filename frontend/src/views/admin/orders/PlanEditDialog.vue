<template>
  <BaseDialog :show="show" :title="plan ? t('payment.admin.editPlan') : t('payment.admin.createPlan')" width="wide" @close="emit('close')">
    <!-- Three views of one form, all of one height: what it is, what it costs, who may buy it. A field that stops the save
         brings its own view forward. -->
    <form id="plan-form" @submit.prevent="handleSavePlan" @invalid.capture="showField">
      <div class="ag-sections">
        <ViewTabs v-model="view" :id-base="fieldId" :tabs="tabs" :label="t('payment.admin.planDescription')" />

        <div v-show="view === 'plan'" :id="`${fieldId}-panel-plan`" class="ag-form plan-panel" role="tabpanel" :aria-labelledby="`${fieldId}-tab-plan`" data-view="plan">
          <div>
            <label :for="`${fieldId}-plan-form-name`" class="input-label">{{ t('payment.admin.planName') }}</label>
            <input :id="`${fieldId}-plan-form-name`" v-model="planForm.name" type="text" class="input" required />
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-group-id`" class="input-label">{{ t('payment.admin.group') }}</label>
            <Select :id="`${fieldId}-plan-form-group-id`" v-model="planForm.group_id" :options="groupOptions" :placeholder="t('payment.admin.selectGroup')" />
            <!-- The one limit the group brings with it -->
            <p v-if="selectedGroupInfo" class="input-hint" data-keep>{{ t('payment.admin.weeklyLimit') }} {{ selectedGroupInfo.weekly_limit_usd != null ? groupReading(formatCny(selectedGroupInfo.weekly_limit_usd, 0)) : t('payment.admin.unlimited') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-description`" class="input-label">{{ t('payment.admin.planDescription') }}</label>
            <textarea :id="`${fieldId}-plan-form-description`" v-model="planForm.description" rows="4" class="input" required></textarea>
          </div>
          <div>
            <label :for="`${fieldId}-plan-features-text`" class="input-label">{{ t('payment.admin.features') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <textarea :id="`${fieldId}-plan-features-text`" v-model="planFeaturesText" rows="4" class="input" :placeholder="t('payment.admin.featuresPlaceholder')"></textarea>
            <p class="input-hint">{{ t('payment.admin.featuresHint') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-validity-days`" class="input-label">{{ t('payment.admin.validity') }}</label>
            <input :id="`${fieldId}-plan-form-validity-days`" v-model.number="planForm.validity_days" type="number" min="1" class="input" required />
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-validity-unit`" class="input-label">{{ t('payment.admin.validityUnit') }}</label>
            <Select :id="`${fieldId}-plan-form-validity-unit`" v-model="validityUnit" :options="validityUnitOptions" />
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-sort-order`" class="input-label">{{ t('payment.admin.sortOrder') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-plan-form-sort-order`" v-model.number="planForm.sort_order" type="number" min="0" class="input" />
          </div>
          <SettingRow class="plan-on-sale" :label="t('payment.admin.forSale')" :control-id="`${fieldId}-switch-plan-form-for-sale`">
            <Toggle :id="`${fieldId}-switch-plan-form-for-sale`" v-model="planForm.for_sale" compact :aria-label="t('payment.admin.forSale')" />
          </SettingRow>
        </div>

        <div v-show="view === 'price'" :id="`${fieldId}-panel-price`" class="ag-form plan-panel" role="tabpanel" :aria-labelledby="`${fieldId}-tab-price`" data-view="price">
          <div>
            <label :for="`${fieldId}-plan-form-price`" class="input-label">{{ t('payment.admin.price') }}</label>
            <CurrencyInput :id="`${fieldId}-plan-form-price`" v-model.number="planForm.price" type="number" step="0.01" min="0.01" class="input" required />
            <p v-if="subscriptionCnyPreview" class="input-hint" data-keep>
              {{ t('payment.admin.subscriptionCnyPayPreview', { amount: subscriptionCnyPreview.amount }) }}
              <template v-if="subscriptionCnyPreview.feeRate > 0">{{ t('payment.admin.subscriptionCnyPayPreviewWithFee', { feeRate: subscriptionCnyPreview.feeRate, total: subscriptionCnyPreview.total }) }}</template>
            </p>
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-original-price`" class="input-label">{{ t('payment.admin.originalPrice') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <CurrencyInput :id="`${fieldId}-plan-form-original-price`" v-model.number="planForm.original_price" type="number" step="0.01" min="0" class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-plan-form-fixed-price-cny`" class="input-label">{{ t('payment.admin.fixedCnyPrice') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-plan-form-fixed-price-cny`" v-model.number="planForm.fixed_price_cny" type="number" step="0.01" min="0" class="input" />
            <p class="input-hint" data-keep>{{ t('payment.admin.fixedCnyPriceHint') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-cny`" class="input-label">{{ t('payment.admin.currency') }}</label>
            <input :id="`${fieldId}-cny`" value="CNY" disabled type="text" maxlength="3" class="input" :placeholder="t('payment.admin.currencyPlaceholder')" />
            <p class="input-hint">{{ t('payment.admin.currencyHint') }}</p>
          </div>
        </div>

        <div v-show="view === 'buyers'" :id="`${fieldId}-panel-buyers`" class="plan-panel plan-buyers" role="tabpanel" :aria-labelledby="`${fieldId}-tab-buyers`" data-view="buyers">
          <!-- An empty choice sells to everyone: said before the first box -->
          <div class="plan-find">
            <p class="plan-note">{{ t('payment.admin.planEligibilityHint') }}</p>
            <RecordToolbar>
              <template #search>
                <div class="plan-search">
                  <Icon class="ag-fill-mark" name="search" size="sm" aria-hidden="true" />
                  <input v-model="accountSearch" type="search" class="input" :aria-label="t('payment.admin.planAccountSearch')" :placeholder="t('payment.admin.planAccountSearch')" @keydown.enter.prevent="loadAccounts" />
                </div>
              </template>
              <template #tools><button type="button" class="btn btn-secondary" :disabled="accountsLoading" @click="loadAccounts">{{ t('common.search') }}</button></template>
            </RecordToolbar>
          </div>
          <PaymentAlert v-if="accountError" retry @retry="reloadAccounts">{{ accountError }}</PaymentAlert>
          <AccountPicks :accounts="visibleAccounts" :picked="account => eligibleUserIds.includes(account.id)" :loading="accountsLoading" :failed="!!accountError" @toggle="pickAccount" />
        </div>
      </div>
    </form>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="submit" form="plan-form" :disabled="saving" class="btn btn-primary">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { formatCny, groupReading } from '@/utils/currency'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import { useId, ref, reactive, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { AdminPaymentConfig } from '@/api/admin/payment'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatPaymentAmount } from '@/components/payment/currency'
import type { SubscriptionPlan } from '@/types/payment'
import type { AdminGroup, AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import AccountPicks from '@/components/admin/payment/AccountPicks.vue'
import PaymentAlert from '@/components/payment/PaymentAlert.vue'
import Icon from '@/components/icons/Icon.vue'
import { validityUnitOf } from '@/components/payment/validity'

const fieldId = useId()

const props = defineProps<{
  show: boolean
  plan: SubscriptionPlan | null
  groups: AdminGroup[]
  paymentConfig?: AdminPaymentConfig | null
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const { t } = useI18n()
const appStore = useAppStore()

type PlanView = 'plan' | 'price' | 'buyers'
const view = ref<PlanView>('plan')
const tabs = computed<Array<{ value: PlanView; label: string; count?: number }>>(() => [
  { value: 'plan', label: t('payment.admin.planTab.plan') },
  { value: 'price', label: t('payment.admin.price') },
  { value: 'buyers', label: t('payment.admin.planTab.buyers'), attrs: { title: t('payment.admin.planEligibility') }, count: eligibleUserIds.value.length || undefined },
])
/**
 * The browser points at the first field it can reach, so that field's view has to be open. It names every refused field in
 * turn: the first of the form decides, and only when all of them have been named does the view turn and the field speak.
 */
let turning = false
function showField(event: Event) {
  const form = event.currentTarget as HTMLFormElement
  if (turning) { event.preventDefault(); return }
  const first = [...form.elements].find((field): field is HTMLInputElement => 'validity' in field && !(field as HTMLInputElement).validity.valid)
  const wanted = first?.closest<HTMLElement>('[data-view]')?.dataset.view as PlanView | undefined
  if (!first || !wanted || wanted === view.value) return
  event.preventDefault()
  turning = true
  view.value = wanted
  window.setTimeout(() => { turning = false; first.reportValidity() })
}

const saving = ref(false)
const planForm = reactive({ name: '', group_id: null as number | null, description: '', price: 0, fixed_price_cny: 0, original_price: 0, currency: '', validity_days: 30, validity_unit: 'days', sort_order: 0, for_sale: true })
const planFeaturesText = ref('')
const eligibleUserIds = ref<number[]>([])
const accountSearch = ref('')
const accounts = ref<AdminUser[]>([])
const accountLabels = ref(new Map<number, AdminUser>())
const accountsLoading = ref(false)
const accountError = ref('')
const visibleAccounts = computed(() => [...new Map([...eligibleUserIds.value.flatMap(id => accountLabels.value.has(id) ? [accountLabels.value.get(id)!] : []), ...accounts.value].map(account => [account.id, account])).values()])
async function loadAccounts() {
  accountsLoading.value = true
  accountError.value = ''
  try {
    const result = await adminAPI.users.list(1, 20, {role:'user', search:accountSearch.value})
    accounts.value = result.items
    for (const account of result.items) accountLabels.value.set(account.id, account)
  } catch (error: unknown) { accountError.value = extractApiErrorMessage(error, t('admin.users.failedToLoad')) }
  finally { accountsLoading.value = false }
}
/** The accounts already chosen are named whoever the search finds. */
function loadChosen(ids: number[]) {
  for (const id of ids) {
    void adminAPI.users.getById(id).then(account => accountLabels.value.set(account.id, account)).catch(() => { accountError.value = t('admin.users.failedToLoad') })
  }
}
function reloadAccounts() {
  void loadAccounts()
  loadChosen(eligibleUserIds.value.filter(id => !accountLabels.value.has(id)))
}

function pickAccount(account: AdminUser, picked: boolean) {
  eligibleUserIds.value = [...eligibleUserIds.value.filter(id => id !== account.id), ...(picked ? [account.id] : [])]
}

/** A stored 'day' reads as days; it is written back as it was until someone chooses. */
const validityUnit = computed({ get: () => validityUnitOf(planForm.validity_unit), set: (unit) => { planForm.validity_unit = unit } })
const validityUnitOptions = computed(() => [
  { value: 'days', label: t('payment.admin.days') },
  { value: 'weeks', label: t('payment.admin.weeks') },
  { value: 'months', label: t('payment.admin.months') },
])

const groupOptions = computed(() =>
  props.groups
    .filter(g => g.subscription_type === 'subscription')
    .map(g => ({
      value: g.id,
      label: `${g.name} — ${g.platform} (${g.rate_multiplier}x)`,
    })),
)

const selectedGroupInfo = computed(() => {
  if (!planForm.group_id) return null
  return props.groups.find(g => g.id === planForm.group_id) || null
})

function roundCnyAmount(value: number): number {
  return Math.round(value * 100) / 100
}

function ceilCnyAmount(value: number): number {
  return Math.ceil(value * 100) / 100
}

const subscriptionCnyPreview = computed(() => {
  const price = Number(planForm.price) || 0
  const rate = Number(props.paymentConfig?.subscription_usd_to_cny_rate) || 0
  if (price <= 0 || rate <= 0 || planForm.fixed_price_cny > 0) return null

  const amount = roundCnyAmount(price * rate)
  const feeRate = Number(props.paymentConfig?.recharge_fee_rate) || 0
  const fee = feeRate > 0 ? ceilCnyAmount((amount * feeRate) / 100) : 0
  const total = feeRate > 0 ? roundCnyAmount(amount + fee) : amount

  return {
    amount: formatPaymentAmount(amount, 'CNY'),
    feeRate,
    total: formatPaymentAmount(total, 'CNY'),
  }
})

// Reset form when dialog opens
watch(() => props.show, (visible) => {
  if (!visible) return
  view.value = 'plan'
  eligibleUserIds.value = [...(props.plan?.eligible_user_ids || [])]
  accountSearch.value = ''
  void loadAccounts()
  loadChosen(eligibleUserIds.value)
  if (props.plan) {
    Object.assign(planForm, { name: props.plan.name, group_id: props.plan.group_id, description: props.plan.description, price: props.plan.price, fixed_price_cny: props.plan.fixed_price_cny || 0, original_price: props.plan.original_price || 0, currency: props.plan.currency || '', validity_days: props.plan.validity_days, validity_unit: props.plan.validity_unit || 'days', sort_order: props.plan.sort_order || 0, for_sale: props.plan.for_sale })
    planFeaturesText.value = (props.plan.features || []).join('\n')
  } else {
    Object.assign(planForm, { name: '', group_id: null, description: '', price: 0, fixed_price_cny: 0, original_price: 0, currency: '', validity_days: 30, validity_unit: 'days', sort_order: 0, for_sale: true })
    planFeaturesText.value = ''
  }
})

/** Build request payload with snake_case keys matching backend JSON tags */
function buildPlanPayload() {
  const features = planFeaturesText.value.split('\n').map(f => f.trim()).filter(Boolean).join('\n')
  return {
    name: planForm.name,
    group_id: planForm.group_id,
    description: planForm.description,
    price: planForm.price,
    fixed_price_cny: planForm.fixed_price_cny || 0,
    eligible_user_ids: [...eligibleUserIds.value],
    installment_schedule_cents: [],
    original_price: planForm.original_price || 0,
    currency: planForm.currency.trim().toUpperCase(),
    validity_days: planForm.validity_days,
    validity_unit: planForm.validity_unit,
    sort_order: planForm.sort_order,
    for_sale: planForm.for_sale,
    features,
  }
}

async function handleSavePlan() {
  if (!planForm.group_id) {
    view.value = 'plan'
    appStore.showError(t('payment.admin.groupRequired'))
    return
  }
  if (!planForm.price || planForm.price <= 0) {
    view.value = 'price'
    appStore.showError(t('payment.admin.priceRequired'))
    return
  }
  if (!planForm.validity_days || planForm.validity_days < 1) {
    view.value = 'plan'
    appStore.showError(t('payment.admin.validityRequired'))
    return
  }
  saving.value = true
  try {
    const data = buildPlanPayload()
    if (props.plan) { await adminPaymentAPI.updatePlan(props.plan.id, data) }
    else { await adminPaymentAPI.createPlan(data) }
    appStore.showSuccess(t('common.saved'))
    emit('close')
    emit('saved')
  } catch (err: unknown) { appStore.showError(extractApiErrorMessage(err, t('common.error'))) }
  finally { saving.value = false }
}
</script>

<style scoped>
/* One height for the three views: the floor never moves while someone goes through them. */
@media (min-width: 768px) {
  .plan-panel { min-height: calc(var(--ag-space-05) * 32); }
  .plan-buyers > :last-child { border-bottom: 1px solid var(--ag-wall) !important; }
}
.plan-buyers { display: grid; align-content: start; }
/* What it means, and the search: one room over the accounts. */
.plan-find { display: grid; gap: var(--ag-gap-group); padding: var(--ag-pad-room); }
.plan-search { position: relative; }
:root body .plan-note:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) { :root body .plan-note:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
.plan-buyers > :not(:first-child) { border-top: 1px solid var(--ag-wall) !important; }
/* A switch beside a field stands on the field's own line, not on its label's. */
.plan-on-sale { align-self: end; }
</style>
