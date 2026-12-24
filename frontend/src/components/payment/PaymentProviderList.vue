<template>
  <SetSection bare :level="2" :title="t('admin.settings.payment.providerManagement')">
    <template #left>
      <RefreshButton :loading="loading" @refresh="!loading && emit('refresh')" />
    </template>
    <template #right>
      <button type="button" class="btn btn-secondary" :disabled="!canCreate" @click="emit('create')">
        <Icon name="plus" size="sm" aria-hidden="true" />
        {{ t('admin.settings.payment.createProvider') }}
      </button>
    </template>
    <div class="provider-list" :aria-busy="loading || undefined">
      <!-- Rows on their way keep their height -->
      <div v-if="loading && !providers.length" class="provider-waiting" aria-hidden="true">
        <div v-for="line in 2" :key="line" class="provider-waiting-row"><span class="ag-waiting"></span><span class="ag-waiting"></span></div>
      </div>
      <template v-else-if="providers.length">
        <div class="provider-line provider-head" aria-hidden="true">
          <span></span>
          <div class="provider-heads">
            <span>{{ t('admin.settings.payment.providerName') }}</span>
            <span>{{ t('admin.settings.payment.supportedTypes') }}</span>
            <span>{{ t('common.enabled') }}</span>
            <span>{{ t('admin.settings.payment.refundEnabled') }}</span>
            <span>{{ t('admin.settings.payment.allowUserRefund') }}</span>
            <span>{{ t('common.actions') }}</span>
          </div>
        </div>
        <VueDraggable v-model="localProviders" :animation="200" handle=".drag-handle" class="provider-rows" @end="onDragEnd">
          <div v-for="p in localProviders" :key="p.id" class="provider-line">
            <div class="drag-handle cursor-grab active:cursor-grabbing"><Icon name="grip" size="md" aria-hidden="true" /></div>
            <ProviderCard
              :provider="p"
              :enabled="isEnabled(p.provider_key)"
              :available-types="getTypes(p.provider_key)"
              @toggle-field="(field) => emit('toggleField', p, field)"
              @toggle-type="(type) => emit('toggleType', p, type)"
              @edit="emit('edit', p)"
              @delete="emit('delete', p)"
            />
          </div>
        </VueDraggable>
      </template>
      <EmptyState v-else-if="failed" role="alert" :title="t('admin.settings.failedToLoad')" retry @retry="emit('refresh')" />
      <EmptyState
        v-else
        :title="canCreate ? t('admin.settings.payment.noProviders') : t('admin.settings.payment.enableTypesFirst')"
      />
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { VueDraggable } from 'vue-draggable-plus'
import Icon from '@/components/icons/Icon.vue'
import ProviderCard from './ProviderCard.vue'
import type { ProviderInstance } from '@/types/payment'
import type { TypeOption } from './providerConfig'
import { getAvailableTypes } from './providerConfig'

const props = defineProps<{
  providers: ProviderInstance[]
  loading: boolean
  /** The list could not be read: that is said, not "none yet". */
  failed?: boolean
  canCreate: boolean
  enabledPaymentTypes: string[]
  allPaymentTypes: TypeOption[]
  redirectLabel: string
}>()

const emit = defineEmits<{
  refresh: []
  create: []
  edit: [provider: ProviderInstance]
  delete: [provider: ProviderInstance]
  toggleField: [provider: ProviderInstance, field: 'enabled' | 'refund_enabled' | 'allow_user_refund']
  toggleType: [provider: ProviderInstance, type: string]
  reorder: [providers: { id: number; sort_order: number }[]]
}>()

const { t } = useI18n()

const localProviders = ref<ProviderInstance[]>([])

watch(() => props.providers, (val) => {
  localProviders.value = [...val]
}, { immediate: true })

function onDragEnd() {
  const updates = localProviders.value.map((p, idx) => ({
    id: p.id,
    sort_order: idx,
  }))
  emit('reorder', updates)
}

function isEnabled(providerKey: string): boolean {
  return props.enabledPaymentTypes.includes(providerKey)
}

function getTypes(providerKey: string): TypeOption[] {
  return getAvailableTypes(providerKey, props.allPaymentTypes, props.redirectLabel)
    .map(opt => opt.label === opt.value
      ? { ...opt, label: t(`payment.methods.${opt.value}`, opt.value) }
      : opt,
    )
}
</script>

<style scoped>
/* Head and rows stand on one set of columns: grip, name, methods, three switches, actions. The grip stands on the frame's
   own line, the name 16px after it. */
.provider-list { container: provider-list / inline-size; border-top: var(--ag-line) solid var(--ag-wall) !important; --provider-columns: minmax(0, 2fr) minmax(0, 3fr) repeat(3, minmax(0, 1fr)) 96px; }
.provider-line { display: grid; grid-template-columns: calc(var(--ag-pad-room) + var(--ag-icon-control) + var(--ag-gap-group)) minmax(0, 1fr); align-items: stretch; background: var(--ag-paper); }
:root body .provider-rows > .provider-line + .provider-line:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.drag-handle { display: grid; place-items: center start; padding-inline-start: var(--ag-pad-room); }
/* The head of a table: the second paper, the names in ink. */
:root body .provider-head:not(#ag) { background: var(--ag-paper-2); border-bottom: 1px solid var(--ag-wall) !important; }
.provider-heads { display: grid; grid-template-columns: var(--provider-columns); align-items: center; justify-items: center; min-height: var(--ag-band); }
:root body .provider-heads > span:not(#ag) { padding-inline: var(--ag-space-02); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
:root body .provider-heads > :first-child:not(#ag) { justify-self: start; padding: 0; }
:root body .provider-heads > :last-child:not(#ag) { justify-self: end; padding: 0 var(--ag-space-06) 0 0; }
.provider-waiting-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: var(--ag-gap-group); min-height: var(--ag-row-list-tall); padding-inline: var(--ag-pad-room); }
.provider-waiting-row + .provider-waiting-row { border-top: 1px solid var(--ag-wall) !important; }
@container provider-list (max-width: 52rem) {
  .provider-head { display: none; }
  .drag-handle { align-items: start; padding-top: var(--ag-space-05); }
}
</style>
