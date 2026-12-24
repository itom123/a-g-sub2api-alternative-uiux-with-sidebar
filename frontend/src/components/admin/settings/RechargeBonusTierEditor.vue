<template>
  <SetSection bare :level="2" :title="t('admin.settings.payment.rechargeBonus.label')" data-testid="recharge-bonus-tier-editor">
    <div class="ag-sections">
      <!-- One way for the whole ladder: a bonus on top, or money off; then what that means. -->
      <div class="ag-form">
        <div class="ag-wide">
          <div class="ag-segmented tier-modes" role="group" :aria-label="t('admin.settings.payment.rechargeBonus.modeLabel')">
            <button
              v-for="option in modeOptions"
              :key="option.value"
              type="button"
              :aria-pressed="currentMode === option.value"
              :data-testid="`recharge-bonus-mode-${option.value}`"
              @click="setMode(option.value)"
            >{{ option.label }}</button>
          </div>
          <p class="input-hint" data-keep>{{ t(currentMode === 'discount' ? 'admin.settings.payment.rechargeBonus.modeDiscountHint' : 'admin.settings.payment.rechargeBonus.modeBonusHint') }}</p>
        </div>
      </div>
      <div v-if="tiers.length" class="tier-head" aria-hidden="true"><span></span><span>{{ t('admin.settings.payment.rechargeBonus.minAmountLabel') }} ¥</span><span>{{ percentLabel }} %</span><span></span></div>
      <p v-else class="tier-line" role="status">{{ t('admin.settings.payment.rechargeBonus.empty') }}</p>
      <div v-for="(tier, index) in tiers" :key="index" class="ag-tier" data-testid="recharge-bonus-tier-row">
        <FieldBand
          :rooms="2"
          :index="index + 1"
          headed
          :remove-label="t('admin.settings.payment.rechargeBonus.removeTier')"
          remove-testid="recharge-bonus-tier-remove"
          @remove="removeTier(index)"
        >
          <FieldRoom :label="`${t('admin.settings.payment.rechargeBonus.minAmountLabel')} ¥`">
            <input
              :aria-label="t('admin.settings.payment.rechargeBonus.minAmountLabel') + ' ' + (index + 1)"
              :value="tier.min_amount ?? ''"
              type="number"
              step="0.01"
              min="0"
              class="input"
              placeholder="100"
              data-testid="recharge-bonus-tier-min-input"
              @input="onMinAmountInput(index, $event)"
            />
          </FieldRoom>
          <FieldRoom :label="`${percentLabel} %`">
            <input
              :aria-label="percentLabel + ' ' + (index + 1)"
              :value="tier.bonus_percent ?? ''"
              type="number"
              step="0.01"
              min="0"
              :max="currentMode === 'discount' ? 99.99 : MAX_RECHARGE_BONUS_PERCENT"
              class="input"
              placeholder="20"
              data-testid="recharge-bonus-tier-percent-input"
              @input="onPercentInput(index, $event)"
            />
          </FieldRoom>
        </FieldBand>
        <p v-if="rowError(index)" class="tier-note" data-tone="crit" role="alert" data-testid="recharge-bonus-tier-error">
          {{ t(`admin.settings.payment.rechargeBonus.${rowError(index)}`) }}
        </p>
        <p v-else-if="rowIncomplete(index)" class="tier-note" data-testid="recharge-bonus-tier-incomplete">
          {{ t('admin.settings.payment.rechargeBonus.incompleteRow') }}
        </p>
      </div>
      <div class="ag-floor">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="tiers.length >= MAX_RECHARGE_BONUS_TIERS"
          data-testid="recharge-bonus-tier-add"
          @click="addTier"
        >
          <Icon name="plus" size="sm" aria-hidden="true" />
          {{ t('admin.settings.payment.rechargeBonus.addTier') }}
        </button>
      </div>
      <!-- What a customer gets at every amount, read off the rows above. -->
      <p v-if="intervals.length" class="tier-line tier-ranges" data-testid="recharge-bonus-tier-preview" :aria-label="t('admin.settings.payment.rechargeBonus.previewTitle') + ': ' + intervals.map(intervalLabel).join(' · ')">
        <span v-for="(interval, index) in intervals" :key="index">{{ intervalLabel(interval) }}</span>
      </p>
      <div class="ag-form">
        <div class="ag-wide">
          <label :for="`${fieldId}-notice`" class="input-label">{{ t('admin.settings.payment.rechargeBonus.noticeLabel') }}</label>
          <textarea
            :id="`${fieldId}-notice`"
            :value="notice ?? ''"
            rows="3"
            class="input"
            :placeholder="t('admin.settings.payment.rechargeBonus.noticePlaceholder')"
            data-testid="recharge-bonus-notice-input"
            @input="emit('update:notice', ($event.target as HTMLTextAreaElement).value)"
          ></textarea>
          <p class="input-hint">{{ t('admin.settings.payment.rechargeBonus.noticeHint') }}</p>
        </div>
      </div>
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import { useId, computed } from 'vue'
import { useI18n } from 'vue-i18n'

import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import FieldBand from '@/components/admin/channel/FieldBand.vue'
import FieldRoom from '@/components/admin/channel/FieldRoom.vue'
import {
  MAX_RECHARGE_BONUS_PERCENT,
  MAX_RECHARGE_BONUS_TIERS,
  describeRechargeBonusIntervals,
  formatRechargeBonusNumber,
  isDuplicateRechargeBonusMinAmount,
  isRechargeBonusMinAmountValid,
  isRechargeBonusPercentValidForMode,
  normalizeRechargeBonusMode,
  sanitizeRechargeBonusTiersForSubmit,
  type RechargeBonusInterval,
  type RechargeBonusMode,
  type RechargeBonusTierDraft,
} from '@/utils/rechargeBonus'

const fieldId = useId()

const { t } = useI18n()

const props = defineProps<{
  modelValue?: RechargeBonusTierDraft[] | null
  mode?: RechargeBonusMode | string | null
  notice?: string | null
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: RechargeBonusTierDraft[]): void
  (e: 'update:mode', value: RechargeBonusMode): void
  (e: 'update:notice', value: string): void
}>()

const tiers = computed(() => props.modelValue ?? [])
const currentMode = computed<RechargeBonusMode>(() => normalizeRechargeBonusMode(props.mode))

const modeOptions = computed<{ value: RechargeBonusMode; label: string }[]>(() => [
  { value: 'bonus', label: t('admin.settings.payment.rechargeBonus.modeBonus') },
  { value: 'discount', label: t('admin.settings.payment.rechargeBonus.modeDiscount') },
])

const percentLabel = computed(() => t(currentMode.value === 'discount'
  ? 'admin.settings.payment.rechargeBonus.percentLabelDiscount'
  : 'admin.settings.payment.rechargeBonus.percentLabel'))

const intervals = computed(() => describeRechargeBonusIntervals(sanitizeRechargeBonusTiersForSubmit(tiers.value)))

function setMode(mode: RechargeBonusMode) {
  if (mode === currentMode.value) return
  emit('update:mode', mode)
}

function cloneTiers(): RechargeBonusTierDraft[] {
  return tiers.value.map((tier) => ({ min_amount: tier.min_amount, bonus_percent: tier.bonus_percent }))
}

function addTier() {
  if (tiers.value.length >= MAX_RECHARGE_BONUS_TIERS) return
  emit('update:modelValue', [...cloneTiers(), { min_amount: null, bonus_percent: null }])
}

function removeTier(index: number) {
  const next = cloneTiers()
  next.splice(index, 1)
  emit('update:modelValue', next)
}

function parseNumberInput(event: Event): number | null {
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : null
}

function onMinAmountInput(index: number, event: Event) {
  const next = cloneTiers()
  next[index]!.min_amount = parseNumberInput(event)
  emit('update:modelValue', next)
}

function onPercentInput(index: number, event: Event) {
  const next = cloneTiers()
  next[index]!.bonus_percent = parseNumberInput(event)
  emit('update:modelValue', next)
}

type RowError = '' | 'invalidMinAmount' | 'invalidPercent' | 'invalidDiscountPercent' | 'duplicateMinAmount'

function rowError(index: number): RowError {
  const tier = tiers.value[index]
  if (!tier) return ''
  if (tier.min_amount !== null && !isRechargeBonusMinAmountValid(tier.min_amount)) return 'invalidMinAmount'
  if (tier.bonus_percent !== null && !isRechargeBonusPercentValidForMode(tier.bonus_percent, currentMode.value)) {
    return currentMode.value === 'discount' && isRechargeBonusPercentValidForMode(tier.bonus_percent, 'bonus')
      ? 'invalidDiscountPercent'
      : 'invalidPercent'
  }
  if (isDuplicateRechargeBonusMinAmount(tiers.value, index)) return 'duplicateMinAmount'
  return ''
}

function rowIncomplete(index: number): boolean {
  const tier = tiers.value[index]
  return !!tier && (tier.min_amount === null || tier.bonus_percent === null)
}

function intervalLabel(interval: RechargeBonusInterval): string {
  const from = formatRechargeBonusNumber(interval.from)
  const percent = formatRechargeBonusNumber(interval.percent)
  const discount = currentMode.value === 'discount'
  if (interval.to === null) {
    if (interval.percent <= 0) return t('admin.settings.payment.rechargeBonus.previewOpenNone', { from })
    return discount
      ? t('admin.settings.payment.rechargeBonus.previewOpenDiscount', { from, percent })
      : t('admin.settings.payment.rechargeBonus.previewOpen', { from, percent })
  }
  const to = formatRechargeBonusNumber(interval.to)
  if (interval.percent <= 0) return t('admin.settings.payment.rechargeBonus.previewRangeNone', { from, to })
  return discount
    ? t('admin.settings.payment.rechargeBonus.previewRangeDiscount', { from, to, percent })
    : t('admin.settings.payment.rechargeBonus.previewRange', { from, to, percent })
}
</script>

<style scoped>
:root body .tier-modes:not(#ag) { display: grid; width: 100%; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
:root body .tier-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
@media (min-width: 768px) { :root:lang(zh) body .tier-line:not(#ag), :root:lang(zh) body .tier-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
.tier-ranges { display: flex; flex-wrap: wrap; justify-content: center; column-gap: var(--ag-space-06); }
/* The names once over the rows, as in every list of this page; where the rooms stand in pairs each keeps its own name. */
:root body .tier-head:not(#ag) { background: var(--ag-wall); }
/* Its ends are those of the bands under it (FieldBand.vue). */
.tier-head { --end: calc(var(--field-end, var(--ag-band)) - 1px); display: grid; grid-template-columns: var(--end) repeat(2, minmax(0, 1fr)) var(--end); gap: 1px; }
/* A table's head; each name stands where its figures start. */
:root body .tier-head > span:not(#ag) { display: grid; align-content: center; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-x); background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
@container settings (max-width: 39.99rem) { .tier-head { display: none; } }
.ag-tier { display: grid; gap: 1px; background: var(--ag-wall) !important; }
:root body .tier-note:not(#ag) { margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
@media (max-width: 767px) { :root body .tier-note:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
:root body .tier-note[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
</style>
