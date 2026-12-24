<template>
  <div v-if="groups && groups.length > 0" class="ag-groups-cell" :data-wrap="wrap ? 'true' : undefined">
    <!-- One group a line, two lines at most in a row; the rest are counted, and the count opens the whole list. A phone card
         lets them run side by side across its width (owner, 7 December 2026: four groups took four rows). -->
    <GroupBadge
      v-for="group in displayGroups"
      :key="group.id"
      :name="group.name"
      :platform="group.platform"
      :subscription-type="group.subscription_type"
      :rate-multiplier="group.rate_multiplier"
      :show-rate="false"
      :truncate="false"
    />
    <button
      v-if="hiddenCount > 0"
      ref="moreButtonRef"
      type="button"
      class="ag-cell-link"
      aria-haspopup="dialog"
      :aria-expanded="showPopover"
      :aria-label="t('admin.accounts.groupCountTotal', { count: groups.length })"
      @click.stop="showPopover = !showPopover"
    >+{{ hiddenCount }}</button>

    <FloatingMenu v-if="hiddenCount > 0" v-model:open="showPopover" :anchor="moreButtonRef" :width="320" role="dialog" :label="t('admin.accounts.groupCountTotal', { count: groups.length })">
      <ul class="ag-groups-all">
        <li v-for="group in groups" :key="group.id">
          <GroupBadge
            :name="group.name"
            :platform="group.platform"
            :subscription-type="group.subscription_type"
            :rate-multiplier="group.rate_multiplier"
            :show-rate="false"
            :truncate="false"
          />
        </li>
      </ul>
    </FloatingMenu>
  </div>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import type { Group } from '@/types'

interface Props {
  groups: Group[] | null | undefined
  maxDisplay?: number
  /** Badges run side by side and wrap (phone cards) instead of one per line. */
  wrap?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  maxDisplay: 4,
  wrap: false
})

const { t } = useI18n()

const moreButtonRef = ref<HTMLElement | null>(null)
const showPopover = ref(false)

// 显示的分组（最多显示 maxDisplay 个）
const displayGroups = computed(() => {
  if (!props.groups) return []
  if (props.groups.length <= props.maxDisplay) {
    return props.groups
  }
  // 留一个位置给 +N 按钮
  return props.groups.slice(0, props.maxDisplay - 1)
})

// 隐藏的数量
const hiddenCount = computed(() => {
  if (!props.groups) return 0
  if (props.groups.length <= props.maxDisplay) return 0
  return props.groups.length - (props.maxDisplay - 1)
})
</script>

<style scoped>
.ag-groups-cell { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; min-width: 0; }
.ag-groups-cell[data-wrap] { display: flex; flex-wrap: wrap; justify-content: flex-start; gap: var(--ag-space-02) var(--ag-space-05); }
:root body .ag-groups-cell > :deep(.ag-group-badge:not(#ag)) { max-width: 100%; min-width: 0; }
:root body .ag-groups-cell:not([data-wrap]) > :deep(.ag-group-badge .ag-group-name:not(#ag)) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-groups-all { margin: 0; padding: 0; list-style: none; }
.ag-groups-all > li { display: flex; align-items: center; min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-space-05); }
:root body .ag-groups-all :deep(.ag-group-identity:not(#ag)) { gap: var(--ag-space-04); }
:root body .ag-groups-all :deep(svg:not(#ag)) { flex: none; width: 16px; height: 16px; }
</style>
