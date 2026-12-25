<template>
  <span class="model-chip">
    <span
      ref="triggerEl"
      class="model-chip-name"
      tabindex="0"
      :aria-describedby="show ? popoverId : undefined"
      @mouseenter="onEnter"
      @mouseleave="onLeave"
      @focusin="onEnter"
      @click="onEnter"
      @focusout="onLeave"
    >{{ model.name }}<small v-if="model.served_model"> → {{ model.served_model }}</small><small v-if="showPlatform && effectivePlatform"> {{ platformLabel(effectivePlatform) }}</small></span>

    <!-- Teleport to body so the popover is not clipped by overflow-hidden ancestors. Fixed-position coords are computed from
         the trigger's bounding rect; re-measured on enter / scroll / resize. -->
    <Teleport :to="floatingLayer()">
      <div v-if="show" :id="popoverId" ref="popoverEl" role="tooltip" class="ag-help-tooltip model-chip-panel" :style="popoverStyle">
        <p v-if="!model.pricing">{{ model.pricing_hidden ? t('catalog.unpublished') : noPricingLabel }}</p>
        <template v-else>
          <!-- These are the channel's prices, not yet what this account pays. -->
          <p>{{ t('catalog.beforeRate') }}</p>
          <!-- What it is billed by (and whose model it is, where the group holds several providers'), and the unit of every price below. -->
          <div class="model-chip-head"><span>{{ billingModeLabel }}<template v-if="ownPlatform"> · {{ ownPlatform }}</template></span><span v-if="isToken">{{ t(prefixKey('unitPerMillion')) }}</span><span v-else-if="!lines.length && tierUnit">{{ tierUnit }}</span></div>
          <dl v-if="lines.length">
            <PricingRow v-for="line in lines" :key="line.label" :label="line.label" :value="line.value" :unit="line.unit" :scale="line.scale" :extent="extent" :missing="noPricingLabel" />
          </dl>
          <template v-if="model.pricing.intervals && model.pricing.intervals.length > 0">
            <div v-if="lines.length" class="model-chip-head"><span>{{ t(prefixKey('intervals')) }}</span><span v-if="isToken">{{ t(prefixKey('inputPrice')) }} / {{ t(prefixKey('outputPrice')) }}</span><span v-else-if="tierUnit">{{ tierUnit }}</span></div>
            <dl>
              <div v-for="(iv, idx) in model.pricing.intervals" :key="idx" class="model-chip-tier">
                <dt>{{ iv.tier_label || contextTier(iv.min_tokens, iv.max_tokens) }}</dt>
                <dd>{{ formatInterval(iv, model.pricing) }}</dd>
              </div>
            </dl>
          </template>
        </template>
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import PricingRow from './PricingRow.vue'
import { contextTier, priceExtent } from '@/components/modelPlaza/priceFigure'
import { formatScaled, resolveIntervalPrices } from '@/utils/pricing'
import {
  BILLING_MODE_TOKEN,
  BILLING_MODE_PER_REQUEST,
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO
} from '@/constants/channel'
// 复用 api/channels.ts 的用户侧最小形态 DTO。
// admin 侧 ChannelModelPricing 字段更多，但结构上是用户 DTO 的超集，admin 视图传入可直接通过结构化子类型检查。
import type { UserPricingInterval, UserSupportedModel, UserSupportedModelPricing } from '@/api/channels'
import { platformLabel } from '@/utils/platformColors'

const props = withDefaults(
  defineProps<{
    model: UserSupportedModel
    /** i18n 前缀：管理端传 `admin.availableChannels.pricing`，用户端传 `availableChannels.pricing`。 */
    pricingKeyPrefix?: string
    noPricingLabel?: string
    showPlatform?: boolean
    /**
     * 当 model.platform 缺失（如 admin 聚合场景）时，用父行的平台作为兜底着色。
     * 仅用于视觉，不影响业务逻辑。
     */
    platformHint?: string
  }>(),
  {
    pricingKeyPrefix: 'availableChannels.pricing',
    noPricingLabel: '',
    showPlatform: true,
    platformHint: ''
  }
)

const effectivePlatform = computed<string>(() => props.model.platform || props.platformHint || '')

const { t } = useI18n()
const popoverId = useId()

/** 按 token 定价展示时的换算单位：每百万 token。 */
const perMillionScale = 1_000_000

function prefixKey(k: string): string {
  return `${props.pricingKeyPrefix}.${k}`
}

const billingModeLabel = computed(() => {
  const mode = props.model.pricing?.billing_mode
  switch (mode) {
    case BILLING_MODE_TOKEN:
      return t(prefixKey('billingModeToken'))
    case BILLING_MODE_PER_REQUEST:
      return t(prefixKey('billingModePerRequest'))
    case BILLING_MODE_IMAGE:
      return t(prefixKey('billingModeImage'))
    case BILLING_MODE_VIDEO:
      return t(prefixKey('billingModeVideo'))
    default:
      return '-'
  }
})

/** The rows of the panel: what each price is for, in the order people read a bill. A price nobody set for a rarer kind
 *  (an hour's cache, images) is left out rather than shown as missing. */
interface PriceLine { label: string; value: number | null; unit: string; scale: number }
const lines = computed<PriceLine[]>(() => {
  const pricing = props.model.pricing
  if (!pricing) return []
  const token = (key: string, value: number | null | undefined): PriceLine => ({ label: t(prefixKey(key)), value: value ?? null, unit: '', scale: perMillionScale })
  if (pricing.billing_mode === BILLING_MODE_TOKEN) {
    return [
      token('inputPrice', pricing.input_price),
      token('outputPrice', pricing.output_price),
      token('cacheReadPrice', pricing.cache_read_price),
      token('cacheWrite5mPrice', pricing.cache_write_price),
      ...(pricing.cache_write_1h_price != null ? [token('cacheWrite1hPrice', pricing.cache_write_1h_price)] : []),
      ...(pricing.cache_write_12h_price != null ? [token('cacheWrite12hPrice', pricing.cache_write_12h_price)] : []),
      ...(pricing.image_input_price != null && pricing.image_input_price > 0 ? [token('imageInputPrice', pricing.image_input_price)] : []),
      ...(pricing.image_output_price != null && pricing.image_output_price > 0 ? [token('imageOutputPrice', pricing.image_output_price)] : []),
    ]
  }
  const single = (key: string, value: number, unit: string): PriceLine[] => [{ label: t(prefixKey(key)), value, unit: t(prefixKey(unit)), scale: 1 }]
  if (pricing.billing_mode === BILLING_MODE_PER_REQUEST && pricing.per_request_price != null) return single('perRequestPrice', pricing.per_request_price, 'unitPerRequest')
  if (pricing.billing_mode === BILLING_MODE_IMAGE && pricing.image_output_price != null) return single('imageOutputPrice', pricing.image_output_price, 'unitPerRequest')
  if (pricing.billing_mode === BILLING_MODE_VIDEO && pricing.per_request_price != null) return single('videoPrice', pricing.per_request_price, 'unitPerSecond')
  return []
})
const extent = computed(() => priceExtent(lines.value.filter((line) => line.value != null).map((line) => formatScaled(line.value, line.scale))))
const isToken = computed(() => props.model.pricing?.billing_mode === BILLING_MODE_TOKEN)
/** What a tier's single price is per; the seconds of a video stand beside each of them. */
const tierUnit = computed(() => props.model.pricing?.billing_mode === BILLING_MODE_IMAGE ? t('modelPlaza.table.perUnitImage')
  : props.model.pricing?.billing_mode === BILLING_MODE_PER_REQUEST ? t(prefixKey('unitPerRequest')) : '')
/** The provider, where the list under a group of several does not say it. */
const ownPlatform = computed(() => props.model.platform && props.platformHint && props.model.platform !== props.platformHint ? platformLabel(props.model.platform) : '')

/** A price, or the dash the rows above use where there is none. */
const shown = (value: number | null, scale: number) => formatScaled(value, scale).replace(/^-$/, '—')
function formatInterval(iv: UserPricingInterval, pricing: UserSupportedModelPricing): string {
  if (pricing.billing_mode === BILLING_MODE_VIDEO) {
    return `${shown(iv.per_request_price, 1)} ${t(prefixKey('unitPerSecond'))}`
  }
  if (pricing.billing_mode === BILLING_MODE_PER_REQUEST || pricing.billing_mode === BILLING_MODE_IMAGE) {
    return shown(iv.per_request_price, 1)
  }
  const resolved = resolveIntervalPrices(iv, pricing)
  const input = shown(resolved.input_price, perMillionScale)
  const output = shown(resolved.output_price, perMillionScale)
  return `${input} / ${output}`
}

// ── Popover positioning ─────────────────────────────────────────────
// Teleport-to-body + fixed positioning avoids being clipped by
// overflow-hidden ancestors (the parent table card). We re-measure on
// hover enter, scroll, and resize. Pinning to the trigger's top-center
// with a flip when the viewport edge is near keeps it aligned without a
// full-blown positioning lib.
const show = ref(false)
const triggerEl = ref<HTMLElement | null>(null)
const popoverEl = ref<HTMLElement | null>(null)
const popoverStyle = ref<Record<string, string>>({ top: '0px', left: '0px' })

function updatePosition() {
  const trigger = triggerEl.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const margin = 8
  const popover = popoverEl.value
  const popWidth = popover?.offsetWidth ?? 320
  const popHeight = popover?.offsetHeight ?? 240
  const vw = window.innerWidth
  const vh = window.innerHeight

  let top = rect.bottom + margin
  // Flip upward if it would overflow below.
  if (top + popHeight > vh - margin) {
    top = Math.max(margin, rect.top - popHeight - margin)
  }

  let left = rect.left + rect.width / 2 - popWidth / 2
  if (left < margin) left = margin
  if (left + popWidth > vw - margin) left = vw - margin - popWidth

  popoverStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
  }
}

function onEnter() {
  show.value = true
  nextTick(() => {
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
  })
}

function onLeave() {
  show.value = false
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

onBeforeUnmount(() => {
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
})
</script>

<style scoped>
.model-chip { display: inline-block; max-width: 100%; }
/* A name is one word. The soft underline says that something hangs from it. */
:root body .model-chip-name:not(#ag) { display: inline-block; max-width: 100%; padding: var(--ag-space-03) 0; cursor: help; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; overflow-wrap: anywhere; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 32%, transparent); text-underline-offset: 4px; }
:root body .model-chip-name:is(:hover, :focus-visible):not(#ag) { text-decoration-color: currentColor; }
/* A finger needs 40px. */
@media (max-width: 767px) { :root body .model-chip-name:not(#ag) { padding-block: var(--ag-space-04); } }
.model-chip-name > small { font-weight: 400; }
:root body .model-chip-panel:not(#ag) { position: fixed; z-index: 99999; display: grid; gap: var(--ag-space-03); width: min(calc(var(--ag-size-2xl) * 4), calc(100vw - var(--ag-space-07))); padding: var(--ag-space-04) var(--ag-space-05); pointer-events: none; }
:root body .model-chip-panel > :is(p, dl):not(#ag) { margin: 0; }
.model-chip-panel > p { text-align: center; }
.model-chip-head, .model-chip-tier { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-space-05); }
:root body .model-chip-head:not(#ag) { padding-bottom: var(--ag-space-03); border-bottom: 1px solid color-mix(in srgb, currentColor 32%, transparent) !important; }
.model-chip-panel > dl + .model-chip-head { margin-top: var(--ag-space-02); }
.model-chip-tier > dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
