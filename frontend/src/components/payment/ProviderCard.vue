<template>
  <!-- One provider as a row of the list: name, methods, three switches, actions, on the columns of the list's head. -->
  <div
    class="provider-row"
    :data-off="!enabled || undefined"
    :title="!enabled ? t('admin.settings.payment.typeDisabled') + ' — ' + t('admin.settings.payment.enableTypesFirst') : undefined"
  >
    <div class="provider-name">
      <span>{{ provider.name }}</span>
      <span>{{ keyLabel }}<template v-if="provider.payment_mode"> · {{ modeLabel }}</template></span>
    </div>
    <div class="provider-methods" :class="!enabled && 'pointer-events-none'">
      <div v-if="enabled && availableTypes.length" class="ag-segmented ag-segmented-sm" role="group" :aria-label="t('admin.settings.payment.supportedTypes')">
        <button
          v-for="pt in availableTypes"
          :key="pt.value"
          type="button"
          :aria-pressed="isSelected(pt.value)"
          @click="emit('toggleType', pt.value)"
        >{{ pt.label }}</button>
      </div>
      <span v-else-if="!enabled">{{ t('admin.settings.payment.typeDisabled') }}</span>
    </div>
    <ToggleSwitch :class="!enabled && 'pointer-events-none'" :label="t('common.enabled')" :checked="provider.enabled" @toggle="emit('toggleField', 'enabled')" />
    <ToggleSwitch :class="!enabled && 'pointer-events-none'" :label="t('admin.settings.payment.refundEnabled')" :checked="provider.refund_enabled" @toggle="emit('toggleField', 'refund_enabled')" />
    <ToggleSwitch v-if="provider.refund_enabled" :class="!enabled && 'pointer-events-none'" :label="t('admin.settings.payment.allowUserRefund')" :checked="provider.allow_user_refund" @toggle="emit('toggleField', 'allow_user_refund')" />
    <span v-else class="provider-none" aria-hidden="true">—</span>
    <div class="provider-actions" :class="!enabled && 'pointer-events-none'">
      <RowActions
        :label="`${t('common.actions')} · ${provider.name}`"
        :actions="[
          { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => emit('edit') },
          { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => emit('delete') }
        ]"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import RowActions from '@/components/common/RowActions.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import type { ProviderInstance } from '@/types/payment'
import type { TypeOption } from './providerConfig'
import { PAYMENT_MODE_QRCODE, PAYMENT_MODE_POPUP, PAYMENT_MODE_REDIRECT } from './providerConfig'

const PROVIDER_KEY_LABELS: Record<string, string> = {
  easypay: 'admin.settings.payment.providerEasypay',
  alipay: 'admin.settings.payment.providerAlipay',
  wxpay: 'admin.settings.payment.providerWxpay',
  stripe: 'admin.settings.payment.providerStripe',
  airwallex: 'admin.settings.payment.providerAirwallex',
}

const props = defineProps<{
  provider: ProviderInstance
  enabled: boolean
  availableTypes: TypeOption[]
}>()

const emit = defineEmits<{
  toggleField: [field: 'enabled' | 'refund_enabled' | 'allow_user_refund']
  toggleType: [type: string]
  edit: []
  delete: []
}>()

const { t } = useI18n()

const keyLabel = computed(() => t(PROVIDER_KEY_LABELS[props.provider.provider_key] || props.provider.provider_key))

const modeLabel = computed(() => {
  if (props.provider.payment_mode === PAYMENT_MODE_QRCODE) return t('admin.settings.payment.modeQRCode')
  if (props.provider.payment_mode === PAYMENT_MODE_POPUP) return t('admin.settings.payment.modePopup')
  if (props.provider.payment_mode === PAYMENT_MODE_REDIRECT) return t('admin.settings.payment.modeRedirect')
  return ''
})

function isSelected(type: string): boolean {
  return Array.isArray(props.provider.supported_types) && props.provider.supported_types.includes(type)
}
</script>

<style scoped>
.provider-row { display: grid; grid-template-columns: var(--provider-columns); align-items: center; justify-items: center; min-width: 0; min-height: 64px; }
.provider-name { display: grid; justify-self: start; min-width: 0; padding: var(--ag-space-03) var(--ag-space-03) var(--ag-space-03) 0; }
:root body .provider-name > :first-child:not(#ag) { font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .provider-name > :last-child:not(#ag), :root body .provider-methods > span:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.provider-methods { display: grid; justify-items: center; width: 100%; padding-inline: var(--ag-space-03); }
:root body .provider-methods > .ag-segmented:not(#ag) { display: grid; width: auto; max-width: 100%; }
.provider-actions { justify-self: end; padding-inline-end: var(--ag-space-05); }
.provider-row[data-off] > :is(.record-switch, .provider-actions) { opacity: .5; }
.provider-row :deep(.record-switch-name) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
/* A narrow frame: name and actions on one line, then the methods, then each switch with its word. */
@container provider-list (max-width: 52rem) {
  .provider-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; padding-block: var(--ag-space-03); }
  .provider-actions { grid-row: 1; grid-column: 2; padding-inline-end: var(--ag-space-03); }
  .provider-methods { grid-column: 1 / -1; justify-items: stretch; padding: var(--ag-space-02) var(--ag-space-05) var(--ag-space-02) 0; }
  .provider-none { display: none; }
  .provider-row :deep(.record-switch) { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: var(--ag-control); padding-inline-end: var(--ag-space-05); }
  .provider-row :deep(.record-switch-name) { position: static; width: auto; height: auto; clip-path: none; }
}
</style>
