<template>
  <div class="ag-group-option flex min-w-0 flex-1 flex-wrap items-start justify-between gap-4">
    <!-- Left: name + description -->
    <div
      class="ag-group-option-copy flex min-w-0 flex-1 flex-col items-start"
      :title="description || undefined"
    >
      <!-- Row 1: platform badge (name bold) -->
      <GroupBadge
        :name="name"
        :platform="platform"
        :subscription-type="subscriptionType"
        :show-rate="false"
        :truncate="false"
        class="groupOptionItemBadge"
      />
      <!-- Row 2: description with top spacing -->
      <span
        v-if="description"
        class="ag-group-option-description w-full whitespace-pre-line [overflow-wrap:anywhere] text-left text-sm text-gray-500 dark:text-gray-400 line-clamp-3"
      >
        {{ description }}
      </span>
    </div>

    <!-- Right: rate pill + checkmark (vertically centered to first row) -->
    <div class="ag-group-option-rates flex shrink-0 items-center gap-2">
      <div class="flex shrink-0 flex-col items-end">
        <!-- A rate is a fact: caption words on one right edge, no fill. -->
        <span v-if="rateMultiplier !== undefined" class="ag-group-rate inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold">
          <template v-if="hasCustomRate">
            <span class="line-through opacity-50">{{ rateMultiplier }}x</span>
            <span class="font-bold">{{ userRateMultiplier }}x {{ t('admin.groups.rateLabel') }}</span>
          </template>
          <template v-else>
            {{ rateMultiplier }}x {{ t('admin.groups.rateLabel') }}
          </template>
        </span>
        <span
          v-if="hasPeakRate"
          class="inline-flex items-center whitespace-nowrap text-xs text-gray-500 dark:text-gray-400"
          :title="peakRateTitle"
        >
          {{ peakRateText }}
        </span>
      </div>
      <!-- The check's room is there on every row, so the rates keep one edge. -->
      <span v-if="showCheckmark" class="inline-flex w-4 shrink-0"><Icon v-if="selected" name="check" size="sm" /></span>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import GroupBadge from './GroupBadge.vue'
import type { SubscriptionType, GroupPlatform } from '@/types'
import { useAppStore } from '@/stores/app'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'

const { t } = useI18n()

interface Props {
  name: string
  platform: GroupPlatform
  subscriptionType?: SubscriptionType
  rateMultiplier?: number
  userRateMultiplier?: number | null
  peakRateEnabled?: boolean
  peakStart?: string
  peakEnd?: string
  peakRateMultiplier?: number
  description?: string | null
  selected?: boolean
  showCheckmark?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  subscriptionType: 'standard',
  selected: false,
  showCheckmark: true,
  userRateMultiplier: null,
  peakRateEnabled: false
})

// Whether user has a custom rate different from default
const hasCustomRate = computed(() => {
  return (
    props.userRateMultiplier !== null &&
    props.userRateMultiplier !== undefined &&
    props.rateMultiplier !== undefined &&
    props.userRateMultiplier !== props.rateMultiplier
  )
})

const appStore = useAppStore()

const hasPeakRate = computed(() => {
  return Boolean(props.peakRateEnabled && props.peakStart && props.peakEnd)
})

const peakRateText = computed(() => {
  return formatPeakRateWindow(
    {
      peak_rate_enabled: props.peakRateEnabled,
      peak_start: props.peakStart,
      peak_end: props.peakEnd,
      peak_rate_multiplier: props.peakRateMultiplier
    },
    serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
  )
})

const peakRateTitle = computed(() => {
  return t('common.peakRateTooltip', { window: peakRateText.value })
})
</script>

<style scoped>
/* Selection identities are body copy; compact badges elsewhere keep their size. */
.groupOptionItemBadge { align-items: flex-start; border: 0 !important; padding: 0; }
.groupOptionItemBadge :deep(.ag-group-name) {
  font-size: var(--ag-type-reading);
  line-height: var(--ag-lead-reading);
  font-weight: 600;
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
}
.ag-group-option-copy { flex-basis: 8rem; }
.ag-group-rate { line-height: var(--ag-lead-reading); }
.ag-group-option-rates { min-width: 0; max-width: 100%; }
.ag-group-option-rates > div { min-width: 0; max-width: 100%; }
.ag-group-option-rates span { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
/* Peak hours in a narrow list take two lines under the rate, which keeps its edge. */
:root body .select-option .ag-group-option-rates > div > span:nth-child(2):not(#ag) { justify-content: flex-end; max-width: 17ch; text-align: right; }
@media (max-width: 767px) { :root body .ag-group-option-rates > div > span:nth-child(2):not(#ag) { justify-content: flex-end; max-width: 17ch; text-align: right; } }
.ag-group-option-description { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
</style>
