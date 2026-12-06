<template>
  <DashboardStatGrid>
    <!-- Payment overview figures, built like the admin dashboard's stat cards (owner, 6 December: the icons sat at
         different heights in different tinted squares, and the cards ignored the 0.618 layout). Every card has the
         same three rows on one start line: an ink icon with its label (12px), the figure (24px) and a caption (12px),
         inside the 15 × 24px card padding, so the figures and captions of all four line up. A card never goes blank:
         with no income today it reads ¥0.00. Styles: ag-system.css, payment overview cards. -->
    <div v-for="card in cards" :key="card.key" class="card ag-pay-stat p-4" :data-testid="`payment-stat-${card.key}`">
      <p class="ag-pay-stat-label text-xs font-medium text-gray-500 dark:text-gray-400">
        <Icon :name="card.icon" size="sm" class="ag-pay-stat-icon" aria-hidden="true" />
        <span>{{ card.label }}</span>
      </p>
      <p v-for="figure in card.figures" :key="figure" class="text-xl font-bold text-gray-900 dark:text-white">{{ figure }}</p>
      <p class="text-xs text-gray-500 dark:text-gray-400">{{ card.caption }}</p>
    </div>
  </DashboardStatGrid>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatPaymentAmount } from '@/components/payment/currency'
import DashboardStatGrid from '@/components/common/DashboardStatGrid.vue'
import Icon from '@/components/icons/Icon.vue'
import type { IconName } from '@/components/icons/iconPaths'
import type { CurrencyAmounts, DashboardStats } from '@/types/payment'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  stats: DashboardStats
  /** The window the totals cover (the page's 7/30/90-day switch). */
  days?: number
}>(), { days: 30 })

function sortedAmounts(amounts: CurrencyAmounts | undefined): [string, number][] {
  return Object.entries(amounts ?? {}).sort(([left], [right]) => left.localeCompare(right))
}

/** The currencies this window was paid in; CNY when nothing was paid at all. */
const currencies = computed(() => {
  const seen = sortedAmounts(props.stats.total_amount).map(([currency]) => currency)
  return seen.length ? seen : ['CNY']
})

/** One figure per currency; a currency with nothing in it reads 0, so a card never goes blank. */
function figures(amounts: CurrencyAmounts | undefined): string[] {
  const listed = sortedAmounts(amounts)
  const wanted = listed.length ? listed : currencies.value.map((currency) => [currency, 0] as [string, number])
  return wanted.map(([currency, amount]) => formatPaymentAmount(amount, currency))
}

const cards = computed<Array<{ key: string; icon: IconName; label: string; figures: string[]; caption: string }>>(() => [
  {
    key: 'today-revenue',
    icon: 'calendar',
    label: t('payment.admin.todayRevenue'),
    figures: figures(props.stats.today_amount),
    caption: `${props.stats.today_count} ${t('payment.admin.orders')}`,
  },
  {
    key: 'total-revenue',
    icon: 'chartBar',
    label: t('payment.admin.totalRevenue'),
    figures: figures(props.stats.total_amount),
    caption: t('payment.admin.statWindowOrders', { days: props.days, count: props.stats.total_count }),
  },
  {
    key: 'today-orders',
    icon: 'document',
    label: t('payment.admin.todayOrders'),
    figures: [String(props.stats.today_count)],
    caption: t('payment.admin.statPending', { count: props.stats.pending_orders ?? 0 }),
  },
  {
    key: 'average',
    icon: 'calculator',
    label: t('payment.admin.avgAmount'),
    figures: figures(props.stats.avg_amount),
    caption: t('payment.admin.statPerOrder', { days: props.days }),
  },
])
</script>
