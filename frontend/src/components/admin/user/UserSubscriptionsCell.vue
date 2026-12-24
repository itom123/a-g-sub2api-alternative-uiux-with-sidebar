<template>
  <!-- A row names the subscription that ends first and what is left of it, and how many more there are; all of them hang from
       it on hover, focus or tap. A phone card has the room and lists them. -->
  <span v-if="!sorted.length">—</span>
  <div v-else-if="all" class="ag-user-subscriptions">
    <div v-for="item in sorted" :key="item.id">
      <GroupBadge :name="item.group?.name || `#${item.group_id}`" :platform="item.group?.platform" :show-rate="false" />
      <span>{{ left(item) }}</span>
    </div>
  </div>
  <HelpTooltip v-else :spaced="false" width-class="w-max max-w-80" data-testid="user-subscriptions">
    <template #trigger>
      <span class="ag-cell-lines cursor-help">
        <GroupBadge class="ag-subscription-name" :name="sorted[0].group?.name || `#${sorted[0].group_id}`" :platform="sorted[0].group?.platform" :show-rate="false" />
        <span>{{ left(sorted[0]) }}<template v-if="sorted.length > 1"> · {{ t('admin.users.moreSubscriptions', { count: sorted.length - 1 }) }}</template></span>
      </span>
    </template>
    <dl class="ag-user-subscription-list">
      <div v-for="item in sorted" :key="item.id">
        <dt>{{ item.group?.name || `#${item.group_id}` }}</dt>
        <dd>{{ item.expires_at ? formatDateTimeToMinute(item.expires_at) : t('admin.subscriptions.noExpiration') }}</dd>
      </div>
    </dl>
  </HelpTooltip>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import GroupBadge from '@/components/common/GroupBadge.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import type { AdminUser } from '@/types'

type Subscription = NonNullable<AdminUser['subscriptions']>[number]

const props = defineProps<{ subscriptions?: AdminUser['subscriptions']; all?: boolean }>()
const { t } = useI18n()

// The one that ends first needs the attention, so it stands in the row.
const end = (item: Subscription) => item.expires_at ? Date.parse(item.expires_at) : Infinity
const sorted = computed(() => [...(props.subscriptions ?? [])].sort((a, b) => end(a) - end(b)))

const left = (item: Subscription) => {
  if (!item.expires_at) return t('admin.subscriptions.noExpiration')
  const days = Math.ceil((Date.parse(item.expires_at) - Date.now()) / 86_400_000)
  return days <= 0 ? t('admin.users.expired') : t('admin.users.daysRemaining', { days })
}
</script>

<style scoped>
.ag-user-subscriptions { display: grid; gap: var(--ag-space-02); }
.ag-user-subscriptions > div { display: flex; justify-content: space-between; gap: var(--ag-space-04); }
.ag-subscription-name :deep(.ag-group-name) { -webkit-line-clamp: 1; }
.ag-user-subscription-list { display: grid; margin: 0; }
.ag-user-subscription-list > div { display: flex; justify-content: space-between; gap: var(--ag-space-06); }
.ag-user-subscription-list dd { margin: 0; font-variant-numeric: tabular-nums; }
</style>
