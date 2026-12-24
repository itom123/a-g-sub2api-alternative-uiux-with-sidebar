<template>
  <BaseDialog
    :show="show"
    :title="editing ? t('admin.settings.payment.editProvider') : t('admin.settings.payment.createProvider')"
    width="wide"
    @close="emit('close')"
  >
    <form id="provider-form" @submit.prevent="handleSave">
      <div class="ag-sections">
        <div class="ag-form">
          <div>
            <label :for="`${fieldId}-name`" class="input-label">
              {{ t('admin.settings.payment.providerName') }}
              <span class="text-red-500">*</span>
            </label>
            <input :id="`${fieldId}-name`" v-model="form.name" type="text" class="input" required />
          </div>
          <div>
            <label :for="`${fieldId}-provider-key`" class="input-label">
              {{ t('admin.settings.payment.providerKey') }}
              <span class="text-red-500">*</span>
            </label>
            <Select :id="`${fieldId}-provider-key`"
              v-model="form.provider_key"
              :options="(!!editing ? allKeyOptions : enabledKeyOptions) as SelectOption[]"
              :disabled="!!editing"
              @change="onKeyChange"
            />
          </div>
          <div v-if="supportsPaymentMode" :class="{ 'ag-wide': availableTypes.length < 2 }">
            <span :id="`${fieldId}-mode`" class="input-label">{{ t('admin.settings.payment.paymentMode') }}</span>
            <div class="ag-segmented provider-choice" role="group" :aria-labelledby="`${fieldId}-mode`">
              <button
                v-for="mode in paymentModeOptions"
                :key="mode.value"
                type="button"
                :aria-pressed="form.payment_mode === mode.value"
                @click="form.payment_mode = mode.value"
              >{{ mode.label }}</button>
            </div>
          </div>
          <div v-if="availableTypes.length > 1" :class="{ 'ag-wide': !supportsPaymentMode }">
            <span :id="`${fieldId}-types`" class="input-label">{{ t('admin.settings.payment.supportedTypes') }}</span>
            <div class="ag-segmented provider-choice" role="group" :aria-labelledby="`${fieldId}-types`">
              <button
                v-for="pt in availableTypes"
                :key="pt.value"
                type="button"
                :aria-pressed="isTypeSelected(pt.value)"
                @click="toggleType(pt.value)"
              >{{ pt.label }}</button>
            </div>
          </div>
          <SettingRow :label="t('common.enabled')">
            <Toggle v-model="form.enabled" compact :aria-label="t('common.enabled')" />
          </SettingRow>
          <SettingRow :label="t('admin.settings.payment.refundEnabled')">
            <Toggle :model-value="form.refund_enabled" compact :aria-label="t('admin.settings.payment.refundEnabled')" @update:model-value="setRefund" />
          </SettingRow>
          <SettingRow v-if="form.refund_enabled" class="ag-wide" :label="t('admin.settings.payment.allowUserRefund')">
            <Toggle v-model="form.allow_user_refund" compact :aria-label="t('admin.settings.payment.allowUserRefund')" />
          </SettingRow>
        </div>

        <SetSection v-if="form.provider_key === 'easypay'" bare :title="t('admin.settings.payment.easypayCustomMethods')">
          <template v-if="easyPayCustomMethods.length" #default>
            <div class="ag-sections">
              <FieldBand
                v-for="(method, index) in easyPayCustomMethods"
                :key="index"
                :rooms="3"
                :index="index + 1"
                :headed="index > 0"
                :remove-label="t('common.remove') + ' · ' + (method.displayName || method.type || index + 1)"
                @remove="removeEasyPayCustomMethod(index)"
              >
                <FieldRoom :label="t('admin.settings.payment.customMethodType')" :control-id="`${fieldId}-method-type-${index}`">
                  <input :id="`${fieldId}-method-type-${index}`" v-model="method.type" type="text" class="input" placeholder="credit_card" />
                </FieldRoom>
                <FieldRoom :label="t('admin.settings.payment.customMethodUpstreamType')" :control-id="`${fieldId}-method-upstream-type-${index}`" :hint="t('admin.settings.payment.easypayCustomMethodsHint')">
                  <input :id="`${fieldId}-method-upstream-type-${index}`" v-model="method.upstreamType" type="text" class="input" placeholder="credit_card" />
                </FieldRoom>
                <FieldRoom :label="t('admin.settings.payment.customMethodDisplayName')" :control-id="`${fieldId}-method-display-name-${index}`">
                  <input :id="`${fieldId}-method-display-name-${index}`" v-model="method.displayName" type="text" class="input" :placeholder="t('admin.settings.payment.customMethodDisplayNamePlaceholder')" />
                </FieldRoom>
              </FieldBand>
            </div>
          </template>
          <template #foot>
            <button type="button" class="btn btn-secondary" data-testid="provider-add-method" @click="addEasyPayCustomMethod">
              <Icon name="plus" size="sm" aria-hidden="true" />
              {{ t('admin.settings.payment.addCustomMethod') }}
            </button>
          </template>
        </SetSection>

        <SetSection bare :title="t('admin.settings.payment.providerConfig')">
          <template v-if="paymentGuide" #right>
            <button
              type="button"
              class="btn btn-secondary"
              :title="t('admin.settings.payment.paymentGuideTrigger')"
              :aria-expanded="guideOpen"
              :aria-controls="`${fieldId}-guide`"
              @click="guideOpen = !guideOpen"
            >
              {{ t('admin.settings.payment.paymentGuideTrigger') }}
              <Icon :name="guideOpen ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
            </button>
          </template>
          <div class="ag-sections">
            <!-- What to open at the provider, what the console calls, and what happens when that fails: one room a product. -->
            <template v-if="paymentGuide && guideOpen">
              <p :id="`${fieldId}-guide`" class="provider-line" data-testid="provider-guide">{{ paymentGuide.summary }}</p>
              <div v-if="paymentGuide.items.length" class="ag-rooms" data-stack :style="{ '--ag-rooms': paymentGuide.items.length }">
                <section v-for="item in paymentGuide.items" :key="item.title" class="provider-guide">
                  <h4>{{ item.title }}</h4>
                  <p><strong>{{ t('admin.settings.payment.guideOpenLabel') }}</strong>{{ item.open }}</p>
                  <p><strong>{{ t('admin.settings.payment.guideCallLabel') }}</strong>{{ item.call }}</p>
                  <p><strong>{{ t('admin.settings.payment.guideFallbackLabel') }}</strong>{{ item.fallback }}</p>
                </section>
              </div>
              <p v-if="paymentGuide.note" class="provider-line">{{ paymentGuide.note }}</p>
            </template>
            <div class="ag-form">
              <!-- One-line fields first, then the pasted keys; the odd one of either kind takes both columns. -->
              <div v-for="field in configFields" :key="field.key" :class="{ 'ag-wide': field.wide }">
                <label :for="`${fieldId}-config-${field.key}`" class="input-label">
                  {{ field.label }}
                  <span v-if="!field.optional" class="text-red-500">*</span>
                </label>
                <textarea
                  v-if="field.long"
                  :id="`${fieldId}-config-${field.key}`"
                  v-model="config[field.key]"
                  rows="3"
                  class="input font-mono"
                  autocomplete="new-password"
                  data-1p-ignore
                  data-lpignore="true"
                  data-bwignore="true"
                  spellcheck="false"
                  :placeholder="editing ? t('admin.accounts.leaveEmptyToKeep') : ''"
                />
                <div v-else-if="field.sensitive" class="relative">
                  <input
                    :id="`${fieldId}-config-${field.key}`"
                    v-model="config[field.key]"
                    :type="visibleFields[field.key] ? 'text' : 'password'"
                    class="input pr-10"
                    autocomplete="new-password"
                    data-1p-ignore
                    data-lpignore="true"
                    data-bwignore="true"
                    spellcheck="false"
                    :placeholder="editing ? t('admin.accounts.leaveEmptyToKeep') : (field.defaultValue || '')"
                  />
                  <RevealButton v-model="visibleFields[field.key]" :field="field.label" />
                </div>
                <Select
                  v-else-if="field.options?.length"
                  :id="`${fieldId}-config-${field.key}`"
                  v-model="config[field.key]"
                  :options="field.options"
                  :searchable="field.options.length > 5"
                />
                <input
                  v-else
                  :id="`${fieldId}-config-${field.key}`"
                  v-model="config[field.key]"
                  type="text"
                  class="input"
                  :placeholder="field.defaultValue || (field.optional ? t('common.optional') : '')"
                />
                <p v-if="field.hintKey" class="input-hint">{{ t(field.hintKey) }}</p>
              </div>

              <!-- Callback addresses: an editable base and a fixed path; the whole address hangs below while it is edited. -->
              <template v-if="callbackPaths">
                <div v-if="callbackPaths.notifyUrl" :class="{ 'ag-wide': !callbackPaths.returnUrl }">
                  <label :for="`${fieldId}-notify-base-url`" class="input-label">{{ t('admin.settings.payment.field_notifyUrl') }} <span class="text-red-500">*</span></label>
                  <input
                    :id="`${fieldId}-notify-base-url`"
                    v-model="notifyBaseUrl"
                    type="text"
                    inputmode="url"
                    class="input"
                    :aria-describedby="`${fieldId}-notify-preview`"
                    :placeholder="defaultBaseUrl"
                  />
                  <p :id="`${fieldId}-notify-preview`" class="input-hint provider-url">{{ callbackBase(notifyBaseUrl) + callbackPaths.notifyUrl }}</p>
                </div>
                <div v-if="callbackPaths.returnUrl">
                  <label :for="`${fieldId}-return-base-url`" class="input-label">{{ t('admin.settings.payment.field_returnUrl') }} <span class="text-red-500">*</span></label>
                  <input
                    :id="`${fieldId}-return-base-url`"
                    v-model="returnBaseUrl"
                    type="text"
                    inputmode="url"
                    class="input"
                    :aria-describedby="`${fieldId}-return-preview`"
                    :placeholder="defaultBaseUrl"
                  />
                  <p :id="`${fieldId}-return-preview`" class="input-hint provider-url">{{ callbackBase(returnBaseUrl) + callbackPaths.returnUrl }}</p>
                </div>
              </template>
            </div>
          </div>
        </SetSection>

        <!-- No paid order is credited until this address is set at the provider, so it is always in view. -->
        <SetSection v-if="providerWebhookUrl" bare title="Webhook">
          <div class="ag-sections">
            <p class="provider-line">{{ t(providerWebhookHint) }}</p>
            <p class="provider-line"><code class="select-all provider-url">{{ providerWebhookUrl }}</code></p>
            <p v-if="form.provider_key === 'stripe'" class="provider-line">{{ t('admin.settings.payment.stripeWebhookApiVersionHint', { version: STRIPE_SDK_API_VERSION }) }}</p>
          </div>
        </SetSection>

        <SetSection v-if="limitableTypes.length" bare :title="t('admin.settings.payment.limitsTitle')">
          <template #right>
            <button
              type="button"
              class="btn btn-secondary"
              :aria-expanded="limitsExpanded"
              :aria-controls="`${fieldId}-limits`"
              :aria-label="t('admin.settings.payment.limitsTitle')"
              data-fold
              data-testid="provider-limits-toggle"
              @click="limitsExpanded = !limitsExpanded"
            ><Icon name="chevronDown" size="md" :class="limitsExpanded && 'rotate-180'" aria-hidden="true" /></button>
          </template>
          <template v-if="limitsExpanded" #default>
            <EditSheet :id="`${fieldId}-limits`" :label="t('admin.settings.payment.limitsTitle')" :columns="limitColumns" :narrow="3">
              <tr v-for="lt in limitableTypes" :key="lt.value">
                <th scope="row">{{ lt.label }}</th>
                <td :data-label="t('admin.settings.payment.limitSingleMin')">
                <CurrencyInput
                  v-if="config.currency?.toUpperCase() === 'USD'"
                  :id="`${fieldId}-minimum-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitSingleMin')"
                  :model-value="getLimitVal(lt.value, 'singleMin')"
                  class="input" min="0.01" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @update:model-value="setLimitVal(lt.value, 'singleMin', String($event))"
                />
                <input
                  v-else
                  :id="`${fieldId}-minimum-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitSingleMin')"
                  type="number"
                  :value="getLimitVal(lt.value, 'singleMin')"
                  class="input" min="1" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @input="setLimitVal(lt.value, 'singleMin', ($event.target as HTMLInputElement).value)"
                />
              </td>
              <td :data-label="t('admin.settings.payment.limitSingleMax')">
                <CurrencyInput
                  v-if="config.currency?.toUpperCase() === 'USD'"
                  :id="`${fieldId}-maximum-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitSingleMax')"
                  :model-value="getLimitVal(lt.value, 'singleMax')"
                  class="input" min="0.01" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @update:model-value="setLimitVal(lt.value, 'singleMax', String($event))"
                />
                <input
                  v-else
                  :id="`${fieldId}-maximum-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitSingleMax')"
                  type="number"
                  :value="getLimitVal(lt.value, 'singleMax')"
                  class="input" min="1" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @input="setLimitVal(lt.value, 'singleMax', ($event.target as HTMLInputElement).value)"
                />
              </td>
              <td :data-label="t('admin.settings.payment.limitDaily')">
                <CurrencyInput
                  v-if="config.currency?.toUpperCase() === 'USD'"
                  :id="`${fieldId}-daily-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitDaily')"
                  :model-value="getLimitVal(lt.value, 'dailyLimit')"
                  class="input" min="0.01" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @update:model-value="setLimitVal(lt.value, 'dailyLimit', String($event))"
                />
                <input
                  v-else
                  :id="`${fieldId}-daily-${lt.value}`"
                  :aria-label="lt.label + ' · ' + t('admin.settings.payment.limitDaily')"
                  type="number"
                  :value="getLimitVal(lt.value, 'dailyLimit')"
                  class="input" min="1" step="0.01" :placeholder="limitPlaceholder(lt.value)"
                  @input="setLimitVal(lt.value, 'dailyLimit', ($event.target as HTMLInputElement).value)"
                />
              </td>
              </tr>
            </EditSheet>
          </template>
        </SetSection>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="emit('close')">{{ t('common.cancel') }}</button>
      <button type="submit" form="provider-form" :disabled="saving" class="btn btn-primary">
        {{ saving ? t('common.saving') : t('common.save') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import RevealButton from '@/components/common/RevealButton.vue'
import Icon from '@/components/icons/Icon.vue'
import { useId, reactive, computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import FieldBand from '@/components/admin/channel/FieldBand.vue'
import FieldRoom from '@/components/admin/channel/FieldRoom.vue'
import EditSheet from '@/components/admin/settings/EditSheet.vue'
import Select from '@/components/common/Select.vue'
import type { SelectOption } from '@/components/common/Select.vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import type { ProviderInstance } from '@/types/payment'
import type { EasyPayCustomMethod, TypeOption } from './providerConfig'
import {
  PROVIDER_CONFIG_FIELDS,
  PROVIDER_SUPPORTED_TYPES,
  PROVIDER_CALLBACK_PATHS,
  WEBHOOK_PATHS,
  PAYMENT_MODE_QRCODE,
  PAYMENT_MODE_POPUP,
  PAYMENT_MODE_REDIRECT,
  STRIPE_SDK_API_VERSION,
  getAvailableTypes,
  extractBaseUrl,
  parseEasyPayCustomMethods,
  serializeEasyPayCustomMethods,
} from './providerConfig'

const fieldId = useId()

/** Default payment_mode per provider key — "" means "no preference, use
 * provider's built-in default behavior". */
function defaultPaymentMode(providerKey: string): string {
  if (providerKey === 'easypay') return PAYMENT_MODE_QRCODE
  return ''
}

/** Provider keys whose admin UI exposes a payment_mode selector.
 * Other providers always send payment_mode = ''. */
function providerSupportsPaymentMode(providerKey: string): boolean {
  return providerKey === 'easypay' || providerKey === 'alipay'
}

/** Allowed payment_mode values per provider. Used to coerce DB values
 * from a different provider (or stale data) back to the default. */
function isValidPaymentMode(providerKey: string, mode: string): boolean {
  if (providerKey === 'easypay') {
    return mode === PAYMENT_MODE_QRCODE || mode === PAYMENT_MODE_POPUP
  }
  if (providerKey === 'alipay') {
    return mode === '' || mode === PAYMENT_MODE_REDIRECT
  }
  return mode === ''
}

const props = defineProps<{
  show: boolean
  saving: boolean
  editing: ProviderInstance | null
  allKeyOptions: TypeOption[]
  enabledKeyOptions: TypeOption[]
  allPaymentTypes: TypeOption[]
  redirectLabel: string
}>()

const emit = defineEmits<{
  close: []
  save: [payload: {
    provider_key: string
    name: string
    supported_types: string[]
    enabled: boolean
    payment_mode: string
    refund_enabled: boolean
    allow_user_refund: boolean
    config: Record<string, string>
    limits: string
  }]
}>()

const { t } = useI18n()

interface PaymentGuideItem {
  title: string
  open: string
  call: string
  fallback: string
}

interface PaymentGuide {
  summary: string
  items: PaymentGuideItem[]
  note?: string
}

// --- Form state ---
const form = reactive({
  name: '',
  provider_key: 'easypay',
  supported_types: [] as string[],
  enabled: true,
  payment_mode: PAYMENT_MODE_QRCODE,
  refund_enabled: false,
  allow_user_refund: false,
})
const config = reactive<Record<string, string>>({})
const limits = reactive<Record<string, Record<string, number>>>({})
const notifyBaseUrl = ref('')
const returnBaseUrl = ref('')
const limitsExpanded = ref(false)
const guideOpen = ref(false)
const visibleFields = reactive<Record<string, boolean>>({})
const easyPayCustomMethods = reactive<EasyPayCustomMethod[]>([])

// --- Computed ---
const defaultBaseUrl = typeof window !== 'undefined' ? window.location.origin : ''
function callbackBase(value: string) {
  return (value.trim() || defaultBaseUrl).replace(/\/+$/, '')
}


const providerWebhookHintMap: Record<string, string> = {
  stripe: 'admin.settings.payment.stripeWebhookHint',
  airwallex: 'admin.settings.payment.airwallexWebhookHint',
}

const providerWebhookUrl = computed(() => {
  const path = WEBHOOK_PATHS[form.provider_key]
  return providerWebhookHintMap[form.provider_key] && path ? defaultBaseUrl + path : ''
})

const providerWebhookHint = computed(() =>
  providerWebhookHintMap[form.provider_key] || 'admin.settings.payment.stripeWebhookHint',
)

const callbackPaths = computed(() => PROVIDER_CALLBACK_PATHS[form.provider_key] || null)

const supportsPaymentMode = computed(() => providerSupportsPaymentMode(form.provider_key))

const paymentModeOptions = computed(() => {
  if (form.provider_key === 'alipay') {
    // For Alipay official: "" = default (precreate → page.pay fallback);
    // "redirect" = always open the Alipay checkout page in a new tab.
    return [
      { value: '', label: t('admin.settings.payment.modeQRCode') },
      { value: PAYMENT_MODE_REDIRECT, label: t('admin.settings.payment.modeRedirect') },
    ]
  }
  return [
    { value: PAYMENT_MODE_QRCODE, label: t('admin.settings.payment.modeQRCode') },
    { value: PAYMENT_MODE_POPUP, label: t('admin.settings.payment.modePopup') },
  ]
})

const availableTypes = computed(() => {
  const base = getAvailableTypes(form.provider_key, props.allPaymentTypes, props.redirectLabel)
  if (form.provider_key === 'easypay') {
    for (const method of normalizedEasyPayCustomMethods()) {
      if (!base.some(opt => opt.value === method.type)) {
        base.push({
          value: method.type,
          label: method.displayName || method.type,
        })
      }
    }
  }
  // Resolve i18n labels for types not in allPaymentTypes (e.g. card, link inside stripe)
  return base.map(opt =>
    opt.label === opt.value
      ? { ...opt, label: t(`payment.methods.${opt.value}`, opt.value) }
      : opt,
  )
})

const resolvedFields = computed(() => {
  const fields = PROVIDER_CONFIG_FIELDS[form.provider_key] || []
  return fields.map(f => ({
    ...f,
    label: f.label || t(`admin.settings.payment.field_${f.key}`),
  }))
})

// Pasted keys need three lines; everything else is one line. Each kind fills twin columns, its odd last field both.
const configFields = computed(() => {
  const long = (key: string, sensitive: boolean) => sensitive && key.toLowerCase().includes('key') && key !== 'pkey'
  const kinds = [false, true].map(kind => resolvedFields.value.filter(f => long(f.key, f.sensitive) === kind))
  return kinds.flatMap((fields, kind) => fields.map((f, index) => ({
    ...f, long: kind === 1, wide: fields.length % 2 === 1 && index === fields.length - 1,
  })))
})

const limitColumns = computed(() => [
  { name: t('admin.settings.payment.supportedTypes') },
  { name: t('admin.settings.payment.limitSingleMin') },
  { name: t('admin.settings.payment.limitSingleMax') },
  { name: t('admin.settings.payment.limitDaily') },
])

const paymentGuide = computed<PaymentGuide | null>(() => {
  if (form.provider_key === 'alipay') {
    return {
      summary: t('admin.settings.payment.alipayGuideSummary'),
      items: [
        {
          title: t('admin.settings.payment.alipayGuideFaceToFaceTitle'),
          open: t('admin.settings.payment.alipayGuideFaceToFaceOpen'),
          call: t('admin.settings.payment.alipayGuideFaceToFaceCall'),
          fallback: t('admin.settings.payment.alipayGuideFaceToFaceFallback'),
        },
        {
          title: t('admin.settings.payment.alipayGuidePagePayTitle'),
          open: t('admin.settings.payment.alipayGuidePagePayOpen'),
          call: t('admin.settings.payment.alipayGuidePagePayCall'),
          fallback: t('admin.settings.payment.alipayGuidePagePayFallback'),
        },
        {
          title: t('admin.settings.payment.alipayGuideWapTitle'),
          open: t('admin.settings.payment.alipayGuideWapOpen'),
          call: t('admin.settings.payment.alipayGuideWapCall'),
          fallback: t('admin.settings.payment.alipayGuideWapFallback'),
        },
      ],
    }
  }

  if (form.provider_key === 'wxpay') {
    return {
      summary: t('admin.settings.payment.wxpayGuideSummary'),
      note: t('admin.settings.payment.wxpayGuideNote'),
      items: [
        {
          title: t('admin.settings.payment.wxpayGuideNativeTitle'),
          open: t('admin.settings.payment.wxpayGuideNativeOpen'),
          call: t('admin.settings.payment.wxpayGuideNativeCall'),
          fallback: t('admin.settings.payment.wxpayGuideNativeFallback'),
        },
        {
          title: t('admin.settings.payment.wxpayGuideJsapiTitle'),
          open: t('admin.settings.payment.wxpayGuideJsapiOpen'),
          call: t('admin.settings.payment.wxpayGuideJsapiCall'),
          fallback: t('admin.settings.payment.wxpayGuideJsapiFallback'),
        },
        {
          title: t('admin.settings.payment.wxpayGuideH5Title'),
          open: t('admin.settings.payment.wxpayGuideH5Open'),
          call: t('admin.settings.payment.wxpayGuideH5Call'),
          fallback: t('admin.settings.payment.wxpayGuideH5Fallback'),
        },
      ],
    }
  }

  if (form.provider_key === 'airwallex') {
    return {
      summary: t('admin.settings.payment.airwallexGuideSummary'),
      note: t('admin.settings.payment.airwallexGuideNote'),
      items: [],
    }
  }

  return null
})

const limitableTypes = computed(() => {
  // Stripe: single "stripe" entry (one set of shared limits)
  if (form.provider_key === 'stripe') {
    return [{ value: 'stripe', label: 'Stripe' }]
  }
  const selected = form.supported_types.filter(t => t !== 'easypay')
  return selected.map(v => {
    // The same name as in the row of methods above, so a method added by hand is not called by its code here.
    const found = availableTypes.value.find(pt => pt.value === v) || props.allPaymentTypes.find(pt => pt.value === v)
    return found || { value: v, label: v }
  })
})

// --- Methods ---
function isTypeSelected(type: string): boolean {
  return form.supported_types.includes(type)
}

function setRefund(on: boolean) {
  form.refund_enabled = on
  if (!on) form.allow_user_refund = false
}

function toggleType(type: string) {
  if (form.supported_types.includes(type)) {
    form.supported_types = form.supported_types.filter(t => t !== type)
  } else {
    form.supported_types = [...form.supported_types, type]
  }
}

function normalizedEasyPayCustomMethods(): EasyPayCustomMethod[] {
  return easyPayCustomMethods
    .map(method => ({
      type: normalizeEasyPayCustomMethodCode(method.type),
      upstreamType: normalizeEasyPayCustomMethodCode(method.upstreamType),
      displayName: method.displayName.trim(),
    }))
    .filter(method => method.type || method.upstreamType || method.displayName)
}

function normalizeEasyPayCustomMethodCode(value: string): string {
  return value.trim().toLowerCase()
}

function addEasyPayCustomMethod() {
  easyPayCustomMethods.push({ type: '', upstreamType: '', displayName: '' })
}

function removeEasyPayCustomMethod(index: number) {
  easyPayCustomMethods.splice(index, 1)
}

function onKeyChange() {
  form.supported_types = [...(PROVIDER_SUPPORTED_TYPES[form.provider_key] || [])]
  form.payment_mode = defaultPaymentMode(form.provider_key)
  clearConfig()
  applyDefaults()
}

function clearConfig() {
  Object.keys(config).forEach(k => delete config[k])
  Object.keys(limits).forEach(k => delete limits[k])
  Object.keys(visibleFields).forEach(k => delete visibleFields[k])
  notifyBaseUrl.value = ''
  returnBaseUrl.value = ''
  limitsExpanded.value = false
  guideOpen.value = false
  easyPayCustomMethods.splice(0, easyPayCustomMethods.length)
}

function applyDefaults() {
  for (const f of PROVIDER_CONFIG_FIELDS[form.provider_key] || []) {
    if (f.defaultValue && !config[f.key]) config[f.key] = f.defaultValue
  }
}

function getLimitVal(paymentType: string, field: string): string {
  const val = limits[paymentType]?.[field]
  return val && val > 0 ? String(val) : ''
}

/** Returns true if any limit field for this payment type has a value */
function hasAnyLimit(paymentType: string): boolean {
  const l = limits[paymentType]
  if (!l) return false
  return (l.singleMin > 0) || (l.singleMax > 0) || (l.dailyLimit > 0)
}

/** Dynamic placeholder: "不限制" if sibling has value, "使用全局配置" if all empty */
function limitPlaceholder(paymentType: string): string {
  return hasAnyLimit(paymentType)
    ? t('admin.settings.payment.limitsNoLimit')
    : t('admin.settings.payment.limitsUseGlobal')
}

function setLimitVal(paymentType: string, field: string, val: string) {
  if (!limits[paymentType]) limits[paymentType] = {}
  const num = Number(val)
  // Empty → clear the field (use global); reject ≤0
  if (val === '' || isNaN(num)) {
    delete limits[paymentType][field]
    return
  }
  if (num <= 0) return
  limits[paymentType][field] = num
}

function serializeLimits(): string {
  const result: Record<string, Record<string, number>> = {}
  for (const [pt, fields] of Object.entries(limits)) {
    const clean: Record<string, number> = {}
    for (const [k, v] of Object.entries(fields)) {
      if (v > 0) clean[k] = v
    }
    if (Object.keys(clean).length > 0) result[pt] = clean
  }
  return Object.keys(result).length > 0 ? JSON.stringify(result) : ''
}

function handleSave() {
  // Validate required fields
  if (!form.name.trim()) {
    emitValidationError(t('admin.settings.payment.validationNameRequired'))
    return
  }
  if (form.provider_key === 'easypay') {
    const validationError = validateEasyPayCustomMethods()
    if (validationError) {
      emitValidationError(validationError)
      return
    }
    syncEasyPayCustomMethods()
  }
  // Validate required config fields — all non-optional fields must be filled.
  // In edit mode, sensitive fields may be left blank to preserve the stored
  // value (backend merges blanks by preserving the existing secret).
  for (const f of PROVIDER_CONFIG_FIELDS[form.provider_key] || []) {
    if (f.optional) continue
    if (props.editing && f.sensitive) continue
    const val = (config[f.key] || '').trim()
    if (!val) {
      const label = f.label || t(`admin.settings.payment.field_${f.key}`)
      emitValidationError(t('admin.settings.payment.validationFieldRequired', { field: label }))
      return
    }
  }

  const clearableConfigKeys = new Set(
    (PROVIDER_CONFIG_FIELDS[form.provider_key] || [])
      .filter(field => field.clearable)
      .map(field => field.key),
  )
  const filteredConfig: Record<string, string> = {}
  for (const [k, v] of Object.entries(config)) {
    if (!v || !v.trim()) {
      if (clearableConfigKeys.has(k)) {
        filteredConfig[k] = ''
      }
      continue
    }
    filteredConfig[k] = v
  }
  if (form.provider_key === 'easypay') {
    filteredConfig.customMethods = serializeEasyPayCustomMethods(normalizedEasyPayCustomMethods())
  }

  // Inject computed callback URLs (each URL = independent base + fixed path)
  // If base URL is empty, auto-fill with current domain
  const paths = PROVIDER_CALLBACK_PATHS[form.provider_key]
  if (paths) {
    const notifyBase = callbackBase(notifyBaseUrl.value)
    const returnBase = callbackBase(returnBaseUrl.value)
    notifyBaseUrl.value = notifyBase
    returnBaseUrl.value = returnBase
    if (paths.notifyUrl) filteredConfig['notifyUrl'] = notifyBase + paths.notifyUrl
    if (paths.returnUrl) filteredConfig['returnUrl'] = returnBase + paths.returnUrl
  }

  emit('save', {
    provider_key: form.provider_key,
    name: form.name,
    supported_types: form.supported_types,
    enabled: form.enabled,
    payment_mode: supportsPaymentMode.value ? form.payment_mode : '',
    refund_enabled: form.refund_enabled,
    allow_user_refund: form.refund_enabled ? form.allow_user_refund : false,
    config: filteredConfig,
    limits: serializeLimits(),
  })
}

function syncEasyPayCustomMethods(): string[] {
  if (form.provider_key !== 'easypay') return []
  const baseTypes = new Set(PROVIDER_SUPPORTED_TYPES.easypay || [])
  const customTypes: string[] = []
  const seen = new Set<string>()
  for (const method of normalizedEasyPayCustomMethods()) {
    if (!method.type || !method.upstreamType) continue
    if (seen.has(method.type)) continue
    seen.add(method.type)
    customTypes.push(method.type)
  }
  form.supported_types = form.supported_types
    .map(type => normalizeEasyPayCustomMethodCode(type))
    .filter(type => baseTypes.has(type) || customTypes.includes(type))
  for (const customType of customTypes) {
    if (!form.supported_types.includes(customType)) {
      form.supported_types.push(customType)
    }
  }
  return customTypes
}

function validateEasyPayCustomMethods(): string | null {
  const seen = new Set<string>()
  for (const method of normalizedEasyPayCustomMethods()) {
    const hasAnyValue = Boolean(method.type || method.upstreamType || method.displayName)
    if (!hasAnyValue) continue
    if (!method.type || !method.upstreamType) {
      return t('admin.settings.payment.validationEasyPayCustomMethodRequired')
    }
    if (!/^[a-z0-9_-]+$/.test(method.type)) {
      return t('admin.settings.payment.validationEasyPayCustomMethodTypeInvalid')
    }
    if (!/^[a-z0-9_.-]+$/.test(method.upstreamType)) {
      return t('admin.settings.payment.validationEasyPayCustomMethodUpstreamTypeInvalid')
    }
    if ((PROVIDER_SUPPORTED_TYPES.easypay || []).includes(method.type)) {
      return t('admin.settings.payment.validationEasyPayCustomMethodReserved')
    }
    if (method.type.startsWith('alipay') || method.type.startsWith('wxpay')) {
      return t('admin.settings.payment.validationEasyPayCustomMethodPrefixReserved')
    }
    if (seen.has(method.type)) {
      return t('admin.settings.payment.validationEasyPayCustomMethodDuplicate')
    }
    seen.add(method.type)
  }
  return null
}

function emitValidationError(msg: string) {
  // Use a custom event or inject appStore — for now use window alert fallback
  // The parent handles this via the save event validation
  import('@/stores').then(m => m.useAppStore().showError(msg))
}

// --- Public API for parent to call ---
function reset(defaultKey: string) {
  form.name = ''
  form.provider_key = defaultKey
  form.supported_types = [...(PROVIDER_SUPPORTED_TYPES[defaultKey] || [])]
  form.enabled = true
  form.payment_mode = defaultPaymentMode(defaultKey)
  form.refund_enabled = false
  form.allow_user_refund = false
  clearConfig()
  applyDefaults()
}

function loadProvider(provider: ProviderInstance) {
  form.name = provider.name
  form.provider_key = provider.provider_key
  form.supported_types = Array.isArray(provider.supported_types)
    ? [...provider.supported_types]
    : []
  form.enabled = provider.enabled
  // Coerce to a valid value for this provider. Guards against stale data
  // (e.g. "popup" written by an older client) showing up as an unselected
  // button in the dialog.
  form.payment_mode = isValidPaymentMode(provider.provider_key, provider.payment_mode || '')
    ? (provider.payment_mode || '')
    : defaultPaymentMode(provider.provider_key)
  form.refund_enabled = provider.refund_enabled
  form.allow_user_refund = provider.allow_user_refund
  clearConfig()
  // Pre-fill config from API response. Backend omits sensitive fields entirely,
  // so those inputs stay blank — submitting blank preserves the stored secret.
  if (provider.config) {
    for (const [k, v] of Object.entries(provider.config)) {
      // Skip notifyUrl/returnUrl — they are derived from callbackBaseUrl
      if (k === 'notifyUrl' || k === 'returnUrl') continue
      if (k === 'customMethods' && provider.provider_key === 'easypay') {
        easyPayCustomMethods.push(...parseEasyPayCustomMethods(v))
        continue
      }
      config[k] = v
    }
    // Extract base URLs from existing callback URLs
    const paths = PROVIDER_CALLBACK_PATHS[provider.provider_key]
    if (paths?.notifyUrl && provider.config['notifyUrl']) {
      notifyBaseUrl.value = extractBaseUrl(provider.config['notifyUrl'], paths.notifyUrl)
    }
    if (paths?.returnUrl && provider.config['returnUrl']) {
      returnBaseUrl.value = extractBaseUrl(provider.config['returnUrl'], paths.returnUrl)
    }
  }
  applyDefaults()
  // Parse existing limits
  if (provider.limits) {
    try {
      const parsed = JSON.parse(provider.limits)
      for (const [pt, fields] of Object.entries(parsed as Record<string, Record<string, number>>)) {
        limits[pt] = { ...fields }
      }
      limitsExpanded.value = Object.keys(limits).length > 0
    } catch { /* ignore */ }
  }
}

defineExpose({ reset, loadProvider })
</script>

<style scoped>
:root body .provider-choice:not(#ag) { display: grid; width: 100%; }
:root body .provider-line:not(#ag) { margin: 0; padding: 12px 24px; line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.provider-url { overflow-wrap: anywhere; }
.provider-guide { padding: 16px 24px 24px; background: var(--ag-paper); }
:root body .provider-guide > h4:not(#ag) { margin: 0 0 8px; font-size: var(--ag-type-body); font-weight: 700; line-height: var(--ag-lead-body); text-align: center; }
:root body .provider-guide > p:not(#ag) { margin: 8px 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
@media (max-width: 767px) { :root body .provider-line:not(#ag), :root body .provider-guide:not(#ag) { padding-inline: 16px; } }
</style>
