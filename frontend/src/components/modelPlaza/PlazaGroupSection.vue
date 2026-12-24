<template>
  <!-- One group: at which rate, under which conditions, its models and their prices. -->
  <SetSection class="pricing-group" :title="groupDisplayName(group.name, group.platform)" :level="2" bare>
    <template #left><span class="ag-title-word pricing-group-rate"><span>{{ hasPersonalRate ? t('catalog.personalRate') : t('catalog.groupRate') }}</span><s v-if="hasPersonalRate" :title="t('catalog.groupRate')">{{ group.rate_multiplier }}×</s><strong>{{ group.user_rate_multiplier ?? group.rate_multiplier }}×</strong></span></template>
    <template #right>
      <button v-if="hasReference" type="button" class="btn btn-secondary" :aria-expanded="reference" @click="reference = !reference">{{ reference ? t('catalog.hideReference') : t('catalog.showReference') }}</button>
    </template>
    <div class="ag-sections">
      <div v-if="group.description || facts.length || peakNote || longContextNote" class="pricing-group-facts">
        <p v-if="group.description" class="pricing-group-description">{{ group.description }}</p>
        <ul v-if="facts.length"><li v-for="fact in facts" :key="fact">{{ fact }}</li></ul>
        <p v-if="peakNote" class="pricing-group-note">{{ peakNote }}</p>
        <p v-if="longContextNote" class="pricing-group-note">{{ longContextNote }}</p>
      </div>
      <PlazaModelPricingTable
        v-if="group.models.length > 0"
        v-model:reference="reference"
        class="plaza-pricing-table"
        :models="group.models"
        :group-id="group.id"
        :platform="group.platform"
        :rate-multiplier="group.rate_multiplier"
        :user-rate-multiplier="group.user_rate_multiplier ?? null"
        :image-rate-independent="group.image_rate_independent"
        :image-rate-multiplier="group.image_rate_multiplier"
        :video-rate-independent="group.video_rate_independent"
        :video-rate-multiplier="group.video_rate_multiplier"
        :peak-window="peakWindow"
        :peak-rate-multiplier="group.peak_rate_multiplier"
      />
      <p v-else class="ag-room-state">{{ t('modelPlaza.detail.noModels') }}</p>
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { useI18n } from 'vue-i18n'
import SetSection from '@/components/common/SetSection.vue'
import PlazaModelPricingTable from './PlazaModelPricingTable.vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { useAppStore } from '@/stores/app'
import { formatCny } from '@/utils/currency'

const props = defineProps<{
  group: ModelPlazaGroup
}>()
const reference = ref(false)
/** Without one official price the switch would only add empty columns. */
const hasReference = computed(() => props.group.models.some(model => model.official_pricing && !model.pricing_hidden))
const facts = computed(() => [
  props.group.subscription_type === 'subscription' ? t('modelPlaza.badges.subscription') : props.group.is_exclusive ? t('modelPlaza.badges.exclusive') : '',
  quotaSummary.value ? t('catalog.quota', { value: quotaSummary.value }) : '',
  props.group.max_reasoning_effort ? t('catalog.reasoning', { level: reasoningLabel.value, policy: overLimitPolicy.value }) : '',
  props.group.rpm_limit ? t('catalog.rpm', { value: props.group.rpm_limit }) : '',
].filter(Boolean))

const { t } = useI18n()
const appStore = useAppStore()
const hasPersonalRate = computed(() => props.group.user_rate_multiplier != null && props.group.user_rate_multiplier !== props.group.rate_multiplier)
const reasoningLabel = computed(() => {
  const level = props.group.max_reasoning_effort
  return level && ['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(level)
    ? t(`catalog.${level}`) : level
})
const overLimitPolicy = computed(() => ['deny', 'reject'].includes(props.group.reasoning_effort_over_limit || '')
  ? t('catalog.reject') : t('catalog.lower'))
const quotaSummary = computed(() => {
  const group = props.group
  const limits = ([[t('catalog.day'), group.daily_limit_usd], [t('catalog.week'), group.weekly_limit_usd], [t('catalog.month'), group.monthly_limit_usd]] as const)
    .filter(([, value]) => value != null && value >= 0)
    .map(([label, value]) => `${label} ${formatCny(value, 0).replace(/^-$/, '—')}`)
  return limits.join(t('catalog.separator'))
})

/** 高峰窗口描述(含倍率与服务器时区标注);分组未启用高峰为空串。 */
const peakWindow = computed(() => {
  if (!hasPeakRate(props.group)) return ''
  return formatPeakRateWindow(
    props.group,
    serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
  )
})

const peakNote = computed(() => {
  // The rate stays beside its hours when the line breaks.
  return peakWindow.value ? t('catalog.peakApart', { window: peakWindow.value.replace(' ×', '\u00a0×') }) : ''
})

/**
 * 分组关闭了长上下文阶梯、但组内有模型官方带阶梯时提示:实付列只展示基础档,
 * 官方阶梯仅供参考。字段缺失(旧后端)不提示。
 */
const longContextNote = computed(() => {
  if (props.group.long_context_pricing_enabled !== false) return ''
  const hasOfficialLadder = props.group.models.some(
    (m) => (m.official_pricing?.intervals?.length ?? 0) > 1
  )
  return hasOfficialLadder ? t('modelPlaza.detail.longContextDisabledNote') : ''
})
</script>

<style scoped>
.pricing-group-rate { flex-wrap: wrap; gap: 0 var(--ag-space-03); line-height: var(--ag-lead-body); }
.pricing-group-rate > * { white-space: nowrap; }
.pricing-group { scroll-margin-top: calc(var(--ag-header-height, 64px) + 1px); }
:root body .pricing-group .ag-title-side > .btn:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
/* What the owner wrote about the group, then its conditions, one line each, on the axis: 16px under the name they belong
   to, and 16px over the list. */
.pricing-group-facts { display: grid; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-02) var(--ag-space-06) var(--ag-space-05); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; font-variant-numeric: tabular-nums; }
:root body .pricing-group-description:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); white-space: pre-line; overflow-wrap: anywhere; }
:root body .pricing-group-note:not(#ag) { margin: 0; }
@media (min-width: 640px) { :root body .pricing-group-note:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); } }
@media (max-width: 359px) { :root body .pricing-group .ag-title-side > .btn:not(#ag):not(#ag) { font-size: var(--ag-type-caption); } }
/* Without conditions the list itself begins with the line under the name. */
:root body .plaza-pricing-table:first-child:not(#ag) { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.pricing-group-facts > ul { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--ag-space-02) var(--ag-space-06); margin: 0; padding: 0; list-style: none; }
</style>
