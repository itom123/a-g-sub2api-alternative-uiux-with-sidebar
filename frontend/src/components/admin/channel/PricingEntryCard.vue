<template>
  <!-- One price for one or more models. Its band is a title card: how it bills, what it prices, and its two tools; its
       parts wait behind tabs, each a band of editable figures. -->
  <article class="price-entry" :data-open="!collapsed || undefined" @invalid.capture="revealInvalid">
    <div class="ag-title-side price-entry-mode">
      <Select
        class="ag-fill"
        :modelValue="entry.billing_mode"
        :options="billingModeOptions"
        :searchable="false"
        :aria-label="t('admin.channels.form.billingMode')"
        @update:modelValue="emit('update', {
          ...entry,
          billing_mode: $event as BillingMode,
          intervals: [],
          time_pricing: { ...entry.time_pricing, periods: [] },
        })"
      />
    </div>
    <h4 class="price-entry-name">
      <button type="button" :aria-expanded="!collapsed" :aria-controls="`${fieldId}-body`" :title="entry.models.join(', ') || undefined" @click="collapsed = !collapsed">
        <span v-if="entry.models.length">{{ entry.models[0] }}<template v-if="entry.models.length > 1"> +{{ entry.models.length - 1 }}</template></span>
        <span v-else data-empty>{{ t('admin.channels.form.noModels') }}</span>
        <!-- A folded card says what is wrong in it, as its tabs do once it is open. -->
        <span v-if="collapsed && fault" class="ag-view-tab-alert badge" :class="fault.tone === 'crit' ? 'badge-danger' : 'badge-warning'" :data-tone="fault.tone">{{ fault.text }}</span>
        <Icon name="chevronDown" size="md" aria-hidden="true" />
      </button>
    </h4>
    <ReferencePricePreview :entry="entry" :labels="Object.fromEntries(tokenPriceFields.map(field => [field.key, t(field.label)]))" @update="emit('update', $event)" />
    <button type="button" class="price-entry-tool" :title="t('common.remove')" :aria-label="t('common.remove')" @click="emit('remove')">
      <Icon name="trash" size="sm" aria-hidden="true" />
    </button>

    <div v-show="!collapsed" :id="`${fieldId}-body`" class="ag-sections price-entry-body">
      <ModelTagInput
        bare
        :models="entry.models"
        :platform="props.platform"
        :placeholder="t('admin.channels.form.modelsPlaceholder')"
        @update:models="onModelsUpdate($event)"
      />
      <ViewTabs v-model="tab" :id-base="`${fieldId}-price`" :tabs="tabs" :label="t('admin.channels.form.pricingEntry')" />

      <!-- Prices -->
      <div v-show="tab === 'price'" :id="`${fieldId}-price-panel-price`" class="price-entry-part" role="tabpanel" :aria-labelledby="`${fieldId}-price-tab-price`">
        <template v-if="entry.billing_mode === 'token'">
          <FieldBand :rooms="7">
            <FieldRoom v-for="field in tokenPriceFields" :key="field.key" :label="t(field.label)" :hint="field.hint && t(field.hint)" :control-id="`${fieldId}-${field.key}`">
              <CurrencyInput :id="`${fieldId}-${field.key}`" :model-value="entry[field.key]" type="number" step="any" min="0" class="input" :placeholder="t('admin.channels.form.pricePlaceholder')" @update:model-value="emitField(field.key, String($event))" />
            </FieldRoom>
          </FieldBand>
          <FieldBand v-if="enableTierMultipliers" :rooms="tierMultiplierFields.length">
            <FieldRoom v-for="field in tierMultiplierFields" :key="field.key" :label="t(field.label)" :control-id="`${fieldId}-${field.key}`">
              <input :id="`${fieldId}-${field.key}`" :value="entry[field.key]" type="number" step="any" min="0.000001" class="input" :placeholder="t('admin.channels.form.multiplierPlaceholder')" @input="emitField(field.key, ($event.target as HTMLInputElement).value)" />
            </FieldRoom>
          </FieldBand>
        </template>
        <!-- Per request, image and video: one price, and tiers that replace it -->
        <template v-else>
          <FieldBand :rooms="1">
            <FieldRoom :label="t('admin.channels.form.basePrice')" :hint="t(basePriceHint)" :control-id="`${fieldId}-per-request-price`">
              <CurrencyInput :id="`${fieldId}-per-request-price`" :model-value="entry.per_request_price" type="number" step="any" min="0" class="input" :placeholder="t('admin.channels.form.pricePlaceholder')" @update:model-value="emitField('per_request_price', String($event))" />
            </FieldRoom>
          </FieldBand>
          <IntervalRow v-for="(iv, idx) in entry.intervals || []" :key="idx" :interval="iv" :index="idx + 1" :mode="entry.billing_mode" @update="updateInterval(idx, $event)" @remove="removeInterval(idx)" />
          <div class="ag-floor">
            <button type="button" class="btn btn-secondary" @click="entry.billing_mode === 'per_request' ? addInterval() : addMediaTier()">
              <Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addTier') }}
            </button>
          </div>
        </template>
      </div>

      <!-- Context ranges; the group's long-context switch decides whether they apply. -->
      <div v-if="hasIntervals" v-show="tab === 'intervals'" :id="`${fieldId}-price-panel-intervals`" class="price-entry-part" role="tabpanel" :aria-labelledby="`${fieldId}-price-tab-intervals`">
        <IntervalRow
          v-for="(iv, idx) in entry.intervals || []"
          :key="idx"
          :interval="iv"
          :index="idx + 1"
          :platform="props.platform"
          :mode="entry.billing_mode"
          :enable-multipliers="enableTierMultipliers"
          @update="updateInterval(idx, $event)"
          @remove="removeInterval(idx)"
        />
        <div class="ag-floor">
          <button type="button" class="btn btn-secondary" @click="addInterval"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.channels.form.addInterval') }}</button>
        </div>
      </div>

      <div v-if="hasTimePricing" v-show="tab === 'time'" :id="`${fieldId}-price-panel-time`" class="price-entry-part" role="tabpanel" :aria-labelledby="`${fieldId}-price-tab-time`">
        <TimePricingSection :model-value="entry.time_pricing" @update:model-value="emit('update', { ...entry, time_pricing: $event })" />
      </div>

      <div v-show="tab === 'effort'" :id="`${fieldId}-price-panel-effort`" class="price-entry-part" role="tabpanel" :aria-labelledby="`${fieldId}-price-tab-effort`" data-testid="reasoning-effort-multipliers">
        <div class="price-entry-effort">
          <FieldBand :rooms="REASONING_EFFORT_LEVELS.length">
            <FieldRoom v-for="effort in REASONING_EFFORT_LEVELS" :key="effort" :label="effort" :control-id="`${fieldId}-effort-${effort}`">
              <input
                :id="`${fieldId}-effort-${effort}`"
                :value="entry.reasoning_effort_multipliers?.[effort]"
                :aria-label="t('admin.channels.form.reasoningEffortMultiplierLabel', { effort })"
                :aria-invalid="!isValidPositiveMultiplier(entry.reasoning_effort_multipliers?.[effort])"
                :data-reasoning-effort="effort"
                type="number"
                step="any"
                min="0"
                class="input"
                :placeholder="t('admin.channels.form.reasoningEffortMultiplierDefault')"
                @input="updateReasoningEffortMultiplier(effort, ($event.target as HTMLInputElement).value)"
              />
            </FieldRoom>
          </FieldBand>
          <p class="input-hint">{{ t('admin.channels.form.reasoningEffortMultipliersHint') }}</p>
        </div>
        <p v-if="reasoningEffortMultiplierError" role="alert" class="price-entry-error">{{ reasoningEffortMultiplierError }}</p>
        <div v-if="effortCount" class="ag-floor">
          <button type="button" class="btn btn-secondary" @click="emit('update', { ...entry, reasoning_effort_multipliers: null })">{{ t('admin.channels.form.clearReasoningEffortMultipliers') }}</button>
        </div>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import CurrencyInput from '@/components/common/CurrencyInput.vue'

import { useId, ref, computed, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import FieldBand from './FieldBand.vue'
import FieldRoom from './FieldRoom.vue'
import IntervalRow from './IntervalRow.vue'
import ModelTagInput from './ModelTagInput.vue'
import TimePricingSection from './TimePricingSection.vue'
import type { PricingFormEntry, IntervalFormEntry } from './types'
import ReferencePricePreview from '@/features/pricing-controls/ReferencePricePreview.vue'
import { perTokenToMTok, isValidPositiveMultiplier, validateReasoningEffortMultipliers } from './types'
import { REASONING_EFFORT_LEVELS, type ReasoningEffortLevel } from '@/constants/channel'
import type { BillingMode } from '@/api/admin/channels'
import channelsAPI from '@/api/admin/channels'

const fieldId = useId()

const { t } = useI18n()

const props = withDefaults(defineProps<{
  entry: PricingFormEntry
  platform?: string
  hideTokenIntervals?: boolean
  enableTimePricing?: boolean
  enableTierMultipliers?: boolean
}>(), {
  hideTokenIntervals: false,
  enableTimePricing: false,
  enableTierMultipliers: false,
})

const emit = defineEmits<{
  update: [entry: PricingFormEntry]
  remove: []
}>()

// Collapse state: entries with existing models default to collapsed
const collapsed = ref(props.entry.models.length > 0)

const billingModeOptions = computed(() => [
  { value: 'token', label: t('admin.channels.billingMode.token') },
  { value: 'per_request', label: t('admin.channels.billingMode.perRequest') },
  { value: 'image', label: t('admin.channels.billingMode.image') },
  { value: 'video', label: t('admin.channels.billingMode.video') }
])

const reasoningEffortMultiplierError = computed(() =>
  validateReasoningEffortMultipliers(props.entry.reasoning_effort_multipliers, t)
)

type PriceField = 'input_price' | 'output_price' | 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price' | 'cache_read_price' | 'image_input_price' | 'image_output_price'
const tokenPriceFields = computed<{ key: PriceField; label: string; hint?: string }[]>(() => [
  { key: 'input_price', label: 'admin.channels.form.inputPrice' },
  { key: 'output_price', label: 'admin.channels.form.outputPrice' },
  { key: 'cache_write_price', label: props.platform === 'openai' ? 'admin.channels.form.cacheWrite30mPriceShort' : 'admin.channels.form.cacheWrite5mPriceShort' },
  props.platform === 'openai'
    ? { key: 'cache_write_12h_price', label: 'admin.channels.form.cacheWrite12hPriceShort', hint: 'admin.channels.form.cacheWrite12hHint' }
    : { key: 'cache_write_1h_price', label: 'admin.channels.form.cacheWrite1hPriceShort' },
  { key: 'cache_read_price', label: 'admin.channels.form.cacheReadPriceShort' },
  { key: 'image_input_price', label: 'admin.channels.form.imageInputPrice' },
  { key: 'image_output_price', label: 'admin.channels.form.imageTokenPrice' },
])
type TierMultiplierField = 'fast_multiplier' | 'flex_multiplier' | 'ultrafast_multiplier'
const tierMultiplierFields = computed<{ key: TierMultiplierField; label: string }[]>(() => [
  { key: 'fast_multiplier', label: 'admin.channels.form.fastMultiplier' },
  { key: 'flex_multiplier', label: 'admin.channels.form.flexMultiplier' },
  ...(props.platform === 'openai' ? [{ key: 'ultrafast_multiplier' as const, label: 'admin.channels.form.ultrafastMultiplier' }] : []),
])
const basePriceHint = computed(() => ({
  image: 'admin.channels.form.defaultImagePrice', video: 'admin.channels.form.defaultVideoPrice',
}[props.entry.billing_mode as string] ?? 'admin.channels.form.defaultPerRequestPrice'))

// The parts of a price. A part behind a tab says how much it holds, and that something in it is wrong.
type PricePart = 'price' | 'intervals' | 'time' | 'effort'
type PriceTab = { value: PricePart; label: string; count?: number; alert?: { tone: 'warn' | 'crit'; text: string } }
const tab = ref<PricePart>('price')
const hasIntervals = computed(() => props.entry.billing_mode === 'token' && !props.hideTokenIntervals)
const hasTimePricing = computed(() => props.entry.billing_mode === 'token' && props.enableTimePricing)
const effortCount = computed(() => Object.keys(props.entry.reasoning_effort_multipliers || {}).length)
const PRICE_VALUES = ['input_price', 'output_price', 'cache_write_price', 'cache_write_1h_price', 'cache_write_12h_price', 'cache_read_price', 'input_multiplier', 'output_multiplier', 'cache_write_multiplier', 'cache_read_multiplier', 'per_request_price'] as const
const unpriced = computed(() => (props.entry.intervals || []).some(interval => PRICE_VALUES.every(key => interval[key] == null || interval[key] === '')))
const tabs = computed(() => {
  const alert = unpriced.value ? { tone: 'warn' as const, text: t('admin.channels.form.noPriceYet') } : undefined
  const parts: PriceTab[] = [{ value: 'price', label: t(`admin.channels.form.priceTab.${props.entry.billing_mode}`), alert: hasIntervals.value ? undefined : alert }]
  if (hasIntervals.value) parts.push({ value: 'intervals', label: t('admin.channels.form.intervalsTab'), count: props.entry.intervals?.length, alert })
  if (hasTimePricing.value) parts.push({ value: 'time', label: t('admin.channels.form.timePricingTab'), count: props.entry.time_pricing.periods.length })
  parts.push({
    value: 'effort', label: t('admin.channels.form.reasoningEffortMultipliersTab'), count: effortCount.value,
    alert: reasoningEffortMultiplierError.value ? { tone: 'crit', text: t('admin.channels.form.invalidValue') } : undefined,
  })
  return parts
})
const fault = computed(() => tabs.value.find(part => part.alert)?.alert)
watch(tabs, parts => { if (!parts.some(part => part.value === tab.value)) tab.value = 'price' })

// The browser reports a wrong value only on a field it can show: open the card and the tab that hold it.
async function revealInvalid(event: Event) {
  const field = event.target as HTMLInputElement
  const panel = field.closest('[role="tabpanel"]')
  const part = tabs.value.find(item => panel?.id === `${fieldId}-price-panel-${item.value}`)
  if (!collapsed.value && (!part || part.value === tab.value)) return
  collapsed.value = false
  if (part) tab.value = part.value
  await nextTick()
  field.reportValidity()
}

function updateReasoningEffortMultiplier(effort: ReasoningEffortLevel, value: string) {
  const multipliers = { ...props.entry.reasoning_effort_multipliers }
  if (value === '') delete multipliers[effort]
  else multipliers[effort] = value
  emit('update', {
    ...props.entry,
    reasoning_effort_multipliers: Object.keys(multipliers).length ? multipliers : null,
  })
}

function emitField(field: keyof PricingFormEntry, value: string) {
  emit('update', { ...props.entry, [field]: value === '' ? null : value })
}

function addInterval() {
  const intervals = [...(props.entry.intervals || [])]
  intervals.push({
    min_tokens: 0, max_tokens: null, tier_label: '',
    input_price: null, output_price: null, cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null, per_request_price: null,
    input_multiplier: null, output_multiplier: null,
    cache_write_multiplier: null, cache_read_multiplier: null,
    sort_order: intervals.length
  })
  emit('update', { ...props.entry, intervals })
}

function addMediaTier() {
  const intervals = [...(props.entry.intervals || [])]
  const labels = props.entry.billing_mode === 'video'
    ? ['480p', '720p', '1080p']
    : ['1K', '2K', '4K', '8K', 'HD']
  intervals.push({
    min_tokens: 0, max_tokens: null, tier_label: labels[intervals.length] || '',
    input_price: null, output_price: null, cache_write_price: null,
    cache_write_1h_price: null,
    cache_write_12h_price: null,
    cache_read_price: null, per_request_price: null,
    input_multiplier: null, output_multiplier: null,
    cache_write_multiplier: null, cache_read_multiplier: null,
    sort_order: intervals.length
  })
  emit('update', { ...props.entry, intervals })
}

function updateInterval(idx: number, updated: IntervalFormEntry) {
  const intervals = [...(props.entry.intervals || [])]
  intervals[idx] = updated
  emit('update', { ...props.entry, intervals })
}

function removeInterval(idx: number) {
  const intervals = [...(props.entry.intervals || [])]
  intervals.splice(idx, 1)
  emit('update', { ...props.entry, intervals })
}

async function onModelsUpdate(newModels: string[]) {
  const oldModels = props.entry.models
  emit('update', { ...props.entry, models: newModels })

  // 仅在「空条目首次加入单个模型」时自动填充默认价：
  // 条目已有模型时（即使价格留空、按各模型的官方默认价回退）追加模型不应改写整条价格，
  // 一次加入多个模型也不应把第一个模型的价格套用到整条，否则条目内所有模型都会被静默改价。
  const addedModels = newModels.filter(m => !oldModels.includes(m))
  if (oldModels.length !== 0 || addedModels.length !== 1) return

  // 检查是否所有价格字段都为空
  const e = props.entry
  const hasPrice = e.input_price != null || e.output_price != null ||
                   e.cache_write_price != null || e.cache_write_1h_price != null || e.cache_write_12h_price != null || e.cache_read_price != null
  if (hasPrice) return

  // 查询第一个新增模型的默认价格
  try {
    const result = await channelsAPI.getModelDefaultPricing(addedModels[0])
    if (result.found) {
      emit('update', {
        ...props.entry,
        models: newModels,
        input_price: perTokenToMTok(result.input_price ?? null),
        output_price: perTokenToMTok(result.output_price ?? null),
        cache_write_price: perTokenToMTok(result.cache_write_price ?? null),
        cache_write_1h_price: perTokenToMTok(result.cache_write_1h_price ?? null),
        cache_write_12h_price: perTokenToMTok(result.cache_write_12h_price ?? null),
        cache_read_price: perTokenToMTok(result.cache_read_price ?? null),
        image_input_price: perTokenToMTok(result.image_input_price ?? null),
        image_output_price: perTokenToMTok(result.image_output_price ?? null),
        reasoning_effort_multipliers: props.entry.reasoning_effort_multipliers ?? result.reasoning_effort_multipliers ?? null,
      })
    }
  } catch {
    // 查询失败不影响用户操作
  }
}
</script>

<style scoped>
.price-entry { --ag-quarter: calc((100% - 3px) / 4); --ag-eighth: calc((var(--ag-quarter) - 1px) / 2); display: grid; grid-template-columns: var(--ag-quarter) minmax(0, 1fr) var(--ag-eighth) var(--ag-eighth); grid-auto-rows: minmax(var(--ag-band), auto); gap: 1px; min-width: 0; }
:root body .price-entry:not(#ag), :root body .price-entry-part:not(#ag) { background: var(--ag-wall); }
.price-entry-mode { background: var(--ag-paper); }
:root body .price-entry-name:not(#ag) { min-width: 0; margin: 0; background: var(--ag-paper); }
:root body .price-entry-name > button:not(#ag) { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-08); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; text-align: center; }
.price-entry-name > button > span { min-width: 0; }
.price-entry-name > button > [data-empty] { font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent); }
.price-entry-name > button > svg { position: absolute; top: 50%; right: var(--ag-space-04); transform: translateY(-50%); }
.price-entry[data-open] > .price-entry-name svg { transform: translateY(-50%) rotate(180deg); }
.price-entry-tool, .price-entry :deep(.reference-button) { display: grid; place-items: center; min-height: var(--ag-band); background: var(--ag-paper); }
:root body .price-entry :is(.price-entry-name > button, .price-entry-tool):hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .price-entry :is(.price-entry-name > button, .price-entry-tool):focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
.price-entry-body { order: 2; grid-column: 1 / -1; min-width: 0; }
.price-entry-part { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-width: 0; }
.price-entry-effort { position: relative; }
:root body .price-entry-error:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: var(--ag-crit-ink) !important; }
/* A phone reads the name first, then the mode and the two tools as halves under it. */
@media (max-width: 767px) {
  .price-entry { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .price-entry-name { grid-row: 1; grid-column: 1 / -1; }
  .price-entry-mode { grid-column: span 2; }
  /* The hint of the efforts opens as a line of its own (ag-overlays.css §7): a room under the others. */
  .price-entry-effort > .input-hint { border-top: var(--ag-line) solid var(--ag-wall); }
  :root body .price-entry-effort:is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag):not(#ag) { padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper) !important; text-align: center; }
}
</style>
