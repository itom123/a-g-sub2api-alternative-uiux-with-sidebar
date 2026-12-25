<template>
  <div ref="root" class="price-list" @keydown.esc="closeWrites($event)">
    <!-- Who on the left half, how much on the right: three equal price columns, each read down its decimal point. -->
    <table v-if="rows.length" :aria-label="t('catalog.paidPrices')" class="price-table" :class="reference ? 'pricing-with-reference' : 'pricing-paid-only'">
      <thead v-if="!reference">
        <tr>
          <th scope="col">{{ t('modelPlaza.table.model') }}</th>
          <template v-if="hasTokenRows">
            <th scope="col">{{ t('modelPlaza.table.input') }}</th>
            <th scope="col">{{ t('modelPlaza.table.output') }}</th>
            <th scope="col">{{ t('priceCompare.cacheRead') }}</th>
          </template>
          <th v-else scope="col" colspan="3" class="price-request">{{ t('modelPlaza.table.paidPrice') }}</th>
        </tr>
      </thead>
      <thead v-else>
        <tr>
          <th scope="col" rowspan="2">{{ t('modelPlaza.table.model') }}</th>
          <th scope="colgroup" colspan="3"><span class="price-family">{{ t('modelPlaza.table.paidPrice') }}</span></th>
          <th scope="colgroup" colspan="3"><span class="price-family">{{ t('modelPlaza.table.officialPrice') }}</span></th>
        </tr>
        <tr>
          <th scope="col">{{ t('modelPlaza.table.input') }}</th>
          <th scope="col">{{ t('modelPlaza.table.output') }}</th>
          <th scope="col">{{ t('priceCompare.cacheRead') }}</th>
          <th scope="col">{{ t('modelPlaza.table.input') }}</th>
          <th scope="col">{{ t('modelPlaza.table.output') }}</th>
          <th scope="col">{{ t('priceCompare.cacheRead') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="{ model: m, period, key } in rows" :key="key">
          <!-- 模型名,第二行是影响价格的条件:时段、平台、计费方式、阶梯口径、思考等级倍率 -->
          <td>
            <div class="price-model">
              <!-- The mark comes before the letters, or a full line would break between the last one and the mark's space. -->
              <span class="ag-model-id" :title="m.name"><button
                type="button"
                class="ag-row-action"
                :title="t('modelPlaza.table.copyModelId', { model: m.name })"
                :aria-label="t('modelPlaza.table.copyModelId', { model: m.name })"
                @click="copyModel(m.name)"
              ><Icon :name="copied === m.name ? 'check' : 'clipboard'" size="sm" aria-hidden="true" /></button>{{ m.name }}</span>
            </div>
            <!-- The group sends this name to another model: that one answers, and its price is the one charged. -->
            <div v-if="m.served_model" class="price-notes"><span class="price-served">→ {{ m.served_model }}</span></div>
            <div v-if="hasNotes(m, period)" class="price-notes">
              <span v-if="period" :title="timePricingRowHint(m)"><template v-if="m.time_pricing?.weekdays_only">{{ t('modelPlaza.table.timePricingWeekdays') }}{{ ' ' }}</template>{{ formatTimeWindow(period) }}</span>
              <!-- 本行倍率与分组标题所示不同时才写出:时段倍率、图片 / 视频独立倍率 -->
              <span v-if="period" class="price-rate" :title="t('modelPlaza.table.timePricingRateHint', { rate: effectiveRate, multiplier: period.multiplier })">{{ periodRate(period) }}×</span>
              <span v-else-if="usesIndependentMediaRate(m)" class="price-rate" :title="t('modelPlaza.table.rate')">{{ requestRate(m) }}×</span>
              <span v-if="platform && m.platform !== platform">{{ platformLabel(m.platform) }}</span>
              <span v-if="billingMode(m) !== BILLING_MODE_TOKEN">{{ billingModeLabel(m) }}</span>
              <span v-if="m.long_context_basis === 'marginal'" :title="t('modelPlaza.table.tierHintMarginal')">{{ t('modelPlaza.table.marginalBadge') }}</span>
              <span
                v-for="([effort, multiplier], index) in reasoningEffortMultipliers(m)"
                :key="effort"
                :title="t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier })"
                :data-reasoning-effort="effort"
              ><template v-if="!index">{{ t('modelPlaza.table.reasoningLead') }}{{ ' ' }}</template>{{ t('modelPlaza.table.reasoningMultiplierBadge', { effort, multiplier }) }}</span>
            </div>
          </td>

          <!-- token 计费:输入 / 输出 / 缓存读取;有阶梯时每档一行,档位标签只挂在输入列 -->
          <template v-if="billingMode(m) === BILLING_MODE_TOKEN">
            <td :data-label="t('catalog.paidInput')" :data-head="t('modelPlaza.table.input')">
              <template v-if="tokenIntervals(m).length">
                <div v-for="(iv, idx) in tokenIntervals(m)" :key="idx" class="price-tier leading-5"><span class="price-tier-name" :title="tierHint(m)">{{ tierLabel(iv) }}</span>{{ ' ' }}<PriceFigure :value="paidPerMillion(iv.input_price, period)" :extent="extents.input" :missing="missing" /></div>
              </template>
              <PriceFigure v-else :value="paidPerMillion(m.pricing?.input_price, period)" :extent="extents.input" :missing="missing" />
            </td>
            <td :data-label="t('catalog.paidOutput')" :data-head="t('modelPlaza.table.output')">
              <template v-if="tokenIntervals(m).length">
                <div v-for="(iv, idx) in tokenIntervals(m)" :key="idx" class="price-tier leading-5" :title="tierHint(m)"><PriceFigure :value="paidPerMillion(iv.output_price, period)" :extent="extents.output" :missing="missing" /></div>
              </template>
              <PriceFigure v-else :value="paidPerMillion(m.pricing?.output_price, period)" :extent="extents.output" :missing="missing" />
            </td>
            <td data-cache="paid" :data-label="t('catalog.paidCache')" :data-head="t('priceCompare.cacheRead')">
              <CachePrice :reads="paidReads(m, period)" :extent="extents.read" :writes="paidWrites(m, period)" :hint="tierHint(m)" :missing="missing" />
            </td>
          </template>

          <!-- 按次 / 按图片计费:三列合并,阶梯价或单一按次价 -->
          <td v-else colspan="3" class="price-request" :data-label="t('catalog.paidUnit')">
            <template v-if="requestIntervals(m).length">
              <span v-for="(iv, idx) in requestIntervals(m)" :key="idx"><span class="price-tier-name">{{ tierLabel(iv) }}</span> <strong>{{ paidRequestPrice(m, iv.per_request_price) }}</strong> {{ perUnitSuffix(m) }}</span>
            </template>
            <span v-else-if="m.pricing?.per_request_price != null"><strong>{{ paidRequestPrice(m, m.pricing.per_request_price) }}</strong> {{ perUnitSuffix(m) }}</span>
            <PriceFigure v-else value="" :missing="missing" />
          </td>

          <!-- 官方价格(参考价,不乘倍率;官方有阶梯时每档一行) -->
          <td v-show="reference" class="price-official" :data-label="t('catalog.officialInput')" :data-head="t('catalog.officialInput')">
              <template v-if="officialIntervals(m).length">
                <div v-for="(iv, idx) in officialIntervals(m)" :key="idx" class="price-tier leading-5"><span class="price-tier-name" :data-same="sameTiers(m) || undefined" :title="t('modelPlaza.table.tierHint')">{{ tierLabel(iv) }}</span>{{ ' ' }}<PriceFigure :value="official(iv.input_price)" :extent="extents.officialInput" :missing="missing" /></div>
              </template>
              <PriceFigure v-else :value="official(m.official_pricing?.input_price)" :extent="extents.officialInput" :missing="missing" />
          </td>
          <td v-show="reference" class="price-official" :data-label="t('catalog.officialOutput')" :data-head="t('catalog.officialOutput')">
              <template v-if="officialIntervals(m).length">
                <div v-for="(iv, idx) in officialIntervals(m)" :key="idx" class="price-tier leading-5" :title="t('modelPlaza.table.tierHint')"><PriceFigure :value="official(iv.output_price)" :extent="extents.officialOutput" :missing="missing" /></div>
              </template>
              <PriceFigure v-else :value="official(m.official_pricing?.output_price)" :extent="extents.officialOutput" :missing="missing" />
          </td>
          <td v-show="reference" class="price-official" data-cache="official" :data-label="t('catalog.officialCache')" :data-head="t('catalog.officialCache')">
              <CachePrice :reads="officialReads(m)" :extent="extents.officialRead" :writes="officialWrites(m)" :hint="t('modelPlaza.table.tierHint')" :missing="missing" />
          </td>
        </tr>
      </tbody>
    </table>
    <ul v-if="hiddenModels.length" class="pricing-hidden-models"><li v-for="model in hiddenModels" :key="`${model.platform}:${model.name}`"><span class="ag-model-id" :title="model.name">{{ model.name }}</span><span>{{ t('catalog.unpublished') }}</span></li></ul>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </div>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import CachePrice from './CachePrice.vue'
import PriceFigure from './PriceFigure.vue'
import { contextTier, priceExtent, type WriteRow } from './priceFigure'
import { useActionDialog } from '@/composables/useActionDialog'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEventListener } from '@vueuse/core'
import { useClipboard } from '@/composables/useClipboard'
import { formatScaled, resolveIntervalPrices } from '@/utils/pricing'
import { currencyRate } from '@/utils/currency'
import { platformLabel } from '@/utils/platformColors'
import {
  BILLING_MODE_TOKEN,
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO,
  REASONING_EFFORT_LEVELS,
  type BillingMode
} from '@/constants/channel'
import type { PlazaCacheWritePrice, PlazaModel, PlazaTimePricingPeriod } from '@/api/modelPlaza'
import type { UserPricingInterval } from '@/api/channels'

function reasoningEffortMultipliers(model: PlazaModel): [string, number][] {
  const multipliers = model.pricing?.reasoning_effort_multipliers
  return REASONING_EFFORT_LEVELS.flatMap(effort => {
    const multiplier = multipliers?.[effort]
    return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier > 0
      ? [[effort, multiplier] as [string, number]]
      : []
  })
}

const props = defineProps<{
  models: PlazaModel[]
  /** 分组平台;模型平台与之不同时在模型名下标明。 */
  platform?: string
  groupId?: number
  /** 分组默认倍率。 */
  rateMultiplier: number
  /** 用户专属倍率;与默认不同,实付价按此计算并划线展示原倍率。 */
  userRateMultiplier?: number | null
  /** 生图独立倍率:true 时图片计费模型的实付倍率取 imageRateMultiplier,不取分组/专属倍率。 */
  imageRateIndependent?: boolean
  imageRateMultiplier?: number | null
  /** 视频独立倍率开启时，覆盖分组/用户专属倍率，与后端视频计费保持一致。 */
  videoRateIndependent?: boolean
  videoRateMultiplier?: number | null
  /**
   * 高峰窗口描述(含倍率与服务器时区标注),空串/缺省 = 分组未启用高峰。
   * 表格所有价格均为不含高峰因子的口径,该窗口仅用于分时时段行的 tooltip 披露:
   * 与高峰重叠的部分实付还会再乘高峰倍率。
   */
  peakWindow?: string
  peakRateMultiplier?: number | null
}>()

const { t } = useI18n()
const { pendingAction, requestText } = useActionDialog()
const hiddenModels = computed(() => props.models.filter(model => model.pricing_hidden))
const { copyToClipboard } = useClipboard()
const copied = ref('')
const root = ref<HTMLElement | null>(null)
/** The panel of writes closes like any other hint: a press elsewhere, or Escape, which gives focus back to its price. */
function closeWrites(event: Event) {
  for (const open of root.value?.querySelectorAll<HTMLDetailsElement>('.pricing-cache-details[open]') ?? []) {
    if (event.type === 'keydown') open.querySelector('summary')?.focus({ preventScroll: true })
    else if (open.contains(event.target as Node)) continue
    open.open = false
  }
}
useEventListener(document, 'click', closeWrites)
/** The official prices beside the paid ones. The section's title card holds the switch (PlazaGroupSection.vue). */
const reference = defineModel<boolean>('reference', { default: false })
async function copyModel(name: string) {
  if (await copyToClipboard(name)) {
    copied.value = name
  } else {
    copied.value = ''
    await requestText({
      title: t('catalog.copyModel'),
      message: t('catalog.copyManually'),
      confirmText: t('common.close')
    }, { type: 'text', label: t('catalog.modelId'), initial: name, readOnly: true })
  }
}

const PER_MILLION = 1_000_000
type Shown = (value: number | null | undefined) => string
type WritePrices = Pick<UserPricingInterval, 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price'>

/**
 * 展示顺序:
 * 1. token 计费的排在前,按图/按次计费的沉到末尾——它们的官方 token 价与实付的按张/按次价不同量纲,混排无意义;
 * 2. 组内按官方输出价从高到低,无官方价的排最后;
 * 3. 同价按名称降序(新版本号在前,如 gpt-5.6 先于 gpt-5.5)。
 */
const sortedModels = computed(() => {
  return [...props.models].sort((a, b) => {
    const ta = billingMode(a) === BILLING_MODE_TOKEN
    const tb = billingMode(b) === BILLING_MODE_TOKEN
    if (ta !== tb) return ta ? -1 : 1
    const pa = a.official_pricing?.output_price ?? null
    const pb = b.official_pricing?.output_price ?? null
    if (pa != null && pb != null && pa !== pb) return pb - pa
    if (pa != null && pb == null) return -1
    if (pa == null && pb != null) return 1
    return b.name.localeCompare(a.name)
  })
})

const effectiveRate = computed(() => props.userRateMultiplier ?? props.rateMultiplier)
const hasTokenRows = computed(() => rows.value.some(({ model }) => billingMode(model) === BILLING_MODE_TOKEN))
/** The official tiers have the names of the paid ones beside them, so they are not written twice. */
const sameTiers = (m: PlazaModel) => {
  const paid = tokenIntervals(m).map(tierLabel)
  return paid.length > 0 && paid.join() === officialIntervals(m).map(tierLabel).join()
}
function billingMode(m: PlazaModel): BillingMode {
  return (m.pricing?.billing_mode || BILLING_MODE_TOKEN) as BillingMode
}

function billingModeLabel(m: PlazaModel): string {
  const mode = billingMode(m)
  if (mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perSecond')
  return mode === BILLING_MODE_IMAGE ? t('modelPlaza.table.perImage') : t('modelPlaza.table.perRequest')
}

/** 价格统一保底 2 位小数,更长的有效小数原样保留。 */
const MIN_DECIMALS = 2

/** 表格行:每个模型一行标准价;配置了分时倍率的模型再按时段各加一行。 */
interface PlazaRow {
  model: PlazaModel
  period: PlazaTimePricingPeriod | null
  key: string
}

const rows = computed<PlazaRow[]>(() =>
  sortedModels.value.filter(m => !m.pricing_hidden).flatMap((m) => {
    const base: PlazaRow = { model: m, period: null, key: `${m.platform}:${m.name}` }
    const periodRows = timePeriods(m).map<PlazaRow>((p, idx) => ({
      model: m,
      period: p,
      key: `${m.platform}:${m.name}:${idx}`
    }))
    return [base, ...periodRows]
  })
)

/** 时段行的生效倍率 = 生效倍率 × 时段倍率(去掉浮点噪声)。 */
function periodRate(period: PlazaTimePricingPeriod): number {
  return Math.round(effectiveRate.value * period.multiplier * 1000) / 1000
}

/** What a dash means: nobody set a price, or there is a price and no exchange rate to show it in. */
const missing = computed(() => currencyRate.value ? t('catalog.noPrice') : t('catalog.loadingFx'))

/** A price as text, or nothing when there is none (or no exchange rate to show it in). */
function priced(value: number | null | undefined, scale: number): string {
  return value == null ? '' : formatScaled(value, scale, MIN_DECIMALS).replace(/^-$/, '')
}

/** 实付价 = 渠道单价 × 生效倍率(时段行再乘时段倍率),按 $/1M token 展示。 */
function paidPerMillion(value: number | null | undefined, period: PlazaTimePricingPeriod | null = null): string {
  return value == null ? '' : priced(value * (period ? periodRate(period) : effectiveRate.value), PER_MILLION)
}

/** 图片和视频分别使用对应的独立倍率开关。 */
function usesIndependentMediaRate(m: PlazaModel): boolean {
  return (billingMode(m) === BILLING_MODE_IMAGE && props.imageRateIndependent === true) ||
    (billingMode(m) === BILLING_MODE_VIDEO && props.videoRateIndependent === true)
}

/** 非 token 行的生效倍率，图片和视频可分别覆盖通用倍率。 */
function requestRate(m: PlazaModel): number {
  if (billingMode(m) === BILLING_MODE_VIDEO && props.videoRateIndependent === true) {
    return Math.max(0, props.videoRateMultiplier ?? 1)
  }
  return billingMode(m) === BILLING_MODE_IMAGE && props.imageRateIndependent === true
    ? (props.imageRateMultiplier ?? 1)
    : effectiveRate.value
}

/** 非 token 单价乘该行生效倍率，不换算为每百万 token。 */
function paidRequestPrice(m: PlazaModel, value: number | null | undefined): string {
  return value == null ? t('catalog.noPrice') : priced(value * requestRate(m), 1) || '—'
}

/** 官方参考价不乘倍率。 */
function official(value: number | null | undefined): string {
  return priced(value, PER_MILLION)
}

/** 非 token 计费的单位后缀:按图片 → “/ 张”,按次 → “/ 次”,视频 → “/ 秒”(后端按 条数 × 时长 计费,与模型提示一致)。 */
function perUnitSuffix(m: PlazaModel): string {
  const mode = billingMode(m)
  if (mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perUnitSecond')
  return mode === BILLING_MODE_IMAGE ? t('modelPlaza.table.perUnitImage') : t('modelPlaza.table.perUnitRequest')
}

/** The second line under a name is drawn only when something about the model changes its price. */
function hasNotes(m: PlazaModel, period: PlazaTimePricingPeriod | null): boolean {
  return Boolean(period) || Boolean(props.platform && m.platform !== props.platform) || billingMode(m) !== BILLING_MODE_TOKEN ||
    m.long_context_basis === 'marginal' || reasoningEffortMultipliers(m).length > 0
}

/** 分时倍率时段(后端只给出倍率 ≠ 1 的时段,已升序)。 */
function timePeriods(m: PlazaModel): PlazaTimePricingPeriod[] {
  return m.time_pricing?.periods ?? []
}

/**
 * 时段行 tooltip:仅工作日生效的配置换用带周末回落说明的文案;
 * 分组启用高峰倍率时追加披露——本行价格不含高峰因子,与高峰窗口重叠的部分实付再乘高峰倍率。
 */
function timePricingRowHint(m: PlazaModel): string {
  const key = m.time_pricing?.weekdays_only
    ? 'modelPlaza.table.timePricingRowHintWeekdays'
    : 'modelPlaza.table.timePricingRowHint'
  let hint = t(key, { timezone: m.time_pricing?.timezone })
  if (props.peakWindow) {
    hint += t('modelPlaza.table.timePricingRowHintPeak', {
      window: props.peakWindow,
      multiplier: props.peakRateMultiplier ?? 1
    })
  }
  return hint
}

/** “00:30–08:30”;整分钟的 HH:mm:ss 省略秒。 */
function formatTimeWindow(p: PlazaTimePricingPeriod): string {
  const clock = (v: string) => v.replace(/^(\d{2}:\d{2}):00$/, '$1')
  return `${clock(p.start_time)}–${clock(p.end_time)}`
}

/** 上下文档位按下限升序展示(后端已升序,此处兜底)。 */
function sortByContext(intervals: UserPricingInterval[]): UserPricingInterval[] {
  return [...intervals].sort((a, b) => a.min_tokens - b.min_tokens)
}

/** Where only longer contexts have a price of their own, the shorter ones are billed at the basic price: that tier is shown too. */
function fromZero(tiers: UserPricingInterval[], base: PlazaModel['pricing'] | PlazaModel['official_pricing']): UserPricingInterval[] {
  if (!base || !tiers.length || tiers[0].min_tokens <= 0) return tiers
  const { input_price, output_price, cache_write_price, cache_write_1h_price, cache_write_12h_price, cache_read_price } = base
  return [{ min_tokens: 0, max_tokens: tiers[0].min_tokens, input_price, output_price, cache_write_price, cache_write_1h_price, cache_write_12h_price, cache_read_price, per_request_price: null }, ...tiers]
}

/** token 模式的阶梯定价(内联进输入/输出/缓存列)。 */
function tokenIntervals(m: PlazaModel): UserPricingInterval[] {
  return fromZero(sortByContext(m.pricing?.intervals ?? []).map(iv => resolveIntervalPrices(iv, m.pricing!)), m.pricing)
}

/** Match the comparison's context-zero tier, including explicit zero multipliers. */
function basicCacheRead(pricing: PlazaModel['pricing'] | PlazaModel['official_pricing']): number | null {
  if (!pricing) return null
  const base = sortByContext(pricing.intervals ?? []).find(interval => interval.min_tokens === 0)
  return (base ? resolveIntervalPrices(base, pricing).cache_read_price : pricing.cache_read_price) ?? null
}

/** 官方阶梯(后端按目录规则合成,不受分组开关影响)。 */
function officialIntervals(m: PlazaModel): UserPricingInterval[] {
  return fromZero(sortByContext(m.official_pricing?.intervals ?? []), m.official_pricing)
}

/** 任一档带缓存价才按档渲染缓存列;否则沿用平价的写入/读取两行。 */
function hasTierCachePricing(intervals: UserPricingInterval[]): boolean {
  return intervals.some((iv) =>
    iv.cache_write_price != null || iv.cache_write_1h_price != null || iv.cache_write_12h_price != null || iv.cache_read_price != null ||
    iv.cache_write_multiplier != null || iv.cache_read_multiplier != null
  )
}

/** 档位说明:整单按档计价,或(平台旧规则)仅超出部分按档计价。 */
function tierHint(m: PlazaModel): string {
  return m.long_context_basis === 'marginal'
    ? t('modelPlaza.table.tierHintMarginal')
    : t('modelPlaza.table.tierHint')
}


/** 按次/按图模式的阶梯定价(仅保留配了按次价的档位)。 */
function requestIntervals(m: PlazaModel): UserPricingInterval[] {
  return (m.pricing?.intervals ?? []).filter((iv) => iv.per_request_price != null)
}

/**
 * 档位标签:优先后端/管理员给出的 tier_label,否则按区间生成统一形态——
 * 有上限为「≤上限」,末档为「>下限」;档位升序排列,相邻的 ≤100K / ≤200K 即表示 (100K,200K]。
 */
function tierLabel(iv: UserPricingInterval): string {
  return iv.tier_label || contextTier(iv.min_tokens, iv.max_tokens)
}

function cacheTierLabel(tier: PlazaCacheWritePrice): string {
  return contextTier(tier.min_tokens, tier.max_tokens)
}

/** What a cached token costs to read, tier by tier as in the input column. The first tier is the comparison's basic price. */
function cacheReads(pricing: PlazaModel['pricing'] | PlazaModel['official_pricing'], tiers: UserPricingInterval[], shown: Shown): string[] {
  const basic = basicCacheRead(pricing)
  const reads = tiers.length ? tiers.map(tier => tier.min_tokens === 0 ? basic : tier.cache_read_price ?? null) : [basic]
  return reads.some(read => read != null) ? reads.map(shown) : ['']
}

/**
 * What it costs to write: a line for each context tier, or one line when the context changes nothing. The server lists the
 * 12-hour prices apart, by the same tiers; a price without tiers of its own holds in every tier of that list.
 */
function cacheWrites(pricing: PlazaModel['pricing'] | PlazaModel['official_pricing'], tiers: UserPricingInterval[], twelve: PlazaCacheWritePrice[], shown: Shown): WriteRow[] {
  const line = (tier: string, from: WritePrices | null | undefined, kept: number | null | undefined): WriteRow =>
    ({ tier, write: shown(from?.cache_write_price), write1h: shown(from?.cache_write_1h_price), write12h: shown(kept ?? from?.cache_write_12h_price) })
  if (hasTierCachePricing(tiers)) return [
    ...tiers.map(tier => line(tierLabel(tier), tier, twelve.find(kept => kept.min_tokens === tier.min_tokens)?.price)),
    ...twelve.filter(kept => !tiers.some(tier => tier.min_tokens === kept.min_tokens)).map(kept => line(cacheTierLabel(kept), null, kept.price)),
  ]
  return twelve.length > 1 ? twelve.map(kept => line(cacheTierLabel(kept), pricing, kept.price)) : [line('', pricing, twelve[0]?.price)]
}

const paidReads = (m: PlazaModel, period: PlazaTimePricingPeriod | null) => cacheReads(m.pricing, tokenIntervals(m), value => paidPerMillion(value, period))
const paidWrites = (m: PlazaModel, period: PlazaTimePricingPeriod | null) => cacheWrites(m.pricing, tokenIntervals(m), m.cache_write_12h_prices ?? [], value => paidPerMillion(value, period))
const officialReads = (m: PlazaModel) => cacheReads(m.official_pricing, officialIntervals(m), official)
const officialWrites = (m: PlazaModel) => cacheWrites(m.official_pricing, officialIntervals(m), m.official_pricing?.cache_write_12h_prices ?? [], official)

/** The width of each price column on both sides of its decimal point, over every row and tier of the table. */
const extents = computed(() => {
  const all: Record<'input' | 'output' | 'read' | 'officialInput' | 'officialOutput' | 'officialRead', string[]> =
    { input: [], output: [], read: [], officialInput: [], officialOutput: [], officialRead: [] }
  for (const { model, period } of rows.value) {
    if (billingMode(model) === BILLING_MODE_TOKEN) {
      const tiers = tokenIntervals(model)
      for (const price of tiers.length ? tiers : [model.pricing]) {
        all.input.push(paidPerMillion(price?.input_price, period))
        all.output.push(paidPerMillion(price?.output_price, period))
      }
      all.read.push(...paidReads(model, period))
    }
    const tiers = officialIntervals(model)
    for (const price of tiers.length ? tiers : [model.official_pricing]) {
      all.officialInput.push(official(price?.input_price))
      all.officialOutput.push(official(price?.output_price))
    }
    all.officialRead.push(...officialReads(model))
  }
  return Object.fromEntries(Object.entries(all).map(([key, values]) => [key, priceExtent(values)])) as Record<keyof typeof all, ReturnType<typeof priceExtent>>
})
</script>

<style scoped>
.price-list { min-width: 0; container: price-list / inline-size; }
/* An open panel may reach over the section below. */
.price-list:has(.pricing-cache-details[open]) { position: relative; z-index: 1; }
:root body .price-table:not(#ag) { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; font-size: var(--ag-type-body); font-variant-numeric: tabular-nums; }
:root body .price-table :is(th, td):not(#ag) { box-sizing: border-box; height: var(--ag-row-list-tall); padding: var(--ag-space-02) var(--ag-space-03); border: 0 !important; background: transparent !important; font-weight: 600; line-height: var(--ag-lead-body); text-align: center; vertical-align: middle; }
/* The head of a list like any other (contract: tables): 48px, the second paper, the names in ink. */
:root body .price-table th:not(#ag) { height: var(--ag-band); font-size: var(--ag-type-body); font-weight: 600; color: var(--ag-ink) !important; }
/* The line is opaque: Safari paints a row's line twice, and a clear one came out darker than every other wall. */
:root body .price-table tr:not(#ag) { border: 0 !important; border-bottom: 1px solid var(--ag-wall) !important; background: transparent !important; }
:root body .price-table > thead > tr:not(#ag):not(#ag) { background: var(--ag-paper-2) !important; }
:root body .price-table > tbody > tr:last-child:not(#ag) { border-bottom: 0 !important; }
/* The whole row answers the pointer, as in every list. */
:root body .price-table > tbody > tr:hover:not(#ag):not(#ag) { background: var(--ag-hover) !important; }
/* First column flush left, last one flush right, the rest centred, on the quarter lines of the title card above. */
:root body .price-table > :is(thead > tr:first-child, tbody > tr) > :first-child:is(th, td):not(#ag), :root body .price-table > thead > tr:first-child > :first-child:not(#ag), :root body .price-table > tbody > tr > :first-child:not(#ag) { width: 25%; padding: 0 var(--ag-space-03) 0 var(--ag-space-06); text-align: left; }
:root body .pricing-paid-only > thead > tr > :last-child:not(.price-request):not(#ag), :root body .pricing-paid-only [data-cache='paid']:not(#ag) { padding-inline-end: var(--ag-space-06); text-align: right; }
:root body .price-table .price-official:not(#ag) { font-weight: 400; }
/* Two families of prices: each has its name over a rule as wide as its three columns, less a margin at both ends. */
:root body .pricing-with-reference > thead > tr:first-child:not(#ag) { border-bottom: 0 !important; }
.price-family { display: block; margin: 0 var(--ag-space-05) calc(var(--ag-space-03) * -1); padding-bottom: var(--ag-space-04); border-bottom: 1px solid var(--ag-wall) !important; }

/* With the reference beside them the prices need less room than the names. */
:root body .pricing-with-reference > :is(thead, tbody) > tr:first-child > :first-child:not(#ag):not(#ag) { width: 28%; }
/* A name may reach into the empty part of the price column beside it, as far as a tier's name leaves it free; a longer one
   takes a second line. It is never cut: people copy it. The mark that copies it hangs in the space the name keeps free at
   its end, so it follows the last word and never stands on a line alone. */
.price-model { --reach: calc(11cqi - var(--ag-size-xl) - var(--ag-space-04)); width: max-content; max-width: calc(100% + var(--reach)); line-height: var(--ag-lead-body); }
.pricing-with-reference .price-model { --reach: calc(-1 * var(--ag-space-04)); }
:root body .price-model > .ag-model-id:not(#ag) { --mark: var(--ag-control-sm); position: relative; display: inline; padding-inline-end: calc(var(--mark) / 2 + var(--ag-space-05)); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); white-space: normal; overflow-wrap: anywhere; }
:root body .price-model .ag-row-action:not(#ag):not(#ag) { position: absolute; right: 0; bottom: calc((1.32em - var(--mark)) / 2); width: var(--mark); height: var(--mark); margin: 0; font-size: var(--ag-type-body); }
/* Its ring lies inside, off the last letter and the line of conditions under the name. */
:root body .price-model .ag-row-action:focus-visible:not(#ag):not(#ag) { outline-offset: calc((var(--ag-size-sm) - var(--mark)) / 2 - 2 * var(--ag-focus)); }
@media (max-width: 767px) { :root body .price-model > .ag-model-id:not(#ag) { --mark: var(--ag-control); } }
.price-notes { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
/* The dot holds on to what stands before it: no line begins with one. */
.price-notes > span:not(:last-child)::after { content: '·'; margin-inline: var(--ag-space-03); }

/* A context tier's name hangs to the left of its price: the price itself keeps the column's axis. */
.price-tier { position: relative; width: fit-content; margin-inline: auto; }
:root body .price-tier-name:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.price-tier > .price-tier-name { position: absolute; right: calc(100% + var(--ag-space-03)); white-space: nowrap; }
.price-tier > .price-tier-name[data-same] { width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
:root body .pricing-paid-only .price-request:not(#ag) { padding-inline-end: var(--ag-space-06); text-align: right; }
.price-request > span { display: inline-block; font-weight: 400; }
.price-request > span + span { margin-inline-start: var(--ag-space-06); }
.price-request > span > strong { font-weight: 600; }

:root body .pricing-hidden-models:not(#ag) { display: grid; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--ag-wall) !important; }
.price-list > .pricing-hidden-models:first-child { border-top: 0; }
:root body .pricing-hidden-models > li:not(#ag) { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .pricing-hidden-models > li:hover:not(#ag) { background: var(--ag-hover); }
:root body .pricing-hidden-models > li > :first-child:not(#ag) { min-width: 0; overflow: hidden; font-size: var(--ag-type-body); text-overflow: ellipsis; white-space: nowrap; }
.pricing-hidden-models > li > :last-child { flex: none; }
.pricing-hidden-models > li + li { border-top: 1px solid var(--ag-wall); }

/* A phone, or half a page: each model is a room, its name on the first line, its prices under their names in thirds: the
   first at the left wall like the name, the second on the axis, the third at the right wall. */
@container price-list (max-width: 55.99rem) {
  :root body .price-table:not(#ag), :root body .price-table > tbody:not(#ag) { display: block; }
  :root body .price-table > thead:not(#ag) { display: table-header-group; position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .price-table > tbody > tr:not(#ag) { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ag-space-04) var(--ag-space-03); align-items: start; padding: var(--ag-space-05) var(--ag-space-06); }
  :root body .price-table > tbody > tr > td:not(#ag):not(#ag):not(#ag) { width: auto; height: auto; min-width: 0; padding: 0; border: 0 !important; text-align: center; }
  :root body .price-table > tbody > tr > td:first-child:not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1; text-align: left; }
  :root body .price-table > tbody > tr > td:is(:nth-child(2), :nth-child(5)):not(#ag):not(#ag):not(#ag) { --side: start; text-align: left; }
  :root body .price-table > tbody > tr > td:is(:nth-child(4), :nth-child(7)):not(#ag):not(#ag):not(#ag) { --side: end; text-align: right; }
  :root body .price-table > tbody > tr > td[colspan]:not(#ag):not(#ag):not(#ag) { grid-column: 1 / -1; }
  :root body .price-table > tbody > tr > td[colspan]:not(#ag)::before { content: none; }
  :root body .price-table > tbody > tr > td[data-head]:not(#ag)::before { content: attr(data-head); display: block; margin: 0; font-size: var(--ag-type-caption); font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
  :root body .price-table :deep(.price-figure):not([data-missing]):not(#ag) { padding-inline: 0; }
  .price-model { width: auto; max-width: none; }
  .price-notes { display: flex; flex-wrap: wrap; white-space: normal; }
  /* The tiers of an image stand under the name, beside each other or one under the other. */
  .price-request > span, .price-request > span + span { margin-inline: 0 var(--ag-space-06); }
  /* A tier's name stands over its price, like every other label; the other columns leave the same line empty, so the prices
     stay level. */
  .price-tier { display: grid; justify-items: var(--side, center); width: auto; }
  .price-tier + .price-tier { margin-top: var(--ag-space-02); }
  .price-tier > .price-tier-name, .price-tier > .price-tier-name[data-same] { position: static; width: auto; height: auto; clip-path: none; }
  .price-tier:not(:has(> .price-tier-name))::before { content: '\00a0'; }
  /* A model without prices: what there is to say goes under its name when both do not fit on one line. */
  :root body .pricing-hidden-models > li:not(#ag) { flex-wrap: wrap; align-content: center; row-gap: 0; }
  :root body .pricing-hidden-models > li > :first-child:not(#ag) { white-space: normal; overflow-wrap: anywhere; }
}
@media (max-width: 767px) {
  :root body .price-table > tbody > tr:not(#ag), :root body .pricing-hidden-models > li:not(#ag) { padding-inline: var(--ag-space-05); }
}
</style>
