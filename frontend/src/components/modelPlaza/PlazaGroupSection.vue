<template>
  <section
    class="pricing-group"
  >
    <!-- 分组头部:名称/平台/倍率徽章/专属/订阅徽章 + 描述 -->
    <header class="pricing-group-header">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-semibold">{{ groupDisplayName(group.name, group.platform) }}</h2>
        <span class="pricing-group-model-count">{{ t('catalog.modelCount', group.models.length) }}</span>
      </div>
      <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-dark-400">
        <span>{{ hasPersonalRate ? t('catalog.personalRate') : t('catalog.groupRate') }} ×{{ group.user_rate_multiplier ?? group.rate_multiplier }}</span>
        <span
          v-if="group.is_exclusive && group.subscription_type !== 'subscription'"
          class="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-600 dark:bg-purple-900/20 dark:text-purple-400"
        >
          <Icon name="shield" size="xs" class="h-3 w-3" />
          {{ t('modelPlaza.badges.exclusive') }}
        </span>
        <span
          v-if="group.subscription_type === 'subscription'"
          class="inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-600 dark:bg-violet-900/20 dark:text-violet-400"
        >
          {{ t('modelPlaza.badges.subscription') }}
        </span>
      </div>
      <p v-if="group.description" class="mt-2 whitespace-pre-line text-sm leading-6 text-gray-500 dark:text-dark-400">
        {{ group.description }}
      </p>
      <div v-if="quotaSummary || group.max_reasoning_effort || group.rpm_limit" class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-dark-400">
        <span v-if="quotaSummary">{{ t('catalog.quota', { value: quotaSummary }) }}</span>
        <span v-if="group.max_reasoning_effort">{{ t('catalog.reasoning', { level: reasoningLabel, policy: overLimitPolicy }) }}</span>
        <span v-if="group.rpm_limit">{{ t('catalog.rpm', { value: group.rpm_limit }) }}</span>
      </div>
      <p
        v-if="peakNote"
        class="mt-1.5 inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"
      >
        <Icon name="clock" size="xs" class="h-3 w-3" />
        {{ peakNote }}
      </p>
      <p
        v-if="longContextNote"
        class="mt-1.5 flex items-center gap-1 text-xs text-gray-500 dark:text-dark-400"
      >
        <Icon name="infoCircle" size="xs" class="h-3 w-3" />
        {{ longContextNote }}
      </p>
    </header>

    <!-- 模型价格表:整行(含 hover 底色/分区底色)顶到卡片边缘,左右留白由表格首列/末列的 padding 提供 -->
    <div>
      <PlazaModelPricingTable
        v-if="group.models.length > 0"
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
      <p v-else class="px-5 py-4 text-center text-sm text-gray-400 dark:text-dark-500">
        {{ t('modelPlaza.detail.noModels') }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import PlazaModelPricingTable from './PlazaModelPricingTable.vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { useAppStore } from '@/stores/app'
import { formatCny } from '@/utils/currency'

const props = defineProps<{
  group: ModelPlazaGroup
}>()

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
    .map(([label, value]) => `${label} ${formatCny(value, 0)}`)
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
  if (!peakWindow.value) return ''
  return t('modelPlaza.detail.peakNote', {
    window: peakWindow.value,
    multiplier: props.group.peak_rate_multiplier
  })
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
.pricing-group { overflow: hidden; border: 1px solid var(--ag-rule); scroll-margin-top: 24px; }
.pricing-group-header { padding: 12px 15px; border-bottom: 1px solid var(--ag-rule); }
.pricing-group-header p { overflow-wrap: anywhere; }
.pricing-group-header h2 { font-size: 19px; line-height: 24px; letter-spacing: -.02em; }
.pricing-group-header p { font-size: 12px; line-height: 19px; margin-top: 5px; }
.pricing-group-model-count { font-size: 12px; opacity: .72; font-variant-numeric: tabular-nums; }
@media (max-width: 900px) { .pricing-group-header { padding: 12px; } }
</style>
